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
import { createWalletSchema } from "@/lib/api-types";
import { ServerTiming } from "@/lib/perf";
import { createPrismaClient } from "@/lib/prisma";

export async function GET(request: Request): Promise<Response> {
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  try {
    const { user } = await timing.measure("auth", () =>
      requireSession(request)
    );
    const prisma = createPrismaClient(env.DB);

    const [ownWallets, activeSpace] = await timing.measure("db", () =>
      Promise.all([
        prisma.wallet.findMany({
          where: { userId: user.id, isArchived: false },
          include: {
            user: { select: PUBLIC_USER_SELECT },
            coupleSpace: { select: { id: true, name: true, status: true } },
          },
          orderBy: [{ type: "asc" }, { createdAt: "asc" }],
        }),
        getUserActiveCoupleSpace(prisma, user.id),
      ])
    );

    const partnerMember =
      activeSpace?.members.find((member) => member.userId !== user.id) ?? null;

    const [sharedCoupleWallets, partnerSharedWallets] = activeSpace
      ? await timing.measure("db_couple", () =>
          Promise.all([
            prisma.wallet.findMany({
              where: {
                coupleSpaceId: activeSpace.id,
                type: "SHARED",
                isArchived: false,
              },
              include: {
                user: { select: PUBLIC_USER_SELECT },
                coupleSpace: { select: { id: true, name: true, status: true } },
              },
              orderBy: { createdAt: "asc" },
            }),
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
                    coupleSpace: {
                      select: { id: true, name: true, status: true },
                    },
                  },
                  orderBy: { createdAt: "asc" },
                })
              : Promise.resolve([]),
          ])
        )
      : [[], []];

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

    stopTotal();
    return withTimingJson(
      {
        wallets: Array.from(walletMap.values()),
        partnerSharedWallets: partnerSharedWallets.map((wallet) => ({
          ...wallet,
          isOwner: false,
        })),
      },
      timing
    );
  } catch (error) {
    stopTotal();
    return timing.apply(handleApiError(error));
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
    const parsed = createWalletSchema.parse(body);

    const prisma = createPrismaClient(env.DB);
    let coupleSpaceId: string | null = null;
    let isSharedWithPartner = parsed.isSharedWithPartner ?? false;

    if (parsed.type === "SHARED") {
      const activeSpace = await timing.measure("db_space", () =>
        getUserActiveCoupleSpace(prisma, user.id)
      );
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

    const wallet = await timing.measure("db_create", () =>
      prisma.wallet.create({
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
      })
    );

    stopTotal();
    return withTimingJson({ wallet: { ...wallet, isOwner: true } }, timing, {
      status: 201,
    });
  } catch (error) {
    stopTotal();
    return timing.apply(handleApiError(error));
  }
}
