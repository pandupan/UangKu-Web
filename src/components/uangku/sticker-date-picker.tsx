"use client";

import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import type { KeyboardEvent } from "react";
import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  formatDateID,
  formatDayLabel,
  formatMonthLabel,
  shiftDateKey,
  shiftMonthKey,
  toDateKey,
} from "@/lib/dates";
import { Sheet } from "./sheet";

export interface StickerDatePickerProps {
  className?: string;
  disabled?: boolean;
  id?: string;
  label?: string;
  maxDate?: string;
  minDate?: string;
  onChange: (isoYmd: string) => void;
  testId?: string;
  value: string;
}

const WEEKDAYS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const SHORTCUTS = [
  { id: "today", label: "Hari ini", days: 0 },
  { id: "yesterday", label: "Kemarin", days: -1 },
  { id: "two-days-ago", label: "2 hari lalu", days: -2 },
];
const DAY_STEP: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};
const MONTH_STEP: Record<string, number> = { PageUp: -1, PageDown: 1 };

/** Tanggal yang sama di bulan lain. Tanggal 31 menjadi hari terakhir bulan itu. */
function shiftDateByMonth(date: string, months: number): string {
  const month = shiftMonthKey(date.slice(0, 7), months);
  const lastDay = shiftDateKey(`${shiftMonthKey(month, 1)}-01`, -1);
  const sameDay = `${month}-${date.slice(8)}`;
  return sameDay < lastDay ? sameDay : lastDay;
}

export function StickerDatePicker({
  className,
  disabled = false,
  id,
  label,
  maxDate,
  minDate,
  onChange,
  testId,
  value,
}: StickerDatePickerProps) {
  const generatedId = useId();
  const triggerId = id ?? generatedId;
  const [open, setOpen] = useState(false);
  const date = toDateKey(value);

  return (
    <div className={className}>
      {label ? (
        <label className="field-label" htmlFor={triggerId}>
          {label}
        </label>
      ) : null}
      <button
        aria-describedby={`${triggerId}-value`}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="field flex items-center gap-2.5 text-left disabled:opacity-55"
        data-testid={testId}
        disabled={disabled}
        id={triggerId}
        onClick={() => setOpen(true)}
        type="button"
      >
        <Calendar aria-hidden="true" className="h-4 w-4 shrink-0" />
        <span
          className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-2"
          id={`${triggerId}-value`}
        >
          <span className="font-semibold tabular-nums">
            {formatDateID(date)}
          </span>
          <span className="text-muted text-sm">
            {formatDayLabel(date).split(",")[0]}
          </span>
        </span>
      </button>
      <Sheet
        onClose={() => setOpen(false)}
        open={open}
        size="sm"
        title={label ?? "Pilih tanggal"}
      >
        <CalendarGrid
          maxDate={maxDate}
          minDate={minDate}
          onPick={(next) => {
            setOpen(false);
            onChange(next);
          }}
          testId={testId}
          value={date}
        />
      </Sheet>
    </div>
  );
}

function CalendarGrid({
  maxDate = "9999-12-31",
  minDate = "0000-01-01",
  onPick,
  testId,
  value,
}: {
  maxDate?: string;
  minDate?: string;
  onPick: (date: string) => void;
  testId?: string;
  value: string;
}) {
  // Hari yang sedang disorot. Bulan yang tampil selalu bulan dari hari ini.
  const [focused, setFocused] = useState(value);
  const gridRef = useRef<HTMLDivElement>(null);

  const today = toDateKey();
  const month = focused.slice(0, 7);
  const firstDay = `${month}-01`;
  const startColumn = ((new Date(firstDay).getUTCDay() + 6) % 7) + 1;
  const dayCount = Number(
    shiftDateKey(`${shiftMonthKey(month, 1)}-01`, -1).slice(8)
  );
  const isAllowed = (date: string) => date >= minDate && date <= maxDate;

  function clamp(date: string): string {
    if (date < minDate) {
      return minDate;
    }
    return date > maxDate ? maxDate : date;
  }

  function handleKeyDown(event: KeyboardEvent) {
    let next: string;
    if (event.key in DAY_STEP) {
      next = shiftDateKey(focused, DAY_STEP[event.key]);
    } else if (event.key in MONTH_STEP) {
      next = shiftDateByMonth(focused, MONTH_STEP[event.key]);
    } else {
      return;
    }
    event.preventDefault();
    flushSync(() => setFocused(clamp(next)));
    gridRef.current?.querySelector<HTMLElement>("[tabindex='0']")?.focus();
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2">
        {SHORTCUTS.map((shortcut) => {
          const date = shiftDateKey(today, shortcut.days);
          return (
            <button
              aria-pressed={date === value}
              className="chip disabled:opacity-45"
              data-testid={
                testId ? `${testId}-shortcut-${shortcut.id}` : undefined
              }
              disabled={!isAllowed(date)}
              key={shortcut.id}
              onClick={() => onPick(date)}
              type="button"
            >
              {shortcut.label}
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between">
        <button
          aria-label="Bulan sebelumnya"
          className="icon-btn"
          onClick={() => setFocused(shiftDateByMonth(focused, -1))}
          type="button"
        >
          <ChevronLeft aria-hidden="true" className="h-5 w-5" />
        </button>
        <p aria-live="polite" className="font-display text-lg font-semibold">
          {formatMonthLabel(month)}
        </p>
        <button
          aria-label="Bulan berikutnya"
          className="icon-btn"
          onClick={() => setFocused(shiftDateByMonth(focused, 1))}
          type="button"
        >
          <ChevronRight aria-hidden="true" className="h-5 w-5" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center" ref={gridRef}>
        {WEEKDAYS.map((weekday) => (
          <span
            aria-hidden="true"
            className="text-muted text-sm font-semibold"
            key={weekday}
          >
            {weekday}
          </span>
        ))}
        {Array.from({ length: dayCount }, (_, index) => {
          const date = shiftDateKey(firstDay, index);
          return (
            <button
              aria-current={date === today ? "date" : undefined}
              aria-label={`${formatDayLabel(date)}, ${formatDateID(date)}`}
              aria-pressed={date === value}
              className="hover:bg-raised aria-pressed:bg-kuning aria-pressed:text-ink aria-[current=date]:outline-kuning min-h-11 rounded-xl font-semibold tabular-nums disabled:opacity-35 aria-[current=date]:outline-2 aria-[current=date]:-outline-offset-2"
              data-autofocus={date === value ? "" : undefined}
              data-testid={testId ? `${testId}-day-${date}` : undefined}
              disabled={!isAllowed(date)}
              key={date}
              onClick={() => onPick(date)}
              onKeyDown={handleKeyDown}
              style={index === 0 ? { gridColumnStart: startColumn } : undefined}
              tabIndex={date === focused ? 0 : -1}
              type="button"
            >
              {index + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}
