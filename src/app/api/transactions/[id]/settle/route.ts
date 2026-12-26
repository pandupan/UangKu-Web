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
} from "@/lib/api-helpers";
import { settleTransactionSchema } from "@/lib/api-types";
import type { AppPrismaClient } from "@/lib/prisma";
import { createPrismaClient } from "@/lib/prisma";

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
  tx: NonNullable<Awaited<ReturnType<typeof loadTransaction>>>;
  userId: string;
  walletId?: string;
}) {
  const { activeSpaceId, prisma, proofKey, tx, userId, walletId } = params;

  if (tx.userId !== userId) {
    throw new ApiError(
      403,
      "Kamu tidak memiliki izin untuk melunasi transaksi ini."
    );
  }
  if (!walletId) {
    throw new ApiError(400, "Dompet pelunasan wajib dipilih.");
  }

  await assertWalletUsableByUser(prisma, walletId, userId, activeSpaceId);

  const deltas = calculateOneWaySettlementDeltas(
    {
      type: tx.type,
      amount: tx.amount,
      debtStatus: tx.debtStatus,
      counterpartyUserId: tx.counterpartyUserId,
    },
    walletId,
    { coupleSpaceStatus: tx.coupleSpace?.status ?? null }
  );

  const updated = await prisma.transaction.update({
    where: { id: tx.id },
    data: {
      debtStatus: "SETTLED",
      settlementWalletId: walletId,
      settlementProofKey: proofKey ?? tx.settlementProofKey,
      settledAt: new Date(),
    },
    include: TRANSACTION_INCLUDE,
  });

  await applyWalletDeltasInD1(prisma, deltas);

  return Response.json({
    transaction: serializeTransaction(updated),
    walletDeltas: deltas,
  });
}

async function handleMarkPaid(params: {
  activeSpaceId: string | null;
  prisma: AppPrismaClient;
  proofKey?: string | null;
  tx: NonNullable<Awaited<ReturnType<typeof loadTransaction>>>;
  userId: string;
  walletId?: string;
}) {
  const { activeSpaceId, prisma, proofKey, tx, userId, walletId } = params;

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

  await assertWalletUsableByUser(prisma, walletId, userId, activeSpaceId);

  const validation = validatePartnerSettlementRequest(
    {
      type: tx.type,
      debtStatus: tx.debtStatus,
      counterpartyUserId: tx.counterpartyUserId,
    },
    walletId
  );

  const pairedReceivable = await findPairedPartnerTransaction(prisma, tx);
  if (pairedReceivable?.type !== "RECEIVABLE") {
    throw new ApiError(
      404,
      "Transaksi Piutang pasangan yang terhubung tidak ditemukan."
    );
  }

  const [updatedDebt, updatedReceivable] = await Promise.all([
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
  ]);

  // ZERO wallet mutations until creditor confirms receipt!
  return Response.json({
    transaction: serializeTransaction(updatedDebt),
    pairedTransaction: serializeTransaction(updatedReceivable),
    walletDeltas: validation.walletDeltas,
  });
}

async function handleConfirmReceipt(params: {
  activeSpaceId: string | null;
  prisma: AppPrismaClient;
  tx: NonNullable<Awaited<ReturnType<typeof loadTransaction>>>;
  userId: string;
  walletId?: string;
}) {
  const { activeSpaceId, prisma, tx, userId, walletId } = params;

  if (!walletId) {
    throw new ApiError(
      400,
      "Dompet penerima wajib dipilih untuk mengonfirmasi penerimaan dana."
    );
  }

  await assertWalletUsableByUser(prisma, walletId, userId, activeSpaceId);

  const { debtTx, receivableTx } = await resolvePartnerPairForCreditor(
    prisma,
    tx,
    userId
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
  const [updatedReceivable, updatedDebt] = await Promise.all([
    prisma.transaction.update({
      where: { id: receivableTx.id },
      data: {
        debtStatus: confirm.nextStatus,
        settlementWalletId: walletId,
        settledAt,
      },
      include: TRANSACTION_INCLUDE,
    }),
    prisma.transaction.update({
      where: { id: debtTx.id },
      data: {
        debtStatus: confirm.nextStatus,
        settledAt,
      },
      include: TRANSACTION_INCLUDE,
    }),
  ]);

  await applyWalletDeltasInD1(prisma, confirm.walletDeltas);

  return Response.json({
    transaction: serializeTransaction(updatedReceivable),
    pairedTransaction: serializeTransaction(updatedDebt),
    walletDeltas: confirm.walletDeltas,
  });
}

async function handleRejectReceipt(params: {
  prisma: AppPrismaClient;
  tx: NonNullable<Awaited<ReturnType<typeof loadTransaction>>>;
  userId: string;
}) {
  const { prisma, tx, userId } = params;
  const { debtTx, receivableTx } = await resolvePartnerPairForCreditor(
    prisma,
    tx,
    userId
  );

  const reject = validatePartnerSettlementReject({
    debtStatus: debtTx.debtStatus,
  });

  const [updatedReceivable, updatedDebt] = await Promise.all([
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
  ]);

  return Response.json({
    transaction: serializeTransaction(updatedReceivable),
    pairedTransaction: serializeTransaction(updatedDebt),
    walletDeltas: reject.walletDeltas,
  });
}

export async function POST(
  request: Request,
  context: RouteContext
): Promise<Response> {
  try {
    const { user } = await requireSession(request);
    const { id } = await context.params;
    const body = await readJsonBody(request);
    const parsed = settleTransactionSchema.parse(body);

    const prisma = createPrismaClient(env.DB);
    const [tx, activeSpace] = await Promise.all([
      loadTransaction(prisma, id),
      getUserActiveCoupleSpace(prisma, user.id),
    ]);

    if (!tx) {
      throw new ApiError(404, "Transaksi tidak ditemukan.");
    }

    const activeSpaceId = activeSpace?.id ?? null;

    switch (parsed.action) {
      case "SETTLE_EXTERNAL": {
        return await handleSettleExternal({
          prisma,
          tx,
          userId: user.id,
          walletId: parsed.walletId,
          proofKey: parsed.proofKey,
          activeSpaceId,
        });
      }
      case "MARK_PAID": {
        return await handleMarkPaid({
          prisma,
          tx,
          userId: user.id,
          walletId: parsed.walletId,
          proofKey: parsed.proofKey,
          activeSpaceId,
        });
      }
      case "CONFIRM": {
        return await handleConfirmReceipt({
          prisma,
          tx,
          userId: user.id,
          walletId: parsed.walletId,
          activeSpaceId,
        });
      }
      case "REJECT": {
        return await handleRejectReceipt({
          prisma,
          tx,
          userId: user.id,
        });
      }
      default: {
        throw new ApiError(400, "Aksi pelunasan tidak valid.");
      }
    }
  } catch (error) {
    return handleApiError(error);
  }
}
