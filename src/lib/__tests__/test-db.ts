import { Database } from "bun:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { insertRows } from "../d1";
import type { TransactionDraft } from "../transactions/plan";

const MIGRATIONS = join(import.meta.dir, "../../../migrations");

/** D1 tiruan di atas SQLite sungguhan, supaya query dan aturan tabelnya ikut teruji. */
class TestStatement {
  readonly db: Database;
  readonly sql: string;
  readonly values: unknown[];

  constructor(db: Database, sql: string, values: unknown[] = []) {
    this.db = db;
    this.sql = sql;
    this.values = values;
  }

  bind(...values: unknown[]) {
    if (values.includes(undefined)) {
      throw new Error("D1_TYPE_ERROR: undefined");
    }
    return new TestStatement(this.db, this.sql, values);
  }

  execute() {
    const statement = this.db.prepare(this.sql);
    const values = this.values as never[];
    if (statement.columnNames.length > 0) {
      return { results: statement.all(...values), meta: { changes: 0 } };
    }
    const { changes } = statement.run(...values);
    return { results: [], meta: { changes } };
  }

  all() {
    return Promise.resolve(this.execute());
  }

  run() {
    return Promise.resolve(this.execute());
  }

  first() {
    return Promise.resolve(this.execute().results[0] ?? null);
  }
}

export function createTestDb(): D1Database {
  const db = new Database(":memory:");
  db.run("PRAGMA foreign_keys = ON");
  for (const file of readdirSync(MIGRATIONS).sort()) {
    if (file.endsWith(".sql")) {
      db.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
    }
  }
  return {
    prepare: (sql: string) => new TestStatement(db, sql),
    batch: async (statements: TestStatement[]) => {
      // Jeda ini membuat dua permintaan bersamaan benar-benar saling mendahului.
      await Promise.resolve();
      return db.transaction(() => statements.map((item) => item.execute()))();
    },
  } as unknown as D1Database;
}

export interface TestUser {
  id: string;
  name: string;
}

const NOW = "2026-12-01T00:00:00.000+00:00";
const stamps = { createdAt: NOW, updatedAt: NOW };

/** Pengguna dengan dua dompet (`<id>-tunai` 1 juta, `<id>-bank` 500 ribu) dan satu kategori. */
export async function addUser(
  db: D1Database,
  id: string,
  name = id
): Promise<TestUser> {
  const wallet = (suffix: string, type: string, balance: number) => ({
    id: `${id}-${suffix}`,
    userId: id,
    name: suffix,
    type,
    balance,
    ...stamps,
  });
  await db.batch([
    insertRows(db, "user", [
      {
        id,
        name,
        email: `${id}@uangku.id`,
        friendCode: `KODE${id.toUpperCase()}`,
        ...stamps,
      },
    ]),
    insertRows(db, "Wallet", [
      wallet("tunai", "CASH", 1_000_000),
      wallet("bank", "BANK", 500_000),
    ]),
    insertRows(db, "Category", [
      {
        id: `${id}-makan`,
        userId: id,
        name: "Makan",
        kind: "EXPENSE",
        ...stamps,
      },
    ]),
  ]);
  return { id, name };
}

export async function addCouple(
  db: D1Database,
  first: TestUser,
  second: TestUser
): Promise<string> {
  await db.batch([
    insertRows(db, "CoupleSpace", [
      { id: "ruang", name: "Ruang Kita", inviteCode: "ABCD2345", ...stamps },
    ]),
    insertRows(db, "CoupleMember", [
      {
        id: "m1",
        coupleSpaceId: "ruang",
        userId: first.id,
        role: "OWNER",
        joinedAt: NOW,
      },
      {
        id: "m2",
        coupleSpaceId: "ruang",
        userId: second.id,
        role: "PARTNER",
        joinedAt: NOW,
      },
    ]),
  ]);
  return "ruang";
}

export async function addFriendship(
  db: D1Database,
  first: TestUser,
  second: TestUser
): Promise<void> {
  await db.batch([
    insertRows(db, "Friendship", [
      {
        id: `${first.id}-${second.id}`,
        userId: first.id,
        friendUserId: second.id,
        status: "ACCEPTED",
        ...stamps,
      },
    ]),
  ]);
}

export async function balanceOf(
  db: D1Database,
  walletId: string
): Promise<number | undefined> {
  const row = await db
    .prepare(`SELECT "balance" FROM "Wallet" WHERE "id" = ?`)
    .bind(walletId)
    .first<{ balance: number }>();
  return row?.balance;
}

/** Baris mentah dengan isian yang diberikan, untuk keadaan yang sulit dibuat lewat API. */
export async function insertRaw(
  db: D1Database,
  row: Partial<TransactionDraft> & { id: string; userId: string }
): Promise<void> {
  await db.batch([
    insertRows(db, "Transaction", [
      {
        type: "EXPENSE",
        amount: 1000,
        description: "uji",
        date: "2026-12-10T12:00:00.000+00:00",
        ...row,
        ...stamps,
      },
    ]),
  ]);
}
