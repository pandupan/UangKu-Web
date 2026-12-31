"use client";

import Link from "next/link";
import type { PointerEvent, ReactNode } from "react";
import { useState } from "react";
import { formatIDR, formatIDRCompact } from "@/lib/accounting";
import { formatDateID, formatDayLabel, getTodayDateInput } from "@/lib/dates";
import { ChipGroup } from "./controls";
import { Balance } from "./layout-parts";
import { useUangkuShell } from "./shell-context";
import {
  formatShare,
  getSpendingHref,
  SpendingRow,
  toShares,
} from "./spending";
import type { DailyTrendItem, SpendingByCategoryItem } from "./types";

interface Day {
  date: string;
  expense: number;
  income: number;
  /** Selisih masuk dan keluar sejak tanggal 1. */
  total: number;
}

type CashflowView = "cumulative" | "expense" | "table";

const CASHFLOW_VIEWS = [
  { value: "cumulative", label: "Arus kas", testId: "cashflow-tab-cumulative" },
  { value: "expense", label: "Keluar", testId: "cashflow-tab-expense" },
  { value: "table", label: "Tabel", testId: "cashflow-tab-table" },
] as const;

/** Semua tanggal dalam sebulan, termasuk yang tanpa catatan. */
function toDays(trend: readonly DailyTrendItem[], month: string): Day[] {
  const byDate = new Map(trend.map((item) => [item.date, item]));
  const [year, monthNumber] = month.split("-").map(Number);
  const today = getTodayDateInput();
  // Bulan ini berhenti di hari ini, kecuali ada catatan bertanggal sesudahnya.
  const lastDate = today.startsWith(month)
    ? [today, trend.at(-1)?.date ?? today].toSorted()[1]
    : `${month}-${new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()}`;

  let total = 0;
  return Array.from({ length: Number(lastDate.slice(8)) }, (_, index) => {
    const date = `${month}-${String(index + 1).padStart(2, "0")}`;
    const { expense = 0, income = 0 } = byDate.get(date) ?? {};
    total += income - expense;
    return { date, expense, income, total };
  });
}

/** Membulatkan ke atas ke angka yang enak dibaca: 1, 2, atau 5 lalu nol. */
function roundUp(value: number): number {
  const step = 10 ** Math.floor(Math.log10(value));
  return ([1, 2, 5].find((factor) => factor * step >= value) ?? 10) * step;
}

/** Arus kas satu bulan sebagai garis, batang, atau tabel. */
export function CashflowChart({
  month,
  trend,
}: {
  month: string;
  trend: readonly DailyTrendItem[];
}) {
  const [view, setView] = useState<CashflowView>("cumulative");
  const [pickedDate, setPickedDate] = useState<string | null>(null);

  const days = toDays(trend, month);
  const activeDays = days.filter((day) => day.income > 0 || day.expense > 0);
  const lastActive = activeDays.at(-1);
  if (!lastActive) {
    return <p className="text-muted">Belum ada catatan di bulan ini.</p>;
  }
  const picked = days.find((day) => day.date === pickedDate) ?? lastActive;
  const plotProps = { days, onPick: setPickedDate, picked };

  return (
    <div className="grid grid-cols-1 gap-4">
      <ChipGroup
        fill
        label="Tampilan arus kas"
        onChange={setView}
        options={CASHFLOW_VIEWS}
        value={view}
      />
      {view === "cumulative" ? <TotalLine {...plotProps} /> : null}
      {view === "expense" ? <ExpenseBars {...plotProps} /> : null}
      {view === "table" ? (
        <CashflowTable days={activeDays} />
      ) : (
        <DayDetail day={picked} showTotal={view === "cumulative"} />
      )}
    </div>
  );
}

interface PlotProps {
  days: readonly Day[];
  onPick: (date: string) => void;
  picked: Day;
}

function TotalLine(props: PlotProps) {
  const { days, picked } = props;
  const values = days.map((day) => day.total);
  const highest = Math.max(0, ...values);
  const lowest = Math.min(0, ...values);
  const max = highest && roundUp(highest);
  const min = lowest && -roundUp(-lowest);
  const toX = (index: number) => ((index + 0.5) / days.length) * 100;
  const toY = (value: number) => ((max - value) / (max - min || 1)) * 100;
  const line = values
    .map((value, index) => `${toX(index)},${toY(value)}`)
    .join(" ");

  return (
    <DayPlot {...props} max={max} min={min}>
      <svg
        aria-hidden="true"
        height="100%"
        overflow="visible"
        preserveAspectRatio="none"
        viewBox="0 0 100 100"
        width="100%"
      >
        <polygon
          className="fill-kuning/12"
          points={`${toX(0)},${toY(0)} ${line} ${toX(days.length - 1)},${toY(0)}`}
        />
        <polyline
          className="stroke-kuning fill-none stroke-2"
          points={line}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <circle
        className="fill-kuning stroke-card stroke-2"
        cx={`${toX(days.indexOf(picked))}%`}
        cy={`${toY(picked.total)}%`}
        r={6}
      />
    </DayPlot>
  );
}

