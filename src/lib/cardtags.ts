import type { Card } from "../db/db";

/* ============================================================
   Étiquettes « type de carte » pour les filtres de la collection.
   Déduites automatiquement de la rareté / du suffixe TCGdex et du
   nom, mais modifiables à la main sur chaque carte (card.tags) :
   TCGdex ne distingue pas tout (ex. alt-arts Épée & Bouclier).
   ============================================================ */

export const CARD_TAGS = [
  { key: "ex", label: "ex" },
  { key: "ar", label: "AR" },
  { key: "alt", label: "Alt" },
  { key: "promo", label: "Promo" },
] as const;

/** Extensions promo TCGdex (Black Star Promos des différentes ères). */
const PROMO_SETS = new Set([
  "basep", "np", "dpp", "hgssp", "bwp", "xyp", "smp", "swshp", "svp", "mep", "wp",
]);

type TagSource = Pick<Card, "name" | "rarity" | "suffix" | "setName" | "apiId">;

/** Étiquettes déduites des données de la carte. */
export function autoTags(c: TagSource): string[] {
  const tags: string[] = [];
  const name = (c.name || "").trim();
  const rarity = (c.rarity || "").toLowerCase();
  const suffix = (c.suffix || "").toLowerCase();

  // ex / EX : suffixe TCGdex, ou nom finissant par « ex » (Dracaufeu-ex, Mewtwo EX)
  if (suffix === "ex" || /(^|[\s-])ex(\s|$)/i.test(name)) tags.push("ex");

  // Illustration spéciale rare (= alt-art moderne) avant Illustration rare (AR)
  const isIllustration = /illustra|ilustra/.test(rarity);
  const isSpecial = /sp[eé]cial|spezial|especial/.test(rarity);
  if (isIllustration && isSpecial) tags.push("alt");
  else if (isIllustration) tags.push("ar");

  // Promo : rareté, nom d'extension, ou extension promo connue
  const setId = (c.apiId || "").includes("-")
    ? (c.apiId as string).slice(0, (c.apiId as string).lastIndexOf("-")).toLowerCase()
    : "";
  if (
    rarity.includes("promo") ||
    /promo/i.test(c.setName || "") ||
    PROMO_SETS.has(setId)
  )
    tags.push("promo");

  return tags;
}

/** Étiquettes effectives : choix manuel s'il existe, sinon déduction. */
export function cardTags(c: Card): string[] {
  return c.tags ?? autoTags(c);
}

export function sameTags(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const s = new Set(a);
  return b.every((t) => s.has(t));
}
