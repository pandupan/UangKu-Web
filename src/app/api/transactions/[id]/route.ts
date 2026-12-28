import { env } from "cloudflare:workers";
import type { SplitModeValue } from "@/lib/accounting";
import {
  calculateCreationDeltas,
  calculatePatunganSplit,
  invertWalletDeltas,
  mergeWalletDeltas,
} from "@/lib/accounting";
import {
  ApiError,
  applyWalletDeltasInD1,
  assertWalletUsableByUser,
  calculateRecordReversalDeltas,
  findPairedPartnerTransaction,
  getUserActiveCoupleSpace,
  handleApiError,
  parseTransactionDate,
  readJsonBody,
  requireSession,
  resolvePartnerWalletForEachPays,
  serializeTransaction,
  TRANSACTION_INCLUDE,
  toTransactionUndoSnapshot,
  withTimingJson,
} from "@/lib/api-helpers";
import type { UpdateTransactionInput } from "@/lib/api-types";
import { updateTransactionSchema } from "@/lib/api-types";
import { ServerTiming } from "@/lib/perf";
import type { AppPrismaClient } from "@/lib/prisma";
import { createPrismaClient } from "@/lib/prisma";
import { isOwnedStorageKeyPrefix } from "@/lib/rate-limit";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(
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

    const tx = await timing.measure("db_read", () =>
      prisma.transaction.findUnique({
        where: { id },
        include: TRANSACTION_INCLUDE,
      })
    );

    if (!tx) {
      throw new ApiError(404, "Transaksi tidak ditemukan.");
    }

    const isOwner = tx.userId === user.id;
    const isCounterparty = tx.counterpartyUserId === user.id;
    let isCoupleVisible = false;

    if (!(isOwner || isCounterparty) && tx.coupleSpaceId && tx.isCoupleShared) {
      const activeSpace = await timing.measure("db_space", () =>
        getUserActiveCoupleSpace(prisma, user.id)
      );
      isCoupleVisible = activeSpace?.id === tx.coupleSpaceId;
    }

    if (!(isOwner || isCounterparty || isCoupleVisible)) {
      throw new ApiError(403, "Kamu tidak memiliki akses ke transaksi ini.");
    }

    stopTotal();
    return withTimingJson({ transaction: serializeTransaction(tx) }, timing);
  } catch (error) {
    stopTotal();
    return timing.apply(handleApiError(error));
  }
}

function assertTransactionEditable(
  existing: {
    coupleSpace: { status: string } | null;
    debtStatus: string | null;
    linkedTransactionId: string | null;
    userId: string;
  } | null,
  userId: string
): asserts existing is NonNullable<typeof existing> {
  if (!existing || existing.userId !== userId) {
    throw new ApiError(404, "Transaksi tidak ditemukan.");
  }

  if (existing.coupleSpace?.status === "ARCHIVED") {
    throw new ApiError(
      403,
      "Riwayat pada Arsip Ruang Pasangan bersifat baca-saja."
    );
  }

  if (
    existing.debtStatus === "SETTLED" ||
    existing.debtStatus === "PENDING_CONFIRMATION"
  ) {
    throw new ApiError(
      400,
      "Transaksi yang sudah lunas atau sedang menunggu konfirmasi tidak dapat diubah."
    );
  }

  if (existing.linkedTransactionId) {
    throw new ApiError(
      400,
      "Hutang/Piutang hasil Patungan atau pasangan tidak dapat diubah nominalnya langsung; ubah atau hapus transaksi induknya."
    );
  }
}

function pickShareInput(
  parsedValue: number | null | undefined,
  existingValue: number | null,
  amountUnchanged: boolean
): number | null | undefined {
  if (parsedValue !== undefined) {
    return parsedValue;
  }
  return amountUnchanged ? existingValue : undefined;
}

