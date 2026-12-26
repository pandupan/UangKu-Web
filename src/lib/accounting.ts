/**
 * Pure domain accounting & invariant helpers for UangKU.
 *
 * All monetary amounts are integer IDR (Rupiah) without decimals.
 * Follows GLOSSARY.md and ADR 0005 (Expense-Oriented Debt, Receivable, and Split Accounting Model).
 */

export type WalletTypeValue =
  "CASH" | "BANK" | "EWALLET" | "INVESTMENT" | "SHARED";
export type TransactionTypeValue =
  "INCOME" | "EXPENSE" | "TRANSFER" | "DEBT" | "RECEIVABLE";
export type SplitModeValue = "NONE" | "EQUAL" | "CUSTOM" | "EACH_PAYS";
export type DebtStatusValue = "UNPAID" | "PENDING_CONFIRMATION" | "SETTLED";
export type CoupleSpaceStatusValue = "ACTIVE" | "ARCHIVED";

export interface WalletDelta {
  delta: number;
  walletId: string;
}

export interface PatunganSplitResult {
  partnerShareAmount: number;
  payerShareAmount: number;
}

export interface TransactionAccountingInput {
  amount: number;
  counterpartyUserId?: string | null;
  coupleSpaceId?: string | null;
  debtStatus?: DebtStatusValue | null;
  isCoupleShared?: boolean;
  linkedTransactionId?: string | null;
  partnerShareAmount?: number | null;
  partnerWalletId?: string | null;
  payerShareAmount?: number | null;
  settlementWalletId?: string | null;
  splitMode?: SplitModeValue | null;
  targetWalletId?: string | null;
  type: TransactionTypeValue;
  userId: string;
  walletId?: string | null;
}

export interface WalletSnapshot {
  balance: number;
  coupleSpaceId?: string | null;
  id: string;
  isArchived?: boolean;
  isSharedWithPartner: boolean;
  type: WalletTypeValue;
  userId: string;
}

export interface PersonalCashflowSummary {
  netCashflow: number;
  totalExpense: number;
  totalIncome: number;
  unpaidDebtTotal: number;
  unpaidReceivableTotal: number;
}

export interface CoupleNetDebt {
  creditorUserId: string | null;
  debtorUserId: string | null;
  netAmount: number;
}

export interface CoupleDashboardSummary {
  effectiveShareByMember: Record<string, number>;
  netDebt: CoupleNetDebt;
  paidByMember: Record<string, number>;
  pendingConfirmationCount: number;
  totalSharedBalance: number;
  totalSharedExpense: number;
  totalSharedIncome: number;
}

export type BudgetStatusLevel = "SAFE" | "WARNING" | "EXCEEDED";

export interface BudgetProgressResult {
  limitAmount: number;
  percentage: number;
  remainingAmount: number;
  spentAmount: number;
  status: BudgetStatusLevel;
}

const INVITE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const IDR_THOUSANDS_REGEX = /\B(?=(?:\d{3})+(?!\d))/gu;

function isDefined<T>(value: T | null | undefined): value is T {
  return value !== null && value !== undefined;
}

/**
 * Validates that an IDR monetary value is a positive safe integer.
 */
export function assertPositiveIntegerIDR(
  amount: number,
  label = "Nominal"
): number {
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error(`${label} harus berupa bilangan bulat positif (IDR).`);
  }
  return amount;
}

/**
 * Validates that an IDR monetary value is a non-negative safe integer.
 */
export function assertNonNegativeIntegerIDR(
  amount: number,
  label = "Nominal"
): number {
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw new Error(`${label} harus berupa bilangan bulat non-negatif (IDR).`);
  }
  return amount;
}

/**
 * Formats an integer IDR amount using Indonesian thousand separators (e.g. "Rp 100.000").
 */
export function formatIDR(amount: number): string {
  const rounded = Math.trunc(amount);
  const isNegative = rounded < 0;
  const formatted = Math.abs(rounded)
    .toString()
    .replace(IDR_THOUSANDS_REGEX, ".");
  return isNegative ? `-Rp ${formatted}` : `Rp ${formatted}`;
}

