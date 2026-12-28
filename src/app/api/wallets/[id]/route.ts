import { env } from "cloudflare:workers";
import {
  ApiError,
  getUserActiveCoupleSpace,
  handleApiError,
  PUBLIC_USER_SELECT,
  readJsonBody,
  requireSession,
  withTimingJson,
} from "@/lib/api-helpers";
import { updateWalletSchema } from "@/lib/api-types";
import { ServerTiming } from "@/lib/perf";
import { createPrismaClient } from "@/lib/prisma";
import { isOwnedStorageKeyPrefix } from "@/lib/rate-limit";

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
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  try {
    const [{ user }, { id }, body] = await Promise.all([
      timing.measure("auth", () => requireSession(request)),
      context.params,
      readJsonBody(request),
    ]);
    const parsed = updateWalletSchema.parse(body);

    const prisma = createPrismaClient(env.DB);
    const existing = await timing.measure("db_read", () =>
      resolveEditableWallet(prisma, id, user.id)
    );

    if (
      parsed.icon !== undefined &&
      parsed.icon !== existing.icon &&
      parsed.icon.startsWith("img:") &&
      !isOwnedStorageKeyPrefix(parsed.icon.slice(4), "wallets", user.id)
    ) {
      throw new ApiError(
        403,
        "Foto ikon Dompet tidak valid atau bukan milikmu.",
        "INVALID_WALLET_ICON"
      );
    }

    const nextType = parsed.type ?? existing.type;
    let nextCoupleSpaceId = existing.coupleSpaceId;
    let nextShared = parsed.isSharedWithPartner ?? existing.isSharedWithPartner;

    if (nextType === "SHARED") {
      if (!nextCoupleSpaceId) {
        const activeSpace = await timing.measure("db_space", () =>
          getUserActiveCoupleSpace(prisma, user.id)
        );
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

    const updated = await timing.measure("db_update", () =>
      prisma.wallet.update({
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
      })
    );

    stopTotal();
    return withTimingJson(
      { wallet: { ...updated, isOwner: updated.userId === user.id } },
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

    const [, txRefCount] = await timing.measure("db_check", () =>
      Promise.all([
        resolveEditableWallet(prisma, id, user.id),
        prisma.transaction.count({
          where: {
            OR: [
              { walletId: id },
              { targetWalletId: id },
              { partnerWalletId: id },
              { settlementWalletId: id },
            ],
          },
        }),
      ])
    );

    if (txRefCount > 0) {
      const archived = await timing.measure("db_archive", () =>
        prisma.wallet.update({
          where: { id },
          data: { isArchived: true },
        })
      );
      stopTotal();
      return withTimingJson(
        {
          deleted: false,
          archived: true,
          wallet: archived,
        },
        timing
      );
    }

    await timing.measure("db_delete", () =>
      prisma.wallet.delete({ where: { id } })
    );
    stopTotal();
    return withTimingJson({ deleted: true, archived: false, id }, timing);
  } catch (error) {
    stopTotal();
    return timing.apply(handleApiError(error));
  }
}
