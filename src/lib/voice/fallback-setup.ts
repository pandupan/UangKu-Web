import { extractAmountFromClause } from "./amounts";
import { compactKey, findExistingWalletByName, normalizeKey } from "./matching";
import { normalizeIndonesianFinanceTranscript } from "./stt";
import type {
  RawVoiceCategoryDraft,
  RawVoiceDraft,
  RawVoiceWalletDraft,
  VoiceWalletContext,
  VoiceWalletDraftType,
} from "./types";
import {
  canonicalizeWalletBrandName,
  inferPelesirColorFromText,
  inferWalletDraftVisuals,
} from "./visuals";

export const DARI_PHRASE_REGEX =
  /\bdari\s+(?<target>[a-z0-9\s]+?)(?:\s+(?:ke|buat|untuk|sebesar|nominal|\d)|$)/iu;
export const KE_PHRASE_REGEX =
  /\bke\s+(?<target>[a-z0-9\s]+?)(?:\s+(?:dari|buat|untuk|sebesar|nominal|\d)|$)/iu;
export const TOPUP_TARGET_REGEX =
  /\b(?:top\s*up|topup|isi\s+saldo)\s+(?<target>[a-z0-9\s]+?)(?:\s+(?:dari|sebesar|pakai|pake|nggo|make|\d)|$)/iu;

const SETUP_ACTION_PREFIX_REGEX =
  /\b(?:tambah(?:in|kan)?|bikin(?:in)?|buat(?:in|kan)?|daftarin|daftarkan|buka)\s+(?:juga\s+)?(?:dompet|e-?\s*wallet|rekening|akun(?:\s+(?:saham|investasi|sekuritas))?|tabungan|kategori(?:\s+(?:pengeluaran|pemasukan))?)\b/iu;
const SETUP_SHORTHAND_CATEGORY_REGEX =
  /^kategori(?:\s+(?<kind>pengeluaran|pemasukan|expense|income))?\s+(?<rest>.+)$/iu;
const SETUP_SHORTHAND_WALLET_REGEX =
  /^(?<kind>dompet|e-?\s*wallet|rekening|akun\s+(?:saham|investasi|sekuritas)|tabungan)\s+(?<rest>.+)$/iu;

const SETUP_WALLET_CREATE_REGEX =
  /\b(?:tambah(?:in|kan)?|bikin(?:in)?|buat(?:in|kan)?|daftarin|daftarkan|buka)\s+(?:juga\s+)?(?<kind>dompet|e-?\s*wallet|rekening|akun\s+(?:saham|investasi|sekuritas)|akun|tabungan)\s+(?<rest>.+)$/iu;
const SETUP_CATEGORY_CREATE_REGEX =
  /\b(?:tambah(?:in|kan)?|bikin(?:in)?|buat(?:in|kan)?|daftarin|daftarkan)\s+(?:juga\s+)?kategori(?:\s+(?<kind>pengeluaran|pemasukan|expense|income))?\s+(?<rest>.+)$/iu;
const SETUP_BALANCE_TAIL_REGEX = /\s+(?:dengan\s+)?saldo(?:\s+awal)?\s+.+$/iu;
const SETUP_COLOR_TAIL_REGEX =
  /\s+(?:dengan\s+)?warna\s+(?<color>[a-z\s]+?)(?:\s+(?:buat|untuk|saldo)|$)/iu;
const SETUP_CATEGORY_TRAILING_KIND_REGEX =
  /\s+(?:buat|untuk)\s+(?<kind>pengeluaran|pemasukan|expense|income)\b.*$/iu;
const SETUP_TRAILING_CLAUSE_STOP_REGEX =
  /\s+(?:warna\s+[a-z\s]+|(?:buat|untuk)\s+(?:pengeluaran|pemasukan|expense|income|nabung|investasi)|dengan\s+saldo.+|saldo(?:\s+awal)?.+|rp\.?\s*\d[\d.,]*|\d+(?:[.,]\d+)?\s*(?:juta|jt|ribu|rb|k)\b).*$/iu;
const LEADING_COLOR_WORD_REGEX =
  /^(?<color>merah\s+muda|biru\s+muda|hijau\s+muda|ungu|kuning|hijau|ijo|oranye|oren|jingga|merah|biru|pink)\b/iu;

