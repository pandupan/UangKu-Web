import type { TransactionTypeValue } from "../accounting";
import type { VoiceCategoryContext, VoiceWalletContext } from "./types";

const NON_ALNUM_REGEX = /[^a-z0-9]+/gu;

export function normalizeKey(value: string): string {
  return value.toLowerCase().replace(NON_ALNUM_REGEX, " ").trim();
}

export function compactKey(value: string): string {
  return value.toLowerCase().replace(NON_ALNUM_REGEX, "");
}

export function getDefaultWallet(
  wallets: readonly VoiceWalletContext[]
): VoiceWalletContext | null {
  if (wallets.length === 0) {
    return null;
  }
  const tunai = wallets.find((w) => normalizeKey(w.name) === "tunai");
  if (tunai) {
    return tunai;
  }
  const personal = wallets.find((w) => w.type !== "SHARED");
  return personal ?? wallets[0] ?? null;
}

export function matchWalletByIdOrName(
  wallets: readonly VoiceWalletContext[],
  walletId?: string | null,
  walletName?: string | null,
  excludeWalletId?: string | null
): VoiceWalletContext | null {
  const candidates = excludeWalletId
    ? wallets.filter((w) => w.id !== excludeWalletId)
    : wallets;

  if (walletId) {
    const exactId = candidates.find((w) => w.id === walletId);
    if (exactId) {
      return exactId;
    }
  }

  if (!walletName) {
    return null;
  }

  const targetNorm = normalizeKey(walletName);
  const targetCompact = compactKey(walletName);
  if (!targetNorm) {
    return null;
  }

  if (
    targetNorm === "cash" ||
    targetNorm === "uang tunai" ||
    targetNorm === "tunai" ||
    targetNorm === "dompet tunai"
  ) {
    const cashWallet = candidates.find(
      (w) => normalizeKey(w.name) === "tunai" || w.type === "CASH"
    );
    if (cashWallet) {
      return cashWallet;
    }
  }

  if (targetNorm.includes("dompet bersama") || targetNorm === "bersama") {
    const sharedWallet = candidates.find((w) => w.type === "SHARED");
    if (sharedWallet) {
      return sharedWallet;
    }
  }

  const exactName = candidates.find(
    (w) =>
      normalizeKey(w.name) === targetNorm ||
      compactKey(w.name) === targetCompact
  );
  if (exactName) {
    return exactName;
  }

  const partialMatch = candidates.find((w) => {
    const nameNorm = normalizeKey(w.name);
    const nameCompact = compactKey(w.name);
    return (
      nameNorm.includes(targetNorm) ||
      targetNorm.includes(nameNorm) ||
      (targetCompact.length >= 3 &&
        (nameCompact.includes(targetCompact) ||
          targetCompact.includes(nameCompact)))
    );
  });

  if (partialMatch) {
    return partialMatch;
  }

  return findWalletByAliasInText(` ${targetNorm} `, candidates);
}

