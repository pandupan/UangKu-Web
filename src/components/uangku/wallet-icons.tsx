"use client";

import { Check, ImagePlus, RotateCcw } from "lucide-react";
import type { ChangeEvent, KeyboardEvent } from "react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

export type WalletIconGroup = "bank" | "ewallet" | "investment" | "general";
export type WalletIconSize = "xs" | "sm" | "md" | "lg";
export type WalletIconDefaultType =
  "CASH" | "BANK" | "EWALLET" | "INVESTMENT" | "SHARED";

export interface WalletIconPreset {
  accent: string;
  bg: string;
  defaultWalletType: WalletIconDefaultType;
  fg: string;
  group: WalletIconGroup;
  id: string;
  label: string;
  shortCode: string;
}

export const WALLET_ICON_GROUPS: readonly {
  id: WalletIconGroup;
  label: string;
}[] = [
  { id: "bank", label: "Bank" },
  { id: "ewallet", label: "E-Wallet" },
  { id: "investment", label: "Sekuritas" },
  { id: "general", label: "Umum" },
];

export const WALLET_ICON_CATALOG: readonly WalletIconPreset[] = [
  // Bank
  {
    id: "bca",
    label: "BCA",
    group: "bank",
    bg: "#005BAA",
    fg: "#FFFFFF",
    accent: "#38BDF8",
    shortCode: "BCA",
    defaultWalletType: "BANK",
  },
  {
    id: "mandiri",
    label: "Mandiri",
    group: "bank",
    bg: "#003D79",
    fg: "#FFB700",
    accent: "#FFB700",
    shortCode: "MDR",
    defaultWalletType: "BANK",
  },
  {
    id: "bri",
    label: "BRI",
    group: "bank",
    bg: "#00529C",
    fg: "#FFFFFF",
    accent: "#F37021",
    shortCode: "BRI",
    defaultWalletType: "BANK",
  },
  {
    id: "bni",
    label: "BNI",
    group: "bank",
    bg: "#F15A22",
    fg: "#FFFFFF",
    accent: "#006677",
    shortCode: "BNI",
    defaultWalletType: "BANK",
  },
  {
    id: "bsi",
    label: "BSI",
    group: "bank",
    bg: "#00A39D",
    fg: "#FFFFFF",
    accent: "#F8AD3C",
    shortCode: "BSI",
    defaultWalletType: "BANK",
  },
  {
    id: "cimb",
    label: "CIMB Niaga",
    group: "bank",
    bg: "#790008",
    fg: "#FFFFFF",
    accent: "#ED1C24",
    shortCode: "CIMB",
    defaultWalletType: "BANK",
  },
  {
    id: "jago",
    label: "Bank Jago",
    group: "bank",
    bg: "#FFBF00",
    fg: "#111111",
    accent: "#7C3AED",
    shortCode: "JAGO",
    defaultWalletType: "BANK",
  },
  {
    id: "seabank",
    label: "SeaBank",
    group: "bank",
    bg: "#F26722",
    fg: "#FFFFFF",
    accent: "#FFE066",
    shortCode: "SEA",
    defaultWalletType: "BANK",
  },
  {
    id: "blu",
    label: "blu BCA",
    group: "bank",
    bg: "#00B5E2",
    fg: "#FFFFFF",
    accent: "#005BAA",
    shortCode: "blu",
    defaultWalletType: "BANK",
  },
  {
    id: "jenius",
    label: "Jenius",
    group: "bank",
    bg: "#00A5E5",
    fg: "#FFFFFF",
    accent: "#BAE6FD",
    shortCode: "JNS",
    defaultWalletType: "BANK",
  },
  {
    id: "permata",
    label: "Permata",
    group: "bank",
    bg: "#1B7D4F",
    fg: "#FFFFFF",
    accent: "#B7E150",
    shortCode: "PMT",
    defaultWalletType: "BANK",
  },
  {
    id: "bank",
    label: "Bank Umum",
    group: "bank",
    bg: "#A78BFA",
    fg: "#111111",
    accent: "#FAF8F4",
    shortCode: "BANK",
    defaultWalletType: "BANK",
  },

  // E-Wallet
  {
    id: "gopay",
    label: "GoPay",
    group: "ewallet",
    bg: "#00AED6",
    fg: "#FFFFFF",
    accent: "#00AA13",
    shortCode: "GP",
    defaultWalletType: "EWALLET",
  },
  {
    id: "ovo",
    label: "OVO",
    group: "ewallet",
    bg: "#4C3494",
    fg: "#FFFFFF",
    accent: "#C4B5FD",
    shortCode: "OVO",
    defaultWalletType: "EWALLET",
  },
  {
    id: "dana",
    label: "DANA",
    group: "ewallet",
    bg: "#118EEA",
    fg: "#FFFFFF",
    accent: "#BAE6FD",
    shortCode: "DANA",
    defaultWalletType: "EWALLET",
  },
  {
    id: "shopeepay",
    label: "ShopeePay",
    group: "ewallet",
    bg: "#EE4D2D",
    fg: "#FFFFFF",
    accent: "#FFD54F",
    shortCode: "SPay",
    defaultWalletType: "EWALLET",
  },
  {
    id: "linkaja",
    label: "LinkAja",
    group: "ewallet",
    bg: "#E82529",
    fg: "#FFFFFF",
    accent: "#FECACA",
    shortCode: "LA",
    defaultWalletType: "EWALLET",
  },
  {
    id: "ewallet",
    label: "E-Wallet Umum",
    group: "ewallet",
    bg: "#E85D26",
    fg: "#FFFFFF",
    accent: "#FFD54F",
    shortCode: "EW",
    defaultWalletType: "EWALLET",
  },

  // Sekuritas & Investasi
  {
    id: "bibit",
    label: "Bibit",
    group: "investment",
    bg: "#00AB6B",
    fg: "#FFFFFF",
    accent: "#8AE8A8",
    shortCode: "BBT",
    defaultWalletType: "INVESTMENT",
  },
  {
    id: "stockbit",
    label: "Stockbit",
    group: "investment",
    bg: "#00AA5B",
    fg: "#FFFFFF",
    accent: "#D9F99D",
    shortCode: "SB",
    defaultWalletType: "INVESTMENT",
  },
  {
    id: "ajaib",
    label: "Ajaib",
    group: "investment",
    bg: "#1860F3",
    fg: "#FFFFFF",
    accent: "#93C5FD",
    shortCode: "AJB",
    defaultWalletType: "INVESTMENT",
  },
  {
    id: "bareksa",
    label: "Bareksa",
    group: "investment",
    bg: "#2E7D32",
    fg: "#FFFFFF",
    accent: "#A5D6A7",
    shortCode: "BRK",
    defaultWalletType: "INVESTMENT",
  },
  {
    id: "pluang",
    label: "Pluang",
    group: "investment",
    bg: "#1E3A8A",
    fg: "#FFFFFF",
    accent: "#38BDF8",
    shortCode: "PLG",
    defaultWalletType: "INVESTMENT",
  },
  {
    id: "ipot",
    label: "IPOT",
    group: "investment",
    bg: "#7C3AED",
    fg: "#FFFFFF",
    accent: "#DDD6FE",
    shortCode: "IPOT",
    defaultWalletType: "INVESTMENT",
  },
  {
    id: "investment",
    label: "Saham / Sekuritas",
    group: "investment",
    bg: "#10B981",
    fg: "#111111",
    accent: "#FFFFFF",
    shortCode: "INV",
    defaultWalletType: "INVESTMENT",
  },

  // Umum
  {
    id: "wallet",
    label: "Tunai",
    group: "general",
    bg: "#FFD54F",
    fg: "#111111",
    accent: "#FFFFFF",
    shortCode: "RP",
    defaultWalletType: "CASH",
  },
  {
    id: "savings",
    label: "Tabungan",
    group: "general",
    bg: "#8AE8A8",
    fg: "#111111",
    accent: "#FFFFFF",
    shortCode: "TBG",
    defaultWalletType: "CASH",
  },
  {
    id: "shared",
    label: "Dompet Bersama",
    group: "general",
    bg: "#A78BFA",
    fg: "#111111",
    accent: "#FFD54F",
    shortCode: "2P",
    defaultWalletType: "SHARED",
  },
  {
    id: "credit-card",
    label: "Kartu Kredit",
    group: "general",
    bg: "#E85D26",
    fg: "#FFFFFF",
    accent: "#FFD54F",
    shortCode: "CC",
    defaultWalletType: "BANK",
  },
];

