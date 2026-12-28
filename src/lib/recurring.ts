import type { WalletDelta } from "./accounting";
import { calculateCreationDeltas } from "./accounting";
import { applyWalletDeltasBatchD1 } from "./perf";
import type { AppPrismaClient } from "./prisma";

export type RecurringFrequencyValue = "DAILY" | "WEEKLY" | "MONTHLY";

const YMD_REGEX = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})$/u;
const WIB_TIMEZONE = "Asia/Jakarta";
const DEFAULT_MAX_CATCH_UP = 3;
const MAX_ADVANCE_STEPS = 4000;

const wibDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: WIB_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

interface YmdParts {
  day: number;
  month: number;
  year: number;
}

interface DueRecurringRule {
  amount: number;
  categoryId: string | null;
  dayOfMonth: number | null;
  dayOfWeek: number | null;
  description: string;
  frequency: RecurringFrequencyValue;
  id: string;
  isActive: boolean;
  lastRunDate: string | null;
  nextRunDate: string;
  targetWallet: {
    id: string;
    isArchived: boolean;
  } | null;
  targetWalletId: string | null;
  type: "INCOME" | "EXPENSE" | "TRANSFER" | "DEBT" | "RECEIVABLE";
  userId: string;
  wallet: {
    id: string;
    isArchived: boolean;
  } | null;
  walletId: string | null;
}

interface PlannedOccurrence {
  deltas: WalletDelta[];
  runDate: string;
}

function padTwo(value: number): string {
  return String(value).padStart(2, "0");
}

