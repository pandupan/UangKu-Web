import { env } from "cloudflare:workers";
import { calculateBudgetProgress } from "@/lib/accounting";
import {
  ApiError,
  handleApiError,
  parseMonthRange,
  readJsonBody,
  requireSession,
  withTimingJson,
} from "@/lib/api-helpers";
import { upsertBudgetSchema } from "@/lib/api-types";
import {
  applyPrivateNoStore,
  BUDGET_WITH_CATEGORY_SELECT,
  ServerTiming,
} from "@/lib/perf";
import { createPrismaClient } from "@/lib/prisma";

export async function GET(request: Request): Promise<Response> {
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  try {
    const { user } = await timing.measure("auth", () =>
      requireSession(request)
    );
    const url = new URL(request.url);
    const { month, start, end } = parseMonthRange(
      url.searchParams.get("month")
    );

    const prisma = createPrismaClient(env.DB);
    const [budgets, expenseTransactions] = await timing.measure("db", () =>
      Promise.all([
        prisma.budget.findMany({
          where: { userId: user.id, month },
          select: BUDGET_WITH_CATEGORY_SELECT,
          orderBy: { category: { name: "asc" } },
        }),
        prisma.transaction.findMany({
          where: {
            userId: user.id,
            type: "EXPENSE",
            date: { gte: start, lt: end },
            categoryId: { not: null },
          },
          select: { categoryId: true, amount: true },
        }),
      ])
    );

    const spentByCategory = new Map<string, number>();
    for (const tx of expenseTransactions) {
      if (tx.categoryId) {
        spentByCategory.set(
          tx.categoryId,
          (spentByCategory.get(tx.categoryId) ?? 0) + tx.amount
        );
      }
    }

    const enrichedBudgets = budgets.map((budget) => {
      const spent = spentByCategory.get(budget.categoryId) ?? 0;
      const progress = calculateBudgetProgress(spent, budget.limitAmount);
      return {
        ...budget,
        ...progress,
      };
    });

    stopTotal();
    return withTimingJson({ month, budgets: enrichedBudgets }, timing);
  } catch (error) {
    stopTotal();
    return applyPrivateNoStore(timing.apply(handleApiError(error)));
  }
}

export async function POST(request: Request): Promise<Response> {
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  try {
    const [{ user }, body] = await Promise.all([
      timing.measure("auth", () => requireSession(request)),
      readJsonBody(request),
    ]);
    const parsed = upsertBudgetSchema.parse(body);
    const { start, end } = parseMonthRange(parsed.month);

    const prisma = createPrismaClient(env.DB);
    const [category, expenses] = await timing.measure("db_check", () =>
      Promise.all([
        prisma.category.findUnique({
          where: { id: parsed.categoryId },
          select: { id: true, userId: true },
        }),
        prisma.transaction.findMany({
          where: {
            userId: user.id,
            type: "EXPENSE",
            categoryId: parsed.categoryId,
            date: { gte: start, lt: end },
          },
          select: { amount: true },
        }),
      ])
    );

    if (!category || category.userId !== user.id) {
      throw new ApiError(404, "Kategori tidak ditemukan.");
    }

    const budget = await timing.measure("db_upsert", () =>
      prisma.budget.upsert({
        where: {
          userId_categoryId_month: {
            userId: user.id,
            categoryId: parsed.categoryId,
            month: parsed.month,
          },
        },
        update: { limitAmount: parsed.limitAmount },
        create: {
          userId: user.id,
          categoryId: parsed.categoryId,
          month: parsed.month,
          limitAmount: parsed.limitAmount,
        },
        select: BUDGET_WITH_CATEGORY_SELECT,
      })
    );

    const spent = expenses.reduce((sum, tx) => sum + tx.amount, 0);
    const progress = calculateBudgetProgress(spent, budget.limitAmount);

    stopTotal();
    return withTimingJson(
      {
        budget: {
          ...budget,
          ...progress,
        },
      },
      timing,
      { status: 201 }
    );
  } catch (error) {
    stopTotal();
    return applyPrivateNoStore(timing.apply(handleApiError(error)));
  }
}
