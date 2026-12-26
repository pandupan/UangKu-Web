"use client";

import { formatIDR, formatIDRCompact } from "@/lib/accounting";
import type {
  CoupleMemberItem,
  DailyTrendItem,
  SpendingByCategoryItem,
} from "./types";

export function DailyCashflowBarChart({
  data,
}: {
  data: readonly DailyTrendItem[];
}) {
  const nonEmpty = data.filter((item) => item.income > 0 || item.expense > 0);
  const visible = (
    nonEmpty.length > 0 ? data.slice(-14) : data.slice(-7)
  ).slice(-14);

  if (visible.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-2xl border-2 border-dashed border-[#46445A] bg-[#19182D] p-6 text-center text-sm text-[#A8A4B3]">
        Belum ada data arus kas pada bulan ini.
      </div>
    );
  }

  const maxValue = Math.max(
    1,
    ...visible.flatMap((d) => [d.income, d.expense])
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#D0CCDC]">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm border-2 border-[#111111] bg-[#8AE8A8]" />
            Pemasukan
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm border-2 border-[#111111] bg-[#E85D26]" />
            Pengeluaran
          </span>
        </div>
        <span className="font-mono-code text-[11px] text-[#A8A4B3]">
          Maks {formatIDRCompact(maxValue)}
        </span>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="flex h-48 min-w-[320px] items-end gap-2 rounded-2xl border-2 border-[#111111] bg-[#161618] p-4">
          {visible.map((point) => {
            const incomePct = Math.round((point.income / maxValue) * 100);
            const expensePct = Math.round((point.expense / maxValue) * 100);
            const dayLabel = point.date.slice(-2);

            return (
              <div
                className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5"
                key={point.date}
                title={`${point.date} · Masuk ${formatIDR(point.income)} · Keluar ${formatIDR(point.expense)}`}
              >
                <div className="flex h-full w-full items-end justify-center gap-1">
                  <div
                    className="w-full max-w-[14px] rounded-t-md border-2 border-[#111111] bg-[#8AE8A8] transition-all group-hover:brightness-110"
                    style={{
                      height:
                        point.income > 0 ? `${Math.max(8, incomePct)}%` : "3px",
                      opacity: point.income > 0 ? 1 : 0.2,
                    }}
                  />
                  <div
                    className="w-full max-w-[14px] rounded-t-md border-2 border-[#111111] bg-[#E85D26] transition-all group-hover:brightness-110"
                    style={{
                      height:
                        point.expense > 0
                          ? `${Math.max(8, expensePct)}%`
                          : "3px",
                      opacity: point.expense > 0 ? 1 : 0.2,
                    }}
                  />
                </div>
                <span className="font-mono-code text-[10px] font-medium text-[#A8A4B3]">
                  {dayLabel}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function CategorySpendingDonut({
  items,
}: {
  items: readonly SpendingByCategoryItem[];
}) {
  const validItems = items.filter((item) => item.amount > 0);
  const total = validItems.reduce((sum, item) => sum + item.amount, 0);

  if (validItems.length === 0 || total <= 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-2xl border-2 border-dashed border-[#46445A] bg-[#19182D] p-6 text-center text-sm text-[#A8A4B3]">
        Belum ada pengeluaran tercatat bulan ini.
      </div>
    );
  }

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  let cumulativeOffset = 0;

  return (
    <div className="grid grid-cols-1 items-center gap-5 sm:grid-cols-[160px_1fr]">
      <div className="relative mx-auto flex h-40 w-40 items-center justify-center">
        <svg
          aria-label="Diagram pengeluaran per kategori"
          className="h-40 w-40 -rotate-90"
          role="img"
          viewBox="0 0 150 150"
        >
          <circle
            cx="75"
            cy="75"
            fill="none"
            r={radius}
            stroke="#111111"
            strokeWidth="26"
          />
          {validItems.map((item) => {
            const fraction = item.amount / total;
            const dashLength = fraction * circumference;
            const dashOffset = -cumulativeOffset;
            cumulativeOffset += dashLength;
            return (
              <circle
                cx="75"
                cy="75"
                fill="none"
                key={item.categoryId ?? item.name}
                r={radius}
                stroke={item.color || "#FFD54F"}
                strokeDasharray={`${Math.max(2, dashLength - 2)} ${circumference}`}
                strokeDashoffset={dashOffset}
                strokeWidth="20"
              />
            );
          })}
          <circle
            cx="75"
            cy="75"
            fill="#161618"
            r="43"
            stroke="#111111"
            strokeWidth="3"
          />
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[10px] font-bold tracking-wider text-[#A8A4B3] uppercase">
            Total
          </span>
          <span className="font-display text-sm font-bold text-[#FAF8F4] tabular-nums">
            {formatIDRCompact(total)}
          </span>
        </div>
      </div>

      <ul className="space-y-2.5">
        {validItems.slice(0, 6).map((item) => {
          const pct = Math.round((item.amount / total) * 100);
          return (
            <li
              className="flex items-center justify-between gap-3 rounded-xl border-2 border-[#111111] bg-[#161618] px-3 py-2 text-xs"
              key={item.categoryId ?? item.name}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-3.5 w-3.5 shrink-0 rounded-full border-2 border-[#111111]"
                  style={{ backgroundColor: item.color || "#FFD54F" }}
                />
                <span className="truncate font-semibold text-[#FAF8F4]">
                  {item.name}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="font-bold text-[#FAF8F4] tabular-nums">
                  {formatIDR(item.amount)}
                </span>
                <span className="font-mono-code rounded-full bg-[#2A2A32] px-1.5 py-0.5 text-[10px] text-[#FFD54F]">
                  {pct}%
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function CoupleComparisonBars({
  members,
  paidByMember,
  effectiveShareByMember,
}: {
  effectiveShareByMember: Record<string, number>;
  members: readonly CoupleMemberItem[];
  paidByMember: Record<string, number>;
}) {
  const maxVal = Math.max(
    1,
    ...members.flatMap((m) => [
      paidByMember[m.userId] ?? 0,
      effectiveShareByMember[m.userId] ?? 0,
    ])
  );

  return (
    <div className="space-y-4">
      {members.map((member, idx) => {
        const paid = paidByMember[member.userId] ?? 0;
        const share = effectiveShareByMember[member.userId] ?? 0;
        const paidPct = Math.round((paid / maxVal) * 100);
        const sharePct = Math.round((share / maxVal) * 100);
        const accentColor = idx === 0 ? "#FFD54F" : "#8AE8A8";

        return (
          <div
            className="rounded-2xl border-2 border-[#111111] bg-[#161618] p-4"
            key={member.userId}
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className="inline-block h-3.5 w-3.5 rounded-full border-2 border-[#111111]"
                  style={{ backgroundColor: accentColor }}
                />
                <span className="font-display text-base font-bold text-[#FAF8F4]">
                  {member.user.name}
                </span>
              </div>
              <span className="font-mono-code text-xs text-[#A8A4B3]">
                {member.role === "OWNER" ? "Pembuat Ruang" : "Pasangan"}
              </span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <div className="mb-1 flex justify-between">
                  <span className="text-[#A8A4B3]">Total Dibayarkan</span>
                  <span className="font-bold text-[#FAF8F4] tabular-nums">
                    {formatIDR(paid)}
                  </span>
                </div>
                <div className="h-3 overflow-hidden rounded-full border-2 border-[#111111] bg-[#2A2A34]">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${paid > 0 ? Math.max(6, paidPct) : 0}%`,
                      backgroundColor: accentColor,
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex justify-between">
                  <span className="text-[#A8A4B3]">Porsi Beban Efektif</span>
                  <span className="font-bold text-[#C4B5FD] tabular-nums">
                    {formatIDR(share)}
                  </span>
                </div>
                <div className="h-3 overflow-hidden rounded-full border-2 border-[#111111] bg-[#2A2A34]">
                  <div
                    className="h-full rounded-full bg-[#A78BFA] transition-all duration-300"
                    style={{
                      width: `${share > 0 ? Math.max(6, sharePct) : 0}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
