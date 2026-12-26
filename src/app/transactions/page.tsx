"use client";

import {
  CheckCircle2,
  Image as ImageIcon,
  Mic,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  apiFetch,
  dispatchUangkuRefresh,
  formatDateID,
  getCurrentMonthKey,
  useUangkuRefresh,
} from "@/components/uangku/api";
import { AppShell, useUangkuShell } from "@/components/uangku/app-shell";
import { MonthPicker } from "@/components/uangku/month-picker";
import { ReceiptPreviewModal } from "@/components/uangku/receipt-preview-modal";
import type { SettleModalMode } from "@/components/uangku/settle-modal";
import { SettleModal } from "@/components/uangku/settle-modal";
import {
  DebtStatusBadge,
  DomainIcon,
  TRANSACTION_TYPE_META,
  TransactionTypeBadge,
} from "@/components/uangku/stickers";
import type { TransactionItem } from "@/components/uangku/types";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/shimmer-loader";
import { Spinner } from "@/components/ui/spinner";
import { formatIDR } from "@/lib/accounting";

type FilterTab =
  "ALL" | "EXPENSE" | "INCOME" | "TRANSFER" | "DEBT" | "RECEIVABLE" | "UNPAID";

const FILTER_PILLS: readonly { id: FilterTab; label: string }[] = [
  { id: "ALL", label: "Semua" },
  { id: "EXPENSE", label: "Pengeluaran" },
  { id: "INCOME", label: "Pemasukan" },
  { id: "TRANSFER", label: "Transfer" },
  { id: "DEBT", label: "Hutang" },
  { id: "RECEIVABLE", label: "Piutang" },
  { id: "UNPAID", label: "Belum Lunas" },
];

function resolveSettleAction(
  tx: TransactionItem,
  currentUserId: string,
  activeCoupleSpaceId: string | null
): { label: string; mode: SettleModalMode } | null {
  if (
    (tx.type !== "DEBT" && tx.type !== "RECEIVABLE") ||
    tx.debtStatus === "SETTLED" ||
    tx.userId !== currentUserId
  ) {
    return null;
  }

  const isActivePartnerTx =
    Boolean(tx.counterpartyUserId) &&
    Boolean(activeCoupleSpaceId) &&
    tx.coupleSpaceId === activeCoupleSpaceId;

  if (isActivePartnerTx) {
    if (tx.type === "DEBT" && tx.debtStatus === "UNPAID") {
      return { mode: "MARK_PAID", label: "Tandai Sudah Bayar" };
    }
    if (tx.type === "RECEIVABLE" && tx.debtStatus === "PENDING_CONFIRMATION") {
      return { mode: "CONFIRM", label: "Konfirmasi Terima" };
    }
    return null;
  }

  return { mode: "SETTLE_EXTERNAL", label: "Tandai Lunas" };
}

function buildTransactionMetaLine(tx: TransactionItem): string {
  const parts = [formatDateID(tx.date)];
  if (tx.wallet) {
    const flow = tx.targetWallet
      ? `${tx.wallet.name} → ${tx.targetWallet.name}`
      : tx.wallet.name;
    parts.push(flow);
  }
  if (tx.category) {
    parts.push(tx.category.name);
  }
  const counterpartyLabel = tx.counterpartyUser?.name ?? tx.counterpartyName;
  if (counterpartyLabel) {
    parts.push(`Pihak: ${counterpartyLabel}`);
  }
  return parts.join(" · ");
}