function formatYmd(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${padTwo(month)}-${padTwo(day)}`;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function parseYmd(value: string): YmdParts {
  const match = YMD_REGEX.exec(value);
  const groups = match?.groups;
  if (!(groups?.year && groups.month && groups.day)) {
    throw new Error(`Format tanggal tidak valid (harus YYYY-MM-DD): ${value}`);
  }
  const year = Number(groups.year);
  const month = Number(groups.month);
  const day = Number(groups.day);

  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    throw new Error(`Tanggal kalender tidak valid: ${value}`);
  }
  return { year, month, day };
}

function clampInteger(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

/**
 * Formats a Date as YYYY-MM-DD in Asia/Jakarta (WIB).
 */
export function getTodayWibYmd(now: Date = new Date()): string {
  const parts = wibDateFormatter.formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value ?? "";
  const month = parts.find((part) => part.type === "month")?.value ?? "";
  const day = parts.find((part) => part.type === "day")?.value ?? "";
  return `${year}-${month}-${day}`;
}

/**
 * Computes the next scheduled YYYY-MM-DD run date strictly after `fromDate`.
 *
 * - DAILY: advances by 1 calendar day.
 * - WEEKLY: advances to the next matching `dayOfWeek` (0=Sunday..6=Saturday), or +7 days.
 * - MONTHLY: always advances to the immediately following month (never skips a month) and
 *   clamps `dayOfMonth` (1..31) to that month's length (e.g. Jan 31 -> Feb 28 or Feb 29).
 */
export function computeNextRunDate(params: {
  dayOfMonth?: number | null;
  dayOfWeek?: number | null;
  frequency: RecurringFrequencyValue;
  fromDate: string;
}): string {
  const { fromDate, frequency, dayOfMonth, dayOfWeek } = params;
  const { year, month, day } = parseYmd(fromDate);

  if (frequency === "DAILY") {
    const next = new Date(Date.UTC(year, month - 1, day + 1));
    return formatYmd(
      next.getUTCFullYear(),
      next.getUTCMonth() + 1,
      next.getUTCDate()
    );
  }

  if (frequency === "WEEKLY") {
    let deltaDays = 7;
    if (dayOfWeek !== null && dayOfWeek !== undefined) {
      const targetDow = clampInteger(dayOfWeek, 0, 6);
      const currentDow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
      const rawDiff = (targetDow - currentDow + 7) % 7;
      deltaDays = rawDiff === 0 ? 7 : rawDiff;
    }
    const next = new Date(Date.UTC(year, month - 1, day + deltaDays));
    return formatYmd(
      next.getUTCFullYear(),
      next.getUTCMonth() + 1,
      next.getUTCDate()
    );
  }

  // MONTHLY: strictly next calendar month, never skips a month.
  const targetYear = month === 12 ? year + 1 : year;
  const targetMonth = month === 12 ? 1 : month + 1;
  const desiredDay =
    dayOfMonth !== null && dayOfMonth !== undefined
      ? clampInteger(dayOfMonth, 1, 31)
      : day;
  const actualDay = Math.min(desiredDay, daysInMonth(targetYear, targetMonth));

  return formatYmd(targetYear, targetMonth, actualDay);
}

function isSupportedRecurringType(
  type: DueRecurringRule["type"]
): type is "INCOME" | "EXPENSE" | "TRANSFER" {
  return type === "INCOME" || type === "EXPENSE" || type === "TRANSFER";
}

function hasValidActiveWallets(rule: DueRecurringRule): boolean {
  if (!(rule.walletId && rule.wallet) || rule.wallet.isArchived) {
    return false;
  }
  if (
    rule.type === "TRANSFER" &&
    (!(rule.targetWalletId && rule.targetWallet) ||
      rule.targetWallet.isArchived ||
      rule.walletId === rule.targetWalletId)
  ) {
    return false;
  }
  return true;
}

function isRuleExecutable(rule: DueRecurringRule): boolean {
  return (
    isSupportedRecurringType(rule.type) &&
    Number.isSafeInteger(rule.amount) &&
    rule.amount > 0 &&
    hasValidActiveWallets(rule)
  );
}

function planRuleOccurrences(
  rule: DueRecurringRule,
  todayYmd: string,
  maxCatchUp: number
): {
  nextRunDate: string;
  lastRunDate: string;
  occurrences: PlannedOccurrence[];
} {
  const occurrences: PlannedOccurrence[] = [];
  let cursor = rule.nextRunDate;
  let lastRunDate = rule.lastRunDate ?? "";

  while (cursor <= todayYmd && occurrences.length < maxCatchUp) {
    if (lastRunDate === cursor) {
      break;
    }
    const deltas = calculateCreationDeltas({
      type: rule.type,
      amount: rule.amount,
      userId: rule.userId,
      walletId: rule.walletId,
      targetWalletId: rule.type === "TRANSFER" ? rule.targetWalletId : null,
    });
    occurrences.push({ runDate: cursor, deltas });
    lastRunDate = cursor;
    cursor = computeNextRunDate({
      fromDate: cursor,
      frequency: rule.frequency,
      dayOfMonth: rule.dayOfMonth,
      dayOfWeek: rule.dayOfWeek,
    });
  }

  // Fast-forward stale rules past todayYmd so subsequent reads never flood catch-up rows.
  let steps = 0;
  while (cursor <= todayYmd && steps < MAX_ADVANCE_STEPS) {
    cursor = computeNextRunDate({
      fromDate: cursor,
      frequency: rule.frequency,
      dayOfMonth: rule.dayOfMonth,
      dayOfWeek: rule.dayOfWeek,
    });
    steps += 1;
  }

  return { nextRunDate: cursor, lastRunDate, occurrences };
}

async function pauseRuleSafely(
  prisma: AppPrismaClient,
  ruleId: string
): Promise<void> {
  await prisma.recurringTransaction.update({
    where: { id: ruleId },
    data: { isActive: false },
  });
}

async function claimRuleAtomically(params: {
  lastRunDate: string;
  nextRunDate: string;
  prisma: AppPrismaClient;
  rule: DueRecurringRule;
}): Promise<boolean> {
  const { prisma, rule, nextRunDate, lastRunDate } = params;
  const claimed = await prisma.recurringTransaction.updateMany({
    where: {
      id: rule.id,
      isActive: true,
      nextRunDate: rule.nextRunDate,
      OR: [{ lastRunDate: null }, { lastRunDate: { not: rule.nextRunDate } }],
    },
    data: {
      nextRunDate,
      lastRunDate,
    },
  });
  return claimed.count > 0;
}

async function rollbackRuleClaim(
  prisma: AppPrismaClient,
  rule: DueRecurringRule
): Promise<void> {
  try {
    await prisma.recurringTransaction.update({
      where: { id: rule.id },
      data: {
        nextRunDate: rule.nextRunDate,
        lastRunDate: rule.lastRunDate,
      },
    });
  } catch {
    // Best-effort rollback only; never surface recurring failure to callers.
  }
}

async function createTransactionsForRule(
  prisma: AppPrismaClient,
  rule: DueRecurringRule,
  occurrences: readonly PlannedOccurrence[]
): Promise<{ createdIds: string[]; deltas: WalletDelta[] }> {
  // 09:00 WIB equals 02:00 UTC on the exact same YYYY-MM-DD calendar date.
  const settled = await Promise.allSettled(
    occurrences.map((occurrence) =>
      prisma.transaction
        .create({
          data: {
            userId: rule.userId,
            walletId: rule.walletId,
            targetWalletId:
              rule.type === "TRANSFER" ? rule.targetWalletId : null,
            categoryId: rule.type === "TRANSFER" ? null : rule.categoryId,
            type: rule.type,
            amount: rule.amount,
            description: rule.description,
            date: new Date(`${occurrence.runDate}T09:00:00+07:00`),
            isCoupleShared: false,
          },
          select: { id: true },
        })
        .then((created) => ({ id: created.id, deltas: occurrence.deltas }))
    )
  );

  const createdIds: string[] = [];
  const deltas: WalletDelta[] = [];
  let firstError: unknown = null;

  for (const outcome of settled) {
    if (outcome.status === "fulfilled") {
      createdIds.push(outcome.value.id);
      deltas.push(...outcome.value.deltas);
    } else if (firstError === null) {
      firstError = outcome.reason;
    }
  }

  if (firstError !== null) {
    if (createdIds.length > 0) {
      try {
        await prisma.transaction.deleteMany({
          where: { id: { in: createdIds } },
        });
      } catch {
        // Best-effort cleanup of partial catch-up inserts.
      }
    }
    throw firstError;
  }

  return { createdIds, deltas };
}

async function processExecutableRule(
  prisma: AppPrismaClient,
  rule: DueRecurringRule,
  todayYmd: string,
  maxCatchUp: number
): Promise<{ createdCount: number; deltas: WalletDelta[]; processed: number }> {
  const plan = planRuleOccurrences(rule, todayYmd, maxCatchUp);
  if (plan.occurrences.length === 0) {
    return { createdCount: 0, deltas: [], processed: 0 };
  }

  const claimed = await claimRuleAtomically({
    prisma,
    rule,
    nextRunDate: plan.nextRunDate,
    lastRunDate: plan.lastRunDate,
  });
  if (!claimed) {
    return { createdCount: 0, deltas: [], processed: 0 };
  }

  try {
    const { createdIds, deltas } = await createTransactionsForRule(
      prisma,
      rule,
      plan.occurrences
    );
    return { createdCount: createdIds.length, deltas, processed: 1 };
  } catch {
    await rollbackRuleClaim(prisma, rule);
    return { createdCount: 0, deltas: [], processed: 0 };
  }
}

/**
 * Materializes active due RecurringTransaction rules into real Transaction rows
 * and updates wallet balances atomically via a single D1 batch.
 *
 * Guarantees:
 * - Idempotent: skips any rule where `lastRunDate === rule.nextRunDate` and claims
 *   each rule conditionally before inserting transactions.
 * - Bounded catch-up: generates at most `maxCatchUp` (default 3) missed occurrences
 *   per rule and fast-forwards `nextRunDate` past `todayYmd`.
 * - Fault-tolerant: safely pauses rules whose referenced wallet is deleted or archived
 *   without throwing to the caller.
 */
export async function materializeDueRecurringTransactions(params: {
  db: D1Database;
  maxCatchUp?: number;
  prisma: AppPrismaClient;
  todayYmd?: string;
  userId?: string;
}): Promise<{ createdCount: number; processedRules: number }> {
  const todayYmd = params.todayYmd ?? getTodayWibYmd();
  const maxCatchUp =
    params.maxCatchUp === undefined
      ? DEFAULT_MAX_CATCH_UP
      : Math.max(0, Math.trunc(params.maxCatchUp));

  if (maxCatchUp === 0) {
    return { createdCount: 0, processedRules: 0 };
  }

  const rules = (await params.prisma.recurringTransaction.findMany({
    where: {
      isActive: true,
      nextRunDate: { lte: todayYmd },
      ...(params.userId ? { userId: params.userId } : {}),
    },
    include: {
      wallet: {
        select: { id: true, isArchived: true },
      },
      targetWallet: {
        select: { id: true, isArchived: true },
      },
    },
    orderBy: { nextRunDate: "asc" },
  })) as DueRecurringRule[];

  if (rules.length === 0) {
    return { createdCount: 0, processedRules: 0 };
  }

  const invalidRules: DueRecurringRule[] = [];
  const executableRules: DueRecurringRule[] = [];

  for (const rule of rules) {
    // Idempotency guard: never re-run a date already recorded in lastRunDate.
    if (rule.lastRunDate === rule.nextRunDate) {
      continue;
    }
    if (isRuleExecutable(rule)) {
      executableRules.push(rule);
    } else {
      invalidRules.push(rule);
    }
  }

  const [, outcomes] = await Promise.all([
    Promise.all(
      invalidRules.map((rule) => pauseRuleSafely(params.prisma, rule.id))
    ),
    Promise.all(
      executableRules.map((rule) =>
        processExecutableRule(params.prisma, rule, todayYmd, maxCatchUp)
      )
    ),
  ]);

  let createdCount = 0;
  let processedRules = invalidRules.length;
  const allDeltas: WalletDelta[] = [];

  for (const outcome of outcomes) {
    createdCount += outcome.createdCount;
    processedRules += outcome.processed;
    allDeltas.push(...outcome.deltas);
  }

  if (allDeltas.length > 0) {
    await applyWalletDeltasBatchD1(params.db, allDeltas);
  }

  return { createdCount, processedRules };
}
