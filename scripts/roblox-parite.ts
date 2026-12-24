/**
 * Test de parité web / Roblox : le robot joue le chapitre 1 en TypeScript, puis le moteur compilé en Luau
 * (roblox/src/shared/moteur.lua) rejoue les mêmes actions sous Lune. Les deux états finaux doivent être identiques.
 *
 * Usage : npm run roblox:parite   (graines : chapitre, alpha, bravo, desordre, contrats, equipement, saison, quetes ; prérequis : `npm run moteur` dans roblox/ et Lune installé)
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { contenuDisque } from '../src/contenu/node';
import { appliquer, choixVisibles, nouvellePartie, sceneEstDisponible } from '../src/moteur/partie';
import { dormirHistoire, finirCombats, finirTempsLibre, groupeDeDeux, jouer, jouerPrologues, jouerSceneGroupe, nouvellePartieDeTest } from '../tests/robot';

const lune = process.env.LUNE ?? 'lune';

/** Contrats à étapes, jours qui passent, repos à l'auberge, paris : les nouveautés du web (lots C à E). */
function scenarioContrats() {
  for (const s of ['ch1-appel', 'ch1-examen']) jouerSceneGroupe(c, r, s);
  finirTempsLibre(c, r);
  if (r.etat.tempsLibre) jouer(c, r, { type: 'valider_temps_libre', joueur: 'j1' });
  for (const [joueur, contrat] of [['j1', 'c-loups'], ['j2', 'c-herbes']] as const) {
    try { jouer(c, r, { type: 'contrat', joueur, contrat }); } catch { continue; }
    for (let k = 0; k < 20 && r.etat.contrats[r.etat.joueurs[joueur].herosId!]; k++) {
      try { jouer(c, r, { type: 'etape_contrat', joueur, choix: 0 }); } catch { break; }
      finirCombats(c, r);
    }
  }
  for (let k = 0; k < 3; k++) { try { jouer(c, r, { type: 'jour_passe', joueur: 'j1', jour: r.etat.jour }); } catch { break; } }
  jouer(c, r, { type: 'proposer_repos', joueur: 'j1', mois: 1 });
  jouer(c, r, { type: 'repondre_repos', joueur: 'j2', accepte: true });
  finirTempsLibre(c, r);
}