function TransactionRowActions({
  tx,
  isOwner,
  deleting,
  attachmentKey,
  settleAction,
  onDelete,
  onEdit,
  onPreviewAttachment,
  onSettle,
}: {
  attachmentKey: string | null;
  deleting: boolean;
  isOwner: boolean;
  onDelete: (tx: TransactionItem) => void;
  onEdit: (tx: TransactionItem) => void;
  onPreviewAttachment: (key: string) => void;
  onSettle: (tx: TransactionItem, mode: SettleModalMode) => void;
  settleAction: { label: string; mode: SettleModalMode } | null;
  tx: TransactionItem;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {attachmentKey ? (
        <button
          className="sticker-btn inline-flex items-center gap-1 rounded-full bg-[#FAF8F4] px-2.5 py-1 text-[11px] font-bold text-[#111111]"
          data-testid={`tx-view-receipt-${tx.id}`}
          onClick={() => onPreviewAttachment(attachmentKey)}
          type="button"
        >
          <ImageIcon className="h-3.5 w-3.5" />
          Bukti
        </button>
      ) : null}

      {settleAction ? (
        <button
          className={`sticker-btn inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-extrabold text-[#111111] ${
            settleAction.mode === "MARK_PAID" ? "bg-[#FFD54F]" : "bg-[#8AE8A8]"
          }`}
          data-testid={`tx-settle-btn-${tx.id}`}
          onClick={() => onSettle(tx, settleAction.mode)}
          type="button"
        >
          {settleAction.mode === "CONFIRM" ? (
            <ShieldCheck className="h-3.5 w-3.5" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5" />
          )}
          {settleAction.label}
        </button>
      ) : null}

      {isOwner && !tx.linkedTransactionId ? (
        <button
          aria-label={`Edit ${tx.description}`}
          className="sticker-btn flex h-7 w-7 items-center justify-center rounded-full bg-[#2E2D38] text-[#FAF8F4]"
          data-testid={`tx-edit-btn-${tx.id}`}
          onClick={() => onEdit(tx)}
          type="button"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
      ) : null}

      {isOwner ? (
        <button
          aria-label={`Hapus ${tx.description}`}
          className="sticker-btn flex h-7 w-7 items-center justify-center rounded-full bg-[#E85D26] text-[#111111]"
          data-testid={`tx-delete-btn-${tx.id}`}
          disabled={deleting}
          onClick={() => onDelete(tx)}
          type="button"
        >
          {deleting ? (
            <Spinner size={12} />
          ) : (
            <Trash2 className="h-3.5 w-3.5" />
          )}
        </button>
      ) : null}
    </div>
  );
}

