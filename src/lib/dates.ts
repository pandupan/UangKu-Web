/**
 * Tanggal UangKU memakai WIB (UTC+7, tanpa jam musim panas).
 * Format tanggal: "YYYY-MM-DD". Format bulan: "YYYY-MM".
 */

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/u;

const MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;
const DAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

export const MONTH_NAMES: readonly string[] = MONTHS;
/** Mulai dari Minggu, sama seperti `Date.getUTCDay()`. */
export const DAY_NAMES: readonly string[] = DAYS;

/** Tanggal WIB dari sebuah waktu. Teks yang tidak bisa dibaca menghasilkan hari ini. */
export function toDateKey(value: string | Date = new Date()): string {
  if (typeof value === "string" && DATE_ONLY_REGEX.test(value.trim())) {
    return value.trim();
  }
  const time = new Date(value).getTime();
  const safeTime = Number.isNaN(time) ? Date.now() : time;
  return new Date(safeTime + WIB_OFFSET_MS).toISOString().slice(0, 10);
}

export function getTodayDateInput(): string {
  return toDateKey();
}

export function getCurrentMonthKey(): string {
  return toDateKey().slice(0, 7);
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [year, month] = monthKey.split("-").map(Number);
  if (!(year && month)) {
    return getCurrentMonthKey();
  }
  return new Date(Date.UTC(year, month - 1 + delta, 1))
    .toISOString()
    .slice(0, 7);
}

/** Menggeser tanggal "YYYY-MM-DD" sebanyak `days` hari. */
export function shiftDateKey(dateKey: string, days: number): string {
  return new Date(Date.parse(dateKey) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

/** "2026-12" menjadi "Desember 2026". */
export function formatMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split("-");
  const name = MONTHS[Number(month) - 1];
  return name ? `${name} ${year}` : monthKey;
}

/** "25 Des 2026". Teks yang tidak bisa dibaca dikembalikan apa adanya. */
export function formatDateID(value: string): string {
  if (Number.isNaN(new Date(value).getTime())) {
    return value;
  }
  const [year, month, day] = toDateKey(value).split("-").map(Number);
  return `${day} ${MONTHS[month - 1].slice(0, 3)} ${year}`;
}

/** Judul kelompok per hari: "Hari ini", "Kemarin", atau "Jumat, 25 Des". */
export function formatDayLabel(value: string): string {
  const key = toDateKey(value);
  const today = toDateKey();
  if (key === today) {
    return "Hari ini";
  }
  if (key === shiftDateKey(today, -1)) {
    return "Kemarin";
  }
  const weekday = DAYS[new Date(`${key}T00:00:00Z`).getUTCDay()];
  const label = formatDateID(key);
  const sameYear = key.slice(0, 4) === today.slice(0, 4);
  return `${weekday}, ${sameYear ? label.slice(0, -5) : label}`;
}
