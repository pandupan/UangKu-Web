import { extractAmountFromClause } from "./amounts";
import { compactKey, normalizeKey } from "./matching";
import type {
  RawVoiceCategoryDraft,
  RawVoiceDraft,
  RawVoiceWalletDraft,
  VoiceWalletDraftType,
} from "./types";
import { inferPelesirColorFromText } from "./visuals";

export const DARI_PHRASE_REGEX =
  /\bdari\s+(?<target>[a-z0-9\s]+?)(?:\s+(?:ke|buat|untuk|sebesar|nominal|\d)|$)/iu;
export const KE_PHRASE_REGEX =
  /\bke\s+(?<target>[a-z0-9\s]+?)(?:\s+(?:dari|buat|untuk|sebesar|nominal|\d)|$)/iu;
export const TOPUP_TARGET_REGEX =
  /\b(?:top\s*up|topup|isi\s+saldo)\s+(?<target>[a-z0-9\s]+?)(?:\s+(?:dari|sebesar|pakai|pake|nggo|make|\d)|$)/iu;

export const SETUP_ACTION_PREFIX_REGEX =
  /\b(?:tambah(?:in|kan)?|bikin(?:in)?|buat(?:in|kan)?|daftarin|daftarkan|buka)\s+(?:juga\s+)?(?:dompet|e-?\s*wallet|rekening|akun(?:\s+(?:saham|investasi|sekuritas))?|tabungan|kategori(?:\s+(?:pengeluaran|pemasukan))?)\b/iu;
export const SETUP_SHORTHAND_CATEGORY_REGEX =
  /^kategori(?:\s+(?<kind>pengeluaran|pemasukan|expense|income))?\s+(?<rest>.+)$/iu;
export const SETUP_SHORTHAND_WALLET_REGEX =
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

export function isSetupClause(clause: string): boolean {
  return (
    SETUP_ACTION_PREFIX_REGEX.test(clause) ||
    SETUP_SHORTHAND_CATEGORY_REGEX.test(clause) ||
    SETUP_SHORTHAND_WALLET_REGEX.test(clause)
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
  const rawName = rest
    .replace(SETUP_BALANCE_TAIL_REGEX, "")
    .replace(SETUP_TRAILING_CLAUSE_STOP_REGEX, "")
    .trim()
    .slice(0, 60);
  if (!rawName) {
    return null;
  }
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
  if (params.txCount > 0) {
    parts.push(`${params.txCount} catatan transaksi`);
  }
  if (parts.length === 0) {
    return "Belum ada nominal transaksi atau permintaan dompet/kategori baru yang terbaca. Coba sebutkan nominalnya, misalnya 25rb.";
  }
  return `Berhasil menyiapkan ${parts.join(", ")}. Cek detailnya dulu sebelum disimpan, ya.`;
}
