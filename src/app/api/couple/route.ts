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
  getUserAllCoupleSpaces,
  handleApiError,
  PUBLIC_USER_SELECT,
  parseMonthRange,
  readJsonBody,
  requireSession,
  serializeTransaction,
  TRANSACTION_INCLUDE,
} from "@/lib/api-helpers";
import { createCoupleSpaceSchema } from "@/lib/api-types";
import type { AppPrismaClient } from "@/lib/prisma";
import { createPrismaClient } from "@/lib/prisma";

type SpaceWithMembers = Awaited<
  ReturnType<typeof getUserAllCoupleSpaces>
>[number];

async function buildCoupleSpacePayload(
  prisma: AppPrismaClient,
  space: SpaceWithMembers,
  currentUserId: string,
  monthRange: { end: Date; month: string; start: Date } | null
) {
  const memberIds = space.members.map((member) => member.userId);
  const memberNames = new Map<string, string>(
    space.members.map((member) => [member.userId, member.user.name])
  );
  const partnerMember =
    space.members.find((member) => member.userId !== currentUserId) ?? null;

  // Collect SHARED wallets belonging to this space + shared personal wallets of members
  const [wallets, partnerWallets] = await Promise.all([
    prisma.wallet.findMany({
      where: {
        isArchived: false,
        OR: [
          { coupleSpaceId: space.id },
          ...(space.status === "ACTIVE"
            ? [{ userId: { in: memberIds }, isSharedWithPartner: true }]
            : []),
        ],
      },
      include: {
        user: { select: PUBLIC_USER_SELECT },
      },
      orderBy: [{ type: "desc" }, { createdAt: "asc" }],
    }),
    space.status === "ACTIVE" && partnerMember
      ? getPartnerWalletsForCouple(prisma, partnerMember.userId)
      : Promise.resolve([]),
  ]);

  const sharedWalletIds = wallets.map((wallet) => wallet.id);

  // Fetch space transactions (filtered by month if requested) + ALL unsettled partner obligations
  const [periodTransactions, allPartnerObligations] = await Promise.all([
    prisma.transaction.findMany({
      where: {
        AND: [
          {
            OR: [
              { coupleSpaceId: space.id },
              ...(space.status === "ACTIVE" && sharedWalletIds.length > 0
                ? [{ walletId: { in: sharedWalletIds } }]
                : []),
            ],
          },
          ...(monthRange
            ? [{ date: { gte: monthRange.start, lt: monthRange.end } }]
            : []),
        ],
      },
      include: TRANSACTION_INCLUDE,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    }),
    prisma.transaction.findMany({
      where: {
        coupleSpaceId: space.id,
        type: { in: ["DEBT", "RECEIVABLE"] },
        debtStatus: { in: ["UNPAID", "PENDING_CONFIRMATION"] },
      },
      include: TRANSACTION_INCLUDE,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    }),
  ]);

  // Combine period EXPENSE/INCOME with all unsettled partner DEBT rows (deduplicated) for accurate summary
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

  // Visible shared transactions feed: EXPENSE/INCOME/TRANSFER + current user's own DEBT/RECEIVABLE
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
  try {
    const { user } = await requireSession(request);
    const url = new URL(request.url);
    const monthParam = url.searchParams.get("month");
    const monthRange = monthParam ? parseMonthRange(monthParam) : null;

    const prisma = createPrismaClient(env.DB);
    const allSpaces = await getUserAllCoupleSpaces(prisma, user.id);

    const activeRaw =
      allSpaces.find((space) => space.status === "ACTIVE") ?? null;
    const archivedRaw = allSpaces.filter(
      (space) => space.status === "ARCHIVED"
    );

    const [activeSpace, archivedSpaces] = await Promise.all([
      activeRaw
        ? buildCoupleSpacePayload(prisma, activeRaw, user.id, monthRange)
        : Promise.resolve(null),
      Promise.all(
        archivedRaw.map((space) =>
          buildCoupleSpacePayload(prisma, space, user.id, monthRange)
        )
      ),
    ]);

    return Response.json({
      month: monthRange?.month ?? null,
      activeSpace,
      archivedSpaces,
    });
  } catch (error) {
    return handleApiError(error);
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
  try {
    const { user } = await requireSession(request);
    const body = await readJsonBody(request);
    const parsed = createCoupleSpaceSchema.parse(body);

    const prisma = createPrismaClient(env.DB);
    const existingActive = await getUserActiveCoupleSpace(prisma, user.id);
    if (existingActive) {
      throw new ApiError(
        409,
        "Kamu sudah memiliki Ruang Pasangan aktif. Keluar terlebih dahulu jika ingin membuat yang baru."
      );
    }

    const inviteCode = await generateUniqueInviteCode(prisma);

    const space = await prisma.coupleSpace.create({
      data: {
        name: parsed.name,
        inviteCode,
        status: "ACTIVE",
      },
    });

    await prisma.coupleMember.create({
      data: {
        coupleSpaceId: space.id,
        userId: user.id,
        role: "OWNER",
      },
    });

    const defaultWallet = await prisma.wallet.create({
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
    });

    const fullSpace = await prisma.coupleSpace.findUnique({
      where: { id: space.id },
      include: {
        members: {
          include: { user: { select: PUBLIC_USER_SELECT } },
          orderBy: { joinedAt: "asc" },
        },
      },
    });

    return Response.json(
      {
        space: fullSpace,
        defaultWallet,
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
