import { categorySpendingQuery, dailyTotalsQuery } from "./cashflow";
import { coupleQueries, toCoupleOverview } from "./couple";
import { query, readAll } from "./d1";
import { formatDateID, formatMonthLabel, toDateKey } from "./dates";
import type {
  EmailRuntimeEnv,
  RecapCategoryItem,
  RecapCoupleSummary,
  SendEmailResult,
} from "./email";
import { buildRecapEmail, sendEmail } from "./email";
import { ApiError } from "./http";
import type { Period } from "./period";
import { dateRange, monthRange, shiftDateKey } from "./period";

export type RecapPeriod = "monthly" | "weekly";

const TOP_CATEGORIES = 5;

interface RecapSummary {
  coupleSummary?: RecapCoupleSummary;
  netCashflow: number;
  periodLabel: string;
  topCategories: RecapCategoryItem[];
  totalExpense: number;
  totalIncome: number;
}

export interface RecapResult extends SendEmailResult {
  preview: RecapSummary;
}

/** Rekap mingguan mencakup tujuh hari sampai `today`, rekap bulanan mencakup bulan dari `today`. */
export function recapWindow(
  period: RecapPeriod,
  today: string
): Period & { periodLabel: string } {
  if (period === "monthly") {
    const { end, month, start } = monthRange(today.slice(0, 7));
    return {
      start,
      end,
      periodLabel: `Rekap Bulanan (${formatMonthLabel(month)})`,
    };
  }
  const firstDay = shiftDateKey(today, -6);
  return {
    ...dateRange(firstDay, today),
    periodLabel: `Rekap Mingguan (${formatDateID(firstDay)} - ${formatDateID(today)})`,
  };
}

async function getRecap(
  db: D1Database,
  userId: string,
  { periodLabel, ...period }: ReturnType<typeof recapWindow>
) {
  const rows = await readAll(db, {
    ...coupleQueries(db, userId, period),
    users: query(
      db
        .prepare(`SELECT "email", "name" FROM "user" WHERE "id" = ?`)
        .bind(userId),
      (users: { email: string; name: string }[]) => users
    ),
    days: dailyTotalsQuery(db, userId, period),
    spending: categorySpendingQuery(db, userId, period),
  });
  const [user] = rows.users;
  if (!user) {
    throw new ApiError(404, "Profil pengguna tidak ditemukan.");
  }
  const totalIncome = rows.days.reduce((sum, day) => sum + day.income, 0);
  const totalExpense = rows.days.reduce((sum, day) => sum + day.expense, 0);
  const couple = toCoupleOverview(userId, rows);
  const summary: RecapSummary = {
    periodLabel,
    totalIncome,
    totalExpense,
    netCashflow: totalIncome - totalExpense,
    topCategories: rows.spending
      .slice(0, TOP_CATEGORIES)
      .map(({ amount, name }) => ({
        name,
        amount,
        percentage: Math.round((amount / totalExpense) * 100),
      })),
    ...(couple && {
      coupleSummary: {
        spaceName: couple.space.name,
        totalSharedBalance: couple.summary.totalSharedBalance,
        totalSharedExpense: couple.summary.totalSharedExpense,
        netDebtText: couple.netDebtText,
      },
    }),
  };
  return { summary, user };
}

/** Menghitung rekap seorang pengguna lalu mengirimnya lewat email. */
export async function sendRecap(options: {
  appOrigin: string;
  db: D1Database;
  period: RecapPeriod;
  runtimeEnv: EmailRuntimeEnv;
  skipIfEmpty?: boolean;
  today?: string;
  userId: string;
}): Promise<RecapResult> {
  const { appOrigin, db, period, runtimeEnv, skipIfEmpty, userId } = options;
  const window = recapWindow(period, options.today ?? toDateKey());
  const { summary, user } = await getRecap(db, userId, window);
  const isEmpty =
    summary.totalIncome === 0 &&
    summary.totalExpense === 0 &&
    !summary.coupleSummary?.totalSharedExpense;
  if (skipIfEmpty && isEmpty) {
    return {
      ok: false,
      skipped: true,
      code: "SKIPPED_EMPTY",
      provider: "none",
      preview: summary,
    };
  }
  const result = await sendEmail(runtimeEnv, {
    to: user.email,
    ...buildRecapEmail({
      ...summary,
      name: user.name,
      appUrl: `${appOrigin}/dashboard`,
    }),
  });
  return { ...result, preview: summary };
}

/** Dipakai jadwal cron: mengirim rekap ke semua pengguna yang mengaktifkannya. */
export async function sendScheduledRecaps(options: {
  appOrigin: string;
  db: D1Database;
  period: RecapPeriod;
  runtimeEnv: EmailRuntimeEnv;
  today: string;
}): Promise<{ failed: number; sent: number; skipped: number }> {
  const column =
    options.period === "monthly" ? "emailMonthlyRecap" : "emailWeeklyRecap";
  const { results: users } = await options.db
    .prepare(`SELECT "id" FROM "user" WHERE "${column}" = 1`)
    .all<{ id: string }>();
  const counts = { failed: 0, sent: 0, skipped: 0 };
  for (const { id } of users) {
    try {
      // biome-ignore lint/performance/noAwaitInLoops: satu per satu supaya batas kirim email tidak terlampaui
      const { ok, skipped } = await sendRecap({
        ...options,
        userId: id,
        skipIfEmpty: true,
      });
      if (ok) {
        counts.sent += 1;
      } else {
        counts[skipped ? "skipped" : "failed"] += 1;
      }
    } catch (error) {
      console.error("Rekap gagal dikirim:", error);
      counts.failed += 1;
    }
  }
  return counts;
}
