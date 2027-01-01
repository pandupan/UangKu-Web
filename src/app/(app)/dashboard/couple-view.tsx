"use client";

import { HeartHandshake } from "lucide-react";
import { DebtList, isWaitingForMe } from "@/components/uangku/debt-list";
import { Balance, MenuLink, Panel } from "@/components/uangku/layout-parts";
import type { ActiveCoupleContextInfo } from "@/components/uangku/shell-context";
import { useUangkuShell } from "@/components/uangku/shell-context";
import { CoupleHeartsSticker } from "@/components/uangku/stickers";
import type { DashboardResponse } from "@/components/uangku/types";
import { formatMonthLabel } from "@/lib/dates";
import { FitAmount } from "./fit-amount";

const AMOUNT_REGEX = /Rp [\d.]+/u;

/** Ringkasan uang berdua di Beranda. Rinciannya ada di halaman Ruang Pasangan. */
export function CoupleView({
  data,
  space,
}: {
  data: DashboardResponse;
  space: ActiveCoupleContextInfo;
}) {
  const { balanceHidden, openTransactionModal } = useUangkuShell();
  const debts = data.unsettledTransactions.filter(
    (tx) => tx.coupleSpaceId === space.id && !isWaitingForMe(tx)
  );
  const {
    netDebtText = "",
    totalSharedBalance,
    totalSharedExpense,
  } = data.couple;
  const netDebt = balanceHidden
    ? netDebtText.replace(AMOUNT_REGEX, "Rp ••••••")
    : netDebtText;

  return (
    <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 md:gap-5">
      <div className="grid grid-cols-1 gap-4">
        <section
          className="sticker-card bg-plum rounded-3xl p-5"
          data-testid="couple-summary-card"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-soft text-[15px] font-semibold">
                Uang bersama
              </h2>
              <p
                className="font-display text-kuning font-semibold [--max:1.875rem] md:[--max:2.25rem]"
                data-testid="couple-shared-balance"
              >
                <FitAmount value={totalSharedBalance} />
              </p>
              <p className="text-soft" data-testid="couple-shared-expense">
                Keluar {formatMonthLabel(data.month)}{" "}
                <span className="whitespace-nowrap">
                  <Balance value={totalSharedExpense} />
                </span>
              </p>
            </div>
            <CoupleHeartsSticker className="h-16 w-20 shrink-0" />
          </div>
          <p
            className="bg-mint text-ink mt-4 rounded-2xl px-4 py-3 font-bold break-words"
            data-testid="couple-net-debt"
          >
            {netDebt}
          </p>
        </section>

        {space.partnerId ? (
          <div className="grid grid-cols-2 gap-3">
            <button
              className="btn btn-primary"
              data-testid="couple-add-patungan-btn"
              onClick={() =>
                openTransactionModal({
                  coupleMode: "TALANGI",
                  coupleSpaceId: space.id,
                  enablePatungan: true,
                  type: "EXPENSE",
                })
              }
              type="button"
            >
              Catat patungan
            </button>
            <button
              className="btn btn-mint"
              data-testid="couple-add-each-pays-btn"
              onClick={() =>
                openTransactionModal({
                  coupleMode: "EACH_PAYS",
                  coupleSpaceId: space.id,
                  type: "EXPENSE",
                })
              }
              type="button"
            >
              Bayar sendiri-sendiri
            </button>
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-4">
        <Panel testId="couple-unsettled" title="Belum lunas">
          {debts.length > 0 ? (
            <DebtList debts={debts} limit={3} />
          ) : (
            <p className="text-muted">Semua sudah lunas.</p>
          )}
        </Panel>
        <div className="panel py-1.5">
          <MenuLink
            description={
              space.partnerId
                ? "Siapa bayar berapa, dompet, dan catatan berdua"
                : "Pasanganmu belum bergabung. Kirim kodenya dari sini."
            }
            href="/couple"
            icon={<HeartHandshake className="h-5.5 w-5.5" />}
            testId="dashboard-open-couple-link"
            title={`Buka ${space.name}`}
          />
        </div>
      </div>
    </div>
  );
}
