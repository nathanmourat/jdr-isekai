/**
 * Chargement de Phaser et des scènes de combat et de donjon, dans un fichier séparé du reste du site.
 * Il est demandé à l'avance dès que l'écran de jeu est affiché : au premier combat, il est déjà là.
 */
import type PhaserType from 'phaser';
import type { SceneCombat } from '../rendu/SceneCombat';
import type { SceneDonjon } from '../rendu/SceneDonjon';

interface ModulePhaser { Phaser: typeof PhaserType; SceneCombat: typeof SceneCombat; SceneDonjon: typeof SceneDonjon }
let promesse: Promise<ModulePhaser> | null = null;

export function chargerPhaser(): Promise<ModulePhaser> {
  promesse ??= Promise.all([import('phaser'), import('../rendu/SceneCombat'), import('../rendu/SceneDonjon')])
    .then(([p, c, d]) => ({ Phaser: p.default, SceneCombat: c.SceneCombat, SceneDonjon: d.SceneDonjon }))
    .catch((e) => { promesse = null; throw e; }); // réseau coupé : l'essai suivant recommence
  return promesse;
}
