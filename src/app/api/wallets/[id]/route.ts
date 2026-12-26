import { env } from "cloudflare:workers";
import {
  ApiError,
  getUserActiveCoupleSpace,
  handleApiError,
  PUBLIC_USER_SELECT,
  readJsonBody,
  requireSession,
} from "@/lib/api-helpers";
import { updateWalletSchema } from "@/lib/api-types";
import { createPrismaClient } from "@/lib/prisma";

interface RouteContext {
  params: Promise<{ id: string }>;
}

async function resolveEditableWallet(
  prisma: ReturnType<typeof createPrismaClient>,
  walletId: string,
  userId: string
) {
  const wallet = await prisma.wallet.findUnique({
    where: { id: walletId },
    include: { coupleSpace: true },
  });

  if (!wallet) {
    throw new ApiError(404, "Dompet tidak ditemukan.");
  }

  if (wallet.coupleSpace && wallet.coupleSpace.status === "ARCHIVED") {
    throw new ApiError(
      403,
      "Dompet pada Arsip Ruang Pasangan bersifat baca-saja."
    );
  }

  if (wallet.userId === userId) {
    return wallet;
  }

  if (wallet.type === "SHARED" && wallet.coupleSpaceId) {
    const activeSpace = await getUserActiveCoupleSpace(prisma, userId);
    if (activeSpace?.id === wallet.coupleSpaceId) {
      return wallet;
    }
  }

  throw new ApiError(
    403,
    "Kamu tidak memiliki izin untuk mengubah Dompet ini."
  );
}

export async function PATCH(
  request: Request,
  context: RouteContext
): Promise<Response> {
  try {
    const { user } = await requireSession(request);
    const { id } = await context.params;
    const body = await readJsonBody(request);
    const parsed = updateWalletSchema.parse(body);

    const prisma = createPrismaClient(env.DB);
    const existing = await resolveEditableWallet(prisma, id, user.id);

    const nextType = parsed.type ?? existing.type;
    let nextCoupleSpaceId = existing.coupleSpaceId;
    let nextShared = parsed.isSharedWithPartner ?? existing.isSharedWithPartner;

    if (nextType === "SHARED") {
      if (!nextCoupleSpaceId) {
        const activeSpace = await getUserActiveCoupleSpace(prisma, user.id);
        if (!activeSpace) {
          throw new ApiError(
            400,
            "Diperlukan Ruang Pasangan aktif untuk tipe Dompet Bersama."
          );
        }
        nextCoupleSpaceId = activeSpace.id;
      }
      nextShared = true;
    }

    const updated = await prisma.wallet.update({
      where: { id },
      data: {
        ...(parsed.name === undefined ? {} : { name: parsed.name }),
        type: nextType,
        coupleSpaceId: nextCoupleSpaceId,
        ...(parsed.balance === undefined ? {} : { balance: parsed.balance }),
        ...(parsed.color === undefined ? {} : { color: parsed.color }),
        ...(parsed.icon === undefined ? {} : { icon: parsed.icon }),
        isSharedWithPartner: nextShared,
        ...(parsed.isArchived === undefined
          ? {}
          : { isArchived: parsed.isArchived }),
      },
      include: {
        user: { select: PUBLIC_USER_SELECT },
        coupleSpace: { select: { id: true, name: true, status: true } },
      },
    });

    return Response.json({
      wallet: { ...updated, isOwner: updated.userId === user.id },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  context: RouteContext
): Promise<Response> {
  try {
    const { user } = await requireSession(request);
    const { id } = await context.params;
    const prisma = createPrismaClient(env.DB);

    await resolveEditableWallet(prisma, id, user.id);

    const txRefCount = await prisma.transaction.count({
      where: {
        OR: [
          { walletId: id },
          { targetWalletId: id },
          { partnerWalletId: id },
          { settlementWalletId: id },
        ],
      },
    });

    if (txRefCount > 0) {
      const archived = await prisma.wallet.update({
        where: { id },
        data: { isArchived: true },
      });
      return Response.json({
        deleted: false,
        archived: true,
        wallet: archived,
      });
    }

    await prisma.wallet.delete({ where: { id } });
    return Response.json({ deleted: true, archived: false, id });
  } catch (error) {
    return handleApiError(error);
  }
}