/**
 * Formats an integer IDR amount in compact Indonesian notation (e.g. "Rp 1,5 jt", "Rp 50 rb").
 */
export function formatIDRCompact(amount: number): string {
  const rounded = Math.trunc(amount);
  const sign = rounded < 0 ? "-" : "";
  const abs = Math.abs(rounded);

  const trimTrailingZero = (val: string) =>
    val.endsWith(",0") ? val.slice(0, -2) : val;

  if (abs >= 1_000_000_000) {
    const num = trimTrailingZero(
      (abs / 1_000_000_000).toFixed(1).replace(".", ",")
    );
    return `${sign}Rp ${num} M`;
  }
  if (abs >= 1_000_000) {
    const num = trimTrailingZero(
      (abs / 1_000_000).toFixed(1).replace(".", ",")
    );
    return `${sign}Rp ${num} jt`;
  }
  if (abs >= 1000) {
    const num = trimTrailingZero((abs / 1000).toFixed(1).replace(".", ","));
    return `${sign}Rp ${num} rb`;
  }
  return `${sign}Rp ${abs}`;
}

function calculateEachPaysSplit(
  totalAmount: number,
  customPayerShare?: number | null,
  customPartnerShare?: number | null
): PatunganSplitResult {
  if (isDefined(customPayerShare) && isDefined(customPartnerShare)) {
    assertNonNegativeIntegerIDR(customPayerShare, "Porsi pembayar");
    assertNonNegativeIntegerIDR(customPartnerShare, "Porsi pasangan");
    if (customPayerShare + customPartnerShare !== totalAmount) {
      throw new Error(
        `Total porsi (${formatIDR(customPayerShare + customPartnerShare)}) harus sama dengan nominal transaksi (${formatIDR(totalAmount)}).`
      );
    }
    return {
      payerShareAmount: customPayerShare,
      partnerShareAmount: customPartnerShare,
    };
  }

  if (isDefined(customPayerShare)) {
    assertNonNegativeIntegerIDR(customPayerShare, "Porsi pembayar");
    if (customPayerShare > totalAmount) {
      throw new Error("Porsi pembayar tidak boleh melebihi nominal transaksi.");
    }
    return {
      payerShareAmount: customPayerShare,
      partnerShareAmount: totalAmount - customPayerShare,
    };
  }

  if (isDefined(customPartnerShare)) {
    assertNonNegativeIntegerIDR(customPartnerShare, "Porsi pasangan");
    if (customPartnerShare > totalAmount) {
      throw new Error("Porsi pasangan tidak boleh melebihi nominal transaksi.");
    }
    return {
      payerShareAmount: totalAmount - customPartnerShare,
      partnerShareAmount: customPartnerShare,
    };
  }

  const partnerShareAmount = Math.floor(totalAmount / 2);
  return {
    payerShareAmount: totalAmount - partnerShareAmount,
    partnerShareAmount,
  };
}

/**
 * Computes payer and partner integer IDR shares for a Patungan (split bill) expense.
 *
 * For EQUAL split of odd amounts (e.g. Rp 101), payer absorbs the extra Rp 1 so
 * payerShareAmount + partnerShareAmount === totalAmount always holds.
 */
export function calculatePatunganSplit(
  totalAmount: number,
  splitMode: SplitModeValue,
  customPayerShare?: number | null,
  customPartnerShare?: number | null
): PatunganSplitResult {
  assertPositiveIntegerIDR(totalAmount, "Total Patungan");

  if (splitMode === "NONE") {
    return {
      payerShareAmount: totalAmount,
      partnerShareAmount: 0,
    };
  }

  if (splitMode === "EQUAL") {
    const partnerShareAmount = Math.floor(totalAmount / 2);
    const payerShareAmount = totalAmount - partnerShareAmount;
    return { payerShareAmount, partnerShareAmount };
  }

  if (splitMode === "EACH_PAYS") {
    return calculateEachPaysSplit(
      totalAmount,
      customPayerShare,
      customPartnerShare
    );
  }

  // CUSTOM split
  if (!(isDefined(customPayerShare) && isDefined(customPartnerShare))) {
    throw new Error(
      "Porsi pembayar dan porsi pasangan wajib diisi untuk Patungan kustom."
    );
  }
  assertNonNegativeIntegerIDR(customPayerShare, "Porsi pembayar");
  assertNonNegativeIntegerIDR(customPartnerShare, "Porsi pasangan");

  if (customPayerShare + customPartnerShare !== totalAmount) {
    throw new Error(
      `Total porsi (${formatIDR(customPayerShare + customPartnerShare)}) harus sama dengan nominal transaksi (${formatIDR(totalAmount)}).`
    );
  }

  return {
    payerShareAmount: customPayerShare,
    partnerShareAmount: customPartnerShare,
  };
}

