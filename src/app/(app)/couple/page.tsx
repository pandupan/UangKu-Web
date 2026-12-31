"use client";

import { Settings2 } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { lazy, Suspense, useState } from "react";
import { getWalletTypeInfo } from "@/components/uangku/api";
import { EmptyState, Loading, Notice } from "@/components/uangku/controls";
import { CoupleComparison } from "@/components/uangku/couple-comparison";
import { CoupleEmptyState } from "@/components/uangku/couple-empty-state";
import { useApi } from "@/components/uangku/data";
import { DebtList, isWaitingForMe } from "@/components/uangku/debt-list";
import { Balance, PageHeader, Panel } from "@/components/uangku/layout-parts";
import { MonthPicker } from "@/components/uangku/month-picker";
import {
  extractInviteCodeFromScan,
  InviteCard,
} from "@/components/uangku/qr-code";
import { useUangkuShell } from "@/components/uangku/shell-context";
import { CoupleHeartsSticker } from "@/components/uangku/stickers";
import { TransactionRow } from "@/components/uangku/transaction-row";
import type {
  CoupleResponse,
  CoupleSpaceDetail,
  TransactionItem,
  WalletItem,
} from "@/components/uangku/types";
import { WalletIcon } from "@/components/uangku/wallet-icons";
import { formatIDR } from "@/lib/accounting";
import {
  formatDayLabel,
  formatMonthLabel,
  getCurrentMonthKey,
} from "@/lib/dates";
import { SpaceSheet } from "./space-sheet";

const ExportModal = lazy(() =>
  import("@/components/uangku/export-modal").then((mod) => ({
    default: mod.ExportModal,
  }))
);

const FIRST_TRANSACTIONS = 15;

function CoupleContent() {
  const joinCode = extractInviteCodeFromScan(
    useSearchParams().get("join") ?? "",
    "join"
  );
  const { activeCoupleSpace, coupleMode, setCoupleMode, user } =
    useUangkuShell();
  const [month, setMonth] = useState(getCurrentMonthKey);
  const { data, error, mutate } = useApi<CoupleResponse>(
    `/api/couple?month=${month}`,
    { keepPreviousData: true }
  );
  const space = data?.activeSpace;

  if (error && !data) {
    return (
      <Notice
        action={
          <button className="btn" onClick={() => void mutate()} type="button">
            Muat ulang
          </button>
        }
      >
        {error.message}
      </Notice>
    );
  }
  if (!(data && user)) {
    return <Loading height={360} />;
  }
  if (!space) {
    return <CoupleEmptyState initialInviteCode={joinCode} />;
  }
  // Ruangnya ada, tetapi pengguna pernah mematikan tampilan berdua dari Profil.
  if (activeCoupleSpace && !coupleMode) {
    return (
      <>
        <PageHeader title="Berdua" />
        <EmptyState
          action={
            <button
              className="btn btn-primary"
              data-testid="couple-mode-on-btn"
              onClick={() => setCoupleMode(true)}
              type="button"
            >
              Nyalakan lagi
            </button>
          }
          testId="couple-mode-off"
          title="Tampilan berdua sedang mati"
        >
          {space.name} dan semua catatannya masih tersimpan.
        </EmptyState>
      </>
    );
  }
  return (
    <SpaceView
      month={month}
      onMonthChange={setMonth}
      otherInvite={joinCode !== "" && joinCode !== space.inviteCode}
      space={space}
      userId={user.id}
    />
  );
}

