"use client";

import { CalendarClock, Pencil, Plus, Repeat, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/shimmer-loader";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { formatIDR } from "@/lib/accounting";
import {
  apiFetch,
  dispatchUangkuRefresh,
  getTodayDateInput,
  parseIntegerIDR,
  useModalEntered,
  useUangkuRefresh,
} from "./api";
import { StickerDatePicker } from "./sticker-date-picker";
import type { StickerSelectOption } from "./sticker-select";
import { StickerSelect } from "./sticker-select";
import { TRANSACTION_TYPE_META } from "./stickers";
import type {
  CategoryItem,
  RecurringFrequency,
  RecurringTransactionItem,
  WalletItem,
} from "./types";
import { WalletIcon } from "./wallet-icons";

type RecurringTxType = "EXPENSE" | "INCOME" | "TRANSFER";

const FREQUENCY_LABELS: Record<RecurringFrequency, string> = {
  DAILY: "Harian",
  WEEKLY: "Mingguan",
  MONTHLY: "Bulanan",
};

const FREQUENCY_BADGE_CLASS: Record<RecurringFrequency, string> = {
  DAILY: "bg-[#8AE8A8] text-[#111111]",
  WEEKLY: "bg-[#C4B5FD] text-[#111111]",
  MONTHLY: "bg-[#FFD54F] text-[#111111]",
};

const WEEKDAY_OPTIONS: StickerSelectOption[] = [
  { value: "1", label: "Senin" },
  { value: "2", label: "Selasa" },
  { value: "3", label: "Rabu" },
  { value: "4", label: "Kamis" },
  { value: "5", label: "Jumat" },
  { value: "6", label: "Sabtu" },
  { value: "0", label: "Minggu" },
];

const FREQUENCY_OPTIONS: StickerSelectOption[] = [
  { value: "DAILY", label: "Harian", subtitle: "Berulang setiap hari" },
  {
    value: "WEEKLY",
    label: "Mingguan",
    subtitle: "Berulang pada hari pilihan",
  },
  {
    value: "MONTHLY",
    label: "Bulanan",
    subtitle: "Berulang pada tanggal pilihan",
  },
];

const DAY_OF_MONTH_OPTIONS: StickerSelectOption[] = Array.from(
  { length: 31 },
  (_, idx) => {
    const day = idx + 1;
    return {
      value: String(day),
      label: `Tanggal ${day}`,
      subtitle:
        day >= 29 ? "Menyesuaikan akhir bulan jika lebih pendek" : undefined,
    };
  }
);

const MONTHS_SHORT_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

const ISO_YMD_REGEX = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})$/u;

function formatYmdShortID(ymd: string): string {
  const match = ISO_YMD_REGEX.exec(ymd.trim());
  if (!match) {
    return ymd;
  }
  const year = match.groups?.year ?? "";
  const monthIdx = Number.parseInt(match.groups?.month ?? "1", 10) - 1;
  const day = match.groups?.day ?? "01";
  const monthLabel = MONTHS_SHORT_ID[monthIdx] ?? "";
  return `${day} ${monthLabel} ${year}`;
}

function getDayFromYmd(ymd: string): string {
  const match = ISO_YMD_REGEX.exec(ymd.trim());
  if (!match) {
    return "1";
  }
  const day = Number.parseInt(match.groups?.day ?? "1", 10);
  if (!Number.isFinite(day) || day < 1 || day > 31) {
    return "1";
  }
  return String(day);
}

function getWeekdayFromYmd(ymd: string): string {
  const match = ISO_YMD_REGEX.exec(ymd.trim());
  if (!match) {
    return "1";
  }
  const year = Number.parseInt(match.groups?.year ?? "2026", 10);
  const month = Number.parseInt(match.groups?.month ?? "1", 10);
  const day = Number.parseInt(match.groups?.day ?? "1", 10);
  const utc = new Date(Date.UTC(year, month - 1, day, 12));
  return String(utc.getUTCDay());
}

interface RecurringFormState {
  amountInput: string;
  categoryId: string;
  dayOfMonth: string;
  dayOfWeek: string;
  description: string;
  frequency: RecurringFrequency;
  startDate: string;
  targetWalletId: string;
  type: RecurringTxType;
  walletId: string;
}