function calculateExpenseCreationDeltas(
  tx: TransactionAccountingInput
): WalletDelta[] {
  if (tx.splitMode !== "EACH_PAYS") {
    if (!tx.walletId) {
      throw new Error("Dompet wajib dipilih untuk Pengeluaran.");
    }
    return [{ walletId: tx.walletId, delta: -tx.amount }];
  }

  const { payerShareAmount, partnerShareAmount } = calculatePatunganSplit(
    tx.amount,
    "EACH_PAYS",
    tx.payerShareAmount,
    tx.partnerShareAmount
  );
  const deltas: WalletDelta[] = [];

  if (payerShareAmount > 0) {
    if (!tx.walletId) {
      throw new Error(
        "Dompet pembayar wajib dipilih untuk pengeluaran bayar masing-masing."
      );
    }
    deltas.push({ walletId: tx.walletId, delta: -payerShareAmount });
  }

  if (partnerShareAmount > 0) {
    if (!tx.partnerWalletId) {
      throw new Error(
        "Dompet pasangan wajib dipilih untuk pengeluaran bayar masing-masing."
      );
    }
    deltas.push({
      walletId: tx.partnerWalletId,
      delta: -partnerShareAmount,
    });
  }

  return mergeWalletDeltas(deltas);
}

/**
 * Returns wallet balance deltas when a transaction is initially created.
 *
 * Rules (PRD 3.2, 3.3, 3.4 & ADR 0005):
 * - INCOME: +amount on walletId.
 * - EXPENSE (regular or Patungan parent): -amount on walletId.
 * - EXPENSE (EACH_PAYS): -payerShareAmount on walletId, -partnerShareAmount on partnerWalletId.
 * - TRANSFER: -amount on walletId, +amount on targetWalletId (different wallets).
 * - DEBT: 0 (no wallet mutation on creation; deducts only upon settlement).
 * - RECEIVABLE (standalone external): -amount on walletId immediately.
 * - RECEIVABLE (derived from Patungan parent, linkedTransactionId != null):
 *   0 because the parent EXPENSE already deducted the full amount from the payer's wallet.
 */
export function calculateCreationDeltas(
  tx: TransactionAccountingInput
): WalletDelta[] {
  assertPositiveIntegerIDR(tx.amount, "Nominal transaksi");

  switch (tx.type) {
    case "INCOME": {
      if (!tx.walletId) {
        throw new Error("Dompet wajib dipilih untuk Pemasukan.");
      }
      return [{ walletId: tx.walletId, delta: tx.amount }];
    }

    case "EXPENSE": {
      return calculateExpenseCreationDeltas(tx);
    }

    case "TRANSFER": {
      if (!(tx.walletId && tx.targetWalletId)) {
        throw new Error(
          "Dompet asal dan Dompet tujuan wajib dipilih untuk Transfer."
        );
      }
      if (tx.walletId === tx.targetWalletId) {
        throw new Error("Dompet asal dan Dompet tujuan tidak boleh sama.");
      }
      return [
        { walletId: tx.walletId, delta: -tx.amount },
        { walletId: tx.targetWalletId, delta: tx.amount },
      ];
    }

    case "DEBT": {
      // ADR 0005 Skenario 3: Hutang does NOT alter any wallet balance on creation.
      return [];
    }

    case "RECEIVABLE": {
      // Split-derived Piutang already had full cash deducted by the parent Patungan EXPENSE.
      if (tx.linkedTransactionId) {
        return [];
      }
      if (!tx.walletId) {
        throw new Error("Dompet pemberi wajib dipilih untuk Piutang.");
      }
      // ADR 0005 Skenario 3: Standalone Piutang immediately deducts from lender's Dompet.
      return [{ walletId: tx.walletId, delta: -tx.amount }];
    }

    default: {
      const exhaustive: never = tx.type;
      throw new Error(`Tipe transaksi tidak dikenal: ${String(exhaustive)}`);
    }
  }
}

