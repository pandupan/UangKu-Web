"use client";

import { Balance } from "./layout-parts";
import type { SpendingByCategoryItem } from "./types";

export interface SpendingShare extends SpendingByCategoryItem {
  key: string;
  /** Bagian dari total, 0 sampai 1. */
  share: number;
}

export function toShares(
  items: readonly SpendingByCategoryItem[]
): SpendingShare[] {
  const total = items.reduce((sum, item) => sum + item.amount, 0);
  return items
    .filter((item) => item.amount > 0)
    .map((item) => ({
      ...item,
      key: item.categoryId ?? item.name,
      share: item.amount / total,
    }));
}

/** Catatan di balik satu kategori. "Tanpa kategori" tidak punya halaman sendiri. */
export function getSpendingHref(
  item: SpendingByCategoryItem,
  month: string
): string | null {
  return item.categoryId
    ? `/transactions?categoryId=${encodeURIComponent(item.categoryId)}&month=${month}`
    : null;
}

export function formatShare(share: number): string {
  const percent = Math.round(share * 100);
  return percent === 0 ? "<1%" : `${percent}%`;
}

/** Isi satu baris kategori: warna, nama, persen, dan nominal. */
export function SpendingRow({ item }: { item: SpendingShare }) {
  return (
    <span className="flex min-h-11 w-full flex-wrap items-center gap-x-2.5 text-[15px]">
      <span
        aria-hidden="true"
        className="h-3 w-3 shrink-0 rounded-[4px]"
        style={{ backgroundColor: item.color }}
      />
      <span className="text-cream min-w-24 flex-1 text-left font-semibold break-words">
        {item.name}
      </span>
      <span className="text-muted ml-auto tabular-nums">
        {formatShare(item.share)}
      </span>
      <span className="text-cream min-w-26 text-right font-bold whitespace-nowrap">
        <Balance value={item.amount} />
      </span>
    </span>
  );
}
