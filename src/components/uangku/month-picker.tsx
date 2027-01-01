"use client";

import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import {
  formatMonthLabel,
  getCurrentMonthKey,
  MONTH_NAMES,
  shiftMonthKey,
} from "@/lib/dates";
import { Sheet } from "./sheet";

/** Pemilih bulan. Nilai "ALL" berarti semua bulan (hanya bila `allowAll`). */
export function MonthPicker({
  allowAll = false,
  month,
  onChange,
}: {
  allowAll?: boolean;
  month: string;
  onChange: (month: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const isAll = month === "ALL";
  const [name, year] = formatMonthLabel(month).split(" ");
  const isThisYear = year === getCurrentMonthKey().slice(0, 4);

  return (
    <div className="flex items-center gap-1">
      {isAll ? null : (
        <button
          aria-label="Bulan sebelumnya"
          className="icon-btn hidden md:inline-flex"
          data-testid="month-prev-btn"
          onClick={() => onChange(shiftMonthKey(month, -1))}
          type="button"
        >
          <ChevronLeft aria-hidden="true" className="h-5 w-5" />
        </button>
      )}
      <button
        aria-haspopup="dialog"
        className="chip"
        data-testid="month-picker-btn"
        onClick={() => setOpen(true)}
        type="button"
      >
        <span className="sr-only">Pilih bulan, sekarang </span>
        <span data-testid="month-picker-label">
          {isAll ? (
            "Semua bulan"
          ) : (
            <>
              {name}
              <span className={isThisYear ? "max-md:sr-only" : ""}>
                {" "}
                {year}
              </span>
            </>
          )}
        </span>
        <ChevronDown aria-hidden="true" className="h-4 w-4" />
      </button>
      {isAll ? null : (
        <button
          aria-label="Bulan berikutnya"
          className="icon-btn hidden md:inline-flex"
          data-testid="month-next-btn"
          onClick={() => onChange(shiftMonthKey(month, 1))}
          type="button"
        >
          <ChevronRight aria-hidden="true" className="h-5 w-5" />
        </button>
      )}
      <Sheet
        onClose={() => setOpen(false)}
        open={open}
        size="sm"
        testId="month-picker-sheet"
        title="Lihat bulan"
      >
        <MonthGrid
          allowAll={allowAll}
          month={month}
          onPick={(next) => {
            setOpen(false);
            onChange(next);
          }}
        />
      </Sheet>
    </div>
  );
}

function MonthGrid({
  allowAll,
  month,
  onPick,
}: {
  allowAll: boolean;
  month: string;
  onPick: (month: string) => void;
}) {
  const [year, setYear] = useState(() =>
    Number((month === "ALL" ? getCurrentMonthKey() : month).slice(0, 4))
  );

  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between">
        <button
          aria-label="Tahun sebelumnya"
          className="icon-btn"
          data-testid="month-year-prev"
          onClick={() => setYear(year - 1)}
          type="button"
        >
          <ChevronLeft aria-hidden="true" className="h-5 w-5" />
        </button>
        <p aria-live="polite" className="font-display text-xl font-semibold">
          {year}
        </p>
        <button
          aria-label="Tahun berikutnya"
          className="icon-btn"
          data-testid="month-year-next"
          onClick={() => setYear(year + 1)}
          type="button"
        >
          <ChevronRight aria-hidden="true" className="h-5 w-5" />
        </button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {MONTH_NAMES.map((name, index) => {
          const key = `${year}-${String(index + 1).padStart(2, "0")}`;
          return (
            <button
              aria-pressed={key === month}
              className="chip px-2"
              data-testid={`month-option-${key}`}
              key={key}
              onClick={() => onPick(key)}
              type="button"
            >
              {name}
            </button>
          );
        })}
      </div>
      {allowAll ? (
        <button
          aria-pressed={month === "ALL"}
          className="chip"
          data-testid="month-toggle-all-btn"
          onClick={() => onPick("ALL")}
          type="button"
        >
          Semua bulan
        </button>
      ) : null}
    </div>
  );
}