/**
 * Returns wallet deltas for settling an external (one-way) DEBT or RECEIVABLE,
 * or settling a partner DEBT/RECEIVABLE in an ARCHIVED CoupleSpace.
 *
 * Rules (ADR 0005 Skenario 3):
 * - External RECEIVABLE settled -> +amount on settlementWalletId.
 * - External DEBT settled -> -amount on settlementWalletId.
 */
export function calculateOneWaySettlementDeltas(
  tx: Pick<
    TransactionAccountingInput,
    "type" | "amount" | "debtStatus" | "counterpartyUserId"
  >,
  settlementWalletId: string,
  options?: { coupleSpaceStatus?: CoupleSpaceStatusValue | null }
): WalletDelta[] {
  assertPositiveIntegerIDR(tx.amount, "Nominal pelunasan");

  if (tx.type !== "DEBT" && tx.type !== "RECEIVABLE") {
    throw new Error("Hanya transaksi Hutang atau Piutang yang dapat dilunasi.");
  }
  if (!settlementWalletId) {
    throw new Error("Dompet pelunasan wajib dipilih.");
  }
  if (tx.debtStatus === "SETTLED") {
    throw new Error("Transaksi ini sudah berstatus Lunas.");
  }

  const isActivePartnerDebt =
    Boolean(tx.counterpartyUserId) && options?.coupleSpaceStatus !== "ARCHIVED";

  if (isActivePartnerDebt) {
    throw new Error(
      "Pelunasan antar pasangan di Ruang Pasangan aktif wajib melalui Konfirmasi Pelunasan dua arah."
    );
  }

  if (tx.type === "RECEIVABLE") {
    return [{ walletId: settlementWalletId, delta: tx.amount }];
  }
  return [{ walletId: settlementWalletId, delta: -tx.amount }];
}

/**
 * Validates step 1 of two-way Konfirmasi Pelunasan (debtor marks as paid).
 * No wallet balances are mutated until the creditor confirms receipt.
 */
export function validatePartnerSettlementRequest(
  debtTx: Pick<
    TransactionAccountingInput,
    "type" | "debtStatus" | "counterpartyUserId"
  >,
  payerWalletId: string
): { nextStatus: "PENDING_CONFIRMATION"; walletDeltas: WalletDelta[] } {
  if (debtTx.type !== "DEBT") {
    throw new Error(
      "Hanya pihak yang memiliki Hutang yang dapat menandai sudah bayar."
    );
  }
  if (!debtTx.counterpartyUserId) {
    throw new Error(
      "Konfirmasi Pelunasan dua arah hanya berlaku untuk transaksi antar pasangan."
    );
  }
  if (debtTx.debtStatus !== "UNPAID") {
    throw new Error(
      "Hutang harus berstatus Belum Lunas untuk diajukan pelunasannya."
    );
  }
  if (!payerWalletId) {
    throw new Error("Dompet pembayaran wajib dipilih.");
  }

  return {
    nextStatus: "PENDING_CONFIRMATION",
    walletDeltas: [],
  };
}

/**
 * Validates step 2 (Confirm) of two-way Konfirmasi Pelunasan (creditor confirms receipt).
 * Only at this moment do both wallets mutate:
 * - Payer's chosen settlement wallet decreases by -amount.
 * - Receiver's chosen destination wallet increases by +amount.
 */
