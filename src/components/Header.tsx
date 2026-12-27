import { useLocation } from "react-router-dom";

const LABELS: Record<string, string> = {
  collection: "Collection",
  patrimoine: "Patrimoine",
  parametres: "Réglages",
};

export default function Header({ brand = "Patrimoine" }: { brand?: string }) {
  const { pathname } = useLocation();
  const section = pathname.split("/")[1] || "collection";
  return (
    <header className="app-header">
      <div className="brand">
        <span className="mark">{brand}</span>
        <span className="dot" />
      </div>
      <span className="ctx">{LABELS[section] ?? ""}</span>
    </header>
  );
}
