import { useSyncExternalStore } from "react";

const neverChanges = () => () => undefined;

/** Untuk dipakai di dalam aksi, bukan saat render. */
export function readUrlParam(name: string): string | null {
  return new URLSearchParams(window.location.search).get(name);
}

/**
 * Parameter alamat tanpa `useSearchParams`, supaya formulirnya tetap ikut dirender
 * saat build. `undefined` berarti belum terbaca, `null` berarti memang tidak ada.
 */
export function useUrlParam(name: string): string | null | undefined {
  return useSyncExternalStore(
    neverChanges,
    () => readUrlParam(name),
    () => undefined
  );
}
