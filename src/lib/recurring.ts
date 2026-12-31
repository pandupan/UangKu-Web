import { DomainError } from "./accounting";
import type { CreateRecurringInput, UpdateRecurringInput } from "./api-types";
import type { CategoryItem, WalletRef } from "./columns";
import { categoryJson, walletRefJson } from "./columns";
import type { Query } from "./d1";
import {
  assertUnchanged,
  ConflictError,
  formatD1Timestamp,
  insertRows,
  jsonObject,
  query,
  readAll,
  updateRow,
  walletDeltaStatements,
  writeAll,
} from "./d1";
import { toDateKey } from "./dates";
import { ApiError } from "./http";
import { isCalendarDate, shiftDateKey } from "./period";
import type { WriteContext } from "./transactions/context";
import { toWriteContext, writeContextQueries } from "./transactions/context";
import { insertTransactions } from "./transactions/create";
import type { TransactionPlan } from "./transactions/plan";
import { planTransaction } from "./transactions/plan";

type Frequency = "DAILY" | "MONTHLY" | "WEEKLY";

/** Jadwal yang terlewat lebih lama dari ini tidak dicatat susulan. */
const MAX_CATCH_UP = 3;

interface RecurringRule {
  amount: number;
  categoryId: string | null;
  dayOfMonth: number | null;
  dayOfWeek: number | null;
  description: string;
  frequency: Frequency;
  id: string;
  isActive: boolean;
  lastRunDate: string | null;
  nextRunDate: string;
  targetWalletId: string | null;
  type: "EXPENSE" | "INCOME" | "TRANSFER";
  userId: string;
  walletId: string | null;
}

export interface RecurringItem extends RecurringRule {
  category: CategoryItem | null;
  targetWallet: WalletRef | null;
  wallet: WalletRef | null;
}

/** Jadwal yang jatuh tempo. `updatedAt` dipakai untuk mengenali perubahan bersamaan. */
type DueRule = RecurringRule & { updatedAt: string };

const RULE = jsonObject(
  "r",
  [
    "id",
    "userId",
    "walletId",
    "targetWalletId",
    "categoryId",
    "type",
    "amount",
    "description",
    "frequency",
    "dayOfMonth",
    "dayOfWeek",
    "nextRunDate",
    "lastRunDate",
  ],
  ["isActive"]
);

const dayOfWeek = (dateKey: string) =>
  new Date(`${dateKey}T00:00:00Z`).getUTCDay();

/** Tanggal jalan berikutnya setelah `fromDate`. Tanggal 31 menjadi hari terakhir di bulan pendek. */
export function computeNextRunDate(rule: {
  dayOfMonth?: number | null;
  dayOfWeek?: number | null;
  frequency: Frequency;
  fromDate: string;
}): string {
  const { fromDate, frequency } = rule;
  if (!isCalendarDate(fromDate)) {
    throw new Error(`Tanggal tidak valid: ${fromDate}`);
  }
  if (frequency === "DAILY") {
    return shiftDateKey(fromDate, 1);
  }
  if (frequency === "WEEKLY") {
    const today = dayOfWeek(fromDate);
    const days = ((rule.dayOfWeek ?? today) - today + 7) % 7;
    return shiftDateKey(fromDate, days || 7);
  }
  const [year, month, day] = fromDate.split("-").map(Number);
  // Hari ke-0 dari bulan setelahnya adalah hari terakhir bulan tujuan.
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const target = Math.min(rule.dayOfMonth ?? day, lastDay);
  return new Date(Date.UTC(year, month, target)).toISOString().slice(0, 10);
}

/** Hari dalam minggu atau bulan hanya disimpan untuk jadwal yang memakainya. */
function scheduleDays(rule: {
  dayOfMonth?: number | null;
  dayOfWeek?: number | null;
  frequency: Frequency;
  nextRunDate: string;
}) {
  return {
    dayOfMonth:
      rule.frequency === "MONTHLY"
        ? (rule.dayOfMonth ?? Number(rule.nextRunDate.slice(8, 10)))
        : null,
    dayOfWeek:
      rule.frequency === "WEEKLY"
        ? (rule.dayOfWeek ?? dayOfWeek(rule.nextRunDate))
        : null,
  };
}

