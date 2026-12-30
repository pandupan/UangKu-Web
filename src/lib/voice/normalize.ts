import type { SplitModeValue, TransactionTypeValue } from "../accounting";
import { calculatePatunganSplit } from "../accounting";
import { parseIndonesianAmount } from "./amounts";
import { VALID_SPLIT_MODES, VALID_TRANSACTION_TYPES } from "./constants";
import { isValidIsoDate, resolveReferenceDate, shiftIsoDate } from "./dates";
import { resolveFriendMatch } from "./friends";
import {
  getDefaultWallet,
  matchCategory,
  matchWalletByIdOrName,
} from "./matching";
import type { ResolvedSetupLinks } from "./normalize-links";
import {
  createEmptySetupLinks,
  registerCategoryDraft,
  registerWalletDraft,
  resolveCategoryLink,
  resolveWalletLink,
  sanitizeFriendlyCopy,
} from "./normalize-links";
import {
  normalizeVoiceSettlementDrafts,
  rescueMisclassifiedRepaymentDrafts,
} from "./settlements";
import type {
  RawVoiceCategoryDraft,
  RawVoiceDraft,
  RawVoiceSettlementDraft,
  RawVoiceWalletDraft,
  VoiceCategorizationContext,
  VoiceCategoryDraft,
  VoiceDraftTransaction,
  VoicePartnerContext,
  VoiceSettlementDraft,
  VoiceWalletContext,
  VoiceWalletDraft,
} from "./types";

export { sanitizeFriendlyCopy } from "./normalize-links";

function clampConfidence(
  value: number | null | undefined,
  fallback = 0.85
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  const clamped = Math.min(1, Math.max(0, value));
  return Math.round(clamped * 100) / 100;
}

function normalizeDraftType(rawType?: string | null): TransactionTypeValue {
  const upper = rawType?.trim().toUpperCase() as
    | TransactionTypeValue
    | undefined;
  if (upper && VALID_TRANSACTION_TYPES.has(upper)) {
    return upper;
  }
  return "EXPENSE";
}

function normalizeSplitMode(rawMode?: string | null): SplitModeValue {
  const upper = rawMode?.trim().toUpperCase() as SplitModeValue | undefined;
  if (upper && VALID_SPLIT_MODES.has(upper)) {
    return upper;
  }
  return "NONE";
}

function normalizeDraftDate(
  rawDate: string | null | undefined,
  referenceDate: string,
  options?: { isReceipt?: boolean }
): string {
  if (rawDate) {
    const candidate = rawDate.trim().slice(0, 10);
    if (isValidIsoDate(candidate)) {
      if (options?.isReceipt) {
        const maxAllowed = shiftIsoDate(referenceDate, 1);
        if (candidate < "2000-01-01" || candidate > maxAllowed) {
          return referenceDate;
        }
      }
      return candidate;
    }
  }
  return referenceDate;
}

function parseOptionalShare(
  value: number | string | null | undefined
): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      return null;
    }
    const rounded = Math.round(value);
    return Number.isSafeInteger(rounded) && rounded >= 0 ? rounded : null;
  }
  const trimmed = value.trim();
  if (trimmed === "0") {
    return 0;
  }
  return parseIndonesianAmount(trimmed);
}

function computeEachPaysSharesForDraft(
  amount: number,
  rawPayerShare: number | string | null | undefined,
  rawPartnerShare: number | string | null | undefined
) {
  const payerShare = parseOptionalShare(rawPayerShare);
  const partnerShare = parseOptionalShare(rawPartnerShare);

  if (
    payerShare !== null &&
    partnerShare !== null &&
    payerShare + partnerShare === amount
  ) {
    return calculatePatunganSplit(
      amount,
      "EACH_PAYS",
      payerShare,
      partnerShare
    );
  }
  if (payerShare !== null && payerShare <= amount) {
    return calculatePatunganSplit(amount, "EACH_PAYS", payerShare, null);
  }
  if (partnerShare !== null && partnerShare <= amount) {
    return calculatePatunganSplit(amount, "EACH_PAYS", null, partnerShare);
  }
  return calculatePatunganSplit(amount, "EACH_PAYS");
}