function buildInitialFormState(
  target: RecurringTransactionItem | null,
  availableWallets: readonly WalletItem[]
): RecurringFormState {
  const fallbackWalletId = availableWallets[0]?.id ?? "";
  const fallbackTargetWalletId = availableWallets[1]?.id ?? "";
  const today = getTodayDateInput();

  if (!target) {
    return {
      type: "EXPENSE",
      description: "",
      amountInput: "",
      frequency: "MONTHLY",
      dayOfMonth: getDayFromYmd(today),
      dayOfWeek: getWeekdayFromYmd(today),
      walletId: fallbackWalletId,
      targetWalletId: fallbackTargetWalletId,
      categoryId: "",
      startDate: today,
    };
  }

  const normalizedType: RecurringTxType =
    target.type === "INCOME" || target.type === "TRANSFER"
      ? target.type
      : "EXPENSE";
  const nextDate = target.nextRunDate || today;

  return {
    type: normalizedType,
    description: target.description,
    amountInput: String(target.amount),
    frequency: target.frequency,
    dayOfMonth: target.dayOfMonth
      ? String(target.dayOfMonth)
      : getDayFromYmd(nextDate),
    dayOfWeek:
      target.dayOfWeek === null
        ? getWeekdayFromYmd(nextDate)
        : String(target.dayOfWeek),
    walletId: target.walletId ?? fallbackWalletId,
    targetWalletId: target.targetWalletId ?? fallbackTargetWalletId,
    categoryId: target.categoryId ?? "",
    startDate: nextDate,
  };
}

function validateAndBuildRecurringPayload(params: {
  amount: number;
  categoryId: string;
  dayOfMonth: string;
  dayOfWeek: string;
  description: string;
  frequency: RecurringFrequency;
  targetWalletId: string;
  type: RecurringTxType;
  walletId: string;
}):
  | { error: string; payload: null }
  | {
      error: null;
      payload: {
        amount: number;
        categoryId: string | null;
        dayOfMonth: number | null;
        dayOfWeek: number | null;
        description: string;
        frequency: RecurringFrequency;
        targetWalletId: string | null;
        type: RecurringTxType;
        walletId: string;
      };
    } {
  const trimmedDesc = params.description.trim();
  if (!trimmedDesc) {
    return {
      error: "Nama atau keterangan transaksi wajib diisi.",
      payload: null,
    };
  }
  if (params.amount <= 0) {
    return { error: "Nominal harus lebih dari Rp 0.", payload: null };
  }
  if (!params.walletId) {
    return { error: "Pilih dompet terlebih dahulu.", payload: null };
  }
  if (
    params.type === "TRANSFER" &&
    (!params.targetWalletId || params.targetWalletId === params.walletId)
  ) {
    return { error: "Pilih dompet tujuan yang berbeda.", payload: null };
  }

  return {
    error: null,
    payload: {
      type: params.type,
      description: trimmedDesc,
      amount: params.amount,
      walletId: params.walletId,
      targetWalletId: params.type === "TRANSFER" ? params.targetWalletId : null,
      categoryId: params.type === "TRANSFER" ? null : params.categoryId || null,
      frequency: params.frequency,
      dayOfMonth:
        params.frequency === "MONTHLY"
          ? Number.parseInt(params.dayOfMonth, 10)
          : null,
      dayOfWeek:
        params.frequency === "WEEKLY"
          ? Number.parseInt(params.dayOfWeek, 10)
          : null,
    },
  };
}

