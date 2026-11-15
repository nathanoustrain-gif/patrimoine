import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../../db/db";
import { fmtEUR, fmtDate } from "../../lib/format";
import { ACCOUNT_TYPES, COLLECTION_COLOR } from "../../lib/patrimoine";
import LineChart, { type Series } from "../charts/LineChart";

/* Courbe du patrimoine global : total + détail par catégorie, avec filtres
   de période et de séries (mémorisés). Mêmes couleurs que le camembert. */

const PERIODS = [
  { key: "7", label: "7 j", days: 7 },
  { key: "30", label: "30 j", days: 30 },
  { key: "90", label: "90 j", days: 90 },
  { key: "365", label: "1 an", days: 365 },
  { key: "all", label: "Tout", days: 0 },
];

/** Libellés courts pour les puces et la légende. */
const SHORT: Record<string, string> = {
  courant: "Courant",
  epargne: "Épargne",
  livretA: "Livret A",
  courtage: "Bourse",
  crypto: "Crypto",
};

type Prefs = { period: string; hidden: string[] };
const DEFAULT_PREFS: Prefs = { period: "all", hidden: [] };

export default function WealthChart() {
  const wealth = useLiveQuery(() => db.wealthHistory.toArray(), []);
  const snapshots = useLiveQuery(() => db.snapshots.toArray(), []);
  const [prefs, setPrefs] = useState<Prefs>(() => {
    try {
      return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem("wealthChart") || "{}") };
    } catch {
      return DEFAULT_PREFS;
    }
  });

  // Mise à jour à partir de l'état le plus récent (clics rapprochés sûrs).
  function update(fn: (p: Prefs) => Prefs) {
    setPrefs((prev) => {
      const next = fn(prev);
      localStorage.setItem("wealthChart", JSON.stringify(next));
      return next;
    });
  }

  if (!wealth || !snapshots) return null;

  const ts = (d: string) => new Date(d).getTime();
  const all: Series[] = [
    {
      key: "total",
      label: "Total",
      color: "var(--paper)",
      points: wealth.map((w) => ({ date: ts(w.date), value: w.total })),
    },
    ...ACCOUNT_TYPES.map((t) => ({
      key: t.value,
      label: SHORT[t.value] ?? t.label,
      color: t.color,
      points: wealth.map((w) => ({ date: ts(w.date), value: w.parts[t.value] ?? 0 })),
    })),
    {
      key: "collection",
      label: "Collection",
      color: COLLECTION_COLOR,
      // La collection a déjà un historique (instantanés quotidiens) : on le reprend.
      points: [
        ...snapshots.map((s) => ({ date: s.date, value: s.totalValue })),
        ...wealth.map((w) => ({ date: ts(w.date), value: w.parts.collection ?? 0 })),
      ],
    },
  ];

  // Seules les catégories qui ont (eu) une valeur sont proposées.
  const available = all.filter((s) => s.points.some((p) => p.value > 0));
  const period = PERIODS.find((p) => p.key === prefs.period) ?? PERIODS[PERIODS.length - 1];
  const cutoff = period.days ? Date.now() - period.days * 86_400_000 : 0;
  const visible = available
    .filter((s) => !prefs.hidden.includes(s.key))
    .map((s) => ({ ...s, points: s.points.filter((p) => p.date >= cutoff) }));

  // Variation du total sur la période affichée.
  const totalPts = (all[0].points.filter((p) => p.date >= cutoff) ?? [])
    .slice()
    .sort((a, b) => a.date - b.date);
  const delta =
    totalPts.length >= 2 ? totalPts[totalPts.length - 1].value - totalPts[0].value : null;
  const deltaPct =
    delta != null && totalPts[0].value > 0 ? (delta / totalPts[0].value) * 100 : null;

  function toggleSeries(key: string) {
    update((p) => ({
      ...p,
      hidden: p.hidden.includes(key)
        ? p.hidden.filter((k) => k !== key)
        : [...p.hidden, key],
    }));
  }

  return (
    <div className="card">
      <h2 className="section">Évolution du patrimoine</h2>

      <div className="chart-filters">
        <div className="filter-group">
          <span className="filter-label">Période</span>
          <div className="chips">
            {PERIODS.map((p) => (
              <button
                key={p.key}
                type="button"
                className={"chip" + (period.key === p.key ? " active" : "")}
                aria-pressed={period.key === p.key}
                onClick={() => update((cur) => ({ ...cur, period: p.key }))}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <div className="filter-group">
          <span className="filter-label">Séries</span>
          <div className="chips">
            {available.map((s) => {
              const on = !prefs.hidden.includes(s.key);
              return (
                <button
                  key={s.key}
                  type="button"
                  className={"chip" + (on ? " active" : "")}
                  aria-pressed={on}
                  onClick={() => toggleSeries(s.key)}
                >
                  <span className="chip-key" style={{ background: s.color }} />
                  {s.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="muted" style={{ fontSize: 13, textAlign: "center", padding: "18px 0" }}>
          Sélectionne au moins une série.
        </p>
      ) : (
        // Les puces « Séries » ci-dessus portent déjà les couleurs : pas de légende en double.
        <LineChart series={visible} height={190} legend={false} />
      )}

      {delta != null && (
        <div className={"pv-line mono " + (delta >= 0 ? "pos" : "neg")} style={{ marginTop: 10 }}>
          {(delta >= 0 ? "+" : "") + fmtEUR(delta)}
          {deltaPct != null && (
            <span> ({(delta >= 0 ? "+" : "") + deltaPct.toFixed(1)} %)</span>
          )}
          <span className="muted"> sur le total depuis le {fmtDate(totalPts[0].date)}</span>
        </div>
      )}
    </div>
  );
}