function resolveDraftSplit(params: {
  amount: number;
  isCoupleShared: boolean;
  partnerName: string | null;
  rawCounterpartyName: string | null;
  rawPartnerShare: number | string | null | undefined;
  rawPayerShare: number | string | null | undefined;
  rawSplitMode: SplitModeValue;
  type: TransactionTypeValue;
}): {
  counterpartyName: string | null;
  isCoupleShared: boolean;
  partnerShareAmount: number | null;
  payerShareAmount: number | null;
  splitAdjustmentNote: string | null;
  splitMode: SplitModeValue;
} {
  const {
    amount,
    isCoupleShared,
    partnerName,
    rawCounterpartyName,
    rawPartnerShare,
    rawPayerShare,
    rawSplitMode,
    type,
  } = params;

  if (type !== "EXPENSE" || rawSplitMode === "NONE") {
    return {
      isCoupleShared,
      splitMode: "NONE",
      payerShareAmount: null,
      partnerShareAmount: null,
      counterpartyName: rawCounterpartyName,
      splitAdjustmentNote: null,
    };
  }

  const counterpartyName = rawCounterpartyName ?? partnerName ?? null;

  if (rawSplitMode === "EACH_PAYS") {
    const split = computeEachPaysSharesForDraft(
      amount,
      rawPayerShare,
      rawPartnerShare
    );
    return {
      isCoupleShared: true,
      splitMode: "EACH_PAYS",
      payerShareAmount: split.payerShareAmount,
      partnerShareAmount: split.partnerShareAmount,
      counterpartyName,
      splitAdjustmentNote: null,
    };
  }

  if (rawSplitMode === "EQUAL") {
    const split = calculatePatunganSplit(amount, "EQUAL");
    return {
      isCoupleShared: true,
      splitMode: "EQUAL",
      payerShareAmount: split.payerShareAmount,
      partnerShareAmount: split.partnerShareAmount,
      counterpartyName,
      splitAdjustmentNote: null,
    };
  }

  let payerShare = parseOptionalShare(rawPayerShare);
  let partnerShare = parseOptionalShare(rawPartnerShare);

  if (payerShare !== null && partnerShare === null && payerShare <= amount) {
    partnerShare = amount - payerShare;
  } else if (
    partnerShare !== null &&
    payerShare === null &&
    partnerShare <= amount
  ) {
    payerShare = amount - partnerShare;
  }

  if (
    payerShare !== null &&
    partnerShare !== null &&
    payerShare + partnerShare === amount
  ) {
    const validated = calculatePatunganSplit(
      amount,
      "CUSTOM",
      payerShare,
      partnerShare
    );
    return {
      isCoupleShared: true,
      splitMode: "CUSTOM",
      payerShareAmount: validated.payerShareAmount,
      partnerShareAmount: validated.partnerShareAmount,
      counterpartyName,
      splitAdjustmentNote: null,
    };
  }

  const fallbackEqual = calculatePatunganSplit(amount, "EQUAL");
  return {
    isCoupleShared: true,
    splitMode: "EQUAL",
    payerShareAmount: fallbackEqual.payerShareAmount,
    partnerShareAmount: fallbackEqual.partnerShareAmount,
    counterpartyName,
    splitAdjustmentNote:
      "Porsi kustom belum cocok dengan total nominal sehingga disesuaikan menjadi Patungan 50/50.",
  };
}

function buildFallbackDescription(params: {
  categoryName: string | null;
  counterpartyName: string | null;
  splitMode: SplitModeValue;
  type: TransactionTypeValue;
}): string {
  const { categoryName, counterpartyName, splitMode, type } = params;
  switch (type) {
    case "INCOME":
      return categoryName ? `Pemasukan ${categoryName}` : "Pemasukan";
    case "TRANSFER":
      return "Transfer antar Dompet";
    case "DEBT":
      return counterpartyName ? `Hutang ke ${counterpartyName}` : "Hutang baru";
    case "RECEIVABLE":
      return counterpartyName
        ? `Piutang dari ${counterpartyName}`
        : "Piutang baru";
    case "EXPENSE":
      if (splitMode === "EACH_PAYS") {
        return counterpartyName
          ? `Bayar masing-masing bersama ${counterpartyName}`
          : "Pengeluaran bayar masing-masing";
      }
      if (splitMode !== "NONE") {
        return counterpartyName
          ? `Patungan bersama ${counterpartyName}`
          : "Pengeluaran Patungan";
      }
      return categoryName ? `Pengeluaran ${categoryName}` : "Pengeluaran";
    default:
      return "Transaksi";
  }
}

