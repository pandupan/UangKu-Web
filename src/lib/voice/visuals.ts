import { VALID_WALLET_DRAFT_TYPES } from "./constants";
import { normalizeKey } from "./matching";
import { normalizeIndonesianFinanceTranscript } from "./stt";
import type { VoiceWalletDraftType } from "./types";

const HEX_COLOR_REGEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/u;
const COMPACT_ICON_ID_REGEX = /[^a-z0-9-]+/gu;
const REDUNDANT_WALLET_PREFIX_REGEX =
  /^(?:(?:bank|rekening|dompet|e[\s-]*wallet|ewallet|akun|saldo)\s+)+/iu;

const WALLET_ICON_PRESETS = new Set([
  "bca",
  "mandiri",
  "bri",
  "bni",
  "bsi",
  "cimb",
  "jago",
  "seabank",
  "blu",
  "jenius",
  "permata",
  "gopay",
  "ovo",
  "dana",
  "shopeepay",
  "linkaja",
  "bibit",
  "stockbit",
  "ajaib",
  "bareksa",
  "pluang",
  "ipot",
  "cash",
  "bank",
  "ewallet",
  "investment",
]);

const WALLET_ICON_INFERENCE_RULES: readonly {
  color: string;
  displayName: string;
  icon: string;
  keywords: readonly string[];
  type: VoiceWalletDraftType;
}[] = [
  {
    keywords: [
      "seabank",
      "sea bank",
      "see bank",
      "sbank",
      "sibank",
      "si bank",
      "sebank",
      "sibeng",
      "si beng",
      "sibenk",
      "si benk",
      "cibeng",
      "sibang",
      "si bang",
      "sea bang",
    ],
    displayName: "SeaBank",
    icon: "seabank",
    type: "BANK",
    color: "#E85D26",
  },
  {
    keywords: [
      "bca",
      "m bca",
      "mbca",
      "mybca",
      "bca mobile",
      "besea",
      "becea",
      "be ce a",
      "em bca",
    ],
    displayName: "BCA",
    icon: "bca",
    type: "BANK",
    color: "#38BDF8",
  },
  {
    keywords: ["mandiri", "livin", "living", "lifin", "liwin", "livin mandiri"],
    displayName: "Mandiri",
    icon: "mandiri",
    type: "BANK",
    color: "#38BDF8",
  },
  {
    keywords: ["bri", "brimo", "bri mobile", "berei"],
    displayName: "BRI",
    icon: "bri",
    type: "BANK",
    color: "#38BDF8",
  },
  {
    keywords: ["bni", "wondr", "wonder", "bni mobile", "benei"],
    displayName: "BNI",
    icon: "bni",
    type: "BANK",
    color: "#E85D26",
  },
  {
    keywords: ["bsi", "byond", "beyond", "bsi mobile"],
    displayName: "BSI",
    icon: "bsi",
    type: "BANK",
    color: "#8AE8A8",
  },
  {
    keywords: ["cimb", "cimb niaga", "octo", "okto", "simb", "sim niaga"],
    displayName: "CIMB Niaga",
    icon: "cimb",
    type: "BANK",
    color: "#E85D26",
  },
  {
    keywords: ["jago", "kantong jago", "bank jago"],
    displayName: "Bank Jago",
    icon: "jago",
    type: "BANK",
    color: "#FFD54F",
  },
  {
    keywords: ["blu", "blu bca", "blue bca", "blu by bca"],
    displayName: "blu",
    icon: "blu",
    type: "BANK",
    color: "#38BDF8",
  },
  {
    keywords: ["jenius", "bank jenius", "btpn jenius"],
    displayName: "Jenius",
    icon: "jenius",
    type: "BANK",
    color: "#38BDF8",
  },
  {
    keywords: ["permata", "permata bank"],
    displayName: "Permata",
    icon: "permata",
    type: "BANK",
    color: "#8AE8A8",
  },
  {
    keywords: [
      "shopeepay",
      "shopee pay",
      "spay",
      "sopei",
      "sopipei",
      "sopi pei",
      "shopepay",
      "shopi pay",
      "shopi pei",
      "syopipei",
    ],
    displayName: "ShopeePay",
    icon: "shopeepay",
    type: "EWALLET",
    color: "#E85D26",
  },
  {
    keywords: ["gopay", "go pay", "gopei", "go pei", "gopai", "go pai"],
    displayName: "GoPay",
    icon: "gopay",
    type: "EWALLET",
    color: "#38BDF8",
  },
  {
    keywords: ["ovo", "opo"],
    displayName: "OVO",
    icon: "ovo",
    type: "EWALLET",
    color: "#C4B5FD",
  },
  {
    keywords: ["dana"],
    displayName: "DANA",
    icon: "dana",
    type: "EWALLET",
    color: "#38BDF8",
  },
  {
    keywords: ["linkaja", "link aja", "ling aja", "lingaja"],
    displayName: "LinkAja",
    icon: "linkaja",
    type: "EWALLET",
    color: "#E85D26",
  },
  {
    keywords: ["bibit"],
    displayName: "Bibit",
    icon: "bibit",
    type: "INVESTMENT",
    color: "#8AE8A8",
  },
  {
    keywords: ["stockbit", "stock bit", "stokbit", "stok bit"],
    displayName: "Stockbit",
    icon: "stockbit",
    type: "INVESTMENT",
    color: "#8AE8A8",
  },
  {
    keywords: ["ajaib"],
    displayName: "Ajaib",
    icon: "ajaib",
    type: "INVESTMENT",
    color: "#38BDF8",
  },
  {
    keywords: ["bareksa"],
    displayName: "Bareksa",
    icon: "bareksa",
    type: "INVESTMENT",
    color: "#8AE8A8",
  },
  {
    keywords: ["pluang"],
    displayName: "Pluang",
    icon: "pluang",
    type: "INVESTMENT",
    color: "#38BDF8",
  },
  {
    keywords: ["ipot"],
    displayName: "IPOT",
    icon: "ipot",
    type: "INVESTMENT",
    color: "#C4B5FD",
  },
  {
    keywords: ["tunai", "cash", "dompet fisik", "kontan"],
    displayName: "Tunai",
    icon: "cash",
    type: "CASH",
    color: "#FFD54F",
  },
];

