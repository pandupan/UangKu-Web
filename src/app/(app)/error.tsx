"use client";

import Link from "next/link";
import { EmptyState } from "@/components/uangku/controls";

/** Menu tetap terpasang, jadi pengguna bisa pindah halaman tanpa memuat ulang. */
export default function AppError({ reset }: { reset: () => void }) {
  return (
    <EmptyState
      action={
        <>
          <button
            className="btn btn-primary"
            data-testid="app-error-retry"
            onClick={reset}
            type="button"
          >
            Coba lagi
          </button>
          <Link className="btn" href="/dashboard">
            Ke Beranda
          </Link>
        </>
      }
      testId="app-error"
      title="Halaman ini gagal dibuka"
    >
      Catatanmu yang sudah tersimpan tetap aman.
    </EmptyState>
  );
}
