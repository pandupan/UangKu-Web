"use client";

import {
  CheckCircle2,
  HeartHandshake,
  Home,
  ReceiptText,
  Settings,
  Users,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Avatar } from "@/components/ui/avatar";
import { Spinner } from "@/components/ui/spinner";
import { useSession } from "@/lib/auth-client";
import {
  apiFetch,
  dispatchUangkuRefresh,
  formatMonthLabel,
  getCurrentMonthKey,
  getFileUrlFromKey,
  useUangkuRefresh,
} from "./api";
import { FloatingFab } from "./floating-fab";
import { UangkuMascotSticker } from "./stickers";
import type { TransactionModalDefaults } from "./transaction-modal";
import type {
  CategoryItem,
  CoupleResponse,
  FriendsResponse,
  PartnerWalletBrief,
  ProfileResponse,
  ShowUndoToastPayload,
  TransactionItem,
  UndoToastState,
  UserSummary,
  WalletItem,
} from "./types";
import { UndoToast } from "./undo-toast";

const LazyVoiceModal = lazy(() =>
  import("./voice-modal").then((mod) => ({ default: mod.VoiceModal }))
);
const LazyReceiptModal = lazy(() =>
  import("./receipt-modal").then((mod) => ({ default: mod.ReceiptModal }))
);
const LazyTransactionModal = lazy(() =>
  import("./transaction-modal").then((mod) => ({
    default: mod.TransactionModal,
  }))
);

export interface ActiveCoupleContextInfo {
  id: string;
  name: string;
  partnerId: string | null;
  partnerName: string | null;
  partnerWallets: PartnerWalletBrief[];
  pendingCount: number;
}

