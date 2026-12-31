"use client";

import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { formatMonthLabel, getCurrentMonthKey, shiftMonthKey } from "./api";

export function MonthPicker({
  month,
  onChange,
  allowAll = false,
}: {
  allowAll?: boolean;
  month: string;
  onChange: (nextMonth: string) => void;
}) {
  const isAll = month === "ALL";

  return (
    <div className="border-ink bg-card inline-flex items-center gap-1.5 rounded-full border-2 px-2 py-1 shadow-[3px_3px_0_#111111]">
      {!isAll && (
        <button
          aria-label="Bulan sebelumnya"
          className="border-ink text-ink hover:bg-kuning flex h-7 w-7 items-center justify-center rounded-full border-2 bg-white transition"
          data-testid="month-prev-btn"
          onClick={() => onChange(shiftMonthKey(month, -1))}
          type="button"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      )}

      <span
        className="font-display text-cream inline-flex items-center gap-1.5 px-2 text-sm font-bold"
        data-testid="month-picker-label"
      >
        <Calendar className="text-kuning h-3.5 w-3.5" />
        {isAll ? "Semua Bulan" : formatMonthLabel(month)}
      </span>

      {!isAll && (
        <button
          aria-label="Bulan berikutnya"
          className="border-ink text-ink hover:bg-kuning flex h-7 w-7 items-center justify-center rounded-full border-2 bg-white transition"
          data-testid="month-next-btn"
          onClick={() => onChange(shiftMonthKey(month, 1))}
          type="button"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      )}

      {allowAll ? (
        <button
          className={`border-ink rounded-full border-2 px-2.5 py-0.5 text-[11px] font-extrabold ${
            isAll ? "bg-kuning text-ink" : "bg-canvas text-soft hover:bg-raised"
          }`}
          data-testid="month-toggle-all-btn"
          onClick={() => {
            if (isAll) {
              onChange(getCurrentMonthKey());
            } else {
              onChange("ALL");
            }
          }}
          type="button"
        >
          {isAll ? "Per Bulan" : "Semua"}
        </button>
      ) : null}
    </div>
  );
}
