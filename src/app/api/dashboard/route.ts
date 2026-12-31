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
  getUserActiveCoupleSpace,
  handleApiError,
  PROFILE_USER_SELECT,
  parseMonthRange,
  requireSession,
  serializeTransaction,
  toWibDateKey,
  withTimingJson,
} from "@/lib/api-helpers";
import {
  applyPrivateNoStore,
  BUDGET_WITH_CATEGORY_SELECT,
  CATEGORY_ITEM_SELECT,
  COUPLE_SUMMARY_TX_SELECT,
  ServerTiming,
  TRANSACTION_LIST_SELECT,
  WALLET_ITEM_SELECT,
} from "@/lib/perf";
import type { AppPrismaClient } from "@/lib/prisma";
import { createPrismaClient } from "@/lib/prisma";
import {
  getTodayWibYmd,
  materializeDueRecurringTransactions,
} from "@/lib/recurring";

const MAX_UNSETTLED_ON_DASHBOARD = 20;

type ActiveSpaceItem = NonNullable<
  Awaited<ReturnType<typeof getUserActiveCoupleSpace>>
>;

async function buildCoupleQuickSummary(
  prisma: AppPrismaClient,
  activeSpace: ActiveSpaceItem,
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

  // Run wallets, partner wallet options, and unsettled obligations in parallel
  const [wallets, partnerWallets, unsettledObligations] = await Promise.all([
    prisma.wallet.findMany({
      where: {
        isArchived: false,
        OR: [
          { coupleSpaceId: activeSpace.id },
          { userId: { in: memberIds }, isSharedWithPartner: true },
        ],
      },
      select: WALLET_ITEM_SELECT,
      orderBy: [{ type: "asc" }, { createdAt: "asc" }],
    }),
    partnerMember
      ? getPartnerWalletsForCouple(prisma, partnerMember.userId)
      : Promise.resolve([]),
    prisma.transaction.findMany({
      where: {
        coupleSpaceId: activeSpace.id,
        type: { in: ["DEBT", "RECEIVABLE"] },
        debtStatus: { in: ["UNPAID", "PENDING_CONFIRMATION"] },
      },
      select: COUPLE_SUMMARY_TX_SELECT,
    }),
  ]);

  const sharedWalletIds = wallets.map((wallet) => wallet.id);

  const monthSpaceTxs = await prisma.transaction.findMany({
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
    select: COUPLE_SUMMARY_TX_SELECT,
  });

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

  const sharedSpaceWallets = wallets.filter(
    (wallet) =>
      wallet.coupleSpaceId === activeSpace.id && wallet.type === "SHARED"
  );

  return {
    sharedSpaceWallets,
    coupleSummary: {
      hasActiveSpace: true,
      hasAnySpace: true,
      spaceId: activeSpace.id,
      spaceName: activeSpace.name,
      inviteCode: activeSpace.inviteCode,
      memberCount: activeSpace.members.length,
      partnerId: partnerMember?.userId ?? null,
      partnerName: partnerMember?.user.name ?? null,
      partnerWallets,
      totalSharedBalance: summary.totalSharedBalance,
      totalSharedExpense: summary.totalSharedExpense,
      pendingConfirmationsCount: incomingConfirmationsCount,
      netDebtText: formatNetDebtText(summary.netDebt, memberNames),
    },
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
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  try {
    const { user } = await timing.measure("auth", () =>
      requireSession(request)
    );
    const url = new URL(request.url);
    const { month, start, end } = parseMonthRange(
      url.searchParams.get("month")
    );

    const prisma = createPrismaClient(env.DB);
    const todayYmd = getTodayWibYmd();

    const personalTxScope = {
      OR: [
        { userId: user.id },
        { counterpartyUserId: user.id, splitMode: "EACH_PAYS" as const },
      ],
    };

    // Wave 1: fast recurring existence pre-check in parallel with reads unaffected by materialization.
    const [
      hasDueRecurring,
      activeSpace,
      profile,
      categories,
      friendCount,
      pendingFriendRequestsCount,
    ] = await timing.measure("db_meta", () =>
      Promise.all([
        prisma.recurringTransaction.findFirst({
          where: {
            userId: user.id,
            isActive: true,
            nextRunDate: { lte: todayYmd },
          },
          select: { id: true },
        }),
        getUserActiveCoupleSpace(prisma, user.id),
        prisma.user.findUnique({
          where: { id: user.id },
          select: PROFILE_USER_SELECT,
        }),
        prisma.category.findMany({
          where: { userId: user.id },
          select: CATEGORY_ITEM_SELECT,
          orderBy: [{ kind: "asc" }, { name: "asc" }],
        }),
        prisma.friendship.count({
          where: {
            status: "ACCEPTED",
            OR: [{ userId: user.id }, { friendUserId: user.id }],
          },
        }),
        prisma.friendship.count({
          where: {
            status: "PENDING",
            friendUserId: user.id,
          },
        }),
      ])
    );

    if (hasDueRecurring) {
      await timing.measure("db_recurring", () =>
        materializeDueRecurringTransactions({
          db: env.DB,
          prisma,
          userId: user.id,
          todayYmd,
        })
      );
    }

    // Wave 2: read balances, budgets, transactions, and couple summary (if active) in parallel
    // after any due recurring rules have materialized.
    const [
      ownWallets,
      budgets,
      monthTransactions,
      unsettledDebts,
      recentTransactions,
      coupleData,
    ] = await timing.measure("db", () =>
      Promise.all([
        prisma.wallet.findMany({
          where: { userId: user.id, isArchived: false },
          select: WALLET_ITEM_SELECT,
          orderBy: [{ type: "asc" }, { createdAt: "asc" }],
        }),
        prisma.budget.findMany({
          where: { userId: user.id, month },
          select: BUDGET_WITH_CATEGORY_SELECT,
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
          select: {
            userId: true,
            type: true,
            amount: true,
            date: true,
            categoryId: true,
            debtStatus: true,
            splitMode: true,
            payerShareAmount: true,
            partnerShareAmount: true,
            counterpartyUserId: true,
            category: { select: { name: true, color: true, icon: true } },
          },
          orderBy: { date: "asc" },
        }),
        prisma.transaction.findMany({
          where: {
            userId: user.id,
            type: { in: ["DEBT", "RECEIVABLE"] },
            debtStatus: { in: ["UNPAID", "PENDING_CONFIRMATION"] },
          },
          select: TRANSACTION_LIST_SELECT,
          orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        }),
        prisma.transaction.findMany({
          where: personalTxScope,
          select: TRANSACTION_LIST_SELECT,
          orderBy: [{ date: "desc" }, { createdAt: "desc" }],
          take: 10,
        }),
        activeSpace
          ? buildCoupleQuickSummary(prisma, activeSpace, user.id, {
              start,
              end,
            })
          : Promise.resolve(null),
      ])
    );

    const sharedSpaceWallets = coupleData?.sharedSpaceWallets ?? [];
    const coupleSummary = coupleData?.coupleSummary ?? {
      hasActiveSpace: false,
      hasAnySpace: false,
      partnerWallets: [],
      totalSharedBalance: 0,
      totalSharedExpense: 0,
      pendingConfirmationsCount: 0,
    };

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

    stopTotal();
    return withTimingJson(
      {
        month,
        user: profile ?? {
          ...user,
          friendCode: null,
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
        unsettledTransactions: unsettledDebts
          .slice(0, MAX_UNSETTLED_ON_DASHBOARD)
          .map((tx) => serializeTransaction(tx)),
        spendingByCategory,
        dailyTrend,
        couple: coupleSummary,
        friendCount,
        pendingFriendRequestsCount,
      },
      timing
    );
  } catch (error) {
    stopTotal();
    return applyPrivateNoStore(timing.apply(handleApiError(error)));
  }
}
