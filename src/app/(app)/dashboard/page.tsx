"use client";

import {
  ArrowDownLeft,
  ArrowUpRight,
  Camera,
  ChevronRight,
  Eye,
  EyeOff,
  HeartHandshake,
  Mic,
  Plus,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BudgetPanel } from "@/components/uangku/budget-progress";
import { ChipGroup, EmptyState } from "@/components/uangku/controls";
import { DebtList, isWaitingForMe } from "@/components/uangku/debt-list";
import { Balance, MenuLink, Panel } from "@/components/uangku/layout-parts";
import { MonthPage } from "@/components/uangku/month-page";
import { useUangkuShell } from "@/components/uangku/shell-context";
import {
  getSpendingHref,
  SpendingRow,
  toShares,
} from "@/components/uangku/spending";
import { UangkuMascotSticker } from "@/components/uangku/stickers";
import { TransactionRow } from "@/components/uangku/transaction-row";
import type { DashboardResponse } from "@/components/uangku/types";
import { WalletIcon } from "@/components/uangku/wallet-icons";
import { formatMonthLabel } from "@/lib/dates";
import { CoupleView } from "./couple-view";
import { FitAmount } from "./fit-amount";
import { Requests } from "./requests";
import { VerifyEmail } from "./verify-email";

const VISIBLE_WALLETS = 4;
const VISIBLE_DEBTS = 3;
const VISIBLE_BUDGETS = 3;
const VISIBLE_CATEGORIES = 3;
const VISIBLE_TRANSACTIONS = 6;

export default function DashboardPage() {
  const { balanceHidden, setBalanceHidden, user } = useUangkuShell();
  const firstName = user?.name.split(" ")[0];
  const EyeIcon = balanceHidden ? EyeOff : Eye;
  return (
    <MonthPage
      actions={
        <button
          aria-label={balanceHidden ? "Tampilkan saldo" : "Sembunyikan saldo"}
          className="icon-btn"
          data-testid="toggle-balance-btn"
          onClick={() => setBalanceHidden(!balanceHidden)}
          type="button"
        >
          <EyeIcon aria-hidden="true" className="h-5 w-5" />
        </button>
      }
      testId="dashboard-page"
      title={firstName ? `Halo, ${firstName}` : "Halo"}
    >
      {(data) => <Home data={data} />}
    </MonthPage>
  );
}

function Home({ data }: { data: DashboardResponse }) {
  const { activeCoupleSpace, coupleMode } = useUangkuShell();
  const [view, setView] = useState<"me" | "couple">("me");
  const space = coupleMode ? activeCoupleSpace : null;

  return (
    <>
      {space ? (
        <div className="md:max-w-sm">
          <ChipGroup
            fill
            label="Tampilan"
            onChange={setView}
            options={[
              { value: "me", label: "Uangku", testId: "view-me" },
              { value: "couple", label: "Berdua", testId: "view-couple" },
            ]}
            value={view}
          />
        </div>
      ) : null}
      <Requests toConfirm={data.unsettledTransactions.filter(isWaitingForMe)} />
      {space && view === "couple" ? (
        <CoupleView data={data} space={space} />
      ) : (
        <PersonalView data={data} />
      )}
    </>
  );
}

/** Urutan di HP mengikuti urutan di sini. Di desktop, bagian tengah pindah ke kolom kanan. */
function PersonalView({ data }: { data: DashboardResponse }) {
  const isNew = data.recentTransactions.length === 0;
  return (
    <>
      <VerifyEmail />
      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 md:grid-rows-[auto_1fr] md:gap-5 lg:grid-cols-[3fr_2fr]">
        <div className="grid grid-cols-1 gap-4">
          <BalanceCard data={data} />
          <Cashflow data={data} />
        </div>
        <div className="grid grid-cols-1 gap-4 md:row-span-2 md:gap-5">
          {isNew ? <FirstRecord /> : <UnsettledPanel data={data} />}
          {isNew && data.budgets.length === 0 ? null : (
            <BudgetPanel
              budgets={data.budgets}
              limit={VISIBLE_BUDGETS}
              month={data.month}
            />
          )}
          {isNew ? null : <SpendingPanel data={data} />}
        </div>
        <div className="grid grid-cols-1 gap-4">
          {isNew ? null : <RecentTransactions data={data} />}
          <PeopleLinks friendCount={data.friendCount ?? 0} />
        </div>
      </div>
    </>
  );
}

