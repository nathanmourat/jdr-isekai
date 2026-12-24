/**
 * Combat en vue de côté : héros à gauche, ennemis à droite, deux rangs par camp.
 * La scène affiche un état du moteur (`afficher`) et anime les nouveaux événements.
 */
import Phaser from 'phaser';
import type { Combat, Combattant, EvenementCombat } from '../moteur/combat';
import type { Contenu } from '../contenu/types';
import { choisirFond } from './fonds';
import { utiliseMana } from './mana';
import { calqueProvisoire, cheminCombat, creerAnimations, echelleCase, LIGNES_ENNEMIS, LIGNES_HEROS, prechargerTout, textureProvisoire } from './sprites';

const L = 960, H = 540;

interface Vue {
  conteneur: Phaser.GameObjects.Container;
  /** Nom, niveau, barres de vie et de mana : dessinés au-dessus de tous les personnages, pour qu'un voisin ne les cache jamais. */
  etiquette: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Sprite;
  calque: Phaser.GameObjects.Sprite | null;
  barre: Phaser.GameObjects.Graphics;
  nom: Phaser.GameObjects.Text;
  cleTexture: string;
  anime: boolean;
  zone: Phaser.GameObjects.Zone;
  /** Le combattant a quitté le combat (fuite, invocation dissipée) : on ne peut plus cliquer dessus. */
  parti?: boolean;
  /** Icônes d'état avec le nombre de tours restants (☠3 🔥2). */
  etats: Phaser.GameObjects.Text;
  /** Haut de la silhouette visible, par rapport aux pieds (négatif) : marqueur « à vous » et icônes d'état au-dessus. */
  haut: number;
  /** Bulles vertes qui montent tant que le combattant est empoisonné. */
  bulles: Phaser.Time.TimerEvent | null;
  teinte: number | null;
}

/** Icône de chaque état, affichée au-dessus du combattant avec le nombre de tours restants. */
const ICONES_ETATS: Record<string, string> = {
  poison: '☠', brulure: '🔥', gel: '❄', immobilise: '⛓', sommeil: '💤', peur: '😱', silence: '🤐', provoque: '💢', marque: '🎯',
  furtif: '👁', bonus_degats: '⬆', bonus_defense: '🛡', bonus_initiative: '⬆', bonus_precision: '⬆', malus_defense: '⬇',
  regeneration: '✚', garde: '🛡', expose: '⬇', affaibli: '⬇',
};

/** Effet visuel (assets/effets/<id>.png) selon l'élément des dégâts. */
const EFFET_ELEMENT: Record<string, string> = { physique: 'entaille', feu: 'feu', glace: 'glace', foudre: 'foudre', sacre: 'sacre', ombre: 'ombre', poison: 'poison', arcane: 'rune' };
/** Effet visuel selon l'état posé. */
function effetEtat(etat: string | undefined): string {
  if (etat === 'poison') return 'poison';
  if (etat === 'brulure') return 'feu';
  if (etat === 'gel') return 'glace';
  if (etat === 'furtif') return 'ombre';
  if (etat === 'garde' || etat === 'bonus_defense') return 'bouclier';
  if (etat === 'regeneration') return 'soin';
  if (etat !== undefined && etat.startsWith('bonus')) return 'bonus';
  return 'malus';
}
/** Couleur de l'effet dessiné par le code quand l'image n'est pas encore livrée. */
const COULEUR_EFFET: Record<string, number> = {
  entaille: 0xffffff, impact: 0xf2d9a0, feu: 0xff7b2e, glace: 0x8fd3ff, foudre: 0xfff35c, soin: 0x7ee081, poison: 0x6fd36f, rune: 0x9fb7ff,
  bouclier: 0x7fb3ff, bonus: 0xffd166, malus: 0xb07ad6, critique: 0xffe14d, sacre: 0xffe9a8, ombre: 0x8e5bd6, invocation: 0xc9a7ff,
};

export interface OptionsCombat {
  echelle: number;
  tailleCombat: number;
  tailleBoss: number;
  tailleExploration: number;
  ciblesCliquables: string[];
  /** Contenu du jeu (table des fonds de combat). */
  contenu: Contenu;
  /** Décor du lieu où le combat a commencé : fond de secours si le fond de combat n'existe pas encore. */
  decorLieu: string | null;
  actif: string | null;
  surClic: (id: string) => void;
}

export class SceneCombat extends Phaser.Scene {
  private vues = new Map<string, Vue>();
  /** Image de fond, voile sombre et bande de sol (détruits ensemble quand le fond change). */
  private calquesFond: Phaser.GameObjects.GameObject[] = [];
  private contenu: Contenu | null = null;
  private fondCle = '';
  private nbEvenements = 0;
  private combatId = '';
  private pret = false;
  private enAttente: { combat: Combat; opts: OptionsCombat } | null = null;
  private marqueurActif: Phaser.GameObjects.Triangle | null = null;

