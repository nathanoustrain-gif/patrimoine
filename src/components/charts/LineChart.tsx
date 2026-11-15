import { useEffect, useMemo, useRef, useState } from "react";
import { fmtEUR, fmtDate } from "../../lib/format";

/* ============================================================
   Courbe d'évolution (une ou plusieurs séries, même unité : €).
   - Échelle des prix à gauche, échelle des dates en bas (axe du
     temps proportionnel aux dates réelles).
   - Survol / toucher / clavier : repère vertical + infobulle qui
     liste toutes les séries à cette date.
   - Légende dès 2 séries ; tableau des valeurs en repli.
   ============================================================ */

export type Point = { date: number; value: number };
export type Series = {
  key: string;
  label: string;
  /** couleur de la série (suit l'entité, jamais son rang) */
  color: string;
  points: Point[];
};

const DAY = 86_400_000;
const dayOf = (t: number) => Math.floor(t / DAY) * DAY;

const MT = 10; // marge haute
const MR = 14; // marge droite (place du marqueur de fin)
const MB = 24; // bande de l'axe des dates

/** Graduations « rondes » couvrant [min, max]. */
function niceTicks(min: number, max: number, count = 4): { ticks: number[]; step: number } {
  if (min === max) {
    const d = Math.abs(min) * 0.1 || 1;
    min -= d;
    max += d;
  }
  const rough = (max - min) / (count - 1);
  const pow = 10 ** Math.floor(Math.log10(rough));
  const f = rough / pow;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow;
  const lo = Math.floor(min / step + 1e-9) * step;
  const hi = Math.ceil(max / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return { ticks, step };
}

/** Libellé d'une graduation : en entier sous 10 000 €, compact au-delà. */
function fmtTick(v: number, step: number, maxAbs: number): string {
  const nf = (d: number) =>
    new Intl.NumberFormat("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d });
  if (maxAbs >= 1_000_000) return nf(step < 100_000 ? 2 : 1).format(v / 1_000_000) + " M€";
  if (maxAbs >= 10_000) return nf(step < 1000 ? 1 : 0).format(v / 1000) + " k€";
  const d = step < 0.1 ? 2 : step < 1 ? 1 : Number.isInteger(step) ? 0 : 1;
  return nf(d).format(v) + " €";
}

export default function LineChart({
  points,
  series,
  height = 130,
  legend = true,
}: {
  /** masquer la légende quand des puces de filtre la remplacent déjà */
  legend?: boolean;
  /** raccourci pour une seule série */
  points?: Point[];
  series?: Series[];
  /** hauteur de la zone de tracé (les axes s'ajoutent autour) */
  height?: number;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  const [hover, setHover] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);

  // Séries normalisées : une valeur par jour, triées par date.
  const data = useMemo(() => {
    const list: Series[] =
      series ??
      (points
        ? [{ key: "value", label: "Valeur", color: "var(--coll-accent)", points }]
        : []);
    const norm = list
      .map((s) => {
        const byDay = new Map<number, number>();
        for (const p of s.points) byDay.set(dayOf(p.date), p.value);
        const days = [...byDay.keys()].sort((a, b) => a - b);
        return { ...s, byDay, days };
      })
      .filter((s) => s.days.length > 0);
    const all = new Set<number>();
    for (const s of norm) for (const d of s.days) all.add(d);
    return { norm, days: [...all].sort((a, b) => a - b) };
  }, [points, series]);

  const { norm, days } = data;
  const drawable = days.length >= 2;

  // Largeur réelle du conteneur (le tracé est dessiné au pixel près).
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    setWidth(el.clientWidth || 320);
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 0) setWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [drawable]);

  if (!drawable) {
    return (
      <div className="empty-state" style={{ padding: "24px 0", fontSize: 13 }}>
        Pas encore assez d'historique pour tracer une courbe. Un point est
        enregistré à chaque jour d'utilisation et à chaque mise à jour des prix.
      </div>
    );
  }

  const multi = norm.length > 1;

  // Échelle verticale
  let vMin = Infinity;
  let vMax = -Infinity;
  for (const s of norm)
    for (const v of s.byDay.values()) {
      if (v < vMin) vMin = v;
      if (v > vMax) vMax = v;
    }
  const { ticks, step } = niceTicks(vMin, vMax);
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  const maxAbs = Math.max(Math.abs(yMin), Math.abs(yMax));
  const tickLabels = ticks.map((t) => fmtTick(t, step, maxAbs));
  const ML = Math.min(
    78,
    Math.max(38, Math.max(...tickLabels.map((l) => l.length)) * 6.4 + 10),
  );

  const plotW = Math.max(60, width - ML - MR);
  const svgH = height + MT + MB;
  const t0 = days[0];
  const t1 = days[days.length - 1];
  const x = (t: number) => ML + ((t - t0) / (t1 - t0)) * plotW;
  const y = (v: number) => MT + height - ((v - yMin) / (yMax - yMin)) * height;

  // Graduations de dates : réparties sur la période, calées sur un jour.
  const nX = Math.max(2, Math.min(5, Math.floor(plotW / 70), days.length));
  const longSpan = t1 - t0 > 300 * DAY;
  const dateFmt = new Intl.DateTimeFormat(
    "fr-FR",
    longSpan ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short" },
  );
  const xTicks: { t: number; label: string }[] = [];
  for (let i = 0; i < nX; i++) {
    const t = dayOf(t0 + ((t1 - t0) * i) / (nX - 1));
    const label = dateFmt.format(new Date(t));
    if (!xTicks.some((k) => k.label === label)) xTicks.push({ t, label });
  }

  function nearestIndex(clientX: number, target: Element): number {
    const rect = target.getBoundingClientRect();
    const t = t0 + ((clientX - rect.left - ML) / plotW) * (t1 - t0);
    let best = 0;
    for (let i = 1; i < days.length; i++)
      if (Math.abs(days[i] - t) < Math.abs(days[best] - t)) best = i;
    return best;
  }

  function onKey(e: React.KeyboardEvent) {
    const cur = hover ?? days.length - 1;
    let next = cur;
    if (e.key === "ArrowLeft") next = Math.max(0, cur - 1);
    else if (e.key === "ArrowRight") next = Math.min(days.length - 1, cur + 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = days.length - 1;
    else return;
    e.preventDefault();
    setHover(next);
  }

  const hDay = hover != null ? days[hover] : null;
  const hRows =
    hDay != null
      ? norm
          .filter((s) => s.byDay.has(hDay))
          .map((s) => ({ s, v: s.byDay.get(hDay)! }))
          .sort((a, b) => b.v - a.v)
      : [];
  const hx = hDay != null ? x(hDay) : 0;
  const tipRight = hx > ML + plotW * 0.55;

  const summary =
    `Courbe d'évolution, du ${fmtDate(t0)} au ${fmtDate(t1)}` +
    (multi ? ` : ${norm.map((s) => s.label).join(", ")}` : "");

  return (
    <div className="lc">
      {multi && legend && (
        <div className="lc-legend">
          {norm.map((s) => (
            <span className="lc-leg" key={s.key}>
              <span className="lc-key" style={{ background: s.color }} />
              {s.label}
            </span>
          ))}
        </div>
      )}

      <div className="lc-plot" ref={wrapRef}>
        <svg
          width={width}
          height={svgH}
          role="img"
          aria-label={summary}
          tabIndex={0}
          onPointerMove={(e) => setHover(nearestIndex(e.clientX, e.currentTarget))}
          onPointerDown={(e) => setHover(nearestIndex(e.clientX, e.currentTarget))}
          onPointerLeave={() => setHover(null)}
          onFocus={() => setHover((h) => h ?? days.length - 1)}
          onBlur={() => setHover(null)}
          onKeyDown={onKey}
          style={{ display: "block", touchAction: "pan-y", outline: "none" }}
        >
          {/* Grille + échelle des prix */}
          {ticks.map((t, i) => (
            <g key={t}>
              <line x1={ML} x2={ML + plotW} y1={y(t)} y2={y(t)} className="lc-grid" />
              <text x={ML - 8} y={y(t)} dy="0.32em" textAnchor="end" className="lc-tick">
                {tickLabels[i]}
              </text>
            </g>
          ))}

          {/* Échelle des dates */}
          {xTicks.map((k, i) => (
            <text
              key={k.t}
              x={x(k.t)}
              y={MT + height + 16}
              textAnchor={i === 0 ? "start" : i === xTicks.length - 1 ? "end" : "middle"}
              className="lc-tick"
            >
              {k.label}
            </text>
          ))}

          {/* Séries */}
          {norm.map((s) => {
            const d = s.days
              .map((t, i) => (i === 0 ? "M" : "L") + x(t).toFixed(1) + " " + y(s.byDay.get(t)!).toFixed(1))
              .join(" ");
            const last = s.days[s.days.length - 1];
            const first = s.days[0];
            return (
              <g key={s.key}>
                {!multi && s.days.length > 1 && (
                  <path
                    d={`${d} L ${x(last).toFixed(1)} ${MT + height} L ${x(first).toFixed(1)} ${MT + height} Z`}
                    fill={s.color}
                    fillOpacity={0.1}
                  />
                )}
                <path
                  d={d}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                <circle
                  cx={x(last)}
                  cy={y(s.byDay.get(last)!)}
                  r={4}
                  fill={s.color}
                  className="lc-dot"
                />
              </g>
            );
          })}

          {/* Repère de survol */}
          {hDay != null && (
            <g pointerEvents="none">
              <line x1={hx} x2={hx} y1={MT} y2={MT + height} className="lc-cross" />
              {hRows.map(({ s, v }) => (
                <circle key={s.key} cx={hx} cy={y(v)} r={4} fill={s.color} className="lc-dot" />
              ))}
            </g>
          )}
        </svg>

        {hDay != null && (
          <div
            className="lc-tip"
            style={{
              left: hx + (tipRight ? -10 : 10),
              top: MT,
              transform: tipRight ? "translateX(-100%)" : undefined,
            }}
          >
            <div className="lc-tip-date">{fmtDate(hDay)}</div>
            {hRows.map(({ s, v }) => (
              <div className="lc-tip-row" key={s.key}>
                {multi && <span className="lc-key" style={{ background: s.color }} />}
                <strong>{fmtEUR(v)}</strong>
                {multi && <span className="lc-tip-lb">{s.label}</span>}
              </div>
            ))}
          </div>
        )}
      </div>

      <button
        type="button"
        className="link-btn lc-table-btn"
        onClick={() => setShowTable(!showTable)}
        aria-expanded={showTable}
      >
        {showTable ? "Masquer le tableau" : "Voir les valeurs en tableau"}
      </button>

      {showTable && (
        <div className="lc-table-wrap">
          <table className="lc-table">
            <thead>
              <tr>
                <th>Date</th>
                {norm.map((s) => (
                  <th key={s.key}>{multi ? s.label : "Valeur"}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...days].reverse().map((t) => (
                <tr key={t}>
                  <td>{fmtDate(t)}</td>
                  {norm.map((s) => (
                    <td key={s.key}>{s.byDay.has(t) ? fmtEUR(s.byDay.get(t)!) : "—"}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
