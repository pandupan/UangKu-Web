"use client";

import type { KeyboardEvent } from "react";
import { useId, useMemo, useRef, useState } from "react";
import { formatIDR, formatIDRCompact } from "@/lib/accounting";
import { formatDateID } from "./api";
import type {
  CoupleMemberItem,
  DailyTrendItem,
  SpendingByCategoryItem,
} from "./types";

type CashflowTab = "cumulative" | "expense" | "table";

const CASHFLOW_TABS: readonly { id: CashflowTab; label: string }[] = [
  { id: "cumulative", label: "Arus Kas" },
  { id: "expense", label: "Pengeluaran" },
  { id: "table", label: "Tabel" },
];

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

interface CashflowPoint {
  cumulative: number;
  date: string;
  dayNumber: number;
  expense: number;
  hasActivity: boolean;
  income: number;
  net: number;
}

const ISO_DATE_RE = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})$/u;

interface ParsedDateParts {
  day: number;
  month: number;
  year: number;
}

function parseIsoDate(dateKey: string): ParsedDateParts | null {
  const match = ISO_DATE_RE.exec(dateKey);
  if (!match?.groups) {
    return null;
  }
  const year = Number.parseInt(match.groups.year ?? "", 10);
  const month = Number.parseInt(match.groups.month ?? "", 10);
  const day = Number.parseInt(match.groups.day ?? "", 10);
  if (
    !(Number.isFinite(year) && Number.isFinite(month) && Number.isFinite(day))
  ) {
    return null;
  }
  return { year, month, day };
}

function formatShortDayMonth(dateKey: string): string {
  const parsed = parseIsoDate(dateKey);
  if (!parsed) {
    return dateKey;
  }
  const monthLabel = SHORT_MONTHS[parsed.month - 1] ?? "";
  return monthLabel ? `${parsed.day} ${monthLabel}` : String(parsed.day);
}

function formatCompactValueOnly(amount: number): string {
  return formatIDRCompact(amount).replace("Rp ", "");
}

function resolveWindowBounds(
  minDay: number,
  endDay: number,
  daysInMonth: number
): { windowEnd: number; windowStart: number } {
  const span = endDay - minDay + 1;
  if (span > 14) {
    return { windowStart: minDay, windowEnd: endDay };
  }
  const desired = span <= 7 ? 7 : 14;
  const targetLen = Math.min(desired, daysInMonth);
  let windowEnd = Math.max(endDay, targetLen);
  const windowStart = Math.max(1, windowEnd - targetLen + 1);
  if (windowEnd - windowStart + 1 < targetLen) {
    windowEnd = Math.min(daysInMonth, windowStart + targetLen - 1);
  }
  return { windowStart, windowEnd };
}

function aggregateByDate(
  items: readonly DailyTrendItem[]
): Map<string, { expense: number; income: number }> {
  const byDate = new Map<string, { expense: number; income: number }>();
  for (const item of items) {
    const existing = byDate.get(item.date) ?? { income: 0, expense: 0 };
    byDate.set(item.date, {
      income: existing.income + item.income,
      expense: existing.expense + item.expense,
    });
  }
  return byDate;
}

function buildContinuousWindow(
  rawData: readonly DailyTrendItem[]
): CashflowPoint[] {
  const activeOnly = [...rawData]
    .sort((a, b) => a.date.localeCompare(b.date))
    .filter((item) => item.income > 0 || item.expense > 0);
  if (activeOnly.length === 0) {
    return [];
  }

  const byDate = aggregateByDate(activeOnly);
  const latest = parseIsoDate(activeOnly.at(-1)?.date ?? "");
  const earliest = parseIsoDate(activeOnly[0]?.date ?? "");

  if (!(latest && earliest)) {
    let running = 0;
    return activeOnly.map((item) => {
      const net = item.income - item.expense;
      running += net;
      return {
        date: item.date,
        dayNumber: Number.parseInt(item.date.slice(-2), 10) || 0,
        income: item.income,
        expense: item.expense,
        net,
        cumulative: running,
        hasActivity: true,
      };
    });
  }

  const sameMonth =
    earliest.year === latest.year && earliest.month === latest.month;
  const minDay = sameMonth ? earliest.day : 1;
  const daysInMonth = new Date(
    Date.UTC(latest.year, latest.month, 0)
  ).getUTCDate();
  const { windowStart, windowEnd } = resolveWindowBounds(
    minDay,
    latest.day,
    daysInMonth
  );

  const monthStr = String(latest.month).padStart(2, "0");
  let running = 0;
  const points: CashflowPoint[] = [];

  for (let day = windowStart; day <= windowEnd; day += 1) {
    const key = `${latest.year}-${monthStr}-${String(day).padStart(2, "0")}`;
    const entry = byDate.get(key);
    const income = entry?.income ?? 0;
    const expense = entry?.expense ?? 0;
    const net = income - expense;
    running += net;
    points.push({
      date: key,
      dayNumber: day,
      income,
      expense,
      net,
      cumulative: running,
      hasActivity: income > 0 || expense > 0,
    });
  }

  return points;
}

