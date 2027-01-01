import { beforeEach, describe, expect, test } from "bun:test";
import { categoriesQuery } from "../categories";
import {
  createCoupleSpace,
  getCouplePage,
  joinCoupleSpace,
  leaveCoupleSpace,
} from "../couple";
import { readAll } from "../d1";
import { seedNewUser } from "../defaults";
import {
  answerFriendRequest,
  getFriendsPage,
  lookupFriend,
  removeFriendship,
  requestFriend,
} from "../friends";
import { createTransactions } from "../transactions/create";
import {
  archivedWalletsQuery,
  createWallet,
  removeWallet,
  updateWallet,
  visibleWalletsQuery,
} from "../wallets";
import type { TestUser } from "./test-db";
import { addCouple, addUser, balanceOf, createTestDb } from "./test-db";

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

const wallet = {
  name: "Dompet baru",
  type: "CASH" as const,
  balance: 0,
};

describe("akun baru", () => {
  test("diisi dompet dan kategori awal sekali saja walau dijalankan ulang", async () => {
    await db.batch([
      db.prepare(`DELETE FROM "Wallet" WHERE "userId" = 'budi'`),
      db.prepare(`UPDATE "user" SET "friendCode" = NULL WHERE "id" = 'budi'`),
    ]);
    await seedNewUser(db, "budi");
    await seedNewUser(db, "budi");
    const { categories, wallets } = await readAll(db, {
      categories: categoriesQuery(db, "budi"),
      wallets: visibleWalletsQuery(db, "budi"),
    });
    expect(wallets).toMatchObject([{ name: "Tunai", balance: 0 }]);
    expect(categories.filter(({ isDefault }) => isDefault)).toHaveLength(11);
    expect((await getFriendsPage(db, "budi")).myFriendCode).toHaveLength(8);
  });
});

describe("teman", () => {
  test("dua orang yang saling menambahkan langsung berteman, tidak menjadi dua permintaan", async () => {
    await Promise.all([
      requestFriend(db, "andi", "kodesari"),
      requestFriend(db, "sari", "kodeandi"),
    ]).catch(() => null);
    const count = await db
      .prepare(`SELECT COUNT(*) AS "total" FROM "Friendship"`)
      .first<{ total: number }>();
    expect(count?.total).toBe(1);
  });

  test("hanya penerima yang bisa menerima, dan orang ketiga tidak bisa apa-apa", async () => {
    const { friendship } = await requestFriend(db, "andi", "KODESARI");
    expect(friendship.status).toBe("PENDING");
    expect((await lookupFriend(db, "sari", "KODEANDI")).relation).toBe(
      "PENDING_IN"
    );
    await expect(
      answerFriendRequest(db, "andi", friendship.id, "ACCEPT")
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      answerFriendRequest(db, "budi", friendship.id, "ACCEPT")
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      removeFriendship(db, "budi", friendship.id)
    ).rejects.toMatchObject({ status: 404 });
    const accepted = await answerFriendRequest(
      db,
      "sari",
      friendship.id,
      "ACCEPT"
    );
    expect(accepted?.status).toBe("ACCEPTED");
    await expect(requestFriend(db, "sari", "KODEANDI")).rejects.toMatchObject({
      status: 409,
    });
  });

  test("hutang piutang dijumlahkan per teman", async () => {
    await requestFriend(db, "andi", "KODESARI");
    await requestFriend(db, "sari", "KODEANDI");
    await createTransactions(db, andi, [
      {
        type: "RECEIVABLE",
        amount: 150_000,
        description: "a",
        walletId: "andi-tunai",
        counterpartyUserId: "sari",
      },
      {
        type: "DEBT",
        amount: 50_000,
        description: "b",
        counterpartyUserId: "sari",
      },
      {
        type: "DEBT",
        amount: 9000,
        description: "c",
        counterpartyName: "Luar",
      },
    ]);
    const page = await getFriendsPage(db, "andi");
    expect(page.friends[0]).toMatchObject({
      debtTotal: 50_000,
      receivableTotal: 150_000,
      netBalance: 100_000,
    });
    expect(page.unsettledDebts).toHaveLength(2);
    expect((await getFriendsPage(db, "sari")).friends[0].netBalance).toBe(
      -100_000
    );
  });
});

