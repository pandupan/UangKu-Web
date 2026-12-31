import { beforeEach, describe, expect, test } from "bun:test";
import { leaveCoupleSpace } from "../couple";
import { insertRows } from "../d1";
import {
  computeNextRunDate,
  createRecurring,
  recordDueRecurring,
  recordDueRecurringForAll,
  updateRecurring,
} from "../recurring";
import { createWallet, removeWallet } from "../wallets";
import type { TestUser } from "./test-db";
import { addCouple, addUser, balanceOf, createTestDb } from "./test-db";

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

describe("recordDueRecurring", () => {
  let db: D1Database;
  let andi: TestUser;

  beforeEach(async () => {
    db = createTestDb();
    andi = await addUser(db, "andi", "Andi");
  });

  const rule = (changes: Partial<Parameters<typeof createRecurring>[2]> = {}) =>
    createRecurring(db, andi, {
      type: "EXPENSE",
      amount: 10_000,
      description: "Kos",
      walletId: "andi-tunai",
      frequency: "DAILY",
      startDate: "2026-12-10",
      ...changes,
    });
  const readRules = async () =>
    (
      await db
        .prepare(
          `SELECT "isActive", "nextRunDate", "lastRunDate" FROM "RecurringTransaction"`
        )
        .all()
    ).results;
  const dates = async () =>
    (
      await db
        .prepare(`SELECT "date" FROM "Transaction" ORDER BY "date"`)
        .all<{ date: string }>()
    ).results.map(({ date }) => date);

  test("mencatat pemasukan, pengeluaran, dan transfer yang jatuh tempo", async () => {
    await rule();
    await rule({ type: "INCOME", amount: 70_000 });
    await rule({ type: "TRANSFER", targetWalletId: "andi-bank", amount: 5000 });
    expect(await recordDueRecurring(db, andi, "2026-12-10")).toBe(3);
    expect(await balanceOf(db, "andi-tunai")).toBe(1_055_000);
    expect(await balanceOf(db, "andi-bank")).toBe(505_000);
    expect(await recordDueRecurring(db, andi, "2026-12-10")).toBe(0);
  });

  test("permintaan bersamaan tidak mencatat dua kali", async () => {
    await rule();
    const counts = await Promise.all(
      Array.from({ length: 4 }, () =>
        recordDueRecurring(db, andi, "2026-12-10")
      )
    );
    expect(counts.toSorted()).toEqual([0, 0, 0, 1]);
    expect(await balanceOf(db, "andi-tunai")).toBe(990_000);
  });

  test("jadwal yang lama terlewat dicatat paling banyak tiga kali", async () => {
    await rule();
    expect(await recordDueRecurring(db, andi, "2026-12-30")).toBe(3);
    expect(await dates()).toEqual([
      "2026-12-10T02:00:00.000+00:00",
      "2026-12-11T02:00:00.000+00:00",
      "2026-12-12T02:00:00.000+00:00",
    ]);
    expect(await readRules()).toEqual([
      { isActive: 1, nextRunDate: "2026-12-31", lastRunDate: "2026-12-12" },
    ]);
  });

  test("tanggal yang sudah pernah dicatat dilewati", async () => {
    await rule();
    await db
      .prepare(
        `UPDATE "RecurringTransaction" SET "lastRunDate" = "nextRunDate"`
      )
      .run();
    expect(await recordDueRecurring(db, andi, "2026-12-10")).toBe(0);
    expect(await balanceOf(db, "andi-tunai")).toBe(1_000_000);
    expect(await readRules()).toMatchObject([{ nextRunDate: "2026-12-11" }]);
  });

  test("dijeda bila dompetnya diarsipkan atau dihapus", async () => {
    await rule();
    await rule({ walletId: "andi-bank" });
    await db.batch([
      db.prepare(
        `UPDATE "Wallet" SET "isArchived" = 1 WHERE "id" = 'andi-bank'`
      ),
    ]);
    await removeWallet(db, "andi", "andi-tunai");
    expect(await recordDueRecurring(db, andi, "2026-12-10")).toBe(0);
    expect(await readRules()).toMatchObject([{ isActive: 0 }, { isActive: 0 }]);
  });

  test("dompet mantan pasangan tidak terus dipotong setelah Ruang Pasangan bubar", async () => {
    const sari = await addUser(db, "sari", "Sari");
    await addCouple(db, andi, sari);
    const shared = await createWallet(db, "sari", {
      name: "Bersama",
      type: "SHARED",
      balance: 100_000,
    });
    await rule({ walletId: shared.id });
    await recordDueRecurring(db, andi, "2026-12-10");
    expect(await balanceOf(db, shared.id)).toBe(90_000);

    await leaveCoupleSpace(db, "sari");
    await recordDueRecurring(db, andi, "2026-12-11");
    expect(await balanceOf(db, shared.id)).toBe(90_000);
    expect(await readRules()).toMatchObject([{ isActive: 0 }]);
  });

  test("satu pengguna bermasalah tidak menghalangi yang lain", async () => {
    await rule();
    const stamp = "2026-12-01T00:00:00.000+00:00";
    await addUser(db, "rusak");
    await db.batch([
      insertRows(db, "RecurringTransaction", [
        {
          id: "r",
          userId: "rusak",
          type: "EXPENSE",
          amount: 1,
          description: "x",
          frequency: "ANEH",
          nextRunDate: "0000-99-99",
          isActive: true,
          createdAt: stamp,
          updatedAt: stamp,
        },
      ]),
    ]);
    await recordDueRecurringForAll(db);
    expect((await dates()).length).toBeGreaterThan(0);
  });

  test("mengubah jadwal memeriksa pemilik, dompet, dan tanggal ulang", async () => {
    const { id } = await rule();
    const sari = await addUser(db, "sari", "Sari");
    await expect(
      updateRecurring(db, sari, id, { amount: 1 })
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      updateRecurring(db, andi, id, { walletId: "sari-tunai" })
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      updateRecurring(db, andi, id, { type: "TRANSFER" })
    ).rejects.toThrow("Dompet tujuan wajib dipilih");
    expect(
      await updateRecurring(db, andi, id, {
        frequency: "MONTHLY",
        nextRunDate: "2027-01-31",
      })
    ).toMatchObject({ dayOfMonth: 31, dayOfWeek: null, isActive: true });
  });
});
