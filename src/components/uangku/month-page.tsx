"use client";

import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { Suspense } from "react";
import { getCurrentMonthKey } from "@/lib/dates";
import { ApiError } from "./api";
import { Loading, Notice } from "./controls";
import { useDashboard } from "./data";
import { PageHeader } from "./layout-parts";
import { MonthPicker } from "./month-picker";
import type { DashboardResponse } from "./types";

const MONTH_REGEX = /^\d{4}-(?:0[1-9]|1[0-2])$/u;

interface MonthPageProps {
  /** Tombol tambahan di kanan pemilih bulan. */
  actions?: ReactNode;
  backHref?: string;
  children: (data: DashboardResponse) => ReactNode;
  testId: string;
  title: string;
}

/**
 * Halaman yang isinya mengikuti satu bulan (Beranda, Ringkasan, Anggaran).
 * Bulannya disimpan di alamat halaman supaya tetap sama saat pindah atau kembali.
 */
export function MonthPage(props: MonthPageProps) {
  return (
    <Suspense
      fallback={
        <div className="grid gap-4">
          <PageHeader title={props.title} />
          <MonthSkeleton />
        </div>
      }
    >
      <MonthContent {...props} />
    </Suspense>
  );
}

function MonthContent({
  actions,
  backHref,
  children,
  testId,
  title,
}: MonthPageProps) {
  const pathname = usePathname();
  const param = useSearchParams().get("month") ?? "";
  const month = MONTH_REGEX.test(param) ? param : getCurrentMonthKey();
  const { data, error, mutate } = useDashboard(month);
  const isStale = data?.month !== month;

  return (
    <div className="grid grid-cols-1 gap-4 md:gap-5" data-testid={testId}>
      <PageHeader
        actions={
          <div className="flex items-center gap-2">
            <MonthPicker
              month={month}
              onChange={(next) =>
                window.history.replaceState(
                  null,
                  "",
                  `${pathname}?month=${next}`
                )
              }
            />
            {actions}
          </div>
        }
        backHref={backHref ? `${backHref}?month=${month}` : undefined}
        title={title}
      />
      {error ? (
        <Notice
          action={
            <button
              className="btn min-h-11"
              data-testid="retry-btn"
              onClick={() => void mutate()}
              type="button"
            >
              Coba lagi
            </button>
          }
        >
          {error instanceof ApiError
            ? error.message
            : "Datanya belum bisa dimuat. Cek internetmu ya."}
        </Notice>
      ) : null}
      {data ? (
        // Saat pindah bulan, angka lama tetap terlihat tapi redup sampai yang baru datang.
        <div
          aria-busy={isStale}
          className={`grid grid-cols-1 gap-4 transition-opacity md:gap-5 ${isStale ? "opacity-50" : ""}`}
        >
          {children(data)}
        </div>
      ) : null}
      {data || error ? null : <MonthSkeleton />}
    </div>
  );
}

function MonthSkeleton() {
  return (
    <>
      <Loading height={220} />
      <Loading height={320} />
    </>
  );
}
