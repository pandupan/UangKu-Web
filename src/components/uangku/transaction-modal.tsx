"use client";

import { ImagePlus, Trash2, Users, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import type { TransactionTypeValue } from "@/lib/accounting";
import { formatIDR } from "@/lib/accounting";
import {
  apiFetch,
  dispatchUangkuRefresh,
  formatDateInputValue,
  getFileUrlFromKey,
  getTodayDateInput,
  parseIntegerIDR,
  splitEqualIDR,
  uploadImageFile,
  useModalEntered,
} from "./api";
import { StickerDatePicker } from "./sticker-date-picker";
import type { StickerSelectOption } from "./sticker-select";
import { StickerSelect } from "./sticker-select";
import type {
  CategoryItem,
  CreateTransactionInput,
  PartnerWalletBrief,
  SplitModeValue,
  TransactionItem,
  WalletItem,
} from "./types";
import { WalletIcon } from "./wallet-icons";

export type CoupleModeChoice = "NONE" | "EACH_PAYS" | "TALANGI";

export interface TransactionModalDefaults {
  counterpartyName?: string;
  counterpartyUserId?: string | null;
  coupleMode?: CoupleModeChoice;
  coupleSpaceId?: string | null;
  enablePatungan?: boolean;
  type?: TransactionTypeValue;
}

interface ActiveCoupleBrief {
  id: string;
  name: string;
  partnerId: string | null;
  partnerName: string | null;
  partnerWallets: PartnerWalletBrief[];
}

interface TransactionModalProps {
  activeCoupleSpace: ActiveCoupleBrief | null;
  categories: readonly CategoryItem[];
  defaults?: TransactionModalDefaults | null;
  editingTransaction?: TransactionItem | null;
  onClose: () => void;
  onSaved?: () => void;
  open: boolean;
  wallets: readonly WalletItem[];
}

const REPAYMENT_DESCRIPTION_REGEX =
  /\b(?:bayar|bayarin|lunas|lunasi|lunasin|melunasi|balikin|kembalikan|ngembaliin|cicil|nyicil)\b.*\b(?:hutang|utang|pinjaman)\b|\b(?:hutang|utang|pinjaman)\b.*\b(?:lunas|dibayar|sudah\s+bayar|udah\s+bayar)\b/iu;

const TX_TYPE_OPTIONS: readonly {
  label: string;
  value: TransactionTypeValue;
}[] = [
  { value: "EXPENSE", label: "Pengeluaran" },
  { value: "INCOME", label: "Pemasukan" },
  { value: "TRANSFER", label: "Transfer" },
  { value: "DEBT", label: "Hutang" },
  { value: "RECEIVABLE", label: "Piutang" },
];

const COUPLE_MODE_ITEMS: readonly {
  desc: string;
  id: CoupleModeChoice;
  label: string;
}[] = [
  {
    id: "NONE",
    label: "Catat biasa (tanpa bagi)",
    desc: "Pengeluaran pribadi seperti biasa",
  },
  {
    id: "EACH_PAYS",
    label: "Bayar masing-masing (potong dompet berdua)",
    desc: "Saldo dompet kamu dan pasangan langsung berkurang tanpa hutang",
  },
  {
    id: "TALANGI",
    label: "Saya talangi dulu (patungan 50/50 atau kustom)",
    desc: "Catat piutang ke pasangan dengan konfirmasi pelunasan",
  },
];

function getWalletFieldLabel(type: TransactionTypeValue): string {
  if (type === "TRANSFER") {
    return "Dompet Asal";
  }
  if (type === "RECEIVABLE") {
    return "Dompet Pemberi Pinjaman";
  }
  return "Dompet";
}

function computeSplitPreview(params: {
  amount: number;
  coupleMode: CoupleModeChoice;
  enabled: boolean;
  partnerShareInput: string;
  payerShareInput: string;
  talangiSplitStyle: "EQUAL" | "CUSTOM";
}): {
  error: string | null;
  preview: { partnerShareAmount: number; payerShareAmount: number } | null;
} {
  const {
    amount,
    coupleMode,
    enabled,
    partnerShareInput,
    payerShareInput,
    talangiSplitStyle,
  } = params;

  if (!enabled || coupleMode === "NONE" || amount <= 0) {
    return { preview: null, error: null };
  }

  if (coupleMode === "TALANGI" && talangiSplitStyle === "EQUAL") {
    return { preview: splitEqualIDR(amount), error: null };
  }

  const hasInputs =
    payerShareInput.trim().length > 0 || partnerShareInput.trim().length > 0;
  if (coupleMode === "EACH_PAYS" && !hasInputs) {
    return { preview: splitEqualIDR(amount), error: null };
  }

  const payer = parseIntegerIDR(payerShareInput);
  const partner = parseIntegerIDR(partnerShareInput);
  if (payer + partner !== amount) {
    return {
      preview: null,
      error: `Total porsi (${formatIDR(payer + partner)}) harus sama dengan nominal transaksi (${formatIDR(amount)}).`,
    };
  }

  return {
    preview: { payerShareAmount: payer, partnerShareAmount: partner },
    error: null,
  };
}

function validateTransactionForm(params: {
  amount: number;
  counterpartyName: string;
  description: string;
  splitError: string | null;
  targetWalletId: string;
  type: TransactionTypeValue;
  walletId: string;
  withPartnerDebt: boolean;
}): string | null {
  if (params.amount <= 0) {
    return "Masukkan nominal lebih dari Rp 0.";
  }
  if (!params.description.trim()) {
    return "Deskripsi transaksi wajib diisi.";
  }
  if (params.type !== "DEBT" && !params.walletId) {
    return "Pilih dompet terlebih dahulu.";
  }
  if (
    params.type === "TRANSFER" &&
    (!params.targetWalletId || params.targetWalletId === params.walletId)
  ) {
    return "Dompet asal dan dompet tujuan harus berbeda.";
  }
  if (
    (params.type === "DEBT" || params.type === "RECEIVABLE") &&
    !params.withPartnerDebt &&
    !params.counterpartyName.trim()
  ) {
    return "Nama kontak atau pihak wajib diisi untuk hutang dan piutang.";
  }
  return params.splitError;
}

function resolveCounterpartyName(
  type: TransactionTypeValue,
  isPartnerObligation: boolean,
  partnerName: string | null | undefined,
  rawName: string
): string | null {
  if (isPartnerObligation) {
    return partnerName ?? null;
  }
  if (type === "DEBT" || type === "RECEIVABLE") {
    return rawName.trim();
  }
  return null;
}

function resolveCouplePayloadFields(params: {
  activeCoupleSpace: ActiveCoupleBrief | null;
  canUseCoupleSharing: boolean;
  coupleMode: CoupleModeChoice;
  isPartnerObligation: boolean;
  partnerWalletId: string;
  selectedWallet: WalletItem | undefined;
  splitPreview: { partnerShareAmount: number; payerShareAmount: number } | null;
  talangiSplitStyle: "EQUAL" | "CUSTOM";
}) {
  const {
    activeCoupleSpace,
    canUseCoupleSharing,
    coupleMode,
    isPartnerObligation,
    partnerWalletId,
    selectedWallet,
    splitPreview,
    talangiSplitStyle,
  } = params;

  const isEachPays = canUseCoupleSharing && coupleMode === "EACH_PAYS";
  const isTalangi = canUseCoupleSharing && coupleMode === "TALANGI";
  const isSharedSplit = isEachPays || isTalangi;

  let splitMode: SplitModeValue = "NONE";
  if (isEachPays) {
    splitMode = "EACH_PAYS";
  } else if (isTalangi) {
    splitMode = talangiSplitStyle;
  }

  return {
    isCoupleShared: Boolean(
      isSharedSplit ||
        isPartnerObligation ||
        selectedWallet?.coupleSpaceId ||
        selectedWallet?.isSharedWithPartner
    ),
    coupleSpaceId:
      isSharedSplit || isPartnerObligation
        ? (activeCoupleSpace?.id ?? null)
        : (selectedWallet?.coupleSpaceId ?? null),
    splitMode,
    payerShareAmount:
      isSharedSplit && splitPreview ? splitPreview.payerShareAmount : null,
    partnerShareAmount:
      isSharedSplit && splitPreview ? splitPreview.partnerShareAmount : null,
    partnerWalletId: isEachPays
      ? partnerWalletId || activeCoupleSpace?.partnerWallets[0]?.id || null
      : null,
  };
}

function buildTransactionPayload(params: {
  activeCoupleSpace: ActiveCoupleBrief | null;
  amount: number;
  canUseCoupleSharing: boolean;
  categoryId: string;
  counterpartyName: string;
  counterpartyUserId: string | null;
  coupleMode: CoupleModeChoice;
  date: string;
  description: string;
  partnerWalletId: string;
  receiptKey: string | null;
  selectedWallet: WalletItem | undefined;
  splitPreview: { partnerShareAmount: number; payerShareAmount: number } | null;
  talangiSplitStyle: "EQUAL" | "CUSTOM";
  targetWalletId: string;
  type: TransactionTypeValue;
  walletId: string;
  withPartnerDebt: boolean;
}): CreateTransactionInput {
  const { activeCoupleSpace, type, withPartnerDebt } = params;
  const isPartnerObligation =
    (type === "DEBT" || type === "RECEIVABLE") &&
    withPartnerDebt &&
    Boolean(activeCoupleSpace?.partnerId);

  const coupleFields = resolveCouplePayloadFields({
    activeCoupleSpace,
    canUseCoupleSharing: params.canUseCoupleSharing,
    coupleMode: params.coupleMode,
    isPartnerObligation,
    partnerWalletId: params.partnerWalletId,
    selectedWallet: params.selectedWallet,
    splitPreview: params.splitPreview,
    talangiSplitStyle: params.talangiSplitStyle,
  });

  let resolvedCounterpartyUserId: string | null = null;
  if (isPartnerObligation) {
    resolvedCounterpartyUserId = activeCoupleSpace?.partnerId ?? null;
  } else if (type === "DEBT" || type === "RECEIVABLE") {
    resolvedCounterpartyUserId = params.counterpartyUserId;
  }

  return {
    type,
    amount: params.amount,
    description: params.description.trim(),
    date: params.date,
    walletId: type === "DEBT" ? null : params.walletId,
    targetWalletId: type === "TRANSFER" ? params.targetWalletId : null,
    categoryId:
      type === "EXPENSE" || type === "INCOME"
        ? params.categoryId || null
        : null,
    receiptKey: params.receiptKey,
    ...coupleFields,
    counterpartyName: resolveCounterpartyName(
      type,
      isPartnerObligation,
      activeCoupleSpace?.partnerName,
      params.counterpartyName
    ),
    counterpartyUserId: resolvedCounterpartyUserId,
  };
}

function CoupleSharingSection({
  activeCoupleSpace,
  coupleMode,
  talangiSplitStyle,
  parsedAmount,
  payerShareInput,
  partnerShareInput,
  partnerWalletId,
  splitPreview,
  splitError,
  onSelectCoupleMode,
  onChangeTalangiSplitStyle,
  onChangePayerShare,
  onChangePartnerShare,
  onResetHalfSplit,
  onChangePartnerWallet,
}: {
  activeCoupleSpace: ActiveCoupleBrief;
  coupleMode: CoupleModeChoice;
  onChangePartnerShare: (value: string) => void;
  onChangePartnerWallet: (walletId: string) => void;
  onChangePayerShare: (value: string) => void;
  onChangeTalangiSplitStyle: (mode: "EQUAL" | "CUSTOM") => void;
  onResetHalfSplit: () => void;
  onSelectCoupleMode: (mode: CoupleModeChoice) => void;
  parsedAmount: number;
  partnerShareInput: string;
  partnerWalletId: string;
  payerShareInput: string;
  splitError: string | null;
  splitPreview: { partnerShareAmount: number; payerShareAmount: number } | null;
  talangiSplitStyle: "EQUAL" | "CUSTOM";
}) {
  const partnerLabel = activeCoupleSpace.partnerName ?? "Pasangan";
  const partnerWalletOptions = useMemo<StickerSelectOption[]>(
    () =>
      activeCoupleSpace.partnerWallets.map((pw) => ({
        value: pw.id,
        label: pw.name,
        subtitle: pw.isSharedWithPartner ? "Dibagikan" : "Dompet pasangan",
        icon: <WalletIcon icon={pw.icon} size="xs" type={pw.type} />,
      })),
    [activeCoupleSpace.partnerWallets]
  );

  return (
    <div className="bg-topo-navy space-y-3 rounded-3xl border-2 border-[#111111] p-3.5">
      <div className="flex items-center gap-2">
        <Users aria-hidden="true" className="h-4 w-4 shrink-0 text-[#FFD54F]" />
        <div>
          <p className="text-xs font-extrabold text-[#FFD54F]">
            Ruang Pasangan ({activeCoupleSpace.name})
          </p>
          <p className="text-[11px] text-[#D0CCDC]">
            Pilih cara pembagian pengeluaran bersama {partnerLabel}
          </p>
        </div>
      </div>

      {/* 3 Clear Mode Options */}
      <fieldset className="m-0 space-y-2 border-0 p-0">
        <legend className="sr-only">Mode pembagian Ruang Pasangan</legend>
        {COUPLE_MODE_ITEMS.map((item) => {
          const active = coupleMode === item.id;
          return (
            <label
              className={`block w-full cursor-pointer rounded-xl border-2 border-[#111111] px-3.5 py-2.5 text-left transition-[background-color,border-color,color,box-shadow] duration-150 ease-out focus-within:ring-2 focus-within:ring-[#FFD54F] ${
                active
                  ? "bg-[#FFD54F] text-[#111111] shadow-[2px_2px_0_#111111]"
                  : "bg-[#161618] text-[#FAF8F4] hover:bg-[#23232A]"
              }`}
              data-testid={`tx-couple-mode-${item.id}`}
              key={item.id}
            >
              <input
                checked={active}
                className="sr-only"
                name="tx-couple-mode"
                onChange={() => onSelectCoupleMode(item.id)}
                type="radio"
                value={item.id}
              />
              <span className="block text-xs font-extrabold">{item.label}</span>
              <span
                className={`mt-0.5 block text-[11px] ${
                  active ? "text-[#2E291C]" : "text-[#A8A4B3]"
                }`}
              >
                {item.desc}
              </span>
            </label>
          );
        })}
      </fieldset>

      {/* Mode 2: EACH_PAYS */}
      {coupleMode === "EACH_PAYS" ? (
        <div className="space-y-3 border-t border-white/10 pt-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#FAF8F4]">
              Rincian porsi masing-masing
            </span>
            {parsedAmount > 0 ? (
              <button
                className="t-btn t-focus rounded-full border border-[#111111] bg-[#2E2D38] px-2.5 py-1 text-[11px] font-bold text-[#FFD54F] hover:bg-[#3A3848]"
                onClick={onResetHalfSplit}
                type="button"
              >
                Bagi 50/50
              </button>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                className="mb-1 block text-[11px] font-bold text-[#D0CCDC]"
                htmlFor="tx-payer-share"
              >
                Porsi Kamu (Rp)
              </label>
              <input
                className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3 py-2 text-base font-bold text-[#111111] tabular-nums sm:text-sm"
                data-testid="tx-payer-share-input"
                id="tx-payer-share"
                inputMode="numeric"
                onChange={(e) => onChangePayerShare(e.target.value)}
                placeholder="50000"
                type="text"
                value={payerShareInput}
              />
            </div>
            <div>
              <label
                className="mb-1 block text-[11px] font-bold text-[#D0CCDC]"
                htmlFor="tx-partner-share"
              >
                Porsi {partnerLabel} (Rp)
              </label>
              <input
                className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3 py-2 text-base font-bold text-[#111111] tabular-nums sm:text-sm"
                data-testid="tx-partner-share-input"
                id="tx-partner-share"
                inputMode="numeric"
                onChange={(e) => onChangePartnerShare(e.target.value)}
                placeholder="50000"
                type="text"
                value={partnerShareInput}
              />
            </div>
          </div>

          {partnerWalletOptions.length > 0 ? (
            <div>
              <label
                className="mb-1 block text-xs font-bold text-[#FAF8F4]"
                htmlFor="tx-partner-wallet"
              >
                Dompet {partnerLabel}
              </label>
              <StickerSelect
                id="tx-partner-wallet"
                onChange={onChangePartnerWallet}
                options={partnerWalletOptions}
                placeholder={`Pilih dompet ${partnerLabel}`}
                triggerTestId="tx-partner-wallet-select"
                value={partnerWalletId}
              />
            </div>
          ) : (
            <p className="text-[11px] text-[#C8C3D6]">
              Dompet utama {partnerLabel} akan dipilih otomatis saat disimpan.
            </p>
          )}

          <p className="rounded-xl border-2 border-[#111111] bg-[#161618] px-3 py-2 text-xs font-semibold text-[#8AE8A8]">
            Saldo dompet kamu dan pasangan langsung berkurang sesuai porsi
            masing-masing, tanpa hutang.
          </p>

          {splitError ? (
            <p className="text-xs font-bold text-[#E85D26]">{splitError}</p>
          ) : null}
        </div>
      ) : null}

      {/* Mode 3: TALANGI (EQUAL / CUSTOM) */}
      {coupleMode === "TALANGI" ? (
        <div className="space-y-3 border-t border-white/10 pt-3">
          <div className="flex gap-2">
            <button
              aria-pressed={talangiSplitStyle === "EQUAL"}
              className={`sticker-btn t-btn t-focus flex-1 rounded-full px-3 py-2 text-xs font-bold ${
                talangiSplitStyle === "EQUAL"
                  ? "bg-[#FFD54F] text-[#111111]"
                  : "bg-[#161618] text-[#FAF8F4]"
              }`}
              data-testid="tx-split-equal-btn"
              onClick={() => onChangeTalangiSplitStyle("EQUAL")}
              type="button"
            >
              Bagi Rata 50/50
            </button>
            <button
              aria-pressed={talangiSplitStyle === "CUSTOM"}
              className={`sticker-btn t-btn t-focus flex-1 rounded-full px-3 py-2 text-xs font-bold ${
                talangiSplitStyle === "CUSTOM"
                  ? "bg-[#FFD54F] text-[#111111]"
                  : "bg-[#161618] text-[#FAF8F4]"
              }`}
              data-testid="tx-split-custom-btn"
              onClick={() => onChangeTalangiSplitStyle("CUSTOM")}
              type="button"
            >
              Porsi Kustom
            </button>
          </div>

          {talangiSplitStyle === "CUSTOM" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  className="mb-1 block text-[11px] font-bold text-[#D0CCDC]"
                  htmlFor="tx-talangi-payer-share"
                >
                  Porsi Kamu (Rp)
                </label>
                <input
                  className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3 py-2 text-base font-bold text-[#111111] tabular-nums sm:text-sm"
                  data-testid="tx-payer-share-input"
                  id="tx-talangi-payer-share"
                  inputMode="numeric"
                  onChange={(e) => onChangePayerShare(e.target.value)}
                  type="text"
                  value={payerShareInput}
                />
              </div>
              <div>
                <label
                  className="mb-1 block text-[11px] font-bold text-[#D0CCDC]"
                  htmlFor="tx-talangi-partner-share"
                >
                  Porsi {partnerLabel} (Rp)
                </label>
                <input
                  className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3 py-2 text-base font-bold text-[#111111] tabular-nums sm:text-sm"
                  data-testid="tx-partner-share-input"
                  id="tx-talangi-partner-share"
                  inputMode="numeric"
                  onChange={(e) => onChangePartnerShare(e.target.value)}
                  type="text"
                  value={partnerShareInput}
                />
              </div>
            </div>
          ) : null}

          {splitPreview ? (
            <div className="grid grid-cols-2 gap-2 rounded-xl border-2 border-[#111111] bg-[#161618] p-2.5 text-xs">
              <div>
                <span className="block text-[11px] text-[#A8A4B3]">
                  Porsi Kamu
                </span>
                <span className="font-bold text-[#8AE8A8] tabular-nums">
                  {formatIDR(splitPreview.payerShareAmount)}
                </span>
              </div>
              <div>
                <span className="block text-[11px] text-[#A8A4B3]">
                  Piutang ke {partnerLabel}
                </span>
                <span className="font-bold text-[#FFD54F] tabular-nums">
                  {formatIDR(splitPreview.partnerShareAmount)}
                </span>
              </div>
            </div>
          ) : null}

          {splitError ? (
            <p className="text-xs font-bold text-[#E85D26]">{splitError}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

interface TxFormState {
  amountInput: string;
  categoryId: string;
  counterpartyName: string;
  counterpartyUserId: string | null;
  coupleMode: CoupleModeChoice;
  customShareTouched: boolean;
  date: string;
  description: string;
  partnerShareInput: string;
  partnerWalletId: string;
  payerShareInput: string;
  receiptKey: string | null;
  talangiSplitStyle: "EQUAL" | "CUSTOM";
  targetWalletId: string;
  type: TransactionTypeValue;
  walletId: string;
  withPartnerDebt: boolean;
}

function resolveDefaultCoupleMode(
  defaults: TransactionModalDefaults | null | undefined,
  activeCoupleSpace: ActiveCoupleBrief | null
): CoupleModeChoice {
  if (!activeCoupleSpace?.partnerId) {
    return "NONE";
  }
  if (defaults?.coupleMode) {
    return defaults.coupleMode;
  }
  if (defaults?.enablePatungan) {
    return "TALANGI";
  }
  return "NONE";
}

function resolveEditCoupleMode(
  splitMode: SplitModeValue | null
): CoupleModeChoice {
  if (splitMode === "EACH_PAYS") {
    return "EACH_PAYS";
  }
  if (splitMode === "EQUAL" || splitMode === "CUSTOM") {
    return "TALANGI";
  }
  return "NONE";
}

function buildInitialTxFormState(
  editingTransaction: TransactionItem | null | undefined,
  defaults: TransactionModalDefaults | null | undefined,
  usableWallets: readonly WalletItem[],
  activeCoupleSpace: ActiveCoupleBrief | null
): TxFormState {
  const defaultW1 = usableWallets[0]?.id ?? "";
  const defaultW2 = usableWallets[1]?.id ?? defaultW1;
  const defaultPartnerWalletId = activeCoupleSpace?.partnerWallets[0]?.id ?? "";

  if (!editingTransaction) {
    const isPartnerDefault = Boolean(
      defaults?.counterpartyUserId &&
        activeCoupleSpace?.partnerId &&
        defaults.counterpartyUserId === activeCoupleSpace.partnerId
    );
    return {
      type: defaults?.type ?? "EXPENSE",
      amountInput: "",
      description: "",
      date: getTodayDateInput(),
      walletId: defaultW1,
      targetWalletId: defaultW2,
      categoryId: "",
      counterpartyName: defaults?.counterpartyName ?? "",
      counterpartyUserId: defaults?.counterpartyUserId ?? null,
      withPartnerDebt: isPartnerDefault,
      coupleMode: resolveDefaultCoupleMode(defaults, activeCoupleSpace),
      talangiSplitStyle: "EQUAL",
      customShareTouched: false,
      payerShareInput: "",
      partnerShareInput: "",
      partnerWalletId: defaultPartnerWalletId,
      receiptKey: null,
    };
  }

  const editCoupleMode = resolveEditCoupleMode(editingTransaction.splitMode);

  return {
    type: editingTransaction.type,
    amountInput: String(editingTransaction.amount),
    description: editingTransaction.description,
    date: formatDateInputValue(editingTransaction.date),
    walletId: editingTransaction.walletId ?? defaultW1,
    targetWalletId: editingTransaction.targetWalletId ?? defaultW2,
    categoryId: editingTransaction.categoryId ?? "",
    counterpartyName: editingTransaction.counterpartyName ?? "",
    counterpartyUserId: editingTransaction.counterpartyUserId ?? null,
    withPartnerDebt: Boolean(editingTransaction.counterpartyUserId),
    coupleMode: editCoupleMode,
    talangiSplitStyle:
      editingTransaction.splitMode === "CUSTOM" ? "CUSTOM" : "EQUAL",
    customShareTouched: editCoupleMode !== "NONE",
    payerShareInput:
      editingTransaction.payerShareAmount === null
        ? ""
        : String(editingTransaction.payerShareAmount),
    partnerShareInput:
      editingTransaction.partnerShareAmount === null
        ? ""
        : String(editingTransaction.partnerShareAmount),
    partnerWalletId:
      editingTransaction.partnerWalletId ?? defaultPartnerWalletId,
    receiptKey: editingTransaction.receiptKey ?? null,
  };
}

function ReceiptUploadField({
  receiptKey,
  uploading,
  onRemove,
  onUpload,
}: {
  onRemove: () => void;
  onUpload: (event: React.ChangeEvent<HTMLInputElement>) => void;
  receiptKey: string | null;
  uploading: boolean;
}) {
  return (
    <div className="space-y-2">
      <span className="block text-xs font-bold text-[#FAF8F4]">
        Foto bukti atau struk (opsional)
      </span>
      {receiptKey ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl border-2 border-[#111111] bg-[#161618] p-2">
          <div className="flex min-w-0 items-center gap-3">
            {/* biome-ignore lint/performance/noImgElement: Preview of user-uploaded receipt */}
            <img
              alt="Pratinjau foto bukti"
              className="h-12 w-12 shrink-0 rounded-lg border-2 border-[#111111] object-cover outline-1 -outline-offset-1 outline-white/10"
              height={48}
              src={getFileUrlFromKey(receiptKey)}
              width={48}
            />
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#8AE8A8]">
                Foto bukti siap disimpan
              </p>
              <p className="font-mono-code truncate text-[10px] text-[#A8A4B3]">
                {receiptKey.split("/").pop()}
              </p>
            </div>
          </div>
          <button
            aria-label="Hapus foto bukti"
            className="sticker-btn t-btn t-focus flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#E85D26] text-[#111111]"
            onClick={onRemove}
            type="button"
          >
            <Trash2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          </button>
        </div>
      ) : (
        <label className="sticker-btn t-btn flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#2E2D38] px-4 py-2.5 text-xs font-bold text-[#FAF8F4] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#FFD54F]">
          {uploading ? (
            <Spinner size={14} />
          ) : (
            <ImagePlus
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-[#FFD54F]"
            />
          )}
          <span>{uploading ? "Mengunggah..." : "Unggah Foto Bukti"}</span>
          <input
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="sr-only"
            data-testid="tx-receipt-input"
            disabled={uploading}
            onChange={onUpload}
            type="file"
          />
        </label>
      )}
    </div>
  );
}

function DebtCounterpartySection({
  type,
  editing,
  activeCoupleSpace,
  withPartnerDebt,
  counterpartyName,
  counterpartyUserId,
  onTogglePartner,
  onChangeCounterparty,
}: {
  activeCoupleSpace: ActiveCoupleBrief | null;
  counterpartyName: string;
  counterpartyUserId: string | null;
  editing: boolean;
  onChangeCounterparty: (val: string) => void;
  onTogglePartner: (checked: boolean) => void;
  type: TransactionTypeValue;
  withPartnerDebt: boolean;
}) {
  return (
    <div className="space-y-3 rounded-2xl border-2 border-[#111111] bg-[#161618] p-3.5">
      {activeCoupleSpace?.partnerId && !editing ? (
        <div className="uangku-switch">
          <Switch
            checked={withPartnerDebt}
            description={`Tautkan ke ${activeCoupleSpace.partnerName ?? "Pasangan"} dengan konfirmasi pelunasan dua arah`}
            label="Transaksi dengan Pasangan"
            onChange={(e) => onTogglePartner(e.target.checked)}
            placement="end"
          />
        </div>
      ) : null}

      {withPartnerDebt ? null : (
        <div>
          <label
            className="mb-1 block text-xs font-bold text-[#FAF8F4]"
            htmlFor="tx-counterparty"
          >
            Nama Kontak / Pihak
          </label>
          <input
            className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-base font-semibold text-[#111111] sm:text-sm"
            data-testid="tx-counterparty-input"
            id="tx-counterparty"
            onChange={(e) => onChangeCounterparty(e.target.value)}
            placeholder="Mis. Budi, Kakak, Toko Sebelah"
            required
            type="text"
            value={counterpartyName}
          />
          {counterpartyUserId ? (
            <p className="mt-1.5 text-[11px] font-semibold text-[#8AE8A8]">
              Terhubung ke akun teman. Mengubah nama akan melepas tautan akun.
            </p>
          ) : null}
        </div>
      )}

      {type === "RECEIVABLE" ? (
        <p className="text-[11px] text-[#FFD54F]">
          Piutang langsung mengurangi saldo dompet pemberi sekarang, dan
          bertambah kembali saat ditandai Lunas.
        </p>
      ) : null}
    </div>
  );
}

function WalletSelectSection({
  type,
  walletId,
  targetWalletId,
  walletOptions,
  onChangeWallet,
  onChangeTargetWallet,
}: {
  onChangeTargetWallet: (id: string) => void;
  onChangeWallet: (id: string) => void;
  targetWalletId: string;
  type: TransactionTypeValue;
  walletId: string;
  walletOptions: StickerSelectOption[];
}) {
  if (type === "DEBT") {
    return (
      <div className="rounded-2xl border-2 border-[#111111] bg-[#2D2640] px-3.5 py-2.5 text-xs font-medium text-[#E5DFFF]">
        Catat <strong>Hutang</strong> hanya saat kamu baru meminjam uang (belum
        mengubah saldo dompet). Untuk melunasi hutang yang sudah ada, gunakan
        tombol <strong>Tandai Sudah Bayar</strong> di halaman Transaksi atau
        Teman.
      </div>
    );
  }

  return (
    <div
      className={
        type === "TRANSFER" ? "grid grid-cols-1 gap-3.5 sm:grid-cols-2" : ""
      }
    >
      <div>
        <label
          className="mb-1 block text-xs font-bold text-[#FAF8F4]"
          htmlFor="tx-wallet"
        >
          {getWalletFieldLabel(type)}
        </label>
        <StickerSelect
          id="tx-wallet"
          onChange={onChangeWallet}
          options={walletOptions}
          placeholder="Pilih dompet"
          triggerTestId="tx-wallet-select"
          value={walletId}
        />
      </div>

      {type === "TRANSFER" ? (
        <div>
          <label
            className="mb-1 block text-xs font-bold text-[#FAF8F4]"
            htmlFor="tx-target-wallet"
          >
            Dompet Tujuan
          </label>
          <StickerSelect
            id="tx-target-wallet"
            onChange={onChangeTargetWallet}
            options={walletOptions}
            placeholder="Pilih dompet tujuan"
            triggerTestId="tx-target-wallet-select"
            value={targetWalletId}
          />
        </div>
      ) : null}
    </div>
  );
}

function useTransactionModalForm(params: {
  activeCoupleSpace: ActiveCoupleBrief | null;
  categories: readonly CategoryItem[];
  defaults: TransactionModalDefaults | null | undefined;
  editingTransaction: TransactionItem | null | undefined;
  open: boolean;
  usableWallets: readonly WalletItem[];
}) {
  const {
    activeCoupleSpace,
    categories,
    defaults,
    editingTransaction,
    open,
    usableWallets,
  } = params;

  const [form, setForm] = useState<TxFormState>(() =>
    buildInitialTxFormState(
      editingTransaction,
      defaults,
      usableWallets,
      activeCoupleSpace
    )
  );
  const [error, setError] = useState<string | null>(null);

  const filteredCategories = useMemo(() => {
    const kind = form.type === "INCOME" ? "INCOME" : "EXPENSE";
    return categories.filter((c) => c.kind === kind);
  }, [categories, form.type]);

  const latestInitRef = useRef({
    editingTransaction,
    defaults,
    usableWallets,
    activeCoupleSpace,
  });
  latestInitRef.current = {
    editingTransaction,
    defaults,
    usableWallets,
    activeCoupleSpace,
  };

  const sessionKey = open
    ? `${editingTransaction?.id ?? "new"}:${defaults?.type ?? ""}:${defaults?.coupleMode ?? ""}:${defaults?.enablePatungan ? "1" : "0"}:${defaults?.coupleSpaceId ?? ""}:${defaults?.counterpartyName ?? ""}:${defaults?.counterpartyUserId ?? ""}`
    : null;
  const lastSessionKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!sessionKey) {
      lastSessionKeyRef.current = null;
      return;
    }
    if (lastSessionKeyRef.current === sessionKey) {
      return;
    }
    lastSessionKeyRef.current = sessionKey;
    setError(null);
    const snap = latestInitRef.current;
    setForm(
      buildInitialTxFormState(
        snap.editingTransaction,
        snap.defaults,
        snap.usableWallets,
        snap.activeCoupleSpace
      )
    );
  }, [sessionKey]);

  const firstWalletId = usableWallets[0]?.id ?? "";
  const secondWalletId = usableWallets[1]?.id ?? firstWalletId;
  const firstPartnerWalletId = activeCoupleSpace?.partnerWallets[0]?.id ?? "";

  useEffect(() => {
    if (!open || editingTransaction) {
      return;
    }
    setForm((prev) => {
      const nextWalletId = prev.walletId || firstWalletId;
      const nextTargetId =
        prev.targetWalletId && prev.targetWalletId !== nextWalletId
          ? prev.targetWalletId
          : secondWalletId;
      const nextPartnerWalletId = prev.partnerWalletId || firstPartnerWalletId;
      if (
        nextWalletId === prev.walletId &&
        nextTargetId === prev.targetWalletId &&
        nextPartnerWalletId === prev.partnerWalletId
      ) {
        return prev;
      }
      return {
        ...prev,
        walletId: nextWalletId,
        targetWalletId: nextTargetId,
        partnerWalletId: nextPartnerWalletId,
      };
    });
  }, [
    open,
    editingTransaction,
    firstWalletId,
    secondWalletId,
    firstPartnerWalletId,
  ]);

  useEffect(() => {
    if (!open || editingTransaction) {
      return;
    }
    const needsCat = form.type === "EXPENSE" || form.type === "INCOME";
    if (needsCat && !filteredCategories.some((c) => c.id === form.categoryId)) {
      setForm((prev) => ({
        ...prev,
        categoryId: filteredCategories[0]?.id ?? "",
      }));
    }
  }, [
    open,
    editingTransaction,
    form.type,
    form.categoryId,
    filteredCategories,
  ]);

  const updateForm = <K extends keyof TxFormState>(
    key: K,
    value: TxFormState[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  return { error, filteredCategories, form, setError, setForm, updateForm };
}

export function TransactionModal({
  open,
  editingTransaction,
  defaults,
  wallets,
  categories,
  activeCoupleSpace,
  onClose,
  onSaved,
}: TransactionModalProps) {
  const usableWallets = useMemo(
    () => wallets.filter((w) => !w.isArchived),
    [wallets]
  );

  const walletOptions = useMemo<StickerSelectOption[]>(
    () =>
      usableWallets.map((w) => ({
        value: w.id,
        label: w.name,
        subtitle: formatIDR(w.balance),
        icon: <WalletIcon icon={w.icon} size="xs" type={w.type} />,
      })),
    [usableWallets]
  );

  const { error, filteredCategories, form, setError, setForm, updateForm } =
    useTransactionModalForm({
      activeCoupleSpace,
      categories,
      defaults,
      editingTransaction,
      open,
      usableWallets,
    });

  const categoryOptions = useMemo<StickerSelectOption[]>(
    () =>
      filteredCategories.map((c) => ({
        value: c.id,
        label: c.name,
        colorDot: c.color,
      })),
    [filteredCategories]
  );

  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const entered = useModalEntered(open);

  useEffect(() => {
    if (!open) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !submitting) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, submitting, onClose]);

  if (!open) {
    return null;
  }

  const parsedAmount = parseIntegerIDR(form.amountInput);
  const canUseCoupleSharing =
    form.type === "EXPENSE" &&
    Boolean(activeCoupleSpace?.id && activeCoupleSpace.partnerId) &&
    !editingTransaction;

  const { preview: splitPreview, error: splitError } = computeSplitPreview({
    enabled: canUseCoupleSharing,
    amount: parsedAmount,
    coupleMode: form.coupleMode,
    talangiSplitStyle: form.talangiSplitStyle,
    payerShareInput: form.payerShareInput,
    partnerShareInput: form.partnerShareInput,
  });

  function handleAmountInputChange(rawValue: string) {
    const nextAmount = parseIntegerIDR(rawValue);
    setForm((prev) => {
      if (prev.coupleMode === "EACH_PAYS" && !prev.customShareTouched) {
        const half = splitEqualIDR(nextAmount);
        return {
          ...prev,
          amountInput: rawValue,
          payerShareInput: nextAmount > 0 ? String(half.payerShareAmount) : "",
          partnerShareInput:
            nextAmount > 0 ? String(half.partnerShareAmount) : "",
        };
      }
      return { ...prev, amountInput: rawValue };
    });
  }

  function handleSelectCoupleMode(nextMode: CoupleModeChoice) {
    setForm((prev) => {
      const amount = parseIntegerIDR(prev.amountInput);
      if (nextMode === "EACH_PAYS") {
        const half = splitEqualIDR(amount);
        return {
          ...prev,
          coupleMode: "EACH_PAYS",
          customShareTouched: false,
          payerShareInput: amount > 0 ? String(half.payerShareAmount) : "",
          partnerShareInput: amount > 0 ? String(half.partnerShareAmount) : "",
          partnerWalletId:
            prev.partnerWalletId ||
            activeCoupleSpace?.partnerWallets[0]?.id ||
            "",
        };
      }
      return {
        ...prev,
        coupleMode: nextMode,
        customShareTouched: false,
      };
    });
  }

  function handleTalangiStyleChange(style: "EQUAL" | "CUSTOM") {
    setForm((prev) => {
      const amount = parseIntegerIDR(prev.amountInput);
      if (style === "CUSTOM" && amount > 0 && !prev.payerShareInput) {
        const half = splitEqualIDR(amount);
        return {
          ...prev,
          talangiSplitStyle: "CUSTOM",
          payerShareInput: String(half.payerShareAmount),
          partnerShareInput: String(half.partnerShareAmount),
        };
      }
      return { ...prev, talangiSplitStyle: style };
    });
  }

  function handlePayerShareChange(raw: string) {
    setForm((prev) => {
      if (prev.coupleMode === "EACH_PAYS") {
        const total = parseIntegerIDR(prev.amountInput);
        const payer = parseIntegerIDR(raw);
        return {
          ...prev,
          customShareTouched: true,
          payerShareInput: raw,
          partnerShareInput:
            total > 0
              ? String(Math.max(0, total - payer))
              : prev.partnerShareInput,
        };
      }
      return { ...prev, customShareTouched: true, payerShareInput: raw };
    });
  }

  function handlePartnerShareChange(raw: string) {
    setForm((prev) => {
      if (prev.coupleMode === "EACH_PAYS") {
        const total = parseIntegerIDR(prev.amountInput);
        const partner = parseIntegerIDR(raw);
        return {
          ...prev,
          customShareTouched: true,
          partnerShareInput: raw,
          payerShareInput:
            total > 0
              ? String(Math.max(0, total - partner))
              : prev.payerShareInput,
        };
      }
      return { ...prev, customShareTouched: true, partnerShareInput: raw };
    });
  }

  function handleResetHalfSplit() {
    const half = splitEqualIDR(parsedAmount);
    setForm((prev) => ({
      ...prev,
      customShareTouched: false,
      payerShareInput: parsedAmount > 0 ? String(half.payerShareAmount) : "",
      partnerShareInput:
        parsedAmount > 0 ? String(half.partnerShareAmount) : "",
    }));
  }

  async function handleReceiptUpload(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    setError(null);
    setUploading(true);
    try {
      const result = await uploadImageFile(file, "receipt");
      updateForm("receiptKey", result.key);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal mengunggah foto bukti."
      );
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const validationError = validateTransactionForm({
      amount: parsedAmount,
      description: form.description,
      type: form.type,
      walletId: form.walletId,
      targetWalletId: form.targetWalletId,
      counterpartyName: form.counterpartyName,
      withPartnerDebt: form.withPartnerDebt,
      splitError:
        canUseCoupleSharing && form.coupleMode !== "NONE" ? splitError : null,
    });
    if (validationError) {
      setError(validationError);
      return;
    }

    const payload = buildTransactionPayload({
      activeCoupleSpace,
      amount: parsedAmount,
      canUseCoupleSharing,
      categoryId: form.categoryId,
      counterpartyName: form.counterpartyName,
      counterpartyUserId: form.counterpartyUserId,
      coupleMode: form.coupleMode,
      date: form.date,
      description: form.description,
      partnerWalletId: form.partnerWalletId,
      receiptKey: form.receiptKey,
      selectedWallet: usableWallets.find((w) => w.id === form.walletId),
      splitPreview,
      talangiSplitStyle: form.talangiSplitStyle,
      targetWalletId: form.targetWalletId,
      type: form.type,
      walletId: form.walletId,
      withPartnerDebt: form.withPartnerDebt,
    });

    setSubmitting(true);
    try {
      const endpoint = editingTransaction
        ? `/api/transactions/${editingTransaction.id}`
        : "/api/transactions";
      await apiFetch(endpoint, {
        method: editingTransaction ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });
      dispatchUangkuRefresh({
        savedDates: [payload.date],
        savedCount: 1,
        source: "manual",
      });
      onSaved?.();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal menyimpan transaksi."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      aria-labelledby="transaction-modal-title"
      aria-modal="true"
      className={`t-modal-backdrop fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 ${entered ? "is-open" : ""}`}
      data-testid="transaction-modal"
      role="dialog"
    >
      <div
        className={`t-modal sticker-card-lg flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl bg-[#222226] ${entered ? "is-open" : ""}`}
      >
        <div className="bg-plum-dots flex items-center justify-between border-b-[2.5px] border-[#111111] px-5 py-4">
          <div>
            <h2
              className="font-display text-xl font-bold text-[#FAF8F4]"
              id="transaction-modal-title"
            >
              {editingTransaction ? "Edit Transaksi" : "Catat Transaksi Baru"}
            </h2>
            <p className="text-xs text-[#D0CCDC]">
              Masukkan nominal dalam Rupiah.
            </p>
          </div>
          <button
            aria-label="Tutup jendela transaksi"
            className="sticker-btn t-btn t-focus flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-[#111111]"
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" className="h-4 w-4 shrink-0" />
          </button>
        </div>

        <form
          className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-5"
          onSubmit={handleSubmit}
        >
          {editingTransaction ? null : (
            <div>
              <span className="mb-1.5 block text-xs font-bold text-[#D0CCDC]">
                Jenis Transaksi
              </span>
              <div className="flex flex-wrap gap-2">
                {TX_TYPE_OPTIONS.map((opt) => (
                  <button
                    aria-pressed={form.type === opt.value}
                    className={`sticker-btn t-btn t-focus min-h-9 rounded-full px-3.5 py-1.5 text-xs font-bold ${
                      form.type === opt.value
                        ? "bg-[#FFD54F] text-[#111111]"
                        : "bg-[#161618] text-[#FAF8F4]"
                    }`}
                    data-testid={`tx-type-${opt.value}`}
                    key={opt.value}
                    onClick={() => updateForm("type", opt.value)}
                    type="button"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label
                className="mb-1 block text-xs font-bold text-[#FAF8F4]"
                htmlFor="tx-amount"
              >
                Nominal (Rp)
              </label>
              <input
                className="w-full rounded-2xl border-[2.5px] border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-base font-extrabold text-[#111111] tabular-nums placeholder:text-[#787484] focus:ring-2 focus:ring-[#FFD54F] focus:outline-none"
                data-testid="tx-amount-input"
                id="tx-amount"
                inputMode="numeric"
                onChange={(e) => handleAmountInputChange(e.target.value)}
                placeholder="50000"
                required
                type="text"
                value={form.amountInput}
              />
              {parsedAmount > 0 ? (
                <p className="font-mono-code mt-1 text-[11px] font-semibold text-[#FFD54F]">
                  {formatIDR(parsedAmount)}
                </p>
              ) : null}
            </div>

            <div>
              <label
                className="mb-1 block text-xs font-bold text-[#FAF8F4]"
                htmlFor="tx-date"
              >
                Tanggal
              </label>
              <StickerDatePicker
                id="tx-date"
                onChange={(nextDate) => updateForm("date", nextDate)}
                testId="tx-date-input"
                value={form.date}
              />
            </div>
          </div>

          <div>
            <label
              className="mb-1 block text-xs font-bold text-[#FAF8F4]"
              htmlFor="tx-desc"
            >
              Deskripsi / Catatan
            </label>
            <input
              className="w-full rounded-2xl border-[2.5px] border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-base font-semibold text-[#111111] placeholder:text-[#787484] focus:ring-2 focus:ring-[#FFD54F] focus:outline-none sm:text-sm"
              data-testid="tx-description-input"
              id="tx-desc"
              onChange={(e) => updateForm("description", e.target.value)}
              placeholder="Mis. Makan siang bareng, Gaji bulanan, Kopi susu"
              required
              type="text"
              value={form.description}
            />
            {!editingTransaction &&
            form.type === "DEBT" &&
            REPAYMENT_DESCRIPTION_REGEX.test(form.description) ? (
              <div
                className="mt-2 rounded-xl border-2 border-[#111111] bg-[#FFD54F] px-3.5 py-2.5 text-xs leading-relaxed font-bold text-[#111111]"
                data-testid="tx-debt-repayment-warning"
                role="alert"
              >
                Perhatian: Menyimpan ini sebagai Hutang baru justru akan
                menambah hutangmu. Jika kamu ingin membayar hutang yang sudah
                tercatat, tutup jendela ini lalu tekan Tandai Sudah Bayar di
                halaman Transaksi atau Teman.
              </div>
            ) : null}
          </div>

          <WalletSelectSection
            onChangeTargetWallet={(val) => updateForm("targetWalletId", val)}
            onChangeWallet={(val) => updateForm("walletId", val)}
            targetWalletId={form.targetWalletId}
            type={form.type}
            walletId={form.walletId}
            walletOptions={walletOptions}
          />

          {form.type === "EXPENSE" || form.type === "INCOME" ? (
            <div>
              <label
                className="mb-1 block text-xs font-bold text-[#FAF8F4]"
                htmlFor="tx-category"
              >
                Kategori
              </label>
              <StickerSelect
                id="tx-category"
                onChange={(val) => updateForm("categoryId", val)}
                options={categoryOptions}
                placeholder="Pilih kategori"
                triggerTestId="tx-category-select"
                value={form.categoryId}
              />
            </div>
          ) : null}

          {form.type === "DEBT" || form.type === "RECEIVABLE" ? (
            <DebtCounterpartySection
              activeCoupleSpace={activeCoupleSpace}
              counterpartyName={form.counterpartyName}
              counterpartyUserId={form.counterpartyUserId}
              editing={Boolean(editingTransaction)}
              onChangeCounterparty={(val) =>
                setForm((prev) => ({
                  ...prev,
                  counterpartyName: val,
                  counterpartyUserId: null,
                }))
              }
              onTogglePartner={(checked) =>
                setForm((prev) => ({
                  ...prev,
                  withPartnerDebt: checked,
                  counterpartyUserId: checked
                    ? (activeCoupleSpace?.partnerId ?? null)
                    : null,
                }))
              }
              type={form.type}
              withPartnerDebt={form.withPartnerDebt}
            />
          ) : null}

          {canUseCoupleSharing && activeCoupleSpace ? (
            <CoupleSharingSection
              activeCoupleSpace={activeCoupleSpace}
              coupleMode={form.coupleMode}
              onChangePartnerShare={handlePartnerShareChange}
              onChangePartnerWallet={(val) =>
                updateForm("partnerWalletId", val)
              }
              onChangePayerShare={handlePayerShareChange}
              onChangeTalangiSplitStyle={handleTalangiStyleChange}
              onResetHalfSplit={handleResetHalfSplit}
              onSelectCoupleMode={handleSelectCoupleMode}
              parsedAmount={parsedAmount}
              partnerShareInput={form.partnerShareInput}
              partnerWalletId={form.partnerWalletId}
              payerShareInput={form.payerShareInput}
              splitError={splitError}
              splitPreview={splitPreview}
              talangiSplitStyle={form.talangiSplitStyle}
            />
          ) : null}

          <ReceiptUploadField
            onRemove={() => updateForm("receiptKey", null)}
            onUpload={handleReceiptUpload}
            receiptKey={form.receiptKey}
            uploading={uploading}
          />

          {error ? (
            <div
              className="rounded-xl border-2 border-[#111111] bg-[#E85D26] px-3.5 py-2.5 text-xs font-bold text-[#111111]"
              data-testid="tx-form-error"
              role="alert"
            >
              {error}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2.5 border-t border-white/10 pt-4">
            <button
              className="sticker-btn t-btn t-focus min-h-10 rounded-full bg-[#2E2D38] px-5 py-2.5 text-sm font-bold text-[#FAF8F4]"
              disabled={submitting}
              onClick={onClose}
              type="button"
            >
              Batal
            </button>
            <button
              className="sticker-btn t-btn t-focus inline-flex min-h-10 items-center gap-2 rounded-full bg-[#FFD54F] px-6 py-2.5 text-sm font-extrabold text-[#111111]"
              data-testid="tx-submit-btn"
              disabled={submitting || uploading}
              type="submit"
            >
              {submitting ? <Spinner size={14} /> : null}
              <span>
                {editingTransaction ? "Simpan Perubahan" : "Simpan Transaksi"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
