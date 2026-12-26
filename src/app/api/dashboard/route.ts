import { env } from "cloudflare:workers";
import type { SplitModeValue, WalletSnapshot } from "@/lib/accounting";
import {
  calculateBudgetProgress,
  calculateCoupleDashboardSummary,
  calculatePatunganSplit,
  calculatePersonalCashflow,
} from "@/lib/accounting";
import {
  formatNetDebtText,
  getPartnerWalletsForCouple,
  getUserAllCoupleSpaces,
  handleApiError,
  PROFILE_USER_SELECT,
  parseMonthRange,
  requireSession,
  serializeTransaction,
  TRANSACTION_INCLUDE,
  toWibDateKey,
} from "@/lib/api-helpers";
import type { AppPrismaClient } from "@/lib/prisma";
import { createPrismaClient } from "@/lib/prisma";

type AllSpacesItem = Awaited<ReturnType<typeof getUserAllCoupleSpaces>>[number];

async function buildCoupleQuickSummary(
  prisma: AppPrismaClient,
  activeSpace: AllSpacesItem,
  currentUserId: string,
  monthRange: { end: Date; start: Date }
) {
  const memberIds = activeSpace.members.map((member) => member.userId);
  const memberNames = new Map<string, string>(
    activeSpace.members.map((member) => [member.userId, member.user.name])
  );
  const partnerMember =
    activeSpace.members.find((member) => member.userId !== currentUserId) ??
    null;

  const [wallets, partnerWallets] = await Promise.all([
    prisma.wallet.findMany({
      where: {
        isArchived: false,
        OR: [
          { coupleSpaceId: activeSpace.id },
          { userId: { in: memberIds }, isSharedWithPartner: true },
        ],
      },
    }),
    partnerMember
      ? getPartnerWalletsForCouple(prisma, partnerMember.userId)
      : Promise.resolve([]),
  ]);

  const sharedWalletIds = wallets.map((wallet) => wallet.id);

  const [monthSpaceTxs, unsettledObligations] = await Promise.all([
    prisma.transaction.findMany({
      where: {
        date: { gte: monthRange.start, lt: monthRange.end },
        type: { in: ["INCOME", "EXPENSE"] },
        OR: [
          { coupleSpaceId: activeSpace.id },
          ...(sharedWalletIds.length > 0
            ? [{ walletId: { in: sharedWalletIds } }]
            : []),
        ],
      },
    }),
    prisma.transaction.findMany({
      where: {
        coupleSpaceId: activeSpace.id,
        type: { in: ["DEBT", "RECEIVABLE"] },
        debtStatus: { in: ["UNPAID", "PENDING_CONFIRMATION"] },
      },
    }),
  ]);

  const txMap = new Map<string, (typeof monthSpaceTxs)[number]>();
  for (const tx of monthSpaceTxs) {
    txMap.set(tx.id, tx);
  }
  for (const tx of unsettledObligations) {
    txMap.set(tx.id, tx);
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
    coupleSpaceId: activeSpace.id,
    memberIds,
    wallets: walletSnapshots,
    transactions: Array.from(txMap.values()).map((tx) => ({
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

  const incomingConfirmationsCount = unsettledObligations.filter(
    (tx) =>
      tx.type === "RECEIVABLE" &&
      tx.userId === currentUserId &&
      tx.debtStatus === "PENDING_CONFIRMATION"
  ).length;

  return {
    hasActiveSpace: true,
    hasAnySpace: true,
    spaceId: activeSpace.id,
    spaceName: activeSpace.name,
    inviteCode: activeSpace.inviteCode,
    memberCount: activeSpace.members.length,
    partnerName: partnerMember?.user.name ?? null,
    partnerWallets,
    totalSharedBalance: summary.totalSharedBalance,
    totalSharedExpense: summary.totalSharedExpense,
    pendingConfirmationsCount: incomingConfirmationsCount,
    netDebtText: formatNetDebtText(summary.netDebt, memberNames),
  };
}

function resolveUserExpenseAmount(
  tx: {
    amount: number;
    counterpartyUserId: string | null;
    partnerShareAmount: number | null;
    payerShareAmount: number | null;
    splitMode: SplitModeValue | null;
    userId: string;
  },
  userId: string
): number {
  if (tx.splitMode === "EACH_PAYS") {
    const shares = calculatePatunganSplit(
      tx.amount,
      "EACH_PAYS",
      tx.payerShareAmount,
      tx.partnerShareAmount
    );
    if (tx.userId === userId) {
      return shares.payerShareAmount;
    }
    if (tx.counterpartyUserId === userId) {
      return shares.partnerShareAmount;
    }
    return 0;
  }
  return tx.userId === userId ? tx.amount : 0;
}

function accumulateExpenseCategory(params: {
  categoryTotals: Map<
    string,
    {
      amount: number;
      categoryId: string | null;
      color: string;
      icon: string;
      name: string;
    }
  >;
  effectiveAmount: number;
  spentByCategoryId: Map<string, number>;
  tx: {
    category: { color: string; icon: string; name: string } | null;
    categoryId: string | null;
    userId: string;
  };
  userId: string;
}): void {
  const { categoryTotals, effectiveAmount, spentByCategoryId, tx, userId } =
    params;
  const catKey = tx.categoryId ?? "__uncategorized__";
  const existingCat = categoryTotals.get(catKey) ?? {
    categoryId: tx.categoryId,
    name: tx.category?.name ?? "Tanpa Kategori",
    color: tx.category?.color ?? "#94A3B8",
    icon: tx.category?.icon ?? "tag",
    amount: 0,
  };
  existingCat.amount += effectiveAmount;
  categoryTotals.set(catKey, existingCat);

  if (tx.categoryId && tx.userId === userId) {
    spentByCategoryId.set(
      tx.categoryId,
      (spentByCategoryId.get(tx.categoryId) ?? 0) + effectiveAmount
    );
  }
}

function aggregateMonthlyStats(
  monthTransactions: ReadonlyArray<{
    amount: number;
    category: { color: string; icon: string; name: string } | null;
    categoryId: string | null;
    counterpartyUserId: string | null;
    date: Date;
    partnerShareAmount: number | null;
    payerShareAmount: number | null;
    splitMode: SplitModeValue | null;
    type: string;
    userId: string;
  }>,
  userId: string
) {
  const categoryTotals = new Map<
    string,
    {
      amount: number;
      categoryId: string | null;
      color: string;
      icon: string;
      name: string;
    }
  >();
  const spentByCategoryId = new Map<string, number>();
  const dailyMap = new Map<
    string,
    { date: string; expense: number; income: number }
  >();

  for (const tx of monthTransactions) {
    if (tx.type === "TRANSFER") {
      continue;
    }

    const dayKey = toWibDateKey(tx.date);
    const dayEntry = dailyMap.get(dayKey) ?? {
      date: dayKey,
      income: 0,
      expense: 0,
    };

    if (tx.type === "INCOME" && tx.userId === userId) {
      dayEntry.income += tx.amount;
    } else if (tx.type === "EXPENSE") {
      const effectiveAmount = resolveUserExpenseAmount(tx, userId);
      if (effectiveAmount <= 0) {
        continue;
      }

      dayEntry.expense += effectiveAmount;
      accumulateExpenseCategory({
        categoryTotals,
        spentByCategoryId,
        tx,
        effectiveAmount,
        userId,
      });
    }

    dailyMap.set(dayKey, dayEntry);
  }

  return {
    spentByCategoryId,
    spendingByCategory: Array.from(categoryTotals.values()).sort(
      (a, b) => b.amount - a.amount
    ),
    dailyTrend: Array.from(dailyMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    ),
  };
}

export async function GET(request: Request): Promise<Response> {
  try {
    const { user } = await requireSession(request);
    const url = new URL(request.url);
    const { month, start, end } = parseMonthRange(
      url.searchParams.get("month")
    );

    const prisma = createPrismaClient(env.DB);
    const allSpaces = await getUserAllCoupleSpaces(prisma, user.id);
    const hasAnySpace = allSpaces.length > 0;
    const activeSpace =
      allSpaces.find((space) => space.status === "ACTIVE") ?? null;

    const personalTxScope = {
      OR: [
        { userId: user.id },
        { counterpartyUserId: user.id, splitMode: "EACH_PAYS" as const },
      ],
    };

    const [
      profile,
      ownWallets,
      sharedSpaceWallets,
      categories,
      budgets,
      monthTransactions,
      unsettledDebts,
      recentTransactions,
      coupleSummary,
    ] = await Promise.all([
      prisma.user.findUnique({
        where: { id: user.id },
        select: PROFILE_USER_SELECT,
      }),
      prisma.wallet.findMany({
        where: { userId: user.id, isArchived: false },
        orderBy: [{ type: "asc" }, { createdAt: "asc" }],
      }),
      activeSpace
        ? prisma.wallet.findMany({
            where: {
              coupleSpaceId: activeSpace.id,
              type: "SHARED",
              isArchived: false,
            },
            orderBy: { createdAt: "asc" },
          })
        : Promise.resolve([]),
      prisma.category.findMany({
        where: { userId: user.id },
        orderBy: [{ kind: "asc" }, { name: "asc" }],
      }),
      prisma.budget.findMany({
        where: { userId: user.id, month },
        include: { category: true },
        orderBy: { category: { name: "asc" } },
      }),
      prisma.transaction.findMany({
        where: {
          AND: [
            personalTxScope,
            { date: { gte: start, lt: end } },
            { type: { in: ["INCOME", "EXPENSE", "TRANSFER"] } },
          ],
        },
        include: { category: true },
        orderBy: { date: "asc" },
      }),
      prisma.transaction.findMany({
        where: {
          userId: user.id,
          type: { in: ["DEBT", "RECEIVABLE"] },
          debtStatus: { in: ["UNPAID", "PENDING_CONFIRMATION"] },
        },
      }),
      prisma.transaction.findMany({
        where: personalTxScope,
        include: TRANSACTION_INCLUDE,
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        take: 10,
      }),
      activeSpace
        ? buildCoupleQuickSummary(prisma, activeSpace, user.id, { start, end })
        : Promise.resolve({
            hasActiveSpace: false,
            hasAnySpace,
            partnerWallets: [],
            totalSharedBalance: 0,
            totalSharedExpense: 0,
            pendingConfirmationsCount: 0,
          }),
    ]);

    const walletMap = new Map<
      string,
      (typeof ownWallets)[number] & { isOwner: boolean }
    >();
    for (const wallet of ownWallets) {
      walletMap.set(wallet.id, { ...wallet, isOwner: true });
    }
    for (const wallet of sharedSpaceWallets) {
      if (!walletMap.has(wallet.id)) {
        walletMap.set(wallet.id, {
          ...wallet,
          isOwner: wallet.userId === user.id,
        });
      }
    }
    const wallets = Array.from(walletMap.values());

    const totalPersonalBalance = ownWallets
      .filter((wallet) => wallet.type !== "SHARED")
      .reduce((sum, wallet) => sum + wallet.balance, 0);

    const sharedWalletsBalance = sharedSpaceWallets.reduce(
      (sum, wallet) => sum + wallet.balance,
      0
    );

    const cashflow = calculatePersonalCashflow(
      [...monthTransactions, ...unsettledDebts].map((tx) => ({
        userId: tx.userId,
        type: tx.type,
        amount: tx.amount,
        debtStatus: tx.debtStatus,
        splitMode: tx.splitMode,
        payerShareAmount: tx.payerShareAmount,
        partnerShareAmount: tx.partnerShareAmount,
        counterpartyUserId: tx.counterpartyUserId,
      })),
      user.id
    );

    const { spentByCategoryId, spendingByCategory, dailyTrend } =
      aggregateMonthlyStats(monthTransactions, user.id);

    const enrichedBudgets = budgets.map((budget) => {
      const spent = spentByCategoryId.get(budget.categoryId) ?? 0;
      const progress = calculateBudgetProgress(spent, budget.limitAmount);
      return {
        ...budget,
        ...progress,
      };
    });

    return Response.json({
      month,
      user: profile ?? {
        ...user,
        emailVerified: false,
        emailWeeklyRecap: true,
        emailMonthlyRecap: true,
      },
      totalPersonalBalance,
      sharedWalletsBalance,
      cashflow,
      wallets,
      categories,
      budgets: enrichedBudgets,
      recentTransactions: recentTransactions.map((tx) =>
        serializeTransaction(tx)
      ),
      spendingByCategory,
      dailyTrend,
      couple: coupleSummary,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