function getAxisLabelTone(isSelected: boolean, isActive: boolean): string {
  if (isSelected) {
    return "font-bold text-[#FFD54F]";
  }
  if (isActive) {
    return "font-semibold text-[#D8D4E3]";
  }
  return "text-[#8A8698]";
}

function shouldShowAxisLabel(idx: number, total: number): boolean {
  if (total <= 10) {
    return true;
  }
  if (idx === 0 || idx === total - 1) {
    return true;
  }
  if (total <= 16) {
    return idx % 2 === 0;
  }
  return idx % Math.ceil(total / 7) === 0;
}

function getMarkerColor(point: CashflowPoint): string {
  if (point.income > 0 && point.expense > 0) {
    return "#FFD54F";
  }
  if (point.income > 0) {
    return "#8AE8A8";
  }
  if (point.expense > 0) {
    return "#E85D26";
  }
  return "#525060";
}

function getSignedIDR(amount: number): string {
  if (amount > 0) {
    return `+${formatIDR(amount)}`;
  }
  return formatIDR(amount);
}

function CumulativeAreaPlot({
  points,
  selectedDate,
  onSelectDate,
}: {
  onSelectDate: (date: string) => void;
  points: readonly CashflowPoint[];
  selectedDate: string | null;
}) {
  const values = points.map((p) => p.cumulative);
  const rawMin = Math.min(0, ...values);
  const rawMax = Math.max(0, ...values);
  const rawRange = rawMax - rawMin || 1;

  const plotMax = rawMax > 0 ? Math.ceil(rawMax * 1.12) : 0;
  const plotMin = rawMin < 0 ? Math.floor(rawMin * 1.12) : 0;
  const safeRange = Math.max(1, plotMax - plotMin || rawRange);

  const toYPct = (val: number) =>
    Math.min(98, Math.max(2, ((plotMax - val) / safeRange) * 100));

  const toXPct = (idx: number) =>
    points.length <= 1 ? 50 : 4 + (idx / (points.length - 1)) * 92;

  const endingNet = points.at(-1)?.cumulative ?? 0;
  const lineColor = endingNet >= 0 ? "#FFD54F" : "#E85D26";
  const areaFill =
    endingNet >= 0 ? "rgba(255, 213, 79, 0.14)" : "rgba(232, 93, 38, 0.16)";

  const zeroYPct = toYPct(0);
  const midVal = Math.round((plotMax + plotMin) / 2);

  const lineCoords = points.map((p, idx) => ({
    x: toXPct(idx),
    y: toYPct(p.cumulative),
  }));

  const polylinePoints = lineCoords
    .map((pt) => `${pt.x.toFixed(2)},${pt.y.toFixed(2)}`)
    .join(" ");

  const firstX = lineCoords[0]?.x ?? 4;
  const lastX = lineCoords.at(-1)?.x ?? 96;
  const areaPoints = [
    `${firstX.toFixed(2)},${zeroYPct.toFixed(2)}`,
    ...lineCoords.map((pt) => `${pt.x.toFixed(2)},${pt.y.toFixed(2)}`),
    `${lastX.toFixed(2)},${zeroYPct.toFixed(2)}`,
  ].join(" ");

  const showSeparateZeroLine =
    plotMin < 0 && plotMax > 0 && zeroYPct > 12 && zeroYPct < 88;

  return (
    <div className="rounded-2xl border-2 border-[#111111] bg-[#161618] p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 text-[11px] font-semibold text-[#C8C3D6]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border border-[#111111] bg-[#8AE8A8]" />
            Masuk
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border border-[#111111] bg-[#E85D26]" />
            Keluar
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border border-[#111111] bg-[#FFD54F]" />
            Keduanya
          </span>
        </div>
        <span className="font-mono-code text-[10px] text-[#A8A4B3]">
          Saldo kumulatif periode
        </span>
      </div>

      <div className="flex gap-2">
        {/* Y-Axis Labels */}
        <div
          aria-hidden="true"
          className="font-mono-code flex h-48 w-14 shrink-0 flex-col justify-between py-0.5 text-end text-[10px] text-[#A8A4B3] tabular-nums sm:w-16"
        >
          <span className="truncate">{formatCompactValueOnly(plotMax)}</span>
          <span className="truncate">{formatCompactValueOnly(midVal)}</span>
          <span className="truncate">{formatCompactValueOnly(plotMin)}</span>
        </div>

        {/* Plot Canvas */}
        <div className="min-w-0 flex-1">
          <div className="relative h-48 w-full">
            <svg
              aria-hidden="true"
              className="h-full w-full overflow-visible"
              preserveAspectRatio="none"
              viewBox="0 0 100 100"
            >
              <line
                stroke="rgba(255,255,255,0.09)"
                strokeDasharray="2 2"
                strokeWidth="0.6"
                x1="0"
                x2="100"
                y1="2"
                y2="2"
              />
              <line
                stroke="rgba(255,255,255,0.09)"
                strokeDasharray="2 2"
                strokeWidth="0.6"
                x1="0"
                x2="100"
                y1="50"
                y2="50"
              />
              <line
                stroke="rgba(255,255,255,0.14)"
                strokeDasharray={showSeparateZeroLine ? "2 2" : undefined}
                strokeWidth="0.6"
                x1="0"
                x2="100"
                y1="98"
                y2="98"
              />
              {showSeparateZeroLine ? (
                <line
                  stroke="rgba(250,248,244,0.38)"
                  strokeDasharray="2.5 2"
                  strokeWidth="0.7"
                  x1="0"
                  x2="100"
                  y1={zeroYPct}
                  y2={zeroYPct}
                />
              ) : null}

              <polygon fill={areaFill} points={areaPoints} />
              <polyline
                fill="none"
                points={polylinePoints}
                stroke={lineColor}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.6"
                vectorEffect="non-scaling-stroke"
              />
            </svg>

            {/* Interactive HTML Marker Overlay (crisp circles, accessible 28px hit targets) */}
            {points.map((point, idx) => {
              const x = toXPct(idx);
              const y = toYPct(point.cumulative);
              const isSelected = selectedDate === point.date;
              const markerColor = getMarkerColor(point);

              return (
                <button
                  aria-label={`${formatShortDayMonth(point.date)}: masuk ${formatIDR(point.income)}, keluar ${formatIDR(point.expense)}, kumulatif ${formatIDR(point.cumulative)}`}
                  aria-pressed={isSelected}
                  className="t-focus absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full"
                  key={point.date}
                  onClick={() => onSelectDate(point.date)}
                  onFocus={() => onSelectDate(point.date)}
                  onMouseEnter={() => onSelectDate(point.date)}
                  style={{ left: `${x}%`, top: `${y}%` }}
                  type="button"
                >
                  <span
                    aria-hidden="true"
                    className={`block rounded-full motion-safe:transition-transform ${
                      point.hasActivity
                        ? `border-2 border-[#111111] ${isSelected ? "h-4 w-4 ring-2 ring-[#FFD54F] ring-offset-1 ring-offset-[#161618]" : "h-3 w-3"}`
                        : `${isSelected ? "h-2.5 w-2.5 bg-[#FAF8F4] ring-2 ring-[#FFD54F]" : "h-1.5 w-1.5 bg-[#525060]/60"}`
                    }`}
                    style={
                      point.hasActivity
                        ? { backgroundColor: markerColor }
                        : undefined
                    }
                  />
                </button>
              );
            })}
          </div>

          {/* X-Axis Labels */}
          <div aria-hidden="true" className="relative mt-2 h-4 w-full">
            {points.map((point, idx) => {
              if (!shouldShowAxisLabel(idx, points.length)) {
                return null;
              }
              const x = toXPct(idx);
              const isSelected = selectedDate === point.date;
              return (
                <span
                  className={`font-mono-code absolute -translate-x-1/2 text-[10px] tabular-nums ${getAxisLabelTone(isSelected, point.hasActivity)}`}
                  key={point.date}
                  style={{ left: `${x}%` }}
                >
                  {point.dayNumber}
                </span>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function ExpenseOnlyBarsPlot({
  points,
  selectedDate,
  onSelectDate,
}: {
  onSelectDate: (date: string) => void;
  points: readonly CashflowPoint[];
  selectedDate: string | null;
}) {
  const expenseDays = points.filter((p) => p.expense > 0);
  const maxExpense = Math.max(0, ...expenseDays.map((p) => p.expense));

  if (expenseDays.length === 0 || maxExpense <= 0) {
    return (
      <div className="flex h-52 items-center justify-center rounded-2xl border-2 border-dashed border-[#46445A] bg-[#161618] p-6 text-center text-sm text-[#A8A4B3]">
        Belum ada pengeluaran tercatat pada bulan ini.
      </div>
    );
  }

  const totalExpense = expenseDays.reduce((sum, p) => sum + p.expense, 0);
  const avgExpense = Math.round(totalExpense / expenseDays.length);
  const plotMax = Math.ceil(maxExpense * 1.18);
  const midVal = Math.round(plotMax / 2);
  const avgLinePct = Math.min(96, Math.max(4, (avgExpense / plotMax) * 100));
  const showValueLabels = points.length <= 10;

  return (
    <div className="rounded-2xl border-2 border-[#111111] bg-[#161618] p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 text-[11px] font-semibold text-[#C8C3D6]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm border border-[#111111] bg-[#E85D26]" />
            Pengeluaran harian
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0 w-4 border-t-2 border-dashed border-[#FFD54F]" />
            Rata-rata hari aktif: {formatIDRCompact(avgExpense)}
          </span>
        </div>
        <span className="font-mono-code text-[10px] text-[#A8A4B3]">
          Maks {formatIDRCompact(maxExpense)}
        </span>
      </div>

      <div className="flex gap-2">
        {/* Y-Axis Labels */}
        <div
          aria-hidden="true"
          className="font-mono-code flex h-48 w-14 shrink-0 flex-col justify-between py-0.5 text-end text-[10px] text-[#A8A4B3] tabular-nums sm:w-16"
        >
          <span className="truncate">{formatCompactValueOnly(plotMax)}</span>
          <span className="truncate">{formatCompactValueOnly(midVal)}</span>
          <span className="truncate">0</span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="relative h-48 w-full">
            {/* Horizontal dashed guides + average reference line */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex flex-col justify-between"
            >
              <div className="border-t border-dashed border-white/10" />
              <div className="border-t border-dashed border-white/10" />
              <div className="border-t border-white/15" />
            </div>

            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-0 left-0 z-10 border-t-2 border-dashed border-[#FFD54F]/80"
              style={{ bottom: `${avgLinePct}%` }}
            />

            {/* Bar Columns */}
            <div className="relative z-20 flex h-full w-full items-end gap-1 sm:gap-1.5">
              {points.map((point) => {
                const isSelected = selectedDate === point.date;
                const heightPct =
                  point.expense > 0
                    ? Math.max(5, Math.round((point.expense / plotMax) * 100))
                    : 0;
                const showTopVal =
                  point.expense > 0 && (showValueLabels || isSelected);

                return (
                  <button
                    aria-label={`${formatShortDayMonth(point.date)}: pengeluaran ${formatIDR(point.expense)}`}
                    aria-pressed={isSelected}
                    className="t-focus group flex h-full min-w-0 flex-1 flex-col items-center justify-end rounded-md pb-0"
                    key={point.date}
                    onClick={() => onSelectDate(point.date)}
                    onFocus={() => onSelectDate(point.date)}
                    onMouseEnter={() => onSelectDate(point.date)}
                    type="button"
                  >
                    {showTopVal ? (
                      <span
                        className={`font-mono-code mb-1 hidden text-[9px] leading-none font-bold whitespace-nowrap tabular-nums sm:block ${
                          isSelected ? "text-[#FFD54F]" : "text-[#D8D4E3]"
                        }`}
                      >
                        {formatCompactValueOnly(point.expense)}
                      </span>
                    ) : null}
                    {point.expense > 0 ? (
                      <span
                        aria-hidden="true"
                        className={`block w-full max-w-[30px] rounded-t-md border-2 border-[#111111] bg-[#E85D26] motion-safe:transition-[filter,transform] ${
                          isSelected
                            ? "ring-2 ring-[#FFD54F] ring-offset-1 ring-offset-[#161618] brightness-110"
                            : "group-hover:brightness-110"
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className={`block h-[3px] w-full max-w-[20px] rounded-full ${
                          isSelected ? "bg-[#FFD54F]" : "bg-[#3A384A]"
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* X-Axis Day Numbers */}
          <div
            aria-hidden="true"
            className="mt-2 flex w-full items-center gap-1 sm:gap-1.5"
          >
            {points.map((point, idx) => {
              const show = shouldShowAxisLabel(idx, points.length);
              const isSelected = selectedDate === point.date;
              return (
                <span
                  className={`font-mono-code min-w-0 flex-1 text-center text-[10px] tabular-nums ${
                    show ? "opacity-100" : "opacity-0 sm:opacity-100"
                  } ${getAxisLabelTone(isSelected, point.expense > 0)}`}
                  key={point.date}
                >
                  {show || points.length <= 14 ? point.dayNumber : ""}
                </span>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function CashflowLedgerTable({
  points,
  totalIncome,
  totalExpense,
  netTotal,
}: {
  netTotal: number;
  points: readonly CashflowPoint[];
  totalExpense: number;
  totalIncome: number;
}) {
  const activeRows = points.filter((p) => p.hasActivity);

  return (
    <section
      aria-label="Tabel arus kas harian"
      className="overflow-x-auto rounded-2xl border-2 border-[#111111] bg-[#161618]"
    >
      <table className="w-full border-collapse text-[11px] sm:text-xs">
        <thead>
          <tr className="border-b-2 border-[#111111] bg-[#222226] text-[#C8C3D6]">
            <th
              className="px-2 py-2 text-start font-bold whitespace-nowrap sm:px-3 sm:py-2.5"
              scope="col"
            >
              Tanggal
            </th>
            <th
              className="px-2 py-2 text-end font-bold whitespace-nowrap sm:px-3 sm:py-2.5"
              scope="col"
            >
              Pemasukan
            </th>
            <th
              className="px-2 py-2 text-end font-bold whitespace-nowrap sm:px-3 sm:py-2.5"
              scope="col"
            >
              Pengeluaran
            </th>
            <th
              className="px-2 py-2 text-end font-bold whitespace-nowrap sm:px-3 sm:py-2.5"
              scope="col"
            >
              Selisih
            </th>
          </tr>
        </thead>
        <tbody>
          {activeRows.map((row) => (
            <tr
              className="border-b border-white/10 last:border-b-0"
              key={row.date}
            >
              <td className="px-2 py-2 font-semibold whitespace-nowrap text-[#FAF8F4] sm:px-3 sm:py-2.5">
                {formatDateID(row.date)}
              </td>
              <td className="px-2 py-2 text-end font-semibold whitespace-nowrap text-[#8AE8A8] tabular-nums sm:px-3 sm:py-2.5">
                {row.income > 0 ? `+${formatIDR(row.income)}` : "Rp 0"}
              </td>
              <td className="px-2 py-2 text-end font-semibold whitespace-nowrap text-[#FF9B71] tabular-nums sm:px-3 sm:py-2.5">
                {row.expense > 0 ? `-${formatIDR(row.expense)}` : "Rp 0"}
              </td>
              <td
                className={`px-2 py-2 text-end font-bold whitespace-nowrap tabular-nums sm:px-3 sm:py-2.5 ${
                  row.net >= 0 ? "text-[#FFD54F]" : "text-[#FF9B71]"
                }`}
              >
                {getSignedIDR(row.net)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-[#111111] bg-[#1E1C36] font-extrabold">
            <td className="px-2 py-2 text-[#FAF8F4] sm:px-3 sm:py-2.5">
              Total
            </td>
            <td className="px-2 py-2 text-end whitespace-nowrap text-[#8AE8A8] tabular-nums sm:px-3 sm:py-2.5">
              +{formatIDR(totalIncome)}
            </td>
            <td className="px-2 py-2 text-end whitespace-nowrap text-[#FF9B71] tabular-nums sm:px-3 sm:py-2.5">
              -{formatIDR(totalExpense)}
            </td>
            <td
              className={`px-2 py-2 text-end whitespace-nowrap tabular-nums sm:px-3 sm:py-2.5 ${
                netTotal >= 0 ? "text-[#FFD54F]" : "text-[#FF9B71]"
              }`}
            >
              {getSignedIDR(netTotal)}
            </td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

export function DailyCashflowBarChart({
  data,
}: {
  data: readonly DailyTrendItem[];
}) {
  const baseId = useId();
  const [activeTab, setActiveTab] = useState<CashflowTab>("cumulative");
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const points = useMemo(() => buildContinuousWindow(data), [data]);

  const metrics = useMemo(() => {
    let totalIncome = 0;
    let totalExpense = 0;
    let maxIncome = 0;
    let maxExpense = 0;
    let activeDaysCount = 0;

    for (const point of points) {
      totalIncome += point.income;
      totalExpense += point.expense;
      if (point.income > maxIncome) {
        maxIncome = point.income;
      }
      if (point.expense > maxExpense) {
        maxExpense = point.expense;
      }
      if (point.hasActivity) {
        activeDaysCount += 1;
      }
    }

    return {
      totalIncome,
      totalExpense,
      netTotal: totalIncome - totalExpense,
      maxIncome,
      maxExpense,
      activeDaysCount,
      hasOutlierIncome: maxExpense > 0 && maxIncome >= 4 * maxExpense,
    };
  }, [points]);

  if (points.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-2xl border-2 border-dashed border-[#46445A] bg-[#19182D] p-6 text-center text-sm text-[#A8A4B3]">
        Belum ada data arus kas pada bulan ini.
      </div>
    );
  }

  const defaultSelected =
    [...points].reverse().find((p) => p.hasActivity) ?? points.at(-1) ?? null;
  const resolvedSelected =
    points.find((p) => p.date === selectedDate) ?? defaultSelected;

  function handleTabKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number
  ) {
    let nextIndex = index;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % CASHFLOW_TABS.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + CASHFLOW_TABS.length) % CASHFLOW_TABS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = CASHFLOW_TABS.length - 1;
    } else {
      return;
    }
    event.preventDefault();
    const nextTab = CASHFLOW_TABS[nextIndex];
    if (nextTab) {
      setActiveTab(nextTab.id);
      tabRefs.current[nextIndex]?.focus();
    }
  }

  return (
    <div className="min-w-0 space-y-3">
      {/* Compact Metric Row */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="min-w-0 rounded-xl border-2 border-[#111111] bg-[#161618] px-3 py-2">
          <p className="flex items-center gap-1.5 text-[10px] font-bold text-[#A8A4B3] uppercase">
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#8AE8A8]" />
            <span className="truncate">Total Masuk</span>
          </p>
          <p className="font-display mt-0.5 truncate text-sm font-bold text-[#8AE8A8] tabular-nums">
            {formatIDR(metrics.totalIncome)}
          </p>
        </div>

        <div className="min-w-0 rounded-xl border-2 border-[#111111] bg-[#161618] px-3 py-2">
          <p className="flex items-center gap-1.5 text-[10px] font-bold text-[#A8A4B3] uppercase">
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#E85D26]" />
            <span className="truncate">Total Keluar</span>
          </p>
          <p className="font-display mt-0.5 truncate text-sm font-bold text-[#FF9B71] tabular-nums">
            {formatIDR(metrics.totalExpense)}
          </p>
        </div>

        <div className="min-w-0 rounded-xl border-2 border-[#111111] bg-[#161618] px-3 py-2">
          <p className="flex items-center gap-1.5 text-[10px] font-bold text-[#A8A4B3] uppercase">
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#FFD54F]" />
            <span className="truncate">Selisih</span>
          </p>
          <p
            className={`font-display mt-0.5 truncate text-sm font-bold tabular-nums ${
              metrics.netTotal >= 0 ? "text-[#FFD54F]" : "text-[#FF9B71]"
            }`}
          >
            {getSignedIDR(metrics.netTotal)}
          </p>
        </div>

        <div className="min-w-0 rounded-xl border-2 border-[#111111] bg-[#161618] px-3 py-2">
          <p className="flex items-center gap-1.5 text-[10px] font-bold text-[#A8A4B3] uppercase">
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#A78BFA]" />
            <span className="truncate">Hari Aktif</span>
          </p>
          <p className="font-display mt-0.5 truncate text-sm font-bold text-[#FAF8F4] tabular-nums">
            {metrics.activeDaysCount} hari
          </p>
        </div>
      </div>

      {/* View Switcher Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          aria-label="Pilih tampilan grafik arus kas"
          className="inline-flex rounded-full border-2 border-[#111111] bg-[#161618] p-1"
          role="tablist"
        >
          {CASHFLOW_TABS.map((tab, index) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                aria-controls={`${baseId}-panel-${tab.id}`}
                aria-selected={isActive}
                className={`t-focus min-h-8 rounded-full px-3 py-1 text-xs font-extrabold whitespace-nowrap motion-safe:transition-colors ${
                  isActive
                    ? "border border-[#111111] bg-[#FFD54F] text-[#111111]"
                    : "border border-transparent text-[#C8C3D6] hover:text-white"
                }`}
                data-testid={`cashflow-tab-${tab.id}`}
                id={`${baseId}-tab-${tab.id}`}
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, index)}
                ref={(el) => {
                  tabRefs.current[index] = el;
                }}
                role="tab"
                tabIndex={isActive ? 0 : -1}
                type="button"
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <span className="font-mono-code text-[11px] text-[#A8A4B3]">
          {points.length} hari ditampilkan
        </span>
      </div>

      {/* Outlier Scale Hint */}
      {activeTab === "cumulative" && metrics.hasOutlierIncome ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FFD54F]/40 bg-[#FFD54F]/10 px-3 py-2 text-[11px] text-[#F7E8B0]">
          <span>
            Pemasukan jauh lebih besar dari pengeluaran harian. Pilih tab{" "}
            <strong className="text-[#FFD54F]">Pengeluaran</strong> agar grafik
            belanja tetap terbaca jelas.
          </span>
          <button
            className="t-focus shrink-0 rounded-full border border-[#111111] bg-[#FFD54F] px-2.5 py-0.5 text-[10px] font-extrabold text-[#111111]"
            onClick={() => setActiveTab("expense")}
            type="button"
          >
            Lihat Pengeluaran
          </button>
        </div>
      ) : null}

      {/* Active Panel */}
      <div
        aria-labelledby={`${baseId}-tab-${activeTab}`}
        id={`${baseId}-panel-${activeTab}`}
        role="tabpanel"
      >
        {activeTab === "cumulative" ? (
          <CumulativeAreaPlot
            onSelectDate={setSelectedDate}
            points={points}
            selectedDate={resolvedSelected?.date ?? null}
          />
        ) : null}
        {activeTab === "expense" ? (
          <ExpenseOnlyBarsPlot
            onSelectDate={setSelectedDate}
            points={points}
            selectedDate={resolvedSelected?.date ?? null}
          />
        ) : null}
        {activeTab === "table" ? (
          <CashflowLedgerTable
            netTotal={metrics.netTotal}
            points={points}
            totalExpense={metrics.totalExpense}
            totalIncome={metrics.totalIncome}
          />
        ) : null}
      </div>

      {/* Selected Day Readout (always mounted in chart tabs for polite SR updates) */}
      {activeTab === "table" ? null : (
        <div
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[#111111] bg-[#161618] px-3 py-2 text-xs"
          role="status"
        >
          {resolvedSelected ? (
            <>
              <span className="font-bold text-[#FAF8F4]">
                {formatDateID(resolvedSelected.date)}
              </span>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                <span className="text-[#8AE8A8]">
                  Masuk{" "}
                  <strong className="font-bold">
                    {formatIDR(resolvedSelected.income)}
                  </strong>
                </span>
                <span className="text-[#FF9B71]">
                  Keluar{" "}
                  <strong className="font-bold">
                    {formatIDR(resolvedSelected.expense)}
                  </strong>
                </span>
                <span className="text-[#FFD54F]">
                  {activeTab === "cumulative" ? "Kumulatif " : "Selisih "}
                  <strong className="font-bold">
                    {getSignedIDR(
                      activeTab === "cumulative"
                        ? resolvedSelected.cumulative
                        : resolvedSelected.net
                    )}
                  </strong>
                </span>
              </div>
            </>
          ) : (
            <span className="text-[#A8A4B3]">
              Pilih tanggal pada grafik untuk melihat detail.
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export function CategorySpendingDonut({
  items,
}: {
  items: readonly SpendingByCategoryItem[];
}) {
  const [activeKey, setActiveKey] = useState<string | null>(null);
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
  const focusedItem =
    validItems.find((item) => (item.categoryId ?? item.name) === activeKey) ??
    null;
  const focusedPct = focusedItem
    ? Math.round((focusedItem.amount / total) * 100)
    : null;

  return (
    <div className="grid min-w-0 grid-cols-1 items-center gap-5 sm:grid-cols-[160px_minmax(0,1fr)]">
      <div className="relative mx-auto flex h-40 w-40 shrink-0 items-center justify-center">
        <svg
          aria-label="Diagram pengeluaran per kategori"
          className="h-40 w-40 -rotate-90"
          role="img"
          viewBox="0 0 150 150"
        >
          <title>
            Distribusi pengeluaran per kategori dengan total {formatIDR(total)}
          </title>
          <circle
            cx="75"
            cy="75"
            fill="none"
            r={radius}
            stroke="#111111"
            strokeWidth="26"
          />
          {validItems.map((item) => {
            const key = item.categoryId ?? item.name;
            const fraction = item.amount / total;
            const dashLength = fraction * circumference;
            const dashOffset = -cumulativeOffset;
            cumulativeOffset += dashLength;
            const isDimmed = activeKey !== null && activeKey !== key;
            return (
              <circle
                className="motion-safe:transition-opacity"
                cx="75"
                cy="75"
                fill="none"
                key={key}
                opacity={isDimmed ? 0.3 : 1}
                r={radius}
                stroke={item.color || "#FFD54F"}
                strokeDasharray={`${Math.max(2, dashLength - 2)} ${circumference}`}
                strokeDashoffset={dashOffset}
                strokeWidth={activeKey === key ? "23" : "20"}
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
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-5 text-center">
          <span className="max-w-full truncate text-[10px] font-bold tracking-wider text-[#A8A4B3] uppercase">
            {focusedItem ? focusedItem.name : "Total"}
          </span>
          <span className="font-display text-sm font-bold text-[#FAF8F4] tabular-nums">
            {formatIDRCompact(focusedItem ? focusedItem.amount : total)}
          </span>
          {focusedPct === null ? null : (
            <span className="font-mono-code text-[10px] font-bold text-[#FFD54F] tabular-nums">
              {focusedPct}%
            </span>
          )}
        </div>
      </div>

      <ul className="min-w-0 space-y-2">
        {validItems.slice(0, 6).map((item) => {
          const key = item.categoryId ?? item.name;
          const pct = Math.round((item.amount / total) * 100);
          const isActive = activeKey === key;
          return (
            <li key={key}>
              <button
                aria-pressed={isActive}
                className={`t-focus flex w-full min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border-2 px-3 py-2 text-start text-xs motion-safe:transition-colors ${
                  isActive
                    ? "border-[#FFD54F] bg-[#1E1C36]"
                    : "border-[#111111] bg-[#161618] hover:bg-[#1C1C22]"
                }`}
                onClick={() => setActiveKey(isActive ? null : key)}
                onMouseEnter={() => setActiveKey(key)}
                onMouseLeave={() => setActiveKey(null)}
                type="button"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0 rounded-full border-2 border-[#111111]"
                    style={{ backgroundColor: item.color || "#FFD54F" }}
                  />
                  <span
                    className="truncate font-semibold text-[#FAF8F4]"
                    title={item.name}
                  >
                    {item.name}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="font-bold text-[#FAF8F4] tabular-nums">
                    {formatIDR(item.amount)}
                  </span>
                  <span className="font-mono-code rounded-full bg-[#2A2A32] px-1.5 py-0.5 text-[10px] text-[#FFD54F] tabular-nums">
                    {pct}%
                  </span>
                </div>
              </button>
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
    <div className="min-w-0 space-y-4">
      {members.map((member, idx) => {
        const paid = paidByMember[member.userId] ?? 0;
        const share = effectiveShareByMember[member.userId] ?? 0;
        const paidPct = Math.round((paid / maxVal) * 100);
        const sharePct = Math.round((share / maxVal) * 100);
        const accentColor = idx === 0 ? "#FFD54F" : "#8AE8A8";

        return (
          <div
            className="min-w-0 rounded-2xl border-2 border-[#111111] bg-[#161618] p-4"
            key={member.userId}
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  aria-hidden="true"
                  className="inline-block h-3.5 w-3.5 shrink-0 rounded-full border-2 border-[#111111]"
                  style={{ backgroundColor: accentColor }}
                />
                <span
                  className="font-display truncate text-base font-bold text-[#FAF8F4]"
                  title={member.user.name}
                >
                  {member.user.name}
                </span>
              </div>
              <span className="font-mono-code shrink-0 text-xs text-[#A8A4B3]">
                {member.role === "OWNER" ? "Pembuat Ruang" : "Pasangan"}
              </span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="text-[#A8A4B3]">Total Dibayarkan</span>
                  <span className="font-bold text-[#FAF8F4] tabular-nums">
                    {formatIDR(paid)}
                  </span>
                </div>
                <div
                  aria-label={`Total dibayarkan ${member.user.name}: ${formatIDR(paid)}`}
                  aria-valuemax={maxVal}
                  aria-valuemin={0}
                  aria-valuenow={paid}
                  className="h-3 overflow-hidden rounded-full border-2 border-[#111111] bg-[#2A2A34]"
                  role="progressbar"
                >
                  <div
                    className="h-full rounded-full motion-safe:transition-[width] motion-safe:duration-300 motion-safe:ease-out"
                    style={{
                      width: `${paid > 0 ? Math.max(6, paidPct) : 0}%`,
                      backgroundColor: accentColor,
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="text-[#A8A4B3]">Porsi Beban Efektif</span>
                  <span className="font-bold text-[#C4B5FD] tabular-nums">
                    {formatIDR(share)}
                  </span>
                </div>
                <div
                  aria-label={`Porsi beban efektif ${member.user.name}: ${formatIDR(share)}`}
                  aria-valuemax={maxVal}
                  aria-valuemin={0}
                  aria-valuenow={share}
                  className="h-3 overflow-hidden rounded-full border-2 border-[#111111] bg-[#2A2A34]"
                  role="progressbar"
                >
                  <div
                    className="h-full rounded-full bg-[#A78BFA] motion-safe:transition-[width] motion-safe:duration-300 motion-safe:ease-out"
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
