import { useEffect } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import Header from "./components/Header";
import BottomNav from "./components/BottomNav";
import UpdateBanner from "./components/UpdateBanner";
import SyncCard from "./components/settings/SyncCard";
import BackupCard from "./components/settings/BackupCard";
import { recategorizeSealed } from "./lib/migrations";
import { useAuthUser } from "./lib/auth";
import { startSync, stopSync, COLLECTION_STORES } from "./lib/cloudsync";
import { startShare, stopShare } from "./lib/share";
import CollectionPage from "./pages/CollectionPage";
import SharedPage from "./pages/SharedPage";

/**
 * Version partageable de l'app : uniquement la collection (cartes, scellé,
 * tableau de bord). Servie sous /pokemon/, elle n'embarque ni l'interface
 * Patrimoine ni les réglages bourse/crypto, et ne synchronise que la collection.
 */
export default function PokemonApp() {
  return (
    <Routes>
      {/* Lien public : simple consultation, sans connexion ni synchro */}
      <Route path="/vue/:id" element={<SharedPage />} />
      <Route path="*" element={<OwnCollection />} />
    </Routes>
  );
}

function OwnCollection() {
  const user = useAuthUser();

  useEffect(() => {
    recategorizeSealed();
  }, []);

  useEffect(() => {
    if (user) startSync(user.uid, COLLECTION_STORES).then(() => startShare(user.uid));
    else if (user === null) {
      stopShare();
      stopSync();
    }
  }, [user]);

  return (
    <div className="app-shell">
      <Header brand="Ma Collection" />
      <main className="app-main">
        <Routes>
          <Route path="/collection" element={<CollectionPage />} />
          <Route path="/parametres" element={<PokemonSettings />} />
          <Route path="*" element={<Navigate to="/collection" replace />} />
        </Routes>
      </main>
      <BottomNav collectionOnly />
      <UpdateBanner />
    </div>
  );
}

function PokemonSettings() {
  return (
    <div>
      <div className="page-title">
        <div>
          <h1>Réglages</h1>
          <div className="sub">Synchronisation & sauvegarde</div>
        </div>
      </div>
      <SyncCard intro="Connecte-toi pour retrouver ta collection sur tous tes appareils (PC, téléphone). C'est facultatif : sans connexion, tout reste sur cet appareil." />
      <BackupCard
        tables={["cards", "sealed", "snapshots", "priceHistory"]}
        filePrefix="collection-backup-"
      />
      <div className="card">
        <h2 className="section">À propos</h2>
        <p style={{ color: "var(--paper-dim)", fontSize: 13.5, margin: 0 }}>
          Tes cartes sont enregistrées dans ce navigateur. Si tu te connectes avec
          Google, une copie est aussi stockée dans la base en ligne de l'app, gérée
          par la personne qui te l'a partagée. Prix fournis par TCGdex, à titre
          indicatif. App non officielle, sans lien avec The Pokémon Company.
        </p>
      </div>
    </div>
  );
}
