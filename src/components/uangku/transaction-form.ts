import type { TransactionTypeValue } from "@/lib/accounting";
import { formatIDR } from "@/lib/accounting";
import { toDateKey } from "@/lib/dates";
import type { ActiveCoupleContextInfo } from "./shell-context";
import type {
  CategoryItem,
  CreateTransactionInput,
  SplitModeValue,
  TransactionItem,
  WalletItem,
} from "./types";

export type CoupleModeChoice = "NONE" | "EACH_PAYS" | "TALANGI";

export interface TransactionModalDefaults {
  counterpartyName?: string;
  counterpartyUserId?: string | null;
  coupleMode?: CoupleModeChoice;
  coupleSpaceId?: string | null;
  enablePatungan?: boolean;
  type?: TransactionTypeValue;
}

export interface TransactionForm {
  amount: number;
  categoryId: string;
  counterpartyName: string;
  /** Teman atau pasangan yang terhubung. Kosong berarti nama bebas. */
  counterpartyUserId: string;
  coupleMode: CoupleModeChoice;
  date: string;
  description: string;
  /** Porsi pasangan. `null` berarti bagi rata. */
  partnerShare: number | null;
  partnerWalletId: string;
  receiptKey: string | null;
  targetWalletId: string;
  type: TransactionTypeValue;
  walletId: string;
}

export interface FormContext {
  categories: readonly CategoryItem[];
  couple: ActiveCoupleContextInfo | null;
  editing: TransactionItem | null;
  wallets: readonly WalletItem[];
}

const REPAYMENT_REGEX =
  /\b(?:bayar|bayarin|lunas|lunasi|lunasin|melunasi|balikin|kembalikan|ngembaliin|cicil|nyicil)\b.*\b(?:hutang|utang|pinjaman)\b|\b(?:hutang|utang|pinjaman)\b.*\b(?:lunas|dibayar|sudah\s+bayar|udah\s+bayar)\b/iu;

export function isLoan(type: TransactionTypeValue): boolean {
  return type === "DEBT" || type === "RECEIVABLE";
}

function hasCategory(type: TransactionTypeValue): boolean {
  return type === "EXPENSE" || type === "INCOME";
}

function isSplit(splitMode: SplitModeValue | null): boolean {
  return splitMode !== null && splitMode !== "NONE";
}

function getEqualPartnerShare(amount: number): number {
  return Math.floor(amount / 2);
}

/** Kolom yang sama-sama dimiliki catatan tersimpan dan draf hasil bacaan AI. */
type RecordedFields = Pick<
  TransactionItem,
  | "amount"
  | "categoryId"
  | "counterpartyName"
  | "date"
  | "description"
  | "partnerShareAmount"
  | "splitMode"
  | "targetWalletId"
  | "type"
  | "walletId"
> &
  Partial<
    Pick<
      TransactionItem,
      "counterpartyUserId" | "partnerWalletId" | "receiptKey"
    >
  >;

export function toForm(record: RecordedFields): TransactionForm {
  const { amount, partnerShareAmount, splitMode } = record;
  const isEqual = partnerShareAmount === getEqualPartnerShare(amount);
  let coupleMode: CoupleModeChoice = "NONE";
  if (isSplit(splitMode)) {
    coupleMode = splitMode === "EACH_PAYS" ? "EACH_PAYS" : "TALANGI";
  }
  return {
    amount,
    categoryId: record.categoryId ?? "",
    counterpartyName: record.counterpartyName ?? "",
    counterpartyUserId: record.counterpartyUserId ?? "",
    coupleMode,
    date: toDateKey(record.date),
    description: record.description,
    partnerShare: isEqual ? null : partnerShareAmount,
    partnerWalletId: record.partnerWalletId ?? "",
    receiptKey: record.receiptKey ?? null,
    targetWalletId: record.targetWalletId ?? "",
    type: record.type,
    walletId: record.walletId ?? "",
  };
}

export function createForm(
  { couple, editing }: Pick<FormContext, "couple" | "editing">,
  defaults: TransactionModalDefaults | null
): TransactionForm {
  if (editing) {
    return toForm(editing);
  }
  const wantedMode =
    defaults?.coupleMode ?? (defaults?.enablePatungan ? "TALANGI" : "NONE");
  return {
    amount: 0,
    categoryId: "",
    counterpartyName: defaults?.counterpartyName ?? "",
    counterpartyUserId: defaults?.counterpartyUserId ?? "",
    coupleMode: couple?.partnerId ? wantedMode : "NONE",
    date: toDateKey(),
    description: "",
    partnerShare: null,
    partnerWalletId: "",
    receiptKey: null,
    targetWalletId: "",
    type: defaults?.type ?? "EXPENSE",
    walletId: "",
  };
}

export function getCategoryOptions(
  type: TransactionTypeValue,
  categories: readonly CategoryItem[]
): CategoryItem[] {
  return categories.filter((category) => category.kind === type);
}

/**
 * Mengisi dompet dan kategori yang belum dipilih atau sudah tidak ada.
 * Saat mengubah catatan lama, yang kosong dibiarkan kosong supaya tidak
 * ada yang berganti diam-diam.
 */
export function withDefaults(
  form: TransactionForm,
  { categories, couple, editing, wallets }: FormContext,
  lastWalletId: string | null
): TransactionForm {
  const pick = (
    id: string,
    options: readonly { id: string }[],
    fallback?: string | null
  ): string => {
    const isAvailable = (candidate?: string | null) =>
      options.some((option) => option.id === candidate);
    if (isAvailable(id)) {
      return id;
    }
    if (editing) {
      return "";
    }
    return isAvailable(fallback) ? (fallback ?? "") : (options[0]?.id ?? "");
  };

  const walletId = pick(form.walletId, wallets, lastWalletId);
  return {
    ...form,
    categoryId: pick(
      form.categoryId,
      getCategoryOptions(form.type, categories)
    ),
    partnerWalletId: pick(form.partnerWalletId, couple?.partnerWallets ?? []),
    targetWalletId: pick(
      form.targetWalletId,
      wallets.filter((wallet) => wallet.id !== walletId)
    ),
    walletId,
  };
}