function buildDefaultReasoning(draft: {
  categoryName: string | null;
  counterpartyName: string | null;
  splitMode: SplitModeValue;
  type: TransactionTypeValue;
  walletName: string | null;
}): string {
  const walletLabel = draft.walletName
    ? `melalui Dompet ${draft.walletName}`
    : "tanpa Dompet awal";

  if (draft.type === "TRANSFER") {
    return `Terdeteksi sebagai Transfer antar Dompet ${walletLabel}.`;
  }
  if (draft.type === "DEBT") {
    const who = draft.counterpartyName ? ` ke ${draft.counterpartyName}` : "";
    return `Terdeteksi sebagai Hutang${who} (belum mengubah saldo Dompet hingga dilunasi).`;
  }
  if (draft.type === "RECEIVABLE") {
    const who = draft.counterpartyName
      ? ` untuk ${draft.counterpartyName}`
      : "";
    return `Terdeteksi sebagai Piutang${who} ${walletLabel}.`;
  }
  if (draft.type === "INCOME") {
    const cat = draft.categoryName ? ` Kategori ${draft.categoryName}` : "";
    return `Terdeteksi sebagai Pemasukan${cat} ${walletLabel}.`;
  }
  if (draft.splitMode === "EACH_PAYS") {
    return `Pengeluaran bayar masing-masing ${walletLabel}, memotong dompet kamu dan pasangan tanpa hutang.`;
  }
  if (draft.splitMode !== "NONE") {
    const modeLabel =
      draft.splitMode === "EQUAL" ? "Patungan 50/50" : "Patungan porsi kustom";
    return `Terdeteksi sebagai Pengeluaran ${modeLabel} ${walletLabel}.`;
  }
  const cat = draft.categoryName ? ` Kategori ${draft.categoryName}` : "";
  return `Terdeteksi sebagai Pengeluaran${cat} ${walletLabel}.`;
}

function resolveWalletsForDraft(params: {
  links?: ResolvedSetupLinks;
  raw: RawVoiceDraft;
  type: TransactionTypeValue;
  wallets: readonly VoiceWalletContext[];
}): {
  newTargetWalletTempId: string | null;
  newWalletTempId: string | null;
  sourceWallet: VoiceWalletContext | null;
  sourceWalletName: string | null;
  targetWallet: VoiceWalletContext | null;
} {
  const { links, raw, type, wallets } = params;
  if (type === "DEBT") {
    return {
      sourceWallet: null,
      sourceWalletName: null,
      targetWallet: null,
      newWalletTempId: null,
      newTargetWalletTempId: null,
    };
  }

  const linkedSource = resolveWalletLink({
    links,
    rawId: raw.walletId,
    rawName: raw.walletName,
    rawNewTempId: raw.newWalletTempId,
    wallets,
  });

  const matchedSource = linkedSource
    ? linkedSource.wallet
    : matchWalletByIdOrName(wallets, raw.walletId, raw.walletName);
  const newWalletTempId = linkedSource?.newWalletTempId ?? null;
  const sourceWallet = newWalletTempId
    ? null
    : (matchedSource ?? getDefaultWallet(wallets));
  const sourceWalletName = newWalletTempId
    ? (linkedSource?.walletName ?? null)
    : (sourceWallet?.name ?? null);

  if (type !== "TRANSFER") {
    return {
      sourceWallet,
      sourceWalletName,
      targetWallet: null,
      newWalletTempId,
      newTargetWalletTempId: null,
    };
  }

  const linkedTarget = resolveWalletLink({
    links,
    rawId: raw.targetWalletId,
    rawName: raw.targetWalletName,
    rawNewTempId: raw.newTargetWalletTempId,
    wallets,
    excludeWalletId: sourceWallet?.id,
    excludeNewWalletTempId: newWalletTempId,
  });

  let targetWallet = linkedTarget
    ? linkedTarget.wallet
    : matchWalletByIdOrName(
        wallets,
        raw.targetWalletId,
        raw.targetWalletName,
        sourceWallet?.id
      );
  const newTargetWalletTempId = linkedTarget?.newWalletTempId ?? null;
  if (!(targetWallet || newTargetWalletTempId) && sourceWallet) {
    targetWallet = wallets.find((w) => w.id !== sourceWallet.id) ?? null;
  }

  return {
    sourceWallet,
    sourceWalletName,
    targetWallet,
    newWalletTempId,
    newTargetWalletTempId,
  };
}

