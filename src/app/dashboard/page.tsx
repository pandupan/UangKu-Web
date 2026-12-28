"use client";

import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  BellRing,
  Camera,
  CheckCircle2,
  Download,
  HeartHandshake,
  MailWarning,
  Mic,
  PenLine,
  Scale,
  Users,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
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
import { WalletIcon } from "@/components/uangku/wallet-icons";
import { EmptyState } from "@/components/ui/empty-state";
import { NumberTicker } from "@/components/ui/number-ticker";
import { Skeleton } from "@/components/ui/shimmer-loader";
import { Spinner } from "@/components/ui/spinner";
import { formatIDR } from "@/lib/accounting";
import { authClient } from "@/lib/auth-client";

const ExportModal = lazy(() =>
  import("@/components/uangku/export-modal").then((mod) => ({
    default: mod.ExportModal,
  }))
);

function getBudgetBarColor(status: "SAFE" | "WARNING" | "EXCEEDED"): string {
  if (status === "EXCEEDED") {
    return "bg-[#E85D26]";
  }
  if (status === "WARNING") {
    return "bg-[#FFD54F]";
  }
  return "bg-[#8AE8A8]";
}

function EmailVerificationBanner({
  email,
  onDismiss,
}: {
  email: string;
  onDismiss: () => void;
}) {
  const [sending, setSending] = useState(false);
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  async function handleResend() {
    setSending(true);
    setSendError(null);
    setSentMessage(null);
    try {
      const result = await authClient.sendVerificationEmail({
        email,
        callbackURL: "/dashboard",
      });
      if (result?.error) {
        setSendError(
          result.error.message ??
            "Gagal mengirim email verifikasi. Coba lagi nanti."
        );
      } else {
        setSentMessage(
          `Tautan verifikasi sudah dikirim ke ${email}. Cek kotak masuk atau folder spam.`
        );
      }
    } catch (err) {
      setSendError(
        err instanceof Error
          ? err.message
          : "Gagal mengirim email verifikasi. Coba lagi nanti."
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      className="sticker-card-sm flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#2B2639] px-4 py-3 text-[#FAF8F4]"
      data-testid="dashboard-verify-email-banner"
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border-2 border-[#111111] bg-[#FFD54F] text-[#111111]">
          {sentMessage ? (
            <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
          ) : (
            <MailWarning aria-hidden="true" className="h-4 w-4" />
          )}
        </span>
        <div className="min-w-0">
          <p className="text-xs font-bold text-[#FAF8F4]">
            {sentMessage ??
              "Email kamu belum terverifikasi. Verifikasi email untuk mengaktifkan rekap otomatis dan pemulihan akun."}
          </p>
          {sendError ? (
            <p className="mt-1 text-xs font-semibold text-[#FF9B71]">
              {sendError}
            </p>
          ) : null}
        </div>
      </div>

      <div className="flex items-center gap-2">
        {sentMessage ? null : (
          <button
            className="sticker-btn t-btn inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#FFD54F] px-3.5 py-1.5 text-xs font-extrabold text-[#111111]"
            data-testid="dashboard-resend-verification-btn"
            disabled={sending}
            onClick={() => void handleResend()}
            type="button"
          >
            {sending ? <Spinner size={12} /> : null}
            <span>Kirim Ulang Email Verifikasi</span>
          </button>
        )}
        <button
          aria-label="Tutup pengingat verifikasi email"
          className="t-focus flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/20 text-[#D0CCDC] transition-[background-color] duration-150 ease-out hover:bg-white/10"
          onClick={onDismiss}
          type="button"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

function RecentTransactionRow({
  tx,
}: {
  tx: DashboardResponse["recentTransactions"][number];
}) {
  const meta = TRANSACTION_TYPE_META[tx.type];
  const isPatungan = tx.splitMode === "EQUAL" || tx.splitMode === "CUSTOM";
  const isEachPays = tx.splitMode === "EACH_PAYS";

  return (
    <li className="flex flex-col justify-between gap-3 rounded-2xl border-2 border-[#111111] bg-[#161618] px-4 py-3 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-3">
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
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#A8A4B3]">
            <span>{formatDateID(tx.date)}</span>
            {tx.wallet ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#24242C] px-2 py-0.5 text-[#D8D4E3]">
                <WalletIcon
                  icon={tx.wallet.icon}
                  size="xs"
                  type={tx.wallet.type}
                />
                <span>{tx.wallet.name}</span>
                {tx.targetWallet ? (
                  <>
                    <span aria-hidden="true">→</span>
                    <span>{tx.targetWallet.name}</span>
                  </>
                ) : null}
              </span>
            ) : null}
            {tx.category ? <span>· {tx.category.name}</span> : null}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 flex-col items-end gap-1">
        <span
          className={`font-display text-base font-bold tabular-nums ${meta.textOnDark}`}
        >
          {meta.sign}
          {formatIDR(tx.amount)}
        </span>
        <div className="flex flex-wrap items-center justify-end gap-1">
          <TransactionTypeBadge isPatungan={isPatungan} type={tx.type} />
          {isEachPays ? (
            <span className="inline-flex items-center rounded-full border-2 border-[#111111] bg-[#8AE8A8] px-2 py-0.5 text-[10px] font-bold text-[#111111]">
              Bayar Masing-Masing
            </span>
          ) : null}
          <DebtStatusBadge status={tx.debtStatus} />
        </div>
      </div>
    </li>
  );
}

function CoupleBottomSection({
  couple,
}: {
  couple: DashboardResponse["couple"] | undefined;
}) {
  const hasActive = Boolean(couple?.hasActiveSpace);
  const pendingCount = couple?.pendingConfirmationsCount ?? 0;

  if (hasActive && couple) {
    return (
      <section
        className="sticker-card bg-plum-dots flex flex-wrap items-center justify-between gap-4 rounded-3xl p-5"
        data-testid="dashboard-couple-banner"
      >
        <div className="flex min-w-0 items-start gap-3.5">
          <span className="sticker-card-sm flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#FFD54F] text-[#111111]">
            <HeartHandshake aria-hidden="true" className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-xl font-bold text-white">
                {couple.spaceName ?? "Ruang Pasangan"}
              </h2>
              {pendingCount > 0 ? (
                <span className="bg-stripe-orange inline-flex items-center gap-1 rounded-full border-2 border-[#111111] px-3 py-0.5 text-xs font-extrabold text-[#111111]">
                  <BellRing aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>{pendingCount} Konfirmasi Pelunasan</span>
                </span>
              ) : null}
            </div>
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
          </div>
        </div>

        <Link
          className="sticker-btn t-btn inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white px-5 py-2 text-xs font-extrabold text-[#111111]"
          data-testid="dashboard-open-couple-link"
          href="/couple"
        >
          <span>Buka Ruang Pasangan</span>
          <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </Link>
      </section>
    );
  }

  return (
    <section
      className="sticker-card flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-[#1E1C36] p-5"
      data-testid="dashboard-couple-banner"
    >
      <div className="flex min-w-0 items-center gap-3.5">
        <span className="sticker-card-sm flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#A78BFA] text-[#111111]">
          <HeartHandshake aria-hidden="true" className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 className="font-display text-lg font-bold text-[#FAF8F4]">
            Punya pasangan? Kelola uang bareng di Ruang Pasangan
          </h2>
          <p className="mt-0.5 text-xs text-[#C8C3D6]">
            Catat patungan, bayar masing-masing, atau atur dompet bersama tanpa
            mencampur dompet pribadi.
          </p>
        </div>
      </div>

      <Link
        className="sticker-btn t-btn inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#FAF8F4] px-5 py-2 text-xs font-extrabold text-[#111111]"
        data-testid="dashboard-open-couple-link"
        href="/couple"
      >
        <span>Buka Ruang Pasangan</span>
        <ArrowRight aria-hidden="true" className="h-4 w-4" />
      </Link>
    </section>
  );
}

function FriendsQuickStrip({
  friendCount,
  pendingRequests,
}: {
  friendCount: number | undefined;
  pendingRequests: number;
}) {
  if (friendCount === undefined) {
    return null;
  }
  const heading =
    friendCount > 0
      ? `${friendCount} Teman Terhubung`
      : "Belum ada teman terhubung";
  const subtitle =
    pendingRequests > 0
      ? `${pendingRequests} permintaan pertemanan menunggu.`
      : "Tambah teman lewat kode atau QR untuk catat hutang lebih mudah.";

  return (
    <section
      className="sticker-card-sm flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#222226] px-4 py-3 text-[#FAF8F4]"
      data-testid="dashboard-friends-strip"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 border-[#111111] bg-[#8AE8A8] text-[#111111]">
          <Users aria-hidden="true" className="h-4 w-4 shrink-0" />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-extrabold text-[#FAF8F4]">{heading}</p>
          <p className="text-[11px] text-[#A8A4B3]">{subtitle}</p>
        </div>
      </div>
      <Link
        className="sticker-btn t-btn t-focus inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-[#FAF8F4] px-4 py-1.5 text-xs font-extrabold text-[#111111]"
        data-testid="dashboard-open-friends-link"
        href="/friends"
      >
        <span>Buka Teman</span>
        <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
      </Link>
    </section>
  );
}

type DashboardPayload = DashboardResponse & {
  friendCount?: number;
  pendingFriendRequestsCount?: number;
};

function DashboardContent() {
  const { openTransactionModal, openVoiceModal, openReceiptModal } =
    useUangkuShell();
  const [month, setMonth] = useState(getCurrentMonthKey);
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [verifyBannerDismissed, setVerifyBannerDismissed] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportLoaded, setExportLoaded] = useState(false);

  const loadDashboard = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch<DashboardPayload>(
        `/api/dashboard?month=${encodeURIComponent(month)}`
      );
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memuat Beranda kamu."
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
  const unverifiedEmail =
    !verifyBannerDismissed && data?.user.emailVerified === false
      ? data.user.email
      : null;

  return (
    <div className="space-y-5" data-testid="dashboard-page">
      {/* Dismissible Email Verification Reminder */}
      {unverifiedEmail ? (
        <EmailVerificationBanner
          email={unverifiedEmail}
          onDismiss={() => setVerifyBannerDismissed(true)}
        />
      ) : null}

      {/* Greeting & Month Picker (Primary Catat lives in FloatingFab) */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-bold tracking-wider text-[#FFD54F] uppercase">
            Ringkasan Keuangan
          </p>
          <h1 className="font-display text-3xl font-bold break-words text-[#FAF8F4] sm:text-4xl">
            Halo, {data?.user?.name ?? "Sobat UangKU"}!
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            className="sticker-btn t-btn t-focus inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#222226] px-3.5 py-2 text-xs font-extrabold text-[#FAF8F4] hover:bg-[#2E2D38]"
            data-testid="open-export-btn"
            onClick={() => {
              setExportLoaded(true);
              setExportOpen(true);
            }}
            type="button"
          >
            <Download aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            <span>Laporan</span>
          </button>
          <MonthPicker month={month} onChange={setMonth} />
        </div>
      </div>

      {error ? (
        <div
          className="sticker-card-sm rounded-2xl bg-[#E85D26] px-4 py-3 text-sm font-bold text-[#111111]"
          role="alert"
        >
          {error}
        </div>
      ) : null}

      {/* Hero Row: Total Saldo Pribadi + 3 KPI Cards */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div
          className="sticker-card bg-batik-kawung flex min-w-0 flex-col justify-between rounded-3xl p-5 text-[#111111] sm:p-6 lg:col-span-5"
          data-testid="dashboard-total-balance-card"
        >
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#111111] bg-white px-3 py-1 text-xs font-extrabold">
              <Wallet aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              <span>Total Saldo Pribadi</span>
            </span>
            <div
              className="font-display mt-4 text-4xl font-bold tracking-tight tabular-nums sm:text-5xl"
              data-testid="dashboard-total-balance"
            >
              <span className="mr-1">Rp</span>
              <NumberTicker locale="id-ID" value={personalBalance} />
            </div>
            <p className="mt-1.5 text-xs font-bold text-[#2F2B20]">
              Arus kas bersih bulan ini:{" "}
              <span className="tabular-nums underline decoration-2">
                {formatIDR(cashflow.netCashflow)}
              </span>
            </p>
          </div>

          <div className="mt-5 space-y-2 border-t-2 border-[#111111]/20 pt-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold tracking-wide text-[#2F2B20] uppercase">
                Dompet Kamu ({wallets.length})
              </span>
              <Link
                className="t-focus t-focus--dark inline-flex shrink-0 items-center gap-1 rounded-full text-xs font-extrabold text-[#111111] underline decoration-2 underline-offset-2"
                data-testid="dashboard-manage-wallets-link"
                href="/wallets"
              >
                <span>Kelola Dompet</span>
                <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
              </Link>
            </div>

            {wallets.length === 0 ? (
              <Link
                className="t-focus t-focus--dark flex items-center justify-between rounded-2xl border-2 border-dashed border-[#111111]/50 bg-white/80 px-3.5 py-2.5 text-xs font-bold text-[#111111] transition-[background-color] duration-150 ease-out hover:bg-white"
                href="/wallets"
              >
                <span>Belum ada dompet. Tambah dompet pertama.</span>
                <ArrowRight
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0"
                />
              </Link>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {wallets.slice(0, 4).map((w) => (
                  <Link
                    className="t-focus t-focus--dark flex min-w-0 items-center gap-2 rounded-2xl border-2 border-[#111111] bg-white/95 px-2.5 py-2 text-[#111111] transition-[background-color] duration-150 ease-out hover:bg-[#FAF8F4]"
                    href="/wallets"
                    key={w.id}
                    title={`${w.name}: ${formatIDR(w.balance)}`}
                  >
                    <span className="shrink-0">
                      <WalletIcon icon={w.icon} size="xs" type={w.type} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] leading-tight font-bold text-[#42404D]">
                        {w.name}
                      </p>
                      <p className="truncate text-xs leading-tight font-extrabold text-[#111111] tabular-nums">
                        {formatIDR(w.balance)}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            )}

            {wallets.length > 4 ? (
              <Link
                className="t-focus t-focus--dark inline-flex items-center gap-1 rounded-full border-2 border-[#111111] bg-[#111111] px-3 py-1 text-[11px] font-extrabold text-[#FFD54F] transition-[filter] duration-150 ease-out hover:brightness-110"
                href="/wallets"
              >
                <span>+{wallets.length - 4} dompet lainnya</span>
                <ArrowRight aria-hidden="true" className="h-3 w-3" />
              </Link>
            ) : null}
          </div>
        </div>

        {/* 3 Semantic KPI Cards */}
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-3 lg:col-span-7">
          <Link
            aria-label="Lihat daftar transaksi pemasukan bulan ini"
            className="kpi-card-link t-focus t-focus--dark group flex min-w-0 flex-col justify-between rounded-3xl bg-[#8AE8A8] p-5 text-[#111111] transition-[transform,border-color,background-color,box-shadow] duration-150 ease-out motion-reduce:transform-none motion-reduce:transition-none"
            data-testid="kpi-card-income"
            href={`/transactions?type=INCOME&month=${encodeURIComponent(month)}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full border-2 border-[#111111] bg-white px-2.5 py-0.5 text-xs font-extrabold">
                Pemasukan
              </span>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-[#111111] bg-white">
                <ArrowDownLeft aria-hidden="true" className="h-5 w-5" />
              </span>
            </div>
            <div className="mt-5 min-w-0">
              <p
                className="font-display text-2xl font-bold break-words tabular-nums sm:text-3xl"
                data-testid="dashboard-income-amount"
              >
                {formatIDR(cashflow.totalIncome)}
              </p>
              <div className="mt-1.5 flex items-center justify-between gap-2 text-xs font-bold text-[#111111]">
                <span>Di luar transfer antar dompet</span>
                <ArrowUpRight
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 transition-[translate] duration-150 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transform-none motion-reduce:transition-none"
                />
              </div>
            </div>
          </Link>

          <Link
            aria-label="Lihat daftar transaksi pengeluaran bulan ini"
            className="kpi-card-link t-focus t-focus--dark group flex min-w-0 flex-col justify-between rounded-3xl bg-[#E85D26] p-5 text-[#111111] transition-[transform,border-color,background-color,box-shadow] duration-150 ease-out motion-reduce:transform-none motion-reduce:transition-none"
            data-testid="kpi-card-expense"
            href={`/transactions?type=EXPENSE&month=${encodeURIComponent(month)}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full border-2 border-[#111111] bg-white px-2.5 py-0.5 text-xs font-extrabold">
                Pengeluaran
              </span>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-[#111111] bg-white">
                <ArrowUpRight aria-hidden="true" className="h-5 w-5" />
              </span>
            </div>
            <div className="mt-5 min-w-0">
              <p
                className="font-display text-2xl font-bold break-words tabular-nums sm:text-3xl"
                data-testid="dashboard-expense-amount"
              >
                {formatIDR(cashflow.totalExpense)}
              </p>
              <div className="mt-1.5 flex items-center justify-between gap-2 text-xs font-bold text-[#111111]">
                <span>Tercatat bulan ini</span>
                <ArrowUpRight
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 transition-[translate] duration-150 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transform-none motion-reduce:transition-none"
                />
              </div>
            </div>
          </Link>

          <div
            className="sticker-card flex min-w-0 flex-col justify-between rounded-3xl bg-[#A78BFA] p-5 text-[#111111]"
            data-testid="dashboard-debt-card"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full border-2 border-[#111111] bg-white px-2.5 py-0.5 text-xs font-extrabold">
                Hutang & Piutang
              </span>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-[#111111] bg-white">
                <Scale aria-hidden="true" className="h-5 w-5" />
              </span>
            </div>
            <div className="mt-4 space-y-2">
              <Link
                aria-label="Lihat semua transaksi piutang"
                className="kpi-subcard-link t-focus t-focus--dark group flex min-w-0 items-center justify-between gap-2 rounded-xl bg-[#FFD54F] px-3 py-2 text-[#111111] transition-[transform,border-color,background-color,box-shadow] duration-150 ease-out motion-reduce:transform-none motion-reduce:transition-none"
                data-testid="kpi-card-receivable"
                href="/transactions?type=RECEIVABLE"
              >
                <div className="min-w-0">
                  <span className="block text-[10px] font-extrabold uppercase">
                    Piutang Belum Lunas
                  </span>
                  <span className="font-display block truncate text-base font-bold tabular-nums">
                    {formatIDR(cashflow.unpaidReceivableTotal)}
                  </span>
                </div>
                <ArrowUpRight
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 transition-[translate] duration-150 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transform-none motion-reduce:transition-none"
                />
              </Link>
              <Link
                aria-label="Lihat semua transaksi hutang"
                className="kpi-subcard-link t-focus t-focus--dark group flex min-w-0 items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-[#111111] transition-[transform,border-color,background-color,box-shadow] duration-150 ease-out motion-reduce:transform-none motion-reduce:transition-none"
                data-testid="kpi-card-debt"
                href="/transactions?type=DEBT"
              >
                <div className="min-w-0">
                  <span className="block text-[10px] font-extrabold uppercase">
                    Hutang Belum Lunas
                  </span>
                  <span className="font-display block truncate text-base font-bold tabular-nums">
                    {formatIDR(cashflow.unpaidDebtTotal)}
                  </span>
                </div>
                <ArrowUpRight
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 transition-[translate] duration-150 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transform-none motion-reduce:transition-none"
                />
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <section className="sticker-card bg-topo-navy min-w-0 rounded-3xl p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-display text-xl font-bold text-[#FAF8F4]">
                Tren Arus Kas Harian
              </h2>
              <p className="text-xs text-[#A8A4B3]">
                Saldo kumulatif, skala pengeluaran harian, dan tabel ringkas
              </p>
            </div>
          </div>
          <DailyCashflowBarChart data={data?.dailyTrend ?? []} />
        </section>

        <section className="sticker-card min-w-0 rounded-3xl bg-[#222226] p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-display text-xl font-bold text-[#FAF8F4]">
                Pengeluaran per Kategori
              </h2>
              <p className="text-xs text-[#A8A4B3]">
                Distribusi pengeluaran berdasarkan kategori
              </p>
            </div>
          </div>
          <CategorySpendingDonut items={data?.spendingByCategory ?? []} />
        </section>
      </div>

      {/* Budgets & Recent Transactions Row */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="sticker-card min-w-0 rounded-3xl bg-[#222226] p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-display text-xl font-bold text-[#FAF8F4]">
                Progres Anggaran
              </h2>
              <p className="text-xs text-[#A8A4B3]">
                Pantau batas bulanan tiap kategori
              </p>
            </div>
            <Link
              className="sticker-btn t-btn shrink-0 rounded-full bg-[#FAF8F4] px-3.5 py-1.5 text-xs font-extrabold text-[#111111]"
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
                    className="sticker-btn t-btn rounded-full bg-[#FFD54F] px-4 py-1.5 text-xs font-extrabold text-[#111111]"
                    href="/wallets"
                  >
                    + Buat Anggaran
                  </Link>
                }
                text="Tetapkan batas pengeluaran bulanan per kategori agar tetap aman."
                title="Belum ada Anggaran bulan ini"
              />
            </div>
          ) : (
            <div className="space-y-3">
              {budgets.map((budget) => {
                const barWidth = Math.min(100, Math.max(4, budget.percentage));
                return (
                  <div
                    className="min-w-0 rounded-2xl border-2 border-[#111111] bg-[#161618] p-3.5"
                    key={budget.id}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                      <span
                        className="truncate font-bold text-[#FAF8F4]"
                        title={budget.category.name}
                      >
                        {budget.category.name}
                      </span>
                      <span className="font-mono-code shrink-0 font-bold text-[#FFD54F] tabular-nums">
                        {budget.percentage}%
                      </span>
                    </div>
                    <div
                      aria-label={`Anggaran ${budget.category.name}: ${budget.percentage}%`}
                      aria-valuemax={100}
                      aria-valuemin={0}
                      aria-valuenow={Math.min(100, budget.percentage)}
                      className="h-3.5 overflow-hidden rounded-full border-2 border-[#111111] bg-[#2B2B34]"
                      role="progressbar"
                    >
                      <div
                        className={`h-full rounded-full ${getBudgetBarColor(budget.status)}`}
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex flex-wrap justify-between gap-x-2 text-[11px] text-[#A8A4B3]">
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

        <section className="sticker-card min-w-0 rounded-3xl bg-[#222226] p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-display text-xl font-bold text-[#FAF8F4]">
                Transaksi Terbaru
              </h2>
              <p className="text-xs text-[#A8A4B3]">
                Aktivitas terakhir di dompet kamu
              </p>
            </div>
            <Link
              className="sticker-btn t-btn inline-flex shrink-0 items-center gap-1 rounded-full bg-[#FAF8F4] px-3.5 py-1.5 text-xs font-extrabold text-[#111111]"
              href="/transactions"
            >
              <span>Lihat Semua</span>
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
            </Link>
          </div>

          {recentTransactions.length === 0 ? (
            <div className="uangku-empty">
              <EmptyState
                action={
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      className="sticker-btn t-btn t-focus inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#FFD54F] px-3.5 py-1.5 text-xs font-extrabold text-[#111111]"
                      data-testid="dashboard-empty-voice-btn"
                      onClick={openVoiceModal}
                      type="button"
                    >
                      <Mic
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0"
                      />
                      <span>Catat Suara</span>
                    </button>
                    <button
                      className="sticker-btn t-btn t-focus inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#C4B5FD] px-3.5 py-1.5 text-xs font-extrabold text-[#111111]"
                      data-testid="dashboard-empty-receipt-btn"
                      onClick={openReceiptModal}
                      type="button"
                    >
                      <Camera
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0"
                      />
                      <span>Foto Struk</span>
                    </button>
                    <button
                      className="sticker-btn t-btn t-focus inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#FAF8F4] px-3.5 py-1.5 text-xs font-extrabold text-[#111111]"
                      data-testid="dashboard-empty-manual-btn"
                      onClick={() => openTransactionModal()}
                      type="button"
                    >
                      <PenLine
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0"
                      />
                      <span>Manual</span>
                    </button>
                  </div>
                }
                text="Catat lewat Catat Suara, Foto Struk, atau Manual."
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

      {/* Teman Quick Strip (shown when friendCount is provided) */}
      <FriendsQuickStrip
        friendCount={data?.friendCount}
        pendingRequests={data?.pendingFriendRequestsCount ?? 0}
      />

      {/* Ruang Pasangan Section at the VERY BOTTOM */}
      <CoupleBottomSection couple={couple} />

      {exportLoaded ? (
        <Suspense fallback={null}>
          <ExportModal
            defaultMonth={month}
            hasActiveCouple={Boolean(couple?.hasActiveSpace)}
            onClose={() => setExportOpen(false)}
            open={exportOpen}
          />
        </Suspense>
      ) : null}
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
