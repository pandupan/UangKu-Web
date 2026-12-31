"use client";

import { CheckCircle2, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { UangkuRefreshDetail } from "./api";
import {
  apiFetch,
  dispatchUangkuRefresh,
  formatMonthLabel,
  getCurrentMonthKey,
  refreshData,
  useUangkuRefresh,
} from "./api";
import { AppNav } from "./app-nav";
import { useDashboard } from "./data";
import type { TransactionModalDefaults } from "./transaction-modal";
import type {
  CategoryItem,
  DashboardCoupleSummary,
  PartnerWalletBrief,
  ShowUndoToastPayload,
  TransactionItem,
  UndoToastState,
  UserSummary,
  WalletItem,
} from "./types";
import { UndoToast } from "./undo-toast";
import { useStoredFlag } from "./use-stored-flag";

const VoiceModal = lazy(() =>
  import("./voice-modal").then((mod) => ({ default: mod.VoiceModal }))
);
const ReceiptModal = lazy(() =>
  import("./receipt-modal").then((mod) => ({ default: mod.ReceiptModal }))
);
const TransactionModal = lazy(() =>
  import("./transaction-modal").then((mod) => ({
    default: mod.TransactionModal,
  }))
);

const STATUS_TOAST_MS = 6000;
const NO_WALLETS: WalletItem[] = [];
const NO_CATEGORIES: CategoryItem[] = [];

export interface ActiveCoupleContextInfo {
  id: string;
  name: string;
  partnerId: string | null;
  partnerName: string | null;
  partnerWallets: PartnerWalletBrief[];
  pendingCount: number;
}

/** Lembar catat yang sedang terbuka. Hanya satu dalam satu waktu. */
type EntrySheet =
  | { kind: "receipt" }
  | { kind: "voice" }
  | {
      defaults: TransactionModalDefaults | null;
      editing: TransactionItem | null;
      kind: "manual";
    };

interface UangkuShellContextValue {
  /** Ruang Pasangan yang aktif, terlepas dari Mode Pasangan ditampilkan atau tidak. */
  activeCoupleSpace: ActiveCoupleContextInfo | null;
  balanceHidden: boolean;
  categories: CategoryItem[];
  /** Fitur pasangan ditampilkan atau disembunyikan. Diatur dari Profil. */
  coupleMode: boolean;
  openReceiptModal: () => void;
  openTransactionModal: (
    defaults?: TransactionModalDefaults | null,
    editing?: TransactionItem | null
  ) => void;
  openVoiceModal: () => void;
  pendingFriendRequestsCount: number;
  refreshShellMeta: () => Promise<void>;
  setBalanceHidden: (hidden: boolean) => void;
  setCoupleMode: (enabled: boolean) => void;
  showUndoToast: (payload: ShowUndoToastPayload) => void;
  user: UserSummary | null;
  wallets: WalletItem[];
}

const UangkuShellContext = createContext<UangkuShellContextValue | null>(null);

export function useUangkuShell(): UangkuShellContextValue {
  const ctx = useContext(UangkuShellContext);
  if (!ctx) {
    throw new Error("useUangkuShell harus dipakai di dalam AppShell.");
  }
  return ctx;
}

function toActiveCouple(
  couple: DashboardCoupleSummary | undefined
): ActiveCoupleContextInfo | null {
  if (!(couple?.hasActiveSpace && couple.spaceId)) {
    return null;
  }
  return {
    id: couple.spaceId,
    name: couple.spaceName ?? "Ruang Pasangan",
    partnerId: couple.partnerId ?? null,
    partnerName: couple.partnerName ?? null,
    partnerWallets: couple.partnerWallets ?? [],
    pendingCount: couple.pendingConfirmationsCount,
  };
}

interface StatusToast {
  href?: string;
  id: number;
  message: string;
  testId: string;
}

function toStatusToast(
  detail: UangkuRefreshDetail | undefined,
  pathname: string
): StatusToast | null {
  if (!detail?.savedDates?.length) {
    return null;
  }
  const currentMonth = getCurrentMonthKey();
  const otherMonth = detail.savedDates
    .map((date) => date.slice(0, 7))
    .find((month) => month !== currentMonth);
  const onTransactions = pathname === "/transactions";
  const listHref = otherMonth
    ? `/transactions?month=${otherMonth}`
    : "/transactions";
  return {
    id: Date.now(),
    testId: otherMonth ? "save-month-toast" : "save-success-toast",
    message: otherMonth
      ? `Tersimpan di ${formatMonthLabel(otherMonth)}.`
      : "Tersimpan.",
    href: onTransactions ? undefined : listHref,
  };
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { data } = useDashboard();
  const user = data?.user ?? null;
  const wallets = data?.wallets ?? NO_WALLETS;
  const categories = data?.categories ?? NO_CATEGORIES;
  const activeCoupleSpace = useMemo(
    () => toActiveCouple(data?.couple),
    [data?.couple]
  );
  const pendingFriendRequestsCount = data?.pendingFriendRequestsCount ?? 0;

  // Disimpan per akun karena satu browser bisa dipakai berdua.
  const [coupleChoice, setCoupleMode] = useStoredFlag(
    `uangku:mode-pasangan:${user?.id ?? ""}`
  );
  const coupleMode = coupleChoice ?? activeCoupleSpace !== null;
  const [balanceHidden, setBalanceHidden] = useStoredFlag(
    "uangku:sembunyikan-saldo"
  );

  const [entry, setEntry] = useState<EntrySheet | null>(null);
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);
  const [statusToast, setStatusToast] = useState<StatusToast | null>(null);

  const closeEntry = useCallback(() => setEntry(null), []);
  const openVoiceModal = useCallback(() => setEntry({ kind: "voice" }), []);
  const openReceiptModal = useCallback(() => setEntry({ kind: "receipt" }), []);
  const openTransactionModal = useCallback(
    (
      defaults: TransactionModalDefaults | null = null,
      editing: TransactionItem | null = null
    ) => setEntry({ kind: "manual", defaults, editing }),
    []
  );

  const showUndoToast = useCallback((payload: ShowUndoToastPayload) => {
    setStatusToast(null);
    setUndoToast({ ...payload, id: crypto.randomUUID() });
  }, []);
  const dismissUndoToast = useCallback(() => setUndoToast(null), []);

  const undoDelete = useCallback(async () => {
    if (!undoToast) {
      return;
    }
    await apiFetch("/api/transactions/restore", {
      method: "POST",
      body: JSON.stringify({ snapshot: undoToast.snapshot }),
    });
    setUndoToast(null);
    dispatchUangkuRefresh();
    undoToast.onRestored?.();
  }, [undoToast]);

  useUangkuRefresh(
    useCallback(
      (detail) => setStatusToast(toStatusToast(detail, pathname)),
      [pathname]
    )
  );

  useEffect(() => {
    if (!statusToast) {
      return;
    }
    const timer = setTimeout(() => setStatusToast(null), STATUS_TOAST_MS);
    return () => clearTimeout(timer);
  }, [statusToast]);

  // Pintasan ikon aplikasi di layar utama HP membuka ?voice=1 atau ?receipt=1.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("voice") === "1") {
      openVoiceModal();
    } else if (url.searchParams.get("receipt") === "1") {
      openReceiptModal();
    } else {
      return;
    }
    url.searchParams.delete("voice");
    url.searchParams.delete("receipt");
    window.history.replaceState(null, "", url);
  }, [openReceiptModal, openVoiceModal]);

  const contextValue = useMemo<UangkuShellContextValue>(
    () => ({
      activeCoupleSpace,
      balanceHidden: balanceHidden ?? false,
      categories,
      coupleMode,
      openReceiptModal,
      openTransactionModal,
      openVoiceModal,
      pendingFriendRequestsCount,
      refreshShellMeta: refreshData,
      setBalanceHidden,
      setCoupleMode,
      showUndoToast,
      user,
      wallets,
    }),
    [
      activeCoupleSpace,
      balanceHidden,
      categories,
      coupleMode,
      openReceiptModal,
      openTransactionModal,
      openVoiceModal,
      pendingFriendRequestsCount,
      setBalanceHidden,
      setCoupleMode,
      showUndoToast,
      user,
      wallets,
    ]
  );

  // Fitur pasangan yang disembunyikan juga tidak muncul saat mencatat.
  const entryCouple = coupleMode ? activeCoupleSpace : null;

  return (
    <UangkuShellContext.Provider value={contextValue}>
      <a className="skip-link" href="#main-content">
        Lewati ke konten utama
      </a>

      <AppNav
        coupleMode={coupleMode}
        onAdd={() => openTransactionModal()}
        pendingCouple={activeCoupleSpace?.pendingCount ?? 0}
        pendingFriends={pendingFriendRequestsCount}
      />

      <main
        className="mx-auto w-full max-w-[1200px] px-5 pt-6 pb-32 outline-none md:px-6 md:pt-10 md:pb-16"
        id="main-content"
        tabIndex={-1}
      >
        {children}
      </main>

      <UndoToast
        onDismiss={dismissUndoToast}
        onUndo={undoDelete}
        toast={undoToast}
      />
      {statusToast && !undoToast ? (
        <SavedToast onClose={() => setStatusToast(null)} toast={statusToast} />
      ) : null}

      <Suspense fallback={null}>
        {entry?.kind === "voice" ? (
          <VoiceModal
            activeCoupleSpace={entryCouple}
            categories={categories}
            onClose={closeEntry}
            open
            wallets={wallets}
          />
        ) : null}
        {entry?.kind === "receipt" ? (
          <ReceiptModal
            activeCoupleSpace={entryCouple}
            categories={categories}
            onClose={closeEntry}
            open
            wallets={wallets}
          />
        ) : null}
        {entry?.kind === "manual" ? (
          <TransactionModal
            activeCoupleSpace={entryCouple}
            categories={categories}
            defaults={entry.defaults}
            editingTransaction={entry.editing}
            onClose={closeEntry}
            open
            wallets={wallets}
          />
        ) : null}
      </Suspense>
    </UangkuShellContext.Provider>
  );
}

function SavedToast({
  onClose,
  toast,
}: {
  onClose: () => void;
  toast: StatusToast;
}) {
  return (
    <div
      className="toast-position sticker-card bg-mint text-ink flex items-center gap-2.5 rounded-2xl py-1.5 pr-1.5 pl-4"
      data-testid={toast.testId}
      role="status"
    >
      <CheckCircle2 aria-hidden="true" className="h-5 w-5 shrink-0" />
      <span className="mr-auto text-sm font-bold">{toast.message}</span>
      {toast.href ? (
        <Link
          className="t-focus t-focus--dark inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-extrabold underline"
          href={toast.href}
          onClick={onClose}
        >
          Lihat
        </Link>
      ) : null}
      <button
        aria-label="Tutup pemberitahuan"
        className="t-focus t-focus--dark flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
        onClick={onClose}
        type="button"
      >
        <X aria-hidden="true" className="h-4 w-4" />
      </button>
    </div>
  );
}
