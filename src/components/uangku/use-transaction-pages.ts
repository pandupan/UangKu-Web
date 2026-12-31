"use client";

import { useEffect, useRef } from "react";
import { mutate as mutateCache } from "swr";
import useSWRInfinite from "swr/infinite";
import { apiFetch, useUangkuRefresh } from "./api";
import type { TransactionItem } from "./types";

const PAGE_URL = "/api/transactions?limit=50";

export interface TransactionTotals {
  count: number;
  expense: number;
  income: number;
}

interface TransactionPage {
  nextCursor?: string | null;
  /** Hanya ada di halaman pertama. */
  totals?: TransactionTotals;
  transactions: TransactionItem[];
}

/** SWR hanya memuat ulang halaman pertama, jadi sisanya dibuang supaya tidak tampil basi. */
function dropCachedPages() {
  void mutateCache(
    (key) => typeof key === "string" && key.startsWith(PAGE_URL),
    undefined,
    { revalidate: false }
  );
}

/** Daftar catatan per halaman untuk satu saringan, lengkap dengan jumlah totalnya. */
export function useTransactionPages(query: string) {
  // SWR meminta ulang halaman pertama setiap kali daftarnya disambung. Yang sudah ada dipakai lagi.
  const knownFirstPage = useRef<TransactionPage | undefined>(undefined);
  const swr = useSWRInfinite<TransactionPage, Error>(
    (index, previous: TransactionPage | null) => {
      if (index > 0 && !previous?.nextCursor) {
        return null;
      }
      const cursor = previous?.nextCursor
        ? `&cursor=${encodeURIComponent(previous.nextCursor)}`
        : "";
      return `${PAGE_URL}&${query}${cursor}`;
    },
    (url: string) => {
      const known = knownFirstPage.current;
      knownFirstPage.current = undefined;
      return known ?? apiFetch<TransactionPage>(url);
    },
    { keepPreviousData: true }
  );

  useEffect(() => dropCachedPages, []);
  useUangkuRefresh(() => {
    dropCachedPages();
    void swr.mutate();
  });

  const pages = swr.data;
  return {
    error: swr.error,
    hasMore: Boolean(pages?.at(-1)?.nextCursor),
    isLoading: swr.isLoading,
    isLoadingMore: Boolean(pages && pages.length < swr.size),
    loadMore() {
      knownFirstPage.current = pages?.[0];
      void swr.setSize((size) => size + 1);
    },
    retry: () => void swr.mutate(),
    totals: pages?.[0]?.totals,
    transactions: pages?.flatMap((page) => page.transactions),
  };
}
