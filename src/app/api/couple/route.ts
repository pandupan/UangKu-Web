import { env } from "cloudflare:workers";
import type { WalletSnapshot } from "@/lib/accounting";
import {
  calculateCoupleDashboardSummary,
  generateInviteCode,
} from "@/lib/accounting";
import {
  ApiError,
  formatNetDebtText,
  getPartnerWalletsForCouple,
  getUserActiveCoupleSpace,
  handleApiError,
  parseMonthRange,
  readJsonBody,
  requireSession,
  serializeTransaction,
  withTimingJson,
} from "@/lib/api-helpers";
import { createCoupleSpaceSchema } from "@/lib/api-types";
import {
  applyPrivateNoStore,
  SAFE_USER_REF_SELECT,
  ServerTiming,
  TRANSACTION_LIST_SELECT,
  WALLET_ITEM_SELECT,
} from "@/lib/perf";
import type { AppPrismaClient } from "@/lib/prisma";
import { createPrismaClient } from "@/lib/prisma";

type ActiveSpaceWithMembers = NonNullable<
  Awaited<ReturnType<typeof getUserActiveCoupleSpace>>
>;

async function buildActiveCoupleSpacePayload(
  prisma: AppPrismaClient,
  space: ActiveSpaceWithMembers,
  currentUserId: string,
  monthRange: { end: Date; month: string; start: Date } | null
) {
  const memberIds = space.members.map((member) => member.userId);
  const memberNames = new Map<string, string>(
    space.members.map((member) => [member.userId, member.user.name])
  );
  const partnerMember =
    space.members.find((member) => member.userId !== currentUserId) ?? null;

  // Wave 1: wallets, partner wallet options, and unsettled obligations all in parallel
  const [wallets, partnerWallets, allPartnerObligations] = await Promise.all([
    prisma.wallet.findMany({
      where: {
        isArchived: false,
        OR: [
          { coupleSpaceId: space.id },
          { userId: { in: memberIds }, isSharedWithPartner: true },
        ],
      },
      select: {
        ...WALLET_ITEM_SELECT,
        user: { select: SAFE_USER_REF_SELECT },
      },
      orderBy: [{ type: "desc" }, { createdAt: "asc" }],
    }),
    partnerMember
      ? getPartnerWalletsForCouple(prisma, partnerMember.userId)
      : Promise.resolve([]),
    prisma.transaction.findMany({
      where: {
        coupleSpaceId: space.id,
        type: { in: ["DEBT", "RECEIVABLE"] },
        debtStatus: { in: ["UNPAID", "PENDING_CONFIRMATION"] },
      },
      select: TRANSACTION_LIST_SELECT,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    }),
  ]);

  const sharedWalletIds = wallets.map((wallet) => wallet.id);

  const periodTransactions = await prisma.transaction.findMany({
    where: {
      AND: [
        {
          OR: [
            { coupleSpaceId: space.id },
            ...(sharedWalletIds.length > 0
              ? [{ walletId: { in: sharedWalletIds } }]
              : []),
          ],
        },
        ...(monthRange
          ? [{ date: { gte: monthRange.start, lt: monthRange.end } }]
          : []),
      ],
    },
    select: TRANSACTION_LIST_SELECT,
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });

  const summaryTxMap = new Map<string, (typeof periodTransactions)[number]>();
  for (const tx of periodTransactions) {
    if (tx.type === "EXPENSE" || tx.type === "INCOME") {
      summaryTxMap.set(tx.id, tx);
    }
  }
  for (const tx of allPartnerObligations) {
    summaryTxMap.set(tx.id, tx);
  }

  const walletSnapshots: WalletSnapshot[] = wallets.map((wallet) => ({
    id: wallet.id,
    userId: wallet.userId,
    coupleSpaceId: wallet.coupleSpaceId,
    type: wallet.type,
    balance: wallet.balance,
    isSharedWithPartner: wallet.isSharedWithPartner,
    isArchived: wallet.isArchived,
  }));

  const summary = calculateCoupleDashboardSummary({
    coupleSpaceId: space.id,
    memberIds,
    wallets: walletSnapshots,
    transactions: Array.from(summaryTxMap.values()).map((tx) => ({
      userId: tx.userId,
      walletId: tx.walletId,
      targetWalletId: tx.targetWalletId,
      partnerWalletId: tx.partnerWalletId,
      coupleSpaceId: tx.coupleSpaceId,
      isCoupleShared: tx.isCoupleShared,
      type: tx.type,
      amount: tx.amount,
      splitMode: tx.splitMode,
      payerShareAmount: tx.payerShareAmount,
      partnerShareAmount: tx.partnerShareAmount,
      counterpartyUserId: tx.counterpartyUserId,
      debtStatus: tx.debtStatus,
      linkedTransactionId: tx.linkedTransactionId,
    })),
  });

  const visibleTransactions = periodTransactions
    .filter(
      (tx) =>
        tx.type === "EXPENSE" ||
        tx.type === "INCOME" ||
        tx.type === "TRANSFER" ||
        tx.userId === currentUserId
    )
    .map((tx) => serializeTransaction(tx));

  const pendingConfirmations = allPartnerObligations
    .filter(
      (tx) =>
        tx.debtStatus === "PENDING_CONFIRMATION" && tx.userId === currentUserId
    )
    .map((tx) => ({
      ...serializeTransaction(tx),
      direction:
        tx.type === "RECEIVABLE"
          ? ("INCOMING_CONFIRM" as const)
          : ("AWAITING_PARTNER" as const),
    }));

  const unsettledObligations = allPartnerObligations
    .filter((tx) => tx.userId === currentUserId)
    .map((tx) => serializeTransaction(tx));

  return {
    id: space.id,
    name: space.name,
    inviteCode: space.inviteCode,
    inviteUrl: `/couple?join=${space.inviteCode}`,
    status: space.status,
    archivedAt: space.archivedAt,
    createdAt: space.createdAt,
    members: space.members.map((member) => ({
      id: member.id,
      userId: member.userId,
      role: member.role,
      joinedAt: member.joinedAt,
      user: member.user,
    })),
    summary,
    netDebtText: formatNetDebtText(summary.netDebt, memberNames),
    wallets: wallets.map((wallet) => ({
      ...wallet,
      isOwner: wallet.userId === currentUserId,
    })),
    partnerWallets,
    transactions: visibleTransactions,
    pendingConfirmations,
    unsettledObligations,
  };
}

