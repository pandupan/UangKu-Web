"use client";

import { formatIDR } from "@/lib/accounting";
import { formatDayLabel } from "@/lib/dates";
import { getSettleAction } from "./settlement";
import { useUangkuShell } from "./shell-context";
import { getCounterpartyName } from "./transaction-row";
import type { TransactionItem } from "./types";

const SHORT_ACTION = {
  CONFIRM: "Cek",
  MARK_PAID: "Bayar",
  SETTLE_EXTERNAL: "Lunasi",
} as const;

function describeDebt(tx: TransactionItem): string {
  const name = getCounterpartyName(tx) ?? "Dia";
  if (tx.debtStatus === "PENDING_CONFIRMATION") {
    return tx.type === "RECEIVABLE"
      ? `${name} bilang sudah bayar`
      : `menunggu ${name} mengecek`;
  }
  return tx.type === "RECEIVABLE"
    ? `${name} perlu bayar kamu`
    : `kamu perlu bayar ${name}`;
}

/** Pelunasan yang menunggu dicek pengguna ini. */
export function isWaitingForMe(tx: TransactionItem): boolean {
  return tx.type === "RECEIVABLE" && tx.debtStatus === "PENDING_CONFIRMATION";
}

/** Hutang dan piutang yang belum lunas. Barisnya membuka rincian, tombolnya langsung melunasi. */
export function DebtList({
  debts,
  onLeave,
}: {
  debts: readonly TransactionItem[];
  /** Dipanggil sebelum lembar lain dibuka, untuk menutup lembar yang memuat daftar ini. */
  onLeave?: () => void;
}) {
  const { activeCoupleSpace, openSettle, openTransactionDetail, user } =
    useUangkuShell();

  return (
    <ul>
      {debts.map((tx) => {
        const action = getSettleAction(
          tx,
          user?.id ?? "",
          activeCoupleSpace?.id ?? null
        );
        return (
          <li
            className="flex flex-wrap items-center gap-x-3 pb-1.5"
            data-testid={`debt-row-${tx.id}`}
            key={tx.id}
          >
            <button
              className="min-h-14 min-w-0 flex-[1_1_9rem] py-1.5 text-left"
              data-testid={`debt-open-${tx.id}`}
              onClick={() => {
                onLeave?.();
                openTransactionDetail(tx);
              }}
              type="button"
            >
              <span className="text-cream line-clamp-2 text-[15px] font-bold wrap-anywhere">
                {tx.description}
              </span>
              <span className="text-muted block text-sm wrap-anywhere">
                {formatDayLabel(tx.date)}, {describeDebt(tx)}
              </span>
            </button>
            <span className="ml-auto flex items-center gap-3">
              <span className="text-[15px] font-bold tabular-nums">
                {formatIDR(tx.amount)}
              </span>
              {action ? (
                <button
                  className="btn btn-mint min-h-11 px-4"
                  data-testid={`debt-settle-${tx.id}`}
                  onClick={() => {
                    onLeave?.();
                    openSettle(tx, action.mode);
                  }}
                  type="button"
                >
                  {SHORT_ACTION[action.mode]}
                  <span className="sr-only"> {tx.description}</span>
                </button>
              ) : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