function ExpenseBars(props: PlotProps) {
  const { days, picked } = props;
  const spent = days.map((day) => day.expense).filter((value) => value > 0);
  if (spent.length === 0) {
    return <p className="text-muted">Belum ada uang keluar di bulan ini.</p>;
  }
  const highest = Math.max(...spent);
  const max = roundUp(highest);
  const average = spent.reduce((sum, value) => sum + value, 0) / spent.length;
  const band = 100 / days.length;

  return (
    <>
      <DayPlot {...props} max={max} min={0}>
        {/* Ujung bawah batang sengaja melewati garis dasar supaya hanya ujung atasnya yang membulat. */}
        <svg aria-hidden="true" height="100%" width="100%">
          {days.map((day, index) =>
            day.expense > 0 ? (
              <rect
                className={day === picked ? "fill-coral" : "fill-bata"}
                height={`${(day.expense / max) * 100 + 10}%`}
                key={day.date}
                rx={3}
                width={`${band * 0.7}%`}
                x={`${band * (index + 0.15)}%`}
                y={`${(1 - day.expense / max) * 100}%`}
              />
            ) : null
          )}
        </svg>
      </DayPlot>
      <p className="text-muted text-sm">
        Rata-rata <Balance value={Math.round(average)} /> per hari belanja,
        paling besar <Balance value={highest} />.
      </p>
    </>
  );
}

/**
 * Bidang grafik dengan satu kolom per tanggal. Tanggal dipilih dengan menunjuk,
 * menggeser jari, atau tombol panah lewat <input type="range"> yang tidak terlihat.
 */