interface UangkuShellContextValue {
  activeCoupleSpace: ActiveCoupleContextInfo | null;
  categories: CategoryItem[];
  hasActiveCoupleSpace: boolean;
  linkedProviders: string[];
  openReceiptModal: () => void;
  openTransactionModal: (
    defaults?: TransactionModalDefaults | null,
    editing?: TransactionItem | null
  ) => void;
  openVoiceModal: () => void;
  pendingFriendRequestsCount: number;
  refreshShellMeta: () => Promise<void>;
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

function getNavBadgeCount(
  href: string,
  activeCoupleSpace: ActiveCoupleContextInfo | null,
  pendingFriendRequestsCount: number
): number {
  if (href === "/couple") {
    return activeCoupleSpace?.pendingCount ?? 0;
  }
  if (href === "/friends") {
    return pendingFriendRequestsCount;
  }
  return 0;
}

function buildActiveCoupleSpaceInfo(
  space: CoupleResponse["activeSpace"],
  sessionUserId: string
): ActiveCoupleContextInfo | null {
  if (!space) {
    return null;
  }
  const partner = space.members.find((m) => m.userId !== sessionUserId);
  const incomingPending = space.pendingConfirmations.filter(
    (tx) => tx.type === "RECEIVABLE" && tx.userId === sessionUserId
  ).length;
  const fallbackPartnerWallets: PartnerWalletBrief[] = space.wallets
    .filter((w) => w.userId !== sessionUserId && !w.isArchived)
    .map((w) => ({
      id: w.id,
      name: w.name,
      icon: w.icon,
      type: w.type,
      isSharedWithPartner: w.isSharedWithPartner,
    }));
  return {
    id: space.id,
    name: space.name,
    partnerId: partner?.userId ?? null,
    partnerName: partner?.user.name ?? null,
    partnerWallets:
      space.partnerWallets && space.partnerWallets.length > 0
        ? space.partnerWallets
        : fallbackPartnerWallets,
    pendingCount: incomingPending,
  };
}

async function fetchShellMetaSnapshot() {
  const [walletsRes, categoriesRes, profileRes, coupleRes, friendsRes] =
    await Promise.all([
      apiFetch<{ wallets: WalletItem[] }>("/api/wallets"),
      apiFetch<{ categories: CategoryItem[] }>("/api/categories"),
      apiFetch<ProfileResponse>("/api/profile"),
      apiFetch<CoupleResponse>("/api/couple").catch(() => ({
        activeSpace: null,
      })),
      apiFetch<FriendsResponse>("/api/friends").catch(() => null),
    ]);
  return { walletsRes, categoriesRes, profileRes, coupleRes, friendsRes };
}

function buildShellProfile(profileRes: ProfileResponse): UserSummary | null {
  if (!profileRes.user) {
    return null;
  }
  return {
    ...profileRes.user,
    friendCode: profileRes.friendCode ?? profileRes.user.friendCode ?? null,
  };
}

function buildSaveStatusToast(
  detail: { savedDates?: string[]; source?: string } | undefined,
  pathname: string
): {
  href?: string;
  id: string;
  linkLabel?: string;
  message: string;
  testId: string;
} | null {
  if (!detail?.savedDates || detail.savedDates.length === 0) {
    return null;
  }
  const currentMonth = getCurrentMonthKey();
  const savedMonths = Array.from(
    new Set(
      detail.savedDates.map((d) => d.slice(0, 7)).filter((m) => m.length === 7)
    )
  );
  const otherMonth = savedMonths.find((m) => m !== currentMonth);
  const isOnTransactions = pathname === "/transactions";

  if (otherMonth) {
    return {
      id: `save-month-${Date.now()}`,
      testId: "save-month-toast",
      message: `Catatan tersimpan di ${formatMonthLabel(otherMonth)}.`,
      href: isOnTransactions
        ? undefined
        : `/transactions?month=${encodeURIComponent(otherMonth)}`,
      linkLabel: isOnTransactions ? undefined : "Lihat Transaksi",
    };
  }
  if (detail.source === "receipt") {
    return {
      id: `save-receipt-${Date.now()}`,
      testId: "save-success-toast",
      message: "Struk berhasil disimpan ke Riwayat Transaksi.",
      href: isOnTransactions ? undefined : "/transactions",
      linkLabel: isOnTransactions ? undefined : "Lihat",
    };
  }
  return null;
}

const DESKTOP_NAV_ITEMS = [
  { href: "/dashboard", label: "Beranda", icon: Home, testId: "nav-dashboard" },
  { href: "/friends", label: "Teman", icon: Users, testId: "nav-friends" },
  {
    href: "/couple",
    label: "Pasangan",
    icon: HeartHandshake,
    testId: "nav-couple",
  },
  {
    href: "/transactions",
    label: "Transaksi",
    icon: ReceiptText,
    testId: "nav-transactions",
  },
  { href: "/wallets", label: "Dompet", icon: Wallet, testId: "nav-wallets" },
  {
    href: "/settings",
    label: "Pengaturan",
    icon: Settings,
    testId: "nav-settings",
  },
] as const;

const MOBILE_NAV_ITEMS = [
  { href: "/dashboard", label: "Beranda", icon: Home, testId: "nav-dashboard" },
  { href: "/friends", label: "Teman", icon: Users, testId: "nav-friends" },
  {
    href: "/transactions",
    label: "Transaksi",
    icon: ReceiptText,
    testId: "nav-transactions",
  },
  { href: "/wallets", label: "Dompet", icon: Wallet, testId: "nav-wallets" },
  {
    href: "/settings",
    label: "Pengaturan",
    icon: Settings,
    testId: "nav-settings",
  },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session, isPending } = useSession();