function SpaceView({
  month,
  onMonthChange,
  otherInvite,
  space,
  userId,
}: {
  month: string;
  onMonthChange: (month: string) => void;
  /** Pengguna membuka undangan ruang lain padahal sudah punya ruang. */
  otherInvite: boolean;
  space: CoupleSpaceDetail;
  userId: string;
}) {
  const { openTransactionModal } = useUangkuShell();
  const [sheet, setSheet] = useState<"settings" | "export" | null>(null);
  const partner = space.members.find((member) => member.userId !== userId);
  const debts = space.unsettledObligations;
  const toCheck = debts.filter(isWaitingForMe);
  const otherDebts = debts.filter((tx) => !isWaitingForMe(tx));

  return (
    <div className="grid gap-5" data-testid="couple-page">
      <PageHeader
        actions={
          <>
            <MonthPicker month={month} onChange={onMonthChange} />
            <button
              aria-label="Atur Ruang Pasangan"
              className="icon-btn"
              data-testid="couple-settings-btn"
              onClick={() => setSheet("settings")}
              type="button"
            >
              <Settings2 aria-hidden="true" className="h-5 w-5" />
            </button>
          </>
        }
        title={space.name}
      />
      {otherInvite ? (
        <Notice tone="info">
          Kamu sudah punya Ruang Pasangan. Akhiri dulu yang ini kalau mau
          bergabung ke ruang lain.
        </Notice>
      ) : null}

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:grid-rows-[auto_1fr]">
        <div className="grid grid-cols-1 gap-5">
          {partner ? null : (
            <Panel testId="couple-waiting" title="Kirim kode ini ke pasanganmu">
              <InviteCard
                code={space.inviteCode}
                path={`/couple?join=${space.inviteCode}`}
                primary
                shareText={`Gabung ke Ruang Pasangan "${space.name}" di UangKU pakai kode ${space.inviteCode}.`}
                testIdPrefix="couple"
              />
            </Panel>
          )}
          <Summary month={month} space={space} userId={userId} />
          {partner ? (
            <>
              {toCheck.length > 0 ? (
                <Panel
                  className="bg-plum"
                  testId="couple-pending-confirmations-banner"
                  title="Perlu kamu cek"
                >
                  <DebtList debts={toCheck} />
                </Panel>
              ) : null}
              <div className="grid grid-cols-2 gap-3">
                <button
                  className="btn btn-primary px-2 leading-tight"
                  data-testid="couple-add-patungan-btn"
                  onClick={() =>
                    openTransactionModal({
                      type: "EXPENSE",
                      coupleMode: "TALANGI",
                      coupleSpaceId: space.id,
                      enablePatungan: true,
                    })
                  }
                  type="button"
                >
                  Catat patungan
                </button>
                <button
                  className="btn btn-mint px-2 leading-tight"
                  data-testid="couple-add-each-pays-btn"
                  onClick={() =>
                    openTransactionModal({
                      type: "EXPENSE",
                      coupleMode: "EACH_PAYS",
                      coupleSpaceId: space.id,
                    })
                  }
                  type="button"
                >
                  Bayar sendiri-sendiri
                </button>
              </div>
              {otherDebts.length > 0 ? (
                <Panel testId="couple-obligations" title="Belum lunas">
                  <DebtList debts={otherDebts} />
                </Panel>
              ) : null}
            </>
          ) : null}
        </div>
        <div className="grid grid-cols-1 gap-5 lg:row-span-2">
          {partner ? (
            <Panel testId="couple-comparison" title="Siapa bayar berapa?">
              <CoupleComparison
                currentUserId={userId}
                members={space.members}
                summary={space.summary}
              />
            </Panel>
          ) : null}
          <SharedWallets userId={userId} wallets={space.wallets} />
        </div>
        <SharedTransactions
          key={month}
          transactions={space.transactions}
          userId={userId}
        />
      </div>

      {sheet === "settings" ? (
        <SpaceSheet
          onClose={() => setSheet(null)}
          onExport={() => setSheet("export")}
          space={space}
        />
      ) : null}
      {sheet === "export" ? (
        <Suspense fallback={null}>
          <ExportModal
            defaultDataScope="couple"
            defaultMonth={month}
            hasActiveCouple
            onClose={() => setSheet(null)}
            open
          />
        </Suspense>
      ) : null}
    </div>
  );
}

