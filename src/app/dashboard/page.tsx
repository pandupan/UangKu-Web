"use client";

import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  BellRing,
  HeartHandshake,
  Mic,
  Plus,
  Scale,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  apiFetch,
  formatDateID,
  getCurrentMonthKey,
  useUangkuRefresh,
} from "@/components/uangku/api";
import { AppShell, useUangkuShell } from "@/components/uangku/app-shell";
import {
  CategorySpendingDonut,
  DailyCashflowBarChart,
} from "@/components/uangku/charts";
import { MonthPicker } from "@/components/uangku/month-picker";
import {
  DebtStatusBadge,
  DomainIcon,
  TRANSACTION_TYPE_META,
  TransactionTypeBadge,
} from "@/components/uangku/stickers";
import type { DashboardResponse } from "@/components/uangku/types";
import { EmptyState } from "@/components/ui/empty-state";
import { NumberTicker } from "@/components/ui/number-ticker";
import { Skeleton } from "@/components/ui/shimmer-loader";
import { formatIDR } from "@/lib/accounting";

function getBudgetBarColor(status: "SAFE" | "WARNING" | "EXCEEDED"): string {
  if (status === "EXCEEDED") {
    return "bg-[#E85D26]";
  }
  if (status === "WARNING") {
    return "bg-[#FFD54F]";
  }
  return "bg-[#8AE8A8]";
}

