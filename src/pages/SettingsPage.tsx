import { useEffect, useState } from "react";
import { getSetting, setSetting, SETTINGS_KEYS } from "../lib/settings";
import SyncCard from "../components/settings/SyncCard";
import BackupCard from "../components/settings/BackupCard";

const TABLES = ["cards", "sealed", "snapshots", "settings"] as const;

export default function SettingsPage() {
  const [msg, setMsg] = useState<string | null>(null);
  const [tdKey, setTdKey] = useState("");
  const [workerUrl, setWorkerUrl] = useState("");
  const [workerToken, setWorkerToken] = useState("");

  useEffect(() => {
    getSetting<string>(SETTINGS_KEYS.twelveDataApiKey, "").then((v) =>
      setTdKey(v ?? ""),
    );
    getSetting<string>(SETTINGS_KEYS.cryptoWorkerUrl, "").then((v) =>
      setWorkerUrl(v ?? ""),
    );
    getSetting<string>(SETTINGS_KEYS.cryptoWorkerToken, "").then((v) =>
      setWorkerToken(v ?? ""),
    );
  }, []);

  function flash(m: string) {
    setMsg(m);
    setTimeout(() => setMsg(null), 2600);
  }

  async function saveTdKey() {
    await setSetting(SETTINGS_KEYS.twelveDataApiKey, tdKey.trim());
    flash("Clé Twelve Data enregistrée");
  }

  async function saveCrypto() {
    await setSetting(SETTINGS_KEYS.cryptoWorkerUrl, workerUrl.trim());
    await setSetting(SETTINGS_KEYS.cryptoWorkerToken, workerToken.trim());
    flash("Backend crypto enregistré");
  }

  return (
    <div>
      <div className="page-title">
        <div>
          <h1>Réglages</h1>
          <div className="sub">Sauvegarde & préférences</div>
        </div>
      </div>

      <SyncCard intro="Connecte-toi pour retrouver ta collection et ton patrimoine sur tous tes appareils (PC, téléphone), synchronisés automatiquement." />

      <div className="card">
        <h2 className="section">Clé API Twelve Data</h2>
        <p style={{ color: "var(--paper-dim)", fontSize: 13.5, marginTop: 0, marginBottom: 16 }}>
          Nécessaire pour rafraîchir les prix des actions / ETF (onglet Patrimoine →
          Bourse & Crypto). Les cryptos (CoinGecko) n'en ont pas besoin. Clé gratuite
          sur twelvedata.com.
        </p>
        <div className="field">
          <label>Clé API</label>
          <input
            value={tdKey}
            onChange={(e) => setTdKey(e.target.value)}
            placeholder="Votre clé Twelve Data (optionnel)"
          />
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
          <button className="btn primary" onClick={saveTdKey}>
            Enregistrer
          </button>
        </div>
      </div>

      <div className="card">
        <h2 className="section">Backend crypto (Cloudflare Worker)</h2>
        <p style={{ color: "var(--paper-dim)", fontSize: 13.5, marginTop: 0, marginBottom: 16 }}>
          Pour récupérer automatiquement tes soldes OKX / Kraken. Colle l'URL de
          ton Worker et le jeton (CLIENT_TOKEN) que tu as défini.
        </p>
        <div className="field">
          <label>URL du Worker</label>
          <input
            value={workerUrl}
            onChange={(e) => setWorkerUrl(e.target.value)}
            placeholder="https://patrimoine-crypto.xxx.workers.dev"
          />
        </div>
        <div className="field">
          <label>Jeton (CLIENT_TOKEN)</label>
          <input
            value={workerToken}
            onChange={(e) => setWorkerToken(e.target.value)}
            placeholder="ton jeton"
          />
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
          <button className="btn primary" onClick={saveCrypto}>
            Enregistrer
          </button>
        </div>
      </div>

      <BackupCard tables={TABLES} filePrefix="patrimoine-backup-" />

      <div className="card">
        <h2 className="section">À propos</h2>
        <p style={{ color: "var(--paper-dim)", fontSize: 13.5, margin: 0 }}>
          Patrimoine — suivi de collection et de patrimoine. Données 100% locales,
          sans compte ni serveur.
        </p>
      </div>

      {msg && <div className="toast">{msg}</div>}
    </div>
  );
}
