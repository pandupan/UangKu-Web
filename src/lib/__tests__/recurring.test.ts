import { describe, expect, test } from "bun:test";
import type { AppPrismaClient } from "../prisma";
import {
  computeNextRunDate,
  getTodayWibYmd,
  materializeDueRecurringTransactions,
} from "../recurring";

interface RecordedStatement {
  params: unknown[];
  sql: string;
}

function createMockD1() {
  const batches: RecordedStatement[][] = [];

  const db = {
    prepare(sql: string) {
      const statement: RecordedStatement = { sql, params: [] };
      const mockStatement = {
        bind(...params: unknown[]) {
          statement.params = params;
          return mockStatement;
        },
        _recorded: statement,
      };
      return mockStatement as unknown as D1PreparedStatement;
    },
    async batch<T = unknown>(statements: D1PreparedStatement[]) {
      const captured = statements.map((stmt) => {
        const recorded = (stmt as unknown as { _recorded: RecordedStatement })
          ._recorded;
        return { sql: recorded.sql, params: [...recorded.params] };
      });
      batches.push(captured);
      return await Promise.resolve(
        captured.map(
          () =>
            ({
              results: [],
              success: true,
              meta: {
                duration: 0,
                size_after: 0,
                rows_read: 0,
                rows_written: 0,
                last_row_id: 0,
                changed_db: true,
                changes: 1,
              },
            }) as unknown as D1Result<T>
        )
      );
    },
  } as unknown as D1Database;

  return { db, batches };
}

interface MockRuleRecord {
  amount: number;
  categoryId: string | null;
  dayOfMonth: number | null;
  dayOfWeek: number | null;
  description: string;
  frequency: "DAILY" | "WEEKLY" | "MONTHLY";
  id: string;
  isActive: boolean;
  lastRunDate: string | null;
  nextRunDate: string;
  targetWallet: { id: string; isArchived: boolean } | null;
  targetWalletId: string | null;
  type: "INCOME" | "EXPENSE" | "TRANSFER";
  userId: string;
  wallet: { id: string; isArchived: boolean } | null;
  walletId: string | null;
}

interface CreatedTransactionData {
  amount: number;
  categoryId: string | null;
  date: Date;
  description: string;
  isCoupleShared: boolean;
  targetWalletId: string | null;
  type: string;
  userId: string;
  walletId: string | null;
}

function createMockPrisma(initialRules: MockRuleRecord[]) {
  const rules = initialRules.map((rule) => ({ ...rule }));
  const createdTransactions: Array<CreatedTransactionData & { id: string }> =
    [];
  let txCounter = 0;

  const prisma = {
    recurringTransaction: {
      async findMany(args?: {
        where?: {
          isActive?: boolean;
          nextRunDate?: { lte?: string };
          userId?: string;
        };
      }) {
        await Promise.resolve();
        const where = args?.where;
        return rules
          .filter((rule) => {
            if (
              where?.isActive !== undefined &&
              rule.isActive !== where.isActive
            ) {
              return false;
            }
            if (where?.userId !== undefined && rule.userId !== where.userId) {
              return false;
            }
            if (
              where?.nextRunDate?.lte !== undefined &&
              rule.nextRunDate > where.nextRunDate.lte
            ) {
              return false;
            }
            return true;
          })
          .map((rule) => ({ ...rule }));
      },
      async updateMany(args: {
        data: { lastRunDate: string; nextRunDate: string };
        where: {
          id: string;
          isActive?: boolean;
          nextRunDate?: string;
          OR?: Array<{
            lastRunDate: null | { not: string };
          }>;
        };
      }) {
        await Promise.resolve();
        const target = rules.find((rule) => {
          if (rule.id !== args.where.id) {
            return false;
          }
          if (
            args.where.isActive !== undefined &&
            rule.isActive !== args.where.isActive
          ) {
            return false;
          }
          if (
            args.where.nextRunDate !== undefined &&
            rule.nextRunDate !== args.where.nextRunDate
          ) {
            return false;
          }
          if (args.where.OR) {
            const matchedOr = args.where.OR.some((clause) => {
              if (clause.lastRunDate === null) {
                return rule.lastRunDate === null;
              }
              return (
                rule.lastRunDate !== null &&
                rule.lastRunDate !== clause.lastRunDate.not
              );
            });
            if (!matchedOr) {
              return false;
            }
          }
          return true;
        });

        if (!target) {
          return { count: 0 };
        }
        target.nextRunDate = args.data.nextRunDate;
        target.lastRunDate = args.data.lastRunDate;
        return { count: 1 };
      },
      async update(args: {
        data: Partial<
          Pick<MockRuleRecord, "isActive" | "lastRunDate" | "nextRunDate">
        >;
        where: { id: string };
      }) {
        await Promise.resolve();
        const target = rules.find((rule) => rule.id === args.where.id);
        if (!target) {
          throw new Error(`Rule not found: ${args.where.id}`);
        }
        Object.assign(target, args.data);
        return { ...target };
      },
    },
    transaction: {
      async create(args: { data: CreatedTransactionData }) {
        await Promise.resolve();
        txCounter += 1;
        const id = `tx_${txCounter}`;
        createdTransactions.push({ id, ...args.data });
        return { id };
      },
      async deleteMany(args: { where: { id: { in: string[] } } }) {
        await Promise.resolve();
        const removeSet = new Set(args.where.id.in);
        const before = createdTransactions.length;
        for (let i = createdTransactions.length - 1; i >= 0; i -= 1) {
          const item = createdTransactions[i];
          if (item && removeSet.has(item.id)) {
            createdTransactions.splice(i, 1);
          }
        }
        return { count: before - createdTransactions.length };
      },
    },
  } as unknown as AppPrismaClient;

  return { prisma, rules, createdTransactions };
}

