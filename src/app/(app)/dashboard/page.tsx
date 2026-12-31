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
import { apiFetch, useUangkuRefresh } from "@/components/uangku/api";
import {
  CategorySpendingDonut,
  DailyCashflowBarChart,
} from "@/components/uangku/charts";
import { MonthPicker } from "@/components/uangku/month-picker";
import { useUangkuShell } from "@/components/uangku/shell-context";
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
import { formatDateID, getCurrentMonthKey } from "@/lib/dates";

const ExportModal = lazy(() =>
  import("@/components/uangku/export-modal").then((mod) => ({
    default: mod.ExportModal,
  }))
);

function getBudgetBarColor(status: "SAFE" | "WARNING" | "EXCEEDED"): string {
  if (status === "EXCEEDED") {
    return "bg-bata";
  }
  if (status === "WARNING") {
    return "bg-kuning";
  }
  return "bg-mint";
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
      className="sticker-card-sm text-cream flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#2B2639] px-4 py-3"
      data-testid="dashboard-verify-email-banner"
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <span className="border-ink bg-kuning text-ink mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border-2">
          {sentMessage ? (
            <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
          ) : (
            <MailWarning aria-hidden="true" className="h-4 w-4" />
          )}
        </span>
        <div className="min-w-0">
          <p className="text-cream text-xs font-bold">
            {sentMessage ??
              "Email kamu belum terverifikasi. Verifikasi email untuk mengaktifkan rekap otomatis dan pemulihan akun."}
          </p>
          {sendError ? (
            <p className="text-coral mt-1 text-xs font-semibold">{sendError}</p>
          ) : null}
        </div>
      </div>

      <div className="flex items-center gap-2">
        {sentMessage ? null : (
          <button
            className="sticker-btn t-btn bg-kuning text-ink inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold"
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
          className="t-focus text-soft flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/20 transition-[background-color] duration-150 ease-out hover:bg-white/10"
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
    <li className="border-ink bg-canvas flex flex-col justify-between gap-3 rounded-2xl border-2 px-4 py-3 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span
          className="border-ink text-ink flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2"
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
          <p className="text-cream truncate text-sm font-bold">
            {tx.description}
          </p>
          <div className="text-muted mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span>{formatDateID(tx.date)}</span>
            {tx.wallet ? (
              <span className="bg-raised text-soft inline-flex items-center gap-1 rounded-full px-2 py-0.5">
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
            <span className="border-ink bg-mint text-ink inline-flex items-center rounded-full border-2 px-2 py-0.5 text-[10px] font-bold">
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
          <span className="sticker-card-sm bg-kuning text-ink flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl">
            <HeartHandshake aria-hidden="true" className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-xl font-bold text-white">
                {couple.spaceName ?? "Ruang Pasangan"}
              </h2>
              {pendingCount > 0 ? (
                <span className="bg-stripe-orange border-ink text-ink inline-flex items-center gap-1 rounded-full border-2 px-3 py-0.5 text-xs font-extrabold">
                  <BellRing aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>{pendingCount} Konfirmasi Pelunasan</span>
                </span>
              ) : null}
            </div>
            <p className="text-soft mt-1 text-xs font-medium">
              Total Uang Bersama:{" "}
              <strong className="text-kuning tabular-nums">
                {formatIDR(couple.totalSharedBalance)}
              </strong>{" "}
              · Pengeluaran Bersama:{" "}
              <strong className="text-mint tabular-nums">
                {formatIDR(couple.totalSharedExpense)}
              </strong>
              {couple.netDebtText ? ` · ${couple.netDebtText}` : ""}
            </p>
          </div>
        </div>

        <Link
          className="sticker-btn t-btn text-ink inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white px-5 py-2 text-xs font-extrabold"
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
      className="sticker-card bg-navy flex flex-wrap items-center justify-between gap-4 rounded-3xl p-5"
      data-testid="dashboard-couple-banner"
    >
      <div className="flex min-w-0 items-center gap-3.5">
        <span className="sticker-card-sm bg-lavender text-ink flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl">
          <HeartHandshake aria-hidden="true" className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 className="font-display text-cream text-lg font-bold">
            Punya pasangan? Kelola uang bareng di Ruang Pasangan
          </h2>
          <p className="text-soft mt-0.5 text-xs">
            Catat patungan, bayar masing-masing, atau atur dompet bersama tanpa
            mencampur dompet pribadi.
          </p>
        </div>
      </div>

      <Link
        className="sticker-btn t-btn bg-cream text-ink inline-flex min-h-10 items-center gap-1.5 rounded-full px-5 py-2 text-xs font-extrabold"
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
      className="sticker-card-sm bg-card text-cream flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3"
      data-testid="dashboard-friends-strip"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="border-ink bg-mint text-ink flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2">
          <Users aria-hidden="true" className="h-4 w-4 shrink-0" />
        </span>
        <div className="min-w-0">
          <p className="text-cream text-xs font-extrabold">{heading}</p>
          <p className="text-muted text-[11px]">{subtitle}</p>
        </div>
      </div>
      <Link
        className="sticker-btn t-btn t-focus bg-cream text-ink inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-extrabold"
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
          <p className="text-kuning text-xs font-bold tracking-wider uppercase">
            Ringkasan Keuangan
          </p>
          <h1 className="font-display text-cream text-3xl font-bold break-words sm:text-4xl">
            Halo, {data?.user?.name ?? "Sobat UangKU"}!
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            className="sticker-btn t-btn t-focus bg-card text-cream hover:bg-raised inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-extrabold"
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
          className="sticker-card-sm bg-bata text-ink rounded-2xl px-4 py-3 text-sm font-bold"
          role="alert"
        >
          {error}
        </div>
      ) : null}

      {/* Hero Row: Total Saldo Pribadi + 3 KPI Cards */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div
          className="sticker-card bg-batik-kawung text-ink flex min-w-0 flex-col justify-between rounded-3xl p-5 sm:p-6 lg:col-span-5"
          data-testid="dashboard-total-balance-card"
        >
          <div className="min-w-0">
            <span className="border-ink inline-flex items-center gap-1.5 rounded-full border-2 bg-white px-3 py-1 text-xs font-extrabold">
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

          <div className="border-ink/20 mt-5 space-y-2 border-t-2 pt-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold tracking-wide text-[#2F2B20] uppercase">
                Dompet Kamu ({wallets.length})
              </span>
              <Link
                className="t-focus t-focus--dark text-ink inline-flex shrink-0 items-center gap-1 rounded-full text-xs font-extrabold underline decoration-2 underline-offset-2"
                data-testid="dashboard-manage-wallets-link"
                href="/wallets"
              >
                <span>Kelola Dompet</span>
                <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
              </Link>
            </div>

            {wallets.length === 0 ? (
              <Link
                className="t-focus t-focus--dark border-ink/50 text-ink flex items-center justify-between rounded-2xl border-2 border-dashed bg-white/80 px-3.5 py-2.5 text-xs font-bold transition-[background-color] duration-150 ease-out hover:bg-white"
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
                    className="t-focus t-focus--dark border-ink text-ink hover:bg-cream flex min-w-0 items-center gap-2 rounded-2xl border-2 bg-white/95 px-2.5 py-2 transition-[background-color] duration-150 ease-out"
                    href="/wallets"
                    key={w.id}
                    title={`${w.name}: ${formatIDR(w.balance)}`}
                  >
                    <span className="shrink-0">
                      <WalletIcon icon={w.icon} size="xs" type={w.type} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-ink-soft truncate text-[11px] leading-tight font-bold">
                        {w.name}
                      </p>
                      <p className="text-ink truncate text-xs leading-tight font-extrabold tabular-nums">
                        {formatIDR(w.balance)}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            )}

            {wallets.length > 4 ? (
              <Link
                className="t-focus t-focus--dark border-ink bg-ink text-kuning inline-flex items-center gap-1 rounded-full border-2 px-3 py-1 text-[11px] font-extrabold transition-[filter] duration-150 ease-out hover:brightness-110"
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
            className="kpi-card-link t-focus t-focus--dark group bg-mint text-ink flex min-w-0 flex-col justify-between rounded-3xl p-5 transition-[transform,border-color,background-color,box-shadow] duration-150 ease-out motion-reduce:transform-none motion-reduce:transition-none"
            data-testid="kpi-card-income"
            href={`/transactions?type=INCOME&month=${encodeURIComponent(month)}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="border-ink rounded-full border-2 bg-white px-2.5 py-0.5 text-xs font-extrabold">
                Pemasukan
              </span>
              <span className="border-ink flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 bg-white">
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
              <div className="text-ink mt-1.5 flex items-center justify-between gap-2 text-xs font-bold">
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
            className="kpi-card-link t-focus t-focus--dark group bg-bata text-ink flex min-w-0 flex-col justify-between rounded-3xl p-5 transition-[transform,border-color,background-color,box-shadow] duration-150 ease-out motion-reduce:transform-none motion-reduce:transition-none"
            data-testid="kpi-card-expense"
            href={`/transactions?type=EXPENSE&month=${encodeURIComponent(month)}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="border-ink rounded-full border-2 bg-white px-2.5 py-0.5 text-xs font-extrabold">
                Pengeluaran
              </span>
              <span className="border-ink flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 bg-white">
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
              <div className="text-ink mt-1.5 flex items-center justify-between gap-2 text-xs font-bold">
                <span>Tercatat bulan ini</span>
                <ArrowUpRight
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 transition-[translate] duration-150 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transform-none motion-reduce:transition-none"
                />
              </div>
            </div>
          </Link>

          <div
            className="sticker-card bg-lavender text-ink flex min-w-0 flex-col justify-between rounded-3xl p-5"
            data-testid="dashboard-debt-card"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="border-ink rounded-full border-2 bg-white px-2.5 py-0.5 text-xs font-extrabold">
                Hutang & Piutang
              </span>
              <span className="border-ink flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 bg-white">
                <Scale aria-hidden="true" className="h-5 w-5" />
              </span>
            </div>
            <div className="mt-4 space-y-2">
              <Link
                aria-label="Lihat semua transaksi piutang"
                className="kpi-subcard-link t-focus t-focus--dark group bg-kuning text-ink flex min-w-0 items-center justify-between gap-2 rounded-xl px-3 py-2 transition-[transform,border-color,background-color,box-shadow] duration-150 ease-out motion-reduce:transform-none motion-reduce:transition-none"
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
                className="kpi-subcard-link t-focus t-focus--dark group text-ink flex min-w-0 items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 transition-[transform,border-color,background-color,box-shadow] duration-150 ease-out motion-reduce:transform-none motion-reduce:transition-none"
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
              <h2 className="font-display text-cream text-xl font-bold">
                Tren Arus Kas Harian
              </h2>
              <p className="text-muted text-xs">
                Saldo kumulatif, skala pengeluaran harian, dan tabel ringkas
              </p>
            </div>
          </div>
          <DailyCashflowBarChart data={data?.dailyTrend ?? []} />
        </section>

        <section className="sticker-card bg-card min-w-0 rounded-3xl p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-display text-cream text-xl font-bold">
                Pengeluaran per Kategori
              </h2>
              <p className="text-muted text-xs">
                Distribusi pengeluaran berdasarkan kategori
              </p>
            </div>
          </div>
          <CategorySpendingDonut items={data?.spendingByCategory ?? []} />
        </section>
      </div>

      {/* Budgets & Recent Transactions Row */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="sticker-card bg-card min-w-0 rounded-3xl p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-display text-cream text-xl font-bold">
                Progres Anggaran
              </h2>
              <p className="text-muted text-xs">
                Pantau batas bulanan tiap kategori
              </p>
            </div>
            <Link
              className="sticker-btn t-btn bg-cream text-ink shrink-0 rounded-full px-3.5 py-1.5 text-xs font-extrabold"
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
                    className="sticker-btn t-btn bg-kuning text-ink rounded-full px-4 py-1.5 text-xs font-extrabold"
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
                    className="border-ink bg-canvas min-w-0 rounded-2xl border-2 p-3.5"
                    key={budget.id}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                      <span
                        className="text-cream truncate font-bold"
                        title={budget.category.name}
                      >
                        {budget.category.name}
                      </span>
                      <span className="text-kuning shrink-0 font-bold tabular-nums">
                        {budget.percentage}%
                      </span>
                    </div>
                    <div
                      aria-label={`Anggaran ${budget.category.name}: ${budget.percentage}%`}
                      aria-valuemax={100}
                      aria-valuemin={0}
                      aria-valuenow={Math.min(100, budget.percentage)}
                      className="border-ink bg-raised h-3.5 overflow-hidden rounded-full border-2"
                      role="progressbar"
                    >
                      <div
                        className={`h-full rounded-full ${getBudgetBarColor(budget.status)}`}
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                    <div className="text-muted mt-1.5 flex flex-wrap justify-between gap-x-2 text-[11px]">
                      <span className="tabular-nums">
                        Terpakai {formatIDR(budget.spentAmount)}
                      </span>
                      <span className="text-soft font-semibold tabular-nums">
                        Batas {formatIDR(budget.limitAmount)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="sticker-card bg-card min-w-0 rounded-3xl p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-display text-cream text-xl font-bold">
                Transaksi Terbaru
              </h2>
              <p className="text-muted text-xs">
                Aktivitas terakhir di dompet kamu
              </p>
            </div>
            <Link
              className="sticker-btn t-btn bg-cream text-ink inline-flex shrink-0 items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-extrabold"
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
                      className="sticker-btn t-btn t-focus bg-kuning text-ink inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold"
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
                      className="sticker-btn t-btn t-focus bg-lavender-soft text-ink inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold"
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
                      className="sticker-btn t-btn t-focus bg-cream text-ink inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold"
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
  return <DashboardContent />;
}