function DayPlot({
  children,
  days,
  max,
  min,
  onPick,
  picked,
}: PlotProps & { children: ReactNode; max: number; min: number }) {
  const { balanceHidden } = useUangkuShell();
  const pickedIndex = days.indexOf(picked);
  const band = 100 / days.length;
  const toY = (value: number) => ((max - value) / (max - min || 1)) * 100;
  // Label yang terlalu dekat dengan garis nol dilewati supaya tidak bertumpuk.
  const ticks = [max, 0, min].filter(
    (value, index) => index === 1 || Math.abs(toY(value) - toY(0)) > 10
  );
  const labelStep = Math.ceil(days.length / 6);

  function pickAt(event: PointerEvent<HTMLDivElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const index = Math.floor(((event.clientX - left) / width) * days.length);
    onPick(days[Math.min(days.length - 1, Math.max(0, index))].date);
  }

  return (
    <div className="flex gap-2 pt-2">
      <div aria-hidden="true" className="relative h-44 w-11 shrink-0">
        {ticks.map((value) => (
          <span
            className="text-muted absolute right-0 -translate-y-1/2 text-xs whitespace-nowrap tabular-nums"
            key={value}
            style={{ top: `${toY(value)}%` }}
          >
            {balanceHidden ? "•••" : formatIDRCompact(value).replace("Rp ", "")}
          </span>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div
          className="has-focus-visible:outline-kuning relative h-44 cursor-pointer touch-pan-y rounded-lg outline-offset-4 has-focus-visible:outline-2"
          data-testid="cashflow-plot"
          onPointerDown={pickAt}
          onPointerMove={pickAt}
        >
          <svg aria-hidden="true" className="h-full w-full overflow-visible">
            {ticks.map((value) => (
              <line
                className="stroke-line"
                key={value}
                x1="0"
                x2="100%"
                y1={`${toY(value)}%`}
                y2={`${toY(value)}%`}
              />
            ))}
            <rect
              className="fill-cream/10"
              height="100%"
              rx={4}
              width={`${band}%`}
              x={`${band * pickedIndex}%`}
            />
            {children}
          </svg>
          <input
            aria-label="Pilih tanggal"
            aria-valuetext={`${formatDayLabel(picked.date)}, ${
              balanceHidden
                ? "nominal disembunyikan"
                : `masuk ${formatIDR(picked.income)}, keluar ${formatIDR(picked.expense)}`
            }`}
            className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
            data-testid="cashflow-day-slider"
            max={days.length - 1}
            min={0}
            onChange={(event) => onPick(days[Number(event.target.value)].date)}
            type="range"
            value={pickedIndex}
          />
        </div>
        <div aria-hidden="true" className="relative mt-1.5 h-4">
          {days.map((day, index) =>
            index % labelStep === 0 ? (
              <span
                className="text-muted absolute -translate-x-1/2 text-xs tabular-nums"
                key={day.date}
                style={{ left: `${band * (index + 0.5)}%` }}
              >
                {index + 1}
              </span>
            ) : null
          )}
        </div>
      </div>
    </div>
  );
}

function DayDetail({ day, showTotal }: { day: Day; showTotal: boolean }) {
  const rows = [
    { label: "Masuk", value: day.income },
    { label: "Keluar", value: day.expense },
    showTotal
      ? { label: "Selisih sejak tanggal 1", signed: true, value: day.total }
      : { label: "Selisih", signed: true, value: day.income - day.expense },
  ];
  return (
    <div className="bg-raised rounded-2xl px-4 py-3" data-testid="cashflow-day">
      <p className="text-cream font-bold">{formatDayLabel(day.date)}</p>
      <dl className="mt-1 grid gap-1 text-[15px]">
        {rows.map(({ label, ...amount }) => (
          <div className="flex flex-wrap justify-between gap-x-3" key={label}>
            <dt className="text-soft">{label}</dt>
            <dd className="text-cream ml-auto font-bold whitespace-nowrap">
              <Balance {...amount} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function CashflowTable({ days }: { days: readonly Day[] }) {
  const { balanceHidden } = useUangkuShell();
  const sum = (key: "expense" | "income") =>
    days.reduce((total, day) => total + day[key], 0);
  const rows = [
    ...days.map((day) => ({
      ...day,
      label: formatDateID(day.date).slice(0, -5),
    })),
    { expense: sum("expense"), income: sum("income"), label: "Total" },
  ];
  const toText = (value: number) =>
    balanceHidden ? "••••••" : formatIDR(value).replace("Rp ", "");
  return (
    <div className="overflow-x-auto">
      <table
        className="w-full text-right text-sm whitespace-nowrap tabular-nums [&_:is(td,th)]:py-2 [&_:is(td,th)]:pl-2 [&_:is(td,th):first-child]:pl-0 [&_:is(td,th):first-child]:text-left"
        data-testid="cashflow-table"
      >
        <caption className="text-muted pb-2 text-left">
          {days.length} hari dengan catatan, dalam Rupiah
        </caption>
        <thead className="text-muted">
          <tr>
            <th scope="col">Tanggal</th>
            <th scope="col">Masuk</th>
            <th scope="col">Keluar</th>
            <th scope="col">Selisih</th>
          </tr>
        </thead>
        <tbody className="divide-line divide-y">
          {rows.map((row) => (
            <tr className="last:font-bold" key={row.label}>
              <th scope="row">{row.label}</th>
              <td>{toText(row.income)}</td>
              <td>{toText(row.expense)}</td>
              <td>{toText(row.income - row.expense)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const RADIUS = 54;
const RING = 2 * Math.PI * RADIUS;

/** Uang keluar per kategori. Tekan atau tunjuk satu baris untuk menyorot bagiannya. */
export function SpendingDonut({
  items,
  month,
}: {
  items: readonly SpendingByCategoryItem[];
  month: string;
}) {
  const { balanceHidden } = useUangkuShell();
  const [pickedKey, setPickedKey] = useState<string | null>(null);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const shares = toShares(items);
  if (shares.length === 0) {
    return <p className="text-muted">Belum ada uang keluar di bulan ini.</p>;
  }
  const active = shares.find((item) => item.key === (hoveredKey ?? pickedKey));
  const amount =
    active?.amount ?? shares.reduce((sum, item) => sum + item.amount, 0);
  const picked = shares.find((item) => item.key === pickedKey);
  const pickedHref = picked && getSpendingHref(picked, month);
  let start = 0;

  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="relative mx-auto h-44 w-44">
        <svg aria-hidden="true" className="-rotate-90" viewBox="0 0 140 140">
          {shares.map((item) => {
            const offset = -start * RING;
            start += item.share;
            return (
              <circle
                className="fill-none"
                cx={70}
                cy={70}
                key={item.key}
                opacity={active && active !== item ? 0.3 : 1}
                r={RADIUS}
                stroke={item.color}
                strokeDasharray={`${Math.max(1, item.share * RING - 2)} ${RING}`}
                strokeDashoffset={offset}
                strokeWidth={22}
              />
            );
          })}
        </svg>
        <p className="absolute inset-0 flex flex-col items-center justify-center px-10 text-center">
          <span className="text-muted line-clamp-2 text-sm break-words">
            {active?.name ?? "Total"}
          </span>
          <span className="text-cream font-bold">
            {balanceHidden ? "Rp •••" : formatIDRCompact(amount)}
          </span>
          {active ? (
            <span className="text-soft text-sm">
              {formatShare(active.share)}
            </span>
          ) : null}
        </p>
      </div>
      <ul>
        {shares.map((item) => (
          <li key={item.key}>
            <button
              aria-pressed={item.key === pickedKey}
              className="hover:bg-raised aria-pressed:bg-raised -mx-2 block w-[calc(100%+1rem)] rounded-xl px-2"
              data-testid={`spending-${item.key}`}
              onClick={() =>
                setPickedKey(item.key === pickedKey ? null : item.key)
              }
              onPointerEnter={() => setHoveredKey(item.key)}
              onPointerLeave={() => setHoveredKey(null)}
              type="button"
            >
              <SpendingRow item={item} />
            </button>
            {pickedHref && item === picked ? (
              <Link
                className="text-link"
                data-testid={`spending-open-${item.key}`}
                href={pickedHref}
              >
                Lihat catatannya
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