function RecurringFormModal({
  open,
  editingItem,
  wallets,
  categories,
  onClose,
  onSaved,
}: {
  categories: readonly CategoryItem[];
  editingItem: RecurringTransactionItem | null;
  onClose: () => void;
  onSaved: () => void;
  open: boolean;
  wallets: readonly WalletItem[];
}) {
  const usableWallets = useMemo(
    () => wallets.filter((w) => !w.isArchived),
    [wallets]
  );

  const [type, setType] = useState<RecurringTxType>("EXPENSE");
  const [description, setDescription] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [frequency, setFrequency] = useState<RecurringFrequency>("MONTHLY");
  const [dayOfMonth, setDayOfMonth] = useState("1");
  const [dayOfWeek, setDayOfWeek] = useState("1");
  const [walletId, setWalletId] = useState("");
  const [targetWalletId, setTargetWalletId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [startDate, setStartDate] = useState(getTodayDateInput);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sessionKey = open ? (editingItem?.id ?? "new") : null;
  const lastSessionRef = useRef<string | null>(null);
  const editingRef = useRef(editingItem);
  editingRef.current = editingItem;
  const usableWalletsRef = useRef(usableWallets);
  usableWalletsRef.current = usableWallets;

  useEffect(() => {
    if (!sessionKey) {
      lastSessionRef.current = null;
      return;
    }
    if (lastSessionRef.current === sessionKey) {
      return;
    }
    lastSessionRef.current = sessionKey;
    setError(null);

    const initial = buildInitialFormState(
      editingRef.current,
      usableWalletsRef.current
    );
    setType(initial.type);
    setDescription(initial.description);
    setAmountInput(initial.amountInput);
    setFrequency(initial.frequency);
    setDayOfMonth(initial.dayOfMonth);
    setDayOfWeek(initial.dayOfWeek);
    setWalletId(initial.walletId);
    setTargetWalletId(initial.targetWalletId);
    setCategoryId(initial.categoryId);
    setStartDate(initial.startDate);
  }, [sessionKey]);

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

  const entered = useModalEntered(open);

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

  const targetWalletOptions = useMemo<StickerSelectOption[]>(
    () => walletOptions.filter((opt) => opt.value !== walletId),
    [walletOptions, walletId]
  );

  const categoryOptions = useMemo<StickerSelectOption[]>(() => {
    const kind = type === "INCOME" ? "INCOME" : "EXPENSE";
    return [
      { value: "", label: "Tanpa kategori" },
      ...categories
        .filter((c) => c.kind === kind)
        .map((c) => ({
          value: c.id,
          label: c.name,
          colorDot: c.color,
        })),
    ];
  }, [categories, type]);

  useEffect(() => {
    if (type !== "TRANSFER") {
      return;
    }
    if (!targetWalletId || targetWalletId === walletId) {
      const alt = usableWallets.find((w) => w.id !== walletId);
      setTargetWalletId(alt?.id ?? "");
    }
  }, [type, walletId, targetWalletId, usableWallets]);

  if (!open) {
    return null;
  }

  const parsedAmount = parseIntegerIDR(amountInput);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const validation = validateAndBuildRecurringPayload({
      type,
      description,
      amount: parsedAmount,
      walletId,
      targetWalletId,
      categoryId,
      frequency,
      dayOfMonth,
      dayOfWeek,
    });
    if (validation.error || !validation.payload) {
      setError(validation.error);
      return;
    }

    setSubmitting(true);
    try {
      if (editingItem) {
        await apiFetch(`/api/recurring/${encodeURIComponent(editingItem.id)}`, {
          method: "PATCH",
          body: JSON.stringify({
            ...validation.payload,
            nextRunDate: startDate,
          }),
        });
      } else {
        await apiFetch("/api/recurring", {
          method: "POST",
          body: JSON.stringify({
            ...validation.payload,
            startDate,
            isActive: true,
          }),
        });
      }
      dispatchUangkuRefresh();
      onSaved();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal menyimpan jadwal transaksi berulang."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      aria-labelledby="recurring-modal-title"
      aria-modal="true"
      className={`t-modal-backdrop fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 ${entered ? "is-open" : ""}`}
      data-testid="recurring-modal"
      role="dialog"
    >
      <button
        aria-label="Tutup jendela transaksi berulang"
        className="fixed inset-0 cursor-default bg-transparent"
        disabled={submitting}
        onClick={onClose}
        tabIndex={-1}
        type="button"
      />
      <div
        className={`t-modal sticker-card-lg relative z-10 flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-[#222226] ${entered ? "is-open" : ""}`}
      >
        <div className="bg-plum-dots flex items-center justify-between gap-3 border-b-[2.5px] border-[#111111] px-5 py-4">
          <div className="min-w-0">
            <h2
              className="font-display text-xl font-bold text-white"
              id="recurring-modal-title"
            >
              {editingItem
                ? "Edit Transaksi Berulang"
                : "Tambah Transaksi Berulang"}
            </h2>
            <p className="text-xs text-[#D0CCDC]">
              Dicatat otomatis sesuai jadwal tanpa perlu input ulang.
            </p>
          </div>
          <button
            aria-label="Tutup jendela transaksi berulang"
            className="sticker-btn t-btn t-focus flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white text-[#111111]"
            disabled={submitting}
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
          {/* Jenis */}
          <fieldset className="space-y-1.5">
            <legend className="text-xs font-bold text-[#FAF8F4]">
              Jenis Transaksi
            </legend>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "EXPENSE", label: "Pengeluaran", bg: "bg-[#E85D26]" },
                  { id: "INCOME", label: "Pemasukan", bg: "bg-[#8AE8A8]" },
                  { id: "TRANSFER", label: "Transfer", bg: "bg-[#C4B5FD]" },
                ] as const
              ).map((option) => {
                const active = type === option.id;
                return (
                  <button
                    aria-pressed={active}
                    className={`sticker-btn t-btn t-focus min-h-10 cursor-pointer rounded-2xl px-3 py-2 text-xs font-extrabold ${
                      active
                        ? `${option.bg} text-[#111111]`
                        : "bg-[#161618] text-[#FAF8F4] hover:bg-[#2B2B34]"
                    }`}
                    data-testid={`recurring-type-${option.id}`}
                    key={option.id}
                    onClick={() => {
                      setType(option.id);
                      setCategoryId("");
                    }}
                    type="button"
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Keterangan */}
          <div>
            <label
              className="mb-1.5 block text-xs font-bold text-[#FAF8F4]"
              htmlFor="recurring-description"
            >
              Keterangan
            </label>
            <input
              className="t-focus w-full rounded-2xl border-[2.5px] border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-base font-bold text-[#111111] placeholder:text-[#787484] sm:text-sm"
              data-testid="recurring-description-input"
              id="recurring-description"
              maxLength={120}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Contoh: Gaji Bulanan, Listrik PLN, Sewa Kos"
              required
              type="text"
              value={description}
            />
          </div>

          {/* Nominal */}
          <div>
            <label
              className="mb-1.5 block text-xs font-bold text-[#FAF8F4]"
              htmlFor="recurring-amount"
            >
              Nominal (Rp)
            </label>
            <input
              className="t-focus font-display w-full rounded-2xl border-[2.5px] border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-base font-bold text-[#111111] tabular-nums placeholder:text-[#787484] sm:text-sm"
              data-testid="recurring-amount-input"
              id="recurring-amount"
              inputMode="numeric"
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="0"
              required
              type="text"
              value={amountInput}
            />
            {parsedAmount > 0 ? (
              <p className="mt-1 text-[11px] font-semibold text-[#FFD54F] tabular-nums">
                {formatIDR(parsedAmount)}
              </p>
            ) : null}
          </div>

          {/* Frekuensi & Jadwal */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <StickerSelect
                id="recurring-frequency"
                label="Frekuensi"
                onChange={(val) => setFrequency(val as RecurringFrequency)}
                options={FREQUENCY_OPTIONS}
                triggerTestId="recurring-frequency-select"
                value={frequency}
              />
            </div>

            {frequency === "MONTHLY" ? (
              <div>
                <StickerSelect
                  id="recurring-day-of-month"
                  label="Tanggal Setiap Bulan"
                  onChange={setDayOfMonth}
                  options={DAY_OF_MONTH_OPTIONS}
                  triggerTestId="recurring-day-of-month-select"
                  value={dayOfMonth}
                />
              </div>
            ) : null}

            {frequency === "WEEKLY" ? (
              <div>
                <StickerSelect
                  id="recurring-day-of-week"
                  label="Hari Setiap Minggu"
                  onChange={setDayOfWeek}
                  options={WEEKDAY_OPTIONS}
                  triggerTestId="recurring-day-of-week-select"
                  value={dayOfWeek}
                />
              </div>
            ) : null}

            {frequency === "DAILY" ? (
              <div className="flex items-end">
                <p className="w-full rounded-2xl border-2 border-[#111111] bg-[#161618] px-3.5 py-2.5 text-xs font-semibold text-[#C8C3D6]">
                  Berjalan otomatis setiap hari.
                </p>
              </div>
            ) : null}
          </div>

          {/* Dompet & Kategori */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <StickerSelect
                id="recurring-wallet"
                label={type === "TRANSFER" ? "Dari Dompet" : "Dompet"}
                onChange={setWalletId}
                options={walletOptions}
                placeholder="Pilih dompet"
                triggerTestId="recurring-wallet-select"
                value={walletId}
              />
            </div>

            {type === "TRANSFER" ? (
              <div>
                <StickerSelect
                  id="recurring-target-wallet"
                  label="Ke Dompet Tujuan"
                  onChange={setTargetWalletId}
                  options={targetWalletOptions}
                  placeholder="Pilih dompet tujuan"
                  triggerTestId="recurring-target-wallet-select"
                  value={targetWalletId}
                />
              </div>
            ) : (
              <div>
                <StickerSelect
                  id="recurring-category"
                  label="Kategori (opsional)"
                  onChange={setCategoryId}
                  options={categoryOptions}
                  placeholder="Tanpa kategori"
                  triggerTestId="recurring-category-select"
                  value={categoryId}
                />
              </div>
            )}
          </div>

          {/* Mulai Tanggal */}
          <div>
            <StickerDatePicker
              id="recurring-start-date"
              label={editingItem ? "Tanggal Berikutnya" : "Mulai Tanggal"}
              onChange={(val) => {
                setStartDate(val);
                if (!editingItem && frequency === "MONTHLY") {
                  setDayOfMonth(getDayFromYmd(val));
                }
                if (!editingItem && frequency === "WEEKLY") {
                  setDayOfWeek(getWeekdayFromYmd(val));
                }
              }}
              testId="recurring-start-date"
              value={startDate}
            />
          </div>

          {error ? (
            <div
              className="rounded-xl border-2 border-[#111111] bg-[#E85D26] px-3.5 py-2.5 text-xs font-bold text-[#111111]"
              role="alert"
            >
              {error}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-white/10 pt-3">
            <button
              className="sticker-btn t-btn t-focus min-h-10 cursor-pointer rounded-full bg-[#2E2D38] px-4 py-2 text-xs font-bold text-[#FAF8F4]"
              disabled={submitting}
              onClick={onClose}
              type="button"
            >
              Batal
            </button>
            <button
              className="sticker-btn t-btn t-focus inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#FFD54F] px-5 py-2 text-xs font-extrabold text-[#111111]"
              data-testid="recurring-submit-btn"
              disabled={submitting || usableWallets.length === 0}
              type="submit"
            >
              {submitting ? <Spinner size={14} /> : null}
              <span>{editingItem ? "Simpan Perubahan" : "Simpan Jadwal"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function RecurringListRow({
  item,
  toggling,
  deleting,
  onToggle,
  onEdit,
  onDelete,
}: {
  deleting: boolean;
  item: RecurringTransactionItem;
  onDelete: (item: RecurringTransactionItem) => void;
  onEdit: (item: RecurringTransactionItem) => void;
  onToggle: (item: RecurringTransactionItem, nextActive: boolean) => void;
  toggling: boolean;
}) {
  const meta = TRANSACTION_TYPE_META[item.type];
  const amountPrefix = item.type === "TRANSFER" ? "" : meta.sign;
  const amountColor =
    item.type === "TRANSFER" ? "text-[#C4B5FD]" : meta.textOnDark;
  const walletLine = item.wallet
    ? `· ${item.wallet.name}${item.targetWallet ? ` → ${item.targetWallet.name}` : ""}`
    : null;

  return (
    <li
      className={`rounded-2xl border-2 border-[#111111] bg-[#161618] p-4 transition-[opacity,border-color] duration-150 ease-out ${
        item.isActive ? "" : "opacity-70"
      }`}
      data-testid={`recurring-item-${item.id}`}
    >
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 items-start gap-3">
          <div className="shrink-0 pt-0.5">
            <WalletIcon
              icon={item.wallet?.icon ?? "wallet"}
              size="sm"
              type={item.wallet?.type ?? "CASH"}
            />
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-base font-bold break-words text-[#FAF8F4]">
                {item.description}
              </h3>
              <span
                className={`inline-flex shrink-0 items-center rounded-full border border-[#111111] px-2.5 py-0.5 text-[10px] font-extrabold ${FREQUENCY_BADGE_CLASS[item.frequency]}`}
              >
                {FREQUENCY_LABELS[item.frequency]}
              </span>
              {item.isActive ? null : (
                <span className="inline-flex shrink-0 items-center rounded-full border border-[#111111] bg-[#2E2D38] px-2 py-0.5 text-[10px] font-bold text-[#D0CCDC]">
                  Dijeda
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#A8A4B3]">
              <span className="inline-flex items-center gap-1 tabular-nums">
                <CalendarClock
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0 text-[#FFD54F]"
                />
                <span>Berikutnya: {formatYmdShortID(item.nextRunDate)}</span>
              </span>
              {walletLine ? (
                <span className="break-words">{walletLine}</span>
              ) : null}
              {item.category ? (
                <span className="break-words">· {item.category.name}</span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex min-w-0 shrink-0 flex-wrap items-center justify-between gap-3 sm:flex-col sm:items-end sm:gap-2">
          <span
            className={`font-display text-lg font-bold tabular-nums ${amountColor}`}
          >
            {amountPrefix}
            {formatIDR(item.amount)}
          </span>

          <div className="flex items-center gap-2">
            <div className="uangku-switch">
              <Switch
                aria-label={
                  item.isActive
                    ? `Jeda jadwal ${item.description}`
                    : `Aktifkan jadwal ${item.description}`
                }
                checked={item.isActive}
                data-testid={`recurring-toggle-${item.id}`}
                disabled={toggling}
                label={item.isActive ? "Aktif" : "Jeda"}
                onChange={(e) => onToggle(item, e.target.checked)}
                placement="start"
                size="sm"
              />
            </div>

            <button
              aria-label={`Edit ${item.description}`}
              className="sticker-btn t-btn t-focus flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#2E2D38] text-[#FAF8F4]"
              data-testid={`recurring-edit-btn-${item.id}`}
              onClick={() => onEdit(item)}
              type="button"
            >
              <Pencil aria-hidden="true" className="h-4 w-4 shrink-0" />
            </button>

            <button
              aria-label={`Hapus ${item.description}`}
              className="sticker-btn t-btn t-focus flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#E85D26] text-[#111111]"
              data-testid={`recurring-delete-btn-${item.id}`}
              disabled={deleting}
              onClick={() => onDelete(item)}
              type="button"
            >
              {deleting ? (
                <Spinner size={14} />
              ) : (
                <Trash2 aria-hidden="true" className="h-4 w-4 shrink-0" />
              )}
            </button>
          </div>
        </div>
      </div>
    </li>
  );
}

export function RecurringSection({
  wallets,
  categories,
  onChanged,
}: {
  categories: readonly CategoryItem[];
  onChanged?: () => void;
  wallets: readonly WalletItem[];
}) {
  const [items, setItems] = useState<RecurringTransactionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] =
    useState<RecurringTransactionItem | null>(null);

  const loadRecurring = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch<{ items: RecurringTransactionItem[] }>(
        "/api/recurring"
      );
      setItems(res.items);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal memuat daftar transaksi berulang."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRecurring();
  }, [loadRecurring]);

  useUangkuRefresh(
    useCallback(() => {
      void loadRecurring();
    }, [loadRecurring])
  );

  async function handleToggleActive(
    item: RecurringTransactionItem,
    nextActive: boolean
  ) {
    setError(null);
    setTogglingId(item.id);
    setItems((prev) =>
      prev.map((row) =>
        row.id === item.id ? { ...row, isActive: nextActive } : row
      )
    );
    try {
      await apiFetch(`/api/recurring/${encodeURIComponent(item.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: nextActive }),
      });
      dispatchUangkuRefresh();
      onChanged?.();
    } catch (err) {
      setItems((prev) =>
        prev.map((row) =>
          row.id === item.id ? { ...row, isActive: item.isActive } : row
        )
      );
      setError(
        err instanceof Error
          ? err.message
          : "Gagal mengubah status transaksi berulang."
      );
    } finally {
      setTogglingId(null);
    }
  }

  async function handleDelete(item: RecurringTransactionItem) {
    setError(null);
    setDeletingId(item.id);
    try {
      await apiFetch(`/api/recurring/${encodeURIComponent(item.id)}`, {
        method: "DELETE",
      });
      setItems((prev) => prev.filter((row) => row.id !== item.id));
      dispatchUangkuRefresh();
      onChanged?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal menghapus transaksi berulang."
      );
    } finally {
      setDeletingId(null);
    }
  }

  const usableWallets = useMemo(
    () => wallets.filter((w) => !w.isArchived),
    [wallets]
  );

  function renderBody() {
    if (loading) {
      return (
        <div className="space-y-3">
          <Skeleton height={72} radius={16} />
          <Skeleton height={72} radius={16} />
        </div>
      );
    }

    if (items.length === 0) {
      return (
        <div className="uangku-empty">
          <EmptyState
            action={
              <button
                className="sticker-btn t-btn t-focus inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#FFD54F] px-4 py-2 text-xs font-extrabold text-[#111111]"
                data-testid="recurring-add-btn"
                onClick={() => {
                  setEditingItem(null);
                  setModalOpen(true);
                }}
                type="button"
              >
                <Plus aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                <span>Tambah Berulang</span>
              </button>
            }
            text="Jadwalkan gaji bulanan, listrik PLN, atau sewa kos agar otomatis tercatat tepat waktu."
            title="Belum ada Transaksi Berulang"
          />
        </div>
      );
    }

    return (
      <ul className="space-y-3" data-testid="recurring-list">
        {items.map((item) => (
          <RecurringListRow
            deleting={deletingId === item.id}
            item={item}
            key={item.id}
            onDelete={(target) => void handleDelete(target)}
            onEdit={(target) => {
              setEditingItem(target);
              setModalOpen(true);
            }}
            onToggle={(target, nextActive) =>
              void handleToggleActive(target, nextActive)
            }
            toggling={togglingId === item.id}
          />
        ))}
      </ul>
    );
  }

  return (
    <section
      aria-labelledby="recurring-section-title"
      className="sticker-card rounded-3xl bg-[#222226] p-6"
      data-testid="recurring-section"
      id="recurring"
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="sticker-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#C4B5FD] text-[#111111]">
            <Repeat aria-hidden="true" className="h-4 w-4 shrink-0" />
          </span>
          <div className="min-w-0">
            <h2
              className="font-display text-2xl font-bold text-[#FAF8F4]"
              id="recurring-section-title"
            >
              Transaksi Berulang
            </h2>
            <p className="text-xs text-[#A8A4B3]">
              Catat otomatis gaji, listrik, sewa kos, atau tabungan rutin
            </p>
          </div>
        </div>

        {loading || items.length > 0 ? (
          <button
            className="sticker-btn t-btn t-focus inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#FFD54F] px-4 py-2 text-xs font-extrabold text-[#111111]"
            data-testid="recurring-add-btn"
            onClick={() => {
              setEditingItem(null);
              setModalOpen(true);
            }}
            type="button"
          >
            <Plus aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span>Tambah Berulang</span>
          </button>
        ) : null}
      </div>

      {error ? (
        <div
          className="mb-4 rounded-2xl border-2 border-[#111111] bg-[#E85D26] px-4 py-3 text-xs font-bold text-[#111111]"
          role="alert"
        >
          {error}
        </div>
      ) : null}

      {renderBody()}

      <RecurringFormModal
        categories={categories}
        editingItem={editingItem}
        onClose={() => {
          setModalOpen(false);
          setEditingItem(null);
        }}
        onSaved={() => {
          void loadRecurring();
          onChanged?.();
        }}
        open={modalOpen}
        wallets={usableWallets}
      />
    </section>
  );
}
