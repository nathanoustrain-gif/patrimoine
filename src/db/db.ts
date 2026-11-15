import Dexie, { type EntityTable } from "dexie";

/* ============================================================
   Modèle de données — V1 (module Collection prioritaire)
   Stockage 100% local via IndexedDB.
   ============================================================ */

/** Carte à l'unité */
export interface Card {
  id: string;
  /** id de la carte dans l'API TCGdex (si trouvée automatiquement) */
  apiId?: string;
  /** langue utilisée pour l'API (fr/en…), pour rafraîchir le bon prix */
  apiLang?: string;
  name: string;
  setName?: string;
  /** numéro dans l'extension, ex : "25/102" */
  number?: string;
  /** URL de l'image (petite / grande) */
  image?: string;
  imageLarge?: string;
  language: string; // "EN", "FR", "JP"...
  condition: string; // "NM", "EX"...
  quantity: number;
  purchasePrice?: number;
  purchaseDate?: string; // ISO yyyy-mm-dd
  /** prix de marché récupéré via l'API (Cardmarket) */
  marketPrice?: number;
  marketPriceDate?: number; // timestamp de la dernière MAJ
  /** langue d'où provient le prix (peut différer de la langue de la carte) */
  priceLang?: string;
  /** prix saisi/forcé à la main (prioritaire sur le prix API s'il est défini) */
  manualPrice?: number;
  /** seuils d'alerte sur le prix effectif (€) */
  alertAbove?: number;
  alertBelow?: number;
  /** rareté TCGdex ("Illustration rare", "Promo"… ; "" = vérifiée, inconnue) */
  rarity?: string;
  /** suffixe TCGdex ("ex", "V"…) */
  suffix?: string;
  /** étiquettes choisies à la main (ex, ar, alt, promo) ; sinon déduites */
  tags?: string[];
  /** état d'alerte courant : côté déclenché + acquittement (vu) */
  alertHit?: "above" | "below";
  alertSeen?: boolean;
  note?: string;
  createdAt: number;
  updatedAt: number;
}

/** Produit scellé (ETB, bundle, display, coffret...) */
export interface Sealed {
  id: string;
  name: string;
  setName?: string;
  type?: string; // "ETB", "Bundle", "Display", "Coffret"...
  image?: string;
  quantity: number;
  purchasePrice?: number; // unitaire
  purchaseDate?: string;
  purchaseLocation?: string;
  /** prix de marché saisi à la main en V1 */
  marketPrice?: number;
  marketPriceDate?: number;
  note?: string;
  createdAt: number;
  updatedAt: number;
}

/** Instantané de la valeur de la collection, pris à chaque MAJ des prix */
export interface Snapshot {
  id: string;
  date: number; // timestamp
  cardsValue: number;
  sealedValue: number;
  totalValue: number;
  totalCost: number;
}

/** Point d'historique de prix d'une carte (un par carte et par jour). */
export interface PriceHistory {
  id: string; // cardId + ":" + YYYY-MM-DD
  cardId: string;
  date: string; // YYYY-MM-DD
  price: number; // prix effectif (cardPrice) ce jour-là
}

/** Réglages clé/valeur (clé API, préférences...) */
export interface Setting {
  key: string;
  value: unknown;
}

/** Compte (courant, épargne, livret, courtage, wallet crypto) */
export interface Account {
  id: string;
  name: string;
  type: string; // courant | epargne | livretA | courtage | crypto
  institution?: string;
  /** solde de référence (ou solde si aucune position) */
  balance: number;
  /** compte partagé : exclu du patrimoine total, affiché à part */
  shared?: boolean;
  sharedWith?: string;
  /** compte exchange auto (ex. "okx-me") : solde récupéré via le Worker */
  exchange?: string;
  exchangeValue?: number; // dernier total EUR récupéré
  exchangeAssets?: { symbol: string; amount: number; eur: number | null }[];
  exchangeUpdated?: number; // timestamp de la dernière récupération
  exchangeError?: string; // dernier message d'erreur (si échec)
  /** annotations par actif synchronisé (clé = symbole) : PRU, date, cible */
  assetNotes?: Record<string, AssetNote>;
  createdAt: number;
}

/** Annotation manuelle sur un actif d'un compte exchange synchronisé. */
export interface AssetNote {
  avgBuyPrice?: number;
  buyDate?: string; // ISO yyyy-mm-dd
  targetPrice?: number;
}

/** Point d'historique du patrimoine (un par jour). */
export interface WealthPoint {
  id: string; // YYYY-MM-DD
  date: string; // YYYY-MM-DD
  /** patrimoine total (comptes non partagés + collection) */
  total: number;
  /** détail par catégorie : types de compte + "collection" */
  parts: Record<string, number>;
  updatedAt: number;
}

/** Point d'historique de prix unitaire d'une position (un par jour). */
export interface PositionHistory {
  id: string; // key + ":" + YYYY-MM-DD
  /** id de la position manuelle, ou "accountId:SYMBOLE" pour un actif synchronisé */
  key: string;
  date: string; // YYYY-MM-DD
  price: number; // prix unitaire en €
}

/** Position bourse / crypto rattachée à un compte courtage/crypto */
export interface Position {
  id: string;
  accountId: string;
  assetType: string; // stock | crypto
  symbol: string;
  name: string;
  coingeckoId?: string | null;
  quantity: number;
  avgBuyPrice?: number | null;
  /** date d'achat (ISO yyyy-mm-dd) */
  buyDate?: string;
  /** prix cible visé, par unité (€) */
  targetPrice?: number | null;
  currentPrice?: number | null;
  lastPriceUpdate?: number | null;
}

export const db = new Dexie("PatrimoineDB") as Dexie & {
  cards: EntityTable<Card, "id">;
  sealed: EntityTable<Sealed, "id">;
  snapshots: EntityTable<Snapshot, "id">;
  settings: EntityTable<Setting, "key">;
  accounts: EntityTable<Account, "id">;
  positions: EntityTable<Position, "id">;
  priceHistory: EntityTable<PriceHistory, "id">;
  positionHistory: EntityTable<PositionHistory, "id">;
  wealthHistory: EntityTable<WealthPoint, "id">;
};

db.version(1).stores({
  cards: "id, name, setName, language",
  sealed: "id, name, setName, type",
  snapshots: "id, date",
  settings: "key",
});

db.version(2).stores({
  accounts: "id, type",
  positions: "id, accountId, assetType",
});

db.version(3).stores({
  priceHistory: "id, cardId, date",
});

db.version(4).stores({
  positionHistory: "id, key, date",
});

db.version(5).stores({
  wealthHistory: "id, date",
});

/** Identifiant court unique */
export function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
