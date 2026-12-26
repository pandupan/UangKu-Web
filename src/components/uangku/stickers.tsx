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

export function UangkuMascotSticker({
  className = "h-9 w-9",
}: {
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      viewBox="0 0 64 64"
    >
      {/* Outer white die-cut ring */}
      <circle cx="32" cy="32" fill="#FFFFFF" r="30" />
      {/* Thick black ink ring */}
      <circle
        cx="32"
        cy="32"
        fill="#FFD54F"
        r="26"
        stroke="#111111"
        strokeWidth="3.5"
      />
      {/* Inner batik coin shine */}
      <circle
        cx="32"
        cy="32"
        fill="none"
        r="20"
        stroke="#111111"
        strokeDasharray="4 4"
        strokeOpacity="0.25"
        strokeWidth="2"
      />
      {/* Cute cheek blushes */}
      <circle cx="19" cy="35" fill="#E85D26" fillOpacity="0.55" r="3.5" />
      <circle cx="45" cy="35" fill="#E85D26" fillOpacity="0.55" r="3.5" />
      {/* Happy eyes */}
      <circle cx="24" cy="27" fill="#111111" r="3.2" />
      <circle cx="40" cy="27" fill="#111111" r="3.2" />
      <circle cx="25" cy="25.8" fill="#FFFFFF" r="1.1" />
      <circle cx="41" cy="25.8" fill="#FFFFFF" r="1.1" />
      {/* Grinning mouth */}
      <path
        d="M24 36.5C26.5 41 37.5 41 40 36.5"
        stroke="#111111"
        strokeLinecap="round"
        strokeWidth="3.2"
      />
      {/* Tiny mint sparkle crown */}
      <path
        d="M32 6L34.5 11.5L40 14L34.5 16.5L32 22L29.5 16.5L24 14L29.5 11.5L32 6Z"
        fill="#8AE8A8"
        stroke="#111111"
        strokeLinejoin="round"
        strokeWidth="2"
        transform="translate(15 -4) scale(0.55)"
      />
    </svg>
  );
}

export function NightSkyMoonSticker({
  className = "h-24 w-24",
}: {
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      viewBox="0 0 120 120"
    >
      {/* Die-cut crescent moon */}
      <path
        d="M44 26C30 42 32 68 48 82C64 96 90 94 102 78C86 84 68 78 58 64C48 50 48 34 44 26Z"
        fill="#FFFFFF"
        stroke="#FFFFFF"
        strokeLinejoin="round"
        strokeWidth="12"
      />
      <path
        d="M44 26C30 42 32 68 48 82C64 96 90 94 102 78C86 84 68 78 58 64C48 50 48 34 44 26Z"
        fill="#FFD54F"
        stroke="#111111"
        strokeLinejoin="round"
        strokeWidth="3.5"
      />
      {/* Star buddy */}
      <path
        d="M78 24L82.5 34L93 35.5L85.2 42.8L87.2 53L78 48L68.8 53L70.8 42.8L63 35.5L73.5 34L78 24Z"
        fill="#FFFFFF"
        stroke="#FFFFFF"
        strokeLinejoin="round"
        strokeWidth="9"
      />
      <path
        d="M78 24L82.5 34L93 35.5L85.2 42.8L87.2 53L78 48L68.8 53L70.8 42.8L63 35.5L73.5 34L78 24Z"
        fill="#8AE8A8"
        stroke="#111111"
        strokeLinejoin="round"
        strokeWidth="3"
      />
      {/* Little Rp sparkle */}
      <circle
        cx="26"
        cy="34"
        fill="#A78BFA"
        r="6"
        stroke="#111111"
        strokeWidth="2.5"
      />
    </svg>
  );
}

export function VoiceMicSticker({
  className = "h-24 w-24",
}: {
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      viewBox="0 0 120 120"
    >
      {/* Die-cut sticker white backing */}
      <rect
        fill="#FFFFFF"
        height="88"
        rx="28"
        stroke="#FFFFFF"
        strokeWidth="10"
        width="88"
        x="16"
        y="16"
      />
      <rect
        fill="#E85D26"
        height="84"
        rx="24"
        stroke="#111111"
        strokeWidth="3.5"
        width="84"
        x="18"
        y="18"
      />
      {/* Mic capsule */}
      <rect
        fill="#FFD54F"
        height="34"
        rx="12"
        stroke="#111111"
        strokeWidth="3.5"
        width="24"
        x="48"
        y="30"
      />
      <path
        d="M38 56C38 68.15 47.85 78 60 78C72.15 78 82 68.15 82 56"
        stroke="#111111"
        strokeLinecap="round"
        strokeWidth="4"
      />
      <path
        d="M60 78V90M48 90H72"
        stroke="#111111"
        strokeLinecap="round"
        strokeWidth="4"
      />
      {/* Sound waves */}
      <path
        d="M31 44C28 48 28 54 31 58M89 44C92 48 92 54 89 58"
        stroke="#FAF8F4"
        strokeLinecap="round"
        strokeWidth="3.5"
      />
    </svg>
  );
}

