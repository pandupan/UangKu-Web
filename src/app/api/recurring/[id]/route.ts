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
import type { UpdateRecurringInput } from "@/lib/api-types";
import { updateRecurringSchema } from "@/lib/api-types";
import { ServerTiming } from "@/lib/perf";
import type { AppPrismaClient } from "@/lib/prisma";
import { createPrismaClient } from "@/lib/prisma";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const RECURRING_INCLUDE = {
  wallet: true,
  targetWallet: true,
  category: true,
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

function resolveNextScheduleFields(
  existing: {
    dayOfMonth: number | null;
    dayOfWeek: number | null;
    frequency: "DAILY" | "WEEKLY" | "MONTHLY";
    nextRunDate: string;
  },
  parsed: UpdateRecurringInput
) {
  const nextFrequency = parsed.frequency ?? existing.frequency;
  const nextRunDate = parsed.nextRunDate ?? existing.nextRunDate;

  let dayOfMonth: number | null = null;
  let dayOfWeek: number | null = null;

  if (nextFrequency === "MONTHLY") {
    dayOfMonth =
      parsed.dayOfMonth === undefined ? existing.dayOfMonth : parsed.dayOfMonth;
    if (dayOfMonth === null) {
      dayOfMonth = Number(nextRunDate.slice(8, 10));
    }
  } else if (nextFrequency === "WEEKLY") {
    dayOfWeek =
      parsed.dayOfWeek === undefined ? existing.dayOfWeek : parsed.dayOfWeek;
    if (dayOfWeek === null) {
      dayOfWeek = new Date(`${nextRunDate}T12:00:00.000Z`).getUTCDay();
    }
  }

  return { frequency: nextFrequency, dayOfMonth, dayOfWeek, nextRunDate };
}

export async function PATCH(
  request: Request,
  context: RouteContext
): Promise<Response> {
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  try {
    const [{ user }, { id }, body] = await Promise.all([
      timing.measure("auth", () => requireSession(request)),
      context.params,
      readJsonBody(request),
    ]);
    const parsed = updateRecurringSchema.parse(body);

    const prisma = createPrismaClient(env.DB);
    const [existing, activeSpace] = await timing.measure("db_read", () =>
      Promise.all([
        prisma.recurringTransaction.findUnique({ where: { id } }),
        getUserActiveCoupleSpace(prisma, user.id),
      ])
    );

    if (!existing || existing.userId !== user.id) {
      throw new ApiError(404, "Transaksi berulang tidak ditemukan.");
    }

    const nextType = parsed.type ?? existing.type;
    const nextWalletId =
      parsed.walletId === undefined ? existing.walletId : parsed.walletId;
    const requestedTargetWalletId =
      parsed.targetWalletId === undefined
        ? existing.targetWalletId
        : parsed.targetWalletId;
    const nextTargetWalletId =
      nextType === "TRANSFER" ? requestedTargetWalletId : null;
    const rawCategoryId =
      parsed.categoryId === undefined ? existing.categoryId : parsed.categoryId;

    if (!nextWalletId) {
      throw new ApiError(400, "Dompet wajib dipilih.");
    }
    if (nextType === "TRANSFER") {
      if (!nextTargetWalletId) {
        throw new ApiError(
          400,
          "Dompet tujuan wajib dipilih untuk Transfer berulang."
        );
      }
      if (nextTargetWalletId === nextWalletId) {
        throw new ApiError(
          400,
          "Dompet asal dan Dompet tujuan tidak boleh sama."
        );
      }
    }

    const activeSpaceId = activeSpace?.id ?? null;
    const [, , validCategoryId] = await timing.measure("db_validate", () =>
      Promise.all([
        assertWalletUsableByUser(prisma, nextWalletId, user.id, activeSpaceId),
        nextType === "TRANSFER" && nextTargetWalletId
          ? assertWalletUsableByUser(
              prisma,
              nextTargetWalletId,
              user.id,
              activeSpaceId
            )
          : Promise.resolve(null),
        nextType === "TRANSFER"
          ? Promise.resolve(null)
          : assertCategoryOwnedByUser(prisma, rawCategoryId, user.id),
      ])
    );

    const schedule = resolveNextScheduleFields(existing, parsed);
    const item = await timing.measure("db_update", () =>
      prisma.recurringTransaction.update({
        where: { id },
        data: {
          type: nextType,
          amount: parsed.amount ?? existing.amount,
          description: parsed.description ?? existing.description,
          walletId: nextWalletId,
          targetWalletId: nextTargetWalletId,
          categoryId: nextType === "TRANSFER" ? null : validCategoryId,
          frequency: schedule.frequency,
          dayOfMonth: schedule.dayOfMonth,
          dayOfWeek: schedule.dayOfWeek,
          nextRunDate: schedule.nextRunDate,
          isActive:
            parsed.isActive === undefined ? existing.isActive : parsed.isActive,
        },
        include: RECURRING_INCLUDE,
      })
    );

    stopTotal();
    return withTimingJson({ item }, timing);
  } catch (error) {
    stopTotal();
    return timing.apply(handleApiError(error));
  }
}

export async function DELETE(
  request: Request,
  context: RouteContext
): Promise<Response> {
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  try {
    const [{ user }, { id }] = await Promise.all([
      timing.measure("auth", () => requireSession(request)),
      context.params,
    ]);
    const prisma = createPrismaClient(env.DB);

    const existing = await timing.measure("db_read", () =>
      prisma.recurringTransaction.findUnique({
        where: { id },
        select: { id: true, userId: true },
      })
    );

    if (!existing || existing.userId !== user.id) {
      throw new ApiError(404, "Transaksi berulang tidak ditemukan.");
    }

    await timing.measure("db_delete", () =>
      prisma.recurringTransaction.delete({ where: { id } })
    );

    stopTotal();
    return withTimingJson({ deleted: true, id }, timing);
  } catch (error) {
    stopTotal();
    return timing.apply(handleApiError(error));
  }
}
