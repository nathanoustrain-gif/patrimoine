import { useEffect } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import Header from "./components/Header";
import BottomNav from "./components/BottomNav";
import UpdateBanner from "./components/UpdateBanner";
import { recategorizeSealed } from "./lib/migrations";
import { useAuthUser } from "./lib/auth";
import { startSync, stopSync } from "./lib/cloudsync";
import { startShare, stopShare } from "./lib/share";
import CollectionPage from "./pages/CollectionPage";
import PatrimoinePage from "./pages/PatrimoinePage";
import SettingsPage from "./pages/SettingsPage";

export default function App() {
  const user = useAuthUser();

  useEffect(() => {
    recategorizeSealed();
  }, []);

  // Démarre/arrête la synchro cloud selon l'état de connexion.
  useEffect(() => {
    if (user) startSync(user.uid).then(() => startShare(user.uid));
    else if (user === null) {
      stopShare();
      stopSync();
    }
  }, [user]);

  return (
    <div className="app-shell">
      <Header />
      <main className="app-main">
        <Routes>
          <Route path="/" element={<Navigate to="/collection" replace />} />
          <Route path="/collection" element={<CollectionPage />} />
          <Route path="/patrimoine" element={<PatrimoinePage />} />
          <Route path="/parametres" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/collection" replace />} />
        </Routes>
      </main>
      <BottomNav />
      <UpdateBanner />
    </div>
  );
}