/**
 * Canonicalizes Indonesian bank, e-wallet, and investment wallet names
 * (including phonetic STT mishearings like "sibeng" or "bank sibeng" -> "SeaBank")
 * while keeping custom names (e.g. "BCA Tabungan") intact.
 */
export function canonicalizeWalletBrandName(rawName: string): string {
  const trimmed = rawName.trim();
  if (!trimmed) {
    return "";
  }
  const fullNorm = normalizeKey(trimmed);
  const stripped = trimmed.replace(REDUNDANT_WALLET_PREFIX_REGEX, "").trim();
  const strippedNorm = normalizeKey(stripped);

  for (const rule of WALLET_ICON_INFERENCE_RULES) {
    const exactFull = rule.keywords.includes(fullNorm);
    const exactStripped =
      strippedNorm.length > 0 && rule.keywords.includes(strippedNorm);
    if (exactFull || exactStripped) {
      if (rule.icon === "jago" && strippedNorm === "jago" && !exactFull) {
        return "Bank Jago";
      }
      if (rule.icon === "jago" && fullNorm === "jago") {
        return "Jago";
      }
      return rule.displayName;
    }
  }

  return normalizeIndonesianFinanceTranscript(trimmed);
}

/**
 * Returns the matched brand inference rule for a wallet name candidate, if any.
 */
export function findWalletBrandRule(rawName: string): {
  color: string;
  displayName: string;
  icon: string;
  type: VoiceWalletDraftType;
} | null {
  const stripped = rawName.replace(REDUNDANT_WALLET_PREFIX_REGEX, "").trim();
  const candidate = normalizeKey(stripped || rawName);
  if (!candidate) {
    return null;
  }
  const padded = ` ${candidate} `;
  const rule = WALLET_ICON_INFERENCE_RULES.find((entry) =>
    entry.keywords.some((kw) => padded.includes(` ${kw} `))
  );
  if (!rule) {
    return null;
  }
  return {
    displayName: rule.displayName,
    icon: rule.icon,
    type: rule.type,
    color: rule.color,
  };
}

const PELESIR_COLOR_WORDS: readonly {
  hex: string;
  keywords: readonly string[];
}[] = [
  { keywords: ["ungu", "purple", "violet", "lavender"], hex: "#C4B5FD" },
  { keywords: ["kuning", "yellow", "emas", "gold"], hex: "#FFD54F" },
  { keywords: ["hijau", "ijo", "green", "mint"], hex: "#8AE8A8" },
  {
    keywords: ["oranye", "oren", "jingga", "orange", "merah", "red"],
    hex: "#E85D26",
  },
  { keywords: ["biru", "blue", "cyan"], hex: "#38BDF8" },
  { keywords: ["pink", "merah muda", "rose"], hex: "#F472B6" },
];

