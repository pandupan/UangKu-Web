"use client";

import { ArrowLeftRight, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { formatIDR } from "@/lib/accounting";
import {
  apiFetch,
  dispatchUangkuRefresh,
  formatMonthLabel,
  getTodayDateInput,
  getWalletTypeInfo,
  parseIntegerIDR,
  uploadImageFile,
  useModalEntered,
} from "./api";
import { StickerDatePicker } from "./sticker-date-picker";
import type { StickerSelectOption } from "./sticker-select";
import { StickerSelect } from "./sticker-select";
import type {
  BudgetItem,
  CategoryItem,
  WalletItem,
  WalletTypeValue,
} from "./types";
import {
  WALLET_ICON_CATALOG,
  WalletIcon,
  WalletIconPicker,
} from "./wallet-icons";

const COLOR_SWATCHES = [
  "#FFD54F",
  "#8AE8A8",
  "#E85D26",
  "#A78BFA",
  "#60A5FA",
  "#F472B6",
] as const;

const VALID_WALLET_TYPES = new Set<WalletTypeValue>([
  "CASH",
  "BANK",
  "EWALLET",
  "INVESTMENT",
  "SHARED",
]);

function useEscapeToClose(
  open: boolean,
  disabled: boolean,
  onClose: () => void
) {
  useEffect(() => {
    if (!open) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !disabled) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, disabled, onClose]);
}

