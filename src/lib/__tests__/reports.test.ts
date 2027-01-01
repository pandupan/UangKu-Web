import { beforeEach, describe, expect, test } from "bun:test";
import type { SplitModeValue, TransactionTypeValue } from "../accounting";
import { calculatePersonalCashflow } from "../accounting";
import { budgetsQuery, saveBudget } from "../budgets";
import { readAll } from "../d1";
import { getDashboard } from "../dashboard";
import { buildExportFile, escapeCsvCell, parseExportRequest } from "../export";
import { monthRange, parseTransactionDate } from "../period";
import { recapWindow, sendRecap, sendScheduledRecaps } from "../recap";
import { createTransactions } from "../transactions/create";
import { listTransactions } from "../transactions/list";
import type { TestUser } from "./test-db";
import { addCouple, addUser, createTestDb, insertRaw } from "./test-db";

let db: D1Database;
let andi: TestUser;
let sari: TestUser;

beforeEach(async () => {
  db = createTestDb();
  andi = await addUser(db, "andi", "Andi");
  sari = await addUser(db, "sari", "Sari");
});

const spend = (amount: number, changes: object = {}) => ({
  type: "EXPENSE" as const,
  amount,
  description: "Makan",
  walletId: "andi-tunai",
  categoryId: "andi-makan",
  date: "2026-12-10",
  ...changes,
});

const budgets = async (userId: string) =>
  (await readAll(db, { items: budgetsQuery(db, userId, "2026-12") })).items;

const exportText = async (user: TestUser, query: string) => {
  const file = await buildExportFile(
    db,
    user,
    parseExportRequest(new URLSearchParams(query))
  );
  return { ...file, text: String(file.body) };
};

describe("tanggal", () => {
  test("batas bulan mengikuti WIB", () => {
    const { end, start } = monthRange("2026-12");
    expect(start.toISOString()).toBe("2026-11-30T17:00:00.000Z");
    expect(end.toISOString()).toBe("2026-12-31T17:00:00.000Z");
    for (const month of ["2026-13", "2026/12", "1999-01", "abc"]) {
      expect(() => monthRange(month)).toThrow("YYYY-MM");
    }
  });

  test("tanggal tanpa jam disimpan pukul 12.00 UTC, dan yang tidak ada ditolak", () => {
    expect(parseTransactionDate("2026-12-26").toISOString()).toBe(
      "2026-12-26T12:00:00.000Z"
    );
    expect(
      parseTransactionDate("2026-12-26T01:00:00+07:00").toISOString()
    ).toBe("2026-12-25T18:00:00.000Z");
    for (const value of [
      "2026-13-01",
      "2026-02-30",
      "1970-01-01",
      "9999-12-31",
      "besok",
      "2026",
    ]) {
      expect(() => parseTransactionDate(value)).toThrow("tidak valid");
    }
  });
});

