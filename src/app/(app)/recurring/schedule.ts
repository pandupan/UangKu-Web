import { mutate } from "swr";
import { dispatchUangkuRefresh } from "@/components/uangku/api";
import type { RecurringFrequency } from "@/components/uangku/types";
import { DAY_NAMES, getTodayDateInput } from "@/lib/dates";
import { DASHBOARD_ENDPOINT } from "@/lib/site";

const DAY_MS = 24 * 60 * 60 * 1000;

/** `day` adalah tanggal 1 sampai 31 untuk bulanan, atau 0 (Minggu) sampai 6 untuk mingguan. */
export interface Schedule {
  day: number;
  frequency: RecurringFrequency;
}

/** "Tiap hari", "Tiap Senin", atau "Tiap tanggal 25". */
export function describeSchedule({ day, frequency }: Schedule): string {
  if (frequency === "DAILY") {
    return "Tiap hari";
  }
  return frequency === "WEEKLY"
    ? `Tiap ${DAY_NAMES[day]}`
    : `Tiap tanggal ${day}`;
}

/** Hari dalam minggu atau tanggal dalam bulan dari "YYYY-MM-DD". */
export function getScheduleDay(
  frequency: RecurringFrequency,
  dateKey: string
): number {
  const date = new Date(`${dateKey}T00:00:00Z`);
  return frequency === "WEEKLY" ? date.getUTCDay() : date.getUTCDate();
}

/** Tanggal terdekat, bisa hari ini, yang cocok dengan jadwalnya. */
export function getFirstRunDate(
  { day, frequency }: Schedule,
  today = getTodayDateInput()
): string {
  let time = new Date(`${today}T00:00:00Z`).getTime();
  const matches = () => {
    const date = new Date(time);
    if (frequency === "WEEKLY") {
      return date.getUTCDay() === day;
    }
    // Tanggal 29 sampai 31 jatuh di hari terakhir pada bulan yang lebih pendek.
    const isLastDay = new Date(time + DAY_MS).getUTCDate() === 1;
    return date.getUTCDate() === day || (isLastDay && date.getUTCDate() < day);
  };
  while (frequency !== "DAILY" && !matches()) {
    time += DAY_MS;
  }
  return new Date(time).toISOString().slice(0, 10);
}

/** Server mencatat jadwal yang jatuh tempo saat data Beranda dibaca, jadi data itu dimuat lebih dulu. */
export async function refreshSchedules(nextRunDate: string): Promise<void> {
  if (nextRunDate <= getTodayDateInput()) {
    await mutate(DASHBOARD_ENDPOINT);
  }
  dispatchUangkuRefresh();
}
