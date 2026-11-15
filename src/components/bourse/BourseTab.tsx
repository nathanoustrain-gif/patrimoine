import { useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type Account, type Position } from "../../db/db";
import { fmtEUR, fmtDate } from "../../lib/format";
import { fetchCryptoPrices, fetchStockPrices } from "../../lib/market";
import { useSetting, SETTINGS_KEYS } from "../../lib/settings";
import { syncExchangeAccounts, exchangeLabel } from "../../lib/exchanges";
import { accountValue } from "../../lib/patrimoine";
import {
  recordPositionsToday,
  deletePositionHistory,
} from "../../lib/positionhistory";
import Sheet from "../Sheet";
import PositionForm from "./PositionForm";
import AssetNoteForm from "./AssetNoteForm";
import { IconPlus } from "../Icons";

/** Formate une date ISO yyyy-mm-dd en jj/mm/aaaa. */
function fmtISODate(d?: string): string {
  if (!d) return "";
  const t = new Date(d).getTime();
  return isNaN(t) ? d : new Date(d).toLocaleDateString("fr-FR");
}

function fmtQty(n: number): string {
  return n.toLocaleString("fr-FR", { maximumFractionDigits: 8 });
}

export default function BourseTab() {
  const accounts = useLiveQuery(() => db.accounts.toArray(), []);
  const positions = useLiveQuery(() => db.positions.toArray(), []);
  const apiKey = useSetting<string>(SETTINGS_KEYS.twelveDataApiKey);

  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<Position | null>(null);
  const [noteFor, setNoteFor] = useState<{ accId: string; symbol: string } | null>(
    null,
  );
  const [refreshing, setRefreshing] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // Point d'historique du jour (une fois, dès que les données sont chargées).
  const recorded = useRef(false);
  useEffect(() => {
    if (!accounts || !positions || recorded.current) return;
    recorded.current = true;
    recordPositionsToday();
  }, [accounts, positions]);

  function flash(m: string) {
    setMsg(m);
    setTimeout(() => setMsg(null), 3200);
  }

  if (!accounts || !positions) return null;

  // Comptes de placement : courtage + crypto (synchronisés ou non).
  const invest = accounts.filter(
    (a) => a.type === "courtage" || a.type === "crypto",
  );
  const manualAccounts = invest.filter((a) => !a.exchange);
  const lastUpdate = positions.reduce(
    (m, p) => (p.lastPriceUpdate && p.lastPriceUpdate > m ? p.lastPriceUpdate : m),
    0,
  );
  const noteAccount = noteFor
    ? accounts.find((a) => a.id === noteFor.accId)
    : undefined;

  async function refreshAll() {
    setRefreshing(true);
    const problems: string[] = [];

    // 1) Prix des positions manuelles (actions + crypto)
    const stocks = positions!.filter((p) => p.assetType === "stock");
    const cryptos = positions!.filter(
      (p) => p.assetType === "crypto" && p.coingeckoId,
    );
    let stockPrices: Record<string, number> = {};
    let cryptoPrices: Record<string, number> = {};
    if (stocks.length > 0) {
      if (!apiKey) problems.push("clé Twelve Data manquante (Réglages)");
      else {
        try {
          stockPrices = await fetchStockPrices(stocks.map((p) => p.symbol), apiKey);
        } catch {
          problems.push("erreur prix actions");
        }
      }
    }
    if (cryptos.length > 0) {
      try {
        cryptoPrices = await fetchCryptoPrices(cryptos.map((p) => p.coingeckoId!));
      } catch {
        problems.push("erreur prix crypto");
      }
    }
    const now = Date.now();
    let n = 0;
    for (const p of positions!) {
      let newPrice: number | null = null;
      if (p.assetType === "stock" && stockPrices[p.symbol] !== undefined)
        newPrice = stockPrices[p.symbol];
      if (
        p.assetType === "crypto" &&
        p.coingeckoId &&
        cryptoPrices[p.coingeckoId] !== undefined
      )
        newPrice = cryptoPrices[p.coingeckoId];
      if (newPrice !== null) {
        await db.positions.update(p.id, { currentPrice: newPrice, lastPriceUpdate: now });
        n++;
      }
    }

    // 2) Soldes des comptes synchronisés (OKX…)
    let exInfo = "";
    if (accounts!.some((a) => a.exchange)) {
      const { updated, errors } = await syncExchangeAccounts();
      exInfo = ` · ${updated} exchange à jour` + (errors ? `, ${errors} en erreur` : "");
    }

    // 3) Historique : point du jour avec les prix frais
    await recordPositionsToday();

    setRefreshing(false);
    flash(
      (n > 0 ? `${n} prix mis à jour` : "Prix positions à jour") +
        exInfo +
        (problems.length ? " — " + problems.join(", ") : ""),
    );
  }

  return (
    <div>
      <div className="toolbar">
        <button
          className="btn primary"
          onClick={() => setAddOpen(true)}
          disabled={manualAccounts.length === 0}
        >
          <span className="btn-ic">
            <IconPlus size={16} /> Ajouter une position
          </span>
        </button>
        {invest.length > 0 && (
          <button className="btn" onClick={refreshAll} disabled={refreshing}>
            {refreshing ? "…" : "Rafraîchir"}
          </button>
        )}
      </div>

      {lastUpdate > 0 && (
        <div className="refresh-row" style={{ marginTop: -4 }}>
          <span className="muted">Prix mis à jour : {fmtDate(lastUpdate)}</span>
        </div>
      )}

      {invest.length === 0 ? (
        <div className="empty-state">
          <h3>Aucun compte de placement</h3>
          <p>
            Crée un compte « Compte titres / courtage » ou « Wallet crypto » dans
            l'onglet Comptes. Les comptes OKX synchronisés y apparaîtront aussi.
          </p>
        </div>
      ) : (
        invest.map((acc) =>
          acc.exchange ? (
            <ExchangeCard
              key={acc.id}
              acc={acc}
              onEdit={(symbol) => setNoteFor({ accId: acc.id, symbol })}
            />
          ) : (
            <ManualCard
              key={acc.id}
              acc={acc}
              list={positions.filter((p) => p.accountId === acc.id)}
              onEdit={setEditing}
            />
          ),
        )
      )}

      <Sheet open={addOpen} title="Nouvelle position" onClose={() => setAddOpen(false)}>
        <PositionForm accounts={accounts} onDone={() => setAddOpen(false)} />
      </Sheet>

      <Sheet
        open={!!editing}
        title="Modifier la position"
        onClose={() => setEditing(null)}
      >
        {editing && (
          <PositionForm
            accounts={accounts}
            initial={editing}
            onDone={() => setEditing(null)}
            onDelete={async () => {
              await db.positions.delete(editing.id);
              await deletePositionHistory(editing.id);
              setEditing(null);
              flash("Position supprimée");
            }}
          />
        )}
      </Sheet>

      <Sheet
        open={!!noteFor && !!noteAccount}
        title="Suivi de l'actif"
        onClose={() => setNoteFor(null)}
      >
        {noteFor && noteAccount && (
          <AssetNoteForm
            account={noteAccount}
            symbol={noteFor.symbol}
            onDone={() => setNoteFor(null)}
          />
        )}
      </Sheet>

      {msg && <div className="toast">{msg}</div>}
    </div>
  );
}