const PRESET_BY_ID = new Map<string, WalletIconPreset>(
  WALLET_ICON_CATALOG.map((preset) => [preset.id, preset])
);

const LEGACY_ICON_ALIAS: Record<string, string> = {
  banknote: "wallet",
  building: "bank",
  smartphone: "ewallet",
  users: "shared",
  cash: "wallet",
  sekuritas: "investment",
};

const TYPE_FALLBACK_ICON: Record<string, string> = {
  CASH: "wallet",
  BANK: "bank",
  EWALLET: "ewallet",
  INVESTMENT: "investment",
  SHARED: "shared",
};

const SIZE_METRICS: Record<
  WalletIconSize,
  { box: string; px: number; radius: string }
> = {
  xs: { px: 22, box: "h-[22px] w-[22px]", radius: "rounded-[7px]" },
  sm: { px: 28, box: "h-7 w-7", radius: "rounded-[9px]" },
  md: { px: 36, box: "h-9 w-9", radius: "rounded-[11px]" },
  lg: { px: 48, box: "h-12 w-12", radius: "rounded-[14px]" },
};

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const LEADING_SLASHES_REGEX = /^\/+/u;

function encodePath(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (
    trimmed.startsWith("/api/files/") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://")
  ) {
    return trimmed;
  }
  const normalized = trimmed.replace(LEADING_SLASHES_REGEX, "");
  return `/api/files/${normalized
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/")}`;
}