/** Bagian pasangan hanya untuk pengeluaran, dan jenis baginya tidak bisa diganti setelah tersimpan. */
export function canSplit(
  form: TransactionForm,
  { couple, editing }: Pick<FormContext, "couple" | "editing">
): boolean {
  return (
    form.type === "EXPENSE" &&
    Boolean(couple?.partnerId) &&
    (editing === null || isSplit(editing.splitMode))
  );
}

export function getShares(form: TransactionForm): {
  partner: number;
  payer: number;
} {
  const partner = form.partnerShare ?? getEqualPartnerShare(form.amount);
  return { partner, payer: form.amount - partner };
}

/** Deskripsi yang dipakai bila catatannya dikosongkan. */
export function getFallbackDescription(
  form: TransactionForm,
  categories: readonly CategoryItem[]
): string {
  if (form.type === "TRANSFER") {
    return "Transfer";
  }
  if (isLoan(form.type)) {
    return "Pinjam uang";
  }
  const category = categories.find((item) => item.id === form.categoryId);
  return (
    category?.name ?? (form.type === "INCOME" ? "Pemasukan" : "Pengeluaran")
  );
}

/** Mencatat pelunasan sebagai hutang baru justru menambah hutang. */
export function looksLikeRepayment(form: TransactionForm): boolean {
  return form.type === "DEBT" && REPAYMENT_REGEX.test(form.description);
}

export function validateForm(
  form: TransactionForm,
  context: Pick<FormContext, "couple" | "editing">
): string | null {
  if (form.amount <= 0) {
    return "Isi nominalnya dulu.";
  }
  if (form.type !== "DEBT" && !form.walletId) {
    return "Pilih dompetnya dulu.";
  }
  if (form.type === "TRANSFER" && !form.targetWalletId) {
    return "Pilih dompet tujuannya dulu.";
  }
  if (
    isLoan(form.type) &&
    !(form.counterpartyUserId || form.counterpartyName.trim())
  ) {
    return form.type === "DEBT"
      ? "Tulis kamu pinjam uang siapa."
      : "Tulis siapa yang pinjam uangmu.";
  }
  if (
    canSplit(form, context) &&
    form.coupleMode !== "NONE" &&
    getShares(form).payer < 0
  ) {
    return `Porsi ${context.couple?.partnerName ?? "pasangan"} melebihi ${formatIDR(form.amount)}.`;
  }
  return null;
}

function getSplitMode(form: TransactionForm): SplitModeValue {
  if (form.coupleMode === "EACH_PAYS") {
    return "EACH_PAYS";
  }
  return form.partnerShare === null ? "EQUAL" : "CUSTOM";
}

function getCoupleFields(
  form: TransactionForm,
  context: FormContext
): Partial<CreateTransactionInput> {
  const { couple, editing, wallets } = context;
  if (canSplit(form, context) && form.coupleMode !== "NONE") {
    const shares = getShares(form);
    return {
      isCoupleShared: true,
      coupleSpaceId: couple?.id,
      splitMode: getSplitMode(form),
      payerShareAmount: shares.payer,
      partnerShareAmount: shares.partner,
      partnerWalletId:
        form.coupleMode === "EACH_PAYS" ? form.partnerWalletId || null : null,
    };
  }
  if (
    editing &&
    (isSplit(editing.splitMode) || form.walletId === editing.walletId)
  ) {
    // Pembagian yang sudah tersimpan dibiarkan apa adanya.
    return {};
  }
  if (
    isLoan(form.type) &&
    couple?.partnerId &&
    form.counterpartyUserId === couple.partnerId
  ) {
    return { isCoupleShared: true, coupleSpaceId: couple.id };
  }
  const wallet = wallets.find((item) => item.id === form.walletId);
  return {
    isCoupleShared: Boolean(
      wallet?.coupleSpaceId || wallet?.isSharedWithPartner
    ),
    coupleSpaceId: wallet?.coupleSpaceId ?? null,
  };
}

export function buildPayload(
  form: TransactionForm,
  context: FormContext
): CreateTransactionInput {
  return {
    type: form.type,
    amount: form.amount,
    description:
      form.description.trim() ||
      getFallbackDescription(form, context.categories),
    date: form.date,
    walletId: form.type === "DEBT" ? null : form.walletId,
    targetWalletId: form.type === "TRANSFER" ? form.targetWalletId : null,
    categoryId: hasCategory(form.type) ? form.categoryId || null : null,
    receiptKey: form.receiptKey,
    ...getCoupleFields(form, context),
    ...(isLoan(form.type)
      ? {
          counterpartyName: form.counterpartyName.trim() || null,
          counterpartyUserId: form.counterpartyUserId || null,
        }
      : {}),
  };
}

/** Pilihan seperti jenis atau dompet mudah diulang, jadi hanya isian yang diketik yang dihitung. */
export function hasUnsavedInput(
  form: TransactionForm,
  initial: TransactionForm,
  isEditing: boolean
): boolean {
  const keys = isEditing
    ? (Object.keys(form) as (keyof TransactionForm)[])
    : (["amount", "counterpartyName", "description", "receiptKey"] as const);
  return keys.some((key) => form[key] !== initial[key]);
}