const CATEGORY_ICON_INFERENCE_RULES: readonly {
  color: string;
  icon: string;
  keywords: readonly string[];
}[] = [
  {
    keywords: ["skincare", "kecantikan", "beauty", "kosmetik", "makeup"],
    icon: "sparkles",
    color: "#C4B5FD",
  },
  {
    keywords: ["makan", "minum", "kopi", "kuliner", "jajan", "kafe"],
    icon: "utensils",
    color: "#E85D26",
  },
  {
    keywords: [
      "transport",
      "ojol",
      "bensin",
      "kendaraan",
      "parkir",
      "perjalanan",
    ],
    icon: "car",
    color: "#FFD54F",
  },
  {
    keywords: ["belanja", "fashion", "baju", "sepatu", "groceries"],
    icon: "shopping-bag",
    color: "#F472B6",
  },
  {
    keywords: ["tagihan", "listrik", "internet", "kos", "cicilan", "pajak"],
    icon: "receipt",
    color: "#38BDF8",
  },
  {
    keywords: ["hiburan", "game", "hobi", "nonton", "musik", "liburan"],
    icon: "gamepad-2",
    color: "#C4B5FD",
  },
  {
    keywords: ["kesehatan", "obat", "dokter", "gym", "olahraga", "vitamin"],
    icon: "heart-pulse",
    color: "#F472B6",
  },
  {
    keywords: [
      "gaji",
      "freelance",
      "bisnis",
      "proyek",
      "project",
      "kerja",
      "usaha",
      "honor",
      "komisi",
    ],
    icon: "briefcase",
    color: "#8AE8A8",
  },
  {
    keywords: ["bonus", "thr", "investasi", "dividen", "cuan"],
    icon: "sparkles",
    color: "#FFD54F",
  },
  {
    keywords: ["hadiah", "kado", "angpao", "donasi", "zakat"],
    icon: "gift",
    color: "#F472B6",
  },
];

export function inferPelesirColorFromText(text: string): string | null {
  const padded = ` ${normalizeKey(text)} `;
  for (const rule of PELESIR_COLOR_WORDS) {
    if (rule.keywords.some((kw) => padded.includes(` ${kw} `))) {
      return rule.hex;
    }
  }
  return null;
}

export function inferWalletDraftVisuals(params: {
  color?: string | null;
  icon?: string | null;
  name: string;
  reasoning?: string | null;
  type?: string | null;
}): { color: string; icon: string; type: VoiceWalletDraftType } {
  const paddedName = ` ${normalizeKey(params.name)} `;
  const rule = WALLET_ICON_INFERENCE_RULES.find((entry) =>
    entry.keywords.some((kw) => paddedName.includes(` ${kw} `))
  );

  const rawUpperType = params.type?.trim().toUpperCase() as
    | VoiceWalletDraftType
    | undefined;
  const type: VoiceWalletDraftType =
    rawUpperType && VALID_WALLET_DRAFT_TYPES.has(rawUpperType)
      ? rawUpperType
      : (rule?.type ?? "BANK");

  const rawIcon = params.icon?.trim().toLowerCase() ?? "";
  const defaultIconByType: Record<VoiceWalletDraftType, string> = {
    CASH: "cash",
    BANK: "bank",
    EWALLET: "ewallet",
    INVESTMENT: "investment",
  };
  const icon =
    rule?.icon ??
    (WALLET_ICON_PRESETS.has(rawIcon) ? rawIcon : defaultIconByType[type]);

  const rawColor = params.color?.trim() ?? "";
  const defaultColorByType: Record<VoiceWalletDraftType, string> = {
    CASH: "#FFD54F",
    BANK: "#38BDF8",
    EWALLET: "#E85D26",
    INVESTMENT: "#8AE8A8",
  };
  const color = HEX_COLOR_REGEX.test(rawColor)
    ? rawColor.toUpperCase()
    : (inferPelesirColorFromText(params.reasoning ?? "") ??
      rule?.color ??
      defaultColorByType[type]);

  return { type, icon, color };
}

export function inferCategoryDraftVisuals(params: {
  color?: string | null;
  icon?: string | null;
  kind: "EXPENSE" | "INCOME";
  name: string;
  reasoning?: string | null;
}): { color: string; icon: string } {
  const paddedName = ` ${normalizeKey(params.name)} `;
  const rule = CATEGORY_ICON_INFERENCE_RULES.find((entry) =>
    entry.keywords.some((kw) => paddedName.includes(` ${kw} `))
  );

  const rawIcon = (params.icon ?? "")
    .trim()
    .toLowerCase()
    .replace(COMPACT_ICON_ID_REGEX, "")
    .slice(0, 40);
  const icon = rawIcon || rule?.icon || "tag";

  const rawColor = params.color?.trim() ?? "";
  const fallbackColor = params.kind === "INCOME" ? "#8AE8A8" : "#FFD54F";
  const color = HEX_COLOR_REGEX.test(rawColor)
    ? rawColor.toUpperCase()
    : (inferPelesirColorFromText(params.reasoning ?? "") ??
      rule?.color ??
      fallbackColor);

  return { icon, color };
}
