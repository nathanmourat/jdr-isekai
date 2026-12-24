import type { Combattant } from '../moteur/combat';

/** Vrai si le combattant dépense du mana (héros, compagnons) ; les ennemis ont une réserve illimitée. */
export function utiliseMana(c: Combattant): boolean {
  return c.manaMax > 0 && c.manaMax < 999;
}
