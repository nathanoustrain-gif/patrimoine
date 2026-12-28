/* ============================================================
   Images de secours pour les cartes que TCGdex n'illustre pas
   (promos Méga-Évolution, collections classiques, galeries…).
   Source : images.scrydex.com, scans anglais. Correspondances
   vérifiées le 2026-12-28. Attention : scrydex renvoie un dos de
   carte (et non une erreur) pour un numéro inconnu, donc ne
   jamais deviner un numéro.
   ============================================================ */

/** Extension TCGdex → extension scrydex (mêmes numéros de carte). */
const SETS: Record<string, string> = {
  mep: "mep",
  mee: "mee",
  sve: "sve",
  svp: "svp",
  swshp: "swshp",
  smp: "smp",
  "sm3.5": "sm35",
  "sm7.5": "sm75",
  "swsh4.5sv": "swsh45sv",
  "swsh12.5gg": "swsh12pt5gg",
  swsh9tg: "swsh9tg",
  swsh10tg: "swsh10tg",
  swsh11tg: "swsh11tg",
  swsh12tg: "swsh12tg",
  "2011bw": "mcd11",
  "2012bw": "mcd12",
  "2014xy": "mcd14",
  "2015xy": "mcd15",
  "2016xy": "mcd16",
  "2017sm": "mcd17",
  "2021swsh": "mcd21",
  "2022swsh": "mcd22",
  "2023sv": "mcd23",
  "2024sv": "mcd24",
};

/** 30 ans – Collection Classique : scrydex garde les numéros d'origine.
    Absentes de scrydex : 004 Genesect EX, 022 Palkia, 023 M-Gardevoir EX. */
const CLASSIC_30: Record<string, number> = {
  "001": 4, "002": 5, "003": 11, "005": 18, "006": 19, "007": 25, "008": 33,
  "009": 41, "010": 43, "011": 47, "012": 50, "013": 57, "014": 58, "015": 69,
  "016": 85, "017": 89, "018": 94, "019": 99, "020": 100, "021": 101,
  "024": 106, "025": 108, "026": 114, "027": 123, "028": 138, "029": 149,
  "030": 203,
};

/** Célébrations – Collection Classique. */
const CLASSIC_25: Record<string, string> = {
  CC001: "2_A", CC002: "4_A", CC003: "15_A1", CC004: "73_A", CC005: "8_A",
  CC006: "15_A2", CC007: "15_A3", CC008: "24_A", CC009: "20_A", CC010: "66_A",
  CC011: "9_A", CC012: "86_A", CC013: "88_A", CC014: "93_A", CC015: "17_A",
  CC016: "15_A4", CC017: "109_A", CC018: "145_A", CC019: "107_A",
  CC020: "113_A", CC021: "114_A", CC022: "54_A", CC023: "97_A", CC024: "76_A",
  CC025: "60_A",
};

export interface CardImages {
  image?: string;
  imageLarge?: string;
}

/** Image de secours vérifiée pour un id TCGdex, ou {} s'il n'y en a pas. */
export function fallbackImages(apiId?: string): CardImages {
  const cut = (apiId ?? "").lastIndexOf("-");
  if (!apiId || cut < 1) return {};
  const set = apiId.slice(0, cut);
  const num = apiId.slice(cut + 1);
  let ref: string | undefined;
  if (set === "30th-c") {
    if (CLASSIC_30[num]) ref = `me55c-${CLASSIC_30[num]}`;
  } else if (set === "cel25cc") {
    if (CLASSIC_25[num]) ref = `cel25c-${CLASSIC_25[num]}`;
  } else if (SETS[set]) {
    ref = `${SETS[set]}-${num.replace(/^0+(?=.)/, "")}`;
  }
  if (!ref) return {};
  const base = `https://images.scrydex.com/pokemon/${ref}`;
  return { image: base + "/small", imageLarge: base + "/large" };
}

/**
 * Bon id TCGdex d'une carte de la Collection Classique 30 ans enregistrée avec
 * son numéro d'origine (ancienne source). Ex. Pikachu n° 58 → 30th-c-014.
 * undefined si la carte n'est pas concernée ou si le numéro est inconnu.
 */
export function classic30Id(apiId?: string, number?: string): string | undefined {
  if (!/^(30th-c|me55c)-/.test(apiId ?? "") || !number) return undefined;
  if (/^0\d\d$/.test(number)) return undefined; // numéro TCGdex, déjà juste
  const hit = Object.entries(CLASSIC_30).find(([, n]) => String(n) === number);
  return hit ? `30th-c-${hit[0]}` : undefined;
}