  constructor() { super('combat'); }

  private tailles = { tailleCombat: 64, tailleBoss: 128, tailleExploration: 32 };

  init(data: Partial<{ tailleCombat: number; tailleBoss: number; tailleExploration: number }>) {
    this.tailles = { ...this.tailles, ...data };
  }

  preload() {
    prechargerTout(this, this.tailles.tailleCombat, this.tailles.tailleBoss, this.tailles.tailleExploration);
  }

  create() {
    this.pret = true;
    this.marqueurActif = this.add.triangle(0, 0, 0, 0, 16, 0, 8, 12, 0xffd166).setDepth(50).setVisible(false);
    this.tweens.add({ targets: this.marqueurActif, y: '+=6', yoyo: true, repeat: -1, duration: 400 });
    // Choix de la cible (test 4) : un seul gestionnaire pour toute la scène, qui prend le combattant le plus proche
    // du clic. Les zones de chaque combattant se chevauchaient (rang serré, zoom sur téléphone) et le dernier dessiné
    // « volait » le clic de son voisin.
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      const id = this.combattantSous(p.worldX, p.worldY);
      if (id && this.dernier) this.dernier.opts.surClic(id);
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const id = this.combattantSous(p.worldX, p.worldY);
      this.input.setDefaultCursor(id && this.dernier?.opts.ciblesCliquables.includes(id) ? 'pointer' : 'default');
    });
    // le cadre change de taille (téléphone tourné, fenêtre redimensionnée) : on réajuste le zoom
    this.scale.on(Phaser.Scale.Events.RESIZE, () => { if (this.majZoom() && this.dernier) this.afficher(this.dernier.combat, this.dernier.opts); });
    if (this.enAttente) { const e = this.enAttente; this.enAttente = null; this.afficher(e.combat, e.opts); }
  }

  // ───────────── Zoom sur l'action (écrans étroits) ─────────────
  /**
   * Sur un écran étroit (téléphone), le cadre de combat est réduit à la largeur de l'écran et les personnages
   * deviennent petits. On zoome alors la caméra sur la bande où se tiennent les combattants (on coupe le ciel
   * et les bords vides), et on rapproche un peu les combattants pour qu'ils restent dans le cadre.
   * Sur ordinateur (cadre de 700 px de large ou plus), rien ne change.
   */
  private zoom = 1;
  private dernier: { combat: Combat; opts: OptionsCombat } | null = null;
  /** Largeur affichée du cadre en dessous de laquelle on zoome, et force du zoom. */
  static readonly LARGEUR_ZOOM = 700;
  static readonly ZOOM_ETROIT = 1.3;
  /** Centre de la bande des combattants (pieds vers y = 355 à 390, têtes vers y = 160). */
  static readonly CENTRE_ACTION = { x: L / 2, y: 300 };

  /** Met la caméra au bon zoom. Renvoie true si le zoom a changé (il faut alors replacer les combattants). */
  private majZoom(): boolean {
    const largeur = this.scale.displaySize.width;
    const z = largeur > 0 && largeur < SceneCombat.LARGEUR_ZOOM ? SceneCombat.ZOOM_ETROIT : 1;
    const camera = this.cameras.main;
    camera.setZoom(z);
    if (z > 1) camera.centerOn(SceneCombat.CENTRE_ACTION.x, SceneCombat.CENTRE_ACTION.y);
    else camera.centerOn(L / 2, H / 2);
    const change = z !== this.zoom;
    this.zoom = z;
    return change;
  }

  afficher(combat: Combat, opts: OptionsCombat) {
    if (!this.pret) { this.enAttente = { combat, opts }; return; }
    this.dernier = { combat, opts };
    this.majZoom();
    if (combat.id !== this.combatId) this.reinitialiser(combat);
    this.contenu = opts.contenu;
    this.dessinerFond(combat.fond, opts.decorLieu);
    const positions = this.positions(combat, opts.echelle);
    for (const c of combat.combattants) {
      if (c.parti && !this.vues.has(c.id)) continue;
      const nouvelle = !this.vues.has(c.id);
      const vue = this.vues.get(c.id) ?? this.creerVue(c, opts);
      const p = positions.get(c.id);
      if (p) {
        if (nouvelle) vue.conteneur.y = p.y; // il entre par le côté, déjà à la bonne hauteur (au-dessus de son nom)
        this.tweens.add({ targets: vue.conteneur, x: p.x, y: p.y, duration: 250 });
        // l'étiquette (nom + barres) reste entière dans le cadre visible : avec beaucoup de héros, celui du bout
        // de la rangée était trop près du bord et la première lettre de son nom était rognée (« aya Lunecroc »)
        // À l'arrivée, le corps entre par le côté mais l'étiquette est posée tout de suite à sa place : elle glissait
        // depuis l'extérieur du cadre, et le nom restait coupé tant que l'entrée n'était pas finie (appareil lent).
        const x = this.xEtiquetteDansCadre(vue, p.x);
        if (nouvelle) vue.etiquette.setPosition(x, p.y);
        else this.tweens.add({ targets: vue.etiquette, x, y: p.y, duration: 250 });
      }
      const cliquable = opts.ciblesCliquables.includes(c.id);
      vue.parti = !!c.parti;
      vue.nom.setColor(cliquable ? '#ffd166' : '#f3ead7');
      this.majBarre(vue, c);
      this.majEtats(vue, c);
      if (c.parti && vue.conteneur.alpha > 0) this.tweens.add({ targets: [vue.conteneur, vue.etiquette], alpha: 0, duration: 500 });
      if (c.ko && !c.parti) { vue.conteneur.setAlpha(0.45); vue.etiquette.setAlpha(0.45); for (const o of corps(vue)) o.setAngle(c.camp === 'heros' ? -80 : 80); }
      else if (!c.parti) { vue.conteneur.setAlpha(1); vue.etiquette.setAlpha(1); for (const o of corps(vue)) o.setAngle(0); }
      // invisible (Pas d'ombre, se cacher) : le personnage devient semi-transparent
      const furtif = !c.ko && c.etats.some((e) => e.id === 'furtif');
      vue.sprite.setAlpha(furtif ? 0.4 : 1);
      vue.calque?.setAlpha(furtif ? 0.4 : 1);
    }
    // marqueur au-dessus du combattant qui doit jouer
    const actif = opts.actif ? this.vues.get(opts.actif) : null;
    if (actif && this.marqueurActif) {
      // au-dessus de la tête, quelle que soit la taille (un boss de 128 n'a plus le marqueur au milieu du corps)
      this.marqueurActif.setVisible(true).setPosition(actif.conteneur.x, actif.conteneur.y + actif.haut - 20);
    } else this.marqueurActif?.setVisible(false);
    this.animer(combat.evenements.slice(this.nbEvenements));
    this.nbEvenements = combat.evenements.length;
  }

  private boites = new Map<string, { haut: number; bas: number; taille: number } | null>();
  /**
   * Partie visible (pixels non transparents) de la première image d'une planche : haut et bas, en pixels de la case.
   * Lue une seule fois par planche (planches du groupe et silhouettes provisoires).
   */
  private boiteVisible(cle: string): { haut: number; bas: number; taille: number } | null {
    if (this.boites.has(cle)) return this.boites.get(cle)!;
    let res: { haut: number; bas: number; taille: number } | null = null;
    try {
      const f = this.textures.getFrame(cle, 0) ?? this.textures.getFrame(cle);
      const source = f?.source.image as CanvasImageSource | undefined;
      if (f && source) {
        const toile = document.createElement('canvas');
        toile.width = f.cutWidth; toile.height = f.cutHeight;
        const ctx = toile.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(source, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.cutWidth, f.cutHeight);
          const px = ctx.getImageData(0, 0, f.cutWidth, f.cutHeight).data;
          let haut = -1, bas = -1;
          for (let y = 0; y < f.cutHeight; y++) {
            for (let x = 0; x < f.cutWidth; x++) {
              if (px[(y * f.cutWidth + x) * 4 + 3] > 40) { if (haut < 0) haut = y; bas = y; break; }
            }
          }
          if (haut >= 0) res = { haut, bas, taille: f.cutHeight };
        }
      }
    } catch { res = null; }
    this.boites.set(cle, res);
    return res;
  }

  /** Position x de l'étiquette d'un combattant, décalée si besoin pour que le nom tienne entier dans le cadre visible. */
  private xEtiquetteDansCadre(v: Vue, x: number): number {
    const largeurVue = L / this.zoom;
    const gauche = this.zoom > 1 ? SceneCombat.CENTRE_ACTION.x - largeurVue / 2 : 0;
    const demi = Math.max(v.nom.width, 66) / 2 + 4;
    return Math.min(Math.max(x, gauche + demi), gauche + largeurVue - demi);
  }

  /**
   * Combattant sous un point du monde (coordonnées de la scène), ou null. Zone de clic : le corps du personnage
   * et son nom, au moins 44 × 44 px à l'écran (règle d'interface), le plus proche gagne quand deux zones se recouvrent.
   */
  combattantSous(x: number, y: number): string | null {
    const ecranVersMonde = this.scale.displayScale.x / (this.cameras.main.zoom || 1);
    const demiMin = 22 * ecranVersMonde;
    let meilleur: string | null = null;
    let distance = Infinity;
    for (const [id, v] of this.vues) {
      if (v.parti || v.conteneur.alpha <= 0.05) continue;
      const cx = v.conteneur.x;
      const haut = v.conteneur.y + v.zone.y - v.zone.height / 2;
      const bas = v.conteneur.y + Math.max(30, demiMin);   // le nom, sous les pieds, est cliquable aussi
      const demiL = Math.max(v.zone.width / 2, demiMin);
      const milieu = (haut + bas) / 2;
      const demiH = Math.max((bas - haut) / 2, demiMin);
      if (Math.abs(x - cx) > demiL || Math.abs(y - milieu) > demiH) continue;
      const d = Math.abs(x - cx) / demiL + Math.abs(y - milieu) / demiH * 0.5;
      if (d < distance) { distance = d; meilleur = id; }
    }
    return meilleur;
  }

  /** Centre du corps de chaque combattant visible, en pixels CSS dans le canvas (tests navigateur). */
  positionsEcran(): { id: string; x: number; y: number }[] {
    const cam = this.cameras.main;
    const d = this.scale.displayScale;
    const res: { id: string; x: number; y: number }[] = [];
    for (const [id, v] of this.vues) {
      if (v.parti || v.conteneur.alpha <= 0.05) continue;
      const wx = v.conteneur.x, wy = v.conteneur.y + v.zone.y;
      res.push({ id, x: ((wx - cam.worldView.x) * cam.zoom) / d.x, y: ((wy - cam.worldView.y) * cam.zoom) / d.y });
    }
    return res;
  }

  /**
   * Tests navigateur (mise à jour 5, point 2) : étiquette de nom de chaque combattant, en pixels CSS dans le canvas
   * (gauche, droite, haut, bas), avec le texte affiché et la largeur visible du canvas.
   */
  etiquettesEcran(): { id: string; texte: string; gauche: number; droite: number; haut: number; bas: number; largeur: number; hauteur: number; pieds: number; tete: number; barre: number; sol: number; marqueur: number | null }[] {
    const cam = this.cameras.main;
    const d = this.scale.displayScale;
    const versX = (wx: number) => ((wx - cam.worldView.x) * cam.zoom) / d.x;
    const versY = (wy: number) => ((wy - cam.worldView.y) * cam.zoom) / d.y;
    const res = [];
    for (const [id, v] of this.vues) {
      if (v.parti || v.conteneur.alpha <= 0.05) continue;
      const b = v.nom.getBounds();
      res.push({ id, texte: v.nom.text.replace(/\n/g, ' '), gauche: versX(b.left), droite: versX(b.right), haut: versY(b.top), bas: versY(b.bottom), largeur: (cam.width) / d.x, hauteur: cam.height / d.y,
        pieds: versY(v.conteneur.y), tete: versY(v.conteneur.y + v.haut), barre: versY(v.etiquette.y + 3), sol: versY(H * 0.62), marqueur: this.marqueurActif?.visible && Math.abs((this.marqueurActif.x) - v.conteneur.x) < 1 ? versY(this.marqueurActif.y) : null });
    }
    return res;
  }

  /** Tests navigateur (mise à jour 5, point 5) : image du corps et du calque de race de chaque héros, et leurs mouvements. */
  etatCalques(): { id: string; corps: string; calque: string; angleCorps: number; angleCalque: number; xCorps: number; xCalque: number }[] {
    const res = [];
    for (const [id, v] of this.vues) {
      if (!v.calque) continue;
      res.push({ id, corps: String(v.sprite.frame.name), calque: String(v.calque.frame.name), angleCorps: v.sprite.angle, angleCalque: v.calque.angle, xCorps: v.sprite.x, xCalque: v.calque.x });
    }
    return res;
  }

  /** Tests navigateur : fait jouer une animation (attaque, sort, touché…) à tous les héros, comme pendant un tour. */
  animerHeros(nom: string) {
    for (const v of this.vues.values()) if (v.calque) this.jouerAnim(v, nom);
  }

  /** Court message au-dessus d'un combattant (cible impossible : « Hors de portée »…). */
  signaler(id: string, texte: string) {
    const v = this.vues.get(id);
    if (!v) return;
    const t = this.add.text(v.conteneur.x, v.conteneur.y + v.zone.y - v.zone.height / 2 - 12, texte, {
      fontFamily: 'Source Sans 3', fontSize: '15px', color: '#ffd9a0', stroke: '#000', strokeThickness: 4, align: 'center', wordWrap: { width: 230 },
    }).setOrigin(0.5, 1).setDepth(70).setResolution(2);
    this.tweens.add({ targets: t, y: t.y - 14, alpha: 0, delay: 1800, duration: 400, onComplete: () => t.destroy() });
  }

  private reinitialiser(combat: Combat) {
    for (const v of this.vues.values()) { v.bulles?.remove(); v.conteneur.destroy(); v.etiquette.destroy(); }
    this.vues.clear();
    this.combatId = combat.id;
    this.nbEvenements = Math.max(0, combat.evenements.length - 12);
  }

  /**
   * Fond du combat : un combat a toujours un décor (chaîne de secours de `src/rendu/fonds.ts`).
   * Un décor de lieu utilisé comme fond est assombri et reçoit une bande de sol, pour que les combattants ressortent
   * et ne semblent pas flotter. Le dégradé n'est qu'un dernier recours, signalé seulement dans la console.
   */
  private dessinerFond(fond: string, decorLieu: string | null) {
    const cleFond = `${fond}|${decorLieu ?? ''}`;
    if (this.fondCle === cleFond) return;
    for (const o of this.calquesFond) o.destroy();
    this.calquesFond = [];
    this.fondCle = cleFond;
    const source = this.contenu ? choisirFond(this.contenu, fond, decorLieu, (chemin) => this.textures.exists(chemin)) : null;
    if (source) {
      const img = this.add.image(L / 2, H / 2, source.chemin).setDepth(-10);
      // remplir le cadre sans déformer l'image (le surplus est coupé)
      img.setScale(Math.max(L / img.width, H / img.height));
      this.calquesFond.push(img);
      if (source.decor) {
        // décor de lieu : assombri de 18 %, puis une bande de sol douce sous la ligne des pieds
        this.calquesFond.push(this.add.rectangle(L / 2, H / 2, L, H, 0x000000, 0.18).setDepth(-9));
        const sol = this.add.graphics().setDepth(-8);
        const haut = H * 0.62 - 12;
        sol.fillGradientStyle(0x1a140f, 0x1a140f, 0x1a140f, 0x1a140f, 0, 0, 0.5, 0.5).fillRect(0, haut, L, H - haut);
        this.calquesFond.push(sol);
      }
      if (source.etape > 1) console.info(`[combat] fond « ${fond} » : pas encore de assets/combat/fonds/${fond}.png, remplacé par ${source.chemin}`);
    } else {
      const g = this.add.graphics().setDepth(-10);
      const ciel = Phaser.Display.Color.HSLToColor(((fond.length * 47) % 360) / 360, 0.35, 0.22).color;
      g.fillGradientStyle(ciel, ciel, 0x0d0b12, 0x0d0b12, 1).fillRect(0, 0, L, H);
      g.fillStyle(0x2a2233, 1).fillRect(0, H * 0.66, L, H * 0.34);
      g.lineStyle(2, 0x3b3146, 1).lineBetween(0, H * 0.66, L, H * 0.66);
      this.calquesFond.push(g);
      console.warn(`[combat] aucun décor trouvé pour le fond « ${fond} » : dégradé provisoire (ajoutez assets/combat/fonds/${fond}.png)`);
    }
  }

  private positions(combat: Combat, echelle: number) {
    const res = new Map<string, { x: number; y: number }>();
    const sol = H * 0.62;
    for (const camp of ['heros', 'ennemis'] as const) {
      for (const rang of ['avant', 'arriere'] as const) {
        const liste = combat.combattants.filter((c) => c.camp === camp && c.rang === rang && !(c.parti && c.type === 'invocation'));
        const xBase = camp === 'heros' ? (rang === 'avant' ? L * 0.36 : L * 0.17) : (rang === 'avant' ? L * 0.64 : L * 0.83);
        // plusieurs combattants au même rang : étalés en largeur, en quinconce
        const pas = Math.min(80, 220 / Math.max(1, liste.length)) * (echelle / 2);
        // zoom sur l'action : on rapproche les combattants du centre pour qu'ils restent dans le cadre zoomé
        const serrer = this.zoom > 1 ? 0.95 / this.zoom : 1;
        liste.forEach((c, i) => {
          const dx = (i - (liste.length - 1) / 2) * pas;
          res.set(c.id, { x: L / 2 + (xBase + dx - L / 2) * serrer, y: sol + 20 + (i % 2) * 34 });
        });
      }
    }
    return res;
  }

  private creerVue(c: Combattant, opts: OptionsCombat): Vue {
    const versDroite = c.camp === 'heros';
    const chemin = cheminCombat(c.sprite);
    const taille = c.boss ? opts.tailleBoss : opts.tailleCombat;
    const lignes = c.type === 'heros' || c.type === 'compagnon' ? LIGNES_HEROS : LIGNES_ENNEMIS;
    const anime = creerAnimations(this, chemin, lignes);
    const cleTexture = anime ? chemin : textureProvisoire(this, c.refId, c.nom, taille, versDroite, c.boss);
    const sprite = this.add.sprite(0, 0, cleTexture).setOrigin(0.5, 1);
    // taille logique (64, ou 128 pour un boss) quelle que soit la résolution de la planche (HD : cases deux fois plus grandes)
    const echelle = opts.echelle * (c.echelle || 1);
    sprite.setScale(echelle * (anime ? echelleCase(this, chemin, taille) : 1));
    if (anime) sprite.play(`${chemin}:attente`);
    // une planche d'ennemi (tournée vers la gauche) utilisée côté héros : on la retourne
    if (anime && versDroite && chemin.startsWith('ennemis/')) sprite.setFlipX(true);
    if (c.teinte) sprite.setTint(Phaser.Display.Color.HexStringToColor(c.teinte).color);
    let calque: Phaser.GameObjects.Sprite | null = null;
    if (c.race && c.type === 'heros') {
      // héroïne : calque féminin de sa race s'il existe (naine : tresses au lieu de la barbe), sinon le calque commun
      const cheminFeminin = `personnages/races/${c.race}/calque-combat-f`;
      const cheminCalque = c.sexe === 'f' && this.textures.exists(cheminFeminin) ? cheminFeminin : `personnages/races/${c.race}/calque-combat`;
      const calqueAnime = anime && creerAnimations(this, cheminCalque, LIGNES_HEROS);
      const cleCalque = calqueAnime ? cheminCalque : calqueProvisoire(this, c.race, taille, versDroite);
      if (cleCalque) {
        calque = this.add.sprite(0, 0, cleCalque).setOrigin(0.5, 1).setScale(echelle * (calqueAnime ? echelleCase(this, cheminCalque, taille) : 1));
        // Mise à jour 5, point 5 : le calque de race (barbe, oreilles, cornes, queue) ne joue pas sa propre animation,
        // il recopie l'image du corps à chaque changement (attente, attaque, sort, touché, K.O.) : les planches ont les
        // mêmes cases, image par image (NOTE-CALQUES.md). Avant, seul le corps jouait l'attaque et la barbe restait
        // sur « attente ».
        if (calqueAnime) {
          const c2 = calque;
          const suivre = () => { if (c2.texture.has(sprite.frame.name)) c2.setFrame(sprite.frame.name); };
          for (const ev of ['animationstart', 'animationupdate', 'animationrepeat', 'animationrestart', 'animationcomplete']) sprite.on(ev, suivre);
          suivre();
        }
      }
    }
    const barre = this.add.graphics();
    // les ennemis affichent leur niveau à côté de leur nom ; un nom long passe sur deux lignes pour ne pas recouvrir le voisin
    const libelleNom = c.camp === 'ennemis' ? `${c.nom} · Niv. ${c.niveau}` : c.nom;
    const nom = this.add.text(0, 10, libelleNom, { fontFamily: 'Source Sans 3', fontSize: '13px', color: '#f3ead7', stroke: '#000', strokeThickness: 3, align: 'center', wordWrap: { width: 120 } }).setOrigin(0.5, 0).setResolution(2);
    // un nom n'est jamais coupé : s'il reste trop large (un seul long mot), la police réduit jusqu'à 80 %
    for (let px = 13; nom.width > 124 && px > 10.4; ) { px -= 0.5; nom.setFontSize(px); }
    // Mise à jour 5, point 4 : les pieds visibles du dessin sont posés sur la ligne du conteneur, juste au-dessus du
    // nom et des barres. Avant, le bas de la CASE était posé là : un dessin qui ne touche pas le bas de sa case
    // (silhouette provisoire d'un boss : 1/8 de vide) flottait au-dessus de son nom.
    const boite = this.boiteVisible(cleTexture);
    const echelleY = sprite.scaleY;
    let haut = -taille * echelle;
    if (boite) {
      const decalage = (boite.taille - 1 - boite.bas) * echelleY;
      sprite.setY(decalage);
      calque?.setY(decalage);
      haut = -(boite.bas - boite.haut + 1) * echelleY;
    }
    const zone = this.add.zone(0, haut / 2, taille * echelle * 0.7, -haut);
    const etats = this.add.text(0, haut - 6, '', { fontFamily: 'Source Sans 3', fontSize: '14px', color: '#f3ead7', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5, 1).setResolution(2);
    const items: Phaser.GameObjects.GameObject[] = [sprite];
    if (calque) items.push(calque);
    items.push(zone, etats);
    const conteneur = this.add.container(versDroite ? -100 : L + 100, H * 0.7, items);
    conteneur.setDepth(10);
    const etiquette = this.add.container(conteneur.x, conteneur.y, [barre, nom]).setDepth(40);
    const v: Vue = { conteneur, etiquette, sprite, calque, barre, nom, cleTexture, anime, zone, etats, haut, bulles: null, teinte: c.teinte ? Phaser.Display.Color.HexStringToColor(c.teinte).color : null };
    this.vues.set(c.id, v);
    return v;
  }

  private majBarre(v: Vue, c: Combattant) {
    const l = 64, y = 4;
    v.barre.clear();
    v.barre.fillStyle(0x000000, 0.7).fillRect(-l / 2 - 1, y - 1, l + 2, 7);
    const ratio = Math.max(0, c.pv / c.pvMax);
    v.barre.fillStyle(ratio > 0.5 ? 0x4caf50 : ratio > 0.25 ? 0xf2a33a : 0xd9473b, 1).fillRect(-l / 2, y, l * ratio, 5);
    if (c.bouclier > 0) v.barre.fillStyle(0x7fb3ff, 1).fillRect(-l / 2, y - 3, Math.min(l, l * c.bouclier / c.pvMax), 2);
    // barre de mana bleue sous la barre de vie (les ennemis ont un mana illimité : pas de barre)
    const aMana = utiliseMana(c);
    if (aMana) {
      const ym = y + 7;
      v.barre.fillStyle(0x000000, 0.7).fillRect(-l / 2 - 1, ym - 1, l + 2, 6);
      v.barre.fillStyle(0x4f8dff, 1).fillRect(-l / 2, ym, l * Math.max(0, Math.min(1, c.mana / c.manaMax)), 4);
    }
    v.nom.setY(aMana ? 17 : 10);
  }

  /** États visibles : icônes avec tours restants, teinte verte et bulles pour le poison. */
  private majEtats(v: Vue, c: Combattant) {
    const morceaux = c.ko ? [] : c.etats.map((e) => `${ICONES_ETATS[e.id] ?? '•'}${e.duree > 50 ? '' : e.duree}${e.cumul > 1 ? `×${e.cumul}` : ''}`);
    v.etats.setText(morceaux.join(' '));
    const empoisonne = !c.ko && c.etats.some((e) => e.id === 'poison');
    if (empoisonne) v.sprite.setTint(0x9be89b);
    else if (v.teinte !== null) v.sprite.setTint(v.teinte);
    else v.sprite.clearTint();
    // le calque prend le vert du poison avec le corps, mais jamais la teinte de peau (barbe, cornes : couleur fixe)
    if (empoisonne) v.calque?.setTint(0x9be89b);
    else v.calque?.clearTint();
    if (empoisonne && !v.bulles) {
      v.bulles = this.time.addEvent({ delay: 420, loop: true, callback: () => {
        const b = this.add.circle(v.conteneur.x + Phaser.Math.Between(-18, 18), v.conteneur.y - Phaser.Math.Between(20, 60), Phaser.Math.Between(2, 5), 0x6fd36f, 0.85).setDepth(54);
        this.tweens.add({ targets: b, y: b.y - 38, alpha: 0, duration: 800, onComplete: () => b.destroy() });
      } });
    } else if (!empoisonne && v.bulles) { v.bulles.remove(); v.bulles = null; }
  }

  private jouerAnim(v: Vue, nom: string) {
    if (!v.anime) return;
    const k = `${v.cleTexture}:${nom}`;
    if (!this.anims.exists(k)) return;
    v.sprite.play(k);
    v.sprite.once('animationcomplete', () => { if (this.anims.exists(`${v.cleTexture}:attente`)) v.sprite.play(`${v.cleTexture}:attente`); });
  }

  private animer(evts: EvenementCombat[]) {
    evts.slice(-30).forEach((e, i) => {
      this.time.delayedCall(i * 140, () => {
        const src = e.source ? this.vues.get(e.source) : undefined;
        const cib = e.cible ? this.vues.get(e.cible) : undefined;
        if (e.type === 'action' && src) {
          // le personnage joue sa ligne « attaque » (attaque de base) ou « sort » (compétence, objet)
          const dir = src.conteneur.x < L / 2 ? 1 : -1;
          const attaque = e.competence === 'attaque';
          this.tweens.add({ targets: src.conteneur, x: src.conteneur.x + (attaque ? 34 : 14) * dir, yoyo: true, duration: attaque ? 130 : 180 });
          this.jouerAnim(src, attaque ? 'attaque' : 'sort');
          if (!attaque && e.competence !== undefined) this.effet(src, 'rune', 0.9); // la compétence se « charge » sur le lanceur
        }
        if ((e.type === 'degats' || e.type === 'soin' || e.type === 'bouclier') && cib && e.valeur !== undefined) {
          const surLaDuree = e.type === 'degats' && e.etat !== undefined; // poison, brûlure : « −3 poison »
          const couleurTexte = e.type === 'soin' ? '#7ee081' : e.type === 'bouclier' ? '#7fb3ff' : e.etat === 'poison' ? '#8fe38f' : e.etat === 'brulure' ? '#ff9c4a' : e.critique ? '#ffd166' : '#ff6b5b';
          const libelle = `${e.type === 'soin' ? '+' : e.type === 'bouclier' ? '◇' : '−'}${e.valeur}${surLaDuree ? (e.etat === 'poison' ? ' poison' : ' brûlure') : ''}${e.critique ? ' !' : ''}`;
          const t = this.add.text(cib.conteneur.x, cib.conteneur.y - 70, libelle, {
            fontFamily: 'Pixelify Sans', fontSize: e.critique ? '26px' : '20px', color: couleurTexte, stroke: '#000', strokeThickness: 4,
          }).setOrigin(0.5).setDepth(60);
          this.tweens.add({ targets: t, y: t.y - 40, alpha: 0, duration: 900, onComplete: () => t.destroy() });
          if (e.type === 'degats') {
            this.tweens.add({ targets: corps(cib), x: { from: -4, to: 4 }, yoyo: true, repeat: 2, duration: 40, onComplete: () => corps(cib).forEach((o) => o.setX(0)) });
            this.jouerAnim(cib, 'touche');
            this.effet(cib, e.effet ?? EFFET_ELEMENT[e.element ?? 'physique'] ?? 'impact');
            if (e.critique) this.time.delayedCall(120, () => this.effet(cib, 'critique', 1.9));
          } else this.effet(cib, e.type === 'soin' ? 'soin' : 'bouclier');
        }
        if (e.type === 'etat' && cib) this.effet(cib, effetEtat(e.etat));
        if (e.type === 'invocation' && cib) this.effet(cib, 'invocation', 1.8);
        if (e.type === 'rate' && cib) {
          const t = this.add.text(cib.conteneur.x, cib.conteneur.y - 70, 'Raté', { fontFamily: 'Pixelify Sans', fontSize: '18px', color: '#c9c3d6', stroke: '#000', strokeThickness: 4 }).setOrigin(0.5).setDepth(60);
          this.tweens.add({ targets: t, y: t.y - 30, alpha: 0, duration: 800, onComplete: () => t.destroy() });
          // la cible esquive d'un petit pas en arrière
          const dir = cib.conteneur.x < L / 2 ? -1 : 1;
          this.tweens.add({ targets: corps(cib), x: 10 * dir, yoyo: true, duration: 110, onComplete: () => corps(cib).forEach((o) => o.setX(0)) });
        }
        if (e.type === 'ko' && cib) this.jouerAnim(cib, 'ko');
      });
    });
  }

  /** Joue un effet sur un combattant : l'image assets/effets/<nom>.png si elle est livrée, sinon un effet dessiné par le code. */
  private effet(cib: Vue, nom: string, echelle = 1.5) {
    const cle = `effets/${nom}`;
    const x = cib.conteneur.x, y = cib.conteneur.y - 50;
    if (this.textures.exists(cle)) {
      const k = `${cle}:anim`;
      if (!this.anims.exists(k)) this.anims.create({ key: k, frames: this.anims.generateFrameNumbers(cle, {}), frameRate: 16 });
      const s = this.add.sprite(x, y, cle).setDepth(55).setScale(echelle);
      s.play(k);
      s.once('animationcomplete', () => s.destroy());
      return;
    }
    const couleur = COULEUR_EFFET[nom] ?? 0xffffff;
    if (nom === 'entaille' || nom === 'critique') {
      // trait(s) en diagonale
      const g = this.add.graphics().setDepth(55);
      g.lineStyle(nom === 'critique' ? 6 : 4, couleur, 1).lineBetween(x - 26, y - 22, x + 26, y + 22);
      if (nom === 'critique') g.lineBetween(x + 26, y - 22, x - 26, y + 22);
      this.tweens.add({ targets: g, alpha: 0, duration: 320, onComplete: () => g.destroy() });
    } else if (nom === 'bouclier') {
      const g = this.add.graphics().setDepth(55);
      g.lineStyle(4, couleur, 0.9).strokeCircle(x, y, 30);
      this.tweens.add({ targets: g, alpha: 0, duration: 500, onComplete: () => g.destroy() });
    } else if (nom === 'soin' || nom === 'bonus' || nom === 'malus' || nom === 'invocation' || nom === 'poison') {
      // particules qui montent (soin, bonus, invocation, poison) ou qui descendent (malus)
      const sens = nom === 'malus' ? 1 : -1;
      for (let n = 0; n < 6; n++) {
        const p = this.add.circle(x + Phaser.Math.Between(-24, 24), y + Phaser.Math.Between(-10, 20) - sens * 16, Phaser.Math.Between(3, 5), couleur, 0.9).setDepth(55);
        this.tweens.add({ targets: p, y: p.y + sens * 40, alpha: 0, duration: 500 + n * 40, onComplete: () => p.destroy() });
      }
    } else {
      // impact, feu, glace, foudre, rune, sacré, ombre : un éclat qui s'élargit
      const c = this.add.circle(x, y, 10, couleur, 0.8).setDepth(55);
      this.tweens.add({ targets: c, radius: 22 * echelle, alpha: 0, duration: 300, onComplete: () => c.destroy() });
    }
  }
}
/** Le corps d'un combattant et son calque de race : ils bougent toujours ensemble (secousse, esquive, K.O.). */
function corps(v: { sprite: Phaser.GameObjects.Sprite; calque: Phaser.GameObjects.Sprite | null }): Phaser.GameObjects.Sprite[] {
  return v.calque ? [v.sprite, v.calque] : [v.sprite];
}
