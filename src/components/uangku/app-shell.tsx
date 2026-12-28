"use client";

import {
  HeartHandshake,
  Home,
  ReceiptText,
  Settings,
  Users,
  Wallet,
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
  const toastSeqRef = useRef(0);

  const sessionUserId = session?.user?.id ?? null;

  useEffect(() => {
    if (!(isPending || sessionUserId)) {
      router.replace("/login");
    }
  }, [isPending, sessionUserId, router]);

  const refreshShellMeta = useCallback(async () => {
    if (!sessionUserId) {
      return;
    }
    try {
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

      setWallets(walletsRes.wallets ?? []);
      setCategories(categoriesRes.categories ?? []);
      setProfile(
        profileRes.user
          ? {
              ...profileRes.user,
              friendCode:
                profileRes.friendCode ?? profileRes.user.friendCode ?? null,
            }
          : null
      );
      setLinkedProviders(profileRes.linkedProviders ?? []);
      setPendingFriendRequestsCount(friendsRes?.incomingRequests?.length ?? 0);

      const space = coupleRes.activeSpace;
      setHasActiveCoupleSpace(Boolean(space));

      if (space) {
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
        setActiveCoupleSpace({
          id: space.id,
          name: space.name,
          partnerId: partner?.userId ?? null,
          partnerName: partner?.user.name ?? null,
          partnerWallets:
            space.partnerWallets && space.partnerWallets.length > 0
              ? space.partnerWallets
              : fallbackPartnerWallets,
          pendingCount: incomingPending,
        });
      } else {
        setActiveCoupleSpace(null);
      }
    } catch {
      // Page-level fetches surface detailed errors
    }
  }, [sessionUserId]);

  useEffect(() => {
    void refreshShellMeta();
  }, [refreshShellMeta]);

  useUangkuRefresh(
    useCallback(() => {
      void refreshShellMeta();
    }, [refreshShellMeta])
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

        {/* Global Lazy-Loaded Modals */}
        {voiceLoaded ? (
          <Suspense fallback={null}>
            <LazyVoiceModal
              activeCoupleSpace={activeCoupleSpace}
              categories={categories}
              onClose={() => setVoiceOpen(false)}
              onSaved={() => void refreshShellMeta()}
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
