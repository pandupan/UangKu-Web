import { env } from "cloudflare:workers";
import type { WalletSnapshot } from "@/lib/accounting";
import {
  calculateBudgetProgress,
  calculateCoupleDashboardSummary,
  calculatePersonalCashflow,
} from "@/lib/accounting";
import {
  formatNetDebtText,
  getUserActiveCoupleSpace,
  handleApiError,
  PUBLIC_USER_SELECT,
  parseMonthRange,
  requireSession,
  serializeTransaction,
  TRANSACTION_INCLUDE,
} from "@/lib/api-helpers";
import type { AppPrismaClient } from "@/lib/prisma";
import { createPrismaClient } from "@/lib/prisma";

function toWibDateKey(date: Date): string {
  const wibMillis = date.getTime() + 7 * 60 * 60 * 1000;
  return new Date(wibMillis).toISOString().slice(0, 10);
}

async function buildCoupleQuickSummary(
  prisma: AppPrismaClient,
  activeSpace: NonNullable<
    Awaited<ReturnType<typeof getUserActiveCoupleSpace>>
  >,
  currentUserId: string,
  monthRange: { end: Date; start: Date }
) {
  const memberIds = activeSpace.members.map((member) => member.userId);
  const memberNames = new Map<string, string>(
    activeSpace.members.map((member) => [member.userId, member.user.name])
  );

  const wallets = await prisma.wallet.findMany({
    where: {
      isArchived: false,
      OR: [
        { coupleSpaceId: activeSpace.id },
        { userId: { in: memberIds }, isSharedWithPartner: true },
      ],
    },
  });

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
    spaceId: activeSpace.id,
    spaceName: activeSpace.name,
    inviteCode: activeSpace.inviteCode,
    memberCount: activeSpace.members.length,
    partnerName: activeSpace.partner?.name ?? null,
    totalSharedBalance: summary.totalSharedBalance,
    totalSharedExpense: summary.totalSharedExpense,
    pendingConfirmationsCount: incomingConfirmationsCount,
    netDebtText: formatNetDebtText(summary.netDebt, memberNames),
  };
}

function aggregateMonthlyStats(
  monthTransactions: ReadonlyArray<{
    amount: number;
    category: { color: string; icon: string; name: string } | null;
    categoryId: string | null;
    date: Date;
    type: string;
  }>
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

    if (tx.type === "INCOME") {
      dayEntry.income += tx.amount;
    } else if (tx.type === "EXPENSE") {
      dayEntry.expense += tx.amount;

      const catKey = tx.categoryId ?? "__uncategorized__";
      const existingCat = categoryTotals.get(catKey) ?? {
        categoryId: tx.categoryId,
        name: tx.category?.name ?? "Tanpa Kategori",
        color: tx.category?.color ?? "#94A3B8",
        icon: tx.category?.icon ?? "tag",
        amount: 0,
      };
      existingCat.amount += tx.amount;
      categoryTotals.set(catKey, existingCat);

      if (tx.categoryId) {
        spentByCategoryId.set(
          tx.categoryId,
          (spentByCategoryId.get(tx.categoryId) ?? 0) + tx.amount
        );
      }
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
    const activeSpace = await getUserActiveCoupleSpace(prisma, user.id);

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
        select: PUBLIC_USER_SELECT,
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
          userId: user.id,
          date: { gte: start, lt: end },
          type: { in: ["INCOME", "EXPENSE", "TRANSFER"] },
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
        where: { userId: user.id },
        include: TRANSACTION_INCLUDE,
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        take: 10,
      }),
      activeSpace
        ? buildCoupleQuickSummary(prisma, activeSpace, user.id, { start, end })
        : Promise.resolve({
            hasActiveSpace: false,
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
      })),
      user.id
    );

    const { spentByCategoryId, spendingByCategory, dailyTrend } =
      aggregateMonthlyStats(monthTransactions);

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
      user: profile ?? user,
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
