import { db, type PositionHistory } from "../db/db";
import type { Point } from "../components/charts/LineChart";

/* ============================================================
   Historique du prix unitaire des positions (Bourse & Crypto).
   Un point par position et par jour, enregistré à l'ouverture de
   l'onglet et à chaque rafraîchissement. L'historique démarre à
   la mise en place (pas de données passées).
   - position manuelle : clé = id de la position
   - actif synchronisé (OKX…) : clé = "accountId:SYMBOLE"
   ============================================================ */

function dayKey(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

export function assetKey(accountId: string, symbol: string): string {
  return accountId + ":" + symbol;
}

/** Enregistre le point du jour pour toutes les positions ayant un prix. */
export async function recordPositionsToday(): Promise<void> {
  const [positions, accounts] = await Promise.all([
    db.positions.toArray(),
    db.accounts.toArray(),
  ]);
  const day = dayKey();
  const points: PositionHistory[] = [];
  for (const p of positions) {
    if (p.currentPrice && p.currentPrice > 0)
      points.push({ id: p.id + ":" + day, key: p.id, date: day, price: p.currentPrice });
  }
  for (const a of accounts) {
    if (!a.exchange) continue;
    for (const as of a.exchangeAssets ?? []) {
      if (as.eur != null && as.amount > 0) {
        const key = assetKey(a.id, as.symbol);
        points.push({ id: key + ":" + day, key, date: day, price: as.eur / as.amount });
      }
    }
  }
  if (points.length) await db.positionHistory.bulkPut(points);
}

/** Historique d'une position, trié par date, au format LineChart. */
export async function getPositionHistory(key: string): Promise<Point[]> {
  const rows = await db.positionHistory.where("key").equals(key).toArray();
  rows.sort((a, b) => a.date.localeCompare(b.date));
  return rows.map((r) => ({ date: new Date(r.date).getTime(), value: r.price }));
}

export async function deletePositionHistory(key: string): Promise<void> {
  await db.positionHistory.where("key").equals(key).delete();
}
