// ==UserScript==
// @name         BombParty Bot
// @namespace    bombparty-bot
// @version      1.1
// @description  Joue à BombParty (jklm.fun) avec un dictionnaire français local. Choisit des mots qui complètent l'alphabet bonus, tape lettre par lettre, apprend des refus. Journal exportable en CSV.
// @match        https://*.jklm.fun/games/bombparty*
// @run-at       document-idle
// @sandbox      raw
// @grant        none
// ==/UserScript==

(function () {
  'use strict';
  console.log('[BP] Script chargé dans', location.href);

  // ---------- Réglages ----------
  const CONFIG = {
    delaiAvantMs: 700,       // réflexion avant de commencer à taper
    variationAvantMs: 400,   // +/- aléatoire sur ce délai
    msParLettre: 70,         // vitesse de frappe moyenne
    variationLettreMs: 40,   // +/- aléatoire par lettre
    strategie: 'bonus',      // 'bonus' = max de lettres bonus manquantes, 'court' = mot le plus court
    bonusFavoris: 250,       // priorité des mots favoris (250 ≈ 2,5 lettres bonus)
    longueurMax: 14,         // évite les mots trop longs à taper
    urlDico: 'https://raw.githubusercontent.com/words/an-array-of-french-words/master/index.json',
  };

  // ---------- Accès au jeu ----------
  // Le jeu déclare `const socket`, `let selfPeerId`, `let milestone` : absents de window, on les lit par leur nom.
  /* eslint-disable no-undef */
  const getSocket = () => { try { return socket; } catch (e) { return window.socket; } };
  const getSelf = () => { try { return selfPeerId; } catch (e) { return null; } };
  const getMilestone = () => { try { return milestone; } catch (e) { return null; } };
  const getRules = () => { try { return rules; } catch (e) { return null; } };
  /* eslint-enable no-undef */

  // ---------- Stockage ----------
  const PREFIXE = 'bombpartyBot_';
  const lire = (k, def) => {
    try { const v = localStorage.getItem(PREFIXE + k); return v === null ? def : JSON.parse(v); }
    catch (e) { return def; }
  };
  const ecrire = (k, v) => {
    try { localStorage.setItem(PREFIXE + k, JSON.stringify(v)); } catch (e) { console.warn('[BP] Stockage impossible', e); }
  };

  // IndexedDB pour le dictionnaire (trop gros pour localStorage)
  function idb(mode, fn) {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open('bombpartyBot', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const tx = req.result.transaction('kv', mode);
        const r = fn(tx.objectStore('kv'));
        tx.oncomplete = () => resolve(r && r.result);
        tx.onerror = () => reject(tx.error);
      };
    });
  }
  const idbGet = k => idb('readonly', s => s.get(k));
  const idbSet = (k, v) => idb('readwrite', s => s.put(v, k));

  let actif = lire('actif', true);
  let appris = new Set(lire('appris', []));     // mots validés vus en partie
  let refuses = new Set(lire('refuses', []));   // mots refusés par JKLM
  let favoris = new Set(lire('favoris', []));   // mots drôles à placer en priorité
  let journal = lire('journal', []);
  let dico = [];                                // mots normalisés
  let etatDico = 'chargement…';

  const sauver = () => {
    ecrire('appris', [...appris]);
    ecrire('refuses', [...refuses]);
    ecrire('journal', journal);
  };

  function normaliser(m) {
    return m.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/œ/g, 'oe').replace(/æ/g, 'ae');
  }

  function preparerDico(liste) {
    const vus = new Set();
    for (const brut of liste) {
      const m = normaliser(brut);
      if (/^[a-z]+$/.test(m)) vus.add(m); // lettres seules : pas de tirets, apostrophes ni espaces
    }
    return [...vus];
  }

  async function chargerDico() {
    try {
      const enCache = await idbGet('dico');
      if (enCache && enCache.length) {
        dico = enCache;
        etatDico = `${dico.length} mots`;
        majPanneau();
        return;
      }
      etatDico = 'téléchargement…';
      majPanneau();
      const r = await fetch(CONFIG.urlDico);
      dico = preparerDico(await r.json());
      await idbSet('dico', dico);
      etatDico = `${dico.length} mots`;
      console.log('[BP] Dictionnaire chargé :', dico.length, 'mots');
    } catch (e) {
      console.error('[BP] Impossible de charger le dictionnaire, utilise « Charger dico »', e);
      etatDico = 'ERREUR (charger un fichier)';
    }
    majPanneau();
  }

  // ---------- Choix du mot ----------
  let utilises = new Set(); // mots déjà joués dans la manche

  function lettresManquantes() {
    const m = getMilestone();
    const self = getSelf();
    const etat = m && m.playerStatesByPeerId && m.playerStatesByPeerId[self];
    if (!etat || !etat.bonusLetters) return new Set();
    return new Set(Object.keys(etat.bonusLetters).filter(l => etat.bonusLetters[l] > 0));
  }

  function choisirMot(syllabe) {
    const syl = normaliser(syllabe);
    const manquantes = lettresManquantes();
    let meilleur = null;
    let meilleurScore = -Infinity;
    const tester = mot => {
      if (mot.length > CONFIG.longueurMax || !mot.includes(syl)) return;
      if (utilises.has(mot) || refuses.has(mot)) return;
      let score;
      if (CONFIG.strategie === 'bonus') {
        const nouvelles = new Set([...mot].filter(l => manquantes.has(l))).size;
        score = nouvelles * 100 - mot.length;
      } else {
        score = -mot.length;
      }
      if (appris.has(mot)) score += 50;          // mot déjà validé par JKLM : sûr
      if (favoris.has(mot)) score += CONFIG.bonusFavoris;
      score += Math.random();                     // un peu de variété
      if (score > meilleurScore) { meilleurScore = score; meilleur = mot; }
    };
    for (const mot of favoris) tester(mot);
    for (const mot of appris) tester(mot);
    for (const mot of dico) tester(mot);
    return meilleur;
  }

  // ---------- Saisie ----------
  let tour = null; // { syllabe, mot, debut, jeton }
  const attendre = ms => new Promise(r => setTimeout(r, ms));
  const alea = (base, variation) => Math.max(0, base + (Math.random() * 2 - 1) * variation);

  async function jouer(syllabe) {
    const jeton = {};
    tour = { syllabe, debut: performance.now(), jeton, essais: 0 };
    await attendre(alea(CONFIG.delaiAvantMs, CONFIG.variationAvantMs));
    await essayer(jeton);
  }

  async function essayer(jeton) {
    if (!tour || tour.jeton !== jeton || !actif) return;
    const mot = choisirMot(tour.syllabe);
    if (!mot) {
      console.warn('[BP] Aucun mot trouvé pour', tour.syllabe);
      noter('', 'aucun mot');
      return;
    }
    tour.mot = mot;
    tour.essais++;
    console.log(`[BP] Syllabe « ${tour.syllabe} » → ${mot}`);

    const champ = document.querySelector('.selfTurn input');
    for (let i = 1; i <= mot.length; i++) {
      if (!tour || tour.jeton !== jeton) return; // le tour est passé
      const debutMot = mot.slice(0, i);
      getSocket().emit('setWord', debutMot, false);
      if (champ) champ.value = debutMot;
      await attendre(alea(CONFIG.msParLettre, CONFIG.variationLettreMs));
    }
    if (!tour || tour.jeton !== jeton) return;
    getSocket().emit('setWord', mot, true);
    if (champ) champ.value = '';
    tour.tempsMs = Math.round(performance.now() - tour.debut);
  }

  function noter(mot, resultat) {
    journal.push({
      date: new Date().toISOString(),
      syllabe: tour ? tour.syllabe : '',
      mot,
      resultat,
      tempsMs: tour && tour.tempsMs != null ? tour.tempsMs : '',
      essai: tour ? tour.essais : '',
    });
    sauver();
    majPanneau();
  }

  // ---------- Événements du jeu ----------
  const motsEnCours = {}; // dernier mot tapé par chaque joueur
  let nomEtape = null;

  function surTour(joueur, syllabe) {
    tour = null; // annule une saisie en cours
    if (joueur === getSelf() && actif) {
      jouer(syllabe).catch(e => console.error('[BP] Erreur pendant le tour :', e));
    }
  }

  function surEtape() {
    const m = getMilestone();
    if (!m) return;
    if (m.name === 'round' && nomEtape !== 'round') {
      utilises = new Set();
      console.log('[BP] Nouvelle manche');
    }
    nomEtape = m.name;
    if (m.name === 'round' && m.currentPlayerPeerId === getSelf() && m.syllable && !tour)
      surTour(m.currentPlayerPeerId, m.syllable);
  }

  function surMotValide({ playerPeerId }) {
    const self = getSelf();
    const mot = playerPeerId === self && tour ? tour.mot : motsEnCours[playerPeerId];
    if (mot) {
      const n = normaliser(mot);
      utilises.add(n);
      if (/^[a-z]+$/.test(n)) appris.add(n);
    }
    if (playerPeerId === self && tour) {
      console.log('[BP] Validé :', tour.mot, `en ${tour.tempsMs} ms`);
      noter(tour.mot, 'validé');
      tour = null;
    } else sauver();
  }

  function surMotRefuse(playerPeerId, raison) {
    if (playerPeerId !== getSelf() || !tour || !tour.mot) return;
    const mot = tour.mot;
    console.log('[BP] Refusé :', mot, `(${raison})`);
    if (raison === 'notInDictionary') { refuses.add(mot); appris.delete(mot); }
    if (raison === 'alreadyUsed') utilises.add(mot);
    noter(mot, 'refusé : ' + raison);
    tour.mot = null;
    if (tour.essais < 5) essayer(tour.jeton).catch(e => console.error('[BP]', e));
  }

  // ---------- Export CSV ----------
  function exporterCSV() {
    const cols = ['date', 'syllabe', 'mot', 'resultat', 'tempsMs', 'essai'];
    const esc = v => '"' + String(v).replace(/"/g, '""') + '"';
    const csv = '\ufeff' + cols.join(';') + '\n' +
      journal.map(l => cols.map(c => esc(l[c])).join(';')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'bombparty-journal.csv';
    a.click();
  }

  // ---------- Panneau ----------
  const panneau = document.createElement('div');
  panneau.style.cssText = 'position:fixed;top:6px;right:6px;z-index:99999;background:#222c;color:#fff;' +
    'font:12px sans-serif;padding:6px 8px;border-radius:6px;display:flex;gap:6px;align-items:center;flex-wrap:wrap;max-width:70vw';
  document.body.appendChild(panneau);

  function bouton(txt, fn) {
    const b = document.createElement('button');
    b.textContent = txt;
    b.style.cssText = 'font:12px sans-serif;cursor:pointer';
    b.onclick = e => { e.preventDefault(); fn(); };
    return b;
  }

  function majPanneau() {
    const n = journal.filter(l => l.resultat === 'validé').length;
    panneau.innerHTML = '';
    const info = document.createElement('span');
    info.textContent = `BP Bot ${actif ? 'ON' : 'OFF'} | dico : ${etatDico} | appris : ${appris.size} | ` +
      `refusés : ${refuses.size} | favoris : ${favoris.size} | validés : ${n}`;
    panneau.append(
      info,
      bouton(actif ? 'Pause' : 'Activer', () => { actif = !actif; ecrire('actif', actif); if (!actif) tour = null; majPanneau(); }),
      bouton(CONFIG.strategie === 'bonus' ? 'Mode : bonus' : 'Mode : court', () => {
        CONFIG.strategie = CONFIG.strategie === 'bonus' ? 'court' : 'bonus';
        majPanneau();
      }),
      bouton('Export CSV', exporterCSV),
      bouton('Charger dico', () => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,.txt';
        input.onchange = async () => {
          const txt = await input.files[0].text();
          const liste = txt.trim().startsWith('[') ? JSON.parse(txt) : txt.split(/\r?\n/);
          dico = preparerDico(liste);
          await idbSet('dico', dico);
          etatDico = `${dico.length} mots`;
          majPanneau();
        };
        input.click();
      }),
      bouton('Charger favoris', () => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.csv,.txt';
        input.onchange = async () => {
          const lignes = (await input.files[0].text()).replace(/^\ufeff/, '').split(/\r?\n/);
          const mots = lignes.map(l => normaliser(l.split(/[;,]/)[0].trim()))
            .filter(m => /^[a-z]+$/.test(m) && m !== 'mot');
          favoris = new Set(mots);
          ecrire('favoris', [...favoris]);
          console.log('[BP] Favoris chargés :', favoris.size);
          majPanneau();
        };
        input.click();
      }),
      bouton('Vider journal', () => { if (confirm('Effacer le journal ?')) { journal = []; sauver(); majPanneau(); } }),
    );
  }

  // ---------- Démarrage ----------
  let essaisSocket = 0;
  const attente = setInterval(() => {
    if (!getSocket()) {
      if (++essaisSocket === 20) console.warn('[BP] Socket du jeu introuvable après 6 s');
      return;
    }
    clearInterval(attente);
    const s = getSocket();
    s.on('nextTurn', (joueur, syllabe) => surTour(joueur, syllabe));
    s.on('setMilestone', () => setTimeout(surEtape, 0));
    s.on('setup', () => setTimeout(surEtape, 0));
    s.on('setPlayerWord', (joueur, mot) => { motsEnCours[joueur] = mot; });
    s.on('correctWord', data => { try { surMotValide(data); } catch (e) { console.error('[BP]', e); } });
    s.on('failWord', (joueur, raison) => { try { surMotRefuse(joueur, raison); } catch (e) { console.error('[BP]', e); } });
    majPanneau();
    chargerDico().then(surEtape);
    console.log('[BP] BombParty bot prêt.');
  }, 300);
})();
