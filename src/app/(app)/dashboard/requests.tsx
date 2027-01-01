"use client";

import { BellRing, ChevronRight, UserPlus } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Balance } from "@/components/uangku/layout-parts";
import { useUangkuShell } from "@/components/uangku/shell-context";
import { getCounterpartyName } from "@/components/uangku/transaction-row";
import type { TransactionItem } from "@/components/uangku/types";

/** Permintaan orang lain yang menunggu jawabanmu, juga saat Mode Pasangan mati. */
export function Requests({
  toConfirm,
}: {
  toConfirm: readonly TransactionItem[];
}) {
  const { openSettle, pendingFriendRequestsCount } = useUangkuShell();
  if (toConfirm.length === 0 && pendingFriendRequestsCount === 0) {
    return null;
  }
  return (
    <ul className="grid gap-3 md:grid-cols-2" data-testid="dashboard-requests">
      {toConfirm.map((tx) => (
        <li key={tx.id}>
          <button
            className="w-full rounded-[20px] text-left"
            data-testid={`request-confirm-${tx.id}`}
            onClick={() => openSettle(tx, "CONFIRM")}
            type="button"
          >
            <RequestRow
              icon={<BellRing className="h-5 w-5" />}
              title={`${getCounterpartyName(tx) ?? "Seseorang"} bilang sudah bayar`}
            >
              Cek <Balance value={tx.amount} /> untuk {tx.description}
            </RequestRow>
          </button>
        </li>
      ))}
      {pendingFriendRequestsCount > 0 ? (
        <li>
          <Link
            className="block rounded-[20px]"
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
