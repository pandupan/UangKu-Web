import type { DebtStatusValue, TransactionTypeValue } from "@/lib/accounting";
import { getCurrentMonthKey } from "@/lib/dates";

/** Saringan halaman Transaksi. Semuanya disimpan di URL, dan yang kosong tidak ditulis. */
export interface TransactionFilters {
  categoryId: string;
  /** "1" berarti hanya catatan berdua. */
  couple: string;
  debtStatus: DebtStatusValue | "";
  friendId: string;
  /** "YYYY-MM" atau "ALL". */
  month: string;
  q: string;
  type: TransactionTypeValue | "";
  walletId: string;
}

export type FilterChanges = Partial<Record<keyof TransactionFilters, string>>;

/** Yang diatur dari lembar "Saring" dan ikut dihitung di tombolnya. */
export const SHEET_FILTERS = [
  "walletId",
  "categoryId",
  "debtStatus",
  "friendId",
  "couple",
] as const satisfies readonly (keyof TransactionFilters)[];

const MONTH_REGEX = /^\d{4}-(?:0[1-9]|1[0-2])$/u;
const TYPES = ["INCOME", "EXPENSE", "TRANSFER", "DEBT", "RECEIVABLE"] as const;
const DEBT_STATUSES = ["UNPAID", "PENDING_CONFIRMATION", "SETTLED"] as const;

export function parseFilters(
  params: Pick<URLSearchParams, "get">
): TransactionFilters {
  const read = (name: string) => params.get(name)?.trim() ?? "";
  const readOption = <T extends string>(name: string, options: readonly T[]) =>
    options.find((option) => option === read(name).toUpperCase()) ?? "";

  const type = readOption("type", TYPES);
  const debtStatus = readOption("debtStatus", DEBT_STATUSES);
  const friendId = read("friendId");
  const month = read("month").toUpperCase();
  // Hutang lama tetap penting, jadi tanpa bulan di URL semuanya ditampilkan.
  const isAboutDebt =
    type === "DEBT" || type === "RECEIVABLE" || debtStatus || friendId;

  return {
    categoryId: read("categoryId"),
    couple: read("couple") === "1" ? "1" : "",
    debtStatus,
    friendId,
    month:
      month === "ALL" || MONTH_REGEX.test(month)
        ? month
        : (isAboutDebt && "ALL") || getCurrentMonthKey(),
    q: read("q") || read("search"),
    type,
    walletId: read("walletId"),
  };
}

/** Menerapkan perubahan ke query URL. Nilai kosong menghapus saringannya. */
export function applyFilters(query: string, changes: FilterChanges): string {
  const params = new URLSearchParams(query);
  for (const [name, value] of Object.entries(changes)) {
    if (value) {
      params.set(name, value);
    } else {
      params.delete(name);
    }
  }
  if ("q" in changes) {
    params.delete("search");
  }
  return params.toString();
}

export function toApiQuery(filters: TransactionFilters): string {
  const { couple, debtStatus, month, q, ...rest } = filters;
  return applyFilters("", {
    ...rest,
    coupleOnly: couple && "true",
    // Yang menunggu konfirmasi juga belum lunas.
    debtStatus: debtStatus === "UNPAID" ? "UNSETTLED" : debtStatus,
    month: month === "ALL" ? "" : month,
    search: q,
  } as FilterChanges);
}

/** Bulan yang perlu dibuka supaya catatan yang baru disimpan terlihat, atau `null`. */
export function getMonthToReveal(
  month: string,
  savedDates: readonly string[] | undefined
): string | null {
  const savedMonths = new Set(savedDates?.map((date) => date.slice(0, 7)));
  if (month === "ALL" || savedMonths.size === 0 || savedMonths.has(month)) {
    return null;
  }
  const [first] = savedMonths;
  return savedMonths.size === 1 ? first : "ALL";
}
