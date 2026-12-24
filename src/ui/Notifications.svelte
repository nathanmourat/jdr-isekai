<script lang="ts">
  /**
   * Notifications en haut à droite : gains (« +20 or ») et messages (« Daleko rejoint l'histoire ») dans UNE seule pile.
   * Quatre au plus à l'écran, la plus ancienne part en premier ; les suivantes attendent leur tour (rien n'est perdu).
   * Quand on change d'écran (`ecran`), les messages de l'écran précédent s'effacent. L'historique reste dans le Journal.
   * Chaque joueur voit les gains de son héros (et des héros joués sur cet appareil) ; un gain de groupe, tout le monde le voit.
   */
  import { onDestroy, untrack } from 'svelte';
  import { jeu } from './jeu.svelte';
  import { urlAsset } from '../rendu/assets';
  import { MAX_VISIBLES, dureeRestante, prochainPas, type Notif } from './pileNotifs';

  let { ecran }: { ecran: string } = $props();

  let visibles = $state.raw<Notif[]>([]);
  let attente: Notif[] = [];
  let compteur = 0;
  let dernierGain = jeu.gains.at(-1)?.id ?? 0; // on ne rejoue pas les gains d'avant l'ouverture de l'écran
  let derniereAction = -1;
  let ecranVu: string | null = null;
  /** Nouveautés arrivées pendant un lancer de dé : elles attendent la fin de l'animation (elles dévoileraient le résultat). */
  let retenues: Notif[] = [];
  let minuteur: ReturnType<typeof setTimeout> | undefined;

  function avancer() {
    clearTimeout(minuteur);
    const pas = prochainPas(visibles, attente, Date.now());
    if (pas.change) { visibles = pas.visibles; attente = pas.attente; }
    if (pas.dans !== null) minuteur = setTimeout(avancer, pas.dans);
  }
  onDestroy(() => clearTimeout(minuteur));

  $effect(() => {
    const etat = jeu.etat;
    const pause = jeu.pauseNotifications;
    const gains = jeu.gains;
    if (ecran !== ecranVu) {
      // les messages de l'écran précédent s'effacent (un message tout juste arrivé garde le temps d'être lu)
      const t = Date.now();
      if (ecranVu !== null) visibles = untrack(() => visibles).map((n) => (n.message ? { ...n, fin: Math.min(n.fin, t + dureeRestante(n, t)) } : n));
      ecranVu = ecran;
    }
    const miens = new Set(jeu.joueursLocaux.map((j) => etat?.joueurs[j]?.herosId).filter(Boolean));
    for (const g of gains) {
      if (g.id <= dernierGain) continue;
      dernierGain = g.id;
      if (g.heros !== null && !miens.has(g.heros)) continue;
      retenues.push({ id: ++compteur, texte: g.texte, sorte: g.sorte, icone: g.objet ? urlAsset(`icones/objets/${g.objet}`) : null, message: false, debut: 0, fin: 0 });
    }
    if (etat && etat.numeroAction !== derniereAction) {
      const premier = derniereAction === -1;
      derniereAction = etat.numeroAction;
      // à l'ouverture d'une partie, on ne rejoue pas les anciens messages
      if (!premier) for (const texte of etat.dernieresNouvelles) retenues.push({ id: ++compteur, texte, sorte: 'message', icone: null, message: true, debut: 0, fin: 0 });
    }
    if (!pause && retenues.length) { attente = [...attente, ...retenues]; retenues = []; }
    untrack(avancer);
  });
</script>

{#if visibles.length}
  <aside class="pile-notifs" aria-live="polite" data-max={MAX_VISIBLES}>
    {#each visibles as v (v.id)}
      <p class={v.sorte}>{#if v.icone}<img class="pixel" src={v.icone} alt="" />{/if}<span>{v.texte}</span></p>
    {/each}
  </aside>
{/if}

<style>
  .pile-notifs { position: fixed; right: 0.6rem; top: 3.4rem; z-index: 95; display: grid; gap: 0.35rem; justify-items: end; pointer-events: none; max-width: min(340px, calc(100vw - 1.2rem)); }
  p { margin: 0; display: flex; align-items: center; gap: 0.4rem; padding: 0.3rem 0.7rem; border-radius: 999px; background: #14111cf0; border: 1px solid var(--bord); font-weight: 700; font-size: 0.92rem; box-shadow: var(--ombre); animation: entree 0.18s ease-out; }
  p.gain { color: #8fe38f; border-color: #2f6b3a; }
  p.perte { color: #ff8f84; border-color: #7a2f2a; }
  p.info { color: var(--or-2); border-color: var(--or); }
  p.message { font-weight: 400; border-radius: var(--rayon); border-color: var(--or); padding: 0.45rem 0.8rem; background: var(--fond-2); }
  img { width: 24px; height: 24px; image-rendering: pixelated; }
  @keyframes entree { from { opacity: 0; transform: translateX(12px); } }
  @media (prefers-reduced-motion: reduce) { p { animation: none; } }
</style>
