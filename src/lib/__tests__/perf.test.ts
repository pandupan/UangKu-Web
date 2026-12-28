import { describe, expect, mock, test } from "bun:test";
import { DEFAULT_CATEGORIES, DEFAULT_WALLET } from "../defaults";
import {
  applyWalletDeltasBatchD1,
  executeD1Batch,
  generateFriendCode,
  ServerTiming,
} from "../perf";
import type { AppPrismaClient } from "../prisma";

mock.module("cloudflare:workers", () => ({ env: {} }));
const { seedUserDefaults } = await import("../auth");

const FRIEND_CODE_REGEX = /^[A-HJ-NP-Z2-9]{8}$/u;

interface RecordedStatement {
  params: unknown[];
  sql: string;
}

function createMockD1() {
  const batches: RecordedStatement[][] = [];
  const prepared: RecordedStatement[] = [];

  const db = {
    prepare(sql: string) {
      const statement: RecordedStatement = { sql, params: [] };
      prepared.push(statement);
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
                changed_db: false,
                changes: 0,
              },
            }) as unknown as D1Result<T>
        )
      );
    },
  } as unknown as D1Database;

  return { db, batches, prepared };
}

describe("ServerTiming", () => {
  test("records durations, measures async work, and builds RFC-compliant header", async () => {
    const timing = new ServerTiming();
    timing.record("auth", 1.24);
    timing.record("db", 8.44, "d1 batch");

    const stopManual = timing.start("serialize");
    stopManual();
    stopManual();

    const value = await timing.measure("total", async () => {
      await Promise.resolve();
      return 42;
    });

    expect(value).toBe(42);
    const header = timing.headerValue();
    expect(header).toContain("auth;dur=1.2");
    expect(header).toContain('db;dur=8.4;desc="d1 batch"');
    expect(header.match(/serialize;dur=/gu)?.length).toBe(1);
    expect(header).toContain("total;dur=");

    const response = timing.apply(new Response("ok", { status: 200 }));
    expect(response.headers.get("Server-Timing")).toBe(header);
  });

  test("applies Server-Timing safely on immutable Response headers", () => {
    const timing = new ServerTiming();
    timing.record("auth", 0.5);

    const redirect = Response.redirect("https://uangku.test/dashboard", 302);
    const applied = timing.apply(redirect);

    expect(applied.status).toBe(302);
    expect(applied.headers.get("Server-Timing")).toBe("auth;dur=0.5");
  });

  test("leaves response untouched when no timings were recorded", () => {
    const timing = new ServerTiming();
    const response = new Response("ok");
    const applied = timing.apply(response);

    expect(timing.headerValue()).toBe("");
    expect(applied.headers.get("Server-Timing")).toBeNull();
  });
});

describe("D1 Batch Helpers", () => {
  test("executeD1Batch skips db.batch for empty arrays", async () => {
    const d1Mock = createMockD1();
    const results = await executeD1Batch(d1Mock.db, []);

    expect(results).toEqual([]);
    expect(d1Mock.batches.length).toBe(0);
  });

  test("applyWalletDeltasBatchD1 skips empty and zero-net deltas with zero D1 calls", async () => {
    const d1Mock = createMockD1();

    const emptyCount = await applyWalletDeltasBatchD1(d1Mock.db, []);
    const zeroNetCount = await applyWalletDeltasBatchD1(d1Mock.db, [
      { walletId: "w_1", delta: 50_000 },
      { walletId: "w_1", delta: -50_000 },
    ]);

    expect(emptyCount).toBe(0);
    expect(zeroNetCount).toBe(0);
    expect(d1Mock.batches.length).toBe(0);
    expect(d1Mock.prepared.length).toBe(0);
  });

  test("applyWalletDeltasBatchD1 merges duplicate wallet IDs into one single batch call", async () => {
    const d1Mock = createMockD1();

    const count = await applyWalletDeltasBatchD1(d1Mock.db, [
      { walletId: "w_1", delta: -25_000 },
      { walletId: "w_2", delta: 100_000 },
      { walletId: "w_1", delta: 10_000 },
    ]);

    expect(count).toBe(2);
    expect(d1Mock.batches.length).toBe(1);
    expect(d1Mock.batches[0]).toHaveLength(2);
    expect(d1Mock.batches[0]?.[0]?.sql).toBe(
      'UPDATE "Wallet" SET "balance" = "balance" + ?, "updatedAt" = ? WHERE "id" = ?'
    );
    expect(d1Mock.batches[0]?.[0]?.params[0]).toBe(-15_000);
    expect(d1Mock.batches[0]?.[0]?.params[2]).toBe("w_1");
    expect(d1Mock.batches[0]?.[1]?.params[0]).toBe(100_000);
    expect(d1Mock.batches[0]?.[1]?.params[2]).toBe("w_2");
  });
});

describe("seedUserDefaults", () => {
  test("assigns friendCode, default Tunai wallet, and 11 categories in one single D1 batch", async () => {
    const d1Mock = createMockD1();
    const unusedPrisma = {} as AppPrismaClient;

    await seedUserDefaults(unusedPrisma, "user_123", d1Mock.db);

    expect(d1Mock.batches.length).toBe(1);
    const statements = d1Mock.batches[0] ?? [];
    expect(statements.length).toBe(2 + DEFAULT_CATEGORIES.length);

    const [friendCodeStmt, walletStmt, ...categoryStatements] = statements;
    expect(friendCodeStmt?.sql).toContain('UPDATE OR IGNORE "user"');
    expect(String(friendCodeStmt?.params[0])).toMatch(FRIEND_CODE_REGEX);
    expect(friendCodeStmt?.params[2]).toBe("user_123");

    expect(walletStmt?.sql).toContain('INSERT INTO "Wallet"');
    expect(walletStmt?.sql).toContain("WHERE NOT EXISTS");
    expect(walletStmt?.params[1]).toBe("user_123");
    expect(walletStmt?.params[2]).toBe(DEFAULT_WALLET.name);
    expect(walletStmt?.params[3]).toBe(DEFAULT_WALLET.type);
    expect(walletStmt?.params[4]).toBe(DEFAULT_WALLET.balance);

    expect(categoryStatements.length).toBe(11);
    for (const [index, stmt] of categoryStatements.entries()) {
      expect(stmt.sql).toContain('INSERT OR IGNORE INTO "Category"');
      expect(stmt.params[1]).toBe("user_123");
      expect(stmt.params[2]).toBe(DEFAULT_CATEGORIES[index]?.name);
      expect(stmt.params[3]).toBe(DEFAULT_CATEGORIES[index]?.kind);
    }
  });
});

describe("generateFriendCode", () => {
  test("generates unambiguous 8-character uppercase codes", () => {
    for (let i = 0; i < 20; i += 1) {
      const code = generateFriendCode();
      expect(code).toMatch(FRIEND_CODE_REGEX);
      expect(code).toHaveLength(8);
    }
  });
});
