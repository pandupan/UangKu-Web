"use client";

import {
  CheckCircle2,
  Download,
  Image as ImageIcon,
  Pencil,
  Search,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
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
import type { StickerSelectOption } from "@/components/uangku/sticker-select";
import { StickerSelect } from "@/components/uangku/sticker-select";
import {
  DebtStatusBadge,
  DomainIcon,
  TRANSACTION_TYPE_META,
  TransactionTypeBadge,
} from "@/components/uangku/stickers";
import type {
  TransactionItem,
  TransactionUndoSnapshot,
} from "@/components/uangku/types";
import { WalletIcon } from "@/components/uangku/wallet-icons";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/shimmer-loader";
import { Spinner } from "@/components/ui/spinner";
import { formatIDR } from "@/lib/accounting";

const ExportModal = lazy(() =>
  import("@/components/uangku/export-modal").then((mod) => ({
    default: mod.ExportModal,
  }))
);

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
): { canReject?: boolean; label: string; mode: SettleModalMode } | null {
  if (
    (tx.type !== "DEBT" && tx.type !== "RECEIVABLE") ||
    tx.debtStatus === "SETTLED" ||
    tx.userId !== currentUserId
  ) {
    return null;
  }

  const isTwoWayPairedTx =
    Boolean(tx.counterpartyUserId) &&
    (Boolean(tx.linkedTransactionId) ||
      (Boolean(activeCoupleSpaceId) &&
        tx.coupleSpaceId === activeCoupleSpaceId));

  if (isTwoWayPairedTx) {
    if (tx.type === "DEBT" && tx.debtStatus === "UNPAID") {
      return { mode: "MARK_PAID", label: "Tandai Sudah Bayar" };
    }
    if (tx.type === "RECEIVABLE" && tx.debtStatus === "PENDING_CONFIRMATION") {
      return {
        mode: "CONFIRM",
        label: "Konfirmasi Terima",
        canReject: true,
      };
    }
    return null;
  }

  return { mode: "SETTLE_EXTERNAL", label: "Tandai Lunas" };
}