/* ---- Ligne détaillée commune (position manuelle ou actif synchronisé) ---- */
type Holding = {
  name: string;
  symbol?: string;
  quantity: number;
  /** prix unitaire actuel (0 si inconnu) */
  price: number;
  value: number;
  avgBuyPrice?: number | null;
  buyDate?: string;
  targetPrice?: number | null;
};

function HoldingRow({ h, onEdit }: { h: Holding; onEdit: () => void }) {
  const cost = h.avgBuyPrice != null ? h.quantity * h.avgBuyPrice : null;
  const pl = cost != null && h.price > 0 ? h.value - cost : null;
  const plPct = pl != null && cost ? (pl / cost) * 100 : null;

  const target = h.targetPrice ?? null;
  const reached = target != null && h.price > 0 && h.price >= target;
  const fill =
    target && h.price > 0 ? Math.max(4, Math.min(100, (h.price / target) * 100)) : 0;
  const toTargetPct = target && h.price > 0 ? (target / h.price - 1) * 100 : null;

  return (
    <button className="pos-card" onClick={onEdit}>
      <div className="pos-top">
        <span className="pos-nm">
          {h.name}
          {h.symbol && <span className="pos-sym"> · {h.symbol}</span>}
        </span>
        <span className="mono pos-value">{h.price > 0 ? fmtEUR(h.value) : "—"}</span>
      </div>
      <div className="pos-top sub">
        <span className="muted">
          {fmtQty(h.quantity)} × {h.price > 0 ? fmtEUR(h.price) : "—"}
        </span>
        {pl != null && (
          <span className={"mono pos-pl " + (pl >= 0 ? "pos" : "neg")}>
            {(pl >= 0 ? "+" : "") + fmtEUR(pl)}
            {plPct != null && (
              <span className="pct"> {(pl >= 0 ? "+" : "") + plPct.toFixed(1)}%</span>
            )}
          </span>
        )}
      </div>
      {(h.avgBuyPrice != null || h.buyDate) && (
        <div className="pos-meta">
          {h.avgBuyPrice != null && <>PRU {fmtEUR(h.avgBuyPrice)}</>}
          {h.avgBuyPrice != null && h.buyDate && " · "}
          {h.buyDate && <>acheté le {fmtISODate(h.buyDate)}</>}
        </div>
      )}
      {target != null && (
        <div className="target-row">
          <div className="target-head">
            <span className="muted">Cible {fmtEUR(target)}</span>
            <span className={reached ? "pos" : "muted"}>
              {reached
                ? "atteinte ✓"
                : toTargetPct != null
                  ? `+${toTargetPct.toFixed(1)}% à faire`
                  : ""}
            </span>
          </div>
          <div className="target-bar">
            <div
              className={"target-fill" + (reached ? " reached" : "")}
              style={{ width: fill + "%" }}
            />
          </div>
        </div>
      )}
    </button>
  );
}

