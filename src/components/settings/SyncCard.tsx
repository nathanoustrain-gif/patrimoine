import { useState } from "react";
import { useAuthUser, signInGoogle, signOutUser } from "../../lib/auth";
import { useSyncBlocked } from "../../lib/cloudsync";

const text = {
  color: "var(--paper-dim)",
  fontSize: 13.5,
  marginTop: 0,
  marginBottom: 14,
} as const;

/** Connexion Google + état de la synchro cloud. */
export default function SyncCard({ intro }: { intro: string }) {
  const user = useAuthUser();
  const blocked = useSyncBlocked();
  const [msg, setMsg] = useState<string | null>(null);

  function flash(m: string) {
    setMsg(m);
    setTimeout(() => setMsg(null), 2600);
  }

  async function doSignIn() {
    try {
      await signInGoogle();
      flash("Connecté");
    } catch (e) {
      flash("Échec connexion : " + (e instanceof Error ? e.message : "réessaie"));
    }
  }

  return (
    <div className="card">
      <h2 className="section">Synchronisation cloud</h2>
      {user === undefined ? (
        <p style={{ ...text, marginBottom: 0 }}>Chargement…</p>
      ) : user ? (
        <>
          <p style={text}>
            Connecté en tant que{" "}
            <strong style={{ color: "var(--paper)" }}>{user.email}</strong>.
            {!blocked && " Tes données se synchroniseront sur tes appareils."}
          </p>
          {blocked && (
            <p style={{ ...text, color: "var(--loss)" }}>
              ⚠ Synchro désactivée : cet appareil contient déjà les données d'un
              autre compte Google. Elles ne sont ni envoyées ni mélangées avec ce
              compte. Déconnecte-toi, ou utilise ton propre appareil.
            </p>
          )}
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button className="btn" onClick={() => signOutUser()}>
              Se déconnecter
            </button>
          </div>
        </>
      ) : (
        <>
          <p style={text}>{intro}</p>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button className="btn primary" onClick={doSignIn}>
              Se connecter avec Google
            </button>
          </div>
        </>
      )}
      {msg && <div className="toast">{msg}</div>}
    </div>
  );
}