export function getWalletIconPreset(
  icon?: string | null,
  walletType?: string | null
): WalletIconPreset {
  const cleaned = (icon ?? "").trim().toLowerCase();
  const normalizedId = LEGACY_ICON_ALIAS[cleaned] ?? cleaned;
  const direct = PRESET_BY_ID.get(normalizedId);
  if (direct) {
    return direct;
  }
  const fallbackId = TYPE_FALLBACK_ICON[(walletType ?? "").toUpperCase()];
  if (fallbackId) {
    const byType = PRESET_BY_ID.get(fallbackId);
    if (byType) {
      return byType;
    }
  }
  return PRESET_BY_ID.get("wallet") as WalletIconPreset;
}

function renderBrandEmblem(preset: WalletIconPreset) {
  switch (preset.id) {
    case "bca":
      return (
        <>
          <path
            d="M27 7C31 10 33 14.5 33 19"
            stroke={preset.accent}
            strokeLinecap="round"
            strokeOpacity="0.65"
            strokeWidth="2.4"
          />
          <path
            d="M23 9.5C26 11.5 28 14.5 28 18"
            stroke={preset.accent}
            strokeLinecap="round"
            strokeOpacity="0.45"
            strokeWidth="2"
          />
          <text
            dominantBaseline="central"
            fill={preset.fg}
            fontFamily="var(--font-display), system-ui, sans-serif"
            fontSize="12.5"
            fontWeight="800"
            letterSpacing="-0.4"
            textAnchor="middle"
            x="20"
            y="22.5"
          >
            BCA
          </text>
        </>
      );
    case "mandiri":
      return (
        <>
          <path
            d="M7 14C13 9 20 9 26 13.5C29 15.8 32 14.5 34.5 11.5"
            stroke={preset.accent}
            strokeLinecap="round"
            strokeWidth="3.2"
          />
          <text
            dominantBaseline="central"
            fill="#FFFFFF"
            fontFamily="var(--font-display), system-ui, sans-serif"
            fontSize="11"
            fontWeight="800"
            letterSpacing="-0.3"
            textAnchor="middle"
            x="20"
            y="26.5"
          >
            MDR
          </text>
        </>
      );
    case "bri":
      return (
        <>
          <path d="M26 4H35V13L26 4Z" fill={preset.accent} />
          <text
            dominantBaseline="central"
            fill={preset.fg}
            fontFamily="var(--font-display), system-ui, sans-serif"
            fontSize="12.5"
            fontWeight="800"
            letterSpacing="-0.3"
            textAnchor="middle"
            x="20"
            y="21.5"
          >
            BRI
          </text>
        </>
      );
    case "bni":
      return (
        <>
          <rect
            fill={preset.accent}
            height="6"
            rx="2"
            width="12"
            x="14"
            y="6.5"
          />
          <text
            dominantBaseline="central"
            fill={preset.fg}
            fontFamily="var(--font-display), system-ui, sans-serif"
            fontSize="12.5"
            fontWeight="800"
            letterSpacing="-0.3"
            textAnchor="middle"
            x="20"
            y="24"
          >
            BNI
          </text>
        </>
      );
    case "bsi":
      return (
        <>
          <circle cx="30" cy="10" fill={preset.accent} r="3.4" />
          <text
            dominantBaseline="central"
            fill={preset.fg}
            fontFamily="var(--font-display), system-ui, sans-serif"
            fontSize="12.5"
            fontWeight="800"
            letterSpacing="-0.3"
            textAnchor="middle"
            x="19.5"
            y="22.5"
          >
            BSI
          </text>
        </>
      );
    case "cimb":
      return (
        <>
          <path d="M5 10L14 10L10 15L5 15Z" fill={preset.accent} />
          <text
            dominantBaseline="central"
            fill={preset.fg}
            fontFamily="var(--font-display), system-ui, sans-serif"
            fontSize="10"
            fontWeight="800"
            letterSpacing="-0.3"
            textAnchor="middle"
            x="20"
            y="23.5"
          >
            CIMB
          </text>
        </>
      );
    case "jago":
      return (
        <>
          <path
            d="M13 28C16 31.5 24 31.5 27 28"
            stroke={preset.accent}
            strokeLinecap="round"
            strokeWidth="2.8"
          />
          <text
            dominantBaseline="central"
            fill={preset.fg}
            fontFamily="var(--font-display), system-ui, sans-serif"
            fontSize="10"
            fontWeight="800"
            letterSpacing="-0.3"
            textAnchor="middle"
            x="20"
            y="18.5"
          >
            JAGO
          </text>
        </>
      );
    case "seabank":
      return (
        <>
          <path
            d="M8 29C12 26 16 32 20 29C24 26 28 32 32 29"
            stroke={preset.accent}
            strokeLinecap="round"
            strokeWidth="2.4"
          />
          <text
            dominantBaseline="central"
            fill={preset.fg}
            fontFamily="var(--font-display), system-ui, sans-serif"
            fontSize="12"
            fontWeight="800"
            letterSpacing="-0.3"
            textAnchor="middle"
            x="20"
            y="18"
          >
            SEA
          </text>
        </>
      );
    case "blu":
      return (
        <>
          <circle cx="30" cy="11" fill={preset.accent} r="3.2" />
          <text
            dominantBaseline="central"
            fill={preset.fg}
            fontFamily="var(--font-display), system-ui, sans-serif"
            fontSize="13.5"
            fontWeight="800"
            letterSpacing="-0.4"
            textAnchor="middle"
            x="19.5"
            y="22.5"
          >
            blu
          </text>
        </>
      );
    case "jenius":
      return (
        <>
          <circle cx="11" cy="10" fill={preset.accent} r="2.1" />
          <circle cx="17" cy="10" fill="#FFFFFF" r="2.1" />
          <text
            dominantBaseline="central"
            fill={preset.fg}
            fontFamily="var(--font-display), system-ui, sans-serif"
            fontSize="11.5"
            fontWeight="800"
            letterSpacing="-0.3"
            textAnchor="middle"
            x="20"
            y="24"
          >
            JNS
          </text>
        </>
      );
    case "permata":
      return (
        <>
          <path d="M20 6L26 11.5L20 17L14 11.5Z" fill={preset.accent} />
          <text
            dominantBaseline="central"
            fill={preset.fg}
            fontFamily="var(--font-display), system-ui, sans-serif"
            fontSize="10.5"
            fontWeight="800"
            letterSpacing="-0.3"
            textAnchor="middle"
            x="20"
            y="27"
          >
            PMT
          </text>
        </>
      );
    case "gopay":
      return (
        <>
          <circle
            cx="20"
            cy="12.5"
            fill="none"
            r="4.2"
            stroke="#FFFFFF"
            strokeWidth="2.5"
          />
          <circle cx="20" cy="12.5" fill={preset.accent} r="1.7" />
          <text
            dominantBaseline="central"
            fill={preset.fg}
            fontFamily="var(--font-display), system-ui, sans-serif"
            fontSize="12"
            fontWeight="800"
            letterSpacing="-0.2"
            textAnchor="middle"
            x="20"
            y="26.5"
          >
            GP
          </text>
        </>
      );
    case "ovo":
      return (
        <>
          <circle
            cx="20"
            cy="20"
            fill="none"
            r="13.5"
            stroke={preset.accent}
            strokeOpacity="0.45"
            strokeWidth="2"
          />
          <text
            dominantBaseline="central"
            fill={preset.fg}
            fontFamily="var(--font-display), system-ui, sans-serif"
            fontSize="12.5"
            fontWeight="800"
            letterSpacing="-0.3"
            textAnchor="middle"
            x="20"
            y="20.5"
          >
            OVO
          </text>
        </>
      );
    case "dana":
      return (
        <>
          <path
            d="M8 12C13 9 18 14 23 11.5C27 9.5 30 11 32 12.5"
            stroke={preset.accent}
            strokeLinecap="round"
            strokeWidth="2.4"
          />
          <text
            dominantBaseline="central"
            fill={preset.fg}
            fontFamily="var(--font-display), system-ui, sans-serif"
            fontSize="10"
            fontWeight="800"
            letterSpacing="-0.3"
            textAnchor="middle"
            x="20"
            y="24.5"
          >
            DANA
          </text>
        </>
      );
    case "shopeepay":
      return (
        <>
          <path
            d="M15 11.5C15 8.8 17.2 7 20 7C22.8 7 25 8.8 25 11.5"
            fill="none"
            stroke={preset.accent}
            strokeLinecap="round"
            strokeWidth="2.4"
          />
          <text
            dominantBaseline="central"
            fill={preset.fg}
            fontFamily="var(--font-display), system-ui, sans-serif"
            fontSize="10"
            fontWeight="800"
            letterSpacing="-0.3"
            textAnchor="middle"
            x="20"
            y="23.5"
          >
            SPay
          </text>
        </>
      );
    case "linkaja":
      return (
        <>
          <rect
            fill="none"
            height="7"
            rx="3.5"
            stroke={preset.accent}
            strokeWidth="2.2"
            width="16"
            x="12"
            y="7.5"
          />
          <text
            dominantBaseline="central"
            fill={preset.fg}
            fontFamily="var(--font-display), system-ui, sans-serif"
            fontSize="12.5"
            fontWeight="800"
            letterSpacing="-0.2"
            textAnchor="middle"
            x="20"
            y="25.5"
          >
            LA
          </text>
        </>
      );
    case "bibit":
      return (
        <>
          <path
            d="M20 16C20 10.5 24 8 28.5 8.5C28 13 25 16 20 16Z"
            fill={preset.accent}
          />
          <path
            d="M20 16C20 11.5 16.5 9.5 12.5 10C13 13.8 15.8 16 20 16Z"
            fill="#FFFFFF"
          />
          <text
            dominantBaseline="central"
            fill={preset.fg}
            fontFamily="var(--font-display), system-ui, sans-serif"
            fontSize="10.5"
            fontWeight="800"
            letterSpacing="-0.2"
            textAnchor="middle"
            x="20"
            y="27"
          >
            BBT
          </text>
        </>
      );
    case "stockbit":
      return (
        <>
          <path
            d="M11 16L16.5 11.5L21 14L28.5 8.5"
            fill="none"
            stroke={preset.accent}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2.5"
          />
          <text
            dominantBaseline="central"
            fill={preset.fg}
            fontFamily="var(--font-display), system-ui, sans-serif"
            fontSize="12.5"
            fontWeight="800"
            letterSpacing="-0.2"
            textAnchor="middle"
            x="20"
            y="26.5"
          >
            SB
          </text>
        </>
      );
    case "ajaib":
      return (
        <>
          <path
            d="M13 14.5L20 8L27 14.5"
            fill="none"
            stroke={preset.accent}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2.8"
          />
          <text
            dominantBaseline="central"
            fill={preset.fg}
            fontFamily="var(--font-display), system-ui, sans-serif"
            fontSize="11.5"
            fontWeight="800"
            letterSpacing="-0.3"
            textAnchor="middle"
            x="20"
            y="26"
          >
            AJB
          </text>
        </>
      );
    case "bareksa":
      return (
        <>
          <rect
            fill={preset.accent}
            height="6"
            rx="1.2"
            width="3.5"
            x="12"
            y="10.5"
          />
          <rect
            fill="#FFFFFF"
            height="9"
            rx="1.2"
            width="3.5"
            x="18.2"
            y="7.5"
          />
          <rect
            fill={preset.accent}
            height="11"
            rx="1.2"
            width="3.5"
            x="24.5"
            y="5.5"
          />
          <text
            dominantBaseline="central"
            fill={preset.fg}
            fontFamily="var(--font-display), system-ui, sans-serif"
            fontSize="10.5"
            fontWeight="800"
            letterSpacing="-0.2"
            textAnchor="middle"
            x="20"
            y="27"
          >
            BRK
          </text>
        </>
      );
    case "pluang":
      return (
        <>
          <circle
            cx="20"
            cy="12"
            fill="none"
            r="4.5"
            stroke={preset.accent}
            strokeWidth="2.4"
          />
          <text
            dominantBaseline="central"
            fill={preset.fg}
            fontFamily="var(--font-display), system-ui, sans-serif"
            fontSize="11"
            fontWeight="800"
            letterSpacing="-0.2"
            textAnchor="middle"
            x="20"
            y="26.5"
          >
            PLG
          </text>
        </>
      );
    case "ipot":
      return (
        <>
          <circle cx="13" cy="11" fill={preset.accent} r="2.2" />
          <circle cx="20" cy="11" fill="#FFFFFF" r="2.2" />
          <circle cx="27" cy="11" fill={preset.accent} r="2.2" />
          <text
            dominantBaseline="central"
            fill={preset.fg}
            fontFamily="var(--font-display), system-ui, sans-serif"
            fontSize="10.5"
            fontWeight="800"
            letterSpacing="-0.3"
            textAnchor="middle"
            x="20"
            y="25"
          >
            IPOT
          </text>
        </>
      );
    case "bank":
      return (
        <g
          stroke="#111111"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2.3"
        >
          <path d="M9.5 16L20 9.5L30.5 16H9.5Z" fill="#FAF8F4" />
          <path d="M13 16V26M20 16V26M27 16V26" />
          <path d="M9.5 28.5H30.5" />
        </g>
      );
    case "ewallet":
      return (
        <g
          stroke="#111111"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2.2"
        >
          <rect fill="#FAF8F4" height="20" rx="3.5" width="14" x="13" y="10" />
          <circle cx="20" cy="19" fill={preset.accent} r="3.2" />
          <path d="M18 26.5H22" />
        </g>
      );
    case "investment":
      return (
        <g
          stroke="#111111"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2.3"
        >
          <path d="M10 27.5H30" />
          <path d="M11 23L17 17L21.5 20.5L29 12" fill="none" />
          <path d="M24 12H29V17" fill="none" />
        </g>
      );
    case "wallet":
      return (
        <g
          stroke="#111111"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2.2"
        >
          <rect
            fill="#FAF8F4"
            height="16"
            rx="3.5"
            width="21"
            x="9.5"
            y="12.5"
          />
          <path
            d="M23.5 18H30.5V23H23.5C22.1 23 21 21.9 21 20.5C21 19.1 22.1 18 23.5 18Z"
            fill="#8AE8A8"
          />
          <circle cx="24.2" cy="20.5" fill="#111111" r="1" stroke="none" />
        </g>
      );
    case "savings":
      return (
        <g
          stroke="#111111"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2.2"
        >
          <circle cx="20" cy="20" fill="#FAF8F4" r="9.5" />
          <text
            dominantBaseline="central"
            fill="#111111"
            fontFamily="var(--font-display), system-ui, sans-serif"
            fontSize="10.5"
            fontWeight="800"
            stroke="none"
            textAnchor="middle"
            x="20"
            y="20.5"
          >
            Rp
          </text>
        </g>
      );
    case "shared":
      return (
        <g
          stroke="#111111"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2.2"
        >
          <circle cx="15" cy="16" fill="#FFD54F" r="4" />
          <circle cx="25" cy="16" fill="#8AE8A8" r="4" />
          <path
            d="M9.5 28C10.5 24 13 22.5 15.5 22.5C18 22.5 20 24 20.5 28"
            fill="#FFD54F"
          />
          <path
            d="M19.5 28C20 24 22 22.5 24.5 22.5C27 22.5 29.5 24 30.5 28"
            fill="#8AE8A8"
          />
        </g>
      );
    case "credit-card":
      return (
        <g
          stroke="#111111"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2.2"
        >
          <rect fill="#FAF8F4" height="16" rx="3.2" width="22" x="9" y="12" />
          <path d="M9.5 17.5H30.5" />
          <rect
            fill={preset.accent}
            height="3.2"
            rx="1"
            width="5"
            x="13"
            y="21.5"
          />
        </g>
      );
    default:
      return (
        <text
          dominantBaseline="central"
          fill={preset.fg}
          fontFamily="var(--font-display), system-ui, sans-serif"
          fontSize="11"
          fontWeight="800"
          textAnchor="middle"
          x="20"
          y="20.5"
        >
          {preset.shortCode}
        </text>
      );
  }
}