const TRANSACTION_ACTION_VERB_FOR_OWNERSHIP_REGEX =
  /\b(?:beli|tuku|nuku|meuli|meser|bayar|mbayar|mayar|jajan|makan|mangan|dahar|ngopi|parkir|transfer|tf|top\s*up|topup|tarik|setor|pindah|pinjem|pinjam|hutang|utang|piutang|nyelang|nyilih|nganjuk|talangin|nalangin|ditalangin|patungan|urunan|gaji|gajian|bonus|thr|dapat|dapet|terima|dikasih|dikasi|masuk|keluar|reimburse|refund|cashback|omzet|jual|laku|lunasin|lunasi|balikin|kembalikan)\b/iu;

const OWNERSHIP_HAVE_IN_WALLET_REGEX =
  /(?:saya|aku|gue|gua|gw|kita)?\s*(?:memiliki|miliki|punya|ada|simpan|nyimpen|naruh|taruh|megang|pegang)\s+(?:uang|duit|dhuwit|artos|saldo|dana|tabungan)(?:\s+(?:saya|aku|gue|gua|gw))?\s+(?:di|pada|dalam)\s+(?<target>.+)$/iu;

const OWNERSHIP_IN_WALLET_HAVE_REGEX =
  /^(?:di|pada|dalam)\s+(?<wallet>.+?)\s+(?:saya|aku|gue|gua|gw)?\s*(?:ada|punya|memiliki|isinya|isi|saldo(?:nya)?|tersisa|sisa)\s+(?:uang\s+|duit\s+|saldo\s+)?(?<rest>.+)$/iu;

const OWNERSHIP_BALANCE_OF_WALLET_REGEX =
  /^(?:saldo|isi(?!\s+(?:bensin|pulsa|token|galon|gas|kuota|angin|ulang)\b)|uang|duit|tabungan)(?:\s+(?:saya|aku|gue|gua|gw))?\s+(?:di\s+)?(?<wallet>.+?)(?:\s+(?:saya|aku|gue|gua|gw))?\s+(?:ada\s+|sekarang\s+|saat\s+ini\s+|sebesar\s+|sejumlah\s+|senilai\s+|tinggal\s+|adalah\s+|sekitar\s+)?(?<amount>(?:rp\.?\s*)?\d[\d.,]*(?:\s*(?:juta|jt|ribu|rebu|rebi|rewu|ewu|rb|k|perak|rupiah))?|(?:ceban|goceng|goban|gocap|noban|jigo|pekgo|selawe|seket|setengah\s+(?:juta|jt|ribu|rb)|[a-z]+\s+(?:puluh|ratus|ribu|rebu|juta).*))$/iu;

const OWNERSHIP_TRAILING_AMOUNT_REGEX =
  /\s+(?:sebesar|sejumlah|senilai|ada|sekitar|kurang\s+lebih|saya|aku|gue|gua|gw|sekarang|saat\s+ini|tinggal|rp\.?\s*\d.*|\d[\d.,]*(?:\s*(?:juta|jt|ribu|rebu|rb|k|perak|rupiah))?|(?:ceban|goceng|goban|gocap|noban|jigo|pekgo|selawe|seket|setengah\s+(?:juta|jt))).*$/iu;

const OWNERSHIP_WALLET_ONLY_SHORTHAND_REGEX =
  /^(?:di|pada|dalam)\s+(?<wallet>.+?)\s+(?:ada\s+|sebesar\s+|sejumlah\s+)?(?<amount>(?:rp\.?\s*)?\d[\d.,]*(?:\s*(?:juta|jt|ribu|rebu|rb|k|perak|rupiah))?)$/iu;

export interface OwnershipWalletParseResult {
  existingWallet?: VoiceWalletContext;
  rawWalletDraft?: RawVoiceWalletDraft;
  requestedBalance?: number;
}

export function isOwnershipWalletClause(clause: string): boolean {
  const normalized = normalizeIndonesianFinanceTranscript(clause.trim());
  if (
    !normalized ||
    TRANSACTION_ACTION_VERB_FOR_OWNERSHIP_REGEX.test(normalized)
  ) {
    return false;
  }
  return (
    OWNERSHIP_HAVE_IN_WALLET_REGEX.test(normalized) ||
    OWNERSHIP_IN_WALLET_HAVE_REGEX.test(normalized) ||
    OWNERSHIP_BALANCE_OF_WALLET_REGEX.test(normalized)
  );
}

