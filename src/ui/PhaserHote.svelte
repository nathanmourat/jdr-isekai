<script lang="ts">
  /**
   * Héberge le jeu Phaser (scènes combat et donjon) dans un cadre 16:9 adaptable.
   * Phaser pèse plus d'un tiers du site : il est téléchargé à part (`chargerPhaser`), pas à l'ouverture de la page.
   */
  import type Phaser from 'phaser';
  import { onDestroy, onMount } from 'svelte';
  import type { SceneCombat } from '../rendu/SceneCombat';
  import type { SceneDonjon } from '../rendu/SceneDonjon';
  import { chargerPhaser } from './phaser';
  import { jeu } from './jeu.svelte';

  /** `plein` : le cadre remplit tout l'espace (écran de jeu plein écran) ; Phaser garde le 16:9 et centre l'image. */
  let { scene, surPret, plein = false }: { scene: 'combat' | 'donjon'; surPret: (s: SceneCombat | SceneDonjon) => void; plein?: boolean } = $props();
  let cadre: HTMLDivElement;
  let game: Phaser.Game | null = null;
  let ferme = false;
  let echec = $state(false);

  onMount(demarrer);

  async function demarrer() {
    echec = false;
    let module: Awaited<ReturnType<typeof chargerPhaser>>;
    try { module = await chargerPhaser(); } catch { echec = true; return; }
    if (ferme) return; // le joueur a déjà quitté l'écran pendant le chargement
    const { Phaser, SceneCombat, SceneDonjon } = module;
    const g = jeu.contenu!.config.graphismes;
    const tailles = { tailleCombat: g.taille_sprite_combat ?? 64, tailleBoss: g.taille_sprite_boss ?? 128, tailleExploration: g.taille_sprite_exploration ?? 32 };
    game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: cadre,
      width: 960,
      height: 540,
      backgroundColor: '#0d0b12',
      pixelArt: true,
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      scene: [],
      banner: false,
    });
    const s = scene === 'combat' ? new SceneCombat() : new SceneDonjon();
    game.scene.add(scene, s, true, tailles);
    surPret(s);
  }

  onDestroy(() => { ferme = true; game?.destroy(true); });
</script>

<div class="cadre" class:plein bind:this={cadre}>
  {#if echec}<p class="echec">L'image n'a pas pu être téléchargée (connexion ?). <button onclick={demarrer}>Réessayer</button></p>{/if}
</div>

<style>
  .cadre { width: 100%; min-width: 0; aspect-ratio: 16 / 9; max-height: 70dvh; background: #0d0b12; border-radius: var(--rayon); overflow: hidden; border: 1px solid var(--bord); }
  .cadre.plein { position: absolute; inset: 0; width: 100%; height: 100%; aspect-ratio: auto; max-height: none; border: none; border-radius: 0; background: #07060a; }
  .echec { position: absolute; inset: 40% 0 auto; margin: 0; text-align: center; }
</style>