/* ---- Compte manuel : positions saisies à la main ---- */
function ManualCard({
  acc,
  list,
  onEdit,
}: {
  acc: Account;
  list: Position[];
  onEdit: (p: Position) => void;
}) {
  const total = list.reduce((s, p) => s + p.quantity * (p.currentPrice || 0), 0);
  return (
    <div className="card">
      <h2 className="section">
        {acc.name} — {fmtEUR(total)}
        {acc.shared && <span className="tag" style={{ marginLeft: 8 }}>Partagé</span>}
      </h2>
      {list.length === 0 ? (
        <p className="muted" style={{ fontSize: 13 }}>
          Aucune position. Utilise « Ajouter une position ».
        </p>
      ) : (
        <div className="pos-list">
          {list.map((p) => (
            <HoldingRow
              key={p.id}
              h={{
                name: p.name,
                symbol: p.symbol,
                quantity: p.quantity,
                price: p.currentPrice || 0,
                value: p.quantity * (p.currentPrice || 0),
                avgBuyPrice: p.avgBuyPrice,
                buyDate: p.buyDate,
                targetPrice: p.targetPrice,
              }}
              onEdit={() => onEdit(p)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/* ---- Compte synchronisé (OKX…) : actifs auto + annotations de suivi ---- */
function ExchangeCard({
  acc,
  onEdit,
}: {
  acc: Account;
  onEdit: (symbol: string) => void;
}) {
  const assets = (acc.exchangeAssets ?? [])
    .slice()
    .sort((a, b) => (b.eur ?? 0) - (a.eur ?? 0));
  return (
    <div className="card">
      <h2 className="section">
        {acc.name} — {fmtEUR(accountValue(acc, []))}
        <span className="tag" style={{ marginLeft: 8 }}>
          {exchangeLabel(acc.exchange!)}
        </span>
        {acc.shared && <span className="tag" style={{ marginLeft: 8 }}>Partagé</span>}
      </h2>
      {assets.length > 0 ? (
        <div className="pos-list">
          {assets.map((a) => {
            const note = acc.assetNotes?.[a.symbol];
            const price = a.eur != null && a.amount > 0 ? a.eur / a.amount : 0;
            return (
              <HoldingRow
                key={a.symbol}
                h={{
                  name: a.symbol,
                  quantity: a.amount,
                  price,
                  value: a.eur ?? 0,
                  avgBuyPrice: note?.avgBuyPrice,
                  buyDate: note?.buyDate,
                  targetPrice: note?.targetPrice,
                }}
                onEdit={() => onEdit(a.symbol)}
              />
            );
          })}
        </div>
      ) : acc.exchangeError ? null : (
        <p className="muted" style={{ fontSize: 13 }}>
          Aucun actif. Clique « Rafraîchir » pour synchroniser.
        </p>
      )}
      {acc.exchangeError ? (
        <p className="muted" style={{ fontSize: 12, marginTop: 8, color: "var(--loss)" }}>
          ⚠ {acc.exchangeError}
        </p>
      ) : (
        acc.exchangeUpdated && (
          <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>
            Synchronisé le {fmtDate(acc.exchangeUpdated)} · touche un actif pour
            renseigner prix d'achat et cible
          </p>
        )
      )}
    </div>
  );
}