describe("getTodayWibYmd", () => {
  test("formats dates using Asia/Jakarta timezone across UTC midnight", () => {
    expect(getTodayWibYmd(new Date("2026-12-27T17:30:00.000Z"))).toBe(
      "2026-12-28"
    );
    expect(getTodayWibYmd(new Date("2026-12-27T16:59:59.000Z"))).toBe(
      "2026-12-27"
    );
  });
});

describe("computeNextRunDate", () => {
  test("advances DAILY dates cleanly across month and year boundaries", () => {
    expect(
      computeNextRunDate({ fromDate: "2026-12-31", frequency: "DAILY" })
    ).toBe("2027-01-01");
    expect(
      computeNextRunDate({ fromDate: "2026-02-28", frequency: "DAILY" })
    ).toBe("2026-03-01");
  });

  test("advances WEEKLY dates by 7 days or to the next target dayOfWeek", () => {
    expect(
      computeNextRunDate({ fromDate: "2026-12-28", frequency: "WEEKLY" })
    ).toBe("2027-01-04");
    // 2026-12-28 is Monday (1); next Friday (5) is 2027-01-01
    expect(
      computeNextRunDate({
        fromDate: "2026-12-28",
        frequency: "WEEKLY",
        dayOfWeek: 5,
      })
    ).toBe("2027-01-01");
    // Same dayOfWeek advances a full week
    expect(
      computeNextRunDate({
        fromDate: "2026-12-28",
        frequency: "WEEKLY",
        dayOfWeek: 1,
      })
    ).toBe("2027-01-04");
  });

  test("clamps MONTHLY day 29-31 to month length without skipping February", () => {
    // Non-leap year 2026
    expect(
      computeNextRunDate({
        fromDate: "2026-01-31",
        frequency: "MONTHLY",
        dayOfMonth: 31,
      })
    ).toBe("2026-02-28");
    expect(
      computeNextRunDate({
        fromDate: "2026-02-28",
        frequency: "MONTHLY",
        dayOfMonth: 31,
      })
    ).toBe("2026-03-31");

    // Leap year 2024
    expect(
      computeNextRunDate({
        fromDate: "2024-01-31",
        frequency: "MONTHLY",
        dayOfMonth: 31,
      })
    ).toBe("2024-02-29");
    expect(
      computeNextRunDate({
        fromDate: "2024-02-29",
        frequency: "MONTHLY",
        dayOfMonth: 31,
      })
    ).toBe("2024-03-31");

    // 30-day month clamp and December -> January rollover
    expect(
      computeNextRunDate({
        fromDate: "2026-03-31",
        frequency: "MONTHLY",
        dayOfMonth: 31,
      })
    ).toBe("2026-04-30");
    expect(
      computeNextRunDate({
        fromDate: "2026-12-31",
        frequency: "MONTHLY",
        dayOfMonth: 31,
      })
    ).toBe("2027-01-31");
  });
});

