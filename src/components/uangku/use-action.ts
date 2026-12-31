"use client";

import { useState } from "react";
import { refreshData } from "./api";

/**
 * Untuk tombol yang menyimpan sesuatu. `busy` sampai data di layar ikut terbarui,
 * jadi tombolnya tidak bisa ditekan dua kali. `run` menghasilkan true bila berhasil.
 */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Belum berhasil. Coba lagi ya."
      );
      return false;
    } finally {
      // Gagal juga dimuat ulang: sering karena orang lain baru saja mengubah data yang sama.
      await refreshData();
      setBusy(false);
    }
  }

  return { busy, error, run, setError };
}