const WALLET_ALIAS_RULES: readonly {
  aliases: readonly string[];
  matchNames: readonly string[];
  walletType?: VoiceWalletContext["type"];
}[] = [
  {
    aliases: [
      "m bca",
      "mbca",
      "besea",
      "becea",
      "be ce a",
      "em bca",
      "bca mobile",
      "mybca",
      "bank bca",
    ],
    matchNames: ["bca"],
    walletType: "BANK",
  },
  {
    aliases: [
      "livin",
      "living",
      "lifin",
      "liwin",
      "livin mandiri",
      "mandiri mobile",
      "bank mandiri",
    ],
    matchNames: ["mandiri"],
    walletType: "BANK",
  },
  {
    aliases: ["brimo", "bri mobile", "berei", "bank bri"],
    matchNames: ["bri"],
    walletType: "BANK",
  },
  {
    aliases: ["wondr", "wonder", "bni mobile", "benei", "bank bni"],
    matchNames: ["bni"],
    walletType: "BANK",
  },
  {
    aliases: ["byond", "beyond", "bsi mobile", "bank bsi"],
    matchNames: ["bsi"],
    walletType: "BANK",
  },
  {
    aliases: ["octo", "okto", "cimb niaga", "simb", "sim niaga"],
    matchNames: ["cimb"],
    walletType: "BANK",
  },
  {
    aliases: ["kantong jago", "bank jago", "jago syariah"],
    matchNames: ["jago"],
    walletType: "BANK",
  },
  {
    aliases: [
      "sbank",
      "sea bank",
      "see bank",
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
    matchNames: ["seabank"],
    walletType: "BANK",
  },
  {
    aliases: ["blu bca", "blue bca", "blu by bca"],
    matchNames: ["blu"],
    walletType: "BANK",
  },
  {
    aliases: ["bank jenius", "btpn jenius"],
    matchNames: ["jenius"],
    walletType: "BANK",
  },
  {
    aliases: [
      "spay",
      "sopei",
      "shopepay",
      "shopee pay",
      "sopipei",
      "sopi pei",
      "shopi pay",
      "shopi pei",
      "syopipei",
    ],
    matchNames: ["shopeepay"],
    walletType: "EWALLET",
  },
  {
    aliases: ["gopei", "go pei", "go pay", "gopai", "go pai"],
    matchNames: ["gopay"],
    walletType: "EWALLET",
  },
  {
    aliases: ["opo"],
    matchNames: ["ovo"],
    walletType: "EWALLET",
  },
  {
    aliases: ["link aja", "ling aja", "lingaja"],
    matchNames: ["linkaja"],
    walletType: "EWALLET",
  },
  {
    aliases: ["bibit reksadana", "reksadana bibit"],
    matchNames: ["bibit"],
    walletType: "INVESTMENT",
  },
  {
    aliases: ["stokbit", "stok bit", "stock bit"],
    matchNames: ["stockbit"],
    walletType: "INVESTMENT",
  },
  {
    aliases: ["ajaib sekuritas", "ajaib saham"],
    matchNames: ["ajaib"],
    walletType: "INVESTMENT",
  },
  {
    aliases: ["bareksa reksadana"],
    matchNames: ["bareksa"],
    walletType: "INVESTMENT",
  },
  {
    aliases: ["pluang"],
    matchNames: ["pluang"],
    walletType: "INVESTMENT",
  },
  {
    aliases: ["ipot"],
    matchNames: ["ipot"],
    walletType: "INVESTMENT",
  },
  {
    aliases: [
      "cash",
      "kontan",
      "uang tunai",
      "dompet tunai",
      "dompet fisik",
      "duit laci",
      "receh",
    ],
    matchNames: ["tunai"],
    walletType: "CASH",
  },
];

function findWalletByAliasInText(
  textNorm: string,
  candidates: readonly VoiceWalletContext[]
): VoiceWalletContext | null {
  for (const rule of WALLET_ALIAS_RULES) {
    const hit = rule.aliases.some((alias) => textNorm.includes(` ${alias} `));
    if (!hit) {
      continue;
    }
    const found =
      candidates.find((w) => {
        const wNorm = normalizeKey(w.name);
        return rule.matchNames.some((mn) => wNorm.includes(mn));
      }) ??
      (rule.walletType === "CASH"
        ? candidates.find((w) => w.type === "CASH")
        : undefined);
    if (found) {
      return found;
    }
  }
  return null;
}

export function findWalletMentionedInText(
  text: string,
  wallets: readonly VoiceWalletContext[],
  excludeWalletId?: string | null
): VoiceWalletContext | null {
  const textNorm = ` ${normalizeKey(text)} `;
  const textCompact = compactKey(text);
  const sorted = [...wallets]
    .filter((w) => w.id !== excludeWalletId)
    .sort((a, b) => b.name.length - a.name.length);

  for (const wallet of sorted) {
    const nameNorm = normalizeKey(wallet.name);
    const nameCompact = compactKey(wallet.name);
    if (
      (nameNorm.length >= 2 && textNorm.includes(` ${nameNorm} `)) ||
      (nameCompact.length >= 4 && textCompact.includes(nameCompact))
    ) {
      return wallet;
    }
  }

  const aliasHit = findWalletByAliasInText(textNorm, sorted);
  if (aliasHit) {
    return aliasHit;
  }

  if (textNorm.includes(" dompet bersama ")) {
    return sorted.find((w) => w.type === "SHARED") ?? null;
  }

  return null;
}

const EXPENSE_CATEGORY_KEYWORDS: readonly {
  categoryName: string;
  keywords: readonly string[];
}[] = [
  {
    categoryName: "Makan & Minum",
    keywords: [
      "makan",
      "mangan",
      "madang",
      "dahar",
      "tuang",
      "minum",
      "kopi",
      "ngopi",
      "kopken",
      "janji jiwa",
      "fore",
      "starbucks",
      "mixue",
      "coffee",
      "teh",
      "es teh",
      "boba",
      "nasi",
      "sego",
      "pecel",
      "bakso",
      "mie",
      "ayam",
      "seblak",
      "sate",
      "warteg",
      "warung",
      "angkringan",
      "padang",
      "sarapan",
      "lunch",
      "dinner",
      "jajan",
      "cemilan",
      "snack",
      "cafe",
      "kafe",
      "resto",
      "restoran",
      "gofood",
      "grabfood",
      "shopeefood",
      "roti",
      "eskrim",
      "es krim",
      "susu",
      "wedang",
    ],
  },
  {
    categoryName: "Transportasi",
    keywords: [
      "ojol",
      "gojek",
      "goride",
      "gocar",
      "grab",
      "maxim",
      "indrive",
      "taxi",
      "taksi",
      "bensin",
      "minyak",
      "pertalite",
      "pertamax",
      "spbu",
      "shell",
      "bbm",
      "parkir",
      "tol",
      "etoll",
      "kereta",
      "krl",
      "mrt",
      "lrt",
      "whoosh",
      "transjakarta",
      "bus",
      "angkot",
      "bentor",
      "tiket pesawat",
      "ongkos",
      "servis motor",
      "servis mobil",
      "ganti oli",
    ],
  },
  {
    categoryName: "Belanja",
    keywords: [
      "belanja",
      "indomaret",
      "alfamart",
      "supermarket",
      "minimarket",
      "tokopedia",
      "shopee",
      "lazada",
      "blibli",
      "baju",
      "celana",
      "sepatu",
      "tas",
      "skincare",
      "sabun",
      "shampo",
      "galon",
      "sembako",
      "groceries",
      "perlengkapan",
    ],
  },
  {
    categoryName: "Tagihan",
    keywords: [
      "tagihan",
      "listrik",
      "pln",
      "token",
      "air",
      "pdam",
      "internet",
      "wifi",
      "indihome",
      "pulsa",
      "paket data",
      "kuota",
      "kos",
      "kost",
      "sewa",
      "kontrakan",
      "ipl",
      "bpjs",
      "asuransi",
      "cicilan",
      "pajak",
      "langganan",
    ],
  },
  {
    categoryName: "Hiburan",
    keywords: [
      "hiburan",
      "nonton",
      "bioskop",
      "xxi",
      "cgv",
      "netflix",
      "spotify",
      "youtube",
      "game",
      "steam",
      "karaoke",
      "konser",
      "liburan",
      "wisata",
      "hotel",
      "nongkrong",
      "billiard",
      "bowling",
    ],
  },
  {
    categoryName: "Kesehatan",
    keywords: [
      "kesehatan",
      "obat",
      "apotek",
      "dokter",
      "klinik",
      "rumah sakit",
      "rs",
      "vitamin",
      "suplemen",
      "lab",
      "cek darah",
      "gigi",
      "gym",
      "olahraga",
    ],
  },
];

const INCOME_CATEGORY_KEYWORDS: readonly {
  categoryName: string;
  keywords: readonly string[];
}[] = [
  {
    categoryName: "Gaji",
    keywords: ["gaji", "gajian", "salary", "bulanan", "upah", "honor"],
  },
  {
    categoryName: "Bonus",
    keywords: [
      "bonus",
      "thr",
      "insentif",
      "komisi",
      "freelance",
      "proyek",
      "project",
      "lembur",
    ],
  },
  {
    categoryName: "Hadiah",
    keywords: ["hadiah", "kado", "angpao", "dikasih", "pemberian", "cashback"],
  },
];

export function matchCategory(params: {
  categories: readonly VoiceCategoryContext[];
  categoryId?: string | null;
  categoryName?: string | null;
  description: string;
  type: TransactionTypeValue;
}): VoiceCategoryContext | null {
  const { categories, categoryId, categoryName, description, type } = params;

  if (type !== "EXPENSE" && type !== "INCOME") {
    return null;
  }

  const kind = type === "INCOME" ? "INCOME" : "EXPENSE";
  const scoped = categories.filter((c) => c.kind === kind);
  if (scoped.length === 0) {
    return null;
  }

  if (categoryId) {
    const exactId = scoped.find((c) => c.id === categoryId);
    if (exactId) {
      return exactId;
    }
  }

  if (categoryName) {
    const targetNorm = normalizeKey(categoryName);
    const exactName = scoped.find((c) => normalizeKey(c.name) === targetNorm);
    if (exactName) {
      return exactName;
    }
    const partial = scoped.find((c) => {
      const candNorm = normalizeKey(c.name);
      return (
        targetNorm.length >= 3 &&
        (candNorm.includes(targetNorm) || targetNorm.includes(candNorm))
      );
    });
    if (partial) {
      return partial;
    }
  }

  const textNorm = ` ${normalizeKey(description)} `;
  const rules =
    kind === "INCOME" ? INCOME_CATEGORY_KEYWORDS : EXPENSE_CATEGORY_KEYWORDS;

  for (const rule of rules) {
    const hit = rule.keywords.some((kw) => textNorm.includes(` ${kw} `));
    if (hit) {
      const matched = scoped.find(
        (c) => normalizeKey(c.name) === normalizeKey(rule.categoryName)
      );
      if (matched) {
        return matched;
      }
    }
  }

  const fallbackLainnya = scoped.find(
    (c) => normalizeKey(c.name) === "lainnya"
  );
  return fallbackLainnya ?? scoped[0] ?? null;
}

export function findExistingWalletByName(
  wallets: readonly VoiceWalletContext[],
  name: string
): VoiceWalletContext | null {
  const norm = normalizeKey(name);
  const compact = compactKey(name);
  if (!norm) {
    return null;
  }
  const direct =
    wallets.find(
      (w) =>
        w.name.trim().toLowerCase() === name.trim().toLowerCase() ||
        normalizeKey(w.name) === norm ||
        (compact.length >= 3 && compactKey(w.name) === compact)
    ) ?? null;
  if (direct) {
    return direct;
  }
  const exactAliasRule = WALLET_ALIAS_RULES.find((rule) =>
    rule.aliases.includes(norm)
  );
  if (!exactAliasRule) {
    return null;
  }
  return (
    wallets.find((w) => {
      const wNorm = normalizeKey(w.name);
      return exactAliasRule.matchNames.some((mn) => wNorm === mn);
    }) ?? null
  );
}

export function findExistingCategoryByKindAndName(
  categories: readonly VoiceCategoryContext[],
  kind: "EXPENSE" | "INCOME",
  name: string
): VoiceCategoryContext | null {
  const lower = name.trim().toLowerCase();
  const norm = normalizeKey(name);
  if (!norm) {
    return null;
  }
  return (
    categories.find(
      (c) =>
        c.kind === kind &&
        (c.name.trim().toLowerCase() === lower || normalizeKey(c.name) === norm)
    ) ?? null
  );
}
