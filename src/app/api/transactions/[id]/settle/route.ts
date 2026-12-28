import { env } from "cloudflare:workers";
import {
  calculateOneWaySettlementDeltas,
  calculatePartnerSettlementConfirmDeltas,
  validatePartnerSettlementReject,
  validatePartnerSettlementRequest,
} from "@/lib/accounting";
import {
  ApiError,
  applyWalletDeltasInD1,
  assertWalletUsableByUser,
  findPairedPartnerTransaction,
  getUserActiveCoupleSpace,
  handleApiError,
  readJsonBody,
  requireSession,
  serializeTransaction,
  TRANSACTION_INCLUDE,
  withTimingJson,
} from "@/lib/api-helpers";
import { settleTransactionSchema } from "@/lib/api-types";
import { formatD1Timestamp, ServerTiming } from "@/lib/perf";
import type { AppPrismaClient } from "@/lib/prisma";
import { createPrismaClient } from "@/lib/prisma";
import { isOwnedStorageKeyPrefix } from "@/lib/rate-limit";

interface RouteContext {
  params: Promise<{ id: string }>;
}

async function resolvePartnerPairForCreditor(
  prisma: AppPrismaClient,
  tx: NonNullable<Awaited<ReturnType<typeof loadTransaction>>>,
  creditorUserId: string
) {
  const paired = await findPairedPartnerTransaction(prisma, tx);
  if (!paired) {
    throw new ApiError(
      404,
      "Pasangan transaksi Hutang/Piutang tidak ditemukan."
    );
  }

  const receivableTx = tx.type === "RECEIVABLE" ? tx : paired;
  const debtTx = tx.type === "DEBT" ? tx : paired;

  if (receivableTx.type !== "RECEIVABLE" || debtTx.type !== "DEBT") {
    throw new ApiError(
      400,
      "Pasangan transaksi Hutang dan Piutang tidak valid."
    );
  }
  if (receivableTx.userId !== creditorUserId) {
    throw new ApiError(
      403,
      "Hanya pihak penerima dana (pemilik Piutang) yang dapat mengonfirmasi atau menolak pelunasan."
    );
  }

  return { debtTx, receivableTx };
}

function loadTransaction(prisma: AppPrismaClient, id: string) {
  return prisma.transaction.findUnique({
    where: { id },
    include: {
      ...TRANSACTION_INCLUDE,
      coupleSpace: true,
    },
  });
}

async function handleSettleExternal(params: {
  activeSpaceId: string | null;
  prisma: AppPrismaClient;
  proofKey?: string | null;
  timing: ServerTiming;
  tx: NonNullable<Awaited<ReturnType<typeof loadTransaction>>>;
  userId: string;
  walletId?: string;
}) {
  const { activeSpaceId, prisma, proofKey, timing, tx, userId, walletId } =
    params;

  if (tx.userId !== userId) {
    throw new ApiError(
      403,
      "Kamu tidak memiliki izin untuk melunasi transaksi ini."
    );
  }
  if (!walletId) {
    throw new ApiError(400, "Dompet pelunasan wajib dipilih.");
  }

  const [, paired] = await timing.measure("db_check", () =>
    Promise.all([
      assertWalletUsableByUser(prisma, walletId, userId, activeSpaceId),
      findPairedPartnerTransaction(prisma, tx),
    ])
  );

  // Only allow one-way external settlement when there is NO paired counterpart
  // (true external non-friend debt, legacy unlinked row, or detached after unpair).
  if (paired && tx.coupleSpace?.status !== "ARCHIVED") {
    throw new ApiError(
      400,
      "Pelunasan transaksi yang terhubung dua arah wajib melalui Konfirmasi Pelunasan (Tandai Sudah Bayar & Konfirmasi Terima)."
    );
  }

  const deltas = calculateOneWaySettlementDeltas(
    {
      type: tx.type,
      amount: tx.amount,
      debtStatus: tx.debtStatus,
      counterpartyUserId: tx.counterpartyUserId,
    },
    walletId,
    {
      coupleSpaceStatus: "ARCHIVED",
    }
  );

  const [updated] = await timing.measure("db_settle", () =>
    Promise.all([
      prisma.transaction.update({
        where: { id: tx.id },
        data: {
          debtStatus: "SETTLED",
          settlementWalletId: walletId,
          settlementProofKey: proofKey ?? tx.settlementProofKey,
          settledAt: new Date(),
        },
        include: TRANSACTION_INCLUDE,
      }),
      applyWalletDeltasInD1(env.DB, deltas),
    ])
  );

  return withTimingJson(
    {
      transaction: serializeTransaction(updated),
      walletDeltas: deltas,
    },
    timing
  );
}

