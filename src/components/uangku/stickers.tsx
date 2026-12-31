"use client";

import {
  ArrowLeftRight,
  Banknote,
  Briefcase,
  Building2,
  Car,
  CircleEllipsis,
  CreditCard,
  Gamepad2,
  Gift,
  HandCoins,
  HeartPulse,
  PlusCircle,
  Receipt,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Tag,
  TrendingUp,
  Users,
  Utensils,
  Wallet,
} from "lucide-react";
import type {
  DebtStatusValue,
  TransactionTypeValue,
  WalletTypeValue,
} from "@/lib/accounting";

export { CoupleHeartsSticker, UangkuMascotSticker } from "./illustrations";

export function DomainIcon({
  name,
  className = "h-4 w-4",
}: {
  name?: string | null;
  className?: string;
}) {
  switch (name) {
    case "utensils":
      return <Utensils className={className} />;
    case "car":
      return <Car className={className} />;
    case "shopping-bag":
      return <ShoppingBag className={className} />;
    case "receipt":
      return <Receipt className={className} />;
    case "gamepad-2":
      return <Gamepad2 className={className} />;
    case "heart-pulse":
      return <HeartPulse className={className} />;
    case "briefcase":
      return <Briefcase className={className} />;
    case "sparkles":
      return <Sparkles className={className} />;
    case "gift":
      return <Gift className={className} />;
    case "plus-circle":
      return <PlusCircle className={className} />;
    case "circle-ellipsis":
      return <CircleEllipsis className={className} />;
    case "banknote":
      return <Banknote className={className} />;
    case "building":
    case "bank":
      return <Building2 className={className} />;
    case "smartphone":
    case "ewallet":
      return <Smartphone className={className} />;
    case "credit-card":
      return <CreditCard className={className} />;
    case "users":
    case "shared":
      return <Users className={className} />;
    case "loan":
      return <HandCoins className={className} />;
    case "transfer":
      return <ArrowLeftRight className={className} />;
    case "investment":
    case "trending-up":
      return <TrendingUp className={className} />;
    case "wallet":
      return <Wallet className={className} />;
    default:
      return <Tag className={className} />;
  }
}

export const TRANSACTION_TYPE_META: Record<
  TransactionTypeValue,
  { bg: string; label: string; sign: string; textOnDark: string }
> = {
  INCOME: {
    label: "Pemasukan",
    bg: "bg-mint text-ink",
    textOnDark: "text-mint",
    sign: "+",
  },
  EXPENSE: {
    label: "Pengeluaran",
    bg: "bg-bata text-ink",
    textOnDark: "text-bata",
    sign: "-",
  },
  TRANSFER: {
    label: "Transfer",
    bg: "bg-lavender-soft text-ink",
    textOnDark: "text-lavender-soft",
    sign: "",
  },
  DEBT: {
    label: "Hutang",
    bg: "bg-lavender text-ink",
    textOnDark: "text-lavender",
    sign: "",
  },
  RECEIVABLE: {
    label: "Piutang",
    bg: "bg-kuning text-ink",
    textOnDark: "text-kuning",
    sign: "",
  },
};

export const DEBT_STATUS_META: Record<
  DebtStatusValue,
  { bg: string; label: string }
> = {
  UNPAID: {
    label: "Belum Lunas",
    bg: "bg-bata text-ink",
  },
  PENDING_CONFIRMATION: {
    label: "Menunggu Konfirmasi",
    bg: "bg-kuning text-ink",
  },
  SETTLED: {
    label: "Lunas",
    bg: "bg-mint text-ink",
  },
};

/** Nama, warna awal, dan logo awal tiap jenis dompet. */
export const WALLET_TYPE_META: Record<
  WalletTypeValue,
  { accent: string; code: string; icon: string; label: string }
> = {
  CASH: { label: "Tunai", code: "TUNAI", accent: "#8AE8A8", icon: "wallet" },
  BANK: { label: "Bank", code: "BANK", accent: "#A78BFA", icon: "bank" },
  EWALLET: {
    label: "E-wallet",
    code: "E-WALLET",
    accent: "#E85D26",
    icon: "ewallet",
  },
  INVESTMENT: {
    label: "Investasi",
    code: "INVESTASI",
    accent: "#60A5FA",
    icon: "investment",
  },
  SHARED: {
    label: "Dompet Bersama",
    code: "BERSAMA",
    accent: "#FFD54F",
    icon: "shared",
  },
};

export function TransactionTypeBadge({
  type,
  isPatungan = false,
}: {
  type: TransactionTypeValue;
  isPatungan?: boolean;
}) {
  const meta = TRANSACTION_TYPE_META[type];
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={`border-ink inline-flex items-center rounded-full border-2 px-2.5 py-0.5 text-[11px] font-bold tracking-wide ${meta.bg}`}
      >
        {meta.label}
      </span>
      {isPatungan ? (
        <span className="border-ink bg-kuning text-ink inline-flex items-center rounded-full border-2 px-2 py-0.5 text-[11px] font-bold">
          Patungan
        </span>
      ) : null}
    </span>
  );
}

export function DebtStatusBadge({
  status,
}: {
  status: DebtStatusValue | null | undefined;
}) {
  if (!status) {
    return null;
  }
  const meta = DEBT_STATUS_META[status];
  return (
    <span
      className={`border-ink inline-flex items-center rounded-full border-2 px-2.5 py-0.5 text-[11px] font-bold ${meta.bg}`}
    >
      {meta.label}
    </span>
  );
}
