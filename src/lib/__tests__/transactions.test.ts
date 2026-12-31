import { beforeEach, describe, expect, test } from "bun:test";
import type { CreateTransactionInput } from "../api-types";
import { leaveCoupleSpace } from "../couple";
import { retryOnConflict } from "../d1";
import { createTransactions } from "../transactions/create";
import { getTransaction, listTransactions } from "../transactions/list";
import { deleteTransaction, restoreTransactions } from "../transactions/remove";
import { settleTransaction } from "../transactions/settle";
import { updateTransaction } from "../transactions/update";
import type { TestUser } from "./test-db";
import {
  addCouple,
  addFriendship,
  addUser,
  balanceOf,
  createTestDb,
  insertRaw,
} from "./test-db";

const SECRET = "rahasia-uji";
const PARALLEL = 5;

let db: D1Database;
let andi: TestUser;
let sari: TestUser;

beforeEach(async () => {
  db = createTestDb();
  andi = await addUser(db, "andi", "Andi");
  sari = await addUser(db, "sari", "Sari");
});

const create = async (user: TestUser, item: CreateTransactionInput) => {
  const [transaction] = await createTransactions(db, user, [item]);
  return transaction;
};

const expense = (changes: Partial<CreateTransactionInput> = {}) => ({
  type: "EXPENSE" as const,
  amount: 100_000,
  description: "Makan siang",
  walletId: "andi-tunai",
  ...changes,
});

const tunai = (user: TestUser) => balanceOf(db, `${user.id}-tunai`);
const bank = (user: TestUser) => balanceOf(db, `${user.id}-bank`);
const allBalances = () => Promise.all([tunai(andi), bank(andi), tunai(sari)]);
const list = (user: TestUser, query = "") =>
  listTransactions(db, user.id, new URLSearchParams(query));
const countRows = () =>
  db
    .prepare(`SELECT COUNT(*) AS "total" FROM "Transaction"`)
    .first<{ total: number }>();

/** Menjalankan aksi yang sama berkali-kali bersamaan dan menghitung yang berhasil. */
async function inParallel(run: () => Promise<unknown>): Promise<number> {
  const results = await Promise.allSettled(
    Array.from({ length: PARALLEL }, run)
  );
  return results.filter(({ status }) => status === "fulfilled").length;
}

describe("mencatat", () => {
  test("satu isian gagal membatalkan seluruh kiriman", async () => {
    await expect(
      createTransactions(db, andi, [
        expense(),
        expense({ walletId: "sari-tunai" }),
      ])
    ).rejects.toThrow("Dompet tidak ditemukan");
    expect(await countRows()).toEqual({ total: 0 });
    expect(await tunai(andi)).toBe(1_000_000);
  });

  test("menolak dompet, kategori, struk, dan orang yang bukan haknya", async () => {
    const attempts: [Partial<CreateTransactionInput>, number][] = [
      [{ walletId: "sari-tunai" }, 404],
      [{ categoryId: "sari-makan" }, 400],
      [{ receiptKey: "receipts/sari/struk.png" }, 403],
      [{ type: "TRANSFER", targetWalletId: "sari-tunai" }, 404],
      [{ type: "RECEIVABLE", counterpartyUserId: "sari" }, 403],
      [{ splitMode: "EQUAL" }, 400],
      [{ splitMode: "EACH_PAYS", partnerWalletId: "sari-tunai" }, 400],
    ];
    for (const [changes, status] of attempts) {
      // biome-ignore lint/performance/noAwaitInLoops: urutan percobaan tidak penting
      await expect(create(andi, expense(changes))).rejects.toMatchObject({
        status,
      });
    }
    expect(await countRows()).toEqual({ total: 0 });
  });

  test("tidak membocorkan saldo dan email pihak lain", async () => {
    await addCouple(db, andi, sari);
    const saved = await create(
      andi,
      expense({ splitMode: "EACH_PAYS", partnerWalletId: "sari-tunai" })
    );
    const seen = JSON.stringify(await getTransaction(db, "sari", saved.id));
    expect(seen).not.toContain("balance");
    expect(seen).not.toContain("@uangku.id");
  });
});

