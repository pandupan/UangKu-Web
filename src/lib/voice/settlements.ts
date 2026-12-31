import { extractAmountFromClause, parseIndonesianAmount } from "./amounts";
import { resolveFriendMatch } from "./friends";
import {
  findWalletMentionedInText,
  getDefaultWallet,
  matchWalletByIdOrName,
  normalizeKey,
} from "./matching";
import { sanitizeFriendlyCopy } from "./normalize-links";
import { normalizeIndonesianFinanceTranscript } from "./stt";
import type {
  RawVoiceSettlementDraft,
  VoiceCategorizationContext,
  VoiceDraftTransaction,
  VoiceOpenDebtContext,
  VoiceSettlementAction,
  VoiceSettlementDraft,
} from "./types";

const REPAYMENT_VERB_NOUN_REGEX =
  /\b(?:(?:sudah|udah|dah|telah|baru|mau|ingin|selesai)\s+)?(?:bayar|mbayar|mayar|bayia|lunasin|lunasi|melunasi|cicil|nyicil|balikin|kembalikan|ngembaliin|tf|transfer)\s+(?:lagi\s+)?(?:semua\s+)?(?:hutang|utang|pinjaman|piutang|uang\s+pinjaman|duit\s+pinjaman)\b/iu;

const REPAYMENT_PASSIVE_DONE_REGEX =
  /\b(?:hutang|utang|pinjaman|piutang)(?:\s+(?:aku|saya|gue|gua|gw|dia|ke|dari|sama)\s+\S+)*\s+(?:sudah|udah|dah|telah)\s+(?:lunas|dibayar|bayar|kembali|dikembalikan)\b/iu;

const REPAYMENT_RECEIVE_REGEX =
  /\b(?:terima|dapat|dapet)\s+(?:pelunasan|bayaran|pengembalian)\s+(?:hutang|utang|piutang|pinjaman)\b/iu;

const REPAYMENT_RETURN_MONEY_REGEX =
  /\b(?:balikin|kembalikan|ngembaliin|pulangin)\s+(?:(?:uang|duit|dhuwit|artos)\s+(?:ke|sama|dari)|(?:uang|duit)ku)\b/iu;

const REPAYMENT_LUNASI_SHORT_REGEX =
  /\b(?:lunasin|lunasi|melunasi)\s+(?:hutang|utang|pinjaman|piutang)?\s*(?:ke|sama|dari)?\s*[a-z]/iu;

