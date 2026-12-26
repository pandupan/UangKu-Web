"use client";

import { ArrowLeftRight, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import type { WalletTypeValue } from "@/lib/accounting";
import { formatIDR } from "@/lib/accounting";
import {
  apiFetch,
  dispatchUangkuRefresh,
  getTodayDateInput,
  parseIntegerIDR,
} from "./api";
import { WALLET_TYPE_META } from "./stickers";
import type { BudgetItem, CategoryItem, WalletItem } from "./types";

const COLOR_SWATCHES = [
  "#FFD54F",
  "#8AE8A8",
  "#E85D26",
  "#A78BFA",
  "#60A5FA",
  "#F472B6",
] as const;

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
  const [type, setType] = useState<WalletTypeValue>("CASH");
  const [balanceInput, setBalanceInput] = useState("0");
  const [color, setColor] = useState<string>("#FFD54F");
  const [isSharedWithPartner, setIsSharedWithPartner] = useState(false);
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
      setName(target.name);
      setType(target.type);
      setBalanceInput(String(target.balance));
      setColor(target.color || "#FFD54F");
      setIsSharedWithPartner(target.isSharedWithPartner);
    } else {
      setName("");
      setType("BANK");
      setBalanceInput("0");
      setColor("#A78BFA");
      setIsSharedWithPartner(false);
    }
  }, [walletSessionKey]);

  if (!open) {
    return null;
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError("Nama Dompet wajib diisi.");
      return;
    }

    const balance = parseIntegerIDR(balanceInput);
    const meta = WALLET_TYPE_META[type];

    setSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        type,
        balance,
        color,
        icon: meta.icon,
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
      setError(err instanceof Error ? err.message : "Gagal menyimpan Dompet.");
    } finally {
      setSubmitting(false);
    }
  }

  const availableTypes: WalletTypeValue[] = hasActiveCoupleSpace
    ? ["CASH", "BANK", "EWALLET", "SHARED"]
    : ["CASH", "BANK", "EWALLET"];

  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-[65] flex items-center justify-center bg-black/75 p-4"
      data-testid="wallet-form-modal"
      role="dialog"
    >
      <div className="sticker-card-lg w-full max-w-md overflow-hidden rounded-3xl bg-[#222226]">
        <div className="bg-plum-dots flex items-center justify-between border-b-[2.5px] border-[#111111] px-5 py-4">
          <h2 className="font-display text-xl font-bold text-white">
            {editingWallet ? "Edit Dompet" : "Tambah Dompet Baru"}
          </h2>
          <button
            aria-label="Tutup modal Dompet"
            className="sticker-btn flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#111111]"
            onClick={onClose}
            type="button"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form className="space-y-4 p-5" onSubmit={handleSubmit}>
          <div>
            <label
              className="mb-1 block text-xs font-bold text-[#FAF8F4]"
              htmlFor="wallet-name"
            >
              Nama Dompet
            </label>
            <input
              className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-sm font-bold text-[#111111]"
              data-testid="wallet-name-input"
              id="wallet-name"
              onChange={(e) => setName(e.target.value)}
              placeholder="Mis. BCA Utama, GoPay, Dompet Liburan"
              required
              type="text"
              value={name}
            />
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-bold text-[#FAF8F4]">
              Tipe Dompet
            </span>
            <div className="grid grid-cols-2 gap-2">
              {availableTypes.map((wt) => {
                const meta = WALLET_TYPE_META[wt];
                const active = type === wt;
                return (
                  <button
                    className={`sticker-btn rounded-xl px-3 py-2 text-xs font-extrabold ${
                      active
                        ? "bg-[#FFD54F] text-[#111111]"
                        : "bg-[#161618] text-[#FAF8F4]"
                    }`}
                    data-testid={`wallet-type-${wt}`}
                    key={wt}
                    onClick={() => {
                      setType(wt);
                      setColor(meta.accent);
                    }}
                    type="button"
                  >
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              className="mb-1 block text-xs font-bold text-[#FAF8F4]"
              htmlFor="wallet-balance"
            >
              {editingWallet ? "Saldo Saat Ini (Rp)" : "Saldo Awal (Rp)"}
            </label>
            <input
              className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-base font-extrabold text-[#111111] tabular-nums"
              data-testid="wallet-balance-input"
              id="wallet-balance"
              inputMode="numeric"
              onChange={(e) => setBalanceInput(e.target.value)}
              type="text"
              value={balanceInput}
            />
            <p className="font-mono-code mt-1 text-[11px] text-[#FFD54F]">
              {formatIDR(parseIntegerIDR(balanceInput))}
            </p>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-bold text-[#FAF8F4]">
              Warna Aksen Stiker
            </span>
            <div className="flex flex-wrap gap-2">
              {COLOR_SWATCHES.map((swatch) => (
                <button
                  aria-label={`Pilih warna ${swatch}`}
                  className={`h-8 w-8 rounded-full border-2 border-[#111111] transition ${
                    color === swatch ? "scale-110 ring-2 ring-white" : ""
                  }`}
                  key={swatch}
                  onClick={() => setColor(swatch)}
                  style={{ backgroundColor: swatch }}
                  type="button"
                />
              ))}
            </div>
          </div>

          {hasActiveCoupleSpace && type !== "SHARED" && (
            <div className="uangku-switch rounded-2xl border-2 border-[#111111] bg-[#161618] p-3">
              <Switch
                checked={isSharedWithPartner}
                description="Tampilkan saldo Dompet ini di ringkasan Ruang Pasangan"
                label="Bagikan ke Pasangan"
                onChange={(e) => setIsSharedWithPartner(e.target.checked)}
                placement="end"
              />
            </div>
          )}

          {error ? (
            <div className="rounded-xl border-2 border-[#111111] bg-[#E85D26] px-3.5 py-2 text-xs font-bold text-[#111111]">
              {error}
            </div>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <button
              className="sticker-btn rounded-full bg-[#2E2D38] px-4 py-2 text-xs font-bold text-[#FAF8F4]"
              disabled={submitting}
              onClick={onClose}
              type="button"
            >
              Batal
            </button>
            <button
              className="sticker-btn inline-flex items-center gap-1.5 rounded-full bg-[#FFD54F] px-5 py-2 text-sm font-extrabold text-[#111111]"
              data-testid="wallet-submit-btn"
              disabled={submitting}
              type="submit"
            >
              {submitting ? <Spinner size={14} /> : null}
              {editingWallet ? "Simpan Dompet" : "Tambah Dompet"}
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
  const usable = wallets.filter((w) => !w.isArchived);
  const firstWalletId = usable[0]?.id ?? "";
  const secondWalletId = usable[1]?.id ?? "";
  const [sourceId, setSourceId] = useState("");
  const [targetId, setTargetId] = useState("");
  const [amountInput, setAmountInput] = useState("");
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

  if (!open) {
    return null;
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const amount = parseIntegerIDR(amountInput);
    if (amount <= 0) {
      setError("Nominal Transfer harus lebih dari Rp 0.");
      return;
    }
    if (!(sourceId && targetId) || sourceId === targetId) {
      setError("Dompet asal dan Dompet tujuan harus berbeda.");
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
          date: getTodayDateInput(),
          walletId: sourceId,
          targetWalletId: targetId,
        }),
      });
      dispatchUangkuRefresh();
      onSaved();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal melakukan Transfer."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-[65] flex items-center justify-center bg-black/75 p-4"
      data-testid="transfer-modal"
      role="dialog"
    >
      <div className="sticker-card-lg w-full max-w-md overflow-hidden rounded-3xl bg-[#222226]">
        <div className="bg-plum-dots flex items-center justify-between border-b-[2.5px] border-[#111111] px-5 py-4">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="h-5 w-5 text-[#C4B5FD]" />
            <h2 className="font-display text-xl font-bold text-white">
              Transfer antar Dompet
            </h2>
          </div>
          <button
            aria-label="Tutup modal Transfer"
            className="sticker-btn flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#111111]"
            onClick={onClose}
            type="button"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form className="space-y-4 p-5" onSubmit={handleSubmit}>
          <div className="rounded-xl border-2 border-[#111111] bg-[#161618] p-3 text-xs text-[#C4B5FD]">
            Transfer memindahkan saldo antar Dompet tanpa dihitung sebagai
            Pemasukan maupun Pengeluaran bulanan.
          </div>

          <div>
            <label
              className="mb-1 block text-xs font-bold text-[#FAF8F4]"
              htmlFor="transfer-source"
            >
              Dompet Asal
            </label>
            <select
              className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3 py-2 text-sm font-bold text-[#111111]"
              data-testid="transfer-source-select"
              id="transfer-source"
              onChange={(e) => setSourceId(e.target.value)}
              value={sourceId}
            >
              {usable.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({formatIDR(w.balance)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              className="mb-1 block text-xs font-bold text-[#FAF8F4]"
              htmlFor="transfer-target"
            >
              Dompet Tujuan
            </label>
            <select
              className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3 py-2 text-sm font-bold text-[#111111]"
              data-testid="transfer-target-select"
              id="transfer-target"
              onChange={(e) => setTargetId(e.target.value)}
              value={targetId}
            >
              {usable.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({formatIDR(w.balance)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              className="mb-1 block text-xs font-bold text-[#FAF8F4]"
              htmlFor="transfer-amount"
            >
              Nominal (Rp)
            </label>
            <input
              className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-base font-extrabold text-[#111111] tabular-nums"
              data-testid="transfer-amount-input"
              id="transfer-amount"
              inputMode="numeric"
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="Contoh: 250000"
              required
              type="text"
              value={amountInput}
            />
          </div>

          <div>
            <label
              className="mb-1 block text-xs font-bold text-[#FAF8F4]"
              htmlFor="transfer-desc"
            >
              Catatan
            </label>
            <input
              className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3.5 py-2 text-sm font-semibold text-[#111111]"
              id="transfer-desc"
              onChange={(e) => setDescription(e.target.value)}
              type="text"
              value={description}
            />
          </div>

          {error ? (
            <div className="rounded-xl border-2 border-[#111111] bg-[#E85D26] px-3.5 py-2 text-xs font-bold text-[#111111]">
              {error}
            </div>
          ) : null}

          <div className="flex justify-end gap-2">
            <button
              className="sticker-btn rounded-full bg-[#2E2D38] px-4 py-2 text-xs font-bold text-[#FAF8F4]"
              disabled={submitting}
              onClick={onClose}
              type="button"
            >
              Batal
            </button>
            <button
              className="sticker-btn inline-flex items-center gap-1.5 rounded-full bg-[#C4B5FD] px-5 py-2 text-sm font-extrabold text-[#111111]"
              data-testid="transfer-submit-btn"
              disabled={submitting}
              type="submit"
            >
              {submitting ? <Spinner size={14} /> : null}
              Kirim Transfer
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

  if (!open) {
    return null;
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const limitAmount = parseIntegerIDR(limitInput);
    if (!categoryId) {
      setError("Pilih Kategori pengeluaran terlebih dahulu.");
      return;
    }
    if (limitAmount <= 0) {
      setError("Batas Anggaran harus lebih dari Rp 0.");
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
        err instanceof Error ? err.message : "Gagal menyimpan Anggaran."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-[65] flex items-center justify-center bg-black/75 p-4"
      data-testid="budget-form-modal"
      role="dialog"
    >
      <div className="sticker-card-lg w-full max-w-md overflow-hidden rounded-3xl bg-[#222226]">
        <div className="bg-plum-dots flex items-center justify-between border-b-[2.5px] border-[#111111] px-5 py-4">
          <h2 className="font-display text-xl font-bold text-white">
            {editingBudget ? "Edit Anggaran Bulanan" : "Atur Anggaran Bulanan"}
          </h2>
          <button
            aria-label="Tutup modal Anggaran"
            className="sticker-btn flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#111111]"
            onClick={onClose}
            type="button"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form className="space-y-4 p-5" onSubmit={handleSubmit}>
          <div>
            <label
              className="mb-1 block text-xs font-bold text-[#FAF8F4]"
              htmlFor="budget-category"
            >
              Kategori Pengeluaran
            </label>
            <select
              className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3 py-2 text-sm font-bold text-[#111111]"
              data-testid="budget-category-select"
              disabled={Boolean(editingBudget)}
              id="budget-category"
              onChange={(e) => setCategoryId(e.target.value)}
              value={categoryId}
            >
              {expenseCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              className="mb-1 block text-xs font-bold text-[#FAF8F4]"
              htmlFor="budget-limit"
            >
              Batas Bulanan (Rp) — {month}
            </label>
            <input
              className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-base font-extrabold text-[#111111] tabular-nums"
              data-testid="budget-limit-input"
              id="budget-limit"
              inputMode="numeric"
              onChange={(e) => setLimitInput(e.target.value)}
              placeholder="Contoh: 1500000"
              required
              type="text"
              value={limitInput}
            />
            {parseIntegerIDR(limitInput) > 0 && (
              <p className="font-mono-code mt-1 text-[11px] text-[#FFD54F]">
                {formatIDR(parseIntegerIDR(limitInput))}
              </p>
            )}
          </div>

          {error ? (
            <div className="rounded-xl border-2 border-[#111111] bg-[#E85D26] px-3.5 py-2 text-xs font-bold text-[#111111]">
              {error}
            </div>
          ) : null}

          <div className="flex justify-end gap-2">
            <button
              className="sticker-btn rounded-full bg-[#2E2D38] px-4 py-2 text-xs font-bold text-[#FAF8F4]"
              disabled={submitting}
              onClick={onClose}
              type="button"
            >
              Batal
            </button>
            <button
              className="sticker-btn inline-flex items-center gap-1.5 rounded-full bg-[#8AE8A8] px-5 py-2 text-sm font-extrabold text-[#111111]"
              data-testid="budget-submit-btn"
              disabled={submitting}
              type="submit"
            >
              {submitting ? <Spinner size={14} /> : null}
              Simpan Anggaran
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

  if (!open) {
    return null;
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError("Nama Kategori wajib diisi.");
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
          icon: kind === "INCOME" ? "sparkles" : "tag",
        }),
      });
      dispatchUangkuRefresh();
      onSaved();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal menambahkan Kategori."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-[65] flex items-center justify-center bg-black/75 p-4"
      data-testid="category-form-modal"
      role="dialog"
    >
      <div className="sticker-card-lg w-full max-w-md overflow-hidden rounded-3xl bg-[#222226]">
        <div className="bg-plum-dots flex items-center justify-between border-b-[2.5px] border-[#111111] px-5 py-4">
          <h2 className="font-display text-xl font-bold text-white">
            Tambah Kategori Kustom
          </h2>
          <button
            aria-label="Tutup modal Kategori"
            className="sticker-btn flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#111111]"
            onClick={onClose}
            type="button"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form className="space-y-4 p-5" onSubmit={handleSubmit}>
          <div className="flex gap-2">
            <button
              className={`sticker-btn flex-1 rounded-full py-2 text-xs font-extrabold ${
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
              className={`sticker-btn flex-1 rounded-full py-2 text-xs font-extrabold ${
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
              className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-sm font-bold text-[#111111]"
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
                  aria-label={`Warna ${swatch}`}
                  className={`h-8 w-8 rounded-full border-2 border-[#111111] ${
                    color === swatch ? "scale-110 ring-2 ring-white" : ""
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
            <div className="rounded-xl border-2 border-[#111111] bg-[#E85D26] px-3.5 py-2 text-xs font-bold text-[#111111]">
              {error}
            </div>
          ) : null}

          <div className="flex justify-end gap-2">
            <button
              className="sticker-btn rounded-full bg-[#2E2D38] px-4 py-2 text-xs font-bold text-[#FAF8F4]"
              disabled={submitting}
              onClick={onClose}
              type="button"
            >
              Batal
            </button>
            <button
              className="sticker-btn inline-flex items-center gap-1.5 rounded-full bg-[#FFD54F] px-5 py-2 text-sm font-extrabold text-[#111111]"
              data-testid="category-submit-btn"
              disabled={submitting}
              type="submit"
            >
              {submitting ? <Spinner size={14} /> : null}
              Simpan Kategori
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