function groupeDesordre() {
  const r = nouvellePartieDeTest(c, 'desordre');
  jouer(c, r, { type: 'rejoindre', joueur: 'j1', pseudo: 'Alpha' });
  jouer(c, r, { type: 'rejoindre', joueur: 'j2', pseudo: 'Bravo' });
  jouer(c, r, { type: 'rejoindre', joueur: 'j3', pseudo: 'Charlie' });
  jouer(c, r, { type: 'creer_heros', joueur: 'j3', heros: { nom: 'Mira', classe: 'arcaniste', race: 'vulpin', don: 'mimetisme', origine: 'invoque', age: 30 } });
  jouer(c, r, { type: 'creer_heros', joueur: 'j2', heros: { nom: 'Ilo', classe: 'guerisseur', race: 'elfe', don: 'aura-de-l-elu', origine: 'reincarne' } });
  jouer(c, r, { type: 'creer_heros', joueur: 'j1', heros: { nom: 'Kael', classe: 'lame-runique', race: 'humain', don: 'oeil-du-seuil', origine: 'invoque', age: 22 } });
  return r;
}
const c = contenuDisque();
const graine = process.argv[2] ?? 'chapitre';
// graine « desordre » : 3 joueurs, héros créés dans le désordre (le 1er joueur crée le sien en dernier)
const r = graine === 'desordre' ? groupeDesordre() : groupeDeDeux(c, graine);
jouerPrologues(c, r);
// graine « equipement » : héros de niveau 12 équipés d'objets à pouvoirs (touches, vigueur, Aube-Première, Ylvarae…)
let departEquipe: typeof r.etat | undefined;
let debutActions = 0;
if (graine === 'equipement') {
  const [kael, ilo] = [r.etat.heros.h1, r.etat.heros.h2];
  kael.niveau = 12; ilo.niveau = 12;
  kael.equipement = { arme: 'aube-premiere', armure: 'plates-du-rempart-nain', accessoire: 'anneau-du-cri-sauvage' };
  ilo.equipement = { arme: 'ylvarae', armure: 'manteau-du-nid-des-wyrms', accessoire: 'cur-d-ether-pur' };
  kael.inventaire['epee-des-mille-marches'] = 1;
  departEquipe = JSON.parse(JSON.stringify(r.etat));
  debutActions = r.actions.length;
}
// graine « quetes » : quête solo à plusieurs et joueur occupé au début d'une scène de groupe (mise à jour 5)
if (graine === 'quetes') {
  r.etat.flags['examen-reussi'] = true;
  departEquipe = JSON.parse(JSON.stringify(r.etat));
  debutActions = r.actions.length;
  jouer(c, r, { type: 'inviter_quete', joueur: 'j1', scene: 'sq-boutique', invites: ['h2'] });
  jouer(c, r, { type: 'repondre_invitation', joueur: 'j2', lanceur: 'h1', accepte: true });
  jouer(c, r, { type: 'quitter_scene', joueur: 'j2', cle: 'h1' });
  jouer(c, r, { type: 'quitter_scene', joueur: 'j1', cle: 'h1' });
  // j2 est dans une scène à lui : la scène de groupe commence sans lui, puis il la rejoint
  const solo = Object.values(c.scenes).find((x) => x.type === 'individuel' && sceneEstDisponible(c, r.etat, x, 'h2'))!;
  jouer(c, r, { type: 'lancer_scene', joueur: 'j2', scene: solo.id });
  jouer(c, r, { type: 'lancer_scene', joueur: 'j1', scene: 'ch1-appel' });
  if (r.etat.scenes.groupe.heros.includes('h2')) throw new Error('h2 est occupé : il ne devait pas être emmené');
  for (let k = 0; k < 40 && r.etat.scenes.h2 && r.etat.scenes.h2.noeud !== '__fin__'; k++) {
    const ch = choixVisibles(c, r.etat, 'h2').find((x) => x.possible);
    jouer(c, r, ch ? { type: 'choisir', joueur: 'j2', cle: 'h2', index: ch.index } : { type: 'continuer', joueur: 'j2', cle: 'h2' });
  }
  jouer(c, r, { type: 'quitter_scene', joueur: 'j2', cle: 'h2' });
  jouer(c, r, { type: 'rejoindre_scene', joueur: 'j2', cle: 'groupe' });
}
if (graine === 'contrats') scenarioContrats();
if (graine !== 'contrats' && graine !== 'quetes') for (const s of ['ch1-appel', 'ch1-examen', 'sq-tournoi', 'sq-loups', 'ch1-crypte', 'sq-tanneurs', 'ch1-lanternes', 'ch1-serment']) jouerSceneGroupe(c, r, s);
// graine « saison » : toute la saison 1 (chapitres 2 à 6, jusqu'à la fin)
if (graine === 'saison') {
  finirTempsLibre(c, r);
  jouer(c, r, { type: 'chapitre_suivant', joueur: 'j1' });
  dormirHistoire(c, r);
  for (const s of ['ch2-depart', 'ch2-caravane', 'sq-pillards-retour', 'ch2-palais', 'sq-chacals-retour', 'ch2-complot', 'ch2-bazar', 'sq-puits-retour', 'ch2-tempete', 'ch2-revolte']) jouerSceneGroupe(c, r, s);
  // chapitre 3 : Sylvenoire
  finirTempsLibre(c, r);
  jouer(c, r, { type: 'chapitre_suivant', joueur: 'j1' });
  dormirHistoire(c, r);
  for (const s of ['ch3-domaines', 'ch3-lisiere', 'sq-follets-retour', 'ch3-reine', 'sq-domaine-milice', 'ch3-bibliotheque', 'ch3-nuitlongue', 'ch3-verdict']) jouerSceneGroupe(c, r, s);
  // chapitre 4 : Monts Grisfer et Archipel des Brumes
  finirTempsLibre(c, r);
  jouer(c, r, { type: 'chapitre_suivant', joueur: 'j1' });
  dormirHistoire(c, r);
  for (const s of ['ch4-depart', 'ch4-karak', 'sq-forge-retour', 'ch4-marches', 'ch4-port', 'sq-phare-retour', 'ch4-nid', 'ch4-deserteur', 'ch4-conseil']) jouerSceneGroupe(c, r, s);
  // chapitre 5 : le Mur d'Aube (aiguillages selon la réputation)
  finirTempsLibre(c, r);
  jouer(c, r, { type: 'chapitre_suivant', joueur: 'j1' });
  dormirHistoire(c, r);
  for (const s of ['ch5-depart', 'ch5-fort', 'sq-convoi-retour', 'ch5-chute', 'sq-espion-retour', 'ch5-rang-s', 'ch5-aldric', 'sq-chiens-plaine', 'ch5-contre-offensive']) jouerSceneGroupe(c, r, s);
  // chapitre 6 : les Terres Cendrées, Orvan en 3 phases et la fin de la saison
  finirTempsLibre(c, r);
  jouer(c, r, { type: 'chapitre_suivant', joueur: 'j1' });
  dormirHistoire(c, r);
  for (const s of ['ch6-depart', 'ch6-cendrebourg', 'sq-enfants-retour', 'ch6-souvenirs', 'sq-pretres-retour', 'ch6-citadelle', 'ch6-orvan']) jouerSceneGroupe(c, r, s);
}
finirTempsLibre(c, r);

