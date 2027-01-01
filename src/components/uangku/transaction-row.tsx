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
  tx,
}: {
  /** Ikut tombol mata di Beranda. */
  hideAmount?: boolean;
  /** Pengganti keterangan di bawah judul, untuk halaman yang butuh isi lain. */
  note?: string;
  /** Tampilkan harinya, untuk daftar yang tidak dikelompokkan per hari. */
  showDate?: boolean;
  tx: TransactionItem;
}) {
  const { openTransactionDetail } = useUangkuShell();
  const unsettled = tx.debtStatus && tx.debtStatus !== "SETTLED";
  const isShared = tx.isCoupleShared || (tx.splitMode ?? "NONE") !== "NONE";

  return (
    <li>
      <button
        className="hover:bg-card flex min-h-14 w-full items-center gap-3.5 rounded-2xl py-2 text-left"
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
          className={`shrink-0 text-[15px] font-bold tabular-nums ${tx.type === "INCOME" ? "text-mint" : "text-cream"}`}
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
    <div className="grid grid-cols-1 gap-5" data-testid={testId}>
      {[...days].map(([day, items]) => (
        <section key={day}>
          <h2 className="text-soft mb-1 text-sm font-semibold">
            {formatDayLabel(day)}
          </h2>
          <ul>
            {items.map((tx) => (
              <TransactionRow key={tx.id} tx={tx} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