async function resolveEachPaysPatchState(params: {
  activeSpace: Awaited<ReturnType<typeof getUserActiveCoupleSpace>>;
  existing: {
    amount: number;
    partnerShareAmount: number | null;
    partnerWalletId: string | null;
    payerShareAmount: number | null;
  };
  nextAmount: number;
  parsed: UpdateTransactionInput;
  prisma: AppPrismaClient;
}) {
  const { activeSpace, existing, nextAmount, parsed, prisma } = params;
  if (!activeSpace?.partner) {
    throw new ApiError(
      400,
      "Ruang Pasangan aktif bersama pasangan diperlukan untuk mode bayar masing-masing."
    );
  }

  const requestedPartnerWalletId =
    parsed.partnerWalletId === undefined
      ? existing.partnerWalletId
      : parsed.partnerWalletId;

  const partnerWalletId = await resolvePartnerWalletForEachPays(
    prisma,
    activeSpace.partner.id,
    activeSpace.id,
    requestedPartnerWalletId
  );

  const amountUnchanged = nextAmount === existing.amount;
  const payerInput = pickShareInput(
    parsed.payerShareAmount,
    existing.payerShareAmount,
    amountUnchanged
  );
  const partnerInput = pickShareInput(
    parsed.partnerShareAmount,
    existing.partnerShareAmount,
    amountUnchanged
  );

  const split = calculatePatunganSplit(
    nextAmount,
    "EACH_PAYS",
    payerInput,
    partnerInput
  );

  return {
    splitMode: "EACH_PAYS" as const,
    payerShareAmount: split.payerShareAmount,
    partnerShareAmount: split.partnerShareAmount,
    partnerWalletId,
    isCoupleShared: true,
    coupleSpaceId: activeSpace.id,
    counterpartyUserId: activeSpace.partner.id,
    counterpartyName: activeSpace.partner.name,
  };
}

function resolveNoChildrenPatchState(params: {
  activeSpace: Awaited<ReturnType<typeof getUserActiveCoupleSpace>>;
  existing: {
    amount: number;
    coupleSpaceId: string | null;
    counterpartyName: string | null;
    counterpartyUserId: string | null;
    isCoupleShared: boolean;
    partnerShareAmount: number | null;
    partnerWalletId: string | null;
    payerShareAmount: number | null;
    splitMode: SplitModeValue | null;
  };
  nextAmount: number;
  nextType: string;
  parsed: UpdateTransactionInput;
  prisma: AppPrismaClient;
}) {
  const { activeSpace, existing, nextAmount, nextType, parsed, prisma } =
    params;
  const requestedSplitMode =
    nextType === "EXPENSE"
      ? (parsed.splitMode ?? existing.splitMode ?? "NONE")
      : null;

  if (nextType === "EXPENSE" && requestedSplitMode === "EACH_PAYS") {
    return resolveEachPaysPatchState({
      activeSpace,
      existing,
      nextAmount,
      parsed,
      prisma,
    });
  }

  return Promise.resolve({
    splitMode: requestedSplitMode,
    payerShareAmount: null,
    partnerShareAmount: null,
    partnerWalletId: null,
    isCoupleShared:
      parsed.isCoupleShared === undefined
        ? existing.isCoupleShared
        : parsed.isCoupleShared,
    coupleSpaceId: existing.coupleSpaceId,
    counterpartyUserId: existing.counterpartyUserId,
    counterpartyName:
      parsed.counterpartyName === undefined
        ? existing.counterpartyName
        : parsed.counterpartyName,
  });
}

async function syncPatunganSplitOnPatch(params: {
  activeSpace: Awaited<ReturnType<typeof getUserActiveCoupleSpace>>;
  existing: {
    amount: number;
    coupleSpaceId: string | null;
    counterpartyName: string | null;
    counterpartyUserId: string | null;
    description: string;
    id: string;
    isCoupleShared: boolean;
    partnerShareAmount: number | null;
    partnerWalletId: string | null;
    payerShareAmount: number | null;
    splitMode: SplitModeValue | null;
  };
  nextAmount: number;
  nextType: string;
  parsed: UpdateTransactionInput;
  prisma: AppPrismaClient;
}) {
  const { activeSpace, existing, nextAmount, nextType, parsed, prisma } =
    params;
  const linkedChildren = await prisma.transaction.findMany({
    where: { linkedTransactionId: existing.id },
  });

  if (linkedChildren.length === 0) {
    return resolveNoChildrenPatchState({
      activeSpace,
      existing,
      nextAmount,
      nextType,
      parsed,
      prisma,
    });
  }

  if (linkedChildren.some((child) => child.debtStatus !== "UNPAID")) {
    throw new ApiError(
      400,
      "Patungan yang sudah diajukan atau dilunasi tidak dapat diubah."
    );
  }

  const nextSplitMode = parsed.splitMode ?? existing.splitMode;
  if (
    nextType !== "EXPENSE" ||
    (nextSplitMode !== "EQUAL" && nextSplitMode !== "CUSTOM")
  ) {
    throw new ApiError(
      400,
      "Tidak dapat mengubah tipe transaksi Patungan. Hapus dan buat ulang transaksi."
    );
  }

  const { payerShareAmount, partnerShareAmount } = calculatePatunganSplit(
    nextAmount,
    nextSplitMode,
    parsed.payerShareAmount ?? existing.payerShareAmount,
    parsed.partnerShareAmount ?? existing.partnerShareAmount
  );

  const nextDesc = parsed.description ?? existing.description;
  const nextDate = parsed.date ? parseTransactionDate(parsed.date) : undefined;

  await Promise.all(
    linkedChildren.map((child) =>
      prisma.transaction.update({
        where: { id: child.id },
        data: {
          amount: partnerShareAmount,
          description: `Patungan: ${nextDesc}`,
          ...(nextDate === undefined ? {} : { date: nextDate }),
        },
      })
    )
  );

  return {
    splitMode: nextSplitMode,
    payerShareAmount,
    partnerShareAmount,
    partnerWalletId: null,
    isCoupleShared: true,
    coupleSpaceId: existing.coupleSpaceId,
    counterpartyUserId: existing.counterpartyUserId,
    counterpartyName:
      parsed.counterpartyName === undefined
        ? existing.counterpartyName
        : parsed.counterpartyName,
  };
}

