"use client";

import type { LucideIcon } from "lucide-react";
import {
  Download,
  HeartHandshake,
  Home,
  Plus,
  ReceiptText,
  UserRound,
  Users,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { UangkuMascotSticker } from "./stickers";

interface NavItem {
  /** Halaman lain yang dibuka lewat menu ini. */
  also?: readonly string[];
  badge?: number;
  href: string;
  icon: LucideIcon;
  id: string;
  label: string;
}

const HOME: NavItem = {
  also: ["/summary"],
  id: "dashboard",
  href: "/dashboard",
  label: "Beranda",
  icon: Home,
};
const TRANSACTIONS: NavItem = {
  id: "transactions",
  href: "/transactions",
  label: "Transaksi",
  icon: ReceiptText,
};
const WALLETS: NavItem = {
  also: ["/budgets", "/categories", "/recurring"],
  id: "wallets",
  href: "/wallets",
  label: "Dompet",
  icon: Wallet,
};
const PROFILE: NavItem = {
  id: "settings",
  href: "/settings",
  label: "Profil",
  icon: UserRound,
};

export interface AppNavProps {
  coupleMode: boolean;
  onAdd: () => void;
  pendingCouple: number;
  pendingFriends: number;
}

/** Menu atas di desktop, menu bawah di HP. Tombol + selalu ada di keduanya. */
export function AppNav({
  coupleMode,
  onAdd,
  pendingCouple,
  pendingFriends,
}: AppNavProps) {
  const desktopItems: NavItem[] = [
    HOME,
    TRANSACTIONS,
    WALLETS,
    {
      id: "friends",
      href: "/friends",
      label: "Teman",
      icon: Users,
      badge: pendingFriends,
    },
    ...(coupleMode
      ? [
          {
            id: "couple",
            href: "/couple",
            label: "Berdua",
            icon: HeartHandshake,
            badge: pendingCouple,
          },
        ]
      : []),
    PROFILE,
  ];
  // Di HP, Teman dan Berdua dibuka lewat Beranda dan Profil.
  const profile = {
    ...PROFILE,
    also: ["/friends", "/couple"],
    badge: pendingFriends + (coupleMode ? pendingCouple : 0),
  };

  return (
    <>
      <header className="sticky top-4 z-40 mx-auto hidden w-full max-w-[1200px] px-6 md:block">
        <nav
          aria-label="Menu utama"
          className="sticker-card flex items-center gap-1 rounded-full bg-white py-2 pr-2 pl-3 lg:pl-5"
        >
          <Link
            aria-label="UangKU, ke Beranda"
            className="focus-dark text-ink mr-auto flex shrink-0 items-center gap-2 rounded-full"
            href="/dashboard"
          >
            <UangkuMascotSticker className="h-9 w-9 shrink-0" />
            <span className="font-display text-xl font-semibold max-lg:sr-only">
              UangKU
            </span>
          </Link>
          {desktopItems.map((item) => (
            <DesktopLink item={item} key={item.id} />
          ))}
          <a
            aria-label="Unduh APK Android"
            className="focus-dark text-ink hover:bg-ink/8 flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full"
            data-testid="nav-download-apk"
            href="/api/download/android"
            title="Unduh APK Android"
          >
            <Download
              aria-hidden="true"
              className="h-5 w-5"
              strokeWidth={2.25}
            />
          </a>
          <button
            className="btn btn-primary ml-2 min-h-11 shrink-0 rounded-full whitespace-nowrap"
            data-testid="nav-add-btn"
            onClick={onAdd}
            type="button"
          >
            <Plus aria-hidden="true" className="h-5 w-5" strokeWidth={2.75} />
            Catat
          </button>
        </nav>
      </header>

      <nav
        aria-label="Menu utama"
        className="border-ink fixed inset-x-0 bottom-0 z-40 border-t-[2.5px] bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-5 items-end px-1 py-2">
          <MobileLink item={HOME} />
          <MobileLink item={TRANSACTIONS} />
          <button
            aria-label="Catat transaksi"
            className="btn-fab focus-dark"
            data-testid="floating-fab-btn"
            onClick={onAdd}
            type="button"
          >
            <Plus aria-hidden="true" className="h-7 w-7" strokeWidth={3} />
          </button>
          <MobileLink item={WALLETS} />
          <MobileLink item={profile} />
        </div>
      </nav>
    </>
  );
}

function useIsActive({ also = [], href }: NavItem): boolean {
  const pathname = usePathname();
  return [href, ...also].some(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  );
}

function DesktopLink({ item }: { item: NavItem }) {
  const active = useIsActive(item);
  return (
    <Link
      aria-current={active ? "page" : undefined}
      className={`focus-dark text-ink inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-sm font-bold whitespace-nowrap lg:px-4 ${
        active ? "bg-kuning" : "hover:bg-ink/8"
      }`}
      data-testid={`nav-${item.id}`}
      href={item.href}
    >
      {item.label}
      <NavBadge count={item.badge} />
    </Link>
  );
}

function MobileLink({ item }: { item: NavItem }) {
  const active = useIsActive(item);
  const Icon = item.icon;
  return (
    <Link
      aria-current={active ? "page" : undefined}
      className="focus-dark text-ink flex min-h-12 flex-col items-center justify-end gap-1 rounded-xl text-xs font-bold"
      data-testid={`mobile-nav-${item.id}`}
      href={item.href}
    >
      <span
        className={`relative flex h-8 w-13 items-center justify-center rounded-full ${active ? "bg-kuning" : ""}`}
      >
        <Icon aria-hidden="true" className="h-[22px] w-[22px]" />
        <span className="absolute -top-1 -right-0.5">
          <NavBadge count={item.badge} />
        </span>
      </span>
      {item.label}
    </Link>
  );
}

function NavBadge({ count = 0 }: { count?: number }) {
  if (count === 0) {
    return null;
  }
  return (
    <span className="bg-bata text-ink flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-extrabold tabular-nums">
      {count}
      <span className="sr-only"> menunggu</span>
    </span>
  );
}