/**
 * Detects Indonesian stative wallet ownership/balance declarations such as
 * "saya memiliki uang di seabank 370" or "saldo sibeng aku 500rb".
 * Never triggers when active transaction verbs are present.
 */
export function parseOwnershipWalletClause(
  clause: string,
  contextWallets: readonly VoiceWalletContext[],
  options?: { allowBareLocation?: boolean }
): OwnershipWalletParseResult | null {
  const normalized = normalizeIndonesianFinanceTranscript(clause.trim());
  if (
    !normalized ||
    TRANSACTION_ACTION_VERB_FOR_OWNERSHIP_REGEX.test(normalized)
  ) {
    return null;
  }

  let rawTarget = "";
  const haveMatch = OWNERSHIP_HAVE_IN_WALLET_REGEX.exec(normalized);
  const inWalletMatch = OWNERSHIP_IN_WALLET_HAVE_REGEX.exec(normalized);
  const balanceMatch = OWNERSHIP_BALANCE_OF_WALLET_REGEX.exec(normalized);
  const bareLocMatch = options?.allowBareLocation
    ? OWNERSHIP_WALLET_ONLY_SHORTHAND_REGEX.exec(normalized)
    : null;

  if (haveMatch?.groups?.target) {
    rawTarget = haveMatch.groups.target;
  } else if (inWalletMatch?.groups?.wallet) {
    rawTarget = inWalletMatch.groups.wallet;
  } else if (balanceMatch?.groups?.wallet) {
    rawTarget = balanceMatch.groups.wallet;
  } else if (bareLocMatch?.groups?.wallet) {
    rawTarget = bareLocMatch.groups.wallet;
  } else {
    return null;
  }

  const cleanedName = rawTarget
    .replace(OWNERSHIP_TRAILING_AMOUNT_REGEX, "")
    .trim()
    .slice(0, 60);
  const canonicalName = canonicalizeWalletBrandName(cleanedName);
  if (!canonicalName || canonicalName.length < 2) {
    return null;
  }

  const balance = extractAmountFromClause(normalized) ?? 0;
  if (balance <= 0) {
    return null;
  }

  const existingWallet = findExistingWalletByName(
    contextWallets,
    canonicalName
  );
  if (existingWallet) {
    return { existingWallet, requestedBalance: balance };
  }

  const visuals = inferWalletDraftVisuals({ name: canonicalName });
  return {
    requestedBalance: balance,
    rawWalletDraft: {
      name: canonicalName,
      type: visuals.type,
      balance,
      icon: visuals.icon,
      color: visuals.color,
      reasoning: `Dompet ${canonicalName} baru disiapkan dengan saldo awal Rp ${balance.toLocaleString("id-ID")}.`,
    },
  };
}

export function isSetupClause(clause: string): boolean {
  return (
    SETUP_ACTION_PREFIX_REGEX.test(clause) ||
    SETUP_SHORTHAND_CATEGORY_REGEX.test(clause) ||
    SETUP_SHORTHAND_WALLET_REGEX.test(clause) ||
    isOwnershipWalletClause(clause)
  );
}