function TransactionRow({
  tx,
  currentUserId,
  activeCoupleSpaceId,
  deleting,
  onDelete,
  onEdit,
  onPreviewAttachment,
  onSettle,
}: {
  activeCoupleSpaceId: string | null;
  currentUserId: string;
  deleting: boolean;
  onDelete: (tx: TransactionItem) => void;
  onEdit: (tx: TransactionItem) => void;
  onPreviewAttachment: (key: string) => void;
  onSettle: (tx: TransactionItem, mode: SettleModalMode) => void;
  tx: TransactionItem;
}) {
  const meta = TRANSACTION_TYPE_META[tx.type];
  const isPatungan = tx.splitMode === "EQUAL" || tx.splitMode === "CUSTOM";
  const settleAction = resolveSettleAction(
    tx,
    currentUserId,
    activeCoupleSpaceId
  );
  const isOwner = tx.userId === currentUserId;
  const attachmentKey = tx.receiptKey ?? tx.settlementProofKey;
  const showShares =
    isPatungan &&
    tx.payerShareAmount !== null &&
    tx.partnerShareAmount !== null;

  return (
    <li
      className="flex flex-col justify-between gap-3 rounded-2xl border-2 border-[#111111] bg-[#161618] p-4 sm:flex-row sm:items-center"
      data-testid={`transaction-row-${tx.id}`}
    >
      <div className="flex min-w-0 items-start gap-3">
        <span
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-[#111111] text-[#111111]"
          style={{ backgroundColor: tx.category?.color ?? "#FFD54F" }}
        >
          <DomainIcon
            className="h-5 w-5"
            name={
              tx.type === "TRANSFER" ? "transfer" : (tx.category?.icon ?? "tag")
            }
          />
        </span>

        <div className="min-w-0 space-y-1">
          <p className="text-sm font-bold text-[#FAF8F4]">{tx.description}</p>

          <div className="flex flex-wrap items-center gap-1.5">
            <TransactionTypeBadge isPatungan={isPatungan} type={tx.type} />
            <DebtStatusBadge status={tx.debtStatus} />
            {tx.isCoupleShared && !isPatungan ? (
              <span className="rounded-full border border-[#111111] bg-[#C4B5FD] px-2 py-0.5 text-[10px] font-bold text-[#111111]">
                Bersama
              </span>
            ) : null}
          </div>

          <p className="text-xs text-[#A8A4B3]">
            {buildTransactionMetaLine(tx)}
          </p>

          {showShares ? (
            <p className="font-mono-code text-[11px] text-[#FFD54F]">
              Porsi pembayar {formatIDR(tx.payerShareAmount ?? 0)} · Porsi
              pasangan {formatIDR(tx.partnerShareAmount ?? 0)}
            </p>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 sm:flex-col sm:items-end">
        <span
          className={`font-display text-xl font-bold tabular-nums ${meta.textOnDark}`}
        >
          {meta.sign}
          {formatIDR(tx.amount)}
        </span>

        <TransactionRowActions
          attachmentKey={attachmentKey}
          deleting={deleting}
          isOwner={isOwner}
          onDelete={onDelete}
          onEdit={onEdit}
          onPreviewAttachment={onPreviewAttachment}
          onSettle={onSettle}
          settleAction={settleAction}
          tx={tx}
        />
      </div>
    </li>
  );
}

function TransactionsContent() {
  const {
    user,
    wallets,
    categories,
    activeCoupleSpace,
    openTransactionModal,
    openVoiceModal,
  } = useUangkuShell();
  const currentUserId = user?.id ?? "";

  const [month, setMonth] = useState(getCurrentMonthKey);
  const [activeFilter, setActiveFilter] = useState<FilterTab>("ALL");
  const [walletFilter, setWalletFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [coupleOnly, setCoupleOnly] = useState(false);
  const [search, setSearch] = useState("");

  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [settleTx, setSettleTx] = useState<TransactionItem | null>(null);
  const [settleMode, setSettleMode] =
    useState<SettleModalMode>("SETTLE_EXTERNAL");
  const [previewKey, setPreviewKey] = useState<string | null>(null);

  const queryUrl = useMemo(() => {
    const params = new URLSearchParams();
    if (month !== "ALL") {
      params.set("month", month);
    }
    if (activeFilter === "UNPAID") {
      params.set("debtStatus", "UNPAID");
    } else if (activeFilter !== "ALL") {
      params.set("type", activeFilter);
    }
    if (walletFilter) {
      params.set("walletId", walletFilter);
    }
    if (categoryFilter) {
      params.set("categoryId", categoryFilter);
    }
    if (coupleOnly) {
      params.set("coupleOnly", "true");
    }
    if (search.trim()) {
      params.set("search", search.trim());
    }
    params.set("limit", "100");
    return `/api/transactions?${params.toString()}`;
  }, [month, activeFilter, walletFilter, categoryFilter, coupleOnly, search]);

  const loadTransactions = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch<{ transactions: TransactionItem[] }>(queryUrl);
      setTransactions(res.transactions);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memuat daftar Transaksi."
      );
    } finally {
      setLoading(false);
    }
  }, [queryUrl]);

  useEffect(() => {
    setLoading(true);
    void loadTransactions();
  }, [loadTransactions]);

  useUangkuRefresh(
    useCallback(() => {
      void loadTransactions();
    }, [loadTransactions])
  );

  async function handleDelete(tx: TransactionItem) {
    setDeletingId(tx.id);
    setError(null);
    try {
      await apiFetch(`/api/transactions/${tx.id}`, { method: "DELETE" });
      dispatchUangkuRefresh();
      await loadTransactions();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal menghapus Transaksi."
      );
    } finally {
      setDeletingId(null);
    }
  }

  const myUsableWallets = wallets.filter(
    (w) => !w.isArchived && (w.userId === currentUserId || w.type === "SHARED")
  );

  function renderTransactionBody() {
    if (loading) {
      return (
        <div className="space-y-3">
          <Skeleton height={72} radius={16} />
          <Skeleton height={72} radius={16} />
          <Skeleton height={72} radius={16} />
        </div>
      );
    }
    if (transactions.length === 0) {
      return (
        <div className="uangku-empty">
          <EmptyState
            action={
              <button
                className="sticker-btn rounded-full bg-[#FFD54F] px-4 py-2 text-xs font-extrabold text-[#111111]"
                onClick={() => openTransactionModal()}
                type="button"
              >
                + Catat Transaksi
              </button>
            }
            text="Tidak ada Transaksi yang cocok dengan filter saat ini."
            title="Belum ada Transaksi"
          />
        </div>
      );
    }
    return (
      <ul className="space-y-3" data-testid="transactions-list">
        {transactions.map((tx) => (
          <TransactionRow
            activeCoupleSpaceId={activeCoupleSpace?.id ?? null}
            currentUserId={currentUserId}
            deleting={deletingId === tx.id}
            key={tx.id}
            onDelete={(target) => void handleDelete(target)}
            onEdit={(target) => openTransactionModal(null, target)}
            onPreviewAttachment={setPreviewKey}
            onSettle={(target, mode) => {
              setSettleMode(mode);
              setSettleTx(target);
            }}
            tx={tx}
          />
        ))}
      </ul>
    );
  }

  return (
    <div className="space-y-6" data-testid="transactions-page">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold tracking-wider text-[#FFD54F] uppercase">
            Arus Kas · Hutang & Piutang
          </p>
          <h1 className="font-display text-3xl font-bold text-[#FAF8F4] sm:text-4xl">
            Riwayat Transaksi
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <MonthPicker allowAll month={month} onChange={setMonth} />
          <button
            className="sticker-btn inline-flex items-center gap-1.5 rounded-full bg-[#FFD54F] px-4 py-2 text-xs font-extrabold text-[#111111]"
            data-testid="transactions-add-btn"
            onClick={() => openTransactionModal()}
            type="button"
          >
            <Plus className="h-4 w-4" />
            Catat Manual
          </button>
          <button
            className="sticker-btn inline-flex items-center gap-1.5 rounded-full bg-[#111111] px-4 py-2 text-xs font-extrabold text-white"
            onClick={openVoiceModal}
            type="button"
          >
            <Mic className="h-4 w-4 text-[#FFD54F]" />
            Catat Suara
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="sticker-card space-y-4 rounded-3xl bg-[#222226] p-5">
        <div className="flex flex-wrap items-center gap-2">
          {FILTER_PILLS.map((pill) => {
            const active = activeFilter === pill.id;
            return (
              <button
                className={`sticker-btn rounded-full px-3.5 py-1.5 text-xs font-extrabold ${
                  active
                    ? "bg-[#FFD54F] text-[#111111]"
                    : "bg-[#161618] text-[#FAF8F4]"
                }`}
                data-testid={`filter-pill-${pill.id}`}
                key={pill.id}
                onClick={() => setActiveFilter(pill.id)}
                type="button"
              >
                {pill.label}
              </button>
            );
          })}

          {activeCoupleSpace ? (
            <button
              className={`sticker-btn rounded-full px-3.5 py-1.5 text-xs font-extrabold ${
                coupleOnly
                  ? "bg-[#A78BFA] text-[#111111]"
                  : "bg-[#161618] text-[#D0CCDC]"
              }`}
              data-testid="filter-couple-only"
              onClick={() => setCoupleOnly((prev) => !prev)}
              type="button"
            >
              Hanya Bersama
            </button>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-6">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#524E5E]" />
            <input
              className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] py-2 pr-3.5 pl-10 text-sm font-semibold text-[#111111] placeholder:text-[#787484]"
              data-testid="transactions-search-input"
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari deskripsi, nama kontak, atau catatan..."
              type="search"
              value={search}
            />
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter Dompet"
              className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3 py-2 text-sm font-bold text-[#111111]"
              data-testid="transactions-wallet-filter"
              onChange={(e) => setWalletFilter(e.target.value)}
              value={walletFilter}
            >
              <option value="">Semua Dompet</option>
              {wallets
                .filter((w) => !w.isArchived)
                .map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter Kategori"
              className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3 py-2 text-sm font-bold text-[#111111]"
              data-testid="transactions-category-filter"
              onChange={(e) => setCategoryFilter(e.target.value)}
              value={categoryFilter}
            >
              <option value="">Semua Kategori</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.kind === "INCOME" ? "Masuk" : "Keluar"})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {error ? (
        <div className="sticker-card-sm rounded-2xl bg-[#E85D26] px-4 py-3 text-sm font-bold text-[#111111]">
          {error}
        </div>
      ) : null}

      <div className="sticker-card rounded-3xl bg-[#222226] p-5">
        {renderTransactionBody()}
      </div>

      <SettleModal
        mode={settleMode}
        onClose={() => setSettleTx(null)}
        onSuccess={() => void loadTransactions()}
        transaction={settleTx}
        wallets={myUsableWallets}
      />

      <ReceiptPreviewModal
        fileKey={previewKey}
        onClose={() => setPreviewKey(null)}
        title="Lampiran Bukti Transaksi"
      />
    </div>
  );
}

export default function TransactionsPage() {
  return (
    <AppShell>
      <TransactionsContent />
    </AppShell>
  );
}
