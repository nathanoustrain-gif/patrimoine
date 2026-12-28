import { useState } from "react";
import Sheet from "../Sheet";
import { signInGoogle, useAuthUser } from "../../lib/auth";
import { useSyncBlocked } from "../../lib/cloudsync";
import {
  createShare,
  revokeShare,
  shareUrl,
  updateShare,
  useShare,
  type ShareOptions,
} from "../../lib/share";

/** Bouton « Partager » de la collection + réglages du lien public. */
export default function ShareButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn small" onClick={() => setOpen(true)}>
        Partager
      </button>
      <Sheet open={open} title="Partager ma collection" onClose={() => setOpen(false)}>
        <SharePanel />
      </Sheet>
    </>
  );
}

function errorText(e: unknown): string {
  const code = (e as { code?: string })?.code;
  if (code === "permission-denied")
    return "Partage refusé par le serveur : la règle Firebase du partage n'est pas active.";
  return "Échec : " + (e instanceof Error ? e.message : "réessaie");
}

function SharePanel() {
  const user = useAuthUser();
  const blocked = useSyncBlocked();
  const { ready, config } = useShare();
  const [draft, setDraft] = useState<ShareOptions>({
    title: "Ma collection",
    includeSealed: false,
    showValues: false,
  });
  const [titleEdit, setTitleEdit] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmCut, setConfirmCut] = useState(false);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  }

  if (user === undefined) return <p className="muted">Chargement…</p>;
  if (user === null)
    return (
      <div className="card-form">
        <p className="market-note">
          Le partage passe par le cloud : connecte-toi pour créer un lien vers ta
          collection.
        </p>
        <div className="form-actions">
          <span />
          <button className="btn primary" disabled={busy} onClick={() => run(signInGoogle)}>
            Se connecter avec Google
          </button>
        </div>
        {error && <p className="share-error">{error}</p>}
      </div>
    );
  if (blocked)
    return (
      <p className="market-note">
        Partage indisponible : cet appareil contient les données d'un autre compte
        Google.
      </p>
    );
  if (!ready) return <p className="muted">Synchronisation en cours…</p>;

  const opts: ShareOptions = config
    ? {
        title: config.title,
        includeSealed: config.includeSealed,
        showValues: config.showValues,
      }
    : draft;

  function change(patch: Partial<ShareOptions>) {
    const next = { ...opts, ...patch };
    if (config) run(() => updateShare(next));
    else setDraft(next);
  }

  const title = titleEdit ?? opts.title;
  const cleanTitle = title.trim() || "Ma collection";
  const url = config ? shareUrl(config.id) : "";

  return (
    <div className="card-form">
      <div className="field">
        <label>Titre affiché</label>
        <input
          value={title}
          maxLength={60}
          onChange={(e) => setTitleEdit(e.target.value)}
          onBlur={() => {
            if (config && cleanTitle !== config.title) change({ title: cleanTitle });
          }}
        />
      </div>

      <label className="share-check">
        <input
          type="checkbox"
          checked={opts.includeSealed}
          disabled={busy}
          onChange={(e) => change({ includeSealed: e.target.checked })}
        />
        Inclure le scellé
      </label>
      <label className="share-check">
        <input
          type="checkbox"
          checked={opts.showValues}
          disabled={busy}
          onChange={(e) => change({ showValues: e.target.checked })}
        />
        Afficher les valeurs (cotes et total)
      </label>

      <p className="market-note">
        Toute personne qui a le lien peut voir la page, sans se connecter ni rien
        modifier. Tes prix d'achat, plus-values, lieux d'achat, notes et alertes ne
        sont jamais publiés.
      </p>

      {error && <p className="share-error">{error}</p>}

      {config ? (
        <>
          <div className="field">
            <label>Lien (mis à jour automatiquement)</label>
            <input readOnly value={url} onFocus={(e) => e.target.select()} />
          </div>
          <div className="form-actions">
            <button
              className="btn danger-ghost"
              disabled={busy}
              onClick={() => {
                if (!confirmCut) return setConfirmCut(true);
                setConfirmCut(false);
                setDraft(opts);
                run(revokeShare);
              }}
            >
              {confirmCut ? "Confirmer : couper" : "Couper le lien"}
            </button>
            <button
              className="btn primary"
              onClick={() =>
                run(async () => {
                  await navigator.clipboard.writeText(url);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                })
              }
            >
              {copied ? "Copié ✓" : "Copier le lien"}
            </button>
          </div>
        </>
      ) : (
        <div className="form-actions">
          <span />
          <button
            className="btn primary"
            disabled={busy}
            onClick={() => run(() => createShare({ ...opts, title: cleanTitle }))}
          >
            {busy ? "…" : "Créer le lien"}
          </button>
        </div>
      )}
    </div>
  );
}