function resolvePartnerWalletForDraft(params: {
  partner?: VoicePartnerContext | null;
  raw: RawVoiceDraft;
  splitMode: SplitModeValue;
}): { id: string | null; name: string | null } {
  const { partner, raw, splitMode } = params;
  if (splitMode !== "EACH_PAYS" || !partner) {
    return { id: null, name: null };
  }

  const partnerWallets = partner.partnerWallets ?? [];
  const matched = matchWalletByIdOrName(
    partnerWallets,
    raw.partnerWalletId,
    raw.partnerWalletName
  );
  if (matched) {
    return { id: matched.id, name: matched.name };
  }

  if (partner.defaultPartnerWalletId) {
    const defaultFromList = partnerWallets.find(
      (w) => w.id === partner.defaultPartnerWalletId
    );
    return {
      id: partner.defaultPartnerWalletId,
      name: defaultFromList?.name ?? partner.defaultPartnerWalletName ?? null,
    };
  }

  const [firstPartnerWallet] = partnerWallets;
  if (firstPartnerWallet) {
    return { id: firstPartnerWallet.id, name: firstPartnerWallet.name };
  }

  return { id: null, name: null };
}

function resolveDraftFriendMatch(params: {
  context: VoiceCategorizationContext;
  counterpartyName: string | null;
  type: TransactionTypeValue;
}) {
  const { context, counterpartyName, type } = params;
  if (type !== "DEBT" && type !== "RECEIVABLE") {
    return {
      counterpartyUserId: null,
      counterpartyFriendCode: null,
      counterpartyFriendName: null,
      friendCandidates: [],
    };
  }
  return resolveFriendMatch(
    counterpartyName,
    context.friends,
    context.partner?.partnerName
  );
}

function normalizeSingleDraft(
  raw: RawVoiceDraft,
  index: number,
  context: VoiceCategorizationContext,
  referenceDate: string,
  links?: ResolvedSetupLinks,
  options?: { isReceipt?: boolean }
): VoiceDraftTransaction | null {
  const amount = parseIndonesianAmount(raw.amount);
  if (amount === null || amount <= 0) {
    return null;
  }

  const type = normalizeDraftType(raw.type);
  const date = normalizeDraftDate(raw.date, referenceDate, options);
  const rawDescription = raw.description?.trim().slice(0, 160) ?? "";
  const rawCounterparty = raw.counterpartyName?.trim().slice(0, 80) || null;

  const {
    sourceWallet,
    sourceWalletName,
    targetWallet,
    newWalletTempId,
    newTargetWalletTempId,
  } = resolveWalletsForDraft({
    raw,
    type,
    wallets: context.wallets,
    links,
  });

  const linkedCategory = resolveCategoryLink({
    categories: context.categories,
    links,
    rawId: raw.categoryId,
    rawName: raw.categoryName,
    rawNewTempId: raw.newCategoryTempId,
    type,
  });

  const newCategoryTempId = linkedCategory?.newCategoryTempId ?? null;
  const matchedCategory = newCategoryTempId
    ? null
    : (linkedCategory?.category ??
      matchCategory({
        categories: context.categories,
        categoryId: raw.categoryId,
        categoryName: raw.categoryName,
        description: rawDescription,
        type,
      }));
  const resolvedCategoryName = newCategoryTempId
    ? (linkedCategory?.categoryName ?? null)
    : (matchedCategory?.name ?? null);

  const walletIsShared = sourceWallet?.type === "SHARED";
  const splitInfo = resolveDraftSplit({
    amount,
    type,
    isCoupleShared: Boolean(raw.isCoupleShared) || walletIsShared,
    rawSplitMode: normalizeSplitMode(raw.splitMode),
    rawPayerShare: raw.payerShareAmount,
    rawPartnerShare: raw.partnerShareAmount,
    rawCounterpartyName: rawCounterparty,
    partnerName: context.partner?.partnerName ?? null,
  });

  const resolvedPartnerWallet = resolvePartnerWalletForDraft({
    raw,
    splitMode: splitInfo.splitMode,
    partner: context.partner,
  });

  const friendMatch = resolveDraftFriendMatch({
    type,
    counterpartyName: splitInfo.counterpartyName,
    context,
  });

  const description =
    rawDescription ||
    buildFallbackDescription({
      type,
      categoryName: resolvedCategoryName,
      counterpartyName: splitInfo.counterpartyName,
      splitMode: splitInfo.splitMode,
    });

  const baseReasoning = sanitizeFriendlyCopy(
    raw.reasoning?.trim() ||
      buildDefaultReasoning({
        type,
        walletName: sourceWalletName,
        categoryName: resolvedCategoryName,
        counterpartyName: splitInfo.counterpartyName,
        splitMode: splitInfo.splitMode,
      })
  );

  const reasoning = splitInfo.splitAdjustmentNote
    ? `${baseReasoning} ${splitInfo.splitAdjustmentNote}`
    : baseReasoning;

  const tempId =
    raw.tempId?.trim() ||
    `draft-${index + 1}-${crypto.randomUUID().slice(0, 8)}`;

  return {
    tempId,
    type,
    amount,
    description,
    date,
    walletId: sourceWallet?.id ?? null,
    walletName: sourceWalletName,
    targetWalletId: targetWallet?.id ?? null,
    newWalletTempId,
    newTargetWalletTempId,
    partnerWalletId: resolvedPartnerWallet.id,
    partnerWalletName: resolvedPartnerWallet.name,
    categoryId: matchedCategory?.id ?? null,
    categoryName: resolvedCategoryName,
    newCategoryTempId,
    isCoupleShared: splitInfo.isCoupleShared,
    splitMode: splitInfo.splitMode,
    payerShareAmount: splitInfo.payerShareAmount,
    partnerShareAmount: splitInfo.partnerShareAmount,
    counterpartyName: splitInfo.counterpartyName,
    counterpartyUserId: friendMatch.counterpartyUserId,
    counterpartyFriendCode: friendMatch.counterpartyFriendCode,
    counterpartyFriendName: friendMatch.counterpartyFriendName,
    friendCandidates: friendMatch.friendCandidates,
    confidence: clampConfidence(raw.confidence, 0.85),
    reasoning,
  };
}

