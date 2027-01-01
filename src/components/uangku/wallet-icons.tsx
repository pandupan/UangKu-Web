import type { WalletTypeValue } from "./types";

export interface WalletLogo {
  /** Tulisan pendek di dalam logo. */
  code: string;
  color: string;
  /** Kunci yang tersimpan di database, jadi jangan diganti. */
  id: string;
  label: string;
  textColor: string;
  /** Jenis dompet yang menawarkan logo ini. */
  type: WalletTypeValue;
}

function group(
  type: WalletTypeValue,
  rows: readonly [
    id: string,
    label: string,
    code: string,
    color: string,
    textColor?: string,
  ][]
): WalletLogo[] {
  return rows.map(([id, label, code, color, textColor = "#FFFFFF"]) => ({
    code,
    color,
    id,
    label,
    textColor,
    type,
  }));
}

export const WALLET_LOGOS: readonly WalletLogo[] = [
  ...group("CASH", [
    ["wallet", "Tunai", "RP", "#FFD54F", "#111111"],
    ["savings", "Tabungan", "TBG", "#8AE8A8", "#111111"],
  ]),
  ...group("BANK", [
    ["bca", "BCA", "BCA", "#005BAA"],
    ["mandiri", "Mandiri", "MDR", "#003D79", "#FFB700"],
    ["bri", "BRI", "BRI", "#00529C"],
    ["bni", "BNI", "BNI", "#F15A22"],
    ["bsi", "BSI", "BSI", "#00A39D"],
    ["cimb", "CIMB Niaga", "CIMB", "#790008"],
    ["jago", "Bank Jago", "JAGO", "#FFBF00", "#111111"],
    ["seabank", "SeaBank", "SEA", "#F26722"],
    ["blu", "blu BCA", "blu", "#00B5E2"],
    ["jenius", "Jenius", "JNS", "#00A5E5"],
    ["permata", "Permata", "PMT", "#1B7D4F"],
    ["bank", "Bank lain", "BANK", "#A78BFA", "#111111"],
    ["credit-card", "Kartu kredit", "CC", "#E85D26"],
  ]),
  ...group("EWALLET", [
    ["gopay", "GoPay", "GP", "#00AED6"],
    ["ovo", "OVO", "OVO", "#4C3494"],
    ["dana", "DANA", "DANA", "#118EEA"],
    ["shopeepay", "ShopeePay", "SPay", "#EE4D2D"],
    ["linkaja", "LinkAja", "LA", "#E82529"],
    ["ewallet", "E-wallet lain", "EW", "#E85D26"],
  ]),
  ...group("INVESTMENT", [
    ["bibit", "Bibit", "BBT", "#00AB6B"],
    ["stockbit", "Stockbit", "SB", "#00AA5B"],
    ["ajaib", "Ajaib", "AJB", "#1860F3"],
    ["bareksa", "Bareksa", "BRK", "#2E7D32"],
    ["pluang", "Pluang", "PLG", "#1E3A8A"],
    ["ipot", "IPOT", "IPOT", "#7C3AED"],
    ["investment", "Investasi lain", "INV", "#10B981", "#111111"],
  ]),
  ...group("SHARED", [["shared", "Berdua", "2P", "#A78BFA", "#111111"]]),
];

const LOGO_BY_ID = new Map(WALLET_LOGOS.map((logo) => [logo.id, logo]));

/** Kunci dari versi lama aplikasi dan dari hasil catatan suara. */
const OLD_ID: Readonly<Record<string, string>> = {
  banknote: "wallet",
  building: "bank",
  cash: "wallet",
  sekuritas: "investment",
  smartphone: "ewallet",
  users: "shared",
};

const DEFAULT_ID: Readonly<Record<string, string>> = {
  CASH: "wallet",
  BANK: "bank",
  EWALLET: "ewallet",
  INVESTMENT: "investment",
  SHARED: "shared",
};

export function getWalletLogo(icon: string, type = "CASH"): WalletLogo {
  const id = icon.trim().toLowerCase();
  return (
    LOGO_BY_ID.get(OLD_ID[id] ?? id) ??
    LOGO_BY_ID.get(DEFAULT_ID[type] ?? "wallet") ??
    WALLET_LOGOS[0]
  );
}

/** Foto sendiri disimpan sebagai "img:" diikuti kunci berkasnya. */
export function isWalletPhoto(icon: string): boolean {
  return icon.startsWith("img:");
}

/** Ukuran huruf menurut panjang tulisannya, supaya tidak menyentuh tepi. */
const CODE_FONT_SIZE: Readonly<Record<number, number>> = { 2: 15, 3: 12.5 };

const SIZE_PX = { xs: 22, sm: 28, md: 36, lg: 48 } as const;

export function WalletIcon({
  className = "",
  icon,
  size = "md",
  type,
}: {
  className?: string;
  icon: string;
  size?: keyof typeof SIZE_PX;
  type?: string;
}) {
  const px = SIZE_PX[size];
  if (isWalletPhoto(icon)) {
    return (
      // biome-ignore lint/performance/noImgElement: foto pribadi dari R2 dan tidak melewati pengolah gambar
      <img
        alt=""
        className={`shrink-0 rounded-[28%] object-cover ${className}`}
        height={px}
        src={`/api/files/${icon.slice("img:".length)}`}
        style={{ width: px, height: px }}
        width={px}
      />
    );
  }
  const logo = getWalletLogo(icon, type);
  return (
    <svg
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      height={px}
      viewBox="0 0 40 40"
      width={px}
    >
      <rect fill={logo.color} height="40" rx="11" width="40" />
      <text
        dominantBaseline="central"
        fill={logo.textColor}
        fontFamily="var(--font-body)"
        fontSize={CODE_FONT_SIZE[logo.code.length] ?? 10}
        fontWeight="800"
        textAnchor="middle"
        x="20"
        y="20.5"
      >
        {logo.code}
      </text>
    </svg>
  );
}