  const [wallets, setWallets] = useState<WalletItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [profile, setProfile] = useState<UserSummary | null>(null);
  const [linkedProviders, setLinkedProviders] = useState<string[]>([]);
  const [activeCoupleSpace, setActiveCoupleSpace] =
    useState<ActiveCoupleContextInfo | null>(null);
  const [hasActiveCoupleSpace, setHasActiveCoupleSpace] = useState(false);
  const [pendingFriendRequestsCount, setPendingFriendRequestsCount] =
    useState(0);

  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceLoaded, setVoiceLoaded] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptLoaded, setReceiptLoaded] = useState(false);
  const [txOpen, setTxOpen] = useState(false);
  const [txLoaded, setTxLoaded] = useState(false);
  const [txDefaults, setTxDefaults] = useState<TransactionModalDefaults | null>(
    null
  );
  const [editingTx, setEditingTx] = useState<TransactionItem | null>(null);
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);
  const [statusToast, setStatusToast] = useState<{
    href?: string;
    id: string;
    linkLabel?: string;
    message: string;
    testId: string;
  } | null>(null);
  const toastSeqRef = useRef(0);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shellFetchStateRef = useRef<{
    inFlight: Promise<void> | null;
    queued: boolean;
    userId: string | null;
  }>({ inFlight: null, queued: false, userId: null });

  const sessionUserId = session?.user?.id ?? null;

  useEffect(() => {
    if (!(isPending || sessionUserId)) {
      router.replace("/login");
    }
  }, [isPending, sessionUserId, router]);

  const refreshShellMeta = useCallback((): Promise<void> => {
    if (!sessionUserId) {
      return Promise.resolve();
    }
    const state = shellFetchStateRef.current;
    if (state.userId !== sessionUserId) {
      state.inFlight = null;
      state.queued = false;
      state.userId = sessionUserId;
    }
    if (state.inFlight) {
      state.queued = true;
      return state.inFlight;
    }

    const request = (async () => {
      try {
        const { walletsRes, categoriesRes, profileRes, coupleRes, friendsRes } =
          await fetchShellMetaSnapshot();

        if (shellFetchStateRef.current.userId !== sessionUserId) {
          return;
        }

        setWallets(walletsRes.wallets ?? []);
        setCategories(categoriesRes.categories ?? []);
        setProfile(buildShellProfile(profileRes));
        setLinkedProviders(profileRes.linkedProviders ?? []);
        setPendingFriendRequestsCount(
          friendsRes?.incomingRequests?.length ?? 0
        );

        const space = coupleRes.activeSpace;
        setHasActiveCoupleSpace(Boolean(space));
        setActiveCoupleSpace(buildActiveCoupleSpaceInfo(space, sessionUserId));
      } catch {
        // Page-level fetches surface detailed errors
      } finally {
        const activeState = shellFetchStateRef.current;
        if (activeState.userId === sessionUserId) {
          const shouldRefetch = activeState.queued;
          activeState.inFlight = null;
          activeState.queued = false;
          if (shouldRefetch) {
            void refreshShellMeta();
          }
        }
      }
    })();

    state.inFlight = request;
    return request;
  }, [sessionUserId]);

  useEffect(() => {
    void refreshShellMeta();
  }, [refreshShellMeta]);

  useUangkuRefresh(
    useCallback(
      (detail) => {
        void refreshShellMeta();
        const nextToast = buildSaveStatusToast(detail, pathname);
        if (!nextToast) {
          return;
        }
        if (statusTimerRef.current !== null) {
          clearTimeout(statusTimerRef.current);
        }
        setStatusToast(nextToast);
        statusTimerRef.current = setTimeout(() => {
          setStatusToast(null);
          statusTimerRef.current = null;
        }, 6000);
      },
      [pathname, refreshShellMeta]
    )
  );

  useEffect(
    () => () => {
      if (statusTimerRef.current !== null) {
        clearTimeout(statusTimerRef.current);
        statusTimerRef.current = null;
      }
    },
    []
  );

  const openVoiceModal = useCallback(() => {
    setVoiceLoaded(true);
    setVoiceOpen(true);
  }, []);

  const openReceiptModal = useCallback(() => {
    setReceiptLoaded(true);
    setReceiptOpen(true);
  }, []);

  const openTransactionModal = useCallback(
    (
      defaults: TransactionModalDefaults | null = null,
      editing: TransactionItem | null = null
    ) => {
      setTxLoaded(true);
      setTxDefaults(defaults);
      setEditingTx(editing);
      setTxOpen(true);
    },
    []
  );

  const showUndoToast = useCallback((payload: ShowUndoToastPayload) => {
    toastSeqRef.current += 1;
    setUndoToast({
      ...payload,
      id: `undo-${toastSeqRef.current}-${Date.now()}`,
      durationMs: 7000,
    });
  }, []);

  const handleDismissUndoToast = useCallback(() => {
    setUndoToast(null);
  }, []);

  const handleUndoRestore = useCallback(async () => {
    if (!undoToast) {
      return;
    }
    await apiFetch("/api/transactions/restore", {
      method: "POST",
      body: JSON.stringify({ snapshot: undoToast.snapshot }),
    });
    const callback = undoToast.onRestored;
    setUndoToast(null);
    dispatchUangkuRefresh();
    callback?.();
  }, [undoToast]);

  // Open Voice or Receipt modal from PWA manifest shortcuts (?voice=1 / ?receipt=1)
  useEffect(() => {
    if (!sessionUserId || typeof window === "undefined") {
      return;
    }
    const url = new URL(window.location.href);
    const wantsVoice = url.searchParams.get("voice") === "1";
    const wantsReceipt = url.searchParams.get("receipt") === "1";
    if (!(wantsVoice || wantsReceipt)) {
      return;
    }
    if (wantsVoice) {
      url.searchParams.delete("voice");
      openVoiceModal();
    } else if (wantsReceipt) {
      url.searchParams.delete("receipt");
      openReceiptModal();
    }
    window.history.replaceState(
      {},
      "",
      `${url.pathname}${url.search}${url.hash}`
    );
  }, [openReceiptModal, openVoiceModal, sessionUserId]);

  const currentUser: UserSummary | null = useMemo(() => {
    if (profile) {
      return profile;
    }
    if (!session?.user) {
      return null;
    }
    return {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      image: session.user.image ?? null,
      emailVerified: session.user.emailVerified,
    };
  }, [profile, session]);

  const visibleDesktopNavItems = useMemo(
    () =>
      DESKTOP_NAV_ITEMS.filter(
        (item) => item.href !== "/couple" || hasActiveCoupleSpace
      ),
    [hasActiveCoupleSpace]
  );

  const contextValue = useMemo<UangkuShellContextValue>(
    () => ({
      user: currentUser,
      wallets,
      categories,
      activeCoupleSpace,
      hasActiveCoupleSpace,
      linkedProviders,
      pendingFriendRequestsCount,
      openVoiceModal,
      openReceiptModal,
      openTransactionModal,
      showUndoToast,
      refreshShellMeta,
    }),
    [
      currentUser,
      wallets,
      categories,
      activeCoupleSpace,
      hasActiveCoupleSpace,
      linkedProviders,
      pendingFriendRequestsCount,
      openVoiceModal,
      openReceiptModal,
      openTransactionModal,
      showUndoToast,
      refreshShellMeta,
    ]
  );

  if (isPending || !sessionUserId) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="sticker-card flex items-center gap-3 rounded-3xl bg-[#222226] px-6 py-4">
          <Spinner size={18} />
          <span className="font-display text-base font-bold text-[#FAF8F4]">
            Memuat ruang UangKU kamu...
          </span>
        </div>
      </div>
    );
  }

  return (
    <UangkuShellContext.Provider value={contextValue}>
      <div className="min-h-screen pb-28 md:pb-16">
        <a
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[80] focus:rounded-full focus:border-2 focus:border-[#111111] focus:bg-[#FFD54F] focus:px-4 focus:py-2 focus:text-sm focus:font-extrabold focus:text-[#111111] focus:shadow-[3px_3px_0_#111111] focus:outline-none"
          href="#main-content"
        >
          Lewati ke konten utama
        </a>

        {/* Floating White Pill Navbar */}
        <header className="sticky top-4 z-50 mx-auto w-full max-w-[1320px] px-4 sm:px-6">
          <nav
            aria-label="Navigasi utama UangKU"
            className="sticker-card flex items-center justify-between gap-2 rounded-full bg-white px-3.5 py-2 text-[#111111] sm:px-5"
          >
            {/* Left: Brand Logo */}
            <Link
              className="flex shrink-0 items-center gap-2 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
              href="/dashboard"
            >
              <UangkuMascotSticker className="h-9 w-9 shrink-0" />
              <span className="font-display text-xl font-bold tracking-tight text-[#111111]">
                UangKU
              </span>
            </Link>

            {/* Center: Desktop Nav Links */}
            <div className="hidden items-center gap-0.5 md:flex lg:gap-1">
              {visibleDesktopNavItems.map((item) => {
                const isActive =
                  pathname === item.href ||
                  pathname.startsWith(`${item.href}/`);
                const badgeCount = getNavBadgeCount(
                  item.href,
                  activeCoupleSpace,
                  pendingFriendRequestsCount
                );
                return (
                  <Link
                    className={`t-focus t-focus--dark t-btn relative inline-flex min-h-9 items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-bold whitespace-nowrap transition-[background-color,border-color,color,box-shadow] duration-150 ease-out lg:px-3.5 lg:text-sm ${
                      isActive
                        ? "border-2 border-[#111111] bg-[#FFD54F] text-[#111111] shadow-[2px_2px_0_#111111]"
                        : "border-2 border-transparent text-[#33323B] hover:bg-[#F3EFE6]"
                    }`}
                    data-testid={item.testId}
                    href={item.href}
                    key={item.href}
                  >
                    <span>{item.label}</span>
                    {badgeCount > 0 ? (
                      <>
                        <span
                          aria-hidden="true"
                          className="flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-[#111111] bg-[#E85D26] px-1 text-[10px] font-extrabold text-[#111111] tabular-nums"
                          data-testid={`${item.testId}-badge`}
                        >
                          {badgeCount}
                        </span>
                        <span className="sr-only">
                          ({badgeCount} menunggu konfirmasi)
                        </span>
                      </>
                    ) : null}
                  </Link>
                );
              })}
            </div>

            {/* Right: Clean Profile Avatar / Menu Trigger (Primary add stays in FloatingFab) */}
            <div className="flex shrink-0 items-center">
              <Link
                aria-label={`${currentUser?.name ?? "Profil"}, buka pengaturan profil`}
                className="t-focus t-focus--dark t-btn inline-flex min-h-10 items-center gap-2 rounded-full border-2 border-[#111111] bg-[#FAF8F4] p-0.5 transition-[background-color] duration-150 ease-out hover:bg-[#FFD54F] lg:pr-3"
                data-testid="nav-profile-link"
                href="/settings"
                title={currentUser?.name ?? "Pengaturan Profil"}
              >
                <Avatar
                  name={currentUser?.name ?? "Pengguna"}
                  size={32}
                  src={
                    currentUser?.image
                      ? getFileUrlFromKey(currentUser.image)
                      : undefined
                  }
                />
                <span className="hidden max-w-[110px] truncate text-xs font-extrabold text-[#111111] lg:inline">
                  {currentUser?.name?.split(" ")[0] ?? "Profil"}
                </span>
              </Link>
            </div>
          </nav>
        </header>

        {/* Main Content Container */}
        <main
          className="mx-auto mt-6 w-full max-w-[1320px] px-4 outline-none sm:px-6"
          id="main-content"
          tabIndex={-1}
        >
          {children}
        </main>

        {/* Mobile Bottom Floating White Pill Navigation (strictly 5 items) */}
        <nav
          aria-label="Navigasi seluler"
          className="fixed right-3 bottom-3 left-3 z-40 md:hidden"
        >
          <div className="sticker-card mx-auto flex max-w-md items-center justify-around rounded-full bg-white px-2 py-1.5 text-[#111111]">
            {MOBILE_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              const showBadge =
                item.href === "/friends" && pendingFriendRequestsCount > 0;
              return (
                <Link
                  className={`t-focus t-focus--dark relative flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-1.5 py-1 text-[10px] font-bold transition-[background-color,color] duration-150 ease-out ${
                    isActive
                      ? "border-2 border-[#111111] bg-[#FFD54F] text-[#111111]"
                      : "border-2 border-transparent text-[#42404D]"
                  }`}
                  data-testid={`mobile-${item.testId}`}
                  href={item.href}
                  key={item.href}
                >
                  <span className="relative">
                    <Icon aria-hidden="true" className="h-4 w-4" />
                    {showBadge ? (
                      <span
                        aria-hidden="true"
                        className="absolute -top-1 -right-1.5 h-2.5 w-2.5 rounded-full border border-[#111111] bg-[#E85D26]"
                      />
                    ) : null}
                  </span>
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>

        {/* Global Floating Action Button (Voice + Receipt + Manual) */}
        <FloatingFab
          onOpenManual={() => openTransactionModal()}
          onOpenReceipt={openReceiptModal}
          onOpenVoice={openVoiceModal}
        />

        {/* Global Undo Toast */}
        <UndoToast
          onDismiss={handleDismissUndoToast}
          onUndo={handleUndoRestore}
          toast={undoToast}
        />

        {/* Global Save Status Toast */}
        {statusToast && !undoToast ? (
          <div
            aria-live="polite"
            className="pointer-events-none fixed right-4 bottom-[156px] left-4 z-[69] mx-auto max-w-[400px] md:right-auto md:bottom-7 md:left-7 md:mx-0 md:w-[400px]"
            role="status"
          >
            <div
              className="sticker-card pointer-events-auto flex items-center justify-between gap-2.5 rounded-2xl bg-[#8AE8A8] px-4 py-3 text-[#111111]"
              data-testid={statusToast.testId}
            >
              <div className="flex min-w-0 items-center gap-2">
                <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
                <span className="text-xs leading-snug font-extrabold">
                  {statusToast.message}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {statusToast.href && statusToast.linkLabel ? (
                  <Link
                    className="sticker-btn t-btn t-focus rounded-full bg-white px-3 py-1 text-[11px] font-extrabold text-[#111111]"
                    href={statusToast.href}
                    onClick={() => setStatusToast(null)}
                  >
                    {statusToast.linkLabel}
                  </Link>
                ) : null}
                <button
                  aria-label="Tutup pemberitahuan simpan"
                  className="t-btn t-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-[#111111] bg-white text-[#111111]"
                  onClick={() => setStatusToast(null)}
                  type="button"
                >
                  <X aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {/* Global Lazy-Loaded Modals */}
        {voiceLoaded ? (
          <Suspense fallback={null}>
            <LazyVoiceModal
              activeCoupleSpace={activeCoupleSpace}
              categories={categories}
              onClose={() => setVoiceOpen(false)}
              open={voiceOpen}
              wallets={wallets}
            />
          </Suspense>
        ) : null}

        {receiptLoaded ? (
          <Suspense fallback={null}>
            <LazyReceiptModal
              activeCoupleSpace={activeCoupleSpace}
              categories={categories}
              onClose={() => setReceiptOpen(false)}
              open={receiptOpen}
              wallets={wallets}
            />
          </Suspense>
        ) : null}

        {txLoaded ? (
          <Suspense fallback={null}>
            <LazyTransactionModal
              activeCoupleSpace={activeCoupleSpace}
              categories={categories}
              defaults={txDefaults}
              editingTransaction={editingTx}
              onClose={() => {
                setTxOpen(false);
                setEditingTx(null);
                setTxDefaults(null);
              }}
              open={txOpen}
              wallets={wallets}
            />
          </Suspense>
        ) : null}
      </div>
    </UangkuShellContext.Provider>
  );
}
