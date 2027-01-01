"use client";

import { formatIDR } from "@/lib/accounting";
import { formatDayLabel, toDateKey } from "@/lib/dates";
import { useUangkuShell } from "./shell-context";
import {
  DEBT_STATUS_META,
  DomainIcon,
  TRANSACTION_TYPE_META,
} from "./stickers";
import type { TransactionItem } from "./types";

export function getCounterpartyName(tx: TransactionItem): string | null {
  return tx.counterpartyUser?.name ?? tx.counterpartyName;
}

/** Nominal dengan tanda + atau -. Transfer, hutang, dan piutang tanpa tanda. */
export function formatSignedAmount(tx: TransactionItem): string {
  return `${TRANSACTION_TYPE_META[tx.type].sign}${formatIDR(tx.amount)}`;
}

function getIconName(tx: TransactionItem): string | undefined {
  if (tx.type === "TRANSFER") {
    return "transfer";
  }
  if (tx.type === "DEBT" || tx.type === "RECEIVABLE") {
    return "loan";
  }
  return tx.category?.icon;
}

export function TransactionIcon({ tx }: { tx: TransactionItem }) {
  return (
    <span
      aria-hidden="true"
      className="bg-raised flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px]"
      style={{ color: tx.category?.color ?? "var(--color-kuning)" }}
    >
      <DomainIcon className="h-5 w-5" name={getIconName(tx)} />
    </span>
  );
}

function describe(tx: TransactionItem, showDate: boolean): string {
  const wallets = [tx.wallet?.name, tx.targetWallet?.name]
    .filter(Boolean)
    .join(" ke ");
  return [
    showDate ? formatDayLabel(tx.date) : null,
    getCounterpartyName(tx),
    tx.category?.name,
    wallets,
  ]
    .filter(Boolean)
    .join(", ");
}

/** Satu catatan dalam daftar. Ditekan untuk melihat rincian dan semua aksinya. */
export function TransactionRow({
  hideAmount = false,
  note,
  showDate = false,
  surface = "canvas",
  tx,
}: {
  /** Ikut tombol mata di Beranda. */
  hideAmount?: boolean;
  /** Pengganti keterangan di bawah judul, untuk halaman yang butuh isi lain. */
  note?: string;
  /** Tampilkan harinya, untuk daftar yang tidak dikelompokkan per hari. */
  showDate?: boolean;
  /** Latar tempat baris berada, agar sorotan hover tetap terbaca di dalam kartu. */
  surface?: "canvas" | "card";
  tx: TransactionItem;
}) {
  const { openTransactionDetail } = useUangkuShell();
  const unsettled = tx.debtStatus && tx.debtStatus !== "SETTLED";
  const isShared = tx.isCoupleShared || (tx.splitMode ?? "NONE") !== "NONE";
  const inCard = surface === "card";

  return (
    <li className={inCard ? "py-1 first:pt-0 last:pb-0" : undefined}>
      <button
        className={`flex min-h-14 w-full items-center text-left transition-colors ${
          inCard
            ? "hover:bg-raised active:bg-raised/80 gap-3 rounded-xl px-2.5 py-2 sm:gap-3.5"
            : "hover:bg-card gap-3.5 rounded-2xl py-2"
        }`}
        data-testid={`transaction-row-${tx.id}`}
        onClick={() => openTransactionDetail(tx)}
        type="button"
      >
        <TransactionIcon tx={tx} />
        <span className="min-w-0 flex-1">
          <span className="text-cream line-clamp-2 text-[15px] font-bold break-words">
            {tx.description}
          </span>
          <span
            className={`text-muted block text-sm ${note ? "wrap-anywhere" : "truncate"}`}
          >
            {note ?? describe(tx, showDate)}
          </span>
          {unsettled ? (
            <span className="text-kuning block text-sm font-semibold">
              {DEBT_STATUS_META[tx.debtStatus ?? "UNPAID"].label}
            </span>
          ) : null}
          {isShared && !note ? (
            <span className="text-lavender-soft block text-sm">Berdua</span>
          ) : null}
        </span>
        <span
          className={`shrink-0 text-right text-[15px] font-bold whitespace-nowrap tabular-nums ${tx.type === "INCOME" ? "text-mint" : "text-cream"}`}
        >
          {hideAmount ? "Rp ••••••" : formatSignedAmount(tx)}
        </span>
      </button>
    </li>
  );
}

/** Daftar catatan yang dikelompokkan per hari, terbaru dulu. */
export function TransactionsByDay({
  testId,
  transactions,
}: {
  testId?: string;
  transactions: readonly TransactionItem[];
}) {
  // Bukan Map.groupBy: iPhone dengan iOS di bawah 17.4 belum mengenalnya.
  const days = new Map<string, TransactionItem[]>();
  for (const tx of transactions) {
    const day = toDateKey(tx.date);
    const items = days.get(day);
    if (items) {
      items.push(tx);
    } else {
      days.set(day, [tx]);
    }
  }
  return (
    <div className="grid grid-cols-1 gap-4" data-testid={testId}>
      {[...days].map(([day, items]) => (
        <section
          className="bg-card border-line/50 rounded-[20px] border p-2"
          key={day}
        >
          <div className="flex items-center justify-between gap-2 px-2.5 pt-2 pb-1.5">
            <h2 className="text-soft text-sm font-semibold">
              {formatDayLabel(day)}
            </h2>
            <span className="text-muted shrink-0 text-xs font-semibold tabular-nums">
              {items.length} catatan
            </span>
          </div>
          <ul className="divide-line/70 divide-y">
            {items.map((tx) => (
              <TransactionRow key={tx.id} surface="card" tx={tx} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