export function parseSetupWalletClause(
  clause: string
): RawVoiceWalletDraft | null {
  const match =
    SETUP_WALLET_CREATE_REGEX.exec(clause) ??
    SETUP_SHORTHAND_WALLET_REGEX.exec(clause.trim());
  if (!match?.groups?.rest) {
    return null;
  }
  const kindRaw = (match.groups.kind ?? "").toLowerCase();
  const rest = match.groups.rest.trim();
  const strippedName = rest
    .replace(SETUP_BALANCE_TAIL_REGEX, "")
    .replace(SETUP_TRAILING_CLAUSE_STOP_REGEX, "")
    .trim()
    .slice(0, 60);
  if (!strippedName) {
    return null;
  }
  const rawName = canonicalizeWalletBrandName(strippedName).slice(0, 60);
  const balance = extractAmountFromClause(rest) ?? 0;
  let inferredType: VoiceWalletDraftType = "BANK";
  if (kindRaw.includes("wallet")) {
    inferredType = "EWALLET";
  } else if (
    kindRaw.includes("saham") ||
    kindRaw.includes("investasi") ||
    kindRaw.includes("sekuritas")
  ) {
    inferredType = "INVESTMENT";
  }
  const colorMatch = SETUP_COLOR_TAIL_REGEX.exec(rest);
  const colorHint = colorMatch?.groups?.color?.trim() ?? rest;

  return {
    name: rawName,
    type: inferredType,
    balance,
    color: inferPelesirColorFromText(colorHint),
    reasoning:
      balance > 0
        ? `Dompet ${rawName} baru disiapkan dengan saldo awal Rp ${balance.toLocaleString("id-ID")}.`
        : `Dompet ${rawName} baru siap ditambahkan.`,
  };
}

export function parseSetupCategoryClause(
  clause: string
): RawVoiceCategoryDraft | null {
  const match =
    SETUP_CATEGORY_CREATE_REGEX.exec(clause) ??
    SETUP_SHORTHAND_CATEGORY_REGEX.exec(clause.trim());
  if (!match?.groups?.rest) {
    return null;
  }
  const rest = match.groups.rest.trim();
  const explicitKind = (
    match.groups.kind ??
    SETUP_CATEGORY_TRAILING_KIND_REGEX.exec(rest)?.groups?.kind ??
    ""
  ).toLowerCase();
  const kind: "EXPENSE" | "INCOME" =
    explicitKind === "pemasukan" || explicitKind === "income"
      ? "INCOME"
      : "EXPENSE";
  const rawName = rest
    .replace(SETUP_COLOR_TAIL_REGEX, "")
    .replace(SETUP_CATEGORY_TRAILING_KIND_REGEX, "")
    .replace(SETUP_TRAILING_CLAUSE_STOP_REGEX, "")
    .trim()
    .slice(0, 50);
  if (!rawName) {
    return null;
  }
  const colorMatch = SETUP_COLOR_TAIL_REGEX.exec(rest);
  const colorHint =
    colorMatch?.groups?.color?.trim() ??
    LEADING_COLOR_WORD_REGEX.exec(rest)?.groups?.color ??
    "";
  const kindLabel = kind === "INCOME" ? "pemasukan" : "pengeluaran";

  return {
    name: rawName,
    kind,
    color: inferPelesirColorFromText(colorHint),
    reasoning: `Kategori ${kindLabel} ${rawName} baru siap ditambahkan.`,
  };
}

function findDraftedWalletInText(
  text: string,
  walletDrafts: readonly RawVoiceWalletDraft[]
): RawVoiceWalletDraft | null {
  const padded = ` ${normalizeKey(text)} `;
  const compact = compactKey(text);
  const sorted = [...walletDrafts]
    .filter((w) => Boolean(w.name?.trim()))
    .sort((a, b) => (b.name?.length ?? 0) - (a.name?.length ?? 0));

  for (const draft of sorted) {
    const name = draft.name?.trim() ?? "";
    const nameNorm = normalizeKey(name);
    const nameCompact = compactKey(name);
    if (
      (nameNorm.length >= 2 && padded.includes(` ${nameNorm} `)) ||
      (nameCompact.length >= 4 && compact.includes(nameCompact))
    ) {
      return draft;
    }
  }
  return null;
}

function findDraftedCategoryInText(
  text: string,
  kind: "EXPENSE" | "INCOME",
  categoryDrafts: readonly RawVoiceCategoryDraft[]
): RawVoiceCategoryDraft | null {
  const padded = ` ${normalizeKey(text)} `;
  const compact = compactKey(text);
  const sorted = [...categoryDrafts]
    .filter(
      (c) =>
        Boolean(c.name?.trim()) &&
        (c.kind?.toUpperCase() === "INCOME" ? "INCOME" : "EXPENSE") === kind
    )
    .sort((a, b) => (b.name?.length ?? 0) - (a.name?.length ?? 0));

  for (const draft of sorted) {
    const name = draft.name?.trim() ?? "";
    const nameNorm = normalizeKey(name);
    const nameCompact = compactKey(name);
    if (
      (nameNorm.length >= 2 && padded.includes(` ${nameNorm} `)) ||
      (nameCompact.length >= 4 && compact.includes(nameCompact))
    ) {
      return draft;
    }
  }
  return null;
}

