import { env } from "cloudflare:workers";
import { invertWalletDeltas, mergeWalletDeltas } from "@/lib/accounting";
import {
  ApiError,
  applyWalletDeltasInD1,
  calculateRecordReversalDeltas,
  getUserActiveCoupleSpace,
  handleApiError,
  isAcceptedFriendship,
  parseTransactionDate,
  readJsonBody,
  requireSession,
  withTimingJson,
} from "@/lib/api-helpers";
import type { TransactionUndoSnapshot } from "@/lib/api-types";
import { restoreTransactionSchema } from "@/lib/api-types";
import { executeD1Batch, formatD1Timestamp, ServerTiming } from "@/lib/perf";
import type { AppPrismaClient } from "@/lib/prisma";
import { createPrismaClient } from "@/lib/prisma";
import { isOwnedStorageKeyPrefix } from "@/lib/rate-limit";

function isValidSecondarySnapshotRow(
  primary: TransactionUndoSnapshot,
  row: TransactionUndoSnapshot
): boolean {
  if (primary.type === "EXPENSE") {
    if (row.linkedTransactionId !== primary.id) {
      return false;
    }
    if (row.type === "RECEIVABLE") {
      return row.userId === primary.userId;
    }
    if (row.type === "DEBT") {
      return (
        Boolean(primary.counterpartyUserId) &&
        row.userId === primary.counterpartyUserId &&
        row.counterpartyUserId === primary.userId
      );
    }
    return false;
  }

  if (primary.type === "DEBT" || primary.type === "RECEIVABLE") {
    const oppositeType = primary.type === "DEBT" ? "RECEIVABLE" : "DEBT";
    if (
      row.type !== oppositeType ||
      !primary.counterpartyUserId ||
      row.userId !== primary.counterpartyUserId ||
      row.counterpartyUserId !== primary.userId
    ) {
      return false;
    }

    const isDirectPair =
      row.id === primary.linkedTransactionId ||
      row.linkedTransactionId === primary.id;
    const isSiblingPair =
      Boolean(primary.linkedTransactionId) &&
      row.linkedTransactionId === primary.linkedTransactionId;

    return isDirectPair || isSiblingPair;
  }

  return false;
}

function collectUniqueIds(
  values: ReadonlyArray<string | null | undefined>
): string[] {
  return Array.from(
    new Set(values.filter((value): value is string => Boolean(value)))
  );
}

async function resolveValidForeignKeys(
  prisma: AppPrismaClient,
  rows: readonly TransactionUndoSnapshot[],
  params: { activeCoupleSpaceId: string | null; userId: string }
) {
  const { activeCoupleSpaceId, userId } = params;
  const walletIds = collectUniqueIds(
    rows.flatMap((row) => [
      row.walletId,
      row.targetWalletId,
      row.partnerWalletId,
      row.settlementWalletId,
    ])
  );
  const categoryIds = collectUniqueIds(rows.map((row) => row.categoryId));
  const coupleSpaceIds = collectUniqueIds(rows.map((row) => row.coupleSpaceId));
  const counterpartyUserIds = collectUniqueIds(
    rows.map((row) => row.counterpartyUserId)
  );

  const [existingWallets, categories, coupleSpaces, users] = await Promise.all([
    walletIds.length > 0
      ? prisma.wallet.findMany({
          where: { id: { in: walletIds } },
          select: { id: true, userId: true, type: true, coupleSpaceId: true },
        })
      : Promise.resolve([]),
    categoryIds.length > 0
      ? prisma.category.findMany({
          where: { id: { in: categoryIds }, userId },
          select: { id: true },
        })
      : Promise.resolve([]),
    coupleSpaceIds.length > 0 && activeCoupleSpaceId
      ? prisma.coupleSpace.findMany({
          where: {
            id: { in: coupleSpaceIds },
            status: "ACTIVE",
            members: { some: { userId } },
          },
          select: { id: true },
        })
      : Promise.resolve([]),
    counterpartyUserIds.length > 0
      ? prisma.user.findMany({
          where: { id: { in: counterpartyUserIds } },
          select: { id: true },
        })
      : Promise.resolve([]),
  ]);

  const allowedWalletIds = new Set<string>();
  for (const wallet of existingWallets) {
    const isOwner = wallet.userId === userId;
    const isActiveSharedWallet =
      activeCoupleSpaceId !== null &&
      wallet.type === "SHARED" &&
      wallet.coupleSpaceId === activeCoupleSpaceId;

    if (!(isOwner || isActiveSharedWallet)) {
      throw new ApiError(
        403,
        "Snapshot mengandung Dompet yang tidak kamu miliki.",
        "FORBIDDEN_WALLET"
      );
    }
    allowedWalletIds.add(wallet.id);
  }

  return {
    wallets: allowedWalletIds,
    categories: new Set(categories.map((item) => item.id)),
    coupleSpaces: new Set(coupleSpaces.map((item) => item.id)),
    users: new Set(users.map((item) => item.id)),
  };
}