export async function GET(request: Request): Promise<Response> {
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  try {
    const { user } = await timing.measure("auth", () =>
      requireSession(request)
    );
    const url = new URL(request.url);
    const monthParam = url.searchParams.get("month");
    const monthRange = monthParam ? parseMonthRange(monthParam) : null;

    const prisma = createPrismaClient(env.DB);
    const activeRaw = await timing.measure("db_space", () =>
      getUserActiveCoupleSpace(prisma, user.id)
    );

    const activeSpace = activeRaw
      ? await timing.measure("db_detail", () =>
          buildActiveCoupleSpacePayload(prisma, activeRaw, user.id, monthRange)
        )
      : null;

    stopTotal();
    return withTimingJson(
      {
        month: monthRange?.month ?? null,
        activeSpace,
      },
      timing
    );
  } catch (error) {
    stopTotal();
    return applyPrivateNoStore(timing.apply(handleApiError(error)));
  }
}

async function generateUniqueInviteCode(
  prisma: AppPrismaClient,
  attempt = 0
): Promise<string> {
  if (attempt >= 5) {
    throw new ApiError(500, "Gagal membuat kode undangan unik. Coba lagi.");
  }
  const code = generateInviteCode(8);
  const existing = await prisma.coupleSpace.findUnique({
    where: { inviteCode: code },
    select: { id: true },
  });
  if (!existing) {
    return code;
  }
  return generateUniqueInviteCode(prisma, attempt + 1);
}

export async function POST(request: Request): Promise<Response> {
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  try {
    const [{ user }, body] = await Promise.all([
      timing.measure("auth", () => requireSession(request)),
      readJsonBody(request),
    ]);
    const parsed = createCoupleSpaceSchema.parse(body);

    const prisma = createPrismaClient(env.DB);
    const [existingActive, inviteCode] = await timing.measure("db_check", () =>
      Promise.all([
        getUserActiveCoupleSpace(prisma, user.id),
        generateUniqueInviteCode(prisma),
      ])
    );

    if (existingActive) {
      throw new ApiError(
        409,
        "Kamu sudah memiliki Ruang Pasangan aktif. Keluar terlebih dahulu jika ingin membuat yang baru."
      );
    }

    const space = await timing.measure("db_space", () =>
      prisma.coupleSpace.create({
        data: {
          name: parsed.name,
          inviteCode,
          status: "ACTIVE",
        },
        select: {
          id: true,
          name: true,
          inviteCode: true,
          status: true,
          archivedAt: true,
          createdAt: true,
        },
      })
    );

    const [member, defaultWallet] = await timing.measure("db_init", () =>
      Promise.all([
        prisma.coupleMember.create({
          data: {
            coupleSpaceId: space.id,
            userId: user.id,
            role: "OWNER",
          },
          select: {
            id: true,
            coupleSpaceId: true,
            userId: true,
            role: true,
            joinedAt: true,
            user: { select: SAFE_USER_REF_SELECT },
          },
        }),
        prisma.wallet.create({
          data: {
            userId: user.id,
            coupleSpaceId: space.id,
            name: "Dompet Bersama",
            type: "SHARED",
            balance: 0,
            color: "#A78BFA",
            icon: "users",
            isSharedWithPartner: true,
          },
          select: WALLET_ITEM_SELECT,
        }),
      ])
    );

    stopTotal();
    return withTimingJson(
      {
        space: {
          ...space,
          inviteUrl: `/couple?join=${space.inviteCode}`,
          members: [member],
        },
        defaultWallet,
      },
      timing,
      { status: 201 }
    );
  } catch (error) {
    stopTotal();
    return applyPrivateNoStore(timing.apply(handleApiError(error)));
  }
}
