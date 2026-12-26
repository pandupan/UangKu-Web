import { env } from "cloudflare:workers";
import {
  ApiError,
  getUserActiveCoupleSpace,
  getUserAllCoupleSpaces,
  handleApiError,
  PUBLIC_USER_SELECT,
  readJsonBody,
  requireSession,
} from "@/lib/api-helpers";
import { createWalletSchema } from "@/lib/api-types";
import { createPrismaClient } from "@/lib/prisma";

export async function GET(request: Request): Promise<Response> {
  try {
    const { user } = await requireSession(request);
    const prisma = createPrismaClient(env.DB);

    const [ownWallets, allSpaces] = await Promise.all([
      prisma.wallet.findMany({
        where: { userId: user.id, isArchived: false },
        include: {
          user: { select: PUBLIC_USER_SELECT },
          coupleSpace: { select: { id: true, name: true, status: true } },
        },
        orderBy: [{ type: "asc" }, { createdAt: "asc" }],
      }),
      getUserAllCoupleSpaces(prisma, user.id),
    ]);

    const spaceIds = allSpaces.map((space) => space.id);
    const activeSpace =
      allSpaces.find((space) => space.status === "ACTIVE") ?? null;
    const partnerMember =
      activeSpace?.members.find((member) => member.userId !== user.id) ?? null;

    const [sharedCoupleWallets, partnerSharedWallets] = await Promise.all([
      spaceIds.length > 0
        ? prisma.wallet.findMany({
            where: {
              coupleSpaceId: { in: spaceIds },
              type: "SHARED",
              isArchived: false,
            },
            include: {
              user: { select: PUBLIC_USER_SELECT },
              coupleSpace: { select: { id: true, name: true, status: true } },
            },
            orderBy: { createdAt: "asc" },
          })
        : Promise.resolve([]),
      partnerMember
        ? prisma.wallet.findMany({
            where: {
              userId: partnerMember.userId,
              isSharedWithPartner: true,
              type: { not: "SHARED" },
              isArchived: false,
            },
            include: {
              user: { select: PUBLIC_USER_SELECT },
              coupleSpace: { select: { id: true, name: true, status: true } },
            },
            orderBy: { createdAt: "asc" },
          })
        : Promise.resolve([]),
    ]);

    // Merge user's own wallets + SHARED wallets in their CoupleSpaces (deduplicated)
    const walletMap = new Map<
      string,
      (typeof ownWallets)[number] & { isOwner: boolean }
    >();

    for (const wallet of ownWallets) {
      walletMap.set(wallet.id, { ...wallet, isOwner: true });
    }
    for (const wallet of sharedCoupleWallets) {
      if (!walletMap.has(wallet.id)) {
        walletMap.set(wallet.id, {
          ...wallet,
          isOwner: wallet.userId === user.id,
        });
      }
    }

    return Response.json({
      wallets: Array.from(walletMap.values()),
      partnerSharedWallets: partnerSharedWallets.map((wallet) => ({
        ...wallet,
        isOwner: false,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const { user } = await requireSession(request);
    const body = await readJsonBody(request);
    const parsed = createWalletSchema.parse(body);

    const prisma = createPrismaClient(env.DB);
    let coupleSpaceId: string | null = null;
    let isSharedWithPartner = parsed.isSharedWithPartner ?? false;

    if (parsed.type === "SHARED") {
      const activeSpace = await getUserActiveCoupleSpace(prisma, user.id);
      if (!activeSpace) {
        throw new ApiError(
          400,
          "Kamu harus bergabung di Ruang Pasangan aktif untuk membuat Dompet Bersama."
        );
      }
      if (parsed.coupleSpaceId && parsed.coupleSpaceId !== activeSpace.id) {
        throw new ApiError(
          403,
          "Dompet Bersama hanya dapat dibuat pada Ruang Pasangan aktif milikmu."
        );
      }
      coupleSpaceId = activeSpace.id;
      isSharedWithPartner = true;
    }

    const defaultsByType = {
      SHARED: { color: "#A78BFA", icon: "shared" },
      INVESTMENT: { color: "#60A5FA", icon: "investment" },
      CASH: { color: "#FFD54F", icon: "wallet" },
      BANK: { color: "#FFD54F", icon: "bank" },
      EWALLET: { color: "#FFD54F", icon: "ewallet" },
    } as const;
    const defaults = defaultsByType[parsed.type];

    const wallet = await prisma.wallet.create({
      data: {
        userId: user.id,
        coupleSpaceId,
        name: parsed.name,
        type: parsed.type,
        balance: parsed.balance,
        color: parsed.color ?? defaults.color,
        icon: parsed.icon ?? defaults.icon,
        isSharedWithPartner,
      },
      include: {
        user: { select: PUBLIC_USER_SELECT },
        coupleSpace: { select: { id: true, name: true, status: true } },
      },
    });

    return Response.json(
      { wallet: { ...wallet, isOwner: true } },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