function assertSnapshotMediaKeysOwned(
  row: TransactionUndoSnapshot,
  ownerUserId: string
): void {
  if (
    row.receiptKey &&
    !isOwnedStorageKeyPrefix(row.receiptKey, "receipts", ownerUserId)
  ) {
    throw new ApiError(
      403,
      "Snapshot mengandung lampiran struk yang tidak valid.",
      "INVALID_RECEIPT_KEY"
    );
  }
  if (
    row.settlementProofKey &&
    !isOwnedStorageKeyPrefix(row.settlementProofKey, "settlements", ownerUserId)
  ) {
    throw new ApiError(
      403,
      "Snapshot mengandung bukti pelunasan yang tidak valid.",
      "INVALID_PROOF_KEY"
    );
  }
}

async function assertSecondaryRowsAuthorized(params: {
  activePartnerUserId: string | null;
  primary: TransactionUndoSnapshot;
  prisma: AppPrismaClient;
  secondaries: readonly TransactionUndoSnapshot[];
  userId: string;
}): Promise<void> {
  const { activePartnerUserId, primary, prisma, secondaries, userId } = params;

  const externalUserIds = Array.from(
    new Set(
      secondaries
        .map((secondary) => secondary.userId)
        .filter(
          (secondaryUserId) =>
            secondaryUserId !== userId &&
            secondaryUserId !== activePartnerUserId
        )
    )
  );

  const friendshipResults = await Promise.all(
    externalUserIds.map(async (secondaryUserId) => ({
      secondaryUserId,
      accepted: await isAcceptedFriendship(prisma, userId, secondaryUserId),
    }))
  );
  const acceptedFriendIds = new Set(
    friendshipResults
      .filter((entry) => entry.accepted)
      .map((entry) => entry.secondaryUserId)
  );

  for (const secondary of secondaries) {
    if (!isValidSecondarySnapshotRow(primary, secondary)) {
      throw new ApiError(
        403,
        "Snapshot mengandung transaksi yang tidak terkait."
      );
    }

    if (secondary.userId !== userId) {
      const isAuthorizedCounterparty =
        activePartnerUserId === secondary.userId ||
        acceptedFriendIds.has(secondary.userId);
      if (!isAuthorizedCounterparty) {
        throw new ApiError(
          403,
          "Snapshot mengandung pengguna lain yang tidak terhubung."
        );
      }

      if (
        secondary.walletId ||
        secondary.targetWalletId ||
        secondary.partnerWalletId ||
        secondary.settlementWalletId
      ) {
        throw new ApiError(
          403,
          "Snapshot transaksi pihak lain tidak boleh mengubah Dompet."
        );
      }
    }

    assertSnapshotMediaKeysOwned(secondary, userId);
  }
}

function sanitizeSnapshotForRestore(
  row: TransactionUndoSnapshot,
  validFks: Awaited<ReturnType<typeof resolveValidForeignKeys>>
): TransactionUndoSnapshot {
  const pick = (id: string | null | undefined, allowed: ReadonlySet<string>) =>
    id && allowed.has(id) ? id : null;

  return {
    ...row,
    walletId: pick(row.walletId, validFks.wallets),
    targetWalletId: pick(row.targetWalletId, validFks.wallets),
    partnerWalletId: pick(row.partnerWalletId, validFks.wallets),
    settlementWalletId: pick(row.settlementWalletId, validFks.wallets),
    categoryId: pick(row.categoryId, validFks.categories),
    coupleSpaceId: pick(row.coupleSpaceId, validFks.coupleSpaces),
    counterpartyUserId: pick(row.counterpartyUserId, validFks.users),
  };
}

const INSERT_OR_IGNORE_TX_SQL =
  'INSERT OR IGNORE INTO "Transaction" ("id", "userId", "walletId", "targetWalletId", "partnerWalletId", "categoryId", "coupleSpaceId", "type", "amount", "description", "date", "receiptKey", "isCoupleShared", "splitMode", "payerShareAmount", "partnerShareAmount", "counterpartyName", "counterpartyUserId", "debtStatus", "linkedTransactionId", "settlementWalletId", "settlementProofKey", "settledAt", "createdAt", "updatedAt") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';

