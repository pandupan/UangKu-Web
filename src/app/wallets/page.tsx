"use client";

import {
  ArrowLeftRight,
  Download,
  Pencil,
  Plus,
  Trash2,
  Users,
  Wallet,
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
  getCurrentMonthKey,
  getWalletTypeInfo,
  useUangkuRefresh,
} from "@/components/uangku/api";
import { AppShell, useUangkuShell } from "@/components/uangku/app-shell";
import { MonthPicker } from "@/components/uangku/month-picker";
import { RecurringSection } from "@/components/uangku/recurring-section";
import { DomainIcon } from "@/components/uangku/stickers";
import type {
  BudgetItem,
  CategoryItem,
  WalletItem,
} from "@/components/uangku/types";
import { WalletIcon } from "@/components/uangku/wallet-icons";
import {
  BudgetFormModal,
  CategoryFormModal,
  TransferModal,
  WalletFormModal,
} from "@/components/uangku/wallet-modals";
import { EmptyState } from "@/components/ui/empty-state";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/shimmer-loader";
import { Switch } from "@/components/ui/switch";
import { formatIDR } from "@/lib/accounting";

const ExportModal = lazy(() =>
  import("@/components/uangku/export-modal").then((mod) => ({
    default: mod.ExportModal,
  }))
);

function getBudgetStyle(status: "SAFE" | "WARNING" | "EXCEEDED"): {
  badge: string;
  bar: string;
  label: string;
} {
  if (status === "EXCEEDED") {
    return {
      bar: "bg-[#E85D26]",
      badge: "bg-[#E85D26] text-[#111111]",
      label: "Melebihi Batas",
    };
  }
  if (status === "WARNING") {
    return {
      bar: "bg-[#FFD54F]",
      badge: "bg-[#FFD54F] text-[#111111]",
      label: "Hampir Penuh",
    };
  }
  return {
    bar: "bg-[#8AE8A8]",
    badge: "bg-[#8AE8A8] text-[#111111]",
    label: "Aman",
  };
}

function WalletCardFooter({
  wallet,
  isSharedType,
  isOwnWallet,
  onToggleShare,
}: {
  isOwnWallet: boolean;
  isSharedType: boolean;
  onToggleShare: (wallet: WalletItem, next: boolean) => void;
  wallet: WalletItem;
}) {
  if (isSharedType) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#111111] bg-[#FFD54F] px-3 py-1 text-[11px] font-extrabold text-[#111111]">
        <Users aria-hidden="true" className="h-3.5 w-3.5" />
        <span>Dompet Bersama</span>
      </span>
    );
  }
  if (isOwnWallet) {
    return (
      <div className="uangku-switch">
        <Switch
          checked={wallet.isSharedWithPartner}
          data-testid={`wallet-share-toggle-${wallet.id}`}
          label="Bagikan ke Pasangan"
          onChange={(e) => onToggleShare(wallet, e.target.checked)}
          placement="end"
          size="sm"
        />
      </div>
    );
  }
  return (
    <span className="text-xs font-semibold text-[#C4B5FD]">
      Dibagikan oleh {wallet.user?.name ?? "Pasangan"}
    </span>
  );
}

