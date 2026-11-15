import { db } from "../db/db";
import { ACCOUNT_TYPES, accountValue } from "./patrimoine";
import { computeTotals } from "./collection";

/* ============================================================
   Historique du patrimoine global : un point par jour (total +
   détail par catégorie), mis à jour avec les dernières valeurs
   connues du jour. Démarre à la mise en place de la courbe.
   ============================================================ */

function dayKey(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

/** Enregistre (ou met à jour) le point du jour. Sans effet si rien n'a changé. */
export async function recordWealthToday(): Promise<void> {
  const [accounts, positions, cards, sealed] = await Promise.all([
    db.accounts.toArray(),
    db.positions.toArray(),
    db.cards.toArray(),
    db.sealed.toArray(),
  ]);
  if (accounts.length === 0 && cards.length === 0 && sealed.length === 0) return;

  const round = (n: number) => Math.round(n * 100) / 100;
  const parts: Record<string, number> = {};
  for (const t of ACCOUNT_TYPES) {
    parts[t.value] = round(
      accounts
        .filter((a) => a.type === t.value && !a.shared)
        .reduce((s, a) => s + accountValue(a, positions), 0),
    );
  }
  parts.collection = round(computeTotals(cards, sealed).totalValue);
  const total = round(Object.values(parts).reduce((s, v) => s + v, 0));

  const day = dayKey();
  const prev = await db.wealthHistory.get(day);
  if (
    prev &&
    prev.total === total &&
    JSON.stringify(prev.parts) === JSON.stringify(parts)
  )
    return; // identique : pas d'écriture inutile (ni de synchro inutile)
  await db.wealthHistory.put({ id: day, date: day, total, parts, updatedAt: Date.now() });
}