/** Catatan yang dihasilkan sebuah jadwal. Gagal bila dompetnya tidak boleh dipakai lagi. */
function planOccurrence(
  context: WriteContext,
  rule: Pick<
    RecurringRule,
    | "amount"
    | "categoryId"
    | "description"
    | "targetWalletId"
    | "type"
    | "walletId"
  >,
  date: string
): TransactionPlan {
  const { amount, categoryId, description, targetWalletId, type, walletId } =
    rule;
  return planTransaction(context, {
    amount,
    categoryId,
    description,
    targetWalletId,
    type,
    walletId,
    date: `${date}T09:00:00+07:00`,
  });
}

export function recurringQuery(
  db: D1Database,
  userId: string,
  id: string | null = null
): Query<RecurringItem[]> {
  return query(
    db
      .prepare(
        `SELECT ${RULE} AS "rule", ${walletRefJson("w")} AS "wallet",
           ${walletRefJson("tw")} AS "targetWallet", ${categoryJson("c")} AS "category"
         FROM "RecurringTransaction" r
         LEFT JOIN "Wallet" w ON w."id" = r."walletId"
         LEFT JOIN "Wallet" tw ON tw."id" = r."targetWalletId"
         LEFT JOIN "Category" c ON c."id" = r."categoryId"
         WHERE r."userId" = ?1 AND (?2 IS NULL OR r."id" = ?2)
         ORDER BY r."isActive" DESC, r."nextRunDate", r."createdAt" DESC`
      )
      .bind(userId, id),
    (rows: Record<"category" | "rule" | "targetWallet" | "wallet", string>[]) =>
      rows.map((row) => ({
        ...JSON.parse(row.rule),
        wallet: JSON.parse(row.wallet),
        targetWallet: JSON.parse(row.targetWallet),
        category: JSON.parse(row.category),
      }))
  );
}

export async function createRecurring(
  db: D1Database,
  user: { id: string; name: string },
  input: CreateRecurringInput
): Promise<RecurringItem> {
  const context = toWriteContext(
    user,
    await readAll(db, writeContextQueries(db, user.id))
  );
  const nextRunDate = input.startDate ?? toDateKey();
  const isTransfer = input.type === "TRANSFER";
  const id = crypto.randomUUID();
  const now = formatD1Timestamp();
  const rule = {
    id,
    userId: user.id,
    walletId: input.walletId,
    targetWalletId: isTransfer ? (input.targetWalletId ?? null) : null,
    categoryId: isTransfer ? null : (input.categoryId ?? null),
    type: input.type,
    amount: input.amount,
    description: input.description,
    frequency: input.frequency,
    ...scheduleDays({ ...input, nextRunDate }),
    nextRunDate,
    isActive: input.isActive ?? true,
    createdAt: now,
    updatedAt: now,
  };
  planOccurrence(context, rule, nextRunDate);

  const saved = recurringQuery(db, user.id, id);
  const [, result] = await writeAll(db, [
    insertRows(db, "RecurringTransaction", [rule]),
    saved.statement,
  ]);
  return saved.read(result.results as never[])[0];
}

export async function updateRecurring(
  db: D1Database,
  user: { id: string; name: string },
  id: string,
  changes: UpdateRecurringInput
): Promise<RecurringItem> {
  const saved = recurringQuery(db, user.id, id);
  const { existing, ...contextRows } = await readAll(db, {
    ...writeContextQueries(db, user.id),
    existing: saved,
  });
  const [current] = existing;
  if (!current) {
    throw new ApiError(404, "Transaksi berulang tidak ditemukan.");
  }
  const merged = { ...current, ...changes };
  const isTransfer = merged.type === "TRANSFER";
  const rule = {
    ...merged,
    targetWalletId: isTransfer ? merged.targetWalletId : null,
    categoryId: isTransfer ? null : merged.categoryId,
  };
  planOccurrence(toWriteContext(user, contextRows), rule, rule.nextRunDate);

  const [, result] = await writeAll(db, [
    updateRow(
      db,
      "RecurringTransaction",
      { id, userId: user.id },
      {
        ...changes,
        ...scheduleDays(rule),
        targetWalletId: rule.targetWalletId,
        categoryId: rule.categoryId,
        updatedAt: formatD1Timestamp(),
      }
    ),
    saved.statement,
  ]);
  return saved.read(result.results as never[])[0];
}