function linkFallbackTransferWallets(
  rawDraft: RawVoiceDraft,
  clause: string,
  walletDrafts: readonly RawVoiceWalletDraft[]
): void {
  const dariTarget = DARI_PHRASE_REGEX.exec(clause)?.groups?.target;
  if (!rawDraft.walletId && dariTarget) {
    const srcDraft = findDraftedWalletInText(dariTarget, walletDrafts);
    if (srcDraft?.name && srcDraft.tempId) {
      rawDraft.walletName = srcDraft.name;
      rawDraft.newWalletTempId = srcDraft.tempId;
    }
  }

  const keTarget =
    TOPUP_TARGET_REGEX.exec(clause)?.groups?.target ??
    KE_PHRASE_REGEX.exec(clause)?.groups?.target;
  if (!rawDraft.targetWalletId && keTarget) {
    const dstDraft = findDraftedWalletInText(keTarget, walletDrafts);
    if (
      dstDraft?.name &&
      dstDraft.tempId &&
      dstDraft.tempId !== rawDraft.newWalletTempId
    ) {
      rawDraft.targetWalletName = dstDraft.name;
      rawDraft.newTargetWalletTempId = dstDraft.tempId;
    }
  }
}

function linkFallbackDraftWallets(
  rawDraft: RawVoiceDraft,
  clause: string,
  walletDrafts: readonly RawVoiceWalletDraft[]
): void {
  if (rawDraft.type === "DEBT" || walletDrafts.length === 0) {
    return;
  }

  if (rawDraft.type === "TRANSFER") {
    linkFallbackTransferWallets(rawDraft, clause, walletDrafts);
    return;
  }

  if (!rawDraft.walletId) {
    const matchedWallet = findDraftedWalletInText(clause, walletDrafts);
    if (matchedWallet?.name && matchedWallet.tempId) {
      rawDraft.walletName = matchedWallet.name;
      rawDraft.newWalletTempId = matchedWallet.tempId;
    }
  }
}

export function linkFallbackDraftToSetupDrafts(
  rawDraft: RawVoiceDraft,
  clause: string,
  walletDrafts: readonly RawVoiceWalletDraft[],
  categoryDrafts: readonly RawVoiceCategoryDraft[]
): void {
  linkFallbackDraftWallets(rawDraft, clause, walletDrafts);

  if (rawDraft.type === "EXPENSE" || rawDraft.type === "INCOME") {
    const matchedCategory = findDraftedCategoryInText(
      clause,
      rawDraft.type,
      categoryDrafts
    );
    if (matchedCategory?.name && matchedCategory.tempId) {
      rawDraft.categoryName = matchedCategory.name;
      rawDraft.newCategoryTempId = matchedCategory.tempId;
    }
  }
}

export function buildSetupFallbackSummary(params: {
  categoryCount: number;
  existingWalletNotices?: readonly string[];
  settlementCount?: number;
  txCount: number;
  walletCount: number;
}): string {
  const parts: string[] = [];
  if (params.walletCount > 0) {
    parts.push(`${params.walletCount} dompet baru`);
  }
  if (params.categoryCount > 0) {
    parts.push(`${params.categoryCount} kategori baru`);
  }
  if ((params.settlementCount ?? 0) > 0) {
    parts.push(`${params.settlementCount} pelunasan hutang atau piutang`);
  }
  if (params.txCount > 0) {
    parts.push(`${params.txCount} catatan transaksi`);
  }
  const noticeText = params.existingWalletNotices?.length
    ? params.existingWalletNotices.join(" ")
    : "";
  if (parts.length === 0) {
    return (
      noticeText ||
      "Belum ada nominal transaksi atau permintaan dompet/kategori baru yang terbaca. Coba sebutkan nominalnya, misalnya 25rb."
    );
  }
  const base = `Berhasil menyiapkan ${parts.join(", ")}. Cek detailnya dulu sebelum disimpan, ya.`;
  return noticeText ? `${base} ${noticeText}` : base;
}
