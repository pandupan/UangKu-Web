/**
 * Default seed definitions for new UangKU users (PRD 3.1 & GLOSSARY.md).
 */

export const DEFAULT_WALLET = {
  name: "Tunai",
  type: "CASH" as const,
  balance: 0,
  color: "#FFD54F",
  icon: "banknote",
  isSharedWithPartner: false,
} as const;

export interface DefaultCategorySeed {
  readonly color: string;
  readonly icon: string;
  readonly kind: "EXPENSE" | "INCOME";
  readonly name: string;
}

export const DEFAULT_CATEGORIES: readonly DefaultCategorySeed[] = [
  // Pengeluaran
  {
    name: "Makan & Minum",
    kind: "EXPENSE",
    icon: "utensils",
    color: "#E85D26",
  },
  {
    name: "Transportasi",
    kind: "EXPENSE",
    icon: "car",
    color: "#FFD54F",
  },
  {
    name: "Belanja",
    kind: "EXPENSE",
    icon: "shopping-bag",
    color: "#F472B6",
  },
  {
    name: "Tagihan",
    kind: "EXPENSE",
    icon: "receipt",
    color: "#60A5FA",
  },
  {
    name: "Hiburan",
    kind: "EXPENSE",
    icon: "gamepad-2",
    color: "#A78BFA",
  },
  {
    name: "Kesehatan",
    kind: "EXPENSE",
    icon: "heart-pulse",
    color: "#FB7185",
  },
  {
    name: "Lainnya",
    kind: "EXPENSE",
    icon: "circle-ellipsis",
    color: "#94A3B8",
  },
  // Pemasukan
  {
    name: "Gaji",
    kind: "INCOME",
    icon: "briefcase",
    color: "#8AE8A8",
  },
  {
    name: "Bonus",
    kind: "INCOME",
    icon: "sparkles",
    color: "#FFD54F",
  },
  {
    name: "Hadiah",
    kind: "INCOME",
    icon: "gift",
    color: "#F472B6",
  },
  {
    name: "Lainnya",
    kind: "INCOME",
    icon: "plus-circle",
    color: "#94A3B8",
  },
] as const;