const IS_DUE = `r."isActive" = 1 AND r."nextRunDate" <= ?`;

function dueRulesQuery(
  db: D1Database,
  userId: string,
  today: string
): Query<DueRule[]> {
  return query(
    db
      .prepare(
        `SELECT r.* FROM "RecurringTransaction" r WHERE ${IS_DUE} AND r."userId" = ?`
      )
      .bind(today, userId),
    (rows: DueRule[]) => rows
  );
}

/** Tanggal yang perlu dicatat sampai hari ini, dan jadwal berikutnya. */
function dueDates(rule: RecurringRule, today: string) {
  const dates: string[] = [];
  let next = rule.nextRunDate;
  while (next <= today) {
    if (dates.length < MAX_CATCH_UP && next !== rule.lastRunDate) {
      dates.push(next);
    }
    next = computeNextRunDate({ ...rule, fromDate: next });
  }
  return { dates, next };
}

/**
 * Mencatat transaksi rutin pengguna yang sudah jatuh tempo. Jadwal yang
 * dompetnya diarsipkan, dihapus, atau tidak boleh dipakai lagi akan dijeda.
 */
export async function recordDueRecurring(
  db: D1Database,
  user: { id: string; name: string },
  today = toDateKey()
): Promise<number> {
  const { rules, ...contextRows } = await readAll(db, {
    ...writeContextQueries(db, user.id),
    rules: dueRulesQuery(db, user.id, today),
  });
  if (rules.length === 0) {
    return 0;
  }
  const context = toWriteContext(user, contextRows);
  const updatedAt = formatD1Timestamp();
  const plans: TransactionPlan[] = [];
  const updates = rules.map((rule) => {
    const update = (changes: Partial<RecurringRule>) =>
      updateRow(
        db,
        "RecurringTransaction",
        { id: rule.id },
        { ...changes, updatedAt }
      );
    try {
      if (!isCalendarDate(rule.nextRunDate)) {
        return update({ isActive: false });
      }
      const { dates, next } = dueDates(rule, today);
      plans.push(...dates.map((date) => planOccurrence(context, rule, date)));
      return update({
        nextRunDate: next,
        lastRunDate: dates.at(-1) ?? rule.lastRunDate,
      });
    } catch (error) {
      if (error instanceof ApiError || error instanceof DomainError) {
        return update({ isActive: false });
      }
      throw error;
    }
  });

  try {
    const drafts = plans.flatMap(({ rows }) => rows);
    await writeAll(db, [
      assertUnchanged(db, "RecurringTransaction", rules),
      ...updates,
      ...(drafts.length > 0 ? [insertTransactions(db, drafts)] : []),
      ...walletDeltaStatements(
        db,
        plans.flatMap(({ deltas }) => deltas)
      ),
    ]);
    return drafts.length;
  } catch (error) {
    // Permintaan lain sedang mencatat jadwal yang sama.
    if (error instanceof ConflictError) {
      return 0;
    }
    throw error;
  }
}

/** Dipakai jadwal cron: mencatat transaksi rutin semua pengguna yang jatuh tempo. */
export async function recordDueRecurringForAll(db: D1Database): Promise<void> {
  const { results: users } = await db
    .prepare(
      `SELECT DISTINCT u."id", u."name" FROM "RecurringTransaction" r
       JOIN "user" u ON u."id" = r."userId" WHERE ${IS_DUE}`
    )
    .bind(toDateKey())
    .all<{ id: string; name: string }>();
  for (const user of users) {
    // biome-ignore lint/performance/noAwaitInLoops: satu per satu supaya D1 tidak dibanjiri
    await recordDueRecurring(db, user).catch((error: unknown) => {
      console.error("Transaksi rutin gagal dicatat:", error);
    });
  }
}
