import { env } from "cloudflare:workers";
import {
  ApiError,
  assertWalletUsableByUser,
  getUserActiveCoupleSpace,
  handleApiError,
  readJsonBody,
  requireSession,
  withTimingJson,
} from "@/lib/api-helpers";
import { createRecurringSchema } from "@/lib/api-types";
import {
  applyPrivateNoStore,
  CATEGORY_ITEM_SELECT,
  ServerTiming,
  WALLET_REF_SELECT,
} from "@/lib/perf";
import type { AppPrismaClient } from "@/lib/prisma";
import { createPrismaClient } from "@/lib/prisma";
import { getTodayWibYmd } from "@/lib/recurring";

const RECURRING_SELECT = {
  id: true,
  userId: true,
  walletId: true,
  targetWalletId: true,
  categoryId: true,
  type: true,
  amount: true,
  description: true,
  frequency: true,
  dayOfMonth: true,
  dayOfWeek: true,
  nextRunDate: true,
  lastRunDate: true,
  isActive: true,
  wallet: { select: WALLET_REF_SELECT },
  targetWallet: { select: WALLET_REF_SELECT },
  category: { select: CATEGORY_ITEM_SELECT },
} as const;

async function assertCategoryOwnedByUser(
  prisma: AppPrismaClient,
  categoryId: string | null | undefined,
  userId: string
): Promise<string | null> {
  if (!categoryId) {
    return null;
  }
  const category = await prisma.category.findUnique({
    where: { id: categoryId },
    select: { id: true, userId: true },
  });
  if (!category || category.userId !== userId) {
    throw new ApiError(400, "Kategori tidak ditemukan.");
  }
  return category.id;
}

export async function GET(request: Request): Promise<Response> {
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  try {
    const { user } = await timing.measure("auth", () =>
      requireSession(request)
    );
    const prisma = createPrismaClient(env.DB);

    const items = await timing.measure("db", () =>
      prisma.recurringTransaction.findMany({
        where: { userId: user.id },
        select: RECURRING_SELECT,
        orderBy: [
          { isActive: "desc" },
          { nextRunDate: "asc" },
          { createdAt: "desc" },
        ],
      })
    );

    stopTotal();
    return withTimingJson({ items }, timing);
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
    const parsed = createRecurringSchema.parse(body);

    const prisma = createPrismaClient(env.DB);
    const activeSpace = await timing.measure("db_space", () =>
      getUserActiveCoupleSpace(prisma, user.id)
    );
    const activeSpaceId = activeSpace?.id ?? null;

    const [, , validCategoryId] = await timing.measure("db_validate", () =>
      Promise.all([
        assertWalletUsableByUser(
          prisma,
          parsed.walletId,
          user.id,
          activeSpaceId
        ),
        parsed.type === "TRANSFER" && parsed.targetWalletId
          ? assertWalletUsableByUser(
              prisma,
              parsed.targetWalletId,
              user.id,
              activeSpaceId
            )
          : Promise.resolve(null),
        parsed.type === "TRANSFER"
          ? Promise.resolve(null)
          : assertCategoryOwnedByUser(prisma, parsed.categoryId, user.id),
      ])
    );

    const nextRunDate = parsed.startDate ?? getTodayWibYmd();
    const dayOfMonth =
      parsed.frequency === "MONTHLY"
        ? (parsed.dayOfMonth ?? Number(nextRunDate.slice(8, 10)))
        : null;
    const dayOfWeek =
      parsed.frequency === "WEEKLY"
        ? (parsed.dayOfWeek ??
          new Date(`${nextRunDate}T12:00:00.000Z`).getUTCDay())
        : null;

    const item = await timing.measure("db_create", () =>
      prisma.recurringTransaction.create({
        data: {
          userId: user.id,
          walletId: parsed.walletId,
          targetWalletId:
            parsed.type === "TRANSFER" ? (parsed.targetWalletId ?? null) : null,
          categoryId: parsed.type === "TRANSFER" ? null : validCategoryId,
          type: parsed.type,
          amount: parsed.amount,
          description: parsed.description,
          frequency: parsed.frequency,
          dayOfMonth,
          dayOfWeek,
          nextRunDate,
          isActive: parsed.isActive ?? true,
        },
        select: RECURRING_SELECT,
      })
    );

    stopTotal();
    return withTimingJson({ item }, timing, { status: 201 });
  } catch (error) {
    stopTotal();
    return applyPrivateNoStore(timing.apply(handleApiError(error)));
  }
}
