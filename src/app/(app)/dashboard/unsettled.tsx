"use client";

import { BellRing, ChevronRight, UserPlus } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { useState } from "react";
import { Balance } from "@/components/uangku/layout-parts";
import { getSettleAction } from "@/components/uangku/settlement";
import { useUangkuShell } from "@/components/uangku/shell-context";
import { getCounterpartyName } from "@/components/uangku/transaction-row";
import type { TransactionItem } from "@/components/uangku/types";
import { formatDateID } from "@/lib/dates";

const VISIBLE_DEBTS = 3;

/**
 * Memisahkan pelunasan yang menunggu konfirmasimu dari hutang piutang lainnya.
 * Tidak bergantung pada Mode Pasangan karena menyangkut uang orang lain.
 */
export function useUnsettled(transactions: readonly TransactionItem[]) {
  const { activeCoupleSpace, user } = useUangkuShell();
  const items = transactions.map((tx) => ({
    action: getSettleAction(tx, user?.id ?? "", activeCoupleSpace?.id ?? null),
    tx,
  }));
  return {
    debts: items.filter(({ action }) => action?.mode !== "CONFIRM"),
    toConfirm: items.filter(({ action }) => action?.mode === "CONFIRM"),
  };
}

type UnsettledItem = ReturnType<typeof useUnsettled>["debts"][number];

function getName(tx: TransactionItem): string {
  return getCounterpartyName(tx) ?? "Seseorang";
}

/** Permintaan orang lain yang menunggu jawabanmu. */
export function Requests({ items }: { items: readonly UnsettledItem[] }) {
  const { openSettle, pendingFriendRequestsCount } = useUangkuShell();
  if (items.length === 0 && pendingFriendRequestsCount === 0) {
    return null;
  }
  return (
    <ul className="grid gap-3 md:grid-cols-2" data-testid="dashboard-requests">
      {items.map(({ tx }) => (
        <li key={tx.id}>
          <button
            className="t-focus w-full rounded-[20px] text-left"
            data-testid={`request-confirm-${tx.id}`}
            onClick={() => openSettle(tx, "CONFIRM")}
            type="button"
          >
            <RequestRow
              icon={<BellRing className="h-5 w-5" />}
              title={`${getName(tx)} bilang sudah bayar`}
            >
              Cek{" "}
              <span className="whitespace-nowrap">
                <Balance value={tx.amount} />
              </span>{" "}
              untuk {tx.description}
            </RequestRow>
          </button>
        </li>
      ))}
      {pendingFriendRequestsCount > 0 ? (
        <li>
          <Link
            className="t-focus block rounded-[20px]"
            data-testid="request-friends"
            href="/friends"
          >
            <RequestRow
              icon={<UserPlus className="h-5 w-5" />}
              title={`${pendingFriendRequestsCount} permintaan pertemanan`}
            >
              Terima atau tolak
            </RequestRow>
          </Link>
        </li>
      ) : null}
    </ul>
  );
}

function RequestRow({
  children,
  icon,
  title,
}: {
  children: ReactNode;
  icon: ReactNode;
  title: string;
}) {
  return (
    <span className="bg-raised flex h-full items-center gap-3.5 rounded-[20px] p-3.5">
      <span
        aria-hidden="true"
        className="bg-mint text-ink flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px]"
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1 break-words">
        <span className="text-cream block text-[15px] font-bold">{title}</span>
        <span className="text-soft block text-sm">{children}</span>
      </span>
      <ChevronRight
        aria-hidden="true"
        className="text-muted h-5 w-5 shrink-0"
      />
    </span>
  );
}

function describeDebt(tx: TransactionItem): string {
  const name = getName(tx);
  if (tx.type === "RECEIVABLE") {
    return `${name} belum bayar`;
  }
  return tx.debtStatus === "PENDING_CONFIRMATION"
    ? `Menunggu ${name} mengecek`
    : `Kamu perlu bayar ${name}`;
}

/** Siapa belum bayar siapa, dengan tombol pelunasan langsung. */
export function DebtList({ items }: { items: readonly UnsettledItem[] }) {
  const { openSettle, openTransactionDetail } = useUangkuShell();
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? items : items.slice(0, VISIBLE_DEBTS);
  return (
    <>
      <ul className="divide-line divide-y">
        {visible.map(({ action, tx }) => (
          <li
            className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 last:pb-0"
            data-testid={`debt-${tx.id}`}
            key={tx.id}
          >
            <button
              className="t-focus min-h-11 min-w-36 flex-1 rounded-lg text-left break-words"
              data-testid={`debt-detail-${tx.id}`}
              onClick={() => openTransactionDetail(tx)}
              type="button"
            >
              <span className="text-cream block text-[15px] font-bold">
                {describeDebt(tx)}{" "}
                <span className="whitespace-nowrap">
                  <Balance value={tx.amount} />
                </span>
              </span>
              <span className="text-muted block text-sm">
                {tx.description}, {formatDateID(tx.date)}
              </span>
            </button>
            {action ? (
              <button
                className="btn btn-mint min-h-11"
                data-testid={`settle-btn-${tx.id}`}
                onClick={() => openSettle(tx, action.mode)}
                type="button"
              >
                {action.label}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {items.length > visible.length ? (
        <button
          className="text-link"
          data-testid="debts-show-all-btn"
          onClick={() => setShowAll(true)}
          type="button"
        >
          Lihat {items.length - visible.length} lainnya
        </button>
      ) : null}
    </>
  );
}