describe("dashboard", () => {
  test("catatan tanggal 1 dan tanggal terakhir masuk ke bulannya", async () => {
    await createTransactions(db, andi, [
      spend(1, { date: "2026-12-01" }),
      spend(10, { date: "2026-12-31" }),
      // Dini hari WIB, masih tanggal sebelumnya menurut UTC.
      spend(100, { date: "2026-12-01T00:30:00+07:00" }),
      spend(1000, { date: "2027-01-01T00:30:00+07:00" }),
      spend(10_000, { date: "2026-11-30" }),
    ]);
    const december = await getDashboard(db, andi, "2026-12");
    expect(december.cashflow.totalExpense).toBe(111);
    expect(december.dailyTrend).toEqual([
      { date: "2026-12-01", income: 0, expense: 101 },
      { date: "2026-12-31", income: 0, expense: 10 },
    ]);
    const january = await getDashboard(db, andi, "2027-01");
    expect(january.cashflow.totalExpense).toBe(1000);
  });

  test("anggaran, kategori, arus kas, dan daftar memakai porsi sendiri yang sama", async () => {
    await addCouple(db, andi, sari);
    await saveBudget(db, "andi", {
      categoryId: "andi-makan",
      limitAmount: 200_000,
      month: "2026-12",
    });
    await createTransactions(db, andi, [
      spend(30_000),
      spend(100_000, { splitMode: "EQUAL" }),
      spend(50_001, { splitMode: "EACH_PAYS" }),
      spend(70_000, {
        splitMode: "EACH_PAYS",
        payerShareAmount: 0,
        partnerShareAmount: 70_000,
      }),
    ]);
    const mine = 30_000 + 100_000 + 25_001;
    const dashboard = await getDashboard(db, andi, "2026-12");
    expect(dashboard.budgets).toEqual(await budgets("andi"));
    expect(dashboard.budgets[0]).toMatchObject({
      spentAmount: mine,
      status: "WARNING",
    });
    expect(dashboard.cashflow.totalExpense).toBe(mine);
    expect(dashboard.spendingByCategory).toMatchObject([
      { categoryId: "andi-makan", amount: mine },
    ]);
    const { totals } = await listTransactions(
      db,
      "andi",
      new URLSearchParams("month=2026-12&type=EXPENSE")
    );
    expect(totals?.expense).toBe(mine);

    // Bagian Sari tercatat di kategori "Makan" miliknya walau dicatat oleh Andi.
    await createTransactions(db, sari, [
      spend(5000, { walletId: "sari-tunai", categoryId: "sari-makan" }),
    ]);
    const partner = await getDashboard(db, sari, "2026-12");
    expect(partner.spendingByCategory).toMatchObject([
      { categoryId: "sari-makan", amount: 5000 + 25_000 + 70_000 },
    ]);
    expect(partner.couple).toMatchObject({
      hasActiveSpace: true,
      partnerName: "Andi",
      netDebtText: "Sari berhutang Rp 50.000 ke Andi",
    });
  });

  test("konfirmasi lama tidak hilang di balik banyak hutang baru", async () => {
    const debt = {
      userId: "andi",
      type: "DEBT" as const,
      debtStatus: "UNPAID" as const,
    };
    await insertRaw(db, {
      ...debt,
      id: "lama",
      debtStatus: "PENDING_CONFIRMATION",
      date: "2026-01-01T12:00:00.000+00:00",
    });
    await Promise.all(
      Array.from({ length: 25 }, (_, index) =>
        insertRaw(db, { ...debt, id: `baru-${index}` })
      )
    );
    const { unsettledTransactions } = await getDashboard(db, andi, "2026-12");
    expect(unsettledTransactions).toHaveLength(20);
    expect(unsettledTransactions[0].id).toBe("lama");
  });

  test("jumlah dari SQL sama dengan aturan akuntansi, termasuk catatan lama tanpa porsi", async () => {
    const splits: (SplitModeValue | null)[] = [
      null,
      "NONE",
      "EQUAL",
      "CUSTOM",
      "EACH_PAYS",
    ];
    const types: TransactionTypeValue[] = [
      "EXPENSE",
      "INCOME",
      "TRANSFER",
      "DEBT",
      "RECEIVABLE",
    ];
    const rows = types.flatMap((type) =>
      splits.flatMap((splitMode) =>
        [null, 0, 333].flatMap((payerShareAmount) =>
          ["andi", "sari"].map((userId, index) => ({
            id: crypto.randomUUID(),
            userId,
            type,
            splitMode,
            payerShareAmount,
            partnerShareAmount:
              payerShareAmount === null ? null : 1001 - payerShareAmount,
            amount: 1001,
            counterpartyUserId: ["sari", "andi"][index],
            debtStatus: null,
          }))
        )
      )
    );
    for (const row of rows) {
      // biome-ignore lint/performance/noAwaitInLoops: SQLite di memori memproses berurutan
      await insertRaw(db, row);
    }
    const expected = calculatePersonalCashflow(rows, "andi");
    const { cashflow } = await getDashboard(db, andi, "2026-12");
    expect(cashflow).toMatchObject({
      totalIncome: expected.totalIncome,
      totalExpense: expected.totalExpense,
    });
  });
});

