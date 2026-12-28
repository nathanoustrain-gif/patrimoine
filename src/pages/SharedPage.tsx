import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import Header from "../components/Header";
import Sheet from "../components/Sheet";
import { IconBox, IconCards } from "../components/Icons";
import { fmtDate, fmtEUR } from "../lib/format";
import {
  fetchShare,
  type PublicCard,
  type PublicSealed,
  type PublicShare,
} from "../lib/share";

type Item = PublicCard | PublicSealed;
const total = (l: Item[]) => l.reduce((s, i) => s + i.quantity * (i.price ?? 0), 0);

/** Page publique d'une collection partagée : lecture seule, sans connexion. */
export default function SharedPage() {
  const { id = "" } = useParams();
  const [share, setShare] = useState<PublicShare | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<"cartes" | "scelle">("cartes");
  const [zoom, setZoom] = useState<Item | null>(null);

  useEffect(() => {
    let cancelled = false;
    setShare(undefined);
    setFailed(false);
    fetchShare(id)
      .then((s) => !cancelled && setShare(s))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [id]);

  return (
    <div className="app-shell">
      <Header brand="Ma Collection" />
      <main className="app-main">
        <div className="collection-scope">{content()}</div>
      </main>
    </div>
  );

  function content() {
    if (failed)
      return (
        <div className="empty-state">
          <h3>Impossible de charger la collection</h3>
          <p>Vérifie ta connexion, puis recharge la page.</p>
        </div>
      );
    if (share === undefined) return <p className="muted">Chargement…</p>;
    if (share === null)
      return (
        <div className="empty-state">
          <h3>Ce lien n'est plus actif</h3>
          <p>La personne qui partageait sa collection l'a peut-être coupé.</p>
          <a className="link-btn" href="#/collection">
            Créer ma propre collection
          </a>
        </div>
      );

    const hasSealed = share.includeSealed && share.sealed.length > 0;
    const showSealed = hasSealed && tab === "scelle";
    const list: Item[] = [...(showSealed ? share.sealed : share.cards)];
    if (share.showValues) list.sort((a, b) => (b.price ?? 0) - (a.price ?? 0));

    return (
      <>
        <div className="page-title">
          <div>
            <h1>{share.title}</h1>
            <div className="sub">
              {share.cards.reduce((s, c) => s + c.quantity, 0)} carte(s)
              {hasSealed &&
                ` · ${share.sealed.reduce((s, c) => s + c.quantity, 0)} produit(s) scellé(s)`}
              {" · maj "}
              {fmtDate(share.updatedAt)}
            </div>
          </div>
        </div>

        {share.showValues && (
          <div className="stat-strip">
            <div>
              <span className="k">Cartes</span>
              <span className="v mono">{fmtEUR(total(share.cards))}</span>
            </div>
            {hasSealed && (
              <div>
                <span className="k">Scellé</span>
                <span className="v mono">{fmtEUR(total(share.sealed))}</span>
              </div>
            )}
          </div>
        )}

        {hasSealed && (
          <div className="segmented">
            <button
              className={showSealed ? "" : "active"}
              onClick={() => setTab("cartes")}
            >
              Cartes
            </button>
            <button
              className={showSealed ? "active" : ""}
              onClick={() => setTab("scelle")}
            >
              Scellé
            </button>
          </div>
        )}

        {list.length === 0 ? (
          <div className="empty-state">
            <h3>Rien à afficher pour l'instant</h3>
          </div>
        ) : (
          <div className="showcase-grid">
            {list.map((i, n) => (
              <button
                key={n}
                className="showcase-item tappable"
                onClick={() => setZoom(i)}
              >
                <div className="thumb">
                  {i.image ? (
                    <img src={i.image} alt={i.name} loading="lazy" />
                  ) : showSealed ? (
                    <IconBox size={36} />
                  ) : (
                    <IconCards size={34} />
                  )}
                  {i.quantity > 1 && <span className="qty">×{i.quantity}</span>}
                  {"type" in i && i.type && <span className="type-badge">{i.type}</span>}
                </div>
                <div className="info">
                  <div className="nm">{i.name}</div>
                  <div className="st">
                    {i.setName || "—"}
                    {"number" in i && i.number ? " · " + i.number : ""}
                    {"language" in i && (
                      <span className="lang">
                        {i.language} · {i.condition}
                      </span>
                    )}
                  </div>
                  {i.price != null && <div className="pr mono">{fmtEUR(i.price)}</div>}
                </div>
              </button>
            ))}
          </div>
        )}

        <p className="muted" style={{ fontSize: 12, textAlign: "center", marginTop: 24 }}>
          {share.showValues && "Cotes indicatives. "}
          <a className="link-btn" href="#/collection">
            Créer ma propre collection
          </a>
        </p>

        <Sheet open={!!zoom} title={zoom?.name ?? ""} onClose={() => setZoom(null)}>
          {zoom && (
            <div className="share-zoom">
              {("imageLarge" in zoom && zoom.imageLarge) || zoom.image ? (
                <img
                  src={("imageLarge" in zoom && zoom.imageLarge) || zoom.image}
                  alt={zoom.name}
                />
              ) : (
                <p className="muted">Pas de photo.</p>
              )}
            </div>
          )}
        </Sheet>
      </>
    );
  }
}
