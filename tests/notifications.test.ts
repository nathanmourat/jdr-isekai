import { describe, expect, it } from 'vitest';
import { DUREE_GAIN_MS, dureeRestante, LISIBLE_MS, MAX_VISIBLES, prochainPas, type Notif } from '../src/ui/pileNotifs';

const n = (id: number, message = false): Notif => ({ id, texte: `n${id}`, sorte: message ? 'message' : 'gain', icone: null, message, debut: 0, fin: 0 });

describe('pile de notifications (gains et messages ensemble)', () => {
  it('quatre au plus ; la plus ancienne part en premier, et aucune ne se perd', () => {
    let v: Notif[] = [], a = [1, 2, 3, 4, 5, 6].map((i) => n(i, i > 3)), t = 1000;
    const vues = new Set<number>();
    for (let garde = 0; garde < 50; garde++) {
      const pas = prochainPas(v, a, t);
      v = pas.visibles; a = pas.attente;
      expect(v.length).toBeLessThanOrEqual(MAX_VISIBLES);
      expect(v.map((x) => x.id)).toEqual(v.map((x) => x.id).slice().sort((x, y) => x - y));
      for (const x of v) vues.add(x.id);
      if (pas.dans === null) break;
      t += pas.dans;
    }
    expect([...vues]).toEqual([1, 2, 3, 4, 5, 6]);
    expect(v).toEqual([]);
  });

  it('une notification pleine pile reste lisible avant de céder sa place', () => {
    const plein = prochainPas([], [n(1), n(2), n(3), n(4)], 0).visibles;
    const tot = prochainPas(plein, [n(5)], LISIBLE_MS - 1);
    expect(tot.visibles.map((x) => x.id)).toEqual([1, 2, 3, 4]);
    expect(tot.dans).toBe(1);
    expect(prochainPas(plein, [n(5)], LISIBLE_MS).visibles.map((x) => x.id)).toEqual([2, 3, 4, 5]);
  });

  it("changement d'écran : un ancien message part tout de suite, un message tout frais reste lisible", () => {
    const [m] = prochainPas([], [n(1, true)], 0).visibles;
    expect(dureeRestante(m, 200)).toBe(LISIBLE_MS - 200);
    expect(dureeRestante(m, 4000)).toBe(0);
    expect(prochainPas([{ ...m, fin: 4000 }], [], 4000).visibles).toEqual([]);
  });

  it('un gain part après sa durée', () => {
    const v = prochainPas([], [n(1)], 0);
    expect(v.dans).toBe(DUREE_GAIN_MS);
    expect(prochainPas(v.visibles, [], DUREE_GAIN_MS)).toMatchObject({ visibles: [], dans: null, change: true });
  });
});
