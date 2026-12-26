"use client";

import { Archive, CheckCircle2 } from "lucide-react";
import { formatIDR } from "@/lib/accounting";
import { formatDateID } from "./api";
import { DebtStatusBadge, TransactionTypeBadge } from "./stickers";
import type { CoupleSpaceDetail, TransactionItem } from "./types";

interface CoupleArchiveSectionProps {
  archivedSpaces: readonly CoupleSpaceDetail[];
  currentUserId: string;
  onSettleArchivedDebt: (tx: TransactionItem) => void;
}

export function CoupleArchiveSection({
  archivedSpaces,
  currentUserId,
  onSettleArchivedDebt,
}: CoupleArchiveSectionProps) {
  if (archivedSpaces.length === 0) {
    return null;
  }

  return (
    <section className="space-y-4 pt-4" data-testid="couple-archive-section">
      <div className="flex items-center gap-2.5">
        <span className="sticker-card-sm flex h-9 w-9 items-center justify-center rounded-xl bg-[#A78BFA] text-[#111111]">
          <Archive className="h-4 w-4" />
        </span>
        <div>
          <h2 className="font-display text-2xl font-bold text-[#FAF8F4]">
            Arsip Ruang Pasangan
          </h2>
          <p className="text-xs text-[#A8A4B3]">
            Riwayat tersimpan baca-saja. Sisa Hutang atau Piutang yang belum
            lunas tetap dapat dilunasi manual.
          </p>
        </div>
      </div>

      <div className="space-y-4">
        {archivedSpaces.map((space) => {
          const myUnsettled = space.unsettledObligations.filter(
            (tx) => tx.userId === currentUserId && tx.debtStatus !== "SETTLED"
          );

          return (
            <div
              className="sticker-card rounded-3xl bg-[#222226] p-5"
              data-testid={`archived-space-${space.id}`}
              key={space.id}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-xl font-bold text-[#FAF8F4]">
                      {space.name}
                    </h3>
                    <span className="rounded-full border-2 border-[#111111] bg-[#A8A4B3] px-2.5 py-0.5 text-[11px] font-extrabold text-[#111111]">
                      Arsip (Baca-Saja)
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#A8A4B3]">
                    {space.archivedAt
                      ? `Diarsipkan pada ${formatDateID(space.archivedAt)}`
                      : "Riwayat Ruang Pasangan"}
                  </p>
                </div>

                <div className="flex flex-wrap gap-3 text-xs">
                  <div className="rounded-xl border-2 border-[#111111] bg-[#161618] px-3 py-1.5">
                    <span className="block text-[10px] text-[#A8A4B3]">
                      Total Pengeluaran Bersama
                    </span>
                    <span className="font-bold text-[#E85D26] tabular-nums">
                      {formatIDR(space.summary.totalSharedExpense)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Remaining unsettled debts in archived space */}
              {myUnsettled.length > 0 && (
                <div className="mt-4 space-y-2">
                  <p className="text-xs font-bold text-[#FFD54F]">
                    Sisa Hutang & Piutang Belum Lunas (Pelunasan Manual)
                  </p>
                  {myUnsettled.map((tx) => (
                    <div
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#111111] bg-[#161618] px-4 py-3"
                      key={tx.id}
                    >
                      <div>
                        <p className="text-sm font-bold text-[#FAF8F4]">
                          {tx.description}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <TransactionTypeBadge type={tx.type} />
                          <DebtStatusBadge status={tx.debtStatus} />
                          <span className="text-xs text-[#A8A4B3]">
                            ·{" "}
                            {tx.counterpartyUser?.name ??
                              tx.counterpartyName ??
                              "Pasangan"}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-display text-base font-bold text-[#FFD54F] tabular-nums">
                          {formatIDR(tx.amount)}
                        </span>
                        <button
                          className="sticker-btn inline-flex items-center gap-1 rounded-full bg-[#8AE8A8] px-3.5 py-1.5 text-xs font-extrabold text-[#111111]"
                          data-testid={`archive-settle-btn-${tx.id}`}
                          onClick={() => onSettleArchivedDebt(tx)}
                          type="button"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Tandai Lunas
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Read-only transactions preview */}
              {space.transactions.length > 0 && (
                <div className="mt-4 space-y-2">
                  <p className="text-xs font-bold text-[#A8A4B3]">
                    Riwayat Transaksi Bersama ({space.transactions.length})
                  </p>
                  <ul className="space-y-1.5">
                    {space.transactions.slice(0, 5).map((tx) => (
                      <li
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#161618] px-3.5 py-2 text-xs"
                        key={tx.id}
                      >
                        <span className="truncate font-semibold text-[#FAF8F4]">
                          {tx.description}{" "}
                          <span className="text-[#A8A4B3]">
                            ({formatDateID(tx.date)})
                          </span>
                        </span>
                        <span className="shrink-0 font-bold text-[#D0CCDC] tabular-nums">
                          {formatIDR(tx.amount)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