export interface WalletIconProps {
  className?: string;
  icon: string;
  size?: WalletIconSize;
  type?: string;
}

export function WalletIcon({
  icon,
  type,
  size = "md",
  className = "",
}: WalletIconProps) {
  const metric = SIZE_METRICS[size];
  const rawIcon = icon.trim();

  if (rawIcon.startsWith("img:")) {
    const key = rawIcon.slice(4);
    return (
      /* biome-ignore lint/performance/noImgElement: User-uploaded wallet photo served from /api/files */
      <img
        alt=""
        className={`shrink-0 border-2 border-[#111111] bg-[#161618] object-cover outline-1 -outline-offset-1 outline-white/10 ${metric.box} ${metric.radius} ${className}`}
        height={metric.px}
        src={encodePath(key)}
        width={metric.px}
      />
    );
  }

  const preset = getWalletIconPreset(rawIcon, type);

  return (
    <svg
      aria-hidden="true"
      className={`shrink-0 ${metric.box} ${className}`}
      fill="none"
      height={metric.px}
      viewBox="0 0 40 40"
      width={metric.px}
    >
      <rect
        fill={preset.bg}
        height="36"
        rx="10"
        stroke="#111111"
        strokeWidth="2.5"
        width="36"
        x="2"
        y="2"
      />
      {renderBrandEmblem(preset)}
    </svg>
  );
}