function resolvePatchTargets(
  existing: {
    amount: number;
    categoryId: string | null;
    targetWalletId: string | null;
    type: "INCOME" | "EXPENSE" | "TRANSFER" | "DEBT" | "RECEIVABLE";
    walletId: string | null;
  },
  parsed: UpdateTransactionInput
) {
  return {
    nextType: parsed.type ?? existing.type,
    nextAmount: parsed.amount ?? existing.amount,
    nextWalletId:
      parsed.walletId === undefined ? existing.walletId : parsed.walletId,
    nextTargetWalletId:
      parsed.targetWalletId === undefined
        ? existing.targetWalletId
        : parsed.targetWalletId,
    nextCategoryId:
      parsed.categoryId === undefined ? existing.categoryId : parsed.categoryId,
  };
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
    const parsed = updateTransactionSchema.parse(body);

    const prisma = createPrismaClient(env.DB);
    const [existing, activeSpace] = await timing.measure("db_read", () =>
      Promise.all([
        prisma.transaction.findUnique({
          where: { id },
          include: { coupleSpace: true },
        }),
        getUserActiveCoupleSpace(prisma, user.id),
      ])
    );

    assertTransactionEditable(existing, user.id);

    if (
      parsed.receiptKey !== undefined &&
      parsed.receiptKey !== null &&
      parsed.receiptKey !== existing.receiptKey &&
      !isOwnedStorageKeyPrefix(parsed.receiptKey, "receipts", user.id)
    ) {
      throw new ApiError(
        403,
        "Lampiran struk tidak valid atau bukan milikmu.",
        "INVALID_RECEIPT_KEY"
      );
    }

    const activeSpaceId = activeSpace?.id ?? null;
    const {
      nextType,
      nextAmount,
      nextWalletId,
      nextTargetWalletId,
      nextCategoryId,
    } = resolvePatchTargets(existing, parsed);

    if (nextCategoryId && nextType !== "TRANSFER") {
      const category = await timing.measure("db_cat", () =>
        prisma.category.findUnique({
          where: { id: nextCategoryId },
          select: { id: true, userId: true },
        })
      );
      if (!category || category.userId !== user.id) {
        throw new ApiError(400, "Kategori tidak ditemukan.");
      }
    }

    const [, , splitState] = await timing.measure("db_validate", () =>
      Promise.all([
        nextWalletId && nextType !== "DEBT"
          ? assertWalletUsableByUser(
              prisma,
              nextWalletId,
              user.id,
              activeSpaceId
            )
          : Promise.resolve(null),
        nextTargetWalletId && nextType === "TRANSFER"
          ? assertWalletUsableByUser(
              prisma,
              nextTargetWalletId,
              user.id,
              activeSpaceId
            )
          : Promise.resolve(null),
        syncPatunganSplitOnPatch({
          prisma,
          activeSpace,
          existing,
          parsed,
          nextType,
          nextAmount,
        }),
      ])
    );

    const oldDeltas = calculateCreationDeltas({
      userId: existing.userId,
      walletId: existing.walletId,
      targetWalletId: existing.targetWalletId,
      partnerWalletId: existing.partnerWalletId,
      splitMode: existing.splitMode,
      payerShareAmount: existing.payerShareAmount,
      partnerShareAmount: existing.partnerShareAmount,
      type: existing.type,
      amount: existing.amount,
      linkedTransactionId: existing.linkedTransactionId,
    });

    const newDeltas = calculateCreationDeltas({
      userId: existing.userId,
      walletId: nextType === "DEBT" ? null : nextWalletId,
      targetWalletId: nextType === "TRANSFER" ? nextTargetWalletId : null,
      partnerWalletId: splitState.partnerWalletId,
      splitMode: splitState.splitMode,
      payerShareAmount: splitState.payerShareAmount,
      partnerShareAmount: splitState.partnerShareAmount,
      type: nextType,
      amount: nextAmount,
      linkedTransactionId: existing.linkedTransactionId,
    });

    const netDeltas = mergeWalletDeltas([
      ...invertWalletDeltas(oldDeltas),
      ...newDeltas,
    ]);

    const [updated] = await timing.measure("db_update", () =>
      Promise.all([
        prisma.transaction.update({
          where: { id },
          data: {
            type: nextType,
            amount: nextAmount,
            description: parsed.description ?? existing.description,
            date: parsed.date
              ? parseTransactionDate(parsed.date)
              : existing.date,
            walletId: nextType === "DEBT" ? null : nextWalletId,
            targetWalletId: nextType === "TRANSFER" ? nextTargetWalletId : null,
            partnerWalletId: splitState.partnerWalletId,
            categoryId: nextType === "TRANSFER" ? null : nextCategoryId,
            coupleSpaceId: splitState.coupleSpaceId,
            receiptKey:
              parsed.receiptKey === undefined
                ? existing.receiptKey
                : parsed.receiptKey,
            isCoupleShared: splitState.isCoupleShared,
            splitMode: splitState.splitMode,
            payerShareAmount: splitState.payerShareAmount,
            partnerShareAmount: splitState.partnerShareAmount,
            counterpartyUserId: splitState.counterpartyUserId,
            counterpartyName: splitState.counterpartyName,
          },
          include: TRANSACTION_INCLUDE,
        }),
        applyWalletDeltasInD1(env.DB, netDeltas),
      ])
    );

    stopTotal();
    return withTimingJson(
      { transaction: serializeTransaction(updated) },
      timing
    );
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

    const [existing, splitChildren] = await timing.measure("db_read", () =>
      Promise.all([
        prisma.transaction.findUnique({
          where: { id },
          include: { coupleSpace: true },
        }),
        prisma.transaction.findMany({
          where: { linkedTransactionId: id },
          include: { coupleSpace: true },
        }),
      ])
    );

    if (!existing || existing.userId !== user.id) {
      throw new ApiError(404, "Transaksi tidak ditemukan.");
    }

    if (existing.coupleSpace?.status === "ARCHIVED") {
      throw new ApiError(
        403,
        "Riwayat pada Arsip Ruang Pasangan bersifat baca-saja dan tidak dapat dihapus."
      );
    }

    const toDelete = [existing, ...splitChildren];

    if (
      splitChildren.length === 0 &&
      (existing.type === "DEBT" || existing.type === "RECEIVABLE") &&
      (existing.counterpartyUserId || existing.linkedTransactionId)
    ) {
      const paired = await timing.measure("db_paired", () =>
        findPairedPartnerTransaction(prisma, existing)
      );
      if (
        paired &&
        paired.id !== existing.id &&
        !toDelete.some((record) => record.id === paired.id)
      ) {
        const pairedRow = await prisma.transaction.findUnique({
          where: { id: paired.id },
          include: { coupleSpace: true },
        });
        if (pairedRow) {
          toDelete.push(pairedRow);
        }
      }
    }

    const undoSnapshot = toDelete.map((record) =>
      toTransactionUndoSnapshot(record)
    );

    const allReversalDeltas = mergeWalletDeltas(
      toDelete.flatMap((record) =>
        calculateRecordReversalDeltas({
          userId: record.userId,
          walletId: record.walletId,
          targetWalletId: record.targetWalletId,
          partnerWalletId: record.partnerWalletId,
          settlementWalletId: record.settlementWalletId,
          splitMode: record.splitMode,
          payerShareAmount: record.payerShareAmount,
          partnerShareAmount: record.partnerShareAmount,
          type: record.type,
          amount: record.amount,
          debtStatus: record.debtStatus,
          linkedTransactionId: record.linkedTransactionId,
        })
      )
    );

    await timing.measure("db_delete", () =>
      Promise.all([
        prisma.transaction.deleteMany({
          where: { id: { in: toDelete.map((record) => record.id) } },
        }),
        applyWalletDeltasInD1(env.DB, allReversalDeltas),
      ])
    );

    stopTotal();
    return withTimingJson(
      {
        deleted: true,
        id,
        deletedIds: toDelete.map((record) => record.id),
        undoSnapshot,
      },
      timing
    );
  } catch (error) {
    stopTotal();
    return timing.apply(handleApiError(error));
  }
}