const RECEIVE_SUBJECT_REPAYMENT_REGEX =
  /^(?<actor>[A-Za-z][A-Za-z0-9'.-]{1,24})\s+(?:sudah|udah|dah|telah|baru)\s+(?:bayar|mbayar|mayar|bayia|lunasin|lunasi|melunasi|balikin|kembalikan|ngembaliin|pulangin)\s+(?:semua\s+)?(?:hutang|utang|pinjaman|uang|duit)/iu;

const RECEIVE_PIUTANG_DONE_REGEX =
  /\bpiutang\b.*\b(?:lunas|dibayar|kembali|dikembalikan)\b/iu;

const SELF_PRONOUNS = new Set([
  "aku",
  "saya",
  "gue",
  "gua",
  "gw",
  "ane",
  "aye",
  "kita",
  "kami",
  "kulo",
  "abdi",
]);

const SETTLEMENT_COUNTERPARTY_STOPWORDS = new Set([
  ...SELF_PRONOUNS,
  "dia",
  "teman",
  "temen",
  "hutang",
  "utang",
  "piutang",
  "pinjaman",
  "uang",
  "duit",
  "dhuwit",
  "artos",
  "sudah",
  "udah",
  "dah",
  "telah",
  "baru",
  "lunas",
  "lunasin",
  "lunasi",
  "bayar",
  "pakai",
  "pake",
  "nggo",
  "make",
  "lewat",
  "via",
  "tunai",
  "cash",
  "bank",
  "dompet",
  "rp",
  "rupiah",
]);

const COUNTERPARTY_PREP_REGEX =
  /\b(?:ke|sama|dari|kepada)\s+(?<name>[A-Za-z][A-Za-z0-9'.-]{1,24})\b/giu;

const COUNTERPARTY_AFTER_NOUN_REGEX =
  /\b(?:hutang|utang|piutang|pinjaman)\s+(?<name>[A-Za-z][A-Za-z0-9'.-]{1,24})\b/iu;

const WHITESPACE_REGEX = /\s+/gu;

/**
 * Returns true when an Indonesian clause describes paying off or settling an
 * existing debt/receivable rather than creating a new debt or expense.
 * Carefully avoids matching "bayar paylater" so new paylater debts remain DEBT.
 */
export function isDebtRepaymentClause(clause: string): boolean {
  const normalized = normalizeIndonesianFinanceTranscript(clause.trim());
  if (!normalized) {
    return false;
  }
  return (
    REPAYMENT_VERB_NOUN_REGEX.test(normalized) ||
    REPAYMENT_PASSIVE_DONE_REGEX.test(normalized) ||
    REPAYMENT_RECEIVE_REGEX.test(normalized) ||
    REPAYMENT_RETURN_MONEY_REGEX.test(normalized) ||
    REPAYMENT_LUNASI_SHORT_REGEX.test(normalized)
  );
}

function capitalizeName(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function isUsableCounterpartyToken(
  token: string | undefined,
  context: VoiceCategorizationContext
): boolean {
  if (!token) {
    return false;
  }
  const lower = token.trim().toLowerCase();
  if (!lower || SETTLEMENT_COUNTERPARTY_STOPWORDS.has(lower)) {
    return false;
  }
  const norm = normalizeKey(lower);
  if (context.wallets.some((w) => normalizeKey(w.name) === norm)) {
    return false;
  }
  return true;
}

function extractRepaymentCounterparty(
  normalized: string,
  direction: "PAY_DEBT" | "RECEIVE_REPAYMENT",
  context: VoiceCategorizationContext
): string | null {
  if (direction === "RECEIVE_REPAYMENT") {
    const actor =
      RECEIVE_SUBJECT_REPAYMENT_REGEX.exec(normalized)?.groups?.actor;
    if (isUsableCounterpartyToken(actor, context) && actor) {
      return capitalizeName(actor);
    }
  }

  COUNTERPARTY_PREP_REGEX.lastIndex = 0;
  let prepMatch = COUNTERPARTY_PREP_REGEX.exec(normalized);
  while (prepMatch !== null) {
    const candidate = prepMatch.groups?.name;
    if (isUsableCounterpartyToken(candidate, context) && candidate) {
      return capitalizeName(candidate);
    }
    prepMatch = COUNTERPARTY_PREP_REGEX.exec(normalized);
  }

  const afterNoun =
    COUNTERPARTY_AFTER_NOUN_REGEX.exec(normalized)?.groups?.name;
  if (isUsableCounterpartyToken(afterNoun, context) && afterNoun) {
    return capitalizeName(afterNoun);
  }

  return null;
}

/**
 * Parses a free-form Indonesian debt repayment clause into a raw settlement
 * draft so callers route it to settlement rather than creating a new DEBT row.
 */
export function parseRepaymentClause(
  clause: string,
  context: VoiceCategorizationContext
): RawVoiceSettlementDraft | null {
  const normalized = normalizeIndonesianFinanceTranscript(clause.trim());
  if (!isDebtRepaymentClause(normalized)) {
    return null;
  }

  const actorMatch = RECEIVE_SUBJECT_REPAYMENT_REGEX.exec(normalized);
  const actorToken = actorMatch?.groups?.actor?.toLowerCase();
  const isOtherPaying =
    Boolean(actorToken) && !SELF_PRONOUNS.has(actorToken ?? "");

  const direction: "PAY_DEBT" | "RECEIVE_REPAYMENT" =
    isOtherPaying ||
    REPAYMENT_RECEIVE_REGEX.test(normalized) ||
    RECEIVE_PIUTANG_DONE_REGEX.test(normalized)
      ? "RECEIVE_REPAYMENT"
      : "PAY_DEBT";

  const amount = extractAmountFromClause(normalized);
  const counterpartyName = extractRepaymentCounterparty(
    normalized,
    direction,
    context
  );
  const wallet = findWalletMentionedInText(normalized, context.wallets);

  return {
    direction,
    amount,
    counterpartyName,
    walletId: wallet?.id ?? null,
    walletName: wallet?.name ?? null,
  };
}

function counterpartyMatchesDebt(
  debt: VoiceOpenDebtContext,
  resolvedUserId: string | null,
  rawNameNorm: string
): boolean {
  if (resolvedUserId && debt.counterpartyUserId === resolvedUserId) {
    return true;
  }
  if (!rawNameNorm) {
    return false;
  }
  const debtNameNorm = normalizeKey(debt.counterpartyName ?? "");
  if (!debtNameNorm) {
    return false;
  }
  if (debtNameNorm === rawNameNorm) {
    return true;
  }
  const queryWords = rawNameNorm.split(WHITESPACE_REGEX);
  const debtWords = debtNameNorm.split(WHITESPACE_REGEX);
  if (queryWords.length === 1 && debtWords.includes(rawNameNorm)) {
    return true;
  }
  return (
    debtNameNorm.includes(rawNameNorm) || rawNameNorm.includes(debtNameNorm)
  );
}

function pickBestCandidate(
  candidates: readonly VoiceOpenDebtContext[],
  amount: number | null
): VoiceOpenDebtContext | null {
  if (amount !== null && amount > 0) {
    const exactAmount = candidates.find((d) => d.amount === amount);
    if (exactAmount) {
      return exactAmount;
    }
  }
  return candidates[0] ?? null;
}

function matchOpenDebtCandidate(params: {
  amount: number | null;
  counterpartyName: string | null;
  direction: "PAY_DEBT" | "RECEIVE_REPAYMENT";
  openDebts: readonly VoiceOpenDebtContext[];
  rawTransactionId?: string | null;
  resolvedUserId: string | null;
}): VoiceOpenDebtContext | null {
  const {
    amount,
    counterpartyName,
    direction,
    openDebts,
    rawTransactionId,
    resolvedUserId,
  } = params;

  const compatible = openDebts.filter((debt) =>
    direction === "PAY_DEBT"
      ? debt.type === "DEBT" && debt.debtStatus === "UNPAID"
      : debt.type === "RECEIVABLE"
  );
  if (compatible.length === 0) {
    return null;
  }

  const exactId = rawTransactionId
    ? compatible.find((d) => d.id === rawTransactionId)
    : undefined;
  if (exactId) {
    return exactId;
  }

  const rawNameNorm = counterpartyName ? normalizeKey(counterpartyName) : "";
  const hasCounterpartyHint = Boolean(resolvedUserId || rawNameNorm);
  if (hasCounterpartyHint) {
    const byCounterparty = compatible.filter((debt) =>
      counterpartyMatchesDebt(debt, resolvedUserId, rawNameNorm)
    );
    return byCounterparty.length > 0
      ? pickBestCandidate(byCounterparty, amount)
      : null;
  }

  if (amount !== null && amount > 0) {
    const exactByAmount = compatible.filter((d) => d.amount === amount);
    return exactByAmount.length === 1 ? (exactByAmount[0] ?? null) : null;
  }

  return null;
}

function determineSettlementAction(
  matched: VoiceOpenDebtContext | null
): VoiceSettlementAction {
  if (!matched) {
    return "UNMATCHED";
  }
  if (matched.type === "DEBT") {
    return matched.isPaired ? "MARK_PAID" : "SETTLE_EXTERNAL";
  }
  if (matched.isPaired) {
    return matched.debtStatus === "PENDING_CONFIRMATION"
      ? "CONFIRM"
      : "WAIT_DEBTOR";
  }
  return "SETTLE_EXTERNAL";
}

function buildSettlementReasoning(params: {
  action: VoiceSettlementAction;
  counterpartyLabel: string;
  direction: "PAY_DEBT" | "RECEIVE_REPAYMENT";
  matched: VoiceOpenDebtContext | null;
  rawReasoning?: string | null;
}): string {
  const { action, counterpartyLabel, direction, matched, rawReasoning } =
    params;

  if (action === "UNMATCHED") {
    return direction === "PAY_DEBT"
      ? "Belum ada catatan hutang aktif yang cocok untuk dilunasi. Catatan ini tidak ditambahkan sebagai hutang baru agar hutangmu tidak bertambah."
      : "Belum ada catatan piutang aktif yang cocok untuk dikonfirmasi. Cek daftar Hutang & Piutang di halaman Teman atau Transaksi.";
  }

  if (action === "WAIT_DEBTOR") {
    return `Catatan piutang ke ${counterpartyLabel} masih menunggu ${counterpartyLabel} menekan Tandai Sudah Bayar terlebih dahulu, baru kamu bisa menekan Konfirmasi Terima.`;
  }

  if (rawReasoning?.trim()) {
    return sanitizeFriendlyCopy(rawReasoning);
  }

  const desc = matched?.description ?? "catatan";
  if (action === "MARK_PAID") {
    return `Mengajukan pelunasan "${desc}" ke ${counterpartyLabel}, tidak menambah hutang baru.`;
  }
  if (action === "CONFIRM") {
    return `Mengonfirmasi pembayaran "${desc}" dari ${counterpartyLabel} dan memperbarui saldo dompet.`;
  }
  return `Menandai "${desc}" sebagai lunas dan memperbarui saldo dompet.`;
}

function normalizeSingleSettlementDraft(
  raw: RawVoiceSettlementDraft,
  index: number,
  context: VoiceCategorizationContext
): VoiceSettlementDraft {
  const direction: "PAY_DEBT" | "RECEIVE_REPAYMENT" =
    raw.direction?.trim().toUpperCase() === "RECEIVE_REPAYMENT"
      ? "RECEIVE_REPAYMENT"
      : "PAY_DEBT";
  const rawCounterparty = raw.counterpartyName?.trim().slice(0, 80) || null;
  const parsedAmount = parseIndonesianAmount(raw.amount);

  const friendMatch = resolveFriendMatch(
    rawCounterparty,
    context.friends,
    context.partner?.partnerName
  );
  const matched = matchOpenDebtCandidate({
    openDebts: context.openDebts ?? [],
    direction,
    amount: parsedAmount,
    counterpartyName: rawCounterparty,
    resolvedUserId: friendMatch.counterpartyUserId,
    rawTransactionId: raw.transactionId?.trim() || null,
  });

  const action = determineSettlementAction(matched);
  const wallet =
    matchWalletByIdOrName(context.wallets, raw.walletId, raw.walletName) ??
    getDefaultWallet(context.wallets);

  const resolvedCounterpartyName =
    matched?.counterpartyName ??
    friendMatch.counterpartyFriendName ??
    rawCounterparty;
  const counterpartyLabel = resolvedCounterpartyName ?? "pihak terkait";

  const amount = matched?.amount ?? parsedAmount ?? 0;
  const tempId =
    raw.tempId?.trim() ||
    `settle-${index + 1}-${crypto.randomUUID().slice(0, 8)}`;

  return {
    tempId,
    direction,
    action,
    transactionId: matched?.id ?? null,
    matchedDescription: matched?.description ?? null,
    matchedAmount: matched?.amount ?? null,
    amount,
    counterpartyName: resolvedCounterpartyName,
    counterpartyUserId:
      matched?.counterpartyUserId ?? friendMatch.counterpartyUserId,
    isPaired: matched?.isPaired ?? false,
    walletId: wallet?.id ?? null,
    walletName: wallet?.name ?? null,
    reasoning: buildSettlementReasoning({
      action,
      counterpartyLabel,
      direction,
      matched,
      rawReasoning: raw.reasoning,
    }),
  };
}

/**
 * Normalizes raw settlement drafts against the user's real open debts, friends,
 * and wallets so repayments map to existing records instead of new DEBT rows.
 */
export function normalizeVoiceSettlementDrafts(
  rawSettlements: readonly RawVoiceSettlementDraft[],
  context: VoiceCategorizationContext
): VoiceSettlementDraft[] {
  return rawSettlements.map((raw, idx) =>
    normalizeSingleSettlementDraft(raw, idx, context)
  );
}

/**
 * Safety net that rescues any DEBT/RECEIVABLE transaction draft whose
 * description clearly expresses repaying/settling an existing debt and moves
 * it into `settlementDrafts` so it can never increase the user's debt.
 */
export function rescueMisclassifiedRepaymentDrafts(
  drafts: readonly VoiceDraftTransaction[],
  existingSettlements: readonly VoiceSettlementDraft[],
  context: VoiceCategorizationContext
): {
  drafts: VoiceDraftTransaction[];
  settlementDrafts: VoiceSettlementDraft[];
} {
  const remainingDrafts: VoiceDraftTransaction[] = [];
  const rescuedRaw: RawVoiceSettlementDraft[] = [];

  for (const draft of drafts) {
    const isDebtOrReceivable =
      draft.type === "DEBT" || draft.type === "RECEIVABLE";
    if (isDebtOrReceivable && isDebtRepaymentClause(draft.description)) {
      const parsed = parseRepaymentClause(draft.description, context);
      rescuedRaw.push({
        direction:
          parsed?.direction ??
          (draft.type === "RECEIVABLE" ? "RECEIVE_REPAYMENT" : "PAY_DEBT"),
        amount: draft.amount,
        counterpartyName: draft.counterpartyName ?? parsed?.counterpartyName,
        walletId: draft.walletId ?? parsed?.walletId,
        walletName: draft.walletName ?? parsed?.walletName,
      });
      continue;
    }
    remainingDrafts.push(draft);
  }

  if (rescuedRaw.length === 0) {
    return {
      drafts: [...drafts],
      settlementDrafts: [...existingSettlements],
    };
  }

  const rescued = normalizeVoiceSettlementDrafts(rescuedRaw, context);
  return {
    drafts: remainingDrafts,
    settlementDrafts: [...existingSettlements, ...rescued],
  };
}