mkdirSync('roblox/parite/tmp', { recursive: true });
writeFileSync('roblox/parite/tmp/contenu.json', JSON.stringify(c));
const depart = departEquipe ?? nouvellePartie(c, 'p1', 'Partie de test', graine === 'desordre' ? 'desordre' : graine);
r.actions.splice(0, debutActions);
// états intermédiaires à comparer (pour trouver la première action qui diverge)
const points = (process.env.POINTS ?? '').split(',').filter(Boolean).map(Number);
writeFileSync('roblox/parite/tmp/entree.json', JSON.stringify({ depart, actions: r.actions, points }));
execFileSync(lune, ['run', 'parite/rejouer.luau'], { cwd: 'roblox', stdio: 'inherit' });
const sortie = JSON.parse(readFileSync('roblox/parite/tmp/sortie.json', 'utf8'));

/** Normalise : Luau ne distingue pas null/undefined ni liste vide/objet vide. */
function normaliser(x: unknown): unknown {
  if (x === null || x === undefined) return undefined;
  if (Array.isArray(x)) return x.length ? x.map(normaliser) : '∅';
  if (typeof x === 'object') {
    const res: Record<string, unknown> = {};
    for (const k of Object.keys(x as object).sort()) { const v = normaliser((x as Record<string, unknown>)[k]); if (v !== undefined) res[k] = v; }
    return Object.keys(res).length ? res : '∅';
  }
  return x;
}

const differences: string[] = [];
function comparer(a: unknown, b: unknown, chemin: string) {
  if (differences.length > 20) return;
  if (typeof a === 'object' && a && typeof b === 'object' && b) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) comparer((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${chemin}.${k}`);
  } else if (a !== b) differences.push(`${chemin} : web = ${JSON.stringify(a)?.slice(0, 80)} · Roblox = ${JSON.stringify(b)?.slice(0, 80)}`);
}
if (sortie.erreurs?.length) console.log('Erreurs côté Roblox :', sortie.erreurs.slice(0, 5));
if (points.length) {
  let etat = depart;
  for (let i = 0; i < r.actions.length; i++) {
    etat = appliquer(c, etat, r.actions[i]);
    const k = points.indexOf(i);
    if (k >= 0) { comparer(normaliser(etat), normaliser(sortie.points[k]), `après action ${i} (${r.actions[i].type})`); if (differences.length) break; }
  }
} else comparer(normaliser(r.etat), normaliser(sortie.etat), 'etat');
console.log(`${r.actions.length} actions rejouées (graine « ${graine} »).`);
if (differences.length) {
  console.log('Différences entre le web et Roblox :');
  for (const d of differences) console.log(' - ' + d);
  process.exit(1);
}
console.log('Parité OK : le moteur Roblox donne exactement le même état que le web.');