describe("ekspor", () => {
  test("permintaan yang salah ditolak", () => {
    for (const query of [
      "scope=tahun",
      "format=xml",
      "dataScope=teman",
      "scope=month&month=2026-13",
      "scope=range&startDate=2026-12-20&endDate=2026-12-10",
      "scope=range&startDate=2026-02-30&endDate=2026-03-10",
    ]) {
      expect(() => parseExportRequest(new URLSearchParams(query))).toThrow();
    }
    const range = parseExportRequest(
      new URLSearchParams("scope=range&startDate=2026-12-01&endDate=2026-12-15")
    );
    expect(range.label).toBe("2026-12-01-sd-2026-12-15");
    expect(range.period?.end.toISOString()).toBe("2026-12-15T17:00:00.000Z");
  });

  test("rumus dan tanda kutip di CSV dibuat aman", async () => {
    for (const [value, expected] of [
      ["=SUM(A1:A2)", "'=SUM(A1:A2)"],
      ["+1+1", "'+1+1"],
      ["-1000", "'-1000"],
      ["@cmd", "'@cmd"],
      ["\t=1", "'\t=1"],
      ["\r=1", '"\'\r=1"'],
      ['Bakso, "Enak"', '"Bakso, ""Enak"""'],
      ["Kopi susu", "Kopi susu"],
    ]) {
      expect(escapeCsvCell(value)).toBe(expected);
    }
    expect(escapeCsvCell(-50_000)).toBe("-50000");

    await createTransactions(db, andi, [
      spend(1000, { description: "=HYPERLINK(1)" }),
    ]);
    const { filename, text } = await exportText(andi, "month=2026-12");
    expect(filename).toBe("uangku-ekspor-2026-12.csv");
    expect(text.split("\r\n")[1]).toBe(
      "2026-12-10,Pengeluaran,'=HYPERLINK(1),Makan,tunai,,1000,,,"
    );
  });

  test("cakupan pribadi, pasangan, dan semua hanya memuat yang berhak dilihat", async () => {
    await expect(
      exportText(andi, "scope=all&dataScope=couple")
    ).rejects.toMatchObject({ status: 400, code: "NO_ACTIVE_COUPLE" });
    await addCouple(db, andi, sari);
    await createTransactions(db, andi, [
      spend(1000, { description: "pribadi andi" }),
      spend(3000, { description: "berdua", splitMode: "EACH_PAYS" }),
    ]);
    const names = async (dataScope: string) => {
      const { text } = await exportText(
        sari,
        `scope=all&format=json&dataScope=${dataScope}`
      );
      const { summary, transactions } = JSON.parse(text);
      return [
        summary.totalExpense,
        ...transactions.map((tx: { description: string }) => tx.description),
      ];
    };
    expect(await names("personal")).toEqual([0]);
    expect(await names("couple")).toEqual([1500, "berdua"]);
    expect(await names("all")).toEqual([1500, "berdua"]);
  });

  test("PDF bisa dibuat untuk setiap cakupan", async () => {
    await addCouple(db, andi, sari);
    await createTransactions(db, andi, [spend(1000, { splitMode: "EQUAL" })]);
    for (const dataScope of ["all", "personal", "couple"]) {
      // biome-ignore lint/performance/noAwaitInLoops: satu PDF dalam satu waktu
      const file = await exportText(andi, `format=pdf&dataScope=${dataScope}`);
      expect(new TextDecoder().decode(file.body as Uint8Array)).toStartWith(
        "%PDF-"
      );
    }
  });
});

describe("rekap email", () => {
  const email = (sent: unknown[]) => ({
    EMAIL: {
      send: (message: unknown) => {
        sent.push(message);
        return Promise.resolve({ messageId: "1" });
      },
    },
    EMAIL_FROM: "UangKU <halo@uangku.id>",
  });

  test("periode mingguan dan bulanan", () => {
    expect(recapWindow("weekly", "2026-12-27").periodLabel).toBe(
      "Rekap Mingguan (21 Des 2026 - 27 Des 2026)"
    );
    expect(recapWindow("monthly", "2026-12-31").periodLabel).toBe(
      "Rekap Bulanan (Desember 2026)"
    );
  });

  test("hanya pengguna yang mengaktifkan dan punya catatan yang dikirimi", async () => {
    await createTransactions(db, andi, [spend(25_000)]);
    await db.prepare(`UPDATE "user" SET "emailMonthlyRecap" = 1`).bind().run();
    const sent: { to?: string }[] = [];
    const counts = await sendScheduledRecaps({
      appOrigin: "https://uangku.id",
      db,
      period: "monthly",
      runtimeEnv: email(sent),
      today: "2026-12-31",
    });
    expect(counts).toEqual({ failed: 0, sent: 1, skipped: 1 });
    expect(sent[0].to).toBe("andi@uangku.id");
  });

  test("isi rekap memakai porsi sendiri", async () => {
    await addCouple(db, andi, sari);
    await createTransactions(db, andi, [
      spend(40_000, { splitMode: "EACH_PAYS" }),
    ]);
    const { preview } = await sendRecap({
      appOrigin: "https://uangku.id",
      db,
      period: "monthly",
      runtimeEnv: {},
      today: "2026-12-31",
      userId: "sari",
    });
    expect(preview).toMatchObject({
      totalExpense: 20_000,
      topCategories: [{ name: "Makan", amount: 20_000, percentage: 100 }],
      coupleSummary: { totalSharedExpense: 40_000 },
    });
  });
});
