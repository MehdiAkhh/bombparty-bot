# BombParty Bot

Userscript pour [BombParty](https://jklm.fun) qui joue tout seul en français : il trouve un mot contenant la syllabe, le tape lettre par lettre et l'envoie.

Aucune IA ni clé API : le bot utilise un dictionnaire français chargé une fois dans le navigateur.

> **Avertissement :** projet à but éducatif. Un bot peut enfreindre les conditions d'utilisation de jklm.fun. Utilise-le dans un salon privé, avec des joueurs prévenus.

## Fonctionnement

| Étape | Ce que fait le bot |
|---|---|
| Premier lancement | Il télécharge le dictionnaire [an-array-of-french-words](https://github.com/words/an-array-of-french-words) (environ 319 000 mots retenus) et le garde dans IndexedDB. Il enlève les accents et écarte les mots avec tiret, apostrophe ou espace |
| Ton tour (`nextTurn`) | Il cherche les mots qui contiennent la syllabe, en écartant ceux déjà joués dans la manche et ceux que JKLM a refusés |
| Choix | Mode **bonus** : le mot qui couvre le plus de lettres manquantes de l'alphabet bonus (une vie en plus quand il est complet). Mode **court** : le mot le plus court |
| Priorités | Les mots **favoris** passent en premier, puis les mots déjà validés en partie |
| Saisie | Il attend un délai de « réflexion », puis tape lettre par lettre. Les autres joueurs voient le mot s'écrire en direct |
| Mot refusé (`failWord`) | Il le retient comme refusé et tente un autre mot, jusqu'à 5 essais |
| Apprentissage (`correctWord`) | Chaque mot validé, le sien comme celui des autres, rejoint la liste des mots sûrs |

## Installation

1. Installe l'extension **Tampermonkey** (Chrome, Brave, Edge, Firefox).
2. Sur Chrome ou Brave : ouvre `chrome://extensions` (ou `brave://extensions`), active le **Mode développeur**, puis dans les **Détails** de Tampermonkey, active **Autoriser les scripts utilisateur**.
3. Ouvre le tableau de bord Tampermonkey, crée un nouveau script, colle le contenu de [`bombparty-bot.user.js`](bombparty-bot.user.js) et enregistre.
4. Rejoins un salon BombParty sur jklm.fun et clique sur **Rejoindre la partie**.

Un panneau apparaît en haut à droite du jeu. Au premier chargement, il affiche « dico : téléchargement… », puis le nombre de mots. La console (F12, contexte `bombparty/`) affiche `[BP] BombParty bot prêt.`

## Mots favoris

Le fichier [`mots-droles.csv`](mots-droles.csv) contient environ 5 100 mots familiers ou rigolos (zigouiller, saperlipopette, hurluberlu, ornithorynque, boustifaille…) avec leurs formes conjuguées et accordées. Tous figurent dans le dictionnaire du bot. Le dictionnaire de JKLM peut en refuser quelques-uns : le bot les écarte alors automatiquement.

Pour les utiliser, clique sur **Charger favoris** dans le panneau et choisis le CSV. Tu peux aussi faire ta propre liste : un fichier `.csv` ou `.txt`, un mot par ligne (première colonne si séparateur `;` ou `,`).

## Panneau

| Bouton | Rôle |
|---|---|
| Pause / Activer | Arrête ou relance le bot |
| Mode : bonus / court | Change la stratégie de choix |
| Export CSV | Journal de chaque tour : syllabe, mot, résultat, temps, numéro d'essai |
| Charger dico | Remplace le dictionnaire par un fichier (JSON ou `.txt`, un mot par ligne), utile si le téléchargement échoue |
| Charger favoris | Charge une liste de mots à placer en priorité |
| Vider journal | Efface le journal |

Les mots appris, refusés et favoris sont stockés par serveur JKLM (`phoenix.jklm.fun`, `falcon.jklm.fun`…).

## Réglages

En haut du script, dans `CONFIG` :

| Réglage | Défaut | Effet |
|---|---|---|
| `delaiAvantMs` | `700` | Temps avant de commencer à taper (ms) |
| `variationAvantMs` | `400` | Variation aléatoire de ce délai |
| `msParLettre` | `70` | Vitesse de frappe (ms par lettre) |
| `variationLettreMs` | `40` | Variation aléatoire par lettre |
| `strategie` | `'bonus'` | `'bonus'` ou `'court'` |
| `bonusFavoris` | `250` | Priorité des favoris. À 1000, un favori est toujours joué s'il y en a un |
| `longueurMax` | `14` | Longueur maximale des mots |
| `urlDico` | an-array-of-french-words | Adresse du dictionnaire |

## Dépannage

| Symptôme | Cause probable |
|---|---|
| Pas de panneau, rien dans la console | Le script n'est pas injecté : vérifie « Autoriser les scripts utilisateur » |
| `Socket du jeu introuvable` | Le script ne tourne pas dans le cadre du jeu |
| `dico : ERREUR` | Le téléchargement est bloqué : utilise **Charger dico** avec le fichier `index.json` du dictionnaire |
| `Aucun mot trouvé pour …` | Syllabe rare, ou tous les mots possibles sont déjà joués ou refusés |

## Messages du jeu utilisés

| Événement socket | Usage |
|---|---|
| `nextTurn(joueur, syllabe)` | Début d'un tour |
| `setMilestone` / `setup` | Début de manche, premier tour |
| `setPlayerWord(joueur, mot)` | Mot en cours de frappe d'un joueur |
| `correctWord({ playerPeerId })` | Mot validé |
| `failWord(joueur, raison)` | Mot refusé : `notInDictionary`, `alreadyUsed`, `mustContainSyllable` |
| `emit('setWord', mot, false/true)` | Frappe en direct, puis envoi |