describe("materializeDueRecurringTransactions", () => {
  test("creates due INCOME, EXPENSE, and TRANSFER transactions and batches wallet deltas", async () => {
    const d1 = createMockD1();
    const { prisma, rules, createdTransactions } = createMockPrisma([
      {
        id: "r_gaji",
        userId: "u_1",
        walletId: "w_bca",
        targetWalletId: null,
        categoryId: "cat_salary",
        type: "INCOME",
        amount: 5_000_000,
        description: "Gaji Bulanan",
        frequency: "MONTHLY",
        dayOfMonth: 28,
        dayOfWeek: null,
        nextRunDate: "2026-12-28",
        lastRunDate: null,
        isActive: true,
        wallet: { id: "w_bca", isArchived: false },
        targetWallet: null,
      },
      {
        id: "r_listrik",
        userId: "u_1",
        walletId: "w_bca",
        targetWalletId: null,
        categoryId: "cat_bill",
        type: "EXPENSE",
        amount: 350_000,
        description: "Token Listrik",
        frequency: "MONTHLY",
        dayOfMonth: 28,
        dayOfWeek: null,
        nextRunDate: "2026-12-28",
        lastRunDate: null,
        isActive: true,
        wallet: { id: "w_bca", isArchived: false },
        targetWallet: null,
      },
      {
        id: "r_save",
        userId: "u_1",
        walletId: "w_bca",
        targetWalletId: "w_bibit",
        categoryId: "cat_ignored",
        type: "TRANSFER",
        amount: 1_000_000,
        description: "Tabungan Rutin",
        frequency: "MONTHLY",
        dayOfMonth: 28,
        dayOfWeek: null,
        nextRunDate: "2026-12-28",
        lastRunDate: null,
        isActive: true,
        wallet: { id: "w_bca", isArchived: false },
        targetWallet: { id: "w_bibit", isArchived: false },
      },
    ]);

    const result = await materializeDueRecurringTransactions({
      db: d1.db,
      prisma,
      userId: "u_1",
      todayYmd: "2026-12-28",
    });

    expect(result).toEqual({ createdCount: 3, processedRules: 3 });
    expect(createdTransactions).toHaveLength(3);
    expect(createdTransactions[2]?.categoryId).toBeNull();
    expect(createdTransactions[2]?.targetWalletId).toBe("w_bibit");

    // Merged into one single D1 batch: w_bca (+5M - 350k - 1M = +3_650_000), w_bibit (+1_000_000)
    expect(d1.batches).toHaveLength(1);
    const statements = d1.batches[0] ?? [];
    expect(statements).toHaveLength(2);
    expect(statements[0]?.params[0]).toBe(3_650_000);
    expect(statements[0]?.params[2]).toBe("w_bca");
    expect(statements[1]?.params[0]).toBe(1_000_000);
    expect(statements[1]?.params[2]).toBe("w_bibit");

    // All rules advanced to next month with lastRunDate stamped
    for (const rule of rules) {
      expect(rule.lastRunDate).toBe("2026-12-28");
      expect(rule.nextRunDate).toBe("2027-01-28");
    }

    // Re-running on the same day is a complete no-op
    const secondRun = await materializeDueRecurringTransactions({
      db: d1.db,
      prisma,
      userId: "u_1",
      todayYmd: "2026-12-28",
    });
    expect(secondRun).toEqual({ createdCount: 0, processedRules: 0 });
    expect(createdTransactions).toHaveLength(3);
    expect(d1.batches).toHaveLength(1);
  });

  test("skips rules where lastRunDate already equals nextRunDate", async () => {
    const d1 = createMockD1();
    const { prisma, createdTransactions } = createMockPrisma([
      {
        id: "r_already_ran",
        userId: "u_1",
        walletId: "w_1",
        targetWalletId: null,
        categoryId: null,
        type: "EXPENSE",
        amount: 25_000,
        description: "Langganan Musik",
        frequency: "MONTHLY",
        dayOfMonth: 28,
        dayOfWeek: null,
        nextRunDate: "2026-12-28",
        lastRunDate: "2026-12-28",
        isActive: true,
        wallet: { id: "w_1", isArchived: false },
        targetWallet: null,
      },
    ]);

    const result = await materializeDueRecurringTransactions({
      db: d1.db,
      prisma,
      userId: "u_1",
      todayYmd: "2026-12-28",
    });

    expect(result).toEqual({ createdCount: 0, processedRules: 0 });
    expect(createdTransactions).toHaveLength(0);
    expect(d1.batches).toHaveLength(0);
  });

  test("caps catch-up at maxCatchUp and fast-forwards stale rules past todayYmd", async () => {
    const d1 = createMockD1();
    const { prisma, rules, createdTransactions } = createMockPrisma([
      {
        id: "r_daily_stale",
        userId: "u_1",
        walletId: "w_1",
        targetWalletId: null,
        categoryId: "cat_food",
        type: "EXPENSE",
        amount: 10_000,
        description: "Kopi Pagi",
        frequency: "DAILY",
        dayOfMonth: null,
        dayOfWeek: null,
        nextRunDate: "2026-12-01",
        lastRunDate: null,
        isActive: true,
        wallet: { id: "w_1", isArchived: false },
        targetWallet: null,
      },
    ]);

    const result = await materializeDueRecurringTransactions({
      db: d1.db,
      prisma,
      userId: "u_1",
      todayYmd: "2026-12-28",
      maxCatchUp: 3,
    });

    expect(result).toEqual({ createdCount: 3, processedRules: 1 });
    expect(createdTransactions).toHaveLength(3);
    expect(
      createdTransactions.map((tx) => tx.date.toISOString().slice(0, 10))
    ).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"]);
    expect(rules[0]?.lastRunDate).toBe("2026-12-03");
    expect(rules[0]?.nextRunDate).toBe("2026-12-29");
    expect(d1.batches[0]?.[0]?.params[0]).toBe(-30_000);

    // Calling again on the same day produces zero extra transactions
    const replay = await materializeDueRecurringTransactions({
      db: d1.db,
      prisma,
      userId: "u_1",
      todayYmd: "2026-12-28",
      maxCatchUp: 3,
    });
    expect(replay).toEqual({ createdCount: 0, processedRules: 0 });
  });

  test("safely pauses rules when source or target wallet is archived or deleted", async () => {
    const d1 = createMockD1();
    const { prisma, rules, createdTransactions } = createMockPrisma([
      {
        id: "r_deleted_wallet",
        userId: "u_1",
        walletId: null,
        targetWalletId: null,
        categoryId: null,
        type: "EXPENSE",
        amount: 50_000,
        description: "Parkir Kantor",
        frequency: "MONTHLY",
        dayOfMonth: 1,
        dayOfWeek: null,
        nextRunDate: "2026-12-01",
        lastRunDate: null,
        isActive: true,
        wallet: null,
        targetWallet: null,
      },
      {
        id: "r_archived_target",
        userId: "u_1",
        walletId: "w_1",
        targetWalletId: "w_old",
        categoryId: null,
        type: "TRANSFER",
        amount: 100_000,
        description: "Pindah ke Dompet Lama",
        frequency: "MONTHLY",
        dayOfMonth: 1,
        dayOfWeek: null,
        nextRunDate: "2026-12-01",
        lastRunDate: null,
        isActive: true,
        wallet: { id: "w_1", isArchived: false },
        targetWallet: { id: "w_old", isArchived: true },
      },
    ]);

    const result = await materializeDueRecurringTransactions({
      db: d1.db,
      prisma,
      userId: "u_1",
      todayYmd: "2026-12-28",
    });

    expect(result).toEqual({ createdCount: 0, processedRules: 2 });
    expect(createdTransactions).toHaveLength(0);
    expect(d1.batches).toHaveLength(0);
    expect(rules[0]?.isActive).toBe(false);
    expect(rules[1]?.isActive).toBe(false);
  });
});