export interface WalletIconPickerProps {
  onChange: (iconId: string) => void;
  onUploadPhoto?: (file: File) => Promise<void>;
  uploading?: boolean;
  value: string;
}

export function WalletIconPicker({
  value,
  onChange,
  onUploadPhoto,
  uploading = false,
}: WalletIconPickerProps) {
  const isCustomPhoto = value.startsWith("img:");
  const [activeGroup, setActiveGroup] = useState<WalletIconGroup>(() => {
    if (value && !value.startsWith("img:")) {
      const preset = PRESET_BY_ID.get(
        LEGACY_ICON_ALIAS[value.toLowerCase()] ?? value.toLowerCase()
      );
      if (preset) {
        return preset.group;
      }
    }
    return "bank";
  });
  const [uploadError, setUploadError] = useState<string | null>(null);

  const tabBarRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLSpanElement | null>(null);
  const tabRefs = useRef<
    Partial<Record<WalletIconGroup, HTMLButtonElement | null>>
  >({});
  const hasMeasuredRef = useRef(false);

  const syncPill = useCallback((group: WalletIconGroup, animate: boolean) => {
    const pill = pillRef.current;
    const activeButton = tabRefs.current[group];
    if (!(pill && activeButton)) {
      return;
    }
    if (!animate) {
      const prev = pill.style.transition;
      pill.style.transition = "none";
      pill.style.transform = `translateX(${activeButton.offsetLeft}px)`;
      pill.style.width = `${activeButton.offsetWidth}px`;
      void pill.offsetWidth;
      pill.style.transition = prev;
      return;
    }
    pill.style.transform = `translateX(${activeButton.offsetLeft}px)`;
    pill.style.width = `${activeButton.offsetWidth}px`;
  }, []);

  useLayoutEffect(() => {
    syncPill(activeGroup, hasMeasuredRef.current);
    hasMeasuredRef.current = true;
  }, [activeGroup, syncPill]);

  useEffect(() => {
    const handleResize = () => syncPill(activeGroup, false);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [activeGroup, syncPill]);

  const groupPresets = WALLET_ICON_CATALOG.filter(
    (item) => item.group === activeGroup
  );

  function handleTabKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number
  ) {
    let nextIndex = -1;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % WALLET_ICON_GROUPS.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex =
        (index - 1 + WALLET_ICON_GROUPS.length) % WALLET_ICON_GROUPS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = WALLET_ICON_GROUPS.length - 1;
    }
    if (nextIndex >= 0) {
      event.preventDefault();
      const targetGroup = WALLET_ICON_GROUPS[nextIndex]?.id;
      if (targetGroup) {
        setActiveGroup(targetGroup);
        tabRefs.current[targetGroup]?.focus();
      }
    }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    setUploadError(null);
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!(file && onUploadPhoto)) {
      return;
    }
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setUploadError("Gunakan foto berformat JPG, PNG, WebP, atau GIF.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError("Ukuran foto maksimal 5 MB.");
      return;
    }
    try {
      await onUploadPhoto(file);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Gagal mengunggah foto ikon."
      );
    }
  }

  return (
    <div className="space-y-3">
      {/* Group sliding tabs (transitions-dev t-tabs) */}
      <div
        aria-label="Kelompok ikon dompet"
        className="t-tabs w-full justify-between border-2 border-[#111111] p-1"
        ref={tabBarRef}
        role="tablist"
      >
        <span
          aria-hidden="true"
          className="t-tabs-pill border-2 border-[#111111] shadow-[2px_2px_0_#111111]"
          ref={pillRef}
        />
        {WALLET_ICON_GROUPS.map((group, idx) => {
          const isSelected = activeGroup === group.id;
          return (
            <button
              aria-selected={isSelected}
              className="t-tab t-focus flex-1 text-center text-xs font-extrabold whitespace-nowrap"
              data-testid={`wallet-icon-tab-${group.id}`}
              key={group.id}
              onClick={() => setActiveGroup(group.id)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              ref={(el) => {
                tabRefs.current[group.id] = el;
              }}
              role="tab"
              tabIndex={isSelected ? 0 : -1}
              type="button"
            >
              {group.label}
            </button>
          );
        })}
      </div>

      {/* Preset icon grid */}
      <div
        className="grid max-h-56 grid-cols-3 gap-2 overflow-y-auto overscroll-contain rounded-2xl border-2 border-[#111111] bg-[#161618] p-2 sm:grid-cols-4"
        role="tabpanel"
      >
        {groupPresets.map((preset) => {
          const normalizedValue =
            LEGACY_ICON_ALIAS[value.toLowerCase()] ?? value.toLowerCase();
          const isSelected = !isCustomPhoto && normalizedValue === preset.id;
          return (
            <button
              aria-pressed={isSelected}
              className={`t-btn t-focus relative flex flex-col items-center gap-1.5 rounded-xl border-2 p-2 text-center transition ${
                isSelected
                  ? "border-[#111111] bg-[#FFD54F] text-[#111111] shadow-[2px_2px_0_#111111]"
                  : "border-[#2D2D36] bg-[#222226] text-[#FAF8F4] hover:border-[#FFD54F]/60 hover:bg-[#2A2A32]"
              }`}
              data-testid={`wallet-icon-option-${preset.id}`}
              key={preset.id}
              onClick={() => onChange(preset.id)}
              type="button"
            >
              {isSelected ? (
                <span
                  aria-hidden="true"
                  className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full border border-[#111111] bg-[#111111] text-[#FFD54F]"
                >
                  <Check className="h-2.5 w-2.5" strokeWidth={3} />
                </span>
              ) : null}
              <WalletIcon icon={preset.id} size="md" />
              <span className="w-full truncate text-[11px] leading-tight font-bold">
                {preset.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Custom photo upload strip */}
      {onUploadPhoto ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-[#111111] bg-[#161618] p-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <WalletIcon icon={value} size="sm" />
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[#FAF8F4]">
                  {isCustomPhoto
                    ? "Foto kustom aktif"
                    : "Pakai logo atau foto sendiri"}
                </p>
                <p className="text-[11px] text-[#A8A4B3]">
                  JPG, PNG, atau WebP (maks. 5 MB)
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {isCustomPhoto ? (
                <button
                  aria-label="Kembali ke ikon bawaan"
                  className="sticker-btn t-focus inline-flex items-center gap-1 rounded-full bg-[#2E2D38] px-2.5 py-1.5 text-[11px] font-bold text-[#FAF8F4]"
                  onClick={() => onChange("wallet")}
                  type="button"
                >
                  <RotateCcw aria-hidden="true" className="h-3 w-3" />
                  Bawaan
                </button>
              ) : null}

              <label
                className={`sticker-btn t-focus inline-flex items-center gap-1.5 rounded-full bg-[#FAF8F4] px-3 py-1.5 text-xs font-extrabold text-[#111111] ${
                  uploading ? "pointer-events-none opacity-60" : ""
                }`}
              >
                <ImagePlus aria-hidden="true" className="h-3.5 w-3.5" />
                <span>{uploading ? "Mengunggah..." : "Unggah Foto"}</span>
                <input
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="sr-only"
                  data-testid="wallet-icon-upload-input"
                  disabled={uploading}
                  onChange={handleFileChange}
                  type="file"
                />
              </label>
            </div>
          </div>

          {uploadError ? (
            <p
              className="rounded-xl border-2 border-[#111111] bg-[#E85D26] px-3 py-1.5 text-xs font-bold text-[#111111]"
              role="alert"
            >
              {uploadError}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
