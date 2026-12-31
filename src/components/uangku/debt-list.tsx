"use client";

import { useState } from "react";
import { formatDayLabel } from "@/lib/dates";
import { Balance } from "./layout-parts";
import { getSettleAction } from "./settlement";
import { useUangkuShell } from "./shell-context";
import { getCounterpartyName } from "./transaction-row";
import type { TransactionItem } from "./types";

/** Pelunasan yang menunggu dicek pengguna ini. */
export function isWaitingForMe(tx: TransactionItem): boolean {
  return tx.type === "RECEIVABLE" && tx.debtStatus === "PENDING_CONFIRMATION";
}

function describeDebt(tx: TransactionItem): string {
  const name = getCounterpartyName(tx) ?? "Seseorang";
  if (tx.debtStatus === "PENDING_CONFIRMATION") {
    return isWaitingForMe(tx)
      ? `${name} bilang sudah bayar`
      : `Menunggu ${name} mengecek`;
  }
  return tx.type === "RECEIVABLE"
    ? `${name} belum bayar`
    : `Kamu perlu bayar ${name}`;
}

/** Siapa belum bayar siapa. Barisnya membuka rincian, tombolnya langsung melunasi. */
export function DebtList({
  debts,
  limit = debts.length,
  onLeave,
}: {
  debts: readonly TransactionItem[];
  /** Sisanya baru terlihat setelah "Lihat lainnya" ditekan. */
  limit?: number;
  /** Dipanggil sebelum lembar lain dibuka, untuk menutup lembar yang memuat daftar ini. */
  onLeave?: () => void;
}) {
  const { activeCoupleSpace, openSettle, openTransactionDetail, user } =
    useUangkuShell();
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? debts : debts.slice(0, limit);
  const hiddenCount = debts.length - visible.length;

  return (
    <>
      <ul className="divide-line divide-y">
        {visible.map((tx) => {
          const action = getSettleAction(
            tx,
            user?.id ?? "",
            activeCoupleSpace?.id ?? null
          );
          return (
            <li
              className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 last:pb-0"
              data-testid={`debt-row-${tx.id}`}
              key={tx.id}
            >
              <button
                className="min-h-11 min-w-36 flex-1 rounded-lg text-left wrap-anywhere"
                data-testid={`debt-open-${tx.id}`}
                onClick={() => {
                  onLeave?.();
                  openTransactionDetail(tx);
                }}
                type="button"
              >
                <span className="text-cream block text-[15px] font-bold">
                  {describeDebt(tx)} <Balance value={tx.amount} />
                </span>
                <span className="text-muted line-clamp-2 text-sm">
                  {tx.description}, {formatDayLabel(tx.date)}
                </span>
              </button>
              {action ? (
                <button
                  className="btn btn-mint min-h-11"
                  data-testid={`debt-settle-${tx.id}`}
                  onClick={() => {
                    onLeave?.();
                    openSettle(tx, action.mode);
                  }}
                  type="button"
                >
                  {action.label}
                  <span className="sr-only"> untuk {tx.description}</span>
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {hiddenCount > 0 ? (
        <button
          className="text-link"
          data-testid="debts-show-all-btn"
          onClick={() => setShowAll(true)}
          type="button"
        >
          Lihat {hiddenCount} lainnya
        </button>
      ) : null}
    </>
  );
}