function RecentTransactionRow({
  tx,
}: {
  tx: DashboardResponse["recentTransactions"][number];
}) {
  const meta = TRANSACTION_TYPE_META[tx.type];
  const isPatungan = tx.splitMode === "EQUAL" || tx.splitMode === "CUSTOM";
  const walletFlow = tx.wallet
    ? `· ${tx.wallet.name}${tx.targetWallet ? ` → ${tx.targetWallet.name}` : ""}`
    : "";

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#111111] bg-[#161618] px-4 py-3">
      <div className="flex min-w-0 items-center gap-3">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 border-[#111111] text-[#111111]"
          style={{ backgroundColor: tx.category?.color ?? "#FFD54F" }}
        >
          <DomainIcon
            className="h-4 w-4"
            name={
              tx.type === "TRANSFER" ? "transfer" : (tx.category?.icon ?? "tag")
            }
          />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-[#FAF8F4]">
            {tx.description}
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#A8A4B3]">
            <span>{formatDateID(tx.date)}</span>
            {walletFlow ? <span>{walletFlow}</span> : null}
            {tx.category ? <span>· {tx.category.name}</span> : null}
          </div>
        </div>
      </div>

      <div className="flex flex-col items-end gap-1">
        <span
          className={`font-display text-base font-bold tabular-nums ${meta.textOnDark}`}
        >
          {meta.sign}
          {formatIDR(tx.amount)}
        </span>
        <div className="flex flex-wrap items-center justify-end gap-1">
          <TransactionTypeBadge isPatungan={isPatungan} type={tx.type} />
          <DebtStatusBadge status={tx.debtStatus} />
        </div>
      </div>
    </li>
  );
}

function CoupleTeaserBanner({
  couple,
}: {
  couple: DashboardResponse["couple"] | undefined;
}) {
  const hasActive = Boolean(couple?.hasActiveSpace);
  const pendingCount = couple?.pendingConfirmationsCount ?? 0;

  return (
    <div
      className="sticker-card bg-plum-dots flex flex-wrap items-center justify-between gap-4 rounded-3xl p-5"
      data-testid="dashboard-couple-banner"
    >
      <div className="flex items-start gap-3.5">
        <span className="sticker-card-sm flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#FFD54F] text-[#111111]">
          <HeartHandshake className="h-6 w-6" />
        </span>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-xl font-bold text-white">
              {hasActive
                ? (couple?.spaceName ?? "Ruang Pasangan")
                : "Ruang Pasangan"}
            </h2>
            {pendingCount > 0 ? (
              <span className="bg-stripe-orange inline-flex items-center gap-1 rounded-full border-2 border-[#111111] px-3 py-0.5 text-xs font-extrabold text-white">
                <BellRing className="h-3.5 w-3.5" />
                {pendingCount} Konfirmasi Pelunasan
              </span>
            ) : null}
          </div>
          {hasActive && couple ? (
            <p className="mt-1 text-xs font-medium text-[#E5DFFF]">
              Total Uang Bersama:{" "}
              <strong className="text-[#FFD54F] tabular-nums">
                {formatIDR(couple.totalSharedBalance)}
              </strong>{" "}
              · Pengeluaran Bersama:{" "}
              <strong className="text-[#8AE8A8] tabular-nums">
                {formatIDR(couple.totalSharedExpense)}
              </strong>
              {couple.netDebtText ? ` · ${couple.netDebtText}` : ""}
            </p>
          ) : (
            <p className="mt-1 text-xs text-[#D8D2E8]">
              Kelola Dompet Bersama, Patungan 50/50 atau kustom, dan Konfirmasi
              Pelunasan dua arah bersama pasanganmu.
            </p>
          )}
        </div>
      </div>

      <Link
        className="sticker-btn inline-flex items-center gap-1.5 rounded-full bg-white px-5 py-2.5 text-xs font-extrabold text-[#111111]"
        href="/couple"
      >
        <span>{hasActive ? "Buka Ruang Pasangan" : "Buat / Gabung Ruang"}</span>
        <ArrowRight className="h-4 w-4" />
      </Link>
    </div>
  );
}

function DashboardContent() {
  const { openVoiceModal, openTransactionModal } = useUangkuShell();
  const [month, setMonth] = useState(getCurrentMonthKey);
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch<DashboardResponse>(
        `/api/dashboard?month=${encodeURIComponent(month)}`
      );
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memuat Dashboard Pribadi."
      );
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    setLoading(true);
    void loadDashboard();
  }, [loadDashboard]);

  useUangkuRefresh(
    useCallback(() => {
      void loadDashboard();
    }, [loadDashboard])
  );

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Skeleton height={180} radius={24} />
          <Skeleton height={180} radius={24} />
          <Skeleton height={180} radius={24} />
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Skeleton height={260} radius={24} />
          <Skeleton height={260} radius={24} />
        </div>
      </div>
    );
  }

  const wallets = data?.wallets ?? [];
  const personalBalance = data?.totalPersonalBalance ?? 0;
  const cashflow = data?.cashflow ?? {
    totalIncome: 0,
    totalExpense: 0,
    netCashflow: 0,
    unpaidDebtTotal: 0,
    unpaidReceivableTotal: 0,
  };
  const couple = data?.couple;
  const budgets = data?.budgets ?? [];
  const recentTransactions = data?.recentTransactions ?? [];

  return (
    <div className="space-y-6" data-testid="dashboard-page">
      {/* Greeting & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold tracking-wider text-[#FFD54F] uppercase">
            Dashboard Pribadi
          </p>
          <h1 className="font-display text-3xl font-bold text-[#FAF8F4] sm:text-4xl">
            Halo, {data?.user?.name ?? "Sobat UangKU"}!
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <MonthPicker month={month} onChange={setMonth} />
          <button
            className="sticker-btn inline-flex items-center gap-1.5 rounded-full bg-[#FFD54F] px-4 py-2 text-xs font-extrabold text-[#111111]"
            data-testid="dashboard-add-tx-btn"
            onClick={() => openTransactionModal()}
            type="button"
          >
            <Plus className="h-4 w-4" />
            Catat Transaksi
          </button>
          <button
            className="sticker-btn inline-flex items-center gap-1.5 rounded-full bg-[#111111] px-4 py-2 text-xs font-extrabold text-white"
            data-testid="dashboard-voice-btn"
            onClick={openVoiceModal}
            type="button"
          >
            <Mic className="h-4 w-4 text-[#FFD54F]" />
            Catatan Suara AI
          </button>
        </div>
      </div>

      {error ? (
        <div className="sticker-card-sm rounded-2xl bg-[#E85D26] px-4 py-3 text-sm font-bold text-[#111111]">
          {error}
        </div>
      ) : null}

      {/* Hero Row: Total Saldo Pribadi (Kuning Batik) + 3 Semantic KPI Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Hero Kuning Batik Total Saldo Card */}
        <div
          className="sticker-card bg-batik-kawung flex flex-col justify-between rounded-3xl p-6 text-[#111111] lg:col-span-5"
          data-testid="dashboard-total-balance-card"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#111111] bg-white px-3 py-1 text-xs font-extrabold">
                <Wallet className="h-3.5 w-3.5" />
                Total Saldo Pribadi
              </span>
              <div
                className="font-display mt-4 text-4xl font-bold tracking-tight tabular-nums sm:text-5xl"
                data-testid="dashboard-total-balance"
              >
                <span className="mr-1">Rp</span>
                <NumberTicker locale="id-ID" value={personalBalance} />
              </div>
              <p className="mt-1 text-xs font-bold text-[#2F2B20]">
                Arus kas bersih bulan ini:{" "}
                <span className="tabular-nums underline decoration-2">
                  {formatIDR(cashflow.netCashflow)}
                </span>
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2 border-t-2 border-[#111111]/20 pt-3.5">
            {wallets.slice(0, 4).map((w) => (
              <Link
                className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#111111] bg-white/95 px-3 py-1 text-xs font-bold text-[#111111] transition hover:bg-[#FAF8F4]"
                href="/wallets"
                key={w.id}
              >
                <span
                  className="h-2.5 w-2.5 rounded-full border border-[#111111]"
                  style={{ backgroundColor: w.color }}
                />
                <span>{w.name}</span>
                <span className="font-extrabold tabular-nums">
                  {formatIDR(w.balance)}
                </span>
              </Link>
            ))}
            <Link
              className="ml-auto inline-flex items-center gap-1 text-xs font-extrabold text-[#111111] underline decoration-2 underline-offset-2"
              href="/wallets"
            >
              Kelola Dompet
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* 3 Semantic KPI Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:col-span-7">
          {/* Pemasukan (Mint Pastel) */}
          <div
            className="sticker-card flex flex-col justify-between rounded-3xl bg-[#8AE8A8] p-5 text-[#111111]"
            data-testid="dashboard-income-card"
          >
            <div className="flex items-center justify-between">
              <span className="rounded-full border-2 border-[#111111] bg-white px-2.5 py-0.5 text-xs font-extrabold">
                Pemasukan
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#111111] bg-white">
                <ArrowDownLeft className="h-5 w-5" />
              </span>
            </div>
            <div className="mt-5">
              <p
                className="font-display text-2xl font-bold tabular-nums sm:text-3xl"
                data-testid="dashboard-income-amount"
              >
                {formatIDR(cashflow.totalIncome)}
              </p>
              <p className="mt-1 text-xs font-semibold text-[#1E3B28]">
                Tidak termasuk Transfer antar Dompet
              </p>
            </div>
          </div>

          {/* Pengeluaran (Oranye Bata) */}
          <div
            className="sticker-card flex flex-col justify-between rounded-3xl bg-[#E85D26] p-5 text-[#111111]"
            data-testid="dashboard-expense-card"
          >
            <div className="flex items-center justify-between">
              <span className="rounded-full border-2 border-[#111111] bg-white px-2.5 py-0.5 text-xs font-extrabold">
                Pengeluaran
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#111111] bg-white">
                <ArrowUpRight className="h-5 w-5" />
              </span>
            </div>
            <div className="mt-5">
              <p
                className="font-display text-2xl font-bold tabular-nums sm:text-3xl"
                data-testid="dashboard-expense-amount"
              >
                {formatIDR(cashflow.totalExpense)}
              </p>
              <p className="mt-1 text-xs font-semibold text-[#2E1308]">
                Pengeluaran tercatat bulan ini
              </p>
            </div>
          </div>

          {/* Hutang & Piutang Aktif (Lavender) */}
          <div
            className="sticker-card flex flex-col justify-between rounded-3xl bg-[#A78BFA] p-5 text-[#111111]"
            data-testid="dashboard-debt-card"
          >
            <div className="flex items-center justify-between">
              <span className="rounded-full border-2 border-[#111111] bg-white px-2.5 py-0.5 text-xs font-extrabold">
                Hutang & Piutang
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#111111] bg-white">
                <Scale className="h-5 w-5" />
              </span>
            </div>
            <div className="mt-4 space-y-2">
              <div className="rounded-xl border-2 border-[#111111] bg-[#FFD54F] px-3 py-1.5">
                <span className="block text-[10px] font-extrabold uppercase">
                  Piutang Belum Lunas
                </span>
                <span className="font-display text-base font-bold tabular-nums">
                  {formatIDR(cashflow.unpaidReceivableTotal)}
                </span>
              </div>
              <div className="rounded-xl border-2 border-[#111111] bg-white px-3 py-1.5">
                <span className="block text-[10px] font-extrabold uppercase">
                  Hutang Belum Lunas
                </span>
                <span className="font-display text-base font-bold tabular-nums">
                  {formatIDR(cashflow.unpaidDebtTotal)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Ruang Pasangan Mini Teaser / Active Status Card */}
      <CoupleTeaserBanner couple={couple} />

      {/* Charts Bento Row */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="sticker-card bg-topo-navy rounded-3xl p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-bold text-[#FAF8F4]">
                Tren Arus Kas Harian
              </h2>
              <p className="text-xs text-[#A8A4B3]">
                Perbandingan Pemasukan dan Pengeluaran harian bulan ini
              </p>
            </div>
          </div>
          <DailyCashflowBarChart data={data?.dailyTrend ?? []} />
        </section>

        <section className="sticker-card rounded-3xl bg-[#222226] p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-bold text-[#FAF8F4]">
                Pengeluaran per Kategori
              </h2>
              <p className="text-xs text-[#A8A4B3]">
                Distribusi pengeluaran berdasarkan Kategori
              </p>
            </div>
          </div>
          <CategorySpendingDonut items={data?.spendingByCategory ?? []} />
        </section>
      </div>

      {/* Budgets & Recent Transactions Row */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Progres Anggaran */}
        <section className="sticker-card rounded-3xl bg-[#222226] p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-bold text-[#FAF8F4]">
                Progres Anggaran
              </h2>
              <p className="text-xs text-[#A8A4B3]">
                Pantau batas bulanan tiap Kategori
              </p>
            </div>
            <Link
              className="sticker-btn rounded-full bg-[#FAF8F4] px-3.5 py-1 text-xs font-extrabold text-[#111111]"
              href="/wallets"
            >
              Atur
            </Link>
          </div>

          {budgets.length === 0 ? (
            <div className="uangku-empty">
              <EmptyState
                action={
                  <Link
                    className="sticker-btn rounded-full bg-[#FFD54F] px-4 py-1.5 text-xs font-extrabold text-[#111111]"
                    href="/wallets"
                  >
                    + Buat Anggaran
                  </Link>
                }
                text="Tetapkan batas pengeluaran bulanan per Kategori agar tetap aman."
                title="Belum ada Anggaran bulan ini"
              />
            </div>
          ) : (
            <div className="space-y-3">
              {budgets.map((budget) => {
                const barWidth = Math.min(100, Math.max(4, budget.percentage));
                return (
                  <div
                    className="rounded-2xl border-2 border-[#111111] bg-[#161618] p-3.5"
                    key={budget.id}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[#FAF8F4]">
                        {budget.category.name}
                      </span>
                      <span className="font-mono-code font-bold text-[#FFD54F]">
                        {budget.percentage}%
                      </span>
                    </div>
                    <div className="h-3.5 overflow-hidden rounded-full border-2 border-[#111111] bg-[#2B2B34]">
                      <div
                        className={`h-full rounded-full ${getBudgetBarColor(budget.status)}`}
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex justify-between text-[11px] text-[#A8A4B3]">
                      <span className="tabular-nums">
                        Terpakai {formatIDR(budget.spentAmount)}
                      </span>
                      <span className="font-semibold text-[#D0CCDC] tabular-nums">
                        Batas {formatIDR(budget.limitAmount)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Transaksi Terbaru */}
        <section className="sticker-card rounded-3xl bg-[#222226] p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-bold text-[#FAF8F4]">
                Transaksi Terbaru
              </h2>
              <p className="text-xs text-[#A8A4B3]">
                Aktivitas terakhir di Dompet kamu
              </p>
            </div>
            <Link
              className="sticker-btn inline-flex items-center gap-1 rounded-full bg-[#FAF8F4] px-3.5 py-1 text-xs font-extrabold text-[#111111]"
              href="/transactions"
            >
              Lihat Semua
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {recentTransactions.length === 0 ? (
            <div className="uangku-empty">
              <EmptyState
                action={
                  <button
                    className="sticker-btn rounded-full bg-[#FFD54F] px-4 py-1.5 text-xs font-extrabold text-[#111111]"
                    onClick={() => openTransactionModal()}
                    type="button"
                  >
                    + Catat Transaksi Pertama
                  </button>
                }
                text="Catat transaksi secara manual atau cukup ucapkan lewat Catatan Suara AI."
                title="Belum ada Transaksi"
              />
            </div>
          ) : (
            <ul className="space-y-2.5">
              {recentTransactions.slice(0, 8).map((tx) => (
                <RecentTransactionRow key={tx.id} tx={tx} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <AppShell>
      <DashboardContent />
    </AppShell>
  );
}