function TransactionRowActions({
  tx,
  isOwner,
  deleting,
  rejecting,
  attachmentKey,
  settleAction,
  onDelete,
  onEdit,
  onPreviewAttachment,
  onReject,
  onSettle,
}: {
  attachmentKey: string | null;
  deleting: boolean;
  isOwner: boolean;
  onDelete: (tx: TransactionItem) => void;
  onEdit: (tx: TransactionItem) => void;
  onPreviewAttachment: (key: string) => void;
  onReject: (tx: TransactionItem) => void;
  onSettle: (tx: TransactionItem, mode: SettleModalMode) => void;
  rejecting: boolean;
  settleAction: {
    canReject?: boolean;
    label: string;
    mode: SettleModalMode;
  } | null;
  tx: TransactionItem;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {attachmentKey ? (
        <button
          className="sticker-btn t-btn t-focus inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full bg-[#FAF8F4] px-2.5 py-1 text-[11px] font-bold text-[#111111]"
          data-testid={`tx-view-receipt-${tx.id}`}
          onClick={() => onPreviewAttachment(attachmentKey)}
          type="button"
        >
          <ImageIcon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          <span>Bukti</span>
        </button>
      ) : null}

      {settleAction?.canReject ? (
        <button
          className="sticker-btn t-btn t-focus inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full bg-[#E85D26] px-2.5 py-1 text-[11px] font-extrabold text-[#111111]"
          data-testid={`tx-reject-btn-${tx.id}`}
          disabled={rejecting}
          onClick={() => onReject(tx)}
          type="button"
        >
          {rejecting ? (
            <Spinner size={12} />
          ) : (
            <XCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>Tolak</span>
        </button>
      ) : null}

      {settleAction ? (
        <button
          className={`sticker-btn t-btn t-focus inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[11px] font-extrabold text-[#111111] ${
            settleAction.mode === "MARK_PAID" ? "bg-[#FFD54F]" : "bg-[#8AE8A8]"
          }`}
          data-testid={`tx-settle-btn-${tx.id}`}
          onClick={() => onSettle(tx, settleAction.mode)}
          type="button"
        >
          {settleAction.mode === "CONFIRM" ? (
            <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>{settleAction.label}</span>
        </button>
      ) : null}

      {isOwner && !tx.linkedTransactionId ? (
        <button
          aria-label={`Edit ${tx.description}`}
          className="sticker-btn t-btn t-focus flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#2E2D38] text-[#FAF8F4]"
          data-testid={`tx-edit-btn-${tx.id}`}
          onClick={() => onEdit(tx)}
          type="button"
        >
          <Pencil aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
        </button>
      ) : null}

      {isOwner ? (
        <button
          aria-label={`Hapus ${tx.description}`}
          className="sticker-btn t-btn t-focus flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#E85D26] text-[#111111]"
          data-testid={`tx-delete-btn-${tx.id}`}
          disabled={deleting}
          onClick={() => onDelete(tx)}
          type="button"
        >
          {deleting ? (
            <Spinner size={12} />
          ) : (
            <Trash2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          )}
        </button>
      ) : null}
    </div>
  );
}

function TransactionWalletMeta({
  tx,
  isEachPays,
}: {
  isEachPays: boolean;
  tx: TransactionItem;
}) {
  const counterpartyLabel = tx.counterpartyUser?.name ?? tx.counterpartyName;
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#A8A4B3]">
      <span>{formatDateID(tx.date)}</span>
      {tx.wallet ? (
        <span className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-full bg-[#24242C] px-2 py-0.5 text-[#E5E2EE]">
          <WalletIcon icon={tx.wallet.icon} size="xs" type={tx.wallet.type} />
          <span className="break-words">{tx.wallet.name}</span>
          {tx.targetWallet ? (
            <>
              <span aria-hidden="true">→</span>
              <WalletIcon
                icon={tx.targetWallet.icon}
                size="xs"
                type={tx.targetWallet.type}
              />
              <span className="break-words">{tx.targetWallet.name}</span>
            </>
          ) : null}
        </span>
      ) : null}
      {isEachPays && tx.partnerWallet ? (
        <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-[#24242C] px-2 py-0.5 text-[#E5E2EE]">
          <WalletIcon
            icon={tx.partnerWallet.icon}
            size="xs"
            type={tx.partnerWallet.type}
          />
          <span className="break-words">{tx.partnerWallet.name}</span>
        </span>
      ) : null}
      {tx.category ? <span>· {tx.category.name}</span> : null}
      {counterpartyLabel ? <span>· Pihak: {counterpartyLabel}</span> : null}
    </div>
  );
}

function TransactionRow({
  tx,
  currentUserId,
  activeCoupleSpaceId,
  deleting,
  rejecting,
  onDelete,
  onEdit,
  onPreviewAttachment,
  onReject,
  onSettle,
}: {
  activeCoupleSpaceId: string | null;
  currentUserId: string;
  deleting: boolean;
  onDelete: (tx: TransactionItem) => void;
  onEdit: (tx: TransactionItem) => void;
  onPreviewAttachment: (key: string) => void;
  onReject: (tx: TransactionItem) => void;
  onSettle: (tx: TransactionItem, mode: SettleModalMode) => void;
  rejecting: boolean;
  tx: TransactionItem;
}) {
  const meta = TRANSACTION_TYPE_META[tx.type];
  const isPatungan = tx.splitMode === "EQUAL" || tx.splitMode === "CUSTOM";
  const isEachPays = tx.splitMode === "EACH_PAYS";
  const settleAction = resolveSettleAction(
    tx,
    currentUserId,
    activeCoupleSpaceId
  );
  const isOwner = tx.userId === currentUserId;
  const attachmentKey = tx.receiptKey ?? tx.settlementProofKey;
  const showShares =
    (isPatungan || isEachPays) &&
    tx.payerShareAmount !== null &&
    tx.partnerShareAmount !== null;

  return (
    <li
      className="t-row rounded-2xl border-2 border-[#111111] bg-[#161618] transition-[background-color,border-color] duration-150 ease-out hover:border-[#2E2D38] hover:bg-[#1B1B20]"
      data-state="open"
      data-testid={`transaction-row-${tx.id}`}
    >
      <div className="t-row-clip">
        <div className="t-row-inner flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
          <div className="flex min-w-0 items-start gap-3">
            <span
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-[#111111] text-[#111111]"
              style={{ backgroundColor: tx.category?.color ?? "#FFD54F" }}
            >
              <DomainIcon
                className="h-5 w-5 shrink-0"
                name={
                  tx.type === "TRANSFER"
                    ? "transfer"
                    : (tx.category?.icon ?? "tag")
                }
              />
            </span>

            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-sm font-bold break-words text-[#FAF8F4]">
                {tx.description}
              </p>

              <div className="flex flex-wrap items-center gap-1.5">
                <TransactionTypeBadge isPatungan={isPatungan} type={tx.type} />
                {isEachPays ? (
                  <span className="inline-flex items-center rounded-full border-2 border-[#111111] bg-[#8AE8A8] px-2.5 py-0.5 text-[11px] font-bold text-[#111111]">
                    Bayar Masing-Masing
                  </span>
                ) : null}
                <DebtStatusBadge status={tx.debtStatus} />
                {tx.isCoupleShared && !(isPatungan || isEachPays) ? (
                  <span className="rounded-full border border-[#111111] bg-[#C4B5FD] px-2 py-0.5 text-[10px] font-bold text-[#111111]">
                    Bersama
                  </span>
                ) : null}
              </div>

              <TransactionWalletMeta isEachPays={isEachPays} tx={tx} />

              {showShares ? (
                <p className="font-mono-code text-[11px] break-words text-[#FFD54F]">
                  Porsi pembayar {formatIDR(tx.payerShareAmount ?? 0)} · Porsi
                  pasangan {formatIDR(tx.partnerShareAmount ?? 0)}
                  {isEachPays ? " · Potong dompet berdua" : ""}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex min-w-0 shrink-0 flex-wrap items-center justify-between gap-2 sm:flex-col sm:items-end">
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
              onReject={onReject}
              onSettle={onSettle}
              rejecting={rejecting}
              settleAction={settleAction}
              tx={tx}
            />
          </div>
        </div>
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
    showUndoToast,
  } = useUangkuShell();
  const currentUserId = user?.id ?? "";

  const [month, setMonth] = useState(getCurrentMonthKey);
  const [activeFilter, setActiveFilter] = useState<FilterTab>("ALL");
  const [walletFilter, setWalletFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [coupleOnly, setCoupleOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [exportOpen, setExportOpen] = useState(false);
  const [exportLoaded, setExportLoaded] = useState(false);

  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);

  const [settleTx, setSettleTx] = useState<TransactionItem | null>(null);
  const [settleMode, setSettleMode] =
    useState<SettleModalMode>("SETTLE_EXTERNAL");
  const [previewKey, setPreviewKey] = useState<string | null>(null);

  const walletFilterOptions = useMemo<StickerSelectOption[]>(
    () => [
      { value: "", label: "Semua Dompet" },
      ...wallets
        .filter((w) => !w.isArchived)
        .map((w) => ({
          value: w.id,
          label: w.name,
          subtitle: formatIDR(w.balance),
          icon: <WalletIcon icon={w.icon} size="xs" type={w.type} />,
        })),
    ],
    [wallets]
  );

  const categoryFilterOptions = useMemo<StickerSelectOption[]>(
    () => [
      { value: "", label: "Semua Kategori" },
      ...categories.map((c) => ({
        value: c.id,
        label: c.name,
        subtitle: c.kind === "INCOME" ? "Pemasukan" : "Pengeluaran",
        colorDot: c.color,
      })),
    ],
    [categories]
  );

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
        err instanceof Error ? err.message : "Gagal memuat daftar transaksi."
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
      const res = await apiFetch<{
        deletedIds?: string[];
        undoSnapshot?: TransactionUndoSnapshot[];
      }>(`/api/transactions/${tx.id}`, { method: "DELETE" });

      const removedIds = new Set(res.deletedIds ?? [tx.id]);
      setTransactions((prev) => prev.filter((row) => !removedIds.has(row.id)));
      dispatchUangkuRefresh();

      if (res.undoSnapshot && res.undoSnapshot.length > 0) {
        showUndoToast({
          message: "Transaksi dihapus.",
          snapshot: res.undoSnapshot,
          onRestored: () => {
            void loadTransactions();
          },
        });
      } else {
        await loadTransactions();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal menghapus transaksi."
      );
    } finally {
      setDeletingId(null);
    }
  }

  async function handleRejectSettlement(tx: TransactionItem) {
    setRejectingId(tx.id);
    setError(null);
    try {
      await apiFetch(`/api/transactions/${tx.id}/settle`, {
        method: "POST",
        body: JSON.stringify({ action: "REJECT" }),
      });
      dispatchUangkuRefresh();
      await loadTransactions();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menolak pelunasan.");
    } finally {
      setRejectingId(null);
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
                className="sticker-btn t-btn t-focus rounded-full bg-[#FFD54F] px-4 py-2 text-xs font-extrabold text-[#111111]"
                onClick={() => openTransactionModal()}
                type="button"
              >
                + Catat Transaksi
              </button>
            }
            text="Tidak ada transaksi yang cocok dengan filter saat ini."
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
            onReject={(target) => void handleRejectSettlement(target)}
            onSettle={(target, mode) => {
              setSettleMode(mode);
              setSettleTx(target);
            }}
            rejecting={rejectingId === tx.id}
            tx={tx}
          />
        ))}
      </ul>
    );
  }

  return (
    <>
      <div className="t-page-enter space-y-6" data-testid="transactions-page">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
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
              className="sticker-btn t-btn t-focus inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#FAF8F4] px-4 py-2 text-xs font-extrabold text-[#111111]"
              data-testid="open-export-btn"
              onClick={() => {
                setExportLoaded(true);
                setExportOpen(true);
              }}
              type="button"
            >
              <Download aria-hidden="true" className="h-4 w-4 shrink-0" />
              <span>Ekspor / Laporan</span>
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
                  aria-pressed={active}
                  className={`sticker-btn t-btn t-focus min-h-9 rounded-full px-3.5 py-1.5 text-xs font-extrabold ${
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
                aria-pressed={coupleOnly}
                className={`sticker-btn t-btn t-focus min-h-9 rounded-full px-3.5 py-1.5 text-xs font-extrabold ${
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
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 shrink-0 -translate-y-1/2 text-[#524E5E]"
              />
              <input
                aria-label="Cari transaksi"
                className="t-focus w-full rounded-2xl border-[2.5px] border-[#111111] bg-[#FAF8F4] py-2.5 pr-3.5 pl-10 text-base font-semibold text-[#111111] placeholder:text-[#787484] sm:text-sm"
                data-testid="transactions-search-input"
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari deskripsi atau kontak..."
                type="search"
                value={search}
              />
            </div>

            <div className="md:col-span-3">
              <StickerSelect
                id="transactions-wallet-filter"
                onChange={setWalletFilter}
                options={walletFilterOptions}
                placeholder="Semua Dompet"
                triggerTestId="transactions-wallet-filter"
                value={walletFilter}
              />
            </div>

            <div className="md:col-span-3">
              <StickerSelect
                id="transactions-category-filter"
                onChange={setCategoryFilter}
                options={categoryFilterOptions}
                placeholder="Semua Kategori"
                triggerTestId="transactions-category-filter"
                value={categoryFilter}
              />
            </div>
          </div>
        </div>

        {error ? (
          <div
            className="sticker-card-sm rounded-2xl bg-[#E85D26] px-4 py-3 text-sm font-bold text-[#111111]"
            role="alert"
          >
            {error}
          </div>
        ) : null}

        <div className="sticker-card rounded-3xl bg-[#222226] p-5">
          {renderTransactionBody()}
        </div>
      </div>

      {exportLoaded ? (
        <Suspense fallback={null}>
          <ExportModal
            defaultMonth={month === "ALL" ? getCurrentMonthKey() : month}
            onClose={() => setExportOpen(false)}
            open={exportOpen}
          />
        </Suspense>
      ) : null}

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
    </>
  );
}

export default function TransactionsPage() {
  return (
    <AppShell>
      <TransactionsContent />
    </AppShell>
  );
}
