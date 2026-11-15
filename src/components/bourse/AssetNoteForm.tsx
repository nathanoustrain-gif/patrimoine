import { useEffect, useState } from "react";
import { db, type Account, type AssetNote } from "../../db/db";
import { fmtEUR } from "../../lib/format";
import { assetKey, getPositionHistory } from "../../lib/positionhistory";
import LineChart, { type Point } from "../charts/LineChart";

type Props = {
  account: Account;
  symbol: string;
  onDone: () => void;
};

/**
 * Annotations d'un actif d'un compte synchronisé (OKX…) : prix d'achat moyen,
 * date d'achat et prix cible. La quantité et la valeur restent celles de la
 * synchro : ces champs servent uniquement au suivi (P&L, cible).
 */
export default function AssetNoteForm({ account, symbol, onDone }: Props) {
  const asset = (account.exchangeAssets ?? []).find((a) => a.symbol === symbol);
  const note = account.assetNotes?.[symbol];
  const unit =
    asset && asset.eur != null && asset.amount > 0 ? asset.eur / asset.amount : null;

  const [avgBuyPrice, setAvgBuyPrice] = useState(
    note?.avgBuyPrice != null ? String(note.avgBuyPrice) : "",
  );
  const [buyDate, setBuyDate] = useState(note?.buyDate ?? "");
  const [targetPrice, setTargetPrice] = useState(
    note?.targetPrice != null ? String(note.targetPrice) : "",
  );
  const [saving, setSaving] = useState(false);

  const [history, setHistory] = useState<Point[]>([]);
  useEffect(() => {
    getPositionHistory(assetKey(account.id, symbol)).then(setHistory);
  }, [account.id, symbol]);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setSaving(true);
    const next: AssetNote = {};
    if (avgBuyPrice.trim() !== "") next.avgBuyPrice = parseFloat(avgBuyPrice);
    if (buyDate) next.buyDate = buyDate;
    if (targetPrice.trim() !== "") next.targetPrice = parseFloat(targetPrice);

    const notes = { ...(account.assetNotes ?? {}) };
    if (Object.keys(next).length === 0) delete notes[symbol];
    else notes[symbol] = next;
    await db.accounts.update(account.id, { assetNotes: notes });
    setSaving(false);
    onDone();
  }

  return (
    <form onSubmit={submit} className="card-form">
      <div className="market-note">
        <strong>{symbol}</strong>
        {asset && (
          <>
            {" "}
            · {asset.amount.toLocaleString("fr-FR", { maximumFractionDigits: 8 })}
            {unit != null && <> × {fmtEUR(unit)}</>}
            {asset.eur != null && <> = {fmtEUR(asset.eur)}</>}
          </>
        )}
        <span
          style={{ display: "block", fontSize: 11, marginTop: 4, color: "var(--paper-faint)" }}
        >
          Quantité et valeur viennent de la synchro. Ces champs servent au suivi
          (plus-value, cible) et ne modifient pas la valeur du compte.
        </span>
      </div>

      <div className="field-row">
        <div className="field">
          <label>Prix moyen d'achat / unité (€)</label>
          <input
            type="number"
            step="any"
            value={avgBuyPrice}
            onChange={(e) => setAvgBuyPrice(e.target.value)}
            placeholder="optionnel"
          />
        </div>
        <div className="field">
          <label>Date d'achat</label>
          <input
            type="date"
            value={buyDate}
            onChange={(e) => setBuyDate(e.target.value)}
          />
        </div>
      </div>

      <div className="field">
        <label>Prix cible / unité (€)</label>
        <input
          type="number"
          step="any"
          value={targetPrice}
          onChange={(e) => setTargetPrice(e.target.value)}
          placeholder="objectif de prix (optionnel)"
        />
      </div>

      <div className="field">
        <label>Évolution du prix</label>
        <LineChart points={history} height={120} />
      </div>

      <div className="form-actions">
        <button type="button" className="btn" onClick={onDone}>
          Annuler
        </button>
        <button type="submit" className="btn primary" disabled={saving}>
          {saving ? "…" : "Enregistrer"}
        </button>
      </div>
    </form>
  );
}
