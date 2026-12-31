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

/** Aturan keuangan dilanggar. Pesannya aman ditampilkan ke pengguna. */
export class DomainError extends Error {}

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
    throw new DomainError(
      `${label} harus berupa bilangan bulat positif (IDR).`
    );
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
    throw new DomainError(
      `${label} harus berupa bilangan bulat non-negatif (IDR).`
    );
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
      throw new DomainError(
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
      throw new DomainError(
        "Porsi pembayar tidak boleh melebihi nominal transaksi."
      );
    }
    return {
      payerShareAmount: customPayerShare,
      partnerShareAmount: totalAmount - customPayerShare,
    };
  }

  if (isDefined(customPartnerShare)) {
    assertNonNegativeIntegerIDR(customPartnerShare, "Porsi pasangan");
    if (customPartnerShare > totalAmount) {
      throw new DomainError(
        "Porsi pasangan tidak boleh melebihi nominal transaksi."
      );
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
    throw new DomainError(
      "Porsi pembayar dan porsi pasangan wajib diisi untuk Patungan kustom."
    );
  }
  assertNonNegativeIntegerIDR(customPayerShare, "Porsi pembayar");
  assertNonNegativeIntegerIDR(customPartnerShare, "Porsi pasangan");

  if (customPayerShare + customPartnerShare !== totalAmount) {
    throw new DomainError(
      `Total porsi (${formatIDR(customPayerShare + customPartnerShare)}) harus sama dengan nominal transaksi (${formatIDR(totalAmount)}).`
    );
  }

  return {
    payerShareAmount: customPayerShare,
    partnerShareAmount: customPartnerShare,
  };
}

/** Porsi pengeluaran yang benar-benar ditanggung pengguna ini. */
export function personalExpense(
  tx: Pick<
    TransactionAccountingInput,
    | "amount"
    | "counterpartyUserId"
    | "partnerShareAmount"
    | "payerShareAmount"
    | "splitMode"
    | "type"
    | "userId"
  >,
  userId: string
): number {
  if (tx.type !== "EXPENSE") {
    return 0;
  }
  if (tx.splitMode !== "EACH_PAYS") {
    return tx.userId === userId ? tx.amount : 0;
  }
  const shares = calculatePatunganSplit(
    tx.amount,
    "EACH_PAYS",
    tx.payerShareAmount,
    tx.partnerShareAmount
  );
  if (tx.userId === userId) {
    return shares.payerShareAmount;
  }
  return tx.counterpartyUserId === userId ? shares.partnerShareAmount : 0;
}

/**
 * Perubahan saldo dari sebuah catatan, termasuk pelunasannya bila sudah lunas (ADR 0005):
 * - INCOME: menambah dompet. EXPENSE: memotong dompet.
 * - EXPENSE bayar masing-masing: memotong dompet kedua pihak sesuai porsinya.
 * - TRANSFER: memindahkan antar dua dompet.
 * - DEBT: memotong dompet hanya saat dilunasi.
 * - RECEIVABLE: memotong dompet pemberi saat dibuat, menambah dompet saat dilunasi.
 *   Piutang hasil Patungan dan catatan cermin milik teman tidak punya dompet
 *   sehingga tidak mengubah saldo saat dibuat.
 */
function calculateWalletEffects(tx: TransactionAccountingInput): WalletDelta[] {
  const deltas: WalletDelta[] = [];
  const add = (walletId: string | null | undefined, delta: number) => {
    if (walletId) {
      deltas.push({ walletId, delta });
    }
  };

  switch (tx.type) {
    case "INCOME": {
      add(tx.walletId, tx.amount);
      break;
    }
    case "EXPENSE": {
      if (tx.splitMode === "EACH_PAYS") {
        const shares = calculatePatunganSplit(
          tx.amount,
          "EACH_PAYS",
          tx.payerShareAmount,
          tx.partnerShareAmount
        );
        add(tx.walletId, -shares.payerShareAmount);
        add(tx.partnerWalletId, -shares.partnerShareAmount);
      } else {
        add(tx.walletId, -tx.amount);
      }
      break;
    }
    case "TRANSFER": {
      add(tx.walletId, -tx.amount);
      add(tx.targetWalletId, tx.amount);
      break;
    }
    case "RECEIVABLE": {
      add(tx.walletId, -tx.amount);
      break;
    }
    default: {
      break;
    }
  }

  if (tx.debtStatus === "SETTLED") {
    add(tx.settlementWalletId, tx.type === "DEBT" ? -tx.amount : tx.amount);
  }
  return mergeWalletDeltas(deltas);
}

function assertRequiredWallets(tx: TransactionAccountingInput): void {
  if (tx.type === "TRANSFER") {
    if (!(tx.walletId && tx.targetWalletId)) {
      throw new DomainError(
        "Dompet asal dan Dompet tujuan wajib dipilih untuk Transfer."
      );
    }
    if (tx.walletId === tx.targetWalletId) {
      throw new DomainError("Dompet asal dan Dompet tujuan tidak boleh sama.");
    }
    return;
  }
  if (tx.type === "INCOME" && !tx.walletId) {
    throw new DomainError("Dompet wajib dipilih untuk Pemasukan.");
  }
  if (tx.type === "EXPENSE" && !tx.walletId) {
    throw new DomainError("Dompet wajib dipilih untuk Pengeluaran.");
  }
  if (tx.splitMode === "EACH_PAYS" && !tx.partnerWalletId) {
    throw new DomainError(
      "Dompet pasangan wajib dipilih untuk pengeluaran bayar masing-masing."
    );
  }
  if (tx.type === "RECEIVABLE" && !(tx.walletId || tx.linkedTransactionId)) {
    throw new DomainError("Dompet pemberi wajib dipilih untuk Piutang.");
  }
}

