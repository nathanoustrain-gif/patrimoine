import { db, type Card, type Sealed, type Snapshot } from "../db/db";

/**
 * Part de la valeur Near Mint conservée selon l'état (échelle Cardmarket).
 * Moyenne de quatre barèmes publics (PokeScope, Rare Candy, Eyevo TCG,
 * Scan Pokémon ; relevés le 2026-12-28), exprimés en échelle américaine :
 *   Lightly Played ≈ 71 %, Moderately ≈ 46 %, Heavily ≈ 28 %, Damaged ≈ 15 %.
 * Équivalences : EX = Lightly ; GD et LP européens encadrent Moderately ;
 * PL = Heavily ; PO = Damaged. Une carte précise peut s'en écarter.
 */
export const CONDITION_FACTOR: Record<string, number> = {
  MT: 1,
  NM: 1,
  EX: 0.7,
  GD: 0.5,
  LP: 0.38,
  PL: 0.27,
  PO: 0.15,
};

export function conditionFactor(cond?: string): number {
  if (!cond) return 1;
  return CONDITION_FACTOR[cond] ?? 1;
}

/** Prix plancher : une carte ne se vend pas moins de 2 centimes sur Cardmarket. */
const MIN_PRICE = 0.02;

/** Cote ajustée à l'état de la carte. */
export function priceForCondition(market: number, cond?: string): number {
  if (market <= 0) return 0;
  return Math.max(MIN_PRICE, market * conditionFactor(cond));
}

/**
 * Prix de marché effectif d'une carte.
 * - prix forcé (manualPrice) prioritaire, tel quel
 * - sinon prix marché ajusté selon l'état de la carte
 */
export function cardPrice(c: Card): number {
  if (c.manualPrice != null) return c.manualPrice;
  if (c.marketPrice == null) return 0;
  return priceForCondition(c.marketPrice, c.condition);
}

export function sealedPrice(s: Sealed): number {
  return s.marketPrice ?? 0;
}

export interface Totals {
  cardsValue: number;
  sealedValue: number;
  totalValue: number;
  cardsCost: number;
  sealedCost: number;
  totalCost: number;
  pv: number;
  pvPct: number | null;
}

export function computeTotals(cards: Card[], sealed: Sealed[]): Totals {
  const cardsValue = cards.reduce((s, c) => s + c.quantity * cardPrice(c), 0);
  const sealedValue = sealed.reduce((s, c) => s + c.quantity * sealedPrice(c), 0);
  const cardsCost = cards.reduce(
    (s, c) => s + c.quantity * (c.purchasePrice || 0),
    0,
  );
  const sealedCost = sealed.reduce(
    (s, c) => s + c.quantity * (c.purchasePrice || 0),
    0,
  );
  const totalValue = cardsValue + sealedValue;
  const totalCost = cardsCost + sealedCost;
  const pv = totalValue - totalCost;
  return {
    cardsValue,
    sealedValue,
    totalValue,
    cardsCost,
    sealedCost,
    totalCost,
    pv,
    pvPct: totalCost > 0 ? (pv / totalCost) * 100 : null,
  };
}

function dayKey(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Enregistre (ou met à jour) l'instantané du jour avec les valeurs courantes.
 * Un seul snapshot par jour, mis à jour avec la dernière valeur connue.
 */
export async function upsertTodaySnapshot(): Promise<void> {
  const [cards, sealed] = await Promise.all([
    db.cards.toArray(),
    db.sealed.toArray(),
  ]);
  if (cards.length === 0 && sealed.length === 0) return;
  const t = computeTotals(cards, sealed);
  const snap: Snapshot = {
    id: "snap-" + dayKey(),
    date: Date.now(),
    cardsValue: t.cardsValue,
    sealedValue: t.sealedValue,
    totalValue: t.totalValue,
    totalCost: t.totalCost,
  };
  await db.snapshots.put(snap);
}
