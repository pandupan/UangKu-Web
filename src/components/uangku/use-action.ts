"use client";

import { useState } from "react";

/** Status satu tombol simpan: sedang berjalan atau tidak, dan pesan bila gagal. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Belum berhasil. Coba lagi ya."
      );
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, run, setError };
}
