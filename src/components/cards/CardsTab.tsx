import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type Card } from "../../db/db";
import { fmtEUR, fmtDate } from "../../lib/format";
import { fetchBackupPrice, fetchCardDetail, relinkCard, type ApiCard } from "../../lib/tcgcards";
import { upsertTodaySnapshot, cardPrice } from "../../lib/collection";
import { recordAllToday, deleteCardHistory } from "../../lib/pricehistory";
import { pendingAlerts, ackAlerts, checkAlerts } from "../../lib/alerts";
import { sortItems, SortSelect, type SortKey } from "../SortSelect";
import Sheet from "../Sheet";
import CardSearch from "./CardSearch";
import CardAddForm, { CONDITIONS, LANGUAGES } from "./CardAddForm";
import { CARD_TAGS, cardTags } from "../../lib/cardtags";
import { classic30Id } from "../../lib/cardimages";
import CardThumb from "../CardThumb";
import { IconCards, IconPlus } from "../Icons";

type Filters = { cond: string[]; lang: string[]; tags: string[] };
/** À changer quand le calcul des cotes change : déclenche un recalcul complet. */
const PRICING_METHOD = "2026-12";
const NO_FILTERS: Filters = { cond: [], lang: [], tags: [] };

export default function CardsTab() {
  const cards = useLiveQuery(() => db.cards.orderBy("name").toArray(), []);
  const [searchOpen, setSearchOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [editing, setEditing] = useState<Card | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>(
    () => (localStorage.getItem("cardsSort") as SortKey) || "nom",
  );

  function changeSort(s: SortKey) {
    setSort(s);
    localStorage.setItem("cardsSort", s);
  }

  // Filtres cumulables (mémorisés) : état, langue, type de carte.
  const [filters, setFilters] = useState<Filters>(() => {
    try {
      return { ...NO_FILTERS, ...JSON.parse(localStorage.getItem("cardsFilters") || "{}") };
    } catch {
      return NO_FILTERS;
    }
  });
  const [filtersOpen, setFiltersOpen] = useState(false);

  function saveFilters(f: Filters) {
    setFilters(f);
    localStorage.setItem("cardsFilters", JSON.stringify(f));
  }
  function toggleFilter(group: keyof Filters, value: string) {
    // À partir de l'état le plus récent (clics rapprochés sûrs).
    setFilters((prev) => {
      const cur = prev[group];
      const next = {
        ...prev,
        [group]: cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value],
      };
      localStorage.setItem("cardsFilters", JSON.stringify(next));
      return next;
    });
  }

  const [healed, setHealed] = useState(false);

  function flash(m: string) {
    setMsg(m);
    setTimeout(() => setMsg(null), 2600);
  }

  // Met à jour une carte depuis TCGdex : prix, nom/extension localisés (français),
  // et image si manquante ou d'une ancienne source.
  function buildUpdate(c: Card, d: ApiCard): Partial<Card> {
    const u: Partial<Card> = { updatedAt: Date.now() };
    if (d.marketPrice != null) {
      u.marketPrice = d.marketPrice;
      u.marketPriceDate = d.marketPriceDate;
      u.priceLang = d.priceLang;
    }
    if (d.name && d.name !== c.name) u.name = d.name;
    if (d.setName && d.setName !== c.setName) u.setName = d.setName;
    // Rareté / suffixe (pour les filtres ex, AR, Alt, Promo) ; "" = vérifiée.
    if (c.rarity === undefined || (d.rarity && d.rarity !== c.rarity))
      u.rarity = d.rarity ?? "";
    if (d.suffix && d.suffix !== c.suffix) u.suffix = d.suffix;
    // Image manquante, morte ou venant d'une ancienne source : celle du service.
    if (d.image && d.image !== c.image) {
      u.image = d.image;
      u.imageLarge = d.imageLarge;
    } else if (!d.image && /\/me55c-0\d\d\//.test(c.image ?? "")) {
      u.image = undefined; // faux numéro : scrydex renvoyait un dos de carte
      u.imageLarge = undefined;
    }
    return u;
  }

  // Répare une carte : complète via son id (prix/nom/image), ou la relie à
  // TCGdex. Renvoie "fixed" | "relinked" | "none".
  async function repairCard(c: Card): Promise<"fixed" | "relinked" | "none"> {
    const apiId = classic30Id(c.apiId, c.number) ?? c.apiId;
    if (apiId) {
      const d = await fetchCardDetail(apiId, c.apiLang || "fr");
      if (d) {
        if (d.marketPrice == null) Object.assign(d, await fetchBackupPrice(apiId));
        await db.cards.update(c.id, { ...buildUpdate(c, d), apiId });
        return "fixed";
      }
    }
    const rl = await relinkCard(c);
    if (rl && rl.marketPrice != null) {
      await db.cards.update(c.id, { ...rl, updatedAt: Date.now() });
      return "relinked";
    }
    return "none";
  }

  // Auto-réparation en arrière-plan des cartes sans prix OU sans image.
  useEffect(() => {
    if (!cards || healed) return;
    setHealed(true);
    // Point d'historique du jour avec les prix actuels (un par carte/jour),
    // puis vérification des seuils d'alerte.
    recordAllToday().then(() => checkAlerts());
    // Une fois par appareil : tout recalculer après un changement de méthode.
    const recalc = localStorage.getItem("pricingMethod") !== PRICING_METHOD;
    const todo = cards.filter(
      (c) =>
        c.name &&
        (c.apiId || c.manualPrice == null) &&
        (recalc || !c.image || (!c.marketPrice && c.manualPrice == null)),
    );
    (async () => {
      if (recalc && todo.length > 0) setRefreshing(true);
      let n = 0;
      let failed = 0;
      for (const c of todo) {
        try {
          const r = await repairCard(c);
          if (r !== "none") n++;
        } catch {
          failed++; // réseau : on continue, nouvel essai à la prochaine ouverture
        }
      }
      if (recalc) {
        if (failed === 0) localStorage.setItem("pricingMethod", PRICING_METHOD);
        setRefreshing(false);
      }
      if (n > 0) {
        flash(recalc ? `Prix recalculés : ${n} carte(s)` : `${n} carte(s) réparée(s)`);
        await upsertTodaySnapshot();
        // Ré-enregistre le point du jour avec les prix réparés, puis alertes.
        recordAllToday().then(() => checkAlerts());
      }

      // Rareté manquante (cartes ajoutées avant les filtres) : récupérée une
      // fois en arrière-plan. Une erreur réseau laisse la carte pour plus tard.
      const fresh = await db.cards.toArray();
      for (const c of fresh) {
        if (!c.apiId || c.rarity !== undefined) continue;
        try {
          const d = await fetchCardDetail(c.apiId, c.apiLang || "fr");
          await db.cards.update(c.id, {
            rarity: d?.rarity ?? "",
            ...(d?.suffix ? { suffix: d.suffix } : {}),
          });
        } catch {
          /* réessaiera à la prochaine ouverture */
        }
      }
    })();
  }, [cards, healed]);

  if (!cards) return null;

  const alerts = pendingAlerts(cards);

  // Options de filtre réellement présentes dans la collection.
  const condOptions = CONDITIONS.filter((k) => cards.some((c) => c.condition === k));
  const langOptions = LANGUAGES.filter((k) => cards.some((c) => c.language === k));
  // On ignore un filtre mémorisé dont l'option n'existe plus.
  const fCond = filters.cond.filter((k) => condOptions.includes(k));
  const fLang = filters.lang.filter((k) => langOptions.includes(k));
  const fTags = filters.tags;
  const activeCount = fCond.length + fLang.length + fTags.length;

  // État / langue : l'une des valeurs cochées. Type : toutes les étiquettes cochées.
  const filtered = cards.filter((c) => {
    if (fCond.length && !fCond.includes(c.condition)) return false;
    if (fLang.length && !fLang.includes(c.language)) return false;
    if (fTags.length) {
      const t = cardTags(c);
      if (!fTags.every((k) => t.includes(k))) return false;
    }
    return true;
  });

  const sorted = sortItems(filtered, sort, cardPrice, "setName");
  const totalValue = filtered.reduce((s, c) => s + c.quantity * cardPrice(c), 0);
  const totalCost = filtered.reduce(
    (s, c) => s + c.quantity * (c.purchasePrice || 0),
    0,
  );
  const pv = totalValue - totalCost;
  const lastUpdate = cards.reduce(
    (m, c) => (c.marketPriceDate && c.marketPriceDate > m ? c.marketPriceDate : m),
    0,
  );

  async function refreshPrices() {
    setRefreshing(true);
    let updated = 0;
    let relinked = 0;
    let notFound = 0;
    for (const c of cards!) {
      if (c.manualPrice != null) continue; // prix forcé : on n'y touche pas
      try {
        const res = await repairCard(c);
        if (res === "fixed") updated++;
        else if (res === "relinked") relinked++;
        else notFound++;
      } catch {
        notFound++;
      }
    }
    await upsertTodaySnapshot();
    await recordAllToday();
    await checkAlerts();
    setRefreshing(false);
    const parts = [];
    if (updated) parts.push(`${updated} à jour`);
    if (relinked) parts.push(`${relinked} reliée(s)`);
    if (notFound) parts.push(`${notFound} sans cote`);
    flash(parts.length ? parts.join(" · ") : "Rien à mettre à jour");
  }

  return (
    <div>
      {alerts.length > 0 && (
        <div className="alert-banner">
          <div className="ab-head">
            <strong>
              🔔 {alerts.length} carte{alerts.length > 1 ? "s" : ""} au seuil de
              prix
            </strong>
            <button className="btn small" onClick={() => ackAlerts(cards!)}>
              Vu
            </button>
          </div>
          <ul>
            {alerts.map((a) => (
              <li key={a.card.id}>
                <span className="ab-name">{a.card.name}</span>
                <span className="ab-val mono">
                  {fmtEUR(a.price)}{" "}
                  <span className={a.side === "above" ? "pos" : "neg"}>
                    {a.side === "above" ? "≥" : "≤"} {fmtEUR(a.threshold)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="toolbar">
        <button className="btn primary" onClick={() => setSearchOpen(true)}>
          <span className="btn-ic">
            <IconPlus size={16} /> Rechercher une carte
          </span>
        </button>
        <button className="btn" onClick={() => setManualOpen(true)}>
          Saisie manuelle
        </button>
      </div>

      {cards.length === 0 ? (
        <div className="empty-state">
          <div className="icon">
            <IconCards size={46} />
          </div>
          <h3>Aucune carte pour l'instant</h3>
          <p>
            Recherchez une carte par nom : l'image, l'extension et le prix du marché
            seront récupérés automatiquement.
          </p>
        </div>
      ) : (
        <>
          <div className="stat-strip">
            <div>
              <span className="k">Valeur marché</span>
              <span className="v mono">{fmtEUR(totalValue)}</span>
            </div>
            <div>
              <span className="k">Coût d'achat</span>
              <span className="v mono">{fmtEUR(totalCost)}</span>
            </div>
            <div>
              <span className="k">Plus-value</span>
              <span className={"v mono " + (pv >= 0 ? "pos" : "neg")}>
                {(pv >= 0 ? "+" : "") + fmtEUR(pv)}
              </span>
            </div>
          </div>

          <div className="refresh-row">
            <span className="muted">
              {lastUpdate ? "Prix marché maj " + fmtDate(lastUpdate) : ""}
            </span>
            <button className="btn small" onClick={refreshPrices} disabled={refreshing}>
              {refreshing ? "Mise à jour…" : "Réparer / rafraîchir les prix"}
            </button>
          </div>

          <div className="sort-row" style={{ justifyContent: "space-between" }}>
            <button
              className={"btn small" + (activeCount > 0 ? " filter-on" : "")}
              onClick={() => setFiltersOpen(!filtersOpen)}
              aria-expanded={filtersOpen}
            >
              Filtres{activeCount > 0 ? ` (${activeCount})` : ""} {filtersOpen ? "▴" : "▾"}
            </button>
            <SortSelect value={sort} onChange={changeSort} extensionLabel="Extension" />
          </div>

          {filtersOpen && (
            <div className="filter-panel">
              <FilterGroup
                label="État"
                options={condOptions.map((k) => ({ key: k, label: k }))}
                selected={fCond}
                onToggle={(k) => toggleFilter("cond", k)}
              />
              <FilterGroup
                label="Type"
                options={CARD_TAGS.map((t) => ({ key: t.key, label: t.label }))}
                selected={fTags}
                onToggle={(k) => toggleFilter("tags", k)}
              />
              {langOptions.length > 1 && (
                <FilterGroup
                  label="Langue"
                  options={langOptions.map((k) => ({ key: k, label: k }))}
                  selected={fLang}
                  onToggle={(k) => toggleFilter("lang", k)}
                />
              )}
            </div>
          )}

          {activeCount > 0 && (
            <div className="filter-count">
              <span>
                {filtered.length} carte{filtered.length > 1 ? "s" : ""} sur{" "}
                {cards.length} · totaux ci-dessus filtrés
              </span>
              <button className="link-btn" onClick={() => saveFilters(NO_FILTERS)}>
                Effacer les filtres
              </button>
            </div>
          )}

          {filtered.length === 0 && (
            <p className="muted" style={{ fontSize: 13, textAlign: "center", padding: "18px 0" }}>
              Aucune carte ne correspond à ces filtres.
            </p>
          )}

          <div className="showcase-grid">
            {sorted.map((c) => (
              <button
                key={c.id}
                className="showcase-item tappable"
                onClick={() => setEditing(c)}
              >
                <div className="thumb">
                  <CardThumb src={c.image} alt={c.name} fallback={<IconCards size={34} />} />
                  {c.quantity > 1 && <span className="qty">×{c.quantity}</span>}
                </div>
                <div className="info">
                  <div className="nm">{c.name}</div>
                  <div className="st">
                    {c.setName || "—"}
                    {c.number ? " · " + c.number : ""}
                    <span className="lang">{c.language}</span>
                  </div>
                  <div className="pr mono">{cardPrice(c) > 0 ? fmtEUR(cardPrice(c)) : "prix ?"}</div>
                </div>
              </button>
            ))}
          </div>
        </>
      )}

      <Sheet
        open={searchOpen}
        title="Rechercher une carte"
        onClose={() => setSearchOpen(false)}
      >
        <CardSearch onClose={() => setSearchOpen(false)} />
      </Sheet>

      <Sheet
        open={manualOpen}
        title="Saisie manuelle"
        onClose={() => setManualOpen(false)}
      >
        <CardAddForm manual onDone={() => setManualOpen(false)} />
      </Sheet>

      <Sheet
        open={!!editing}
        title="Modifier la carte"
        onClose={() => setEditing(null)}
      >
        {editing && (
          <CardAddForm
            initial={editing}
            onDone={() => setEditing(null)}
            onDelete={async () => {
              await db.cards.delete(editing.id);
              await deleteCardHistory(editing.id);
              setEditing(null);
              flash("Carte supprimée");
            }}
          />
        )}
      </Sheet>

      {msg && <div className="toast">{msg}</div>}
    </div>
  );
}

/* ---- Groupe de filtres : puces cumulables ---- */
function FilterGroup({
  label,
  options,
  selected,
  onToggle,
}: {
  label: string;
  options: { key: string; label: string }[];
  selected: string[];
  onToggle: (key: string) => void;
}) {
  if (options.length === 0) return null;
  return (
    <div className="filter-group">
      <span className="filter-label">{label}</span>
      <div className="chips">
        {options.map((o) => (
          <button
            key={o.key}
            type="button"
            className={"chip" + (selected.includes(o.key) ? " active" : "")}
            aria-pressed={selected.includes(o.key)}
            onClick={() => onToggle(o.key)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
