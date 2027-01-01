"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { formatMonthLabel, getCurrentMonthKey } from "@/lib/dates";
import type { UangkuRefreshDetail } from "./api";
import {
  apiFetch,
  dispatchUangkuRefresh,
  refreshData,
  useUangkuRefresh,
} from "./api";
import { AppNav } from "./app-nav";
import { useDashboard } from "./data";
import type { SettleModalMode } from "./settle-modal";
import type {
  ActiveCoupleContextInfo,
  UangkuShellContextValue,
} from "./shell-context";
import { UangkuShellContext } from "./shell-context";
import type { ToastContent } from "./toast";
import { Toast } from "./toast";
import type { TransactionModalDefaults } from "./transaction-modal";
import type {
  CategoryItem,
  DashboardCoupleSummary,
  ShowUndoToastPayload,
  TransactionItem,
  WalletItem,
} from "./types";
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

const TransactionDetail = lazy(() =>
  import("./transaction-detail").then((mod) => ({
    default: mod.TransactionDetail,
  }))
);
const SettleModal = lazy(() =>
  import("./settle-modal").then((mod) => ({ default: mod.SettleModal }))
);

const NO_WALLETS: WalletItem[] = [];
const NO_CATEGORIES: CategoryItem[] = [];

/** Lembar yang sedang terbuka. Hanya satu dalam satu waktu. */
type OpenSheet =
  | { kind: "receipt" }
  | { kind: "voice" }
  | { kind: "detail"; tx: TransactionItem }
  | { kind: "settle"; mode: SettleModalMode; tx: TransactionItem }
  | {
      defaults: TransactionModalDefaults | null;
      editing: TransactionItem | null;
      kind: "manual";
    };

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

function toSavedToast(
  detail: UangkuRefreshDetail | undefined,
  pathname: string
): ToastContent | null {
  if (!detail?.savedCount) {
    return null;
  }
  const { savedDates = [] } = detail;
  const currentMonth = getCurrentMonthKey();
  const otherMonth = savedDates
    .map((date) => date.slice(0, 7))
    .find((month) => month !== currentMonth);
  const showLink =
    savedDates.length > 0 &&
    (Boolean(otherMonth) || pathname !== "/transactions");
  return {
    id: crypto.randomUUID(),
    testId: otherMonth ? "save-month-toast" : "save-success-toast",
    message: otherMonth
      ? `Tersimpan di ${formatMonthLabel(otherMonth)}.`
      : "Tersimpan.",
    link: showLink
      ? {
          href: otherMonth
            ? `/transactions?month=${otherMonth}`
            : "/transactions",
          label: "Lihat",
        }
      : undefined,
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

  const [sheet, setSheet] = useState<OpenSheet | null>(null);
  const [toast, setToast] = useState<ToastContent | null>(null);
  const closeToast = useCallback(() => setToast(null), []);

  const closeSheet = useCallback(() => setSheet(null), []);
  const openVoiceModal = useCallback(() => setSheet({ kind: "voice" }), []);
  const openReceiptModal = useCallback(() => setSheet({ kind: "receipt" }), []);
  const openTransactionModal = useCallback(
    (
      defaults: TransactionModalDefaults | null = null,
      editing: TransactionItem | null = null
    ) => setSheet({ kind: "manual", defaults, editing }),
    []
  );

  const openTransactionDetail = useCallback(
    (tx: TransactionItem) => setSheet({ kind: "detail", tx }),
    []
  );
  const openSettle = useCallback(
    (tx: TransactionItem, mode: SettleModalMode) =>
      setSheet({ kind: "settle", mode, tx }),
    []
  );

  const showUndoToast = useCallback((payload: ShowUndoToastPayload) => {
    setToast({
      action: {
        label: "Batalkan",
        run: async () => {
          await apiFetch("/api/transactions/restore", {
            method: "POST",
            body: JSON.stringify({ snapshot: payload.snapshot }),
          });
          dispatchUangkuRefresh();
        },
      },
      id: crypto.randomUUID(),
      message: payload.message,
      testId: "undo-toast",
    });
  }, []);

  useUangkuRefresh(
    useCallback(
      (detail) => {
        const saved = toSavedToast(detail, pathname);
        if (saved) {
          setToast(saved);
        }
      },
      [pathname]
    )
  );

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
      openSettle,
      openTransactionDetail,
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
      openSettle,
      openTransactionDetail,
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

      {toast ? (
        <Toast key={toast.id} onClose={closeToast} toast={toast} />
      ) : null}

      <Suspense fallback={null}>
        {sheet?.kind === "voice" ? (
          <VoiceModal
            activeCoupleSpace={entryCouple}
            categories={categories}
            onClose={closeSheet}
            open
            wallets={wallets}
          />
        ) : null}
        {sheet?.kind === "receipt" ? (
          <ReceiptModal
            activeCoupleSpace={entryCouple}
            categories={categories}
            onClose={closeSheet}
            open
            wallets={wallets}
          />
        ) : null}
        {sheet?.kind === "manual" ? (
          <TransactionModal
            activeCoupleSpace={entryCouple}
            categories={categories}
            defaults={sheet.defaults}
            editingTransaction={sheet.editing}
            onClose={closeSheet}
            open
            wallets={wallets}
          />
        ) : null}
        {sheet?.kind === "detail" ? (
          <TransactionDetail onClose={closeSheet} tx={sheet.tx} />
        ) : null}
        {sheet?.kind === "settle" ? (
          <SettleModal
            mode={sheet.mode}
            onClose={closeSheet}
            transaction={sheet.tx}
            wallets={wallets}
          />
        ) : null}
      </Suspense>
    </UangkuShellContext.Provider>
  );
}