async function handleMarkPaid(params: {
  activeSpaceId: string | null;
  prisma: AppPrismaClient;
  proofKey?: string | null;
  timing: ServerTiming;
  tx: NonNullable<Awaited<ReturnType<typeof loadTransaction>>>;
  userId: string;
  walletId?: string;
}) {
  const { activeSpaceId, prisma, proofKey, timing, tx, userId, walletId } =
    params;

  if (tx.userId !== userId) {
    throw new ApiError(
      403,
      "Hanya pihak yang berhutang yang dapat menandai sudah bayar."
    );
  }
  if (!walletId) {
    throw new ApiError(400, "Dompet pembayaran wajib dipilih.");
  }
  if (tx.coupleSpace?.status === "ARCHIVED") {
    throw new ApiError(
      400,
      "Ruang Pasangan sudah diarsipkan. Gunakan pelunasan manual satu arah."
    );
  }

  const validation = validatePartnerSettlementRequest(
    {
      type: tx.type,
      debtStatus: tx.debtStatus,
      counterpartyUserId: tx.counterpartyUserId,
    },
    walletId
  );

  const [, pairedReceivable] = await timing.measure("db_check", () =>
    Promise.all([
      assertWalletUsableByUser(prisma, walletId, userId, activeSpaceId),
      findPairedPartnerTransaction(prisma, tx),
    ])
  );

  if (pairedReceivable?.type !== "RECEIVABLE") {
    throw new ApiError(
      404,
      "Transaksi Piutang pasangan yang terhubung tidak ditemukan."
    );
  }

  const [updatedDebt, updatedReceivable] = await timing.measure("db_mark", () =>
    Promise.all([
      prisma.transaction.update({
        where: { id: tx.id },
        data: {
          debtStatus: validation.nextStatus,
          settlementWalletId: walletId,
          settlementProofKey: proofKey ?? null,
        },
        include: TRANSACTION_INCLUDE,
      }),
      prisma.transaction.update({
        where: { id: pairedReceivable.id },
        data: {
          debtStatus: validation.nextStatus,
          settlementProofKey: proofKey ?? null,
        },
        include: TRANSACTION_INCLUDE,
      }),
    ])
  );

  // ZERO wallet mutations until creditor confirms receipt!
  return withTimingJson(
    {
      transaction: serializeTransaction(updatedDebt),
      pairedTransaction: serializeTransaction(updatedReceivable),
      walletDeltas: validation.walletDeltas,
    },
    timing
  );
}

async function handleConfirmReceipt(params: {
  activeSpaceId: string | null;
  prisma: AppPrismaClient;
  timing: ServerTiming;
  tx: NonNullable<Awaited<ReturnType<typeof loadTransaction>>>;
  userId: string;
  walletId?: string;
}) {
  const { activeSpaceId, prisma, timing, tx, userId, walletId } = params;

  if (!walletId) {
    throw new ApiError(
      400,
      "Dompet penerima wajib dipilih untuk mengonfirmasi penerimaan dana."
    );
  }

  const [, { debtTx, receivableTx }] = await timing.measure("db_check", () =>
    Promise.all([
      assertWalletUsableByUser(prisma, walletId, userId, activeSpaceId),
      resolvePartnerPairForCreditor(prisma, tx, userId),
    ])
  );

  const confirm = calculatePartnerSettlementConfirmDeltas({
    debtTx: {
      type: debtTx.type,
      amount: debtTx.amount,
      debtStatus: debtTx.debtStatus,
      settlementWalletId: debtTx.settlementWalletId,
      userId: debtTx.userId,
    },
    receivableTx: {
      type: receivableTx.type,
      amount: receivableTx.amount,
      debtStatus: receivableTx.debtStatus,
      userId: receivableTx.userId,
    },
    receiverWalletId: walletId,
  });

  const settledAt = new Date();
  const settledAtIso = formatD1Timestamp(settledAt);

  // Conditional claim prevents concurrent CONFIRM calls from double-applying deltas.
  const claimResult = await timing.measure("db_claim", () =>
    env.DB.prepare(
      'UPDATE "Transaction" SET "debtStatus" = \'SETTLED\', "settlementWalletId" = ?, "settledAt" = ?, "updatedAt" = ? WHERE "id" = ? AND "userId" = ? AND "debtStatus" = \'PENDING_CONFIRMATION\''
    )
      .bind(walletId, settledAtIso, settledAtIso, receivableTx.id, userId)
      .run()
  );

  if ((claimResult.meta?.changes ?? 0) !== 1) {
    throw new ApiError(
      409,
      "Pelunasan transaksi ini sudah dikonfirmasi atau tidak lagi menunggu konfirmasi.",
      "SETTLEMENT_CONFLICT"
    );
  }

  const debtUpdate = await timing.measure("db_debt", () =>
    env.DB.prepare(
      'UPDATE "Transaction" SET "debtStatus" = \'SETTLED\', "settledAt" = ?, "updatedAt" = ? WHERE "id" = ? AND "debtStatus" = \'PENDING_CONFIRMATION\''
    )
      .bind(settledAtIso, settledAtIso, debtTx.id)
      .run()
  );

  if ((debtUpdate.meta?.changes ?? 0) !== 1) {
    await env.DB.prepare(
      'UPDATE "Transaction" SET "debtStatus" = \'PENDING_CONFIRMATION\', "settlementWalletId" = NULL, "settledAt" = NULL, "updatedAt" = ? WHERE "id" = ? AND "userId" = ?'
    )
      .bind(formatD1Timestamp(), receivableTx.id, userId)
      .run();
    throw new ApiError(
      409,
      "Status transaksi pasangan berubah sebelum konfirmasi selesai. Silakan muat ulang.",
      "SETTLEMENT_CONFLICT"
    );
  }

  const [updatedReceivable, updatedDebt] = await timing.measure(
    "db_confirm",
    () =>
      Promise.all([
        applyWalletDeltasInD1(env.DB, confirm.walletDeltas),
        prisma.transaction.findUnique({
          where: { id: receivableTx.id },
          include: TRANSACTION_INCLUDE,
        }),
        prisma.transaction.findUnique({
          where: { id: debtTx.id },
          include: TRANSACTION_INCLUDE,
        }),
      ]).then(([, rec, debt]) => [rec ?? receivableTx, debt ?? debtTx] as const)
  );

  return withTimingJson(
    {
      transaction: serializeTransaction(updatedReceivable),
      pairedTransaction: serializeTransaction(updatedDebt),
      walletDeltas: confirm.walletDeltas,
    },
    timing
  );
}