function WalletsContent() {
  const { user, activeCoupleSpace, refreshShellMeta } = useUangkuShell();
  const currentUserId = user?.id ?? "";

  const [month, setMonth] = useState(getCurrentMonthKey);
  const [wallets, setWallets] = useState<WalletItem[]>([]);
  const [budgets, setBudgets] = useState<BudgetItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [catTab, setCatTab] = useState<"EXPENSE" | "INCOME">("EXPENSE");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [editingWallet, setEditingWallet] = useState<WalletItem | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<BudgetItem | null>(null);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportLoaded, setExportLoaded] = useState(false);

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [wRes, bRes, cRes] = await Promise.all([
        apiFetch<{
          partnerSharedWallets?: WalletItem[];
          wallets: WalletItem[];
        }>("/api/wallets"),
        apiFetch<{ budgets: BudgetItem[]; month: string }>(
          `/api/budgets?month=${encodeURIComponent(month)}`
        ),
        apiFetch<{ categories: CategoryItem[] }>("/api/categories"),
      ]);
      const combinedWallets = [
        ...(wRes.wallets ?? []),
        ...(wRes.partnerSharedWallets ?? []),
      ];
      const uniqueWallets = Array.from(
        new Map(combinedWallets.map((w) => [w.id, w])).values()
      );
      setWallets(uniqueWallets);
      setBudgets(bRes.budgets ?? []);
      setCategories(cRes.categories ?? []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal memuat data dompet dan anggaran."
      );
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    setLoading(true);
    void loadAll();
  }, [loadAll]);

  useUangkuRefresh(
    useCallback(() => {
      void loadAll();
    }, [loadAll])
  );

  const activeWallets = useMemo(
    () => wallets.filter((w) => !w.isArchived),
    [wallets]
  );

  const myUsableWallets = useMemo(
    () =>
      activeWallets.filter(
        (w) => w.userId === currentUserId || w.type === "SHARED"
      ),
    [activeWallets, currentUserId]
  );

  const totalPersonalBalance = useMemo(
    () =>
      activeWallets
        .filter((w) => w.userId === currentUserId && w.type !== "SHARED")
        .reduce((sum, w) => sum + w.balance, 0),
    [activeWallets, currentUserId]
  );

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.kind === "EXPENSE"),
    [categories]
  );

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.kind === catTab),
    [categories, catTab]
  );

  async function handleToggleShareWallet(wallet: WalletItem, next: boolean) {
    setError(null);
    try {
      await apiFetch(`/api/wallets/${wallet.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isSharedWithPartner: next }),
      });
      dispatchUangkuRefresh();
      await loadAll();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal mengubah status berbagi dompet."
      );
    }
  }

  async function handleDeleteWallet(wallet: WalletItem) {
    setError(null);
    try {
      await apiFetch(`/api/wallets/${wallet.id}`, { method: "DELETE" });
      dispatchUangkuRefresh();
      await refreshShellMeta();
      await loadAll();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal mengarsipkan dompet."
      );
    }
  }

  async function handleDeleteBudget(budgetId: string) {
    setError(null);
    try {
      await apiFetch(`/api/budgets/${budgetId}`, { method: "DELETE" });
      dispatchUangkuRefresh();
      await loadAll();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal menghapus anggaran."
      );
    }
  }

  async function handleDeleteCategory(categoryId: string) {
    setError(null);
    try {
      await apiFetch(`/api/categories/${categoryId}`, { method: "DELETE" });
      dispatchUangkuRefresh();
      await refreshShellMeta();
      await loadAll();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal menghapus kategori."
      );
    }
  }

  return (
    <div className="space-y-8" data-testid="wallets-page">
      {/* Header & Summary */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold tracking-wider text-[#FFD54F] uppercase">
            Multi-Dompet · Anggaran · Kategori
          </p>
          <h1 className="font-display text-3xl font-bold text-[#FAF8F4] sm:text-4xl">
            Dompet & Anggaran
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            className="sticker-btn t-btn t-focus inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#222226] px-4 py-2 text-xs font-extrabold text-[#FAF8F4] hover:bg-[#2E2D38]"
            data-testid="open-export-btn"
            onClick={() => {
              setExportLoaded(true);
              setExportOpen(true);
            }}
            type="button"
          >
            <Download aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span>Laporan</span>
          </button>
          <button
            className="sticker-btn t-btn inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#C4B5FD] px-4 py-2 text-xs font-extrabold text-[#111111]"
            data-testid="wallets-transfer-btn"
            disabled={activeWallets.length < 2}
            onClick={() => setTransferOpen(true)}
            type="button"
          >
            <ArrowLeftRight aria-hidden="true" className="h-4 w-4" />
            <span>Transfer antar Dompet</span>
          </button>
          <button
            className="sticker-btn t-btn inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#FFD54F] px-4 py-2 text-xs font-extrabold text-[#111111]"
            data-testid="wallets-add-btn"
            onClick={() => {
              setEditingWallet(null);
              setWalletModalOpen(true);
            }}
            type="button"
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            <span>Tambah Dompet</span>
          </button>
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

      {/* Multi-Dompet Grid */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="sticker-card-sm flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFD54F] text-[#111111]">
              <Wallet aria-hidden="true" className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-display text-2xl font-bold text-[#FAF8F4]">
                Daftar Dompet
              </h2>
              <p className="text-xs text-[#A8A4B3]">
                Total Saldo Pribadi:{" "}
                <strong className="text-[#FFD54F] tabular-nums">
                  {formatIDR(totalPersonalBalance)}
                </strong>
              </p>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Skeleton height={180} radius={24} />
            <Skeleton height={180} radius={24} />
            <Skeleton height={180} radius={24} />
          </div>
        ) : (
          <div
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
            data-testid="wallets-grid"
          >
            {activeWallets.map((wallet) => {
              const meta = getWalletTypeInfo(wallet.type);
              const isSharedType = wallet.type === "SHARED";
              const isOwnWallet = wallet.userId === currentUserId;
              const topStripColor = wallet.color || meta.accent;

              return (
                <div
                  className={`sticker-card flex flex-col justify-between overflow-hidden rounded-3xl ${
                    isSharedType ? "bg-topo-navy" : "bg-[#222226]"
                  }`}
                  data-testid={`wallet-card-${wallet.id}`}
                  key={wallet.id}
                >
                  {/* 12px Top Color Strip */}
                  <div
                    className="h-3 border-b-2 border-[#111111]"
                    style={{ backgroundColor: topStripColor }}
                  />

                  <div className="flex flex-1 flex-col justify-between p-5">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <WalletIcon
                            icon={wallet.icon}
                            size="md"
                            type={wallet.type}
                          />
                          <div className="min-w-0">
                            <h3 className="font-display truncate text-lg font-bold text-[#FAF8F4]">
                              {wallet.name}
                            </h3>
                            <span className="font-mono-code inline-block rounded-full border border-[#111111] bg-[#161618] px-2 py-0.5 text-[10px] font-bold text-[#FFD54F]">
                              {meta.code}
                            </span>
                          </div>
                        </div>

                        {isOwnWallet ? (
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              aria-label={`Edit ${wallet.name}`}
                              className="sticker-btn t-btn flex h-8 w-8 items-center justify-center rounded-full bg-[#2E2D38] text-[#FAF8F4]"
                              data-testid={`wallet-edit-btn-${wallet.id}`}
                              onClick={() => {
                                setEditingWallet(wallet);
                                setWalletModalOpen(true);
                              }}
                              type="button"
                            >
                              <Pencil
                                aria-hidden="true"
                                className="h-3.5 w-3.5"
                              />
                            </button>
                            <button
                              aria-label={`Arsipkan ${wallet.name}`}
                              className="sticker-btn t-btn flex h-8 w-8 items-center justify-center rounded-full bg-[#E85D26] text-[#111111]"
                              data-testid={`wallet-delete-btn-${wallet.id}`}
                              onClick={() => void handleDeleteWallet(wallet)}
                              type="button"
                            >
                              <Trash2
                                aria-hidden="true"
                                className="h-3.5 w-3.5"
                              />
                            </button>
                          </div>
                        ) : null}
                      </div>

                      <p
                        className="font-display mt-5 text-3xl font-bold text-[#FAF8F4] tabular-nums"
                        data-testid={`wallet-balance-${wallet.id}`}
                      >
                        {formatIDR(wallet.balance)}
                      </p>
                    </div>

                    <div className="mt-4 border-t border-white/10 pt-3">
                      <WalletCardFooter
                        isOwnWallet={isOwnWallet}
                        isSharedType={isSharedType}
                        onToggleShare={(w, next) =>
                          void handleToggleShareWallet(w, next)
                        }
                        wallet={wallet}
                      />
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Dashed '+' Add Wallet Slot */}
            <button
              className="t-focus flex min-h-[190px] cursor-pointer flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-[#7F7B8F] bg-[#1C1C22]/70 p-6 text-center transition-[border-color,background-color] duration-150 ease-out hover:border-[#FFD54F] hover:bg-[#22222A]"
              data-testid="wallets-dashed-add-slot"
              onClick={() => {
                setEditingWallet(null);
                setWalletModalOpen(true);
              }}
              type="button"
            >
              <span className="sticker-card-sm flex h-12 w-12 items-center justify-center rounded-full bg-white text-[#111111]">
                <Plus aria-hidden="true" className="h-6 w-6" />
              </span>
              <div>
                <p className="font-display text-base font-bold text-[#FAF8F4]">
                  Tambah Dompet Baru
                </p>
                <p className="text-xs text-[#A8A4B3]">
                  Tunai, Bank, E-Wallet, Investasi, atau Dompet Bersama
                </p>
              </div>
            </button>
          </div>
        )}
      </section>

      {/* Anggaran Bulanan Section */}
      <section className="sticker-card rounded-3xl bg-[#222226] p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#FAF8F4]">
              Anggaran Bulanan
            </h2>
            <p className="text-xs text-[#A8A4B3]">
              Hijau (&lt;75%) · Kuning (75-99%) · Oranye (&ge;100%)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <MonthPicker month={month} onChange={setMonth} />
            <button
              className="sticker-btn t-btn inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#8AE8A8] px-4 py-2 text-xs font-extrabold text-[#111111]"
              data-testid="budgets-add-btn"
              onClick={() => {
                setEditingBudget(null);
                setBudgetModalOpen(true);
              }}
              type="button"
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              <span>Atur Anggaran</span>
            </button>
          </div>
        </div>

        {budgets.length === 0 ? (
          <div className="uangku-empty">
            <EmptyState
              action={
                <button
                  className="sticker-btn t-btn rounded-full bg-[#8AE8A8] px-4 py-2 text-xs font-extrabold text-[#111111]"
                  onClick={() => {
                    setEditingBudget(null);
                    setBudgetModalOpen(true);
                  }}
                  type="button"
                >
                  + Atur Anggaran Pertama
                </button>
              }
              text="Tetapkan batas bulanan per kategori pengeluaran untuk memantau kondisi keuanganmu."
              title="Belum ada Anggaran untuk bulan ini"
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {budgets.map((budget) => {
              const style = getBudgetStyle(budget.status);
              const barPct = Math.min(100, Math.max(4, budget.percentage));
              return (
                <div
                  className="rounded-2xl border-2 border-[#111111] bg-[#161618] p-4"
                  data-testid={`budget-card-${budget.id}`}
                  key={budget.id}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 border-[#111111] text-[#111111]"
                        style={{
                          backgroundColor: budget.category.color || "#FFD54F",
                        }}
                      >
                        <DomainIcon
                          className="h-4 w-4 shrink-0"
                          name={budget.category.icon}
                        />
                      </span>
                      <div className="min-w-0">
                        <h3 className="font-display truncate text-base font-bold text-[#FAF8F4]">
                          {budget.category.name}
                        </h3>
                        <span
                          className={`inline-block rounded-full border border-[#111111] px-2 py-0.5 text-[10px] font-extrabold ${style.badge}`}
                        >
                          {style.label} · {budget.percentage}%
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        aria-label={`Edit anggaran ${budget.category.name}`}
                        className="sticker-btn t-btn flex h-8 w-8 items-center justify-center rounded-full bg-[#2E2D38] text-[#FAF8F4]"
                        onClick={() => {
                          setEditingBudget(budget);
                          setBudgetModalOpen(true);
                        }}
                        type="button"
                      >
                        <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                      </button>
                      <button
                        aria-label={`Hapus anggaran ${budget.category.name}`}
                        className="sticker-btn t-btn flex h-8 w-8 items-center justify-center rounded-full bg-[#E85D26] text-[#111111]"
                        onClick={() => void handleDeleteBudget(budget.id)}
                        type="button"
                      >
                        <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-3.5 h-4 overflow-hidden rounded-full border-2 border-[#111111] bg-[#2B2B34]">
                    <div
                      className={`h-full rounded-full transition-[width] duration-300 ease-out motion-reduce:transition-none ${style.bar}`}
                      style={{ width: `${barPct}%` }}
                    />
                  </div>

                  <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#D0CCDC] tabular-nums">
                      Terpakai:{" "}
                      <strong className="text-white">
                        {formatIDR(budget.spentAmount)}
                      </strong>
                    </span>
                    <span className="text-[#A8A4B3] tabular-nums">
                      {budget.remainingAmount >= 0
                        ? `Sisa ${formatIDR(budget.remainingAmount)}`
                        : `Lebih ${formatIDR(Math.abs(budget.remainingAmount))}`}{" "}
                      / {formatIDR(budget.limitAmount)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Transaksi Berulang Section */}
      <RecurringSection
        categories={categories}
        onChanged={() => void loadAll()}
        wallets={myUsableWallets}
      />

      {/* Kelola Kategori Section */}
      <section className="sticker-card rounded-3xl bg-[#222226] p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#FAF8F4]">
              Kelola Kategori
            </h2>
            <p className="text-xs text-[#A8A4B3]">
              Tambah atau hapus kategori kustom untuk pengeluaran dan pemasukan
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <SegmentedControl
              aria-label="Filter jenis kategori"
              onChange={(val) => setCatTab(val)}
              options={[
                { value: "EXPENSE", label: "Pengeluaran" },
                { value: "INCOME", label: "Pemasukan" },
              ]}
              size="sm"
              value={catTab}
            />
            <button
              className="sticker-btn t-btn inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#FFD54F] px-4 py-1.5 text-xs font-extrabold text-[#111111]"
              data-testid="categories-add-btn"
              onClick={() => setCatModalOpen(true)}
              type="button"
            >
              <Plus aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Tambah Kategori</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {filteredCategories.map((cat) => (
            <div
              className="sticker-card-sm inline-flex items-center gap-2 rounded-full bg-[#161618] py-1.5 pr-2.5 pl-3 text-xs font-bold text-[#FAF8F4]"
              key={cat.id}
            >
              <span
                className="h-3 w-3 shrink-0 rounded-full border border-[#111111]"
                style={{ backgroundColor: cat.color }}
              />
              <span>{cat.name}</span>
              {cat.isDefault ? null : (
                <button
                  aria-label={`Hapus kategori ${cat.name}`}
                  className="ml-1 flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#E85D26] text-[#111111]"
                  onClick={() => void handleDeleteCategory(cat.id)}
                  type="button"
                >
                  <Trash2 aria-hidden="true" className="h-3 w-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Modals */}
      <WalletFormModal
        editingWallet={editingWallet}
        hasActiveCoupleSpace={Boolean(activeCoupleSpace)}
        onClose={() => {
          setWalletModalOpen(false);
          setEditingWallet(null);
        }}
        onSaved={() => {
          void refreshShellMeta();
          void loadAll();
        }}
        open={walletModalOpen}
      />

      <TransferModal
        onClose={() => setTransferOpen(false)}
        onSaved={() => void loadAll()}
        open={transferOpen}
        wallets={activeWallets}
      />

      <BudgetFormModal
        editingBudget={editingBudget}
        expenseCategories={expenseCategories}
        month={month}
        onClose={() => {
          setBudgetModalOpen(false);
          setEditingBudget(null);
        }}
        onSaved={() => void loadAll()}
        open={budgetModalOpen}
      />

      <CategoryFormModal
        defaultKind={catTab}
        onClose={() => setCatModalOpen(false)}
        onSaved={() => {
          void refreshShellMeta();
          void loadAll();
        }}
        open={catModalOpen}
      />

      {exportLoaded ? (
        <Suspense fallback={null}>
          <ExportModal
            defaultMonth={month}
            hasActiveCouple={Boolean(activeCoupleSpace)}
            onClose={() => setExportOpen(false)}
            open={exportOpen}
          />
        </Suspense>
      ) : null}
    </div>
  );
}

export default function WalletsPage() {
  return (
    <AppShell>
      <WalletsContent />
    </AppShell>
  );
}
