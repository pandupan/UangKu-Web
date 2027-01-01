import type { Query } from "./d1";
import { formatD1Timestamp, query } from "./d1";
import type { Period } from "./period";
import { PERSONAL_EXPENSE, PERSONAL_INCOME, PERSONAL_SCOPE } from "./sql";

export interface DayTotal {
  date: string;
  expense: number;
  income: number;
}

export interface CategorySpending {
  amount: number;
  categoryId: string | null;
  color: string;
  icon: string;
  name: string;
}

const IN_PERIOD = `${PERSONAL_SCOPE} AND t."date" >= ?2 AND t."date" < ?3`;

function periodQuery<T>(
  db: D1Database,
  sql: string,
  userId: string,
  { end, start }: Period
): Query<T[]> {
  return query(
    db
      .prepare(sql)
      .bind(userId, formatD1Timestamp(start), formatD1Timestamp(end)),
    (rows: T[]) => rows
  );
}

/** Pemasukan dan pengeluaran per hari menurut WIB. Hari kosong tidak ikut. */
export const dailyTotalsQuery = (
  db: D1Database,
  userId: string,
  period: Period
) =>
  periodQuery<DayTotal>(
    db,
    `SELECT date(t."date", '+7 hours') AS "date",
       SUM(${PERSONAL_INCOME}) AS "income", SUM(${PERSONAL_EXPENSE}) AS "expense"
     FROM "Transaction" t WHERE ${IN_PERIOD} AND t."type" IN ('INCOME', 'EXPENSE')
     GROUP BY 1 HAVING "income" > 0 OR "expense" > 0 ORDER BY 1`,
    userId,
    period
  );

/**
 * Pengeluaran per kategori, dari yang terbesar. Digabung menurut nama karena
 * catatan bayar masing-masing dari pasangan memakai kategori milik pasangan.
 */
export const categorySpendingQuery = (
  db: D1Database,
  userId: string,
  period: Period
) =>
  periodQuery<CategorySpending>(
    db,
    `SELECT COALESCE(MAX(iif(c."userId" = ?1, c."id", NULL)), MAX(c."id")) AS "categoryId",
       COALESCE(c."name", 'Tanpa Kategori') AS "name",
       COALESCE(c."color", '#94A3B8') AS "color", COALESCE(c."icon", 'tag') AS "icon",
       SUM(${PERSONAL_EXPENSE}) AS "amount"
     FROM "Transaction" t LEFT JOIN "Category" c ON c."id" = t."categoryId"
     WHERE ${IN_PERIOD} AND t."type" = 'EXPENSE'
     GROUP BY c."name" HAVING "amount" > 0 ORDER BY "amount" DESC`,
    userId,
    period
  );