async function handleRejectReceipt(params: {
  prisma: AppPrismaClient;
  timing: ServerTiming;
  tx: NonNullable<Awaited<ReturnType<typeof loadTransaction>>>;
  userId: string;
}) {
  const { prisma, timing, tx, userId } = params;
  const { debtTx, receivableTx } = await timing.measure("db_pair", () =>
    resolvePartnerPairForCreditor(prisma, tx, userId)
  );

  const reject = validatePartnerSettlementReject({
    debtStatus: debtTx.debtStatus,
  });

  const [updatedReceivable, updatedDebt] = await timing.measure(
    "db_reject",
    () =>
      Promise.all([
        prisma.transaction.update({
          where: { id: receivableTx.id },
          data: {
            debtStatus: reject.nextStatus,
            settlementProofKey: null,
          },
          include: TRANSACTION_INCLUDE,
        }),
        prisma.transaction.update({
          where: { id: debtTx.id },
          data: {
            debtStatus: reject.nextStatus,
            settlementWalletId: null,
            settlementProofKey: null,
          },
          include: TRANSACTION_INCLUDE,
        }),
      ])
  );

  return withTimingJson(
    {
      transaction: serializeTransaction(updatedReceivable),
      pairedTransaction: serializeTransaction(updatedDebt),
      walletDeltas: reject.walletDeltas,
    },
    timing
  );
}

export async function POST(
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
    const parsed = settleTransactionSchema.parse(body);

    if (
      (parsed.action === "SETTLE_EXTERNAL" || parsed.action === "MARK_PAID") &&
      parsed.proofKey !== undefined &&
      parsed.proofKey !== null &&
      !isOwnedStorageKeyPrefix(parsed.proofKey, "settlements", user.id)
    ) {
      throw new ApiError(
        403,
        "Bukti pelunasan tidak valid atau bukan milikmu.",
        "INVALID_PROOF_KEY"
      );
    }

    const prisma = createPrismaClient(env.DB);
    const [tx, activeSpace] = await timing.measure("db_read", () =>
      Promise.all([
        loadTransaction(prisma, id),
        getUserActiveCoupleSpace(prisma, user.id),
      ])
    );

    if (!tx) {
      throw new ApiError(404, "Transaksi tidak ditemukan.");
    }

    const activeSpaceId = activeSpace?.id ?? null;
    let response: Response;

    switch (parsed.action) {
      case "SETTLE_EXTERNAL": {
        response = await handleSettleExternal({
          prisma,
          tx,
          userId: user.id,
          walletId: parsed.walletId,
          proofKey: parsed.proofKey,
          activeSpaceId,
          timing,
        });
        break;
      }
      case "MARK_PAID": {
        response = await handleMarkPaid({
          prisma,
          tx,
          userId: user.id,
          walletId: parsed.walletId,
          proofKey: parsed.proofKey,
          activeSpaceId,
          timing,
        });
        break;
      }
      case "CONFIRM": {
        response = await handleConfirmReceipt({
          prisma,
          tx,
          userId: user.id,
          walletId: parsed.walletId,
          activeSpaceId,
          timing,
        });
        break;
      }
      case "REJECT": {
        response = await handleRejectReceipt({
          prisma,
          tx,
          userId: user.id,
          timing,
        });
        break;
      }
      default: {
        throw new ApiError(400, "Aksi pelunasan tidak valid.");
      }
    }

    stopTotal();
    return timing.apply(response);
  } catch (error) {
    stopTotal();
    return timing.apply(handleApiError(error));
  }
}