export function calculatePartnerSettlementConfirmDeltas(params: {
  debtTx: Pick<
    TransactionAccountingInput,
    "type" | "amount" | "debtStatus" | "settlementWalletId" | "userId"
  >;
  receivableTx: Pick<
    TransactionAccountingInput,
    "type" | "amount" | "debtStatus" | "userId"
  >;
  receiverWalletId: string;
}): { nextStatus: "SETTLED"; walletDeltas: WalletDelta[] } {
  const { debtTx, receivableTx, receiverWalletId } = params;

  if (debtTx.type !== "DEBT" || receivableTx.type !== "RECEIVABLE") {
    throw new Error("Pasangan transaksi Hutang dan Piutang tidak valid.");
  }
  if (
    debtTx.debtStatus !== "PENDING_CONFIRMATION" ||
    receivableTx.debtStatus !== "PENDING_CONFIRMATION"
  ) {
    throw new Error(
      "Konfirmasi Pelunasan hanya dapat dilakukan saat status menunggu konfirmasi."
    );
  }
  if (!debtTx.settlementWalletId) {
    throw new Error("Dompet pembayaran dari pihak pembayar tidak ditemukan.");
  }
  if (!receiverWalletId) {
    throw new Error(
      "Dompet penerima wajib dipilih untuk mengonfirmasi penerimaan dana."
    );
  }
  if (debtTx.amount !== receivableTx.amount) {
    throw new Error("Nominal Hutang dan Piutang tidak cocok.");
  }
  assertPositiveIntegerIDR(debtTx.amount, "Nominal konfirmasi pelunasan");

  return {
    nextStatus: "SETTLED",
    walletDeltas: [
      { walletId: debtTx.settlementWalletId, delta: -debtTx.amount },
      { walletId: receiverWalletId, delta: receivableTx.amount },
    ],
  };
}

/**
 * Validates step 2 (Reject) of two-way Konfirmasi Pelunasan.
 * Reverts status back to UNPAID with zero wallet mutations.
 */
export function validatePartnerSettlementReject(
  debtTx: Pick<TransactionAccountingInput, "debtStatus">
): { nextStatus: "UNPAID"; walletDeltas: WalletDelta[] } {
  if (debtTx.debtStatus !== "PENDING_CONFIRMATION") {
    throw new Error(
      "Hanya permintaan pelunasan yang menunggu konfirmasi yang dapat ditolak."
    );
  }
  return {
    nextStatus: "UNPAID",
    walletDeltas: [],
  };
}

/**
 * Negates wallet deltas (used when deleting or reverting an existing transaction).
 */
export function invertWalletDeltas(
  deltas: readonly WalletDelta[]
): WalletDelta[] {
  return deltas.map(({ walletId, delta }) => ({
    walletId,
    delta: -delta,
  }));
}

/**
 * Computes all wallet deltas needed to completely revert a transaction (including
 * its settlement mutation if it was already SETTLED).
 */
export function calculateFullReversalDeltas(
  tx: TransactionAccountingInput
): WalletDelta[] {
  const deltas: WalletDelta[] = [
    ...invertWalletDeltas(calculateCreationDeltas(tx)),
  ];

  if (tx.debtStatus === "SETTLED" && tx.settlementWalletId) {
    if (tx.type === "RECEIVABLE") {
      // Settling a RECEIVABLE added +amount to settlementWalletId -> revert by subtracting.
      deltas.push({ walletId: tx.settlementWalletId, delta: -tx.amount });
    } else if (tx.type === "DEBT") {
      // Settling a DEBT subtracted -amount from settlementWalletId -> revert by adding back.
      deltas.push({ walletId: tx.settlementWalletId, delta: tx.amount });
    }
  }

  return mergeWalletDeltas(deltas);
}

/**
 * Merges multiple deltas targeting the same walletId and removes zero-net entries.
 */
export function mergeWalletDeltas(
  deltas: readonly WalletDelta[]
): WalletDelta[] {
  const totals = new Map<string, number>();
  for (const { walletId, delta } of deltas) {
    totals.set(walletId, (totals.get(walletId) ?? 0) + delta);
  }
  const merged: WalletDelta[] = [];
  for (const [walletId, delta] of totals.entries()) {
    if (delta !== 0) {
      merged.push({ walletId, delta });
    }
  }
  return merged;
}