/** Uang bersama, pengeluaran bulan ini, dan selisih hutang berdua. */
function Summary({
  month,
  space,
  userId,
}: {
  month: string;
  space: CoupleSpaceDetail;
  userId: string;
}) {
  const { netDebt, totalSharedBalance, totalSharedExpense } = space.summary;
  const partner = space.members.find((member) => member.userId !== userId);
  const iOwe = netDebt.debtorUserId === userId;
  const isEven = netDebt.netAmount === 0;

  return (
    <section className="sticker-card bg-plum grid gap-4 rounded-3xl p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-soft">Uang bersama</p>
          <p
            className="font-display text-kuning text-3xl font-semibold wrap-anywhere"
            data-testid="couple-total-shared-balance"
          >
            <Balance value={totalSharedBalance} />
          </p>
          <p className="text-soft flex flex-wrap gap-x-1.5">
            Keluar {formatMonthLabel(month)}{" "}
            <span
              className="text-cream font-bold tabular-nums"
              data-testid="couple-total-shared-expense"
            >
              {formatIDR(totalSharedExpense)}
            </span>
          </p>
        </div>
        <CoupleHeartsSticker className="h-16 w-20 shrink-0" />
      </div>
      {partner ? (
        <p
          className={`border-ink text-ink flex flex-wrap gap-x-1.5 rounded-2xl border-2 px-4 py-3 font-bold ${iOwe ? "bg-lavender" : "bg-mint"}`}
          data-testid="couple-net-debt-text"
        >
          {isEven ? (
            "Kalian impas"
          ) : (
            <>
              <span className="wrap-anywhere">
                {iOwe
                  ? `Kamu perlu bayar ${partner.user.name}`
                  : `${partner.user.name} perlu bayar kamu`}{" "}
              </span>
              <span className="tabular-nums">
                {formatIDR(netDebt.netAmount)}
              </span>
            </>
          )}
        </p>
      ) : null}
    </section>
  );
}

function SharedWallets({
  userId,
  wallets,
}: {
  userId: string;
  wallets: readonly WalletItem[];
}) {
  return (
    <Panel
      action={
        <Link className="text-link" href="/wallets">
          Atur
        </Link>
      }
      testId="couple-wallets"
      title="Dompet yang dibagikan"
    >
      <ul className="grid gap-1">
        {wallets.map((wallet) => (
          <li className="flex min-h-14 items-center gap-3" key={wallet.id}>
            <WalletIcon icon={wallet.icon} type={wallet.type} />
            <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3">
              <span className="min-w-0">
                <span className="text-cream block text-[15px] font-bold wrap-anywhere">
                  {wallet.name}
                </span>
                <span className="text-muted block text-sm wrap-anywhere">
                  {wallet.type === "SHARED"
                    ? "Milik kalian berdua"
                    : `${getWalletTypeInfo(wallet.type).label}, dibagikan ${wallet.userId === userId ? "kamu" : (wallet.user?.name ?? "pasangan")}`}
                </span>
              </span>
              <span className="text-[15px] font-bold">
                <Balance value={wallet.balance} />
              </span>
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function describeShared(tx: TransactionItem, userId: string): string {
  const day = formatDayLabel(tx.date);
  if (tx.debtStatus === "SETTLED") {
    return `${day}, sudah lunas`;
  }
  const recorder =
    tx.userId === userId ? "kamu" : (tx.user?.name ?? "pasangan");
  if (tx.splitMode === "EACH_PAYS") {
    return `${day}, bayar sendiri-sendiri, dicatat ${recorder}`;
  }
  const verb = tx.type === "EXPENSE" ? "dibayar" : "dicatat";
  return [`${day}, ${verb} ${recorder}`, tx.wallet?.name]
    .filter(Boolean)
    .join(", ");
}

/** Catatan bulan ini. Hutang yang belum lunas tidak diulang karena sudah ada di atasnya. */
function SharedTransactions({
  transactions,
  userId,
}: {
  transactions: readonly TransactionItem[];
  userId: string;
}) {
  const [showAll, setShowAll] = useState(false);
  const items = transactions.filter(
    (tx) => tx.debtStatus === null || tx.debtStatus === "SETTLED"
  );
  const visible = showAll ? items : items.slice(0, FIRST_TRANSACTIONS);

  return (
    <section data-testid="couple-transactions">
      <h2 className="font-display text-cream mb-2 text-lg font-semibold">
        Catatan berdua
      </h2>
      {items.length === 0 ? (
        <EmptyState title="Belum ada catatan">
          Patungan dan isi Dompet Bersama bulan ini muncul di sini.
        </EmptyState>
      ) : (
        <ul>
          {visible.map((tx) => (
            <TransactionRow
              key={tx.id}
              note={describeShared(tx, userId)}
              tx={tx}
            />
          ))}
        </ul>
      )}
      {visible.length < items.length ? (
        <button
          className="btn mt-3 w-full"
          data-testid="couple-show-all-btn"
          onClick={() => setShowAll(true)}
          type="button"
        >
          Lihat semua ({items.length})
        </button>
      ) : null}
    </section>
  );
}

export default function CouplePage() {
  return (
    <Suspense fallback={<Loading height={360} />}>
      <CoupleContent />
    </Suspense>
  );
}