export function WalletFormModal({
  open,
  editingWallet,
  hasActiveCoupleSpace,
  onClose,
  onSaved,
}: {
  editingWallet: WalletItem | null;
  hasActiveCoupleSpace: boolean;
  onClose: () => void;
  onSaved: () => void;
  open: boolean;
}) {
  const [name, setName] = useState("");
  const [type, setType] = useState<WalletTypeValue>("BANK");
  const [icon, setIcon] = useState<string>("bca");
  const [balanceInput, setBalanceInput] = useState("0");
  const [color, setColor] = useState<string>("#A78BFA");
  const [isSharedWithPartner, setIsSharedWithPartner] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const walletSessionKey = open ? (editingWallet?.id ?? "new") : null;
  const lastWalletKeyRef = useRef<string | null>(null);
  const editingWalletRef = useRef(editingWallet);
  editingWalletRef.current = editingWallet;

  useEffect(() => {
    if (!walletSessionKey) {
      lastWalletKeyRef.current = null;
      return;
    }
    if (lastWalletKeyRef.current === walletSessionKey) {
      return;
    }
    lastWalletKeyRef.current = walletSessionKey;
    setError(null);
    const target = editingWalletRef.current;
    if (target) {
      const info = getWalletTypeInfo(target.type);
      setName(target.name);
      setType(target.type);
      setIcon(target.icon || info.icon);
      setBalanceInput(String(target.balance));
      setColor(target.color || info.accent);
      setIsSharedWithPartner(target.isSharedWithPartner);
    } else {
      setName("");
      setType("BANK");
      setIcon("bca");
      setBalanceInput("0");
      setColor("#A78BFA");
      setIsSharedWithPartner(false);
    }
  }, [walletSessionKey]);

  useEscapeToClose(open, submitting || uploadingPhoto, onClose);
  const entered = useModalEntered(open);

  const walletTypeOptions = useMemo<StickerSelectOption[]>(() => {
    const types: WalletTypeValue[] = hasActiveCoupleSpace
      ? ["CASH", "BANK", "EWALLET", "INVESTMENT", "SHARED"]
      : ["CASH", "BANK", "EWALLET", "INVESTMENT"];
    return types.map((wt) => {
      const info = getWalletTypeInfo(wt);
      return {
        value: wt,
        label: info.label,
        icon: <WalletIcon icon={info.icon} size="xs" type={wt} />,
      };
    });
  }, [hasActiveCoupleSpace]);

  if (!open) {
    return null;
  }

  function handleTypeChange(nextVal: string) {
    const nextType = nextVal as WalletTypeValue;
    const info = getWalletTypeInfo(nextType);
    setType(nextType);
    setColor(info.accent);
    if (!icon.startsWith("img:")) {
      setIcon(info.icon);
    }
  }

  function handleIconSelect(nextIconId: string) {
    setIcon(nextIconId);
    const preset = WALLET_ICON_CATALOG.find((item) => item.id === nextIconId);
    if (!preset) {
      return;
    }
    if (!editingWallet) {
      setColor(preset.bg);
      const presetType = preset.defaultWalletType as WalletTypeValue;
      if (
        type !== "SHARED" &&
        VALID_WALLET_TYPES.has(presetType) &&
        (presetType !== "SHARED" || hasActiveCoupleSpace)
      ) {
        setType(presetType);
      }
    }
  }

  async function handleUploadWalletPhoto(file: File) {
    setError(null);
    setUploadingPhoto(true);
    try {
      const uploaded = await uploadImageFile(file, "wallet");
      setIcon(`img:${uploaded.key}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal mengunggah foto ikon."
      );
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError("Nama dompet wajib diisi.");
      return;
    }

    const balance = parseIntegerIDR(balanceInput);
    const info = getWalletTypeInfo(type);

    setSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        type,
        balance,
        color,
        icon: icon || info.icon,
        isSharedWithPartner: type === "SHARED" ? true : isSharedWithPartner,
      };
      if (editingWallet) {
        await apiFetch(`/api/wallets/${editingWallet.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch("/api/wallets", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      dispatchUangkuRefresh();
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan dompet.");
    } finally {
      setSubmitting(false);
    }
  }

  const currentTypeInfo = getWalletTypeInfo(type);

  return (
    <div
      aria-labelledby="wallet-modal-title"
      aria-modal="true"
      className={`t-modal-backdrop fixed inset-0 z-[65] flex items-center justify-center bg-black/75 p-4 ${entered ? "is-open" : ""}`}
      data-testid="wallet-form-modal"
      role="dialog"
    >
      <div
        className={`t-modal sticker-card-lg flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-[#222226] ${entered ? "is-open" : ""}`}
      >
        <div className="bg-plum-dots flex items-center justify-between border-b-[2.5px] border-[#111111] px-5 py-4">
          <h2
            className="font-display text-xl font-bold text-white"
            id="wallet-modal-title"
          >
            {editingWallet ? "Edit Dompet" : "Tambah Dompet Baru"}
          </h2>
          <button
            aria-label="Tutup jendela dompet"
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
          {/* Live Wallet Sticker Preview */}
          <div className="flex items-center gap-3 rounded-2xl border-2 border-[#111111] bg-[#161618] p-3">
            <WalletIcon icon={icon} size="md" type={type} />
            <div className="min-w-0 flex-1">
              <p className="font-display truncate text-base font-bold text-[#FAF8F4]">
                {name.trim() || "Nama Dompet"}
              </p>
              <span className="font-mono-code inline-block rounded-full border border-[#111111] bg-[#2E2D38] px-2 py-0.5 text-[10px] font-bold text-[#FFD54F]">
                {currentTypeInfo.code}
              </span>
            </div>
            <span className="font-display shrink-0 text-sm font-bold text-[#FAF8F4] tabular-nums">
              {formatIDR(parseIntegerIDR(balanceInput))}
            </span>
          </div>

          <div>
            <label
              className="mb-1 block text-xs font-bold text-[#FAF8F4]"
              htmlFor="wallet-name"
            >
              Nama Dompet
            </label>
            <input
              className="w-full rounded-2xl border-[2.5px] border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-base font-bold text-[#111111] sm:text-sm"
              data-testid="wallet-name-input"
              id="wallet-name"
              onChange={(e) => setName(e.target.value)}
              placeholder="Mis. BCA Utama, GoPay, Bibit Reksadana"
              required
              type="text"
              value={name}
            />
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label
                className="mb-1 block text-xs font-bold text-[#FAF8F4]"
                htmlFor="wallet-type"
              >
                Tipe Dompet
              </label>
              <StickerSelect
                id="wallet-type"
                onChange={handleTypeChange}
                options={walletTypeOptions}
                placeholder="Pilih tipe dompet"
                triggerTestId="wallet-type-select"
                value={type}
              />
            </div>

            <div>
              <label
                className="mb-1 block text-xs font-bold text-[#FAF8F4]"
                htmlFor="wallet-balance"
              >
                {editingWallet ? "Saldo Saat Ini (Rp)" : "Saldo Awal (Rp)"}
              </label>
              <input
                className="w-full rounded-2xl border-[2.5px] border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-base font-extrabold text-[#111111] tabular-nums"
                data-testid="wallet-balance-input"
                id="wallet-balance"
                inputMode="numeric"
                onChange={(e) => setBalanceInput(e.target.value)}
                type="text"
                value={balanceInput}
              />
            </div>
          </div>

          {/* Bank / E-Wallet / Sekuritas Logo Picker + Custom Upload */}
          <div>
            <span className="mb-1.5 block text-xs font-bold text-[#FAF8F4]">
              Logo atau Foto Dompet
            </span>
            <WalletIconPicker
              onChange={handleIconSelect}
              onUploadPhoto={handleUploadWalletPhoto}
              uploading={uploadingPhoto}
              value={icon}
            />
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-bold text-[#FAF8F4]">
              Warna Aksen Kartu
            </span>
            <div className="flex flex-wrap gap-2">
              {COLOR_SWATCHES.map((swatch) => (
                <button
                  aria-label={`Pilih warna ${swatch}`}
                  aria-pressed={color === swatch}
                  className={`t-focus h-8 w-8 shrink-0 rounded-full border-2 border-[#111111] transition-[transform,box-shadow] duration-150 ease-out motion-reduce:transition-none ${
                    color === swatch
                      ? "scale-110 ring-2 ring-white motion-reduce:scale-100"
                      : ""
                  }`}
                  key={swatch}
                  onClick={() => setColor(swatch)}
                  style={{ backgroundColor: swatch }}
                  type="button"
                />
              ))}
            </div>
          </div>

          {hasActiveCoupleSpace && type !== "SHARED" ? (
            <div className="uangku-switch rounded-2xl border-2 border-[#111111] bg-[#161618] p-3">
              <Switch
                checked={isSharedWithPartner}
                description="Tampilkan saldo dompet ini di ringkasan Ruang Pasangan"
                label="Bagikan ke Pasangan"
                onChange={(e) => setIsSharedWithPartner(e.target.checked)}
                placement="end"
              />
            </div>
          ) : null}

          {error ? (
            <div
              className="rounded-xl border-2 border-[#111111] bg-[#E85D26] px-3.5 py-2 text-xs font-bold text-[#111111]"
              role="alert"
            >
              {error}
            </div>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <button
              className="sticker-btn t-btn t-focus min-h-10 rounded-full bg-[#2E2D38] px-4 py-2 text-xs font-bold text-[#FAF8F4]"
              disabled={submitting || uploadingPhoto}
              onClick={onClose}
              type="button"
            >
              Batal
            </button>
            <button
              className="sticker-btn t-btn t-focus inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#FFD54F] px-5 py-2 text-sm font-extrabold text-[#111111]"
              data-testid="wallet-submit-btn"
              disabled={submitting || uploadingPhoto}
              type="submit"
            >
              {submitting ? <Spinner size={14} /> : null}
              <span>{editingWallet ? "Simpan Dompet" : "Tambah Dompet"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function TransferModal({
  open,
  wallets,
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => void;
  open: boolean;
  wallets: readonly WalletItem[];
}) {
  const usable = useMemo(() => wallets.filter((w) => !w.isArchived), [wallets]);
  const walletOptions = useMemo<StickerSelectOption[]>(
    () =>
      usable.map((w) => ({
        value: w.id,
        label: w.name,
        subtitle: formatIDR(w.balance),
        icon: <WalletIcon icon={w.icon} size="xs" type={w.type} />,
      })),
    [usable]
  );

  const firstWalletId = usable[0]?.id ?? "";
  const secondWalletId = usable[1]?.id ?? "";
  const [sourceId, setSourceId] = useState("");
  const [targetId, setTargetId] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [date, setDate] = useState(getTodayDateInput);
  const [description, setDescription] = useState("Transfer antar Dompet");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const defaultsRef = useRef({ firstWalletId, secondWalletId });
  defaultsRef.current = { firstWalletId, secondWalletId };

  useEffect(() => {
    if (!open) {
      return;
    }
    setSourceId(defaultsRef.current.firstWalletId);
    setTargetId(defaultsRef.current.secondWalletId);
    setAmountInput("");
    setDate(getTodayDateInput());
    setDescription("Transfer antar Dompet");
    setError(null);
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }
    if (!sourceId && firstWalletId) {
      setSourceId(firstWalletId);
    }
    if (!targetId && secondWalletId) {
      setTargetId(secondWalletId);
    }
  }, [open, sourceId, targetId, firstWalletId, secondWalletId]);

  useEscapeToClose(open, submitting, onClose);
  const entered = useModalEntered(open);

  if (!open) {
    return null;
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const amount = parseIntegerIDR(amountInput);
    if (amount <= 0) {
      setError("Masukkan nominal transfer lebih dari Rp 0.");
      return;
    }
    if (!(sourceId && targetId) || sourceId === targetId) {
      setError("Dompet asal dan dompet tujuan harus berbeda.");
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch("/api/transactions", {
        method: "POST",
        body: JSON.stringify({
          type: "TRANSFER",
          amount,
          description: description.trim() || "Transfer antar Dompet",
          date: date || getTodayDateInput(),
          walletId: sourceId,
          targetWalletId: targetId,
        }),
      });
      dispatchUangkuRefresh();
      onSaved();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal melakukan transfer."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      aria-labelledby="transfer-modal-title"
      aria-modal="true"
      className={`t-modal-backdrop fixed inset-0 z-[65] flex items-center justify-center bg-black/75 p-4 ${entered ? "is-open" : ""}`}
      data-testid="transfer-modal"
      role="dialog"
    >
      <div
        className={`t-modal sticker-card-lg flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-[#222226] ${entered ? "is-open" : ""}`}
      >
        <div className="bg-plum-dots flex items-center justify-between border-b-[2.5px] border-[#111111] px-5 py-4">
          <div className="flex items-center gap-2">
            <ArrowLeftRight
              aria-hidden="true"
              className="h-5 w-5 text-[#C4B5FD]"
            />
            <h2
              className="font-display text-xl font-bold text-white"
              id="transfer-modal-title"
            >
              Transfer antar Dompet
            </h2>
          </div>
          <button
            aria-label="Tutup jendela transfer"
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
          <div className="rounded-xl border-2 border-[#111111] bg-[#161618] p-3 text-xs text-[#C4B5FD]">
            Transfer memindahkan saldo antar dompet tanpa dihitung sebagai
            pemasukan maupun pengeluaran bulanan.
          </div>

          <div>
            <label
              className="mb-1 block text-xs font-bold text-[#FAF8F4]"
              htmlFor="transfer-source"
            >
              Dompet Asal
            </label>
            <StickerSelect
              id="transfer-source"
              onChange={setSourceId}
              options={walletOptions}
              placeholder="Pilih dompet asal"
              triggerTestId="transfer-source-select"
              value={sourceId}
            />
          </div>

          <div>
            <label
              className="mb-1 block text-xs font-bold text-[#FAF8F4]"
              htmlFor="transfer-target"
            >
              Dompet Tujuan
            </label>
            <StickerSelect
              id="transfer-target"
              onChange={setTargetId}
              options={walletOptions}
              placeholder="Pilih dompet tujuan"
              triggerTestId="transfer-target-select"
              value={targetId}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                className="mb-1 block text-xs font-bold text-[#FAF8F4]"
                htmlFor="transfer-amount"
              >
                Nominal (Rp)
              </label>
              <input
                className="w-full rounded-2xl border-[2.5px] border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-base font-extrabold text-[#111111] tabular-nums"
                data-testid="transfer-amount-input"
                id="transfer-amount"
                inputMode="numeric"
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="250000"
                required
                type="text"
                value={amountInput}
              />
            </div>

            <div>
              <label
                className="mb-1 block text-xs font-bold text-[#FAF8F4]"
                htmlFor="transfer-date"
              >
                Tanggal
              </label>
              <StickerDatePicker
                id="transfer-date"
                onChange={setDate}
                testId="transfer-date-input"
                value={date}
              />
            </div>
          </div>

          <div>
            <label
              className="mb-1 block text-xs font-bold text-[#FAF8F4]"
              htmlFor="transfer-desc"
            >
              Catatan
            </label>
            <input
              className="w-full rounded-2xl border-[2.5px] border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-base font-semibold text-[#111111] sm:text-sm"
              id="transfer-desc"
              onChange={(e) => setDescription(e.target.value)}
              type="text"
              value={description}
            />
          </div>

          {error ? (
            <div
              className="rounded-xl border-2 border-[#111111] bg-[#E85D26] px-3.5 py-2 text-xs font-bold text-[#111111]"
              role="alert"
            >
              {error}
            </div>
          ) : null}

          <div className="flex justify-end gap-2">
            <button
              className="sticker-btn t-btn t-focus min-h-10 rounded-full bg-[#2E2D38] px-4 py-2 text-xs font-bold text-[#FAF8F4]"
              disabled={submitting}
              onClick={onClose}
              type="button"
            >
              Batal
            </button>
            <button
              className="sticker-btn t-btn t-focus inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#C4B5FD] px-5 py-2 text-sm font-extrabold text-[#111111]"
              data-testid="transfer-submit-btn"
              disabled={submitting}
              type="submit"
            >
              {submitting ? <Spinner size={14} /> : null}
              <span>Kirim Transfer</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function BudgetFormModal({
  open,
  month,
  editingBudget,
  expenseCategories,
  onClose,
  onSaved,
}: {
  editingBudget: BudgetItem | null;
  expenseCategories: readonly CategoryItem[];
  month: string;
  onClose: () => void;
  onSaved: () => void;
  open: boolean;
}) {
  const [categoryId, setCategoryId] = useState("");
  const [limitInput, setLimitInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const categoryOptions = useMemo<StickerSelectOption[]>(
    () =>
      expenseCategories.map((c) => ({
        value: c.id,
        label: c.name,
        colorDot: c.color,
      })),
    [expenseCategories]
  );

  const firstExpenseCatId = expenseCategories[0]?.id ?? "";
  const budgetSessionKey = open ? (editingBudget?.id ?? "new") : null;
  const lastBudgetKeyRef = useRef<string | null>(null);
  const budgetSnapRef = useRef({ editingBudget, firstExpenseCatId });
  budgetSnapRef.current = { editingBudget, firstExpenseCatId };

  useEffect(() => {
    if (!budgetSessionKey) {
      lastBudgetKeyRef.current = null;
      return;
    }
    if (lastBudgetKeyRef.current === budgetSessionKey) {
      return;
    }
    lastBudgetKeyRef.current = budgetSessionKey;
    setError(null);
    const snap = budgetSnapRef.current;
    if (snap.editingBudget) {
      setCategoryId(snap.editingBudget.categoryId);
      setLimitInput(String(snap.editingBudget.limitAmount));
    } else {
      setCategoryId(snap.firstExpenseCatId);
      setLimitInput("");
    }
  }, [budgetSessionKey]);

  useEffect(() => {
    if (open && !editingBudget && !categoryId && firstExpenseCatId) {
      setCategoryId(firstExpenseCatId);
    }
  }, [open, editingBudget, categoryId, firstExpenseCatId]);

  useEscapeToClose(open, submitting, onClose);
  const entered = useModalEntered(open);

  if (!open) {
    return null;
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const limitAmount = parseIntegerIDR(limitInput);
    if (!categoryId) {
      setError("Pilih kategori pengeluaran terlebih dahulu.");
      return;
    }
    if (limitAmount <= 0) {
      setError("Masukkan batas anggaran lebih dari Rp 0.");
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch("/api/budgets", {
        method: "POST",
        body: JSON.stringify({ categoryId, month, limitAmount }),
      });
      dispatchUangkuRefresh();
      onSaved();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal menyimpan anggaran."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      aria-labelledby="budget-modal-title"
      aria-modal="true"
      className={`t-modal-backdrop fixed inset-0 z-[65] flex items-center justify-center bg-black/75 p-4 ${entered ? "is-open" : ""}`}
      data-testid="budget-form-modal"
      role="dialog"
    >
      <div
        className={`t-modal sticker-card-lg flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-[#222226] ${entered ? "is-open" : ""}`}
      >
        <div className="bg-plum-dots flex items-center justify-between border-b-[2.5px] border-[#111111] px-5 py-4">
          <h2
            className="font-display text-xl font-bold text-white"
            id="budget-modal-title"
          >
            {editingBudget ? "Edit Anggaran Bulanan" : "Atur Anggaran Bulanan"}
          </h2>
          <button
            aria-label="Tutup jendela anggaran"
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
          <div>
            <label
              className="mb-1 block text-xs font-bold text-[#FAF8F4]"
              htmlFor="budget-category"
            >
              Kategori Pengeluaran
            </label>
            <StickerSelect
              disabled={Boolean(editingBudget)}
              id="budget-category"
              onChange={setCategoryId}
              options={categoryOptions}
              placeholder="Pilih kategori"
              triggerTestId="budget-category-select"
              value={categoryId}
            />
          </div>

          <div>
            <label
              className="mb-1 block text-xs font-bold text-[#FAF8F4]"
              htmlFor="budget-limit"
            >
              Batas Bulanan (Rp, {formatMonthLabel(month)})
            </label>
            <input
              className="w-full rounded-2xl border-[2.5px] border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-base font-extrabold text-[#111111] tabular-nums"
              data-testid="budget-limit-input"
              id="budget-limit"
              inputMode="numeric"
              onChange={(e) => setLimitInput(e.target.value)}
              placeholder="1500000"
              required
              type="text"
              value={limitInput}
            />
            {parseIntegerIDR(limitInput) > 0 ? (
              <p className="font-mono-code mt-1 text-[11px] text-[#FFD54F]">
                {formatIDR(parseIntegerIDR(limitInput))}
              </p>
            ) : null}
          </div>

          {error ? (
            <div
              className="rounded-xl border-2 border-[#111111] bg-[#E85D26] px-3.5 py-2 text-xs font-bold text-[#111111]"
              role="alert"
            >
              {error}
            </div>
          ) : null}

          <div className="flex justify-end gap-2">
            <button
              className="sticker-btn t-btn t-focus min-h-10 rounded-full bg-[#2E2D38] px-4 py-2 text-xs font-bold text-[#FAF8F4]"
              disabled={submitting}
              onClick={onClose}
              type="button"
            >
              Batal
            </button>
            <button
              className="sticker-btn t-btn t-focus inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#8AE8A8] px-5 py-2 text-sm font-extrabold text-[#111111]"
              data-testid="budget-submit-btn"
              disabled={submitting}
              type="submit"
            >
              {submitting ? <Spinner size={14} /> : null}
              <span>Simpan Anggaran</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function CategoryFormModal({
  open,
  defaultKind,
  onClose,
  onSaved,
}: {
  defaultKind: "EXPENSE" | "INCOME";
  onClose: () => void;
  onSaved: () => void;
  open: boolean;
}) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"EXPENSE" | "INCOME">(defaultKind);
  const [color, setColor] = useState<string>("#FFD54F");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName("");
      setKind(defaultKind);
      setColor(defaultKind === "INCOME" ? "#8AE8A8" : "#E85D26");
      setError(null);
    }
  }, [open, defaultKind]);

  useEscapeToClose(open, submitting, onClose);
  const entered = useModalEntered(open);

  if (!open) {
    return null;
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError("Nama kategori wajib diisi.");
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch("/api/categories", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          kind,
          color,
          icon: kind === "INCOME" ? "gift" : "tag",
        }),
      });
      dispatchUangkuRefresh();
      onSaved();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal menambahkan kategori."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      aria-labelledby="category-modal-title"
      aria-modal="true"
      className={`t-modal-backdrop fixed inset-0 z-[65] flex items-center justify-center bg-black/75 p-4 ${entered ? "is-open" : ""}`}
      data-testid="category-form-modal"
      role="dialog"
    >
      <div
        className={`t-modal sticker-card-lg flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-[#222226] ${entered ? "is-open" : ""}`}
      >
        <div className="bg-plum-dots flex items-center justify-between border-b-[2.5px] border-[#111111] px-5 py-4">
          <h2
            className="font-display text-xl font-bold text-white"
            id="category-modal-title"
          >
            Tambah Kategori Kustom
          </h2>
          <button
            aria-label="Tutup jendela kategori"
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
          <div className="flex gap-2">
            <button
              aria-pressed={kind === "EXPENSE"}
              className={`sticker-btn t-btn t-focus min-h-10 flex-1 rounded-full py-2 text-xs font-extrabold ${
                kind === "EXPENSE"
                  ? "bg-[#E85D26] text-[#111111]"
                  : "bg-[#161618] text-[#FAF8F4]"
              }`}
              onClick={() => setKind("EXPENSE")}
              type="button"
            >
              Pengeluaran
            </button>
            <button
              aria-pressed={kind === "INCOME"}
              className={`sticker-btn t-btn t-focus min-h-10 flex-1 rounded-full py-2 text-xs font-extrabold ${
                kind === "INCOME"
                  ? "bg-[#8AE8A8] text-[#111111]"
                  : "bg-[#161618] text-[#FAF8F4]"
              }`}
              onClick={() => setKind("INCOME")}
              type="button"
            >
              Pemasukan
            </button>
          </div>

          <div>
            <label
              className="mb-1 block text-xs font-bold text-[#FAF8F4]"
              htmlFor="category-name"
            >
              Nama Kategori
            </label>
            <input
              className="w-full rounded-2xl border-[2.5px] border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-base font-bold text-[#111111] sm:text-sm"
              data-testid="category-name-input"
              id="category-name"
              onChange={(e) => setName(e.target.value)}
              placeholder="Mis. Ngopi, Freelance, Olahraga"
              required
              type="text"
              value={name}
            />
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-bold text-[#FAF8F4]">
              Warna Kategori
            </span>
            <div className="flex gap-2">
              {COLOR_SWATCHES.map((swatch) => (
                <button
                  aria-label={`Pilih warna ${swatch}`}
                  aria-pressed={color === swatch}
                  className={`t-focus h-8 w-8 shrink-0 rounded-full border-2 border-[#111111] transition-[transform,box-shadow] duration-150 ease-out motion-reduce:transition-none ${
                    color === swatch
                      ? "scale-110 ring-2 ring-white motion-reduce:scale-100"
                      : ""
                  }`}
                  key={swatch}
                  onClick={() => setColor(swatch)}
                  style={{ backgroundColor: swatch }}
                  type="button"
                />
              ))}
            </div>
          </div>

          {error ? (
            <div
              className="rounded-xl border-2 border-[#111111] bg-[#E85D26] px-3.5 py-2 text-xs font-bold text-[#111111]"
              role="alert"
            >
              {error}
            </div>
          ) : null}

          <div className="flex justify-end gap-2">
            <button
              className="sticker-btn t-btn t-focus min-h-10 rounded-full bg-[#2E2D38] px-4 py-2 text-xs font-bold text-[#FAF8F4]"
              disabled={submitting}
              onClick={onClose}
              type="button"
            >
              Batal
            </button>
            <button
              className="sticker-btn t-btn t-focus inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#FFD54F] px-5 py-2 text-sm font-extrabold text-[#111111]"
              data-testid="category-submit-btn"
              disabled={submitting}
              type="submit"
            >
              {submitting ? <Spinner size={14} /> : null}
              <span>Simpan Kategori</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
