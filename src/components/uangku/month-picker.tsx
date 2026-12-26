"use client";

import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { formatMonthLabel, shiftMonthKey } from "./api";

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
    <div className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#111111] bg-[#222226] px-2 py-1 shadow-[3px_3px_0_#111111]">
      {!isAll && (
        <button
          aria-label="Bulan sebelumnya"
          className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#111111] bg-white text-[#111111] transition hover:bg-[#FFD54F]"
          data-testid="month-prev-btn"
          onClick={() => onChange(shiftMonthKey(month, -1))}
          type="button"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      )}

      <span
        className="font-display inline-flex items-center gap-1.5 px-2 text-sm font-bold text-[#FAF8F4]"
        data-testid="month-picker-label"
      >
        <Calendar className="h-3.5 w-3.5 text-[#FFD54F]" />
        {isAll ? "Semua Bulan" : formatMonthLabel(month)}
      </span>

      {!isAll && (
        <button
          aria-label="Bulan berikutnya"
          className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#111111] bg-white text-[#111111] transition hover:bg-[#FFD54F]"
          data-testid="month-next-btn"
          onClick={() => onChange(shiftMonthKey(month, 1))}
          type="button"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      )}

      {allowAll ? (
        <button
          className={`rounded-full border-2 border-[#111111] px-2.5 py-0.5 text-[11px] font-extrabold ${
            isAll
              ? "bg-[#FFD54F] text-[#111111]"
              : "bg-[#161618] text-[#D0CCDC] hover:bg-[#2F2F38]"
          }`}
          data-testid="month-toggle-all-btn"
          onClick={() => {
            if (isAll) {
              const now = new Date();
              onChange(
                `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
              );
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
