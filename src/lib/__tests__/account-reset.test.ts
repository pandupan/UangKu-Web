import { beforeEach, describe, expect, test } from "bun:test";
import { resetAccountSchema, resetUserAccount } from "../account-reset";
import { categoriesQuery } from "../categories";
import { getCouplePage } from "../couple";
import { insertRows, readAll } from "../d1";
import { seedNewUser } from "../defaults";
import { getFriendsPage } from "../friends";
import { errorResponse, readJsonBody } from "../http";
import { checkRateLimit } from "../rate-limit";
import { createTransactions } from "../transactions/create";
import { listTransactions } from "../transactions/list";
import { settleTransaction } from "../transactions/settle";
import {
  archivedWalletsQuery,
  updateWallet,
  visibleWalletsQuery,
} from "../wallets";
import type { TestUser } from "./test-db";
import {
  addCouple,
  addFriendship,
  addUser,
  balanceOf,
  createTestDb,
  insertRaw,
} from "./test-db";

const NOW = "2026-12-10T00:00:00.000+00:00";

let db: D1Database;
let andi: TestUser;
let sari: TestUser;
let budi: TestUser;

beforeEach(async () => {
  db = createTestDb();
  andi = await addUser(db, "andi", "Andi");
  sari = await addUser(db, "sari", "Sari");
  budi = await addUser(db, "budi", "Budi");
});

const txCountFor = async (userId: string) => {
  const row = await db
    .prepare(`SELECT COUNT(*) AS "total" FROM "Transaction" WHERE "userId" = ?`)
    .bind(userId)
    .first<{ total: number }>();
  return row?.total ?? 0;
};

describe("validasi reset akun", () => {
  test("hanya menerima konfirmasi RESET persis", () => {
    expect(resetAccountSchema.parse({ confirmation: "RESET" })).toEqual({
      confirmation: "RESET",
    });
    for (const payload of [
      {},
      { confirmation: "reset" },
      { confirmation: "RESET " },
      { confirmation: "HAPUS" },
      { confirmation: "" },
      { confirmation: null },
    ]) {
      const parsed = resetAccountSchema.safeParse(payload);
      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        const message = parsed.error.issues[0]?.message ?? "";
        expect(message).toContain("RESET");
        expect(message).not.toContain("\u2014");
      }
    }
  });

  test("payload JSON tidak valid menghasilkan 400 dengan pesan Indonesia", async () => {
    const request = new Request("https://uangku.test/api/profile/reset", {
      method: "POST",
      body: "{rusak",
    });
    const error = await readJsonBody(request).catch(
      (caught: unknown) => caught
    );
    const response = errorResponse(error);
    expect(response.status).toBe(400);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    const body = (await response.json()) as { code: string; error: string };
    expect(body.code).toBe("INVALID_JSON");
    expect(body.error).not.toContain("\u2014");
  });

  test("rate limit reset membatasi 5 percobaan per 60 detik per pengguna", () => {
    const key = `reset:${andi.id}`;
    for (let i = 0; i < 5; i += 1) {
      expect(
        checkRateLimit({ key, limit: 5, windowMs: 60_000, now: 1000 + i })
          .allowed
      ).toBe(true);
    }
    expect(
      checkRateLimit({ key, limit: 5, windowMs: 60_000, now: 2000 }).allowed
    ).toBe(false);
    expect(
      checkRateLimit({
        key: `reset:${sari.id}`,
        limit: 5,
        windowMs: 60_000,
        now: 2000,
      }).allowed
    ).toBe(true);
  });
});

