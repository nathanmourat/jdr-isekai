/** Règles de la pile de notifications (sans affichage, testées dans tests/notifications.test.ts). */
export interface Notif {
  id: number;
  texte: string;
  /** gain, perte, info ou message (couleur). */
  sorte: string;
  icone: string | null;
  /** Message d'histoire (s'efface quand on change d'écran), et non un gain. */
  message: boolean;
  /** Heure d'apparition et heure de disparition (ms) ; 0 tant qu'elle attend. */
  debut: number;
  fin: number;
}

export const MAX_VISIBLES = 4;
export const DUREE_GAIN_MS = 5000;
export const DUREE_MESSAGE_MS = 6000;
/** Temps minimal à l'écran : pile pleine ou changement d'écran, une notification reste lisible au moins ce temps. */
export const LISIBLE_MS = 1500;

/** Temps encore accordé à un message quand on change d'écran. */
export function dureeRestante(n: Notif, maintenant: number): number {
  return Math.max(0, n.debut + LISIBLE_MS - maintenant);
}

/**
 * Nouvel état de la pile : les notifications finies partent, celles qui attendent entrent ; si la pile est pleine,
 * la plus ancienne cède sa place dès qu'elle a été lisible assez longtemps. `dans` : délai avant le prochain changement.
 */
export function prochainPas(visibles: Notif[], attente: Notif[], maintenant: number): { visibles: Notif[]; attente: Notif[]; change: boolean; dans: number | null } {
  let v = visibles.filter((n) => n.fin > maintenant);
  const a = attente.slice();
  let change = v.length !== visibles.length;
  while (a.length) {
    if (v.length >= MAX_VISIBLES) {
      if (v[0].debut + LISIBLE_MS > maintenant) break;
      v = v.slice(1);
    }
    const n = a.shift()!;
    v = [...v, { ...n, debut: maintenant, fin: maintenant + (n.message ? DUREE_MESSAGE_MS : DUREE_GAIN_MS) }];
    change = true;
  }
  const echeances = v.map((n) => n.fin);
  if (a.length) echeances.push(v[0].debut + LISIBLE_MS);
  return { visibles: v, attente: a, change, dans: echeances.length ? Math.max(0, Math.min(...echeances) - maintenant) : null };
}