test("alamat struk ikut dikirim bersama catatannya", async () => {
  const receiptKey = "receipts/andi/struk.png";
  expect(await create(andi, expense({ receiptKey }))).toMatchObject({
    receiptKey,
    receiptUrl: `/api/files/${receiptKey}`,
    settlementProofUrl: null,
  });
});

describe("mengubah", () => {
  test("mengganti jenis, nominal, dan dompet menyesuaikan saldo", async () => {
    const { id } = await create(andi, expense());
    await updateTransaction(db, andi, id, {
      type: "INCOME",
      amount: 40_000,
      walletId: "andi-bank",
    });
    expect([await tunai(andi), await bank(andi)]).toEqual([1_000_000, 540_000]);
  });

  test("mengubah pengeluaran menjadi hutang memberi status belum lunas", async () => {
    const { id } = await create(andi, expense());
    const saved = await updateTransaction(db, andi, id, { type: "DEBT" });
    expect(saved).toMatchObject({ debtStatus: "UNPAID", walletId: null });
    expect(await tunai(andi)).toBe(1_000_000);

    const back = await updateTransaction(db, andi, id, {
      type: "EXPENSE",
      walletId: "andi-tunai",
    });
    expect(back.debtStatus).toBeNull();
    expect(await tunai(andi)).toBe(900_000);
  });

  test("mengubah pengeluaran biasa menjadi Patungan membuat hutang pasangan", async () => {
    await addCouple(db, andi, sari);
    const { id } = await create(andi, expense());
    await updateTransaction(db, andi, id, { splitMode: "EQUAL" });
    const { transactions } = await list(sari, "type=DEBT");
    expect(transactions[0]).toMatchObject({
      amount: 50_000,
      counterpartyUserId: "andi",
    });

    await updateTransaction(db, andi, id, { amount: 80_000 });
    expect((await list(sari, "type=DEBT")).transactions[0].amount).toBe(40_000);

    await expect(
      updateTransaction(db, andi, id, { splitMode: "NONE" })
    ).rejects.toMatchObject({ status: 400 });
    expect(await tunai(andi)).toBe(920_000);
  });

  test("catatan orang lain tidak bisa diubah", async () => {
    const { id } = await create(andi, expense());
    await expect(
      updateTransaction(db, sari, id, { amount: 1 })
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe("menghapus dan membatalkan", () => {
  test("bolak-balik mengembalikan saldo persis untuk semua jenis", async () => {
    await addCouple(db, andi, sari);
    const items: CreateTransactionInput[] = [
      expense(),
      expense({ type: "INCOME" }),
      expense({ type: "TRANSFER", targetWalletId: "andi-bank" }),
      expense({ type: "RECEIVABLE", counterpartyName: "Budi" }),
      expense({ type: "DEBT", counterpartyName: "Budi" }),
      expense({ type: "RECEIVABLE", counterpartyUserId: "sari" }),
      expense({ splitMode: "EQUAL" }),
      expense({ splitMode: "EACH_PAYS", partnerWalletId: "sari-tunai" }),
    ];
    for (const item of items) {
      // biome-ignore lint/performance/noAwaitInLoops: tiap jenis diuji dari saldo yang sama
      const before = await allBalances();
      const { id } = await create(andi, item);
      const after = await allBalances();
      const { deletedIds, undoSnapshot } = await deleteTransaction(
        db,
        SECRET,
        "andi",
        id
      );
      expect(await allBalances()).toEqual(before);
      const token = undoSnapshot[0].undoToken;
      const restored = await restoreTransactions(db, SECRET, "andi", token);
      expect(restored.restoredIds).toEqual(deletedIds);
      expect(await allBalances()).toEqual(after);
      await deleteTransaction(db, SECRET, "andi", id);
    }
    expect(await countRows()).toEqual({ total: 0 });
  });

  test("permintaan bersamaan hanya mengubah saldo sekali", async () => {
    const { id } = await create(andi, expense());
    const { undoSnapshot } = await deleteTransaction(db, SECRET, "andi", id);
    const token = undoSnapshot[0].undoToken;
    await inParallel(() => restoreTransactions(db, SECRET, "andi", token));
    expect(await tunai(andi)).toBe(900_000);

    const deleted = await inParallel(() =>
      retryOnConflict(() => deleteTransaction(db, SECRET, "andi", id))
    );
    expect(deleted).toBe(1);
    expect(await tunai(andi)).toBe(1_000_000);
  });

  test("pembatalan palsu, milik orang lain, atau kedaluwarsa ditolak", async () => {
    const { id } = await create(andi, expense());
    const { undoSnapshot } = await deleteTransaction(db, SECRET, "andi", id);
    const token = undoSnapshot[0].undoToken;
    const attempts: [string, string, string | undefined][] = [
      [SECRET, "andi", undefined],
      [SECRET, "andi", `x${token}`],
      ["rahasia-lain", "andi", token],
      [SECRET, "sari", token],
    ];
    for (const [secret, userId, value] of attempts) {
      // biome-ignore lint/performance/noAwaitInLoops: urutan percobaan tidak penting
      await expect(
        restoreTransactions(db, secret, userId, value)
      ).rejects.toMatchObject({ status: 403 });
    }

    const realNow = Date.now;
    Date.now = () => realNow() + 11 * 60 * 1000;
    try {
      await expect(
        restoreTransactions(db, SECRET, "andi", token)
      ).rejects.toMatchObject({ status: 410 });
    } finally {
      Date.now = realNow;
    }
    expect(await tunai(andi)).toBe(1_000_000);
  });
});

describe("melunasi", () => {
  test("satu arah: hanya berhasil sekali walau diminta bersamaan", async () => {
    const { id } = await create(
      andi,
      expense({ type: "DEBT", walletId: null, counterpartyName: "Budi" })
    );
    const settled = await inParallel(() =>
      settleTransaction(db, "andi", id, {
        action: "SETTLE_EXTERNAL",
        walletId: "andi-bank",
      })
    );
    expect(settled).toBe(1);
    expect(await bank(andi)).toBe(400_000);
  });

  test("dua arah: tandai bayar, tolak, tandai lagi, lalu konfirmasi", async () => {
    await addFriendship(db, andi, sari);
    const { id } = await create(
      andi,
      expense({ type: "RECEIVABLE", counterpartyUserId: "sari" })
    );
    expect(await tunai(andi)).toBe(900_000);
    const [debt] = (await list(sari, "type=DEBT")).transactions;
    const act = (
      userId: string,
      txId: string,
      action: "CONFIRM" | "MARK_PAID" | "REJECT" | "SETTLE_EXTERNAL",
      walletId?: string
    ) => settleTransaction(db, userId, txId, { action, walletId });

    await expect(
      act("sari", debt.id, "SETTLE_EXTERNAL", "sari-tunai")
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      act("sari", debt.id, "MARK_PAID", "andi-tunai")
    ).rejects.toMatchObject({ status: 404 });
    await act("sari", debt.id, "MARK_PAID", "sari-tunai");
    await expect(act("sari", debt.id, "CONFIRM", "sari-tunai")).rejects.toThrow(
      "Hanya pihak penerima"
    );
    await act("andi", id, "REJECT");
    expect(await tunai(sari)).toBe(1_000_000);

    await act("sari", debt.id, "MARK_PAID", "sari-tunai");
    const answers = await Promise.allSettled([
      act("andi", id, "CONFIRM", "andi-bank"),
      act("andi", id, "REJECT"),
      act("andi", id, "CONFIRM", "andi-bank"),
    ]);
    expect(answers.filter((item) => item.status === "fulfilled")).toHaveLength(
      1
    );
    expect([await tunai(sari), await bank(andi)]).toEqual([900_000, 600_000]);
  });

  test("orang ketiga tidak melihat maupun mengubah hutang orang lain", async () => {
    await addUser(db, "maling");
    const { id } = await create(
      andi,
      expense({ type: "DEBT", walletId: null, counterpartyName: "Budi" })
    );
    await expect(
      settleTransaction(db, "maling", id, {
        action: "SETTLE_EXTERNAL",
        walletId: "maling-tunai",
      })
    ).rejects.toMatchObject({ status: 404 });
    await expect(getTransaction(db, "maling", id)).rejects.toMatchObject({
      status: 404,
    });
  });
});

describe("setelah Ruang Pasangan bubar", () => {
  test("sisa piutang Patungan bisa dihapus dan dilunasi satu arah", async () => {
    await addCouple(db, andi, sari);
    await create(andi, expense({ splitMode: "EQUAL" }));
    await leaveCoupleSpace(db, "andi");

    const [receivable] = (await list(andi, "type=RECEIVABLE")).transactions;
    const [debt] = (await list(sari, "type=DEBT")).transactions;
    await settleTransaction(db, "sari", debt.id, {
      action: "SETTLE_EXTERNAL",
      walletId: "sari-tunai",
    });
    expect(await tunai(sari)).toBe(950_000);
    await deleteTransaction(db, SECRET, "andi", receivable.id);
    expect(await tunai(andi)).toBe(900_000);
  });

  test("porsi bayar masing-masing tetap terlihat oleh keduanya", async () => {
    await addCouple(db, andi, sari);
    const { id } = await create(andi, expense({ splitMode: "EACH_PAYS" }));
    await leaveCoupleSpace(db, "andi");
    expect(await list(sari)).toMatchObject({
      transactions: [{ id }],
      totals: { expense: 50_000, income: 0, count: 1 },
    });
  });
});

describe("daftar", () => {
  test("halaman berurutan tidak melewatkan atau mengulang catatan", async () => {
    await createTransactions(
      db,
      andi,
      Array.from({ length: 23 }, (_, index) =>
        expense({
          amount: index + 1,
          date: `2026-12-${String((index % 4) + 1).padStart(2, "0")}`,
        })
      )
    );
    const all = (await list(andi, "limit=500")).transactions.map(
      ({ id }) => id
    );
    const pages: string[] = [];
    let cursor: string | null = null;
    let requests = 0;
    do {
      const query = `limit=5${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
      // biome-ignore lint/performance/noAwaitInLoops: tiap halaman butuh kursor dari halaman sebelumnya
      const page = await list(andi, query);
      expect(page.totals === undefined).toBe(cursor !== null);
      pages.push(...page.transactions.map(({ id }) => id));
      cursor = page.nextCursor;
      requests += 1;
    } while (cursor);
    expect(requests).toBe(5);
    expect(pages).toEqual(all);
    await expect(list(andi, "cursor=ngawur")).rejects.toMatchObject({
      status: 400,
    });
  });

  test("pencarian menemukan catatan lama tanpa peduli huruf besar", async () => {
    await create(
      andi,
      expense({ description: "KOPI Kenangan 100%", date: "2020-01-05" })
    );
    await createTransactions(
      db,
      andi,
      Array.from({ length: 40 }, () => expense({ amount: 1 }))
    );
    for (const search of ["kopi", "Kenangan", "100%", "tunai"]) {
      // biome-ignore lint/performance/noAwaitInLoops: urutan percobaan tidak penting
      const page = await list(
        andi,
        `limit=5&search=${encodeURIComponent(search)}`
      );
      expect(page.totals).toMatchObject({
        count: search === "tunai" ? 41 : 1,
      });
    }
  });

  test("ringkasan mengikuti aturan dashboard", async () => {
    await addCouple(db, andi, sari);
    await createTransactions(db, andi, [
      expense({ type: "INCOME", amount: 900_000 }),
      expense({ type: "TRANSFER", targetWalletId: "andi-bank" }),
      expense({ type: "RECEIVABLE", counterpartyName: "Budi" }),
      expense({ splitMode: "EQUAL", amount: 60_000 }),
      expense({ splitMode: "EACH_PAYS", amount: 30_001 }),
    ]);
    expect((await list(andi)).totals).toMatchObject({
      income: 900_000,
      expense: 60_000 + 15_001,
    });
    expect((await list(sari)).totals).toMatchObject({
      income: 0,
      expense: 15_000,
    });
  });

  test("catatan pribadi pasangan tidak ikut terlihat", async () => {
    await addCouple(db, andi, sari);
    await create(andi, expense());
    await insertRaw(db, { id: "x", userId: "andi", coupleSpaceId: "ruang" });
    expect((await list(sari)).transactions).toEqual([]);
  });
});
