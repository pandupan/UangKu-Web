import { getCurrentMonthKey, shiftMonthKey, toDateKey } from "./dates";
import { ApiError } from "./http";

export interface Period {
  end: Date;
  start: Date;
}

export const MONTH_REGEX = /^20\d{2}-(?:0[1-9]|1[0-2])$/u;
const DATE_REGEX = /^(?:20\d{2}|2100)-\d{2}-\d{2}$/u;
const DATE_TIME_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/u;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Awal sebuah hari menurut WIB. */
export function startOfDayWib(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00+07:00`);
}

export function shiftDateKey(dateKey: string, days: number): string {
  return toDateKey(new Date(startOfDayWib(dateKey).getTime() + days * DAY_MS));
}

/** Tanggal kalender yang benar-benar ada, tahun 2000 sampai 2100. */
export function isCalendarDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00Z`);
  return (
    DATE_REGEX.test(value) &&
    !Number.isNaN(date.getTime()) &&
    date.toISOString().startsWith(value)
  );
}

export function dateRange(startDate: string, endDate: string): Period {
  return {
    start: startOfDayWib(startDate),
    end: startOfDayWib(shiftDateKey(endDate, 1)),
  };
}

/** Batas satu bulan menurut WIB. Tanpa masukan berarti bulan berjalan. */
export function monthRange(input?: string | null): Period & { month: string } {
  const month = input?.trim() || getCurrentMonthKey();
  if (!MONTH_REGEX.test(month)) {
    throw new ApiError(400, "Format parameter bulan harus YYYY-MM.");
  }
  return {
    month,
    start: startOfDayWib(`${month}-01`),
    end: startOfDayWib(`${shiftMonthKey(month, 1)}-01`),
  };
}

/**
 * Waktu sebuah catatan. Tanggal tanpa jam disimpan pukul 12.00 UTC supaya tetap
 * di hari yang sama, baik dibaca sebagai UTC maupun WIB.
 */
export function parseTransactionDate(input?: string | null): Date {
  const value = input?.trim() || toDateKey();
  const isDateOnly = value.length === 10;
  const date = new Date(isDateOnly ? `${value}T12:00:00Z` : value);
  const isReadable = isDateOnly || DATE_TIME_REGEX.test(value);
  if (
    !(isReadable && isCalendarDate(value.slice(0, 10))) ||
    Number.isNaN(date.getTime())
  ) {
    throw new ApiError(400, "Tanggal transaksi tidak valid.");
  }
  return date;
}
