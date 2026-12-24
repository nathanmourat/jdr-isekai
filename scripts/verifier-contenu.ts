/**
 * Vérifie tout le contenu du jeu (`content/`) sans lancer le jeu — `npm run contenu:verifier`.
 * Champs obligatoires, valeurs autorisées, et tout ce qui est cité (scènes, objets, ennemis…) doit exister.
 * Affiche la liste des erreurs en français ; code de sortie 1 s'il y en a.
 */
import { ErreurContenu } from '../src/contenu/charger';
import { contenuDisque, lireFichiersContenu } from '../src/contenu/node';

try {
  const c = contenuDisque();
  const n = (o: object) => Object.keys(o).length;
  console.log(`✔ Contenu valide : ${n(lireFichiersContenu())} fichiers.`);
  console.log(`  ${n(c.scenes)} scènes, ${n(c.quetes)} quêtes, ${n(c.contrats)} contrats, ${n(c.donjons)} donjons`);
  console.log(`  ${n(c.pnj)} PNJ, ${n(c.compagnons)} compagnons, ${n(c.ennemis)} ennemis, ${n(c.rencontres)} rencontres, ${n(c.objets)} objets`);
} catch (e) {
  if (!(e instanceof ErreurContenu)) throw e;
  console.error(`✘ ${e.message}`);
  process.exitCode = 1;
}
