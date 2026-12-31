"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { formatIDR } from "@/lib/accounting";
import { useUangkuShell } from "./shell-context";

/** Judul halaman dengan tombol aksi di kanan. `backHref` untuk halaman tingkat dua. */
export function PageHeader({
  actions,
  backHref,
  title,
}: {
  actions?: ReactNode;
  backHref?: string;
  title: string;
}) {
  return (
    <header className="flex flex-wrap items-center gap-3">
      {backHref ? (
        <Link aria-label="Kembali" className="icon-btn" href={backHref}>
          <ChevronLeft aria-hidden="true" className="h-6 w-6" />
        </Link>
      ) : null}
      <h1 className="font-display text-cream mr-auto min-w-0 text-2xl font-semibold break-words md:text-3xl">
        {title}
      </h1>
      {actions}
    </header>
  );
}

/** Kotak polos untuk satu pertanyaan pengguna. Garis tebal hanya untuk kartu utama (`sticker-card`). */
export function Panel({
  action,
  children,
  className = "",
  testId,
  title,
}: {
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  testId?: string;
  title?: string;
}) {
  return (
    <section className={`panel ${className}`} data-testid={testId}>
      {title || action ? (
        <div className="mb-3 flex min-h-11 items-center justify-between gap-3">
          {title ? (
            <h2 className="font-display text-cream text-lg font-semibold">
              {title}
            </h2>
          ) : null}
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** Baris menu: ikon, judul, penjelasan singkat, panah. */
export function MenuLink({
  badge,
  description,
  href,
  icon,
  testId,
  title,
}: {
  badge?: number;
  description?: string;
  href: string;
  icon: ReactNode;
  testId?: string;
  title: string;
}) {
  return (
    <Link
      className="flex min-h-14 items-center gap-3.5 rounded-xl py-2.5"
      data-testid={testId}
      href={href}
    >
      <span aria-hidden="true" className="text-cream shrink-0">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="text-cream block text-[15px] font-bold">{title}</span>
        {description ? (
          <span className="text-muted block text-sm">{description}</span>
        ) : null}
      </span>
      {badge ? <CountBadge count={badge} label="menunggu" /> : null}
      <ChevronRight
        aria-hidden="true"
        className="text-muted h-5 w-5 shrink-0"
      />
    </Link>
  );
}

export function CountBadge({ count, label }: { count: number; label: string }) {
  return (
    <span className="bg-bata text-ink flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-1.5 text-xs font-extrabold tabular-nums">
      {count}
      <span className="sr-only"> {label}</span>
    </span>
  );
}

/** Nominal yang ikut tersembunyi saat pengguna menekan tombol mata. */
export function Balance({
  signed = false,
  value,
}: {
  /** Tampilkan tanda + di depan nilai positif. */
  signed?: boolean;
  value: number;
}) {
  const { balanceHidden } = useUangkuShell();
  if (balanceHidden) {
    return (
      <span className="whitespace-nowrap">
        <span aria-hidden="true">Rp ••••••</span>
        <span className="sr-only">Saldo disembunyikan</span>
      </span>
    );
  }
  return (
    <span className="whitespace-nowrap tabular-nums">
      {signed && value > 0 ? "+" : ""}
      {formatIDR(value)}
    </span>
  );
}