/**
 * Pure helper to apply wallet deltas to an in-memory balance map.
 */
export function applyWalletDeltas(
  balances: Readonly<Record<string, number>>,
  deltas: readonly WalletDelta[]
): Record<string, number> {
  const next: Record<string, number> = { ...balances };
  for (const { walletId, delta } of deltas) {
    next[walletId] = (next[walletId] ?? 0) + delta;
  }
  return next;
}

/**
 * Calculates personal cashflow metrics for a single user.
 *
 * Invariants:
 * - TRANSFER is excluded from both totalIncome and totalExpense.
 * - DEBT and RECEIVABLE are excluded from income/expense and tracked in unpaid totals.
 */
export function calculatePersonalCashflow(
  transactions: readonly TransactionAccountingInput[],
  userId: string
): PersonalCashflowSummary {
  let totalIncome = 0;
  let totalExpense = 0;
  let unpaidDebtTotal = 0;
  let unpaidReceivableTotal = 0;

  for (const tx of transactions) {
    if (tx.type === "EXPENSE" && tx.splitMode === "EACH_PAYS") {
      const shares = calculatePatunganSplit(
        tx.amount,
        "EACH_PAYS",
        tx.payerShareAmount,
        tx.partnerShareAmount
      );
      if (tx.userId === userId) {
        totalExpense += shares.payerShareAmount;
      } else if (tx.counterpartyUserId === userId) {
        totalExpense += shares.partnerShareAmount;
      }
      continue;
    }

    if (tx.userId !== userId) {
      continue;
    }

    switch (tx.type) {
      case "INCOME": {
        totalIncome += tx.amount;
        break;
      }
      case "EXPENSE": {
        totalExpense += tx.amount;
        break;
      }
      case "DEBT": {
        if (tx.debtStatus !== "SETTLED") {
          unpaidDebtTotal += tx.amount;
        }
        break;
      }
      case "RECEIVABLE": {
        if (tx.debtStatus !== "SETTLED") {
          unpaidReceivableTotal += tx.amount;
        }
        break;
      }
      case "TRANSFER": {
        // Explicitly ignored in cashflow income/expense totals.
        break;
      }
      default: {
        break;
      }
    }
  }

  return {
    totalIncome,
    totalExpense,
    netCashflow: totalIncome - totalExpense,
    unpaidDebtTotal,
    unpaidReceivableTotal,
  };
}

function collectSharedWallets(
  wallets: readonly WalletSnapshot[],
  coupleSpaceId: string,
  memberSet: ReadonlySet<string>
): { sharedWalletIds: Set<string>; totalSharedBalance: number } {
  const sharedWalletIds = new Set<string>();
  let totalSharedBalance = 0;

  for (const wallet of wallets) {
    if (wallet.isArchived || sharedWalletIds.has(wallet.id)) {
      continue;
    }
    const belongsToSpace = wallet.coupleSpaceId === coupleSpaceId;
    const isPartnerSharedPersonal =
      wallet.isSharedWithPartner && memberSet.has(wallet.userId);

    if (belongsToSpace || isPartnerSharedPersonal) {
      sharedWalletIds.add(wallet.id);
      totalSharedBalance += wallet.balance;
    }
  }

  return { sharedWalletIds, totalSharedBalance };
}

function accumulateEachPaysShares(params: {
  effectiveShareByMember: Record<string, number>;
  memberSet: ReadonlySet<string>;
  paidByMember: Record<string, number>;
  partnerId: string | undefined;
  tx: TransactionAccountingInput;
}): void {
  const { effectiveShareByMember, memberSet, paidByMember, partnerId, tx } =
    params;
  const shares = calculatePatunganSplit(
    tx.amount,
    "EACH_PAYS",
    tx.payerShareAmount,
    tx.partnerShareAmount
  );

  if (memberSet.has(tx.userId)) {
    paidByMember[tx.userId] =
      (paidByMember[tx.userId] ?? 0) + shares.payerShareAmount;
    effectiveShareByMember[tx.userId] =
      (effectiveShareByMember[tx.userId] ?? 0) + shares.payerShareAmount;
  }

  if (partnerId) {
    paidByMember[partnerId] =
      (paidByMember[partnerId] ?? 0) + shares.partnerShareAmount;
    effectiveShareByMember[partnerId] =
      (effectiveShareByMember[partnerId] ?? 0) + shares.partnerShareAmount;
  }
}

