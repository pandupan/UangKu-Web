"use client";

import {
  HeartHandshake,
  Home,
  Mic,
  Plus,
  ReceiptText,
  Settings,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Avatar } from "@/components/ui/avatar";
import { Spinner } from "@/components/ui/spinner";
import { useSession } from "@/lib/auth-client";
import { apiFetch, getFileUrlFromKey, useUangkuRefresh } from "./api";
import { FloatingFab } from "./floating-fab";
import { UangkuMascotSticker } from "./stickers";
import type { TransactionModalDefaults } from "./transaction-modal";
import { TransactionModal } from "./transaction-modal";
import type {
  CategoryItem,
  CoupleResponse,
  PartnerWalletBrief,
  ProfileResponse,
  TransactionItem,
  UserSummary,
  WalletItem,
} from "./types";
import { VoiceModal } from "./voice-modal";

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
  hasAnyCoupleSpace: boolean;
  linkedProviders: string[];
  openTransactionModal: (
    defaults?: TransactionModalDefaults | null,
    editing?: TransactionItem | null
  ) => void;
  openVoiceModal: () => void;
  refreshShellMeta: () => Promise<void>;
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

const NAV_ITEMS = [
  { href: "/dashboard", label: "Beranda", icon: Home, testId: "nav-dashboard" },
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
  const [hasAnyCoupleSpace, setHasAnyCoupleSpace] = useState(false);

  const [voiceOpen, setVoiceOpen] = useState(false);
  const [txOpen, setTxOpen] = useState(false);
  const [txDefaults, setTxDefaults] = useState<TransactionModalDefaults | null>(
    null
  );
  const [editingTx, setEditingTx] = useState<TransactionItem | null>(null);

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
      const [walletsRes, categoriesRes, profileRes, coupleRes] =
        await Promise.all([
          apiFetch<{ wallets: WalletItem[] }>("/api/wallets"),
          apiFetch<{ categories: CategoryItem[] }>("/api/categories"),
          apiFetch<ProfileResponse>("/api/profile"),
          apiFetch<CoupleResponse>("/api/couple").catch(() => ({
            activeSpace: null,
            archivedSpaces: [],
          })),
        ]);

      setWallets(walletsRes.wallets ?? []);
      setCategories(categoriesRes.categories ?? []);
      setProfile(profileRes.user ?? null);
      setLinkedProviders(profileRes.linkedProviders ?? []);

      const space = coupleRes.activeSpace;
      const archivedCount = coupleRes.archivedSpaces?.length ?? 0;
      setHasAnyCoupleSpace(Boolean(space) || archivedCount > 0);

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
    setVoiceOpen(true);
  }, []);

  const openTransactionModal = useCallback(
    (
      defaults: TransactionModalDefaults | null = null,
      editing: TransactionItem | null = null
    ) => {
      setTxDefaults(defaults);
      setEditingTx(editing);
      setTxOpen(true);
    },
    []
  );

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

  const visibleNavItems = useMemo(
    () =>
      NAV_ITEMS.filter((item) => item.href !== "/couple" || hasAnyCoupleSpace),
    [hasAnyCoupleSpace]
  );

  const contextValue = useMemo<UangkuShellContextValue>(
    () => ({
      user: currentUser,
      wallets,
      categories,
      activeCoupleSpace,
      hasAnyCoupleSpace,
      linkedProviders,
      openVoiceModal,
      openTransactionModal,
      refreshShellMeta,
    }),
    [
      currentUser,
      wallets,
      categories,
      activeCoupleSpace,
      hasAnyCoupleSpace,
      linkedProviders,
      openVoiceModal,
      openTransactionModal,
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
            <div className="hidden items-center gap-1 md:flex">
              {visibleNavItems.map((item) => {
                const isActive =
                  pathname === item.href ||
                  pathname.startsWith(`${item.href}/`);
                const showPendingDot =
                  item.href === "/couple" &&
                  (activeCoupleSpace?.pendingCount ?? 0) > 0;
                return (
                  <Link
                    className={`relative inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-bold transition ${
                      isActive
                        ? "border-2 border-[#111111] bg-[#FFD54F] text-[#111111] shadow-[2px_2px_0_#111111]"
                        : "border-2 border-transparent text-[#33323B] hover:bg-[#F3EFE6]"
                    }`}
                    data-testid={item.testId}
                    href={item.href}
                    key={item.href}
                  >
                    <span>{item.label}</span>
                    {showPendingDot ? (
                      <span className="flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-[#111111] bg-[#E85D26] px-1 text-[10px] font-extrabold text-white">
                        {activeCoupleSpace?.pendingCount}
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </div>

            {/* Right: Clean Desktop Quick Triggers + Profile Avatar */}
            <div className="flex shrink-0 items-center gap-2">
              <button
                className="sticker-btn t-btn hidden min-h-9 items-center gap-1 rounded-full bg-[#FAF8F4] px-3 py-1.5 text-xs font-extrabold text-[#111111] lg:inline-flex"
                data-testid="nav-quick-add-btn"
                onClick={() => openTransactionModal()}
                type="button"
              >
                <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                <span>Catat</span>
              </button>

              <button
                className="sticker-btn t-btn hidden min-h-9 items-center gap-1.5 rounded-full bg-[#111111] px-3.5 py-1.5 text-xs font-extrabold text-white lg:inline-flex"
                data-testid="open-voice-modal-btn"
                onClick={openVoiceModal}
                type="button"
              >
                <Mic
                  aria-hidden="true"
                  className="h-3.5 w-3.5 text-[#FFD54F]"
                />
                <span>Catat Suara</span>
              </button>

              <Link
                aria-label="Buka Pengaturan Profil"
                className="flex min-h-9 min-w-9 items-center justify-center rounded-full border-2 border-[#111111] bg-[#FAF8F4] p-0.5 transition hover:bg-[#FFD54F]"
                href="/settings"
                title={currentUser?.name ?? "Profil"}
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
              </Link>
            </div>
          </nav>
        </header>

        {/* Main Content Container */}
        <main className="mx-auto mt-6 w-full max-w-[1320px] px-4 sm:px-6">
          {children}
        </main>

        {/* Mobile Bottom Floating White Pill Navigation */}
        <nav
          aria-label="Navigasi seluler"
          className="fixed right-3 bottom-3 left-3 z-40 md:hidden"
        >
          <div className="sticker-card mx-auto flex max-w-md items-center justify-around rounded-full bg-white px-2 py-1.5 text-[#111111]">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  className={`flex min-h-11 min-w-14 flex-col items-center justify-center gap-0.5 rounded-full px-2.5 py-1 text-[10px] font-bold ${
                    isActive
                      ? "border-2 border-[#111111] bg-[#FFD54F] text-[#111111]"
                      : "text-[#42404D]"
                  }`}
                  data-testid={`mobile-${item.testId}`}
                  href={item.href}
                  key={item.href}
                >
                  <Icon aria-hidden="true" className="h-4 w-4" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>

        {/* Global Floating Action Button (Voice + Manual) */}
        <FloatingFab
          onOpenManual={() => openTransactionModal()}
          onOpenVoice={openVoiceModal}
        />

        {/* Global Modals */}
        <VoiceModal
          activeCoupleSpace={activeCoupleSpace}
          categories={categories}
          onClose={() => setVoiceOpen(false)}
          open={voiceOpen}
          wallets={wallets}
        />

        <TransactionModal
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
      </div>
    </UangkuShellContext.Provider>
  );
}