function BalanceCard({ data }: { data: DashboardResponse }) {
  // Dompet Bersama tidak ikut: isinya bukan bagian dari angka di kartu ini.
  const wallets = data.wallets.filter((wallet) => wallet.type !== "SHARED");
  return (
    <section
      className="sticker-card bg-kuning text-ink rounded-3xl p-5"
      data-testid="dashboard-total-balance-card"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">Uangmu sekarang</h2>
          <p
            className="font-display font-semibold [--max:2.25rem] md:[--max:3rem]"
            data-testid="dashboard-total-balance"
          >
            <FitAmount value={data.totalPersonalBalance} />
          </p>
        </div>
        <UangkuMascotSticker className="h-14 w-14 shrink-0" />
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-2.5">
        {wallets.slice(0, VISIBLE_WALLETS).map((wallet) => (
          <li key={wallet.id}>
            <Link
              className="focus-dark border-ink block h-full rounded-2xl border-2 bg-white px-3 py-2"
              data-testid={`wallet-chip-${wallet.id}`}
              href={`/wallets/${wallet.id}`}
            >
              <span className="flex items-center gap-2 text-sm font-semibold">
                <WalletIcon icon={wallet.icon} size="xs" type={wallet.type} />
                <span className="truncate">{wallet.name}</span>
              </span>
              <span className="font-bold [--max:15px]">
                <FitAmount value={wallet.balance} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <Link
        className="focus-dark mt-1 -mb-2 inline-flex min-h-11 items-center gap-1 rounded-lg text-[15px] font-bold"
        data-testid="dashboard-manage-wallets-link"
        href="/wallets"
      >
        {wallets.length === 0
          ? "Tambah dompet pertama"
          : `Semua dompet (${data.wallets.length})`}
        <ChevronRight aria-hidden="true" className="h-5 w-5" />
      </Link>
    </section>
  );
}

function Cashflow({ data }: { data: DashboardResponse }) {
  const { cashflow, month } = data;
  const flows = [
    {
      amount: cashflow.totalIncome,
      color: "bg-mint",
      icon: ArrowDownLeft,
      id: "income",
      label: "Masuk",
      type: "INCOME",
    },
    {
      amount: cashflow.totalExpense,
      color: "bg-bata",
      icon: ArrowUpRight,
      id: "expense",
      label: "Keluar",
      type: "EXPENSE",
    },
  ];
  return (
    <section aria-label={`Arus kas ${formatMonthLabel(month)}`}>
      <div className="grid grid-cols-2 gap-3">
        {flows.map(({ amount, color, icon: Icon, id, label, type }) => (
          <Link
            className={`sticker-card text-ink rounded-[20px] px-4 py-3 ${color}`}
            data-testid={`kpi-card-${id}`}
            href={`/transactions?type=${type}&month=${month}`}
            key={id}
          >
            <span className="flex items-center justify-between text-[15px] font-semibold">
              {label}
              <Icon aria-hidden="true" className="h-5 w-5" strokeWidth={2.5} />
            </span>
            <span
              className="font-display font-semibold [--max:1.25rem] md:[--max:1.5rem]"
              data-testid={`dashboard-${id}-amount`}
            >
              <FitAmount value={amount} />
            </span>
          </Link>
        ))}
      </div>
      <Link
        className="bg-card border-line/50 hover:bg-raised active:bg-raised/80 mt-3 flex min-h-12 items-center gap-2 rounded-2xl border px-4 py-2.5 transition-colors"
        data-testid="dashboard-summary-link"
        href={`/summary?month=${month}`}
      >
        <span className="text-soft mr-auto min-w-0 truncate text-[15px] font-semibold">
          Selisih {formatMonthLabel(month)}
        </span>
        <span
          className={`shrink-0 font-bold whitespace-nowrap tabular-nums ${cashflow.netCashflow < 0 ? "text-coral" : "text-kuning"}`}
          data-testid="dashboard-net-amount"
        >
          <Balance signed value={cashflow.netCashflow} />
        </span>
        <ChevronRight
          aria-hidden="true"
          className="text-muted h-5 w-5 shrink-0"
        />
      </Link>
    </section>
  );
}

function FirstRecord() {
  const { openReceiptModal, openTransactionModal, openVoiceModal } =
    useUangkuShell();
  return (
    <EmptyState
      action={
        <>
          <button
            className="btn btn-primary"
            data-testid="dashboard-empty-manual-btn"
            onClick={() => openTransactionModal()}
            type="button"
          >
            <Plus aria-hidden="true" className="h-5 w-5" strokeWidth={2.75} />
            Catat yang pertama
          </button>
          <button
            className="btn"
            data-testid="dashboard-empty-voice-btn"
            onClick={openVoiceModal}
            type="button"
          >
            <Mic aria-hidden="true" className="text-coral h-5 w-5" />
            Ucapkan saja
          </button>
          <button
            className="btn"
            data-testid="dashboard-empty-receipt-btn"
            onClick={openReceiptModal}
            type="button"
          >
            <Camera aria-hidden="true" className="text-lavender h-5 w-5" />
            Foto struk
          </button>
        </>
      }
      testId="dashboard-empty"
      title="Tadi beli apa?"
    >
      Mulai dari satu catatan kecil. Kopi pagi juga boleh.
    </EmptyState>
  );
}

function UnsettledPanel({ data }: { data: DashboardResponse }) {
  const debts = data.unsettledTransactions.filter((tx) => !isWaitingForMe(tx));
  const totals = [
    {
      amount: data.cashflow.unpaidReceivableTotal,
      id: "receivable",
      label: "Piutang",
      tone: "text-kuning",
    },
    {
      amount: data.cashflow.unpaidDebtTotal,
      id: "debt",
      label: "Hutang",
      tone: "text-coral",
    },
  ];
  return (
    <Panel testId="dashboard-debt-card" title="Belum lunas">
      <div className="mb-1.5 grid grid-cols-2 gap-2.5">
        {totals.map(({ amount, id, label, tone }) => (
          <Link
            className="bg-raised rounded-2xl px-3.5 py-2.5"
            data-testid={`kpi-card-${id}`}
            href={`/transactions?type=${id.toUpperCase()}`}
            key={id}
          >
            <span className="text-soft block text-sm">{label}</span>
            <span className={`font-bold [--max:1rem] ${tone}`}>
              <FitAmount value={amount} />
            </span>
          </Link>
        ))}
      </div>
      <DebtList debts={debts} limit={VISIBLE_DEBTS} />
    </Panel>
  );
}

function SpendingPanel({ data }: { data: DashboardResponse }) {
  const shares = toShares(data.spendingByCategory);
  if (shares.length === 0) {
    return null;
  }
  const top = shares.slice(0, VISIBLE_CATEGORIES);
  const rest = shares
    .slice(VISIBLE_CATEGORIES)
    .reduce((sum, item) => sum + item.share, 0);
  return (
    <Panel
      action={
        <Link
          className="text-link"
          data-testid="spending-link"
          href={`/summary?month=${data.month}`}
        >
          Grafik
        </Link>
      }
      testId="dashboard-spending"
      title="Uang keluar ke mana?"
    >
      <div
        aria-hidden="true"
        className="mb-2 flex h-4 gap-0.5 overflow-hidden rounded-md"
      >
        {top.map((item) => (
          <span
            key={item.key}
            style={{ backgroundColor: item.color, flex: item.share }}
          />
        ))}
        {/* Sisa kategori menjadi satu bagian abu-abu. */}
        <span className="bg-line" style={{ flex: rest }} />
      </div>
      <ul>
        {top.map((item) => {
          const href = getSpendingHref(item, data.month);
          return (
            <li key={item.key}>
              {href ? (
                <Link
                  className="block rounded-lg"
                  data-testid={`dashboard-spending-${item.key}`}
                  href={href}
                >
                  <SpendingRow item={item} />
                </Link>
              ) : (
                <SpendingRow item={item} />
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function RecentTransactions({ data }: { data: DashboardResponse }) {
  const { balanceHidden } = useUangkuShell();
  return (
    <Panel
      action={
        <Link
          className="text-link"
          data-testid="recent-all-link"
          href="/transactions"
        >
          Semua
        </Link>
      }
      className="border-line/50 border"
      testId="dashboard-recent"
      title="Terakhir dicatat"
    >
      <ul className="divide-line/70 -mx-2 divide-y">
        {data.recentTransactions.slice(0, VISIBLE_TRANSACTIONS).map((tx) => (
          <TransactionRow
            hideAmount={balanceHidden}
            key={tx.id}
            showDate
            surface="card"
            tx={tx}
          />
        ))}
      </ul>
    </Panel>
  );
}

function PeopleLinks({ friendCount }: { friendCount: number }) {
  const { activeCoupleSpace, coupleMode, pendingFriendRequestsCount } =
    useUangkuShell();
  return (
    <div className="panel border-line/50 border py-1.5">
      <MenuLink
        badge={pendingFriendRequestsCount}
        description={
          friendCount > 0
            ? `${friendCount} teman terhubung`
            : "Tambah teman supaya hutang tercatat di kedua sisi"
        }
        href="/friends"
        icon={<Users className="h-5.5 w-5.5" />}
        testId="dashboard-open-friends-link"
        title="Teman"
      />
      {coupleMode && !activeCoupleSpace ? (
        <MenuLink
          description="Bagi pengeluaran dan punya dompet bersama"
          href="/couple"
          icon={<HeartHandshake className="h-5.5 w-5.5" />}
          testId="dashboard-open-couple-link"
          title="Undang pasangan"
        />
      ) : null}
    </div>
  );
}
