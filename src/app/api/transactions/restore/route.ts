import { env } from "cloudflare:workers";
import { invertWalletDeltas, mergeWalletDeltas } from "@/lib/accounting";
import {
  ApiError,
  applyWalletDeltasInD1,
  calculateRecordReversalDeltas,
  handleApiError,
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
  rows: readonly TransactionUndoSnapshot[]
) {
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

  const [wallets, categories, coupleSpaces, users] = await Promise.all([
    walletIds.length > 0
      ? prisma.wallet.findMany({
          where: { id: { in: walletIds } },
          select: { id: true },
        })
      : Promise.resolve([]),
    categoryIds.length > 0
      ? prisma.category.findMany({
          where: { id: { in: categoryIds } },
          select: { id: true },
        })
      : Promise.resolve([]),
    coupleSpaceIds.length > 0
      ? prisma.coupleSpace.findMany({
          where: { id: { in: coupleSpaceIds } },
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

  return {
    wallets: new Set(wallets.map((item) => item.id)),
    categories: new Set(categories.map((item) => item.id)),
    coupleSpaces: new Set(coupleSpaces.map((item) => item.id)),
    users: new Set(users.map((item) => item.id)),
  };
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

    for (const secondary of secondaries) {
      if (!isValidSecondarySnapshotRow(primary, secondary)) {
        throw new ApiError(
          403,
          "Snapshot mengandung transaksi yang tidak terkait."
        );
      }
    }

    const prisma = createPrismaClient(env.DB);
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
      resolveValidForeignKeys(prisma, missingRows)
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
