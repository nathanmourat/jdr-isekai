// Réactions d'Elianne (chapitre 4) et d'Orvan (chapitre 6) aux quêtes « du monde » (25/12) :
// chaque réplique n'apparaît que si le groupe a vécu l'événement dont elle parle.
import { describe, expect, it } from 'vitest';
import { contenuDisque } from '../src/contenu/node';
import { conditionScene } from '../src/moteur/partie';
import { nouvellePartieDeTest } from './robot';

const c = contenuDisque();

/** Textes affichés dans un nœud quand les drapeaux donnés sont posés. */
function textes(scene: string, noeud: string, drapeaux: string[]): string {
  const { etat } = nouvellePartieDeTest(c, 'reactions');
  for (const d of drapeaux) etat.flags[d] = true;
  return c.scenes[scene].noeuds[noeud].repliques.filter((r) => conditionScene(c, etat, r.si, [])).map((r) => r.dit).join('\n');
}

const REACTIONS: { scene: string; noeud: string; drapeaux: string[]; extrait: string }[] = [
  { scene: 'ch4-marches', noeud: 'revelation', drapeaux: ['arbre-orvan-vert'], extrait: "Il n'est pas mort du tout" },
  { scene: 'el-revelation', noeud: 'debut', drapeaux: ['lettre-elianne'], extrait: 'La lettre de la lanterne noire' },
  { scene: 'ch4-conseil', noeud: 'debut', drapeaux: ['carnet-appele', 'elianne-recrutee'], extrait: 'Lisez, vous.' },
  { scene: 'ch4-conseil', noeud: 'debut', drapeaux: ['page-appele', 'elianne-recrutee'], extrait: "Combien d'autres nous avez-vous cachés" },
  { scene: 'ch6-orvan', noeud: 'debut', drapeaux: ['lettre-du-premier'], extrait: "J'en avais." },
  { scene: 'ch6-orvan', noeud: 'debut', drapeaux: ['arbre-orvan-vert'], extrait: 'vous avez trouvé la mienne' },
  { scene: 'ch6-orvan', noeud: 'debut', drapeaux: ['promesse-ecuyer'], extrait: "Lucan ne t'a jamais trahi" },
  { scene: 'ch6-orvan', noeud: 'debut', drapeaux: ['repos-ecuyer'], extrait: 'Où avez-vous trouvé ça' },
  ...['promesse-ecuyer', 'repos-ecuyer'].flatMap((d) => [
    { scene: 'ch6-orvan', noeud: 'debut', drapeaux: [d], extrait: "J'ai maudit son nom" },
    { scene: 'ch6-orvan', noeud: 'epargne', drapeaux: [d], extrait: 'Il chantait faux' },
    { scene: 'ch6-orvan', noeud: 'mort', drapeaux: [d], extrait: "un écuyer a fini d'attendre" },
  ]),
];

describe('Réactions aux quêtes « du monde »', () => {
  for (const r of REACTIONS) {
    it(`${r.scene} / ${r.noeud} : ${r.drapeaux.join(' + ')}`, () => {
      expect(textes(r.scene, r.noeud, r.drapeaux)).toContain(r.extrait);
      // sans l'un des drapeaux, la réplique ne s'affiche pas
      for (const d of r.drapeaux) expect(textes(r.scene, r.noeud, r.drapeaux.filter((x) => x !== d))).not.toContain(r.extrait);
    });
  }

  it("l'insigne de Lucan n'est montré que d'une seule façon", () => {
    const t = textes('ch6-orvan', 'debut', ['promesse-ecuyer']);
    expect(t).not.toContain('Où avez-vous trouvé ça');
  });
});