function buildRestoreStatement(
  db: D1Database,
  row: TransactionUndoSnapshot,
  nowIso: string
): D1PreparedStatement {
  const dateIso = formatD1Timestamp(parseTransactionDate(row.date));
  const settledAtIso = row.settledAt
    ? formatD1Timestamp(parseTransactionDate(row.settledAt))
    : null;

  return db
    .prepare(INSERT_OR_IGNORE_TX_SQL)
    .bind(
      row.id,
      row.userId,
      row.walletId ?? null,
      row.targetWalletId ?? null,
      row.partnerWalletId ?? null,
      row.categoryId ?? null,
      row.coupleSpaceId ?? null,
      row.type,
      row.amount,
      row.description,
      dateIso,
      row.receiptKey ?? null,
      row.isCoupleShared ? 1 : 0,
      row.splitMode ?? null,
      row.payerShareAmount ?? null,
      row.partnerShareAmount ?? null,
      row.counterpartyName ?? null,
      row.counterpartyUserId ?? null,
      row.debtStatus ?? null,
      row.linkedTransactionId ?? null,
      row.settlementWalletId ?? null,
      row.settlementProofKey ?? null,
      settledAtIso,
      nowIso,
      nowIso
    );
}

export async function POST(request: Request): Promise<Response> {
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  try {
    const [{ user }, body] = await Promise.all([
      timing.measure("auth", () => requireSession(request)),
      readJsonBody(request),
    ]);
    const parsed = restoreTransactionSchema.parse(body);

    const uniqueById = new Map<string, TransactionUndoSnapshot>();
    for (const row of parsed.snapshot) {
      if (!uniqueById.has(row.id)) {
        uniqueById.set(row.id, row);
      }
    }
    const rows = Array.from(uniqueById.values());
    const [primary, ...secondaries] = rows;

    if (!primary || primary.userId !== user.id) {
      throw new ApiError(
        403,
        "Kamu hanya dapat memulihkan transaksi milikmu sendiri."
      );
    }

    assertSnapshotMediaKeysOwned(primary, user.id);

    const prisma = createPrismaClient(env.DB);
    const activeSpace = await timing.measure("db_space", () =>
      getUserActiveCoupleSpace(prisma, user.id)
    );
    const activeCoupleSpaceId = activeSpace?.id ?? null;

    await timing.measure("db_authz", () =>
      assertSecondaryRowsAuthorized({
        prisma,
        userId: user.id,
        primary,
        secondaries,
        activePartnerUserId: activeSpace?.partner?.id ?? null,
      })
    );

    const existingRows = await timing.measure("db_check", () =>
      prisma.transaction.findMany({
        where: { id: { in: rows.map((row) => row.id) } },
        select: { id: true },
      })
    );
    const existingIds = new Set(existingRows.map((row) => row.id));
    const missingRows = rows.filter((row) => !existingIds.has(row.id));

    if (missingRows.length === 0) {
      stopTotal();
      return withTimingJson({ restoredCount: 0, restoredIds: [] }, timing);
    }

    const validFks = await timing.measure("db_fks", () =>
      resolveValidForeignKeys(prisma, missingRows, {
        userId: user.id,
        activeCoupleSpaceId,
      })
    );
    const sanitizedRows = missingRows.map((row) =>
      sanitizeSnapshotForRestore(row, validFks)
    );

    const nowIso = formatD1Timestamp();
    const insertResults = await timing.measure("db_insert", () =>
      executeD1Batch(
        env.DB,
        sanitizedRows.map((row) => buildRestoreStatement(env.DB, row, nowIso))
      )
    );

    // Apply deltas ONLY for rows actually inserted by this request (race-safe idempotency).
    const actuallyInserted = sanitizedRows.filter(
      (_, index) => (insertResults[index]?.meta?.changes ?? 0) > 0
    );

    if (actuallyInserted.length > 0) {
      const restoreDeltas = mergeWalletDeltas(
        actuallyInserted.flatMap((row) =>
          invertWalletDeltas(
            calculateRecordReversalDeltas({
              userId: row.userId,
              walletId: row.walletId ?? null,
              targetWalletId: row.targetWalletId ?? null,
              partnerWalletId: row.partnerWalletId ?? null,
              settlementWalletId: row.settlementWalletId ?? null,
              splitMode: row.splitMode ?? null,
              payerShareAmount: row.payerShareAmount ?? null,
              partnerShareAmount: row.partnerShareAmount ?? null,
              type: row.type,
              amount: row.amount,
              debtStatus: row.debtStatus ?? null,
              linkedTransactionId: row.linkedTransactionId ?? null,
            })
          )
        )
      ).filter((delta) => validFks.wallets.has(delta.walletId));

      await timing.measure("db_deltas", () =>
        applyWalletDeltasInD1(env.DB, restoreDeltas)
      );
    }

    stopTotal();
    return withTimingJson(
      {
        restoredCount: actuallyInserted.length,
        restoredIds: actuallyInserted.map((row) => row.id),
      },
      timing
    );
  } catch (error) {
    stopTotal();
    return timing.apply(handleApiError(error));
  }
}
