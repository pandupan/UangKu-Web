import { env } from "cloudflare:workers";
import { calculateBudgetProgress } from "@/lib/accounting";
import {
  ApiError,
  handleApiError,
  parseMonthRange,
  readJsonBody,
  requireSession,
} from "@/lib/api-helpers";
import { upsertBudgetSchema } from "@/lib/api-types";
import { createPrismaClient } from "@/lib/prisma";

export async function GET(request: Request): Promise<Response> {
  try {
    const { user } = await requireSession(request);
    const url = new URL(request.url);
    const { month, start, end } = parseMonthRange(
      url.searchParams.get("month")
    );

    const prisma = createPrismaClient(env.DB);
    const [budgets, expenseTransactions] = await Promise.all([
      prisma.budget.findMany({
        where: { userId: user.id, month },
        include: { category: true },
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
    ]);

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

    return Response.json({ month, budgets: enrichedBudgets });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const { user } = await requireSession(request);
    const body = await readJsonBody(request);
    const parsed = upsertBudgetSchema.parse(body);

    const prisma = createPrismaClient(env.DB);
    const category = await prisma.category.findUnique({
      where: { id: parsed.categoryId },
    });

    if (!category || category.userId !== user.id) {
      throw new ApiError(404, "Kategori tidak ditemukan.");
    }

    const budget = await prisma.budget.upsert({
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
      include: { category: true },
    });

    const { start, end } = parseMonthRange(parsed.month);
    const expenses = await prisma.transaction.findMany({
      where: {
        userId: user.id,
        type: "EXPENSE",
        categoryId: parsed.categoryId,
        date: { gte: start, lt: end },
      },
      select: { amount: true },
    });

    const spent = expenses.reduce((sum, tx) => sum + tx.amount, 0);
    const progress = calculateBudgetProgress(spent, budget.limitAmount);

    return Response.json(
      {
        budget: {
          ...budget,
          ...progress,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
