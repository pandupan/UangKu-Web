import { budgetsQuery } from "./budgets";
import { categorySpendingQuery, dailyTotalsQuery } from "./cashflow";
import { categoriesQuery } from "./categories";
import type { Profile } from "./columns";
import { profileJson } from "./columns";
import { coupleQueries, toCoupleOverview } from "./couple";
import { jsonQuery, query, readAll } from "./d1";
import { toDateKey } from "./dates";
import { monthRange } from "./period";
import { recordDueRecurring } from "./recurring";
import { UNSETTLED } from "./sql";
import { NEWEST_FIRST, transactionsQuery } from "./transactions/rows";
import { isOwnOrShared, partnerWalletsQuery } from "./wallets";

const RECENT_COUNT = 10;
const MAX_UNSETTLED = 20;

const first = <T>(rows: T[]) => rows[0];

function dashboardQueries(db: D1Database, userId: string, month: string) {
  const period = monthRange(month);
  const forUser = (sql: string) => db.prepare(sql).bind(userId);

  return {
    ...coupleQueries(db, userId, period),
    partnerWallets: partnerWalletsQuery(db, userId),
    profile: jsonQuery<Profile>(
      forUser(
        `SELECT ${profileJson("u")} AS "json" FROM "user" u WHERE u."id" = ?1`
      )
    ),
    categories: categoriesQuery(db, userId),
    budgets: budgetsQuery(db, userId, month),
    counts: query(
      db
        .prepare(
          `SELECT COALESCE(SUM("status" = 'ACCEPTED'), 0) AS "friendCount",
             COALESCE(SUM("status" = 'PENDING' AND "friendUserId" = ?1), 0) AS "pendingFriendRequestsCount",
             EXISTS (SELECT 1 FROM "RecurringTransaction"
               WHERE "userId" = ?1 AND "isActive" = 1 AND "nextRunDate" <= ?2) AS "hasDueRecurring"
           FROM "Friendship" WHERE "userId" = ?1 OR "friendUserId" = ?1`
        )
        .bind(userId, toDateKey()),
      first<{
        friendCount: number;
        hasDueRecurring: number;
        pendingFriendRequestsCount: number;
      }>
    ),
    dailyTrend: dailyTotalsQuery(db, userId, period),
    spendingByCategory: categorySpendingQuery(db, userId, period),
    owed: query(
      forUser(
        `SELECT COALESCE(SUM(iif(t."type" = 'DEBT', t."amount", 0)), 0) AS "unpaidDebtTotal",
           COALESCE(SUM(iif(t."type" = 'RECEIVABLE', t."amount", 0)), 0) AS "unpaidReceivableTotal"
         FROM "Transaction" t WHERE t."userId" = ?1 AND ${UNSETTLED}`
      ),
      first<{ unpaidDebtTotal: number; unpaidReceivableTotal: number }>
    ),
    // Yang menunggu konfirmasi didahulukan supaya tidak hilang di balik hutang yang lebih baru.
    unsettled: transactionsQuery(
      db,
      `t."userId" = ?1 AND ${UNSETTLED}
       ORDER BY t."debtStatus" = 'PENDING_CONFIRMATION' DESC, ${NEWEST_FIRST} LIMIT ${MAX_UNSETTLED}`,
      userId
    ),
    // Dua sumber dicari terpisah supaya catatan sendiri cukup dibaca dari ujung indeks tanggal.
    recent: transactionsQuery(
      db,
      `t."id" IN (
         SELECT "id" FROM (SELECT t."id" FROM "Transaction" t WHERE t."userId" = ?1
           ORDER BY ${NEWEST_FIRST} LIMIT ${RECENT_COUNT})
         UNION SELECT "id" FROM (SELECT t."id" FROM "Transaction" t
           WHERE t."counterpartyUserId" = ?1 AND t."splitMode" = 'EACH_PAYS'
           ORDER BY ${NEWEST_FIRST} LIMIT ${RECENT_COUNT}))
       ORDER BY ${NEWEST_FIRST} LIMIT ${RECENT_COUNT}`,
      userId
    ),
  };
}

const sum = <T>(items: readonly T[], amount: (item: T) => number) =>
  items.reduce((total, item) => total + amount(item), 0);

/** Seluruh isi beranda, dibaca dalam satu perjalanan ke database. */
export async function getDashboard(
  db: D1Database,
  user: { id: string; name: string },
  monthInput: string | null
) {
  const { month } = monthRange(monthInput);
  let rows = await readAll(db, dashboardQueries(db, user.id, month));
  if (rows.counts.hasDueRecurring && (await recordDueRecurring(db, user)) > 0) {
    rows = await readAll(db, dashboardQueries(db, user.id, month));
  }

  const couple = toCoupleOverview(user.id, rows);
  const wallets = rows.wallets.filter(isOwnOrShared);
  const totalIncome = sum(rows.dailyTrend, (day) => day.income);
  const totalExpense = sum(rows.dailyTrend, (day) => day.expense);

  return {
    month,
    user: rows.profile[0],
    totalPersonalBalance: sum(
      wallets.filter(({ type }) => type !== "SHARED"),
      ({ balance }) => balance
    ),
    sharedWalletsBalance: sum(
      wallets.filter(({ type }) => type === "SHARED"),
      ({ balance }) => balance
    ),
    cashflow: {
      totalIncome,
      totalExpense,
      netCashflow: totalIncome - totalExpense,
      ...rows.owed,
    },
    wallets,
    categories: rows.categories,
    budgets: rows.budgets,
    recentTransactions: rows.recent,
    unsettledTransactions: rows.unsettled,
    spendingByCategory: rows.spendingByCategory,
    dailyTrend: rows.dailyTrend,
    couple: couple
      ? {
          hasActiveSpace: true,
          hasAnySpace: true,
          spaceId: couple.space.id,
          spaceName: couple.space.name,
          inviteCode: couple.space.inviteCode,
          memberCount: couple.space.members.length,
          partnerId: couple.partner?.id ?? null,
          partnerName: couple.partner?.name ?? null,
          partnerWallets: rows.partnerWallets,
          totalSharedBalance: couple.summary.totalSharedBalance,
          totalSharedExpense: couple.summary.totalSharedExpense,
          pendingConfirmationsCount: rows.obligations.filter(
            (tx) =>
              tx.type === "RECEIVABLE" &&
              tx.userId === user.id &&
              tx.debtStatus === "PENDING_CONFIRMATION"
          ).length,
          netDebtText: couple.netDebtText,
        }
      : {
          hasActiveSpace: false,
          hasAnySpace: false,
          partnerWallets: [],
          totalSharedBalance: 0,
          totalSharedExpense: 0,
          pendingConfirmationsCount: 0,
        },
    friendCount: rows.counts.friendCount,
    pendingFriendRequestsCount: rows.counts.pendingFriendRequestsCount,
  };
}