export function CoupleHeartsSticker({
  className = "h-24 w-28",
}: {
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      viewBox="0 0 140 110"
    >
      {/* Left buddy */}
      <circle
        cx="46"
        cy="58"
        fill="#FFFFFF"
        r="30"
        stroke="#FFFFFF"
        strokeWidth="8"
      />
      <circle
        cx="46"
        cy="58"
        fill="#FFD54F"
        r="28"
        stroke="#111111"
        strokeWidth="3.5"
      />
      <circle cx="38" cy="54" fill="#111111" r="3" />
      <circle cx="54" cy="54" fill="#111111" r="3" />
      <path
        d="M39 63C42 67 50 67 53 63"
        stroke="#111111"
        strokeLinecap="round"
        strokeWidth="3"
      />
      {/* Right buddy */}
      <circle
        cx="94"
        cy="58"
        fill="#FFFFFF"
        r="30"
        stroke="#FFFFFF"
        strokeWidth="8"
      />
      <circle
        cx="94"
        cy="58"
        fill="#8AE8A8"
        r="28"
        stroke="#111111"
        strokeWidth="3.5"
      />
      <circle cx="86" cy="54" fill="#111111" r="3" />
      <circle cx="102" cy="54" fill="#111111" r="3" />
      <path
        d="M87 63C90 67 98 67 101 63"
        stroke="#111111"
        strokeLinecap="round"
        strokeWidth="3"
      />
      {/* Center heart sticker */}
      <path
        d="M70 42C70 42 56 32 56 22C56 16.5 60.5 13 65 13C67.8 13 69.2 14.5 70 16.5C70.8 14.5 72.2 13 75 13C79.5 13 84 16.5 84 22C84 32 70 42 70 42Z"
        fill="#E85D26"
        stroke="#111111"
        strokeLinejoin="round"
        strokeWidth="3"
      />
    </svg>
  );
}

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
    bg: "bg-[#8AE8A8] text-[#111111]",
    textOnDark: "text-[#8AE8A8]",
    sign: "+",
  },
  EXPENSE: {
    label: "Pengeluaran",
    bg: "bg-[#E85D26] text-[#111111]",
    textOnDark: "text-[#E85D26]",
    sign: "-",
  },
  TRANSFER: {
    label: "Transfer",
    bg: "bg-[#C4B5FD] text-[#111111]",
    textOnDark: "text-[#C4B5FD]",
    sign: "",
  },
  DEBT: {
    label: "Hutang",
    bg: "bg-[#A78BFA] text-[#111111]",
    textOnDark: "text-[#A78BFA]",
    sign: "",
  },
  RECEIVABLE: {
    label: "Piutang",
    bg: "bg-[#FFD54F] text-[#111111]",
    textOnDark: "text-[#FFD54F]",
    sign: "",
  },
};

export const DEBT_STATUS_META: Record<
  DebtStatusValue,
  { bg: string; label: string }
> = {
  UNPAID: {
    label: "Belum Lunas",
    bg: "bg-[#E85D26] text-[#111111]",
  },
  PENDING_CONFIRMATION: {
    label: "Menunggu Konfirmasi",
    bg: "bg-[#FFD54F] text-[#111111]",
  },
  SETTLED: {
    label: "Lunas",
    bg: "bg-[#8AE8A8] text-[#111111]",
  },
};

export const WALLET_TYPE_META: Record<
  WalletTypeValue,
  { accent: string; code: string; icon: string; label: string }
> = {
  CASH: {
    label: "Tunai",
    code: "TUNAI",
    accent: "#8AE8A8",
    icon: "banknote",
  },
  BANK: {
    label: "Bank",
    code: "BANK",
    accent: "#A78BFA",
    icon: "building",
  },
  EWALLET: {
    label: "E-Wallet",
    code: "E-WALLET",
    accent: "#E85D26",
    icon: "smartphone",
  },
  INVESTMENT: {
    label: "Sekuritas / Investasi",
    code: "INVESTASI",
    accent: "#10B981",
    icon: "investment",
  },
  SHARED: {
    label: "Dompet Bersama",
    code: "BERSAMA",
    accent: "#FFD54F",
    icon: "users",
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
        className={`inline-flex items-center rounded-full border-2 border-[#111111] px-2.5 py-0.5 text-[11px] font-bold tracking-wide ${meta.bg}`}
      >
        {meta.label}
      </span>
      {isPatungan ? (
        <span className="inline-flex items-center rounded-full border-2 border-[#111111] bg-[#FFD54F] px-2 py-0.5 text-[11px] font-bold text-[#111111]">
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
      className={`inline-flex items-center rounded-full border-2 border-[#111111] px-2.5 py-0.5 text-[11px] font-bold ${meta.bg}`}
    >
      {meta.label}
    </span>
  );
}
