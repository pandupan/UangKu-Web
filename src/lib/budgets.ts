import type { BudgetProgressResult } from "./accounting";
import { calculateBudgetProgress } from "./accounting";
import type { CategoryItem } from "./columns";
import { categoryJson } from "./columns";
import type { Query } from "./d1";
import { formatD1Timestamp, query, writeAll } from "./d1";
import { ApiError } from "./http";
import { monthRange } from "./period";
import { PERSONAL_EXPENSE } from "./sql";

export interface BudgetItem extends BudgetProgressResult {
  category: CategoryItem;
  categoryId: string;
  id: string;
  month: string;
  userId: string;
}

/** Anggaran sebulan beserta pemakaiannya. Hanya porsi sendiri yang dihitung terpakai. */
export function budgetsQuery(
  db: D1Database,
  userId: string,
  month: string
): Query<BudgetItem[]> {
  const { start, end } = monthRange(month);
  return query(
    db
      .prepare(
        `SELECT b."id", b."userId", b."categoryId", b."month", b."limitAmount",
           ${categoryJson("c")} AS "category", COALESCE(spent."amount", 0) AS "spent"
         FROM "Budget" b JOIN "Category" c ON c."id" = b."categoryId"
         LEFT JOIN (
           SELECT t."categoryId", SUM(${PERSONAL_EXPENSE}) AS "amount" FROM "Transaction" t
           WHERE t."userId" = ?1 AND t."type" = 'EXPENSE' AND t."date" >= ?3 AND t."date" < ?4
           GROUP BY t."categoryId"
         ) spent ON spent."categoryId" = b."categoryId"
         WHERE b."userId" = ?1 AND b."month" = ?2 ORDER BY c."name"`
      )
      .bind(userId, month, formatD1Timestamp(start), formatD1Timestamp(end)),
    (rows: (BudgetItem & { category: string; spent: number })[]) =>
      rows.map(({ category, spent, ...budget }) => ({
        ...budget,
        category: JSON.parse(category),
        ...calculateBudgetProgress(spent, budget.limitAmount),
      }))
  );
}

/** Membuat atau mengganti batas anggaran satu kategori. */
export async function saveBudget(
  db: D1Database,
  userId: string,
  input: { categoryId: string; limitAmount: number; month: string }
): Promise<BudgetItem> {
  const { categoryId, limitAmount, month } = input;
  const budgets = budgetsQuery(db, userId, month);
  const [, result] = await writeAll(db, [
    db
      .prepare(
        `INSERT INTO "Budget" ("id", "userId", "categoryId", "month", "limitAmount", "createdAt", "updatedAt")
         SELECT ?1, ?2, "id", ?4, ?5, ?6, ?6 FROM "Category" WHERE "id" = ?3 AND "userId" = ?2
         ON CONFLICT ("userId", "categoryId", "month")
         DO UPDATE SET "limitAmount" = ?5, "updatedAt" = ?6`
      )
      .bind(
        crypto.randomUUID(),
        userId,
        categoryId,
        month,
        limitAmount,
        formatD1Timestamp()
      ),
    budgets.statement,
  ]);
  const saved = budgets
    .read(result.results as never[])
    .find((budget) => budget.categoryId === categoryId);
  if (!saved) {
    throw new ApiError(404, "Kategori tidak ditemukan.");
  }
  return saved;
}