describe("Ruang Pasangan", () => {
  test("hanya dua orang yang bisa masuk walau bersamaan", async () => {
    const { defaultWallet, space } = await createCoupleSpace(
      db,
      "andi",
      "Ruang"
    );
    expect(defaultWallet?.type).toBe("SHARED");
    const code = space?.inviteCode ?? "";
    const joined = await Promise.allSettled([
      joinCoupleSpace(db, "sari", code),
      joinCoupleSpace(db, "budi", code),
    ]);
    expect(joined.filter((item) => item.status === "fulfilled")).toHaveLength(
      1
    );
    await expect(createCoupleSpace(db, "andi", "Lagi")).rejects.toMatchObject({
      status: 409,
    });
  });

  test("ringkasan menghitung pengeluaran bersama sekali dan saldo tidak berubah saat bubar", async () => {
    await addCouple(db, andi, sari);
    await updateWallet(db, "andi", "andi-bank", { isSharedWithPartner: true });
    await createTransactions(db, andi, [
      {
        type: "EXPENSE",
        amount: 100_000,
        description: "a",
        walletId: "andi-tunai",
        splitMode: "EQUAL",
      },
      {
        type: "EXPENSE",
        amount: 40_000,
        description: "b",
        walletId: "andi-tunai",
        splitMode: "EACH_PAYS",
      },
    ]);
    const page = await getCouplePage(db, "sari", null);
    expect(page).toMatchObject({
      netDebtText: "Sari berhutang Rp 50.000 ke Andi",
      summary: { totalSharedExpense: 140_000, totalSharedBalance: 500_000 },
    });
    expect(page?.unsettledObligations).toHaveLength(1);

    await leaveCoupleSpace(db, "sari");
    expect(await getCouplePage(db, "andi", null)).toBeNull();
    expect(await balanceOf(db, "andi-tunai")).toBe(880_000);
    expect(await balanceOf(db, "andi-bank")).toBe(500_000);
  });
});

describe("dompet", () => {
  test("pasangan bisa melihat dompet yang dibagikan tetapi tidak mengubahnya", async () => {
    await addCouple(db, andi, sari);
    await expect(
      updateWallet(db, "sari", "andi-bank", { balance: 1 })
    ).rejects.toMatchObject({ status: 404 });
    await updateWallet(db, "andi", "andi-bank", { isSharedWithPartner: true });
    await expect(
      updateWallet(db, "sari", "andi-bank", { balance: 1 })
    ).rejects.toMatchObject({ status: 403 });
    await expect(removeWallet(db, "sari", "andi-bank")).rejects.toMatchObject({
      status: 403,
    });
  });

  test("dompet yang berhenti menjadi Dompet Bersama tidak lagi terikat ruang", async () => {
    await addCouple(db, andi, sari);
    const shared = await createWallet(db, "andi", {
      ...wallet,
      type: "SHARED",
    });
    expect(shared).toMatchObject({
      coupleSpaceId: "ruang",
      isSharedWithPartner: true,
      icon: "shared",
    });
    expect(
      await updateWallet(db, "andi", shared.id, { type: "BANK" })
    ).toMatchObject({ coupleSpaceId: null, isSharedWithPartner: false });
    await expect(
      updateWallet(db, "sari", shared.id, { balance: 1 })
    ).rejects.toMatchObject({ status: 404 });
  });

  test("dompet berisi catatan diarsipkan, dompet kosong dihapus", async () => {
    await createTransactions(db, budi, [
      { type: "INCOME", amount: 1, description: "a", walletId: "budi-tunai" },
    ]);
    expect(await removeWallet(db, "budi", "budi-tunai")).toMatchObject({
      isArchived: true,
    });
    expect(await removeWallet(db, "budi", "budi-bank")).toBeNull();
    expect(await balanceOf(db, "budi-bank")).toBeUndefined();
  });

  test("dompet terarsip bisa ditemukan dan dipakai lagi oleh pemiliknya", async () => {
    await addCouple(db, andi, sari);
    const ids = async (userId: string) => {
      const { active, archived } = await readAll(db, {
        active: visibleWalletsQuery(db, userId),
        archived: archivedWalletsQuery(db, userId),
      });
      return {
        active: active.map(({ id }) => id).toSorted(),
        archived: archived.map(({ id }) => id),
      };
    };
    await updateWallet(db, "andi", "andi-bank", {
      isArchived: true,
      isSharedWithPartner: true,
    });
    expect(await ids("andi")).toEqual({
      active: ["andi-tunai"],
      archived: ["andi-bank"],
    });
    expect((await ids("sari")).archived).toEqual([]);

    await updateWallet(db, "andi", "andi-bank", { isArchived: false });
    expect(await ids("andi")).toEqual({
      active: ["andi-bank", "andi-tunai"],
      archived: [],
    });
  });

  test("ikon milik orang lain ditolak", async () => {
    const icon = "img:wallets/sari/ikon.png";
    await expect(
      createWallet(db, "andi", { ...wallet, icon })
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      updateWallet(db, "andi", "andi-bank", { icon })
    ).rejects.toMatchObject({ status: 403 });
  });
});