describe("resetUserAccount", () => {
  test("menolak dengan 404 jika profil pengguna tidak ada", async () => {
    await expect(resetUserAccount(db, "tidak-ada")).rejects.toMatchObject({
      status: 404,
    });
  });

  test("menghapus semua data keuangan, menjaga akun/sesi/teman, dan mengisi ulang default identik", async () => {
    await addFriendship(db, andi, budi);
    await db.batch([
      insertRows(db, "account", [
        {
          id: "acc-andi",
          accountId: "andi-prov",
          providerId: "credential",
          userId: andi.id,
          createdAt: NOW,
          updatedAt: NOW,
        },
      ]),
      insertRows(db, "session", [
        {
          id: "ses-andi",
          token: "tok-andi",
          expiresAt: "2027-12-01T00:00:00.000+00:00",
          userId: andi.id,
          createdAt: NOW,
          updatedAt: NOW,
        },
      ]),
      insertRows(db, "Budget", [
        {
          id: "bud-andi",
          userId: andi.id,
          categoryId: "andi-makan",
          month: "2026-12",
          limitAmount: 500_000,
          createdAt: NOW,
          updatedAt: NOW,
        },
      ]),
      insertRows(db, "RecurringTransaction", [
        {
          id: "rec-andi",
          userId: andi.id,
          walletId: "andi-tunai",
          categoryId: "andi-makan",
          type: "EXPENSE",
          amount: 50_000,
          description: "Langganan",
          frequency: "MONTHLY",
          dayOfMonth: 1,
          nextRunDate: "2027-01-01",
          createdAt: NOW,
          updatedAt: NOW,
        },
      ]),
    ]);
    await createTransactions(db, andi, [
      {
        type: "EXPENSE",
        amount: 100_000,
        description: "Makan",
        walletId: "andi-tunai",
        categoryId: "andi-makan",
      },
      {
        type: "INCOME",
        amount: 250_000,
        description: "Bonus",
        walletId: "andi-bank",
      },
    ]);
    await updateWallet(db, andi.id, "andi-bank", { isArchived: true });

    const result = await resetUserAccount(db, andi.id);
    expect(result).toMatchObject({
      ok: true,
      unlinkedSpaceName: null,
      defaultWallet: {
        name: "Tunai",
        type: "CASH",
        balance: 0,
        color: "#FFD54F",
        icon: "banknote",
      },
      categoriesCount: 11,
      deleted: {
        transactions: 2,
        budgets: 1,
        recurring: 1,
        categories: 1,
        wallets: 2,
      },
    });

    const { activeWallets, archivedWallets, categories } = await readAll(db, {
      activeWallets: visibleWalletsQuery(db, andi.id),
      archivedWallets: archivedWalletsQuery(db, andi.id),
      categories: categoriesQuery(db, andi.id),
    });
    expect(activeWallets).toHaveLength(1);
    expect(activeWallets[0]).toMatchObject({
      id: result.defaultWallet.id,
      name: "Tunai",
      type: "CASH",
      balance: 0,
    });
    expect(archivedWallets).toHaveLength(0);
    expect(categories).toHaveLength(11);
    expect(await txCountFor(andi.id)).toBe(0);

    // Pastikan kategori dan dompet hasil reset sama persis dengan seedNewUser.
    await seedNewUser(db, budi.id);
    const budiCats = (
      await readAll(db, { categories: categoriesQuery(db, budi.id) })
    ).categories;
    const normalize = (list: typeof categories) =>
      list
        .filter((item) => item.isDefault)
        .map(({ name, kind, icon, color, isDefault }) => ({
          name,
          kind,
          icon,
          color,
          isDefault,
        }))
        .sort((a, b) =>
          `${a.kind}:${a.name}`.localeCompare(`${b.kind}:${b.name}`)
        );
    expect(normalize(categories)).toEqual(normalize(budiCats));

    // Akun, sesi, account, friendCode, dan Friendship tetap utuh.
    const userRow = await db
      .prepare(`SELECT "id", "email", "friendCode" FROM "user" WHERE "id" = ?`)
      .bind(andi.id)
      .first<{ email: string; friendCode: string; id: string }>();
    expect(userRow).toEqual({
      id: andi.id,
      email: "andi@uangku.id",
      friendCode: "KODEANDI",
    });
    expect(
      await db
        .prepare(`SELECT COUNT(*) AS "n" FROM "session" WHERE "userId" = ?`)
        .bind(andi.id)
        .first<{ n: number }>()
    ).toEqual({ n: 1 });
    expect(
      await db
        .prepare(`SELECT COUNT(*) AS "n" FROM "account" WHERE "userId" = ?`)
        .bind(andi.id)
        .first<{ n: number }>()
    ).toEqual({ n: 1 });
    expect((await getFriendsPage(db, andi.id)).friends).toHaveLength(1);
    expect((await getFriendsPage(db, andi.id)).friends[0]).toMatchObject({
      debtTotal: 0,
      receivableTotal: 0,
      netBalance: 0,
    });
    // Data pengguna lain tidak tersentuh.
    expect(await balanceOf(db, "budi-tunai")).toBe(1_000_000);
  });

  test("memutus tautan hutang/piutang teman (pending, unpaid, settled) tanpa menghapus catatan teman", async () => {
    await addFriendship(db, andi, budi);
    // 1. Piutang Budi ke Andi (PENDING_CONFIRMATION -> harus jadi UNPAID satu arah di sisi Budi)
    const [pendingReceivable] = await createTransactions(db, budi, [
      {
        type: "RECEIVABLE",
        amount: 75_000,
        description: "Talangan makan",
        walletId: "budi-tunai",
        counterpartyUserId: andi.id,
      },
    ]);
    await settleTransaction(
      db,
      andi.id,
      pendingReceivable.linkedTransactionId ?? "",
      {
        action: "MARK_PAID",
        walletId: "andi-tunai",
      }
    );
    // 2. Hutang Andi ke Budi yang sudah SETTLED (harus tetap SETTLED di sisi Budi)
    const [settledLoan] = await createTransactions(db, budi, [
      {
        type: "RECEIVABLE",
        amount: 30_000,
        description: "Kopi lama",
        walletId: "budi-tunai",
        counterpartyUserId: andi.id,
      },
    ]);
    await settleTransaction(
      db,
      andi.id,
      settledLoan.linkedTransactionId ?? "",
      {
        action: "MARK_PAID",
        walletId: "andi-tunai",
      }
    );
    await settleTransaction(db, budi.id, settledLoan.id, {
      action: "CONFIRM",
      walletId: "budi-bank",
    });

    const budiTunaiBefore = await balanceOf(db, "budi-tunai");
    const budiBankBefore = await balanceOf(db, "budi-bank");

    await resetUserAccount(db, andi.id);

    expect(await txCountFor(andi.id)).toBe(0);
    expect(await txCountFor(budi.id)).toBe(2);
    expect(await balanceOf(db, "budi-tunai")).toBe(budiTunaiBefore);
    expect(await balanceOf(db, "budi-bank")).toBe(budiBankBefore);

    const pendingAfter = await db
      .prepare(
        `SELECT "debtStatus", "counterpartyUserId", "linkedTransactionId", "counterpartyName", "settlementWalletId", "settlementProofKey"
         FROM "Transaction" WHERE "id" = ?`
      )
      .bind(pendingReceivable.id)
      .first<Record<string, unknown>>();
    expect(pendingAfter).toEqual({
      debtStatus: "UNPAID",
      counterpartyUserId: null,
      linkedTransactionId: null,
      counterpartyName: "Andi",
      settlementWalletId: null,
      settlementProofKey: null,
    });

    const settledAfter = await db
      .prepare(
        `SELECT "debtStatus", "counterpartyUserId", "linkedTransactionId", "counterpartyName", "settlementWalletId"
         FROM "Transaction" WHERE "id" = ?`
      )
      .bind(settledLoan.id)
      .first<Record<string, unknown>>();
    expect(settledAfter).toEqual({
      debtStatus: "SETTLED",
      counterpartyUserId: null,
      linkedTransactionId: null,
      counterpartyName: "Andi",
      settlementWalletId: "budi-bank",
    });

    // Budi kini bisa melunasi piutang yang tersisa secara eksternal (satu arah).
    const settledExternally = await settleTransaction(
      db,
      budi.id,
      pendingReceivable.id,
      {
        action: "SETTLE_EXTERNAL",
        walletId: "budi-tunai",
      }
    );
    expect(settledExternally.transaction.debtStatus).toBe("SETTLED");
  });

  test("keluar dari Ruang Pasangan aktif, melepas dompet bersama, dan membersihkan EACH_PAYS", async () => {
    const spaceId = await addCouple(db, andi, sari);
    await db.batch([
      insertRows(db, "Wallet", [
        {
          id: "andi-shared",
          userId: andi.id,
          coupleSpaceId: spaceId,
          name: "Dompet Andi Bersama",
          type: "SHARED",
          balance: 400_000,
          isSharedWithPartner: 1,
          createdAt: NOW,
          updatedAt: NOW,
        },
        {
          id: "sari-shared",
          userId: sari.id,
          coupleSpaceId: spaceId,
          name: "Dompet Sari Bersama",
          type: "SHARED",
          balance: 300_000,
          isSharedWithPartner: 1,
          createdAt: NOW,
          updatedAt: NOW,
        },
      ]),
    ]);
    await updateWallet(db, andi.id, "andi-bank", { isSharedWithPartner: true });
    await updateWallet(db, sari.id, "sari-bank", { isSharedWithPartner: true });

    // Patungan dari Andi ke Sari (menghasilkan child RECEIVABLE milik Andi dan DEBT milik Sari).
    await createTransactions(db, andi, [
      {
        type: "EXPENSE",
        amount: 100_000,
        description: "Makan berdua",
        walletId: "andi-shared",
        splitMode: "EQUAL",
      },
    ]);
    // EACH_PAYS dicatat Sari dengan partnerWalletId menunjuk dompet milik Andi.
    const [eachPays] = await createTransactions(db, sari, [
      {
        type: "EXPENSE",
        amount: 80_000,
        description: "Belanja dapur",
        walletId: "sari-shared",
        splitMode: "EACH_PAYS",
        partnerWalletId: "andi-tunai",
      },
    ]);
    // Baris mentah milik Sari dengan settlementWalletId menunjuk dompet Andi.
    await insertRaw(db, {
      id: "sari-settled-ref-andi-wallet",
      userId: sari.id,
      type: "DEBT",
      amount: 20_000,
      description: "Lunas dari dompet bersama Andi",
      debtStatus: "SETTLED",
      settlementWalletId: "andi-shared",
      counterpartyUserId: andi.id,
      counterpartyName: "",
    });

    const sariSharedBefore = await balanceOf(db, "sari-shared");
    const sariBankBefore = await balanceOf(db, "sari-bank");

    const result = await resetUserAccount(db, andi.id);
    expect(result.unlinkedSpaceName).toBe("Ruang Kita");

    // Ruang Pasangan sudah dibubarkan tanpa arsip.
    expect(await getCouplePage(db, sari.id, null)).toBeNull();
    expect(await getCouplePage(db, andi.id, null)).toBeNull();
    expect(
      await db
        .prepare(`SELECT COUNT(*) AS "n" FROM "CoupleSpace" WHERE "id" = ?`)
        .bind(spaceId)
        .first<{ n: number }>()
    ).toEqual({ n: 0 });
    expect(
      await db
        .prepare(
          `SELECT COUNT(*) AS "n" FROM "CoupleMember" WHERE "coupleSpaceId" = ?`
        )
        .bind(spaceId)
        .first<{ n: number }>()
    ).toEqual({ n: 0 });

    // Dompet Sari diubah kembali ke pribadi dengan saldo tetap utuh.
    const sariSharedWallet = await db
      .prepare(
        `SELECT "type", "balance", "coupleSpaceId", "isSharedWithPartner" FROM "Wallet" WHERE "id" = 'sari-shared'`
      )
      .first<Record<string, unknown>>();
    expect(sariSharedWallet).toEqual({
      type: "CASH",
      balance: sariSharedBefore,
      coupleSpaceId: null,
      isSharedWithPartner: 0,
    });
    const sariBankWallet = await db
      .prepare(
        `SELECT "balance", "isSharedWithPartner" FROM "Wallet" WHERE "id" = 'sari-bank'`
      )
      .first<Record<string, unknown>>();
    expect(sariBankWallet).toEqual({
      balance: sariBankBefore,
      isSharedWithPartner: 0,
    });

    // Referensi dompet dan user Andi di catatan Sari sudah bersih tanpa menghapus catatan Sari.
    const eachPaysAfter = await db
      .prepare(
        `SELECT "coupleSpaceId", "isCoupleShared", "counterpartyUserId", "partnerWalletId", "counterpartyName"
         FROM "Transaction" WHERE "id" = ?`
      )
      .bind(eachPays.id)
      .first<Record<string, unknown>>();
    expect(eachPaysAfter).toEqual({
      coupleSpaceId: null,
      isCoupleShared: 0,
      counterpartyUserId: null,
      partnerWalletId: null,
      counterpartyName: "Andi",
    });

    const settledRefAfter = await db
      .prepare(
        `SELECT "debtStatus", "settlementWalletId", "counterpartyUserId", "counterpartyName"
         FROM "Transaction" WHERE "id" = 'sari-settled-ref-andi-wallet'`
      )
      .first<Record<string, unknown>>();
    expect(settledRefAfter).toEqual({
      debtStatus: "SETTLED",
      settlementWalletId: null,
      counterpartyUserId: null,
      counterpartyName: "Andi",
    });

    // Daftar transaksi Andi benar-benar kosong (tidak ada sisa EACH_PAYS milik Sari).
    const andiList = await listTransactions(db, andi.id, new URLSearchParams());
    expect(andiList.transactions).toHaveLength(0);
    // Sari tetap melihat catatan hutang Patungan sebagai UNPAID satu arah.
    const sariList = await listTransactions(db, sari.id, new URLSearchParams());
    const patunganDebt = sariList.transactions.find(
      (tx) => tx.description === "Patungan: Makan berdua"
    );
    expect(patunganDebt).toMatchObject({
      type: "DEBT",
      amount: 50_000,
      debtStatus: "UNPAID",
      counterpartyUserId: null,
      linkedTransactionId: null,
      counterpartyName: "Andi",
    });
  });

  test("urutan batch aman terhadap foreign key dan tahan konflik Ruang Pasangan bersamaan", async () => {
    await addCouple(db, andi, sari);
    const executedSql: string[] = [];
    const originalPrepare = db.prepare.bind(db);
    const spyDb = {
      ...db,
      prepare: (sql: string) => {
        const stmt = originalPrepare(sql);
        const origBind = stmt.bind.bind(stmt);
        return {
          ...stmt,
          bind: (...values: unknown[]) => {
            const bound = origBind(...values);
            executedSql.push(sql);
            return bound;
          },
        };
      },
    } as unknown as D1Database;

    const realBatch = db.batch.bind(db);
    let injected = false;
    spyDb.batch = (statements: D1PreparedStatement[]) => {
      // Pada batch tulis pertama (bukan baca awal), simulasikan konflik sekali.
      if (!injected && statements.length > 5) {
        injected = true;
        return Promise.reject(new Error("malformed JSON"));
      }
      return realBatch(statements);
    };

    const result = await resetUserAccount(spyDb, andi.id);
    expect(injected).toBe(true);
    expect(result.unlinkedSpaceName).toBe("Ruang Kita");

    // Periksa urutan statement dari batch tulis terakhir.
    const idx = (snippet: string) =>
      executedSql.findLastIndex((sql) => sql.includes(snippet));
    const unlinkSpace = idx(`DELETE FROM "CoupleSpace"`);
    const unlinkOtherTx = idx(`WHERE "userId" <> ?1`);
    const delTx = idx(`DELETE FROM "Transaction" WHERE "userId" = ?1`);
    const delBudget = idx(`DELETE FROM "Budget" WHERE "userId" = ?1`);
    const delRecurring = idx(
      `DELETE FROM "RecurringTransaction" WHERE "userId" = ?1`
    );
    const delCategory = idx(`DELETE FROM "Category" WHERE "userId" = ?1`);
    const delWallet = idx(`DELETE FROM "Wallet" WHERE "userId" = ?1`);
    const insertWallet = idx(`INSERT INTO "Wallet"`);
    const insertCategory = idx(`INSERT INTO "Category"`);

    expect(unlinkSpace).toBeGreaterThan(-1);
    expect(unlinkSpace).toBeLessThan(delTx);
    expect(unlinkOtherTx).toBeLessThan(delTx);
    expect(delTx).toBeLessThan(delCategory);
    expect(delBudget).toBeLessThan(delCategory);
    expect(delRecurring).toBeLessThan(delCategory);
    expect(delTx).toBeLessThan(delWallet);
    expect(delRecurring).toBeLessThan(delWallet);
    expect(delCategory).toBeLessThan(insertWallet);
    expect(delWallet).toBeLessThan(insertWallet);
    expect(insertWallet).toBeLessThan(insertCategory);
  });
});