/** Perubahan saldo saat catatan baru dibuat. Menolak bila dompet yang wajib belum dipilih. */
export function calculateCreationDeltas(
  tx: TransactionAccountingInput
): WalletDelta[] {
  assertPositiveIntegerIDR(tx.amount, "Nominal transaksi");
  assertRequiredWallets(tx);
  return calculateWalletEffects(tx);
}

/**
 * Perubahan saldo saat hutang atau piutang di luar aplikasi dilunasi satu arah:
 * piutang menambah dompet, hutang memotong dompet.
 */
export function calculateOneWaySettlementDeltas(
  tx: Pick<TransactionAccountingInput, "type" | "amount" | "debtStatus">,
  settlementWalletId: string
): WalletDelta[] {
  if (tx.type !== "DEBT" && tx.type !== "RECEIVABLE") {
    throw new DomainError(
      "Hanya transaksi Hutang atau Piutang yang dapat dilunasi."
    );
  }
  if (tx.debtStatus === "SETTLED") {
    throw new DomainError("Transaksi ini sudah berstatus Lunas.");
  }
  return [
    {
      walletId: settlementWalletId,
      delta: tx.type === "DEBT" ? -tx.amount : tx.amount,
    },
  ];
}

/**
 * Langkah 1 pelunasan dua arah: pihak yang berhutang menandai sudah bayar.
 * Saldo belum berubah sampai penerima mengonfirmasi.
 */
export function assertCanMarkPaid(
  debtTx: Pick<
    TransactionAccountingInput,
    "type" | "debtStatus" | "counterpartyUserId"
  >
): void {
  if (debtTx.type !== "DEBT") {
    throw new DomainError(
      "Hanya pihak yang memiliki Hutang yang dapat menandai sudah bayar."
    );
  }
  if (!debtTx.counterpartyUserId) {
    throw new DomainError(
      "Konfirmasi Pelunasan dua arah hanya berlaku untuk transaksi antar pasangan."
    );
  }
  if (debtTx.debtStatus !== "UNPAID") {
    throw new DomainError(
      "Hutang harus berstatus Belum Lunas untuk diajukan pelunasannya."
    );
  }
}

/**
 * Langkah 2 pelunasan dua arah: penerima mengonfirmasi, barulah kedua dompet
 * berubah (dompet pembayar berkurang, dompet penerima bertambah).
 */
export function calculatePartnerSettlementConfirmDeltas(params: {
  debtTx: Pick<
    TransactionAccountingInput,
    "amount" | "debtStatus" | "settlementWalletId"
  >;
  receivableTx: Pick<TransactionAccountingInput, "amount" | "debtStatus">;
  receiverWalletId: string;
}): WalletDelta[] {
  const { debtTx, receivableTx, receiverWalletId } = params;
  if (
    debtTx.debtStatus !== "PENDING_CONFIRMATION" ||
    receivableTx.debtStatus !== "PENDING_CONFIRMATION"
  ) {
    throw new DomainError(
      "Konfirmasi Pelunasan hanya dapat dilakukan saat status menunggu konfirmasi."
    );
  }
  if (!debtTx.settlementWalletId) {
    throw new DomainError(
      "Dompet pembayaran dari pihak pembayar tidak ditemukan."
    );
  }
  if (debtTx.amount !== receivableTx.amount) {
    throw new DomainError("Nominal Hutang dan Piutang tidak cocok.");
  }
  return [
    { walletId: debtTx.settlementWalletId, delta: -debtTx.amount },
    { walletId: receiverWalletId, delta: receivableTx.amount },
  ];
}

/** Langkah 2 (tolak): kembali ke Belum Lunas tanpa mengubah saldo. */
export function assertCanReject(
  debtTx: Pick<TransactionAccountingInput, "debtStatus">
): void {
  if (debtTx.debtStatus !== "PENDING_CONFIRMATION") {
    throw new DomainError(
      "Hanya permintaan pelunasan yang menunggu konfirmasi yang dapat ditolak."
    );
  }
}

export function invertWalletDeltas(
  deltas: readonly WalletDelta[]
): WalletDelta[] {
  return deltas.map(({ walletId, delta }) => ({ walletId, delta: -delta }));
}

/** Perubahan saldo untuk menghapus catatan, termasuk pelunasannya bila sudah lunas. */
export function calculateFullReversalDeltas(
  tx: TransactionAccountingInput
): WalletDelta[] {
  return invertWalletDeltas(calculateWalletEffects(tx));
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
    totalExpense += personalExpense(tx, userId);
    if (tx.userId !== userId) {
      continue;
    }
    if (tx.type === "INCOME") {
      totalIncome += tx.amount;
    } else if (tx.type === "DEBT" && tx.debtStatus !== "SETTLED") {
      unpaidDebtTotal += tx.amount;
    } else if (tx.type === "RECEIVABLE" && tx.debtStatus !== "SETTLED") {
      unpaidReceivableTotal += tx.amount;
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
    throw new DomainError(
      "Panjang kode undangan harus antara 6 hingga 8 karakter."
    );
  }
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let code = "";
  for (const byte of bytes) {
    code += INVITE_ALPHABET[byte % INVITE_ALPHABET.length];
  }
  return code;
}