function accumulateCoupleExpenseShares(params: {
  effectiveShareByMember: Record<string, number>;
  memberIds: readonly string[];
  memberSet: ReadonlySet<string>;
  paidByMember: Record<string, number>;
  tx: TransactionAccountingInput;
}): void {
  const { effectiveShareByMember, memberIds, memberSet, paidByMember, tx } =
    params;

  const partnerId =
    tx.counterpartyUserId && memberSet.has(tx.counterpartyUserId)
      ? tx.counterpartyUserId
      : memberIds.find((id) => id !== tx.userId);

  if (tx.splitMode === "EACH_PAYS") {
    accumulateEachPaysShares({
      effectiveShareByMember,
      memberSet,
      paidByMember,
      partnerId,
      tx,
    });
    return;
  }

  if (memberSet.has(tx.userId)) {
    paidByMember[tx.userId] = (paidByMember[tx.userId] ?? 0) + tx.amount;
  }

  const hasSplitShares =
    tx.splitMode !== undefined &&
    tx.splitMode !== null &&
    tx.splitMode !== "NONE" &&
    isDefined(tx.payerShareAmount) &&
    isDefined(tx.partnerShareAmount);

  if (!hasSplitShares) {
    if (memberSet.has(tx.userId)) {
      effectiveShareByMember[tx.userId] =
        (effectiveShareByMember[tx.userId] ?? 0) + tx.amount;
    }
    return;
  }

  if (memberSet.has(tx.userId) && isDefined(tx.payerShareAmount)) {
    effectiveShareByMember[tx.userId] =
      (effectiveShareByMember[tx.userId] ?? 0) + tx.payerShareAmount;
  }

  if (partnerId && isDefined(tx.partnerShareAmount)) {
    effectiveShareByMember[partnerId] =
      (effectiveShareByMember[partnerId] ?? 0) + tx.partnerShareAmount;
  }
}

function resolveNetCoupleDebt(
  memberIds: readonly string[],
  directedOwed: ReadonlyMap<string, number>
): CoupleNetDebt {
  if (memberIds.length < 2) {
    return { debtorUserId: null, creditorUserId: null, netAmount: 0 };
  }

  const [memberA, memberB] = memberIds;
  const aOwesB = directedOwed.get(`${memberA}->${memberB}`) ?? 0;
  const bOwesA = directedOwed.get(`${memberB}->${memberA}`) ?? 0;

  if (aOwesB > bOwesA) {
    return {
      debtorUserId: memberA,
      creditorUserId: memberB,
      netAmount: aOwesB - bOwesA,
    };
  }
  if (bOwesA > aOwesB) {
    return {
      debtorUserId: memberB,
      creditorUserId: memberA,
      netAmount: bOwesA - aOwesB,
    };
  }
  return { debtorUserId: null, creditorUserId: null, netAmount: 0 };
}

function isUnsettledPartnerDebt(
  tx: TransactionAccountingInput,
  memberSet: ReadonlySet<string>
): tx is TransactionAccountingInput & { counterpartyUserId: string } {
  return (
    tx.type === "DEBT" &&
    tx.debtStatus !== "SETTLED" &&
    Boolean(tx.counterpartyUserId) &&
    memberSet.has(tx.userId) &&
    memberSet.has(tx.counterpartyUserId ?? "") &&
    tx.userId !== tx.counterpartyUserId
  );
}

