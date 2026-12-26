"use client";

import { ImagePlus, Trash2, Users, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import type { SplitModeValue, TransactionTypeValue } from "@/lib/accounting";
import { calculatePatunganSplit, formatIDR } from "@/lib/accounting";
import {
  apiFetch,
  dispatchUangkuRefresh,
  formatDateInputValue,
  getFileUrlFromKey,
  getTodayDateInput,
  parseIntegerIDR,
  uploadImageFile,
} from "./api";
import type { CategoryItem, TransactionItem, WalletItem } from "./types";

export interface TransactionModalDefaults {
  coupleSpaceId?: string | null;
  enablePatungan?: boolean;
  type?: TransactionTypeValue;
}

interface ActiveCoupleBrief {
  id: string;
  name: string;
  partnerId: string | null;
  partnerName: string | null;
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

function getWalletFieldLabel(type: TransactionTypeValue): string {
  if (type === "TRANSFER") {
    return "Dompet Asal";
  }
  if (type === "RECEIVABLE") {
    return "Dompet Pemberi Pinjaman";
  }
  return "Dompet";
}

function computeSplitPreview(
  enabled: boolean,
  amount: number,
  splitMode: SplitModeValue,
  payerShareInput: string,
  partnerShareInput: string
): {
  error: string | null;
  preview: { partnerShareAmount: number; payerShareAmount: number } | null;
} {
  if (!enabled || amount <= 0) {
    return { preview: null, error: null };
  }
  try {
    const preview = calculatePatunganSplit(
      amount,
      splitMode,
      splitMode === "CUSTOM" ? parseIntegerIDR(payerShareInput) : undefined,
      splitMode === "CUSTOM" ? parseIntegerIDR(partnerShareInput) : undefined
    );
    return { preview, error: null };
  } catch (err) {
    return {
      preview: null,
      error: err instanceof Error ? err.message : "Porsi tidak valid.",
    };
  }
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
    return "Nominal harus berupa bilangan bulat lebih dari Rp 0.";
  }
  if (!params.description.trim()) {
    return "Deskripsi transaksi wajib diisi.";
  }
  if (params.type !== "DEBT" && !params.walletId) {
    return "Silakan pilih Dompet terlebih dahulu.";
  }
  if (
    params.type === "TRANSFER" &&
    (!params.targetWalletId || params.targetWalletId === params.walletId)
  ) {
    return "Dompet asal dan Dompet tujuan harus berbeda.";
  }
  if (
    (params.type === "DEBT" || params.type === "RECEIVABLE") &&
    !params.withPartnerDebt &&
    !params.counterpartyName.trim()
  ) {
    return "Nama kontak/pihak wajib diisi untuk Hutang atau Piutang.";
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

function buildTransactionPayload(params: {
  activeCoupleSpace: ActiveCoupleBrief | null;
  amount: number;
  canUsePatungan: boolean;
  categoryId: string;
  counterpartyName: string;
  date: string;
  description: string;
  isPatungan: boolean;
  receiptKey: string | null;
  selectedWallet: WalletItem | undefined;
  splitMode: SplitModeValue;
  splitPreview: { partnerShareAmount: number; payerShareAmount: number } | null;
  targetWalletId: string;
  type: TransactionTypeValue;
  walletId: string;
  withPartnerDebt: boolean;
}): Record<string, unknown> {
  const {
    activeCoupleSpace,
    canUsePatungan,
    isPatungan,
    selectedWallet,
    splitPreview,
    type,
    withPartnerDebt,
  } = params;

  const patunganActive = canUsePatungan && isPatungan;
  const isPartnerObligation =
    (type === "DEBT" || type === "RECEIVABLE") &&
    withPartnerDebt &&
    Boolean(activeCoupleSpace?.partnerId);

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
    isCoupleShared: Boolean(
      patunganActive ||
        isPartnerObligation ||
        selectedWallet?.coupleSpaceId ||
        selectedWallet?.isSharedWithPartner
    ),
    coupleSpaceId:
      patunganActive || isPartnerObligation
        ? (activeCoupleSpace?.id ?? null)
        : (selectedWallet?.coupleSpaceId ?? null),
    splitMode: patunganActive ? params.splitMode : "NONE",
    payerShareAmount:
      patunganActive && splitPreview ? splitPreview.payerShareAmount : null,
    partnerShareAmount:
      patunganActive && splitPreview ? splitPreview.partnerShareAmount : null,
    counterpartyName: resolveCounterpartyName(
      type,
      isPartnerObligation,
      activeCoupleSpace?.partnerName,
      params.counterpartyName
    ),
    counterpartyUserId: isPartnerObligation
      ? (activeCoupleSpace?.partnerId ?? null)
      : null,
  };
}

function PatunganSplitSection({
  activeCoupleSpace,
  isPatungan,
  onTogglePatungan,
  splitMode,
  onChangeSplitMode,
  parsedAmount,
  payerShareInput,
  onChangePayerShare,
  partnerShareInput,
  onChangePartnerShare,
  splitPreview,
  splitError,
}: {
  activeCoupleSpace: ActiveCoupleBrief;
  isPatungan: boolean;
  onChangePartnerShare: (value: string) => void;
  onChangePayerShare: (value: string) => void;
  onChangeSplitMode: (mode: SplitModeValue) => void;
  onTogglePatungan: (checked: boolean) => void;
  parsedAmount: number;
  partnerShareInput: string;
  payerShareInput: string;
  splitError: string | null;
  splitMode: SplitModeValue;
  splitPreview: { partnerShareAmount: number; payerShareAmount: number } | null;
}) {
  return (
    <div className="bg-topo-navy space-y-3 rounded-2xl border-2 border-[#111111] p-4">
      <div className="uangku-switch">
        <Switch
          checked={isPatungan}
          data-testid="tx-patungan-toggle"
          description={`Bagi pengeluaran ini bersama ${activeCoupleSpace.partnerName ?? "Pasangan"} di ${activeCoupleSpace.name}`}
          label={
            <span className="inline-flex items-center gap-1.5 font-bold text-[#FFD54F]">
              <Users className="h-4 w-4" />
              Patungan (Ruang Pasangan)
            </span>
          }
          onChange={(e) => onTogglePatungan(e.target.checked)}
          placement="end"
        />
      </div>

      {isPatungan ? (
        <div className="space-y-3 border-t border-white/10 pt-3">
          <div className="flex gap-2">
            <button
              className={`sticker-btn flex-1 rounded-full px-3 py-1.5 text-xs font-bold ${
                splitMode === "EQUAL"
                  ? "bg-[#FFD54F] text-[#111111]"
                  : "bg-[#161618] text-[#FAF8F4]"
              }`}
              data-testid="tx-split-equal-btn"
              onClick={() => onChangeSplitMode("EQUAL")}
              type="button"
            >
              Bagi Rata 50/50
            </button>
            <button
              className={`sticker-btn flex-1 rounded-full px-3 py-1.5 text-xs font-bold ${
                splitMode === "CUSTOM"
                  ? "bg-[#FFD54F] text-[#111111]"
                  : "bg-[#161618] text-[#FAF8F4]"
              }`}
              data-testid="tx-split-custom-btn"
              onClick={() => {
                onChangeSplitMode("CUSTOM");
                if (parsedAmount > 0 && !payerShareInput) {
                  const half = Math.floor(parsedAmount / 2);
                  onChangePayerShare(String(parsedAmount - half));
                  onChangePartnerShare(String(half));
                }
              }}
              type="button"
            >
              Porsi Kustom
            </button>
          </div>

          {splitMode === "CUSTOM" ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  className="mb-1 block text-[11px] font-bold text-[#D0CCDC]"
                  htmlFor="tx-payer-share"
                >
                  Porsi Kamu (Rp)
                </label>
                <input
                  className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3 py-2 text-sm font-bold text-[#111111] tabular-nums"
                  data-testid="tx-payer-share-input"
                  id="tx-payer-share"
                  inputMode="numeric"
                  onChange={(e) => onChangePayerShare(e.target.value)}
                  type="text"
                  value={payerShareInput}
                />
              </div>
              <div>
                <label
                  className="mb-1 block text-[11px] font-bold text-[#D0CCDC]"
                  htmlFor="tx-partner-share"
                >
                  Porsi {activeCoupleSpace.partnerName ?? "Pasangan"} (Rp)
                </label>
                <input
                  className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3 py-2 text-sm font-bold text-[#111111] tabular-nums"
                  data-testid="tx-partner-share-input"
                  id="tx-partner-share"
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
                  Piutang ke {activeCoupleSpace.partnerName ?? "Pasangan"}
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
  date: string;
  description: string;
  isPatungan: boolean;
  partnerShareInput: string;
  payerShareInput: string;
  receiptKey: string | null;
  splitMode: SplitModeValue;
  targetWalletId: string;
  type: TransactionTypeValue;
  walletId: string;
  withPartnerDebt: boolean;
}

function buildInitialTxFormState(
  editingTransaction: TransactionItem | null | undefined,
  defaults: TransactionModalDefaults | null | undefined,
  usableWallets: readonly WalletItem[],
  activeCoupleSpace: ActiveCoupleBrief | null
): TxFormState {
  const defaultW1 = usableWallets[0]?.id ?? "";
  const defaultW2 = usableWallets[1]?.id ?? defaultW1;

  if (!editingTransaction) {
    return {
      type: defaults?.type ?? "EXPENSE",
      amountInput: "",
      description: "",
      date: getTodayDateInput(),
      walletId: defaultW1,
      targetWalletId: defaultW2,
      categoryId: "",
      counterpartyName: "",
      withPartnerDebt: false,
      isPatungan: Boolean(
        defaults?.enablePatungan && activeCoupleSpace?.partnerId
      ),
      splitMode: "EQUAL",
      payerShareInput: "",
      partnerShareInput: "",
      receiptKey: null,
    };
  }

  const hasSplit =
    editingTransaction.splitMode === "EQUAL" ||
    editingTransaction.splitMode === "CUSTOM";

  return {
    type: editingTransaction.type,
    amountInput: String(editingTransaction.amount),
    description: editingTransaction.description,
    date: formatDateInputValue(editingTransaction.date),
    walletId: editingTransaction.walletId ?? defaultW1,
    targetWalletId: editingTransaction.targetWalletId ?? defaultW2,
    categoryId: editingTransaction.categoryId ?? "",
    counterpartyName: editingTransaction.counterpartyName ?? "",
    withPartnerDebt: Boolean(editingTransaction.counterpartyUserId),
    isPatungan: hasSplit,
    splitMode: hasSplit ? (editingTransaction.splitMode ?? "EQUAL") : "EQUAL",
    payerShareInput:
      editingTransaction.payerShareAmount === null
        ? ""
        : String(editingTransaction.payerShareAmount),
    partnerShareInput:
      editingTransaction.partnerShareAmount === null
        ? ""
        : String(editingTransaction.partnerShareAmount),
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
        Lampiran Bukti / Foto Struk (Opsional)
      </span>
      {receiptKey ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border-2 border-[#111111] bg-[#161618] p-2.5">
          <div className="flex items-center gap-3">
            {/* biome-ignore lint/performance/noImgElement: Preview of user-uploaded receipt */}
            <img
              alt="Pratinjau Lampiran Bukti"
              className="h-12 w-12 rounded-lg border-2 border-[#111111] object-cover"
              height={48}
              src={getFileUrlFromKey(receiptKey)}
              width={48}
            />
            <div>
              <p className="text-xs font-bold text-[#8AE8A8]">
                Lampiran Bukti siap disimpan
              </p>
              <p className="font-mono-code text-[10px] text-[#A8A4B3]">
                {receiptKey.split("/").pop()}
              </p>
            </div>
          </div>
          <button
            aria-label="Hapus Lampiran Bukti"
            className="sticker-btn flex h-8 w-8 items-center justify-center rounded-full bg-[#E85D26] text-[#111111]"
            onClick={onRemove}
            type="button"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <label className="sticker-btn flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#2E2D38] px-4 py-2.5 text-xs font-bold text-[#FAF8F4]">
          {uploading ? (
            <Spinner size={14} />
          ) : (
            <ImagePlus className="h-4 w-4 text-[#FFD54F]" />
          )}
          <span>
            {uploading
              ? "Mengunggah gambar..."
              : "Unggah Foto Struk / Bukti (Opsional)"}
          </span>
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
  onTogglePartner,
  onChangeCounterparty,
}: {
  activeCoupleSpace: ActiveCoupleBrief | null;
  counterpartyName: string;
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
            description={`Tautkan ke pasangan (${activeCoupleSpace.partnerName ?? "Pasangan"}) dengan Konfirmasi Pelunasan dua arah`}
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
            className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3.5 py-2 text-sm font-semibold text-[#111111]"
            data-testid="tx-counterparty-input"
            id="tx-counterparty"
            onChange={(e) => onChangeCounterparty(e.target.value)}
            placeholder="Mis. Budi, Kakak, Toko Sebelah"
            required
            type="text"
            value={counterpartyName}
          />
        </div>
      )}

      {type === "RECEIVABLE" ? (
        <p className="text-[11px] text-[#FFD54F]">
          Piutang langsung mengurangi saldo Dompet pemberi sekarang, dan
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
  usableWallets,
  onChangeWallet,
  onChangeTargetWallet,
}: {
  onChangeTargetWallet: (id: string) => void;
  onChangeWallet: (id: string) => void;
  targetWalletId: string;
  type: TransactionTypeValue;
  usableWallets: readonly WalletItem[];
  walletId: string;
}) {
  if (type === "DEBT") {
    return (
      <div className="rounded-2xl border-2 border-[#111111] bg-[#2D2640] px-3.5 py-2.5 text-xs font-medium text-[#E5DFFF]">
        Catat <strong>Hutang</strong> tidak langsung mengubah saldo Dompet saat
        ini. Saldo Dompet baru berkurang ketika kamu menandainya{" "}
        <strong>Lunas</strong>.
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
        <select
          className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-sm font-bold text-[#111111]"
          data-testid="tx-wallet-select"
          id="tx-wallet"
          onChange={(e) => onChangeWallet(e.target.value)}
          value={walletId}
        >
          {usableWallets.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name} ({formatIDR(w.balance)})
            </option>
          ))}
        </select>
      </div>

      {type === "TRANSFER" ? (
        <div>
          <label
            className="mb-1 block text-xs font-bold text-[#FAF8F4]"
            htmlFor="tx-target-wallet"
          >
            Dompet Tujuan
          </label>
          <select
            className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-sm font-bold text-[#111111]"
            data-testid="tx-target-wallet-select"
            id="tx-target-wallet"
            onChange={(e) => onChangeTargetWallet(e.target.value)}
            value={targetWalletId}
          >
            {usableWallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} ({formatIDR(w.balance)})
              </option>
            ))}
          </select>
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
    ? `${editingTransaction?.id ?? "new"}:${defaults?.type ?? ""}:${defaults?.enablePatungan ? "1" : "0"}:${defaults?.coupleSpaceId ?? ""}`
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
      if (
        nextWalletId === prev.walletId &&
        nextTargetId === prev.targetWalletId
      ) {
        return prev;
      }
      return {
        ...prev,
        walletId: nextWalletId,
        targetWalletId: nextTargetId,
      };
    });
  }, [open, editingTransaction, firstWalletId, secondWalletId]);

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

  return { error, filteredCategories, form, setError, updateForm };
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

  const { error, filteredCategories, form, setError, updateForm } =
    useTransactionModalForm({
      activeCoupleSpace,
      categories,
      defaults,
      editingTransaction,
      open,
      usableWallets,
    });

  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!open) {
    return null;
  }

  const parsedAmount = parseIntegerIDR(form.amountInput);
  const canUsePatungan =
    form.type === "EXPENSE" &&
    Boolean(activeCoupleSpace?.id && activeCoupleSpace.partnerId) &&
    !editingTransaction;

  const { preview: splitPreview, error: splitError } = computeSplitPreview(
    canUsePatungan && form.isPatungan,
    parsedAmount,
    form.splitMode,
    form.payerShareInput,
    form.partnerShareInput
  );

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
        err instanceof Error ? err.message : "Gagal mengunggah Lampiran Bukti."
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
      splitError: canUsePatungan && form.isPatungan ? splitError : null,
    });
    if (validationError) {
      setError(validationError);
      return;
    }

    const payload = buildTransactionPayload({
      activeCoupleSpace,
      amount: parsedAmount,
      canUsePatungan,
      categoryId: form.categoryId,
      counterpartyName: form.counterpartyName,
      date: form.date,
      description: form.description,
      isPatungan: form.isPatungan,
      receiptKey: form.receiptKey,
      selectedWallet: usableWallets.find((w) => w.id === form.walletId),
      splitMode: form.splitMode,
      splitPreview,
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
      dispatchUangkuRefresh();
      onSaved?.();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal menyimpan Transaksi."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4"
      data-testid="transaction-modal"
      role="dialog"
    >
      <div className="sticker-card-lg flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl bg-[#222226]">
        <div className="bg-plum-dots flex items-center justify-between border-b-[2.5px] border-[#111111] px-5 py-4">
          <div>
            <h2 className="font-display text-xl font-bold text-[#FAF8F4]">
              {editingTransaction ? "Edit Transaksi" : "Catat Transaksi Baru"}
            </h2>
            <p className="text-xs text-[#D0CCDC]">
              Semua nominal dalam Rupiah (IDR) bilangan bulat tanpa desimal.
            </p>
          </div>
          <button
            aria-label="Tutup modal transaksi"
            className="sticker-btn flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#111111]"
            onClick={onClose}
            type="button"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          className="flex-1 space-y-4 overflow-y-auto p-5"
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
                    className={`sticker-btn rounded-full px-3.5 py-1.5 text-xs font-bold ${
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
                className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-base font-extrabold text-[#111111] tabular-nums placeholder:text-[#787484] focus:ring-2 focus:ring-[#FFD54F] focus:outline-none"
                data-testid="tx-amount-input"
                id="tx-amount"
                inputMode="numeric"
                onChange={(e) => updateForm("amountInput", e.target.value)}
                placeholder="Contoh: 50000"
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
              <input
                className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-sm font-bold text-[#111111] focus:ring-2 focus:ring-[#FFD54F] focus:outline-none"
                data-testid="tx-date-input"
                id="tx-date"
                onChange={(e) => updateForm("date", e.target.value)}
                required
                type="date"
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
              className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-sm font-semibold text-[#111111] placeholder:text-[#787484] focus:ring-2 focus:ring-[#FFD54F] focus:outline-none"
              data-testid="tx-description-input"
              id="tx-desc"
              onChange={(e) => updateForm("description", e.target.value)}
              placeholder="Mis. Makan siang bareng, Gaji bulanan, Kopi susu"
              required
              type="text"
              value={form.description}
            />
          </div>

          <WalletSelectSection
            onChangeTargetWallet={(val) => updateForm("targetWalletId", val)}
            onChangeWallet={(val) => updateForm("walletId", val)}
            targetWalletId={form.targetWalletId}
            type={form.type}
            usableWallets={usableWallets}
            walletId={form.walletId}
          />

          {form.type === "EXPENSE" || form.type === "INCOME" ? (
            <div>
              <label
                className="mb-1 block text-xs font-bold text-[#FAF8F4]"
                htmlFor="tx-category"
              >
                Kategori
              </label>
              <select
                className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-sm font-bold text-[#111111]"
                data-testid="tx-category-select"
                id="tx-category"
                onChange={(e) => updateForm("categoryId", e.target.value)}
                value={form.categoryId}
              >
                {filteredCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {form.type === "DEBT" || form.type === "RECEIVABLE" ? (
            <DebtCounterpartySection
              activeCoupleSpace={activeCoupleSpace}
              counterpartyName={form.counterpartyName}
              editing={Boolean(editingTransaction)}
              onChangeCounterparty={(val) =>
                updateForm("counterpartyName", val)
              }
              onTogglePartner={(checked) =>
                updateForm("withPartnerDebt", checked)
              }
              type={form.type}
              withPartnerDebt={form.withPartnerDebt}
            />
          ) : null}

          {canUsePatungan && activeCoupleSpace ? (
            <PatunganSplitSection
              activeCoupleSpace={activeCoupleSpace}
              isPatungan={form.isPatungan}
              onChangePartnerShare={(val) =>
                updateForm("partnerShareInput", val)
              }
              onChangePayerShare={(val) => updateForm("payerShareInput", val)}
              onChangeSplitMode={(val) => updateForm("splitMode", val)}
              onTogglePatungan={(val) => updateForm("isPatungan", val)}
              parsedAmount={parsedAmount}
              partnerShareInput={form.partnerShareInput}
              payerShareInput={form.payerShareInput}
              splitError={splitError}
              splitMode={form.splitMode}
              splitPreview={splitPreview}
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
            >
              {error}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2.5 border-t border-white/10 pt-4">
            <button
              className="sticker-btn rounded-full bg-[#2E2D38] px-5 py-2.5 text-sm font-bold text-[#FAF8F4]"
              disabled={submitting}
              onClick={onClose}
              type="button"
            >
              Batal
            </button>
            <button
              className="sticker-btn inline-flex items-center gap-2 rounded-full bg-[#FFD54F] px-6 py-2.5 text-sm font-extrabold text-[#111111]"
              data-testid="tx-submit-btn"
              disabled={submitting || uploading}
              type="submit"
            >
              {submitting ? <Spinner size={14} /> : null}
              {editingTransaction ? "Simpan Perubahan" : "Simpan Transaksi"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
