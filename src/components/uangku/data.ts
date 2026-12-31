"use client";

import type { SWRConfiguration } from "swr";
import useSWR from "swr";
import { getCurrentMonthKey } from "@/lib/dates";
import { DASHBOARD_ENDPOINT } from "@/lib/site";
import { apiFetch } from "./api";
import type { DashboardResponse } from "./types";

/**
 * Membaca satu endpoint GET dengan cache di memori: data lama langsung tampil,
 * lalu diperbarui di belakang layar. Kirim `null` untuk menunda.
 */
export function useApi<T>(url: string | null, options?: SWRConfiguration<T>) {
  return useSWR<T>(url, apiFetch, options);
}

/** Data Beranda. Bulan ini sekaligus menjadi sumber data kerangka aplikasi (dompet, kategori, profil). */
export function useDashboard(month = getCurrentMonthKey()) {
  const key =
    month === getCurrentMonthKey()
      ? DASHBOARD_ENDPOINT
      : `${DASHBOARD_ENDPOINT}?month=${month}`;
  return useApi<DashboardResponse>(key, { keepPreviousData: true });
}