/**
 * Calculates Ruang Pasangan (Couple Space) dashboard aggregates with ZERO double-counting.
 *
 * Invariants (PRD 3.4 & ADR 0005):
 * 1. Total Uang Bersama = sum of balances of all non-archived SHARED wallets in the space
 *    plus all non-archived personal wallets with isSharedWithPartner=true owned by members,
 *    deduplicated by wallet id.
 * 2. Total Pengeluaran Bersama = sum of shared EXPENSE transactions counted ONCE
 *    (excludes TRANSFER, INCOME, DEBT, RECEIVABLE).
 * 3. Status Patungan Bersih = net unsettled partner-to-partner obligations computed solely
 *    from unsettled DEBT records between the two members so each pair is counted ONCE.
 */
export function calculateCoupleDashboardSummary(params: {
  coupleSpaceId: string;
  memberIds: readonly string[];
  transactions: readonly TransactionAccountingInput[];
  wallets: readonly WalletSnapshot[];
}): CoupleDashboardSummary {
  const { coupleSpaceId, memberIds, wallets, transactions } = params;
  const memberSet = new Set(memberIds);
  const { sharedWalletIds, totalSharedBalance } = collectSharedWallets(
    wallets,
    coupleSpaceId,
    memberSet
  );

  let totalSharedExpense = 0;
  let totalSharedIncome = 0;
  let pendingConfirmationCount = 0;

  const paidByMember: Record<string, number> = {};
  const effectiveShareByMember: Record<string, number> = {};
  for (const memberId of memberIds) {
    paidByMember[memberId] = 0;
    effectiveShareByMember[memberId] = 0;
  }

  const directedOwed = new Map<string, number>();

  for (const tx of transactions) {
    const inCoupleScope =
      tx.coupleSpaceId === coupleSpaceId ||
      tx.isCoupleShared === true ||
      (isDefined(tx.walletId) && sharedWalletIds.has(tx.walletId));

    if (!inCoupleScope) {
      continue;
    }

    if (tx.type === "EXPENSE") {
      totalSharedExpense += tx.amount;
      accumulateCoupleExpenseShares({
        tx,
        memberIds,
        memberSet,
        paidByMember,
        effectiveShareByMember,
      });
    } else if (tx.type === "INCOME") {
      totalSharedIncome += tx.amount;
    } else if (isUnsettledPartnerDebt(tx, memberSet)) {
      if (tx.debtStatus === "PENDING_CONFIRMATION") {
        pendingConfirmationCount += 1;
      }
      const key = `${tx.userId}->${tx.counterpartyUserId}`;
      directedOwed.set(key, (directedOwed.get(key) ?? 0) + tx.amount);
    }
  }

  return {
    totalSharedBalance,
    totalSharedExpense,
    totalSharedIncome,
    paidByMember,
    effectiveShareByMember,
    netDebt: resolveNetCoupleDebt(memberIds, directedOwed),
    pendingConfirmationCount,
  };
}

/**
 * Computes monthly budget progress and warning status (PRD 3.2):
 * - < 75%: SAFE (hijau)
 * - 75% to 99%: WARNING (kuning)
 * - >= 100%: EXCEEDED (oranye/merah)
 */
export function calculateBudgetProgress(
  spentAmount: number,
  limitAmount: number
): BudgetProgressResult {
  assertNonNegativeIntegerIDR(spentAmount, "Total pengeluaran kategori");
  assertPositiveIntegerIDR(limitAmount, "Batas Anggaran");

  const percentage = Math.round((spentAmount / limitAmount) * 100);
  const remainingAmount = limitAmount - spentAmount;

  let status: BudgetStatusLevel = "SAFE";
  if (spentAmount >= limitAmount) {
    status = "EXCEEDED";
  } else if (spentAmount * 100 >= limitAmount * 75) {
    status = "WARNING";
  }

  return {
    spentAmount,
    limitAmount,
    remainingAmount,
    percentage,
    status,
  };
}

/**
 * Generates an unambiguous uppercase invite code (6-8 characters) using Web Crypto.
 */
export function generateInviteCode(length = 8): string {
  if (length < 6 || length > 8) {
    throw new Error("Panjang kode undangan harus antara 6 hingga 8 karakter.");
  }
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let code = "";
  for (const byte of bytes) {
    code += INVITE_ALPHABET[byte % INVITE_ALPHABET.length];
  }
  return code;
}