/**
 * Strictly validates and normalizes raw AI or fallback drafts against the user's
 * real Dompet, Kategori, date, and ADR 0005 Patungan split invariants.
 */
export function normalizeVoiceDrafts(
  rawDrafts: readonly RawVoiceDraft[],
  context: VoiceCategorizationContext,
  options?: { isReceipt?: boolean }
): VoiceDraftTransaction[] {
  const referenceDate = resolveReferenceDate(context.clientDate);
  const normalized: VoiceDraftTransaction[] = [];

  for (const raw of rawDrafts) {
    const draft = normalizeSingleDraft(
      raw,
      normalized.length,
      context,
      referenceDate,
      undefined,
      options
    );
    if (draft) {
      normalized.push(draft);
    }
  }

  return normalized;
}

/**
 * Normalizes wallet creation drafts, category creation drafts, transaction
 * drafts, and debt settlement drafts together. Deduplicates against existing
 * user wallets and categories (remapping referencing transaction drafts to the
 * real DB IDs) and ensures debt repayment drafts never turn into new DEBT rows.
 */
export function normalizeVoiceSetupDrafts(params: {
  context: VoiceCategorizationContext;
  rawCategoryDrafts?: readonly RawVoiceCategoryDraft[];
  rawDrafts?: readonly RawVoiceDraft[];
  rawSettlementDrafts?: readonly RawVoiceSettlementDraft[];
  rawWalletDrafts?: readonly RawVoiceWalletDraft[];
}): {
  categoryDrafts: VoiceCategoryDraft[];
  drafts: VoiceDraftTransaction[];
  settlementDrafts: VoiceSettlementDraft[];
  walletDrafts: VoiceWalletDraft[];
} {
  const {
    context,
    rawWalletDrafts = [],
    rawCategoryDrafts = [],
    rawDrafts = [],
    rawSettlementDrafts = [],
  } = params;
  const referenceDate = resolveReferenceDate(context.clientDate);
  const links = createEmptySetupLinks();

  const walletDrafts: VoiceWalletDraft[] = [];
  for (const raw of rawWalletDrafts) {
    registerWalletDraft({
      contextWallets: context.wallets,
      links,
      raw,
      walletDrafts,
    });
  }

  const categoryDrafts: VoiceCategoryDraft[] = [];
  for (const raw of rawCategoryDrafts) {
    registerCategoryDraft({
      categoryDrafts,
      contextCategories: context.categories,
      links,
      raw,
    });
  }

  const initialDrafts: VoiceDraftTransaction[] = [];
  for (const raw of rawDrafts) {
    const draft = normalizeSingleDraft(
      raw,
      initialDrafts.length,
      context,
      referenceDate,
      links
    );
    if (draft) {
      initialDrafts.push(draft);
    }
  }

  const initialSettlements = normalizeVoiceSettlementDrafts(
    rawSettlementDrafts,
    context
  );
  const rescued = rescueMisclassifiedRepaymentDrafts(
    initialDrafts,
    initialSettlements,
    context
  );

  return {
    walletDrafts,
    categoryDrafts,
    drafts: rescued.drafts,
    settlementDrafts: rescued.settlementDrafts,
  };
}
