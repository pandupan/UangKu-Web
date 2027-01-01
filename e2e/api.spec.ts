import type { TestUser } from "./helpers";
import { createUser, expect, test } from "./helpers";

interface Transaction {
  amount: number;
  debtStatus: string | null;
  description: string;
  id: string;
  type: string;
}

interface Totals {
  count: number;
  expense: number;
  income: number;
}

interface TransactionPage {
  nextCursor: string | null;
  totals?: Totals;
  transactions: Transaction[];
}

interface Deleted {
  undoSnapshot: unknown[];
}

const PARALLEL = 5;

// API tidak bergantung pada ukuran layar, jadi cukup diuji di satu proyek.
test.skip(({ viewport }) => (viewport?.width ?? 0) < 600);

const addWallet = async (user: TestUser, name: string, balance: number) => {
  const { wallet } = await user.api<{ wallet: { id: string } }>(
    "POST",
    "/api/wallets",
    { name, balance, type: "BANK" }
  );
  return wallet.id;
};

const record = async (user: TestUser, body: object) => {
  const { transactions } = await user.api<{ transactions: Transaction[] }>(
    "POST",
    "/api/transactions",
    { description: "Tes API", ...body }
  );
  return transactions[0].id;
};

const edit = (user: TestUser, id: string, changes: object) =>
  user.api("PATCH", `/api/transactions/${id}`, changes);

const remove = (user: TestUser, id: string) =>
  user.api<Deleted>("DELETE", `/api/transactions/${id}`);

const undo = (user: TestUser, { undoSnapshot }: Deleted) =>
  user.api("POST", "/api/transactions/restore", { snapshot: undoSnapshot });

const settle = (
  user: TestUser,
  id: string,
  body: { action: string; walletId?: string },
  status = 200
) => user.api("POST", `/api/transactions/${id}/settle`, body, status);

const list = (user: TestUser, query = "") =>
  user.api<TransactionPage>("GET", `/api/transactions?${query}`);

const findOpen = async (user: TestUser, type: "DEBT" | "RECEIVABLE") =>
  (await list(user, `type=${type}&debtStatus=UNSETTLED`)).transactions[0];

async function expectBalances(
  user: TestUser,
  expected: Record<string, number>
): Promise<void> {
  const { wallets } = await user.api<{
    wallets: { balance: number; id: string }[];
  }>("GET", "/api/wallets");
  const actual = wallets
    .filter(({ id }) => id in expected)
    .map(({ balance, id }) => [id, balance]);
  expect(Object.fromEntries(actual)).toEqual(expected);
}

/** Mengirim permintaan yang sama bersamaan, lalu menghitung berapa yang berhasil. */
async function countSuccess(
  user: TestUser,
  method: string,
  path: string,
  data?: object
): Promise<number> {
  const { request } = user.page.context();
  const responses = await Promise.all(
    Array.from({ length: PARALLEL }, () =>
      request.fetch(path, { method, data })
    )
  );
  for (const response of responses) {
    expect(response.status()).toBeLessThan(500);
  }
  return responses.filter((response) => response.ok()).length;
}

async function makeCouple(first: TestUser, second: TestUser): Promise<void> {
  const { space } = await first.api<{ space: { inviteCode: string } }>(
    "POST",
    "/api/couple",
    { name: "Ruang Kita" },
    201
  );
  await second.api("POST", "/api/couple/join", {
    inviteCode: space.inviteCode,
  });
}

/** Berteman lewat Kode Teman dan mengembalikan id teman tersebut. */
async function makeFriends(first: TestUser, second: TestUser): Promise<string> {
  const { user } = await second.api<{
    user: { friendCode: string; id: string };
  }>("GET", "/api/profile");
  const { friendship } = await first.api<{ friendship: { id: string } }>(
    "POST",
    "/api/friends/request",
    { friendCode: user.friendCode },
    201
  );
  await second.api("PATCH", `/api/friends/${friendship.id}`, {
    action: "ACCEPT",
  });
  return user.id;
}

test("pemasukan, pengeluaran, dan transfer: catat, ubah, hapus, batalkan", async ({
  user,
}) => {
  const bank = await addWallet(user, "Bank", 1_000_000);
  const cash = await addWallet(user, "Kas", 200_000);
  const expectMoney = (bankBalance: number, cashBalance: number) =>
    expectBalances(user, { [bank]: bankBalance, [cash]: cashBalance });

  const income = await record(user, {
    type: "INCOME",
    amount: 500_000,
    walletId: bank,
  });
  await expectMoney(1_500_000, 200_000);
  const expense = await record(user, {
    type: "EXPENSE",
    amount: 75_000,
    walletId: cash,
  });
  await expectMoney(1_500_000, 125_000);
  const transfer = await record(user, {
    type: "TRANSFER",
    amount: 300_000,
    walletId: bank,
    targetWalletId: cash,
  });
  await expectMoney(1_200_000, 425_000);

  await edit(user, income, { amount: 400_000 });
  await expectMoney(1_100_000, 425_000);
  await edit(user, expense, { walletId: bank });
  await expectMoney(1_025_000, 500_000);
  await edit(user, transfer, { walletId: cash, targetWalletId: bank });
  await expectMoney(1_625_000, -100_000);
  await edit(user, transfer, {
    amount: 300_000,
    walletId: bank,
    targetWalletId: cash,
  });
  await expectMoney(1_025_000, 500_000);

  expect((await list(user)).totals).toEqual({
    income: 400_000,
    expense: 75_000,
    count: 3,
  });

  const removed = await remove(user, transfer);
  await expectMoney(1_325_000, 200_000);
  await undo(user, removed);
  await expectMoney(1_025_000, 500_000);
  await remove(user, transfer);
  await remove(user, expense);
  await remove(user, income);
  await expectMoney(1_000_000, 200_000);
});

test("hutang dan piutang di luar aplikasi: lunas satu arah", async ({
  user,
}) => {
  const bank = await addWallet(user, "Bank", 1_000_000);
  const receivable = await record(user, {
    type: "RECEIVABLE",
    amount: 100_000,
    walletId: bank,
    counterpartyName: "Budi",
  });
  await expectBalances(user, { [bank]: 900_000 });
  const debt = await record(user, {
    type: "DEBT",
    amount: 40_000,
    counterpartyName: "Budi",
  });
  await expectBalances(user, { [bank]: 900_000 });

  const pay = { action: "SETTLE_EXTERNAL", walletId: bank };
  await settle(user, receivable, pay);
  await expectBalances(user, { [bank]: 1_000_000 });
  await settle(user, debt, pay);
  await expectBalances(user, { [bank]: 960_000 });
  await settle(user, debt, pay, 400);
  await user.api("PATCH", `/api/transactions/${debt}`, { amount: 1 }, 400);

  const removed = await remove(user, debt);
  await expectBalances(user, { [bank]: 1_000_000 });
  await undo(user, removed);
  await expectBalances(user, { [bank]: 960_000 });
  await remove(user, receivable);
  await expectBalances(user, { [bank]: 960_000 });
});

test("pasangan: Patungan, bayar masing-masing, konfirmasi, tolak, lalu bubar", async ({
  baseURL,
  browser,
  user,
}) => {
  const partner = await createUser(browser, baseURL ?? "", "Raka");
  await makeCouple(user, partner);
  const mine = await addWallet(user, "Bank", 1_000_000);
  const theirs = await addWallet(partner, "Bank", 1_000_000);
  const expectMoney = async (myBalance: number, theirBalance: number) => {
    await expectBalances(user, { [mine]: myBalance });
    await expectBalances(partner, { [theirs]: theirBalance });
  };

  const split = await record(user, {
    type: "EXPENSE",
    amount: 100_000,
    walletId: mine,
    splitMode: "EQUAL",
  });
  await expectMoney(900_000, 1_000_000);
  expect(await findOpen(partner, "DEBT")).toMatchObject({ amount: 50_000 });
  await edit(user, split, { amount: 60_000 });
  await expectMoney(940_000, 1_000_000);

  const debt = await findOpen(partner, "DEBT");
  const receivable = await findOpen(user, "RECEIVABLE");
  expect(debt.amount).toBe(30_000);
  await settle(partner, debt.id, { action: "MARK_PAID", walletId: theirs });
  await expectMoney(940_000, 1_000_000);
  await settle(user, receivable.id, { action: "REJECT" });
  await expectMoney(940_000, 1_000_000);
  await settle(partner, debt.id, { action: "MARK_PAID", walletId: theirs });
  await settle(partner, debt.id, { action: "CONFIRM", walletId: theirs }, 403);
  await settle(user, receivable.id, { action: "CONFIRM", walletId: mine });
  await expectMoney(970_000, 970_000);

  const removed = await remove(user, split);
  await expectMoney(1_000_000, 1_000_000);
  await undo(user, removed);
  await expectMoney(970_000, 970_000);

  const each = await record(user, {
    type: "EXPENSE",
    amount: 50_001,
    walletId: mine,
    partnerWalletId: theirs,
    splitMode: "EACH_PAYS",
  });
  await expectMoney(970_000 - 25_001, 970_000 - 25_000);
  await edit(user, each, {
    payerShareAmount: 10_001,
    partnerShareAmount: 40_000,
  });
  await expectMoney(970_000 - 10_001, 970_000 - 40_000);
  const removedEach = await remove(user, each);
  await expectMoney(970_000, 970_000);
  await undo(user, removedEach);
  await expectMoney(959_999, 930_000);
  expect((await list(partner)).totals).toMatchObject({ expense: 40_000 });

  await record(user, {
    type: "EXPENSE",
    amount: 20_000,
    walletId: mine,
    splitMode: "EQUAL",
  });
  await partner.api("POST", "/api/couple/leave");
  await expectMoney(939_999, 930_000);
  // Sisa hutang menjadi catatan satu arah di masing-masing akun.
  const leftover = await findOpen(partner, "DEBT");
  await settle(partner, leftover.id, {
    action: "SETTLE_EXTERNAL",
    walletId: theirs,
  });
  await expectMoney(939_999, 920_000);
});

test("pinjaman teman tercatat di kedua akun dan lunas lewat konfirmasi", async ({
  baseURL,
  browser,
  user,
}) => {
  const friend = await createUser(browser, baseURL ?? "", "Tono");
  const friendId = await makeFriends(user, friend);
  const mine = await addWallet(user, "Bank", 1_000_000);
  const theirs = await addWallet(friend, "Bank", 0);

  await record(user, {
    type: "RECEIVABLE",
    amount: 200_000,
    walletId: mine,
    counterpartyUserId: friendId,
  });
  await expectBalances(user, { [mine]: 800_000 });
  const { friends } = await friend.api<{ friends: { netBalance: number }[] }>(
    "GET",
    "/api/friends"
  );
  expect(friends[0].netBalance).toBe(-200_000);

  const debt = await findOpen(friend, "DEBT");
  await settle(friend, debt.id, { action: "MARK_PAID", walletId: theirs });
  const receivable = await findOpen(user, "RECEIVABLE");
  const confirmed = await countSuccess(
    user,
    "POST",
    `/api/transactions/${receivable.id}/settle`,
    { action: "CONFIRM", walletId: mine }
  );
  expect(confirmed).toBe(1);
  await expectBalances(user, { [mine]: 1_000_000 });
  await expectBalances(friend, { [theirs]: -200_000 });
});

test("permintaan ganda bersamaan tidak menggandakan uang", async ({ user }) => {
  const bank = await addWallet(user, "Bank", 1_000_000);
  const debt = await record(user, {
    type: "DEBT",
    amount: 100_000,
    counterpartyName: "Budi",
  });
  expect(
    await countSuccess(user, "POST", `/api/transactions/${debt}/settle`, {
      action: "SETTLE_EXTERNAL",
      walletId: bank,
    })
  ).toBe(1);
  await expectBalances(user, { [bank]: 900_000 });

  const expense = await record(user, {
    type: "EXPENSE",
    amount: 50_000,
    walletId: bank,
  });
  const removed = await remove(user, expense);
  await countSuccess(user, "POST", "/api/transactions/restore", {
    snapshot: removed.undoSnapshot,
  });
  await expectBalances(user, { [bank]: 850_000 });
  await countSuccess(user, "PATCH", `/api/transactions/${expense}`, {
    amount: 70_000,
  });
  await expectBalances(user, { [bank]: 830_000 });
  expect(
    await countSuccess(user, "DELETE", `/api/transactions/${expense}`)
  ).toBe(1);
  await expectBalances(user, { [bank]: 900_000 });
});

test("dompet terpakai diarsipkan, terlihat di arsip, lalu dipakai lagi", async ({
  user,
}) => {
  const bank = await addWallet(user, "Bank", 1_000_000);
  await record(user, { type: "EXPENSE", amount: 1000, walletId: bank });
  const readIds = async () => {
    const { archivedWallets, wallets } = await user.api<{
      archivedWallets: { id: string }[];
      wallets: { id: string }[];
    }>("GET", "/api/wallets");
    return {
      archived: archivedWallets.map(({ id }) => id),
      isActive: wallets.some(({ id }) => id === bank),
    };
  };
  await user.api("DELETE", `/api/wallets/${bank}`);
  expect(await readIds()).toEqual({ archived: [bank], isActive: false });
  await user.api("PATCH", `/api/wallets/${bank}`, { isArchived: false });
  expect(await readIds()).toEqual({ archived: [], isActive: true });
  await expectBalances(user, { [bank]: 999_000 });
});

test("satu transaksi gagal membatalkan seluruh kiriman", async ({ user }) => {
  const bank = await addWallet(user, "Bank", 1_000_000);
  const item = {
    type: "EXPENSE",
    amount: 1000,
    description: "Kopi",
    walletId: bank,
  };
  await user.api(
    "POST",
    "/api/transactions",
    { items: [item, item, { ...item, walletId: "tidak-ada" }] },
    404
  );
  await expectBalances(user, { [bank]: 1_000_000 });
  expect((await list(user)).totals?.count).toBe(0);
});

test("transaksi rutin yang jatuh tempo dicatat sekali", async ({ user }) => {
  const bank = await addWallet(user, "Bank", 1_000_000);
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
  }).format(new Date());
  const { item } = await user.api<{ item: { id: string } }>(
    "POST",
    "/api/recurring",
    {
      type: "EXPENSE",
      amount: 150_000,
      description: "Internet",
      walletId: bank,
      frequency: "MONTHLY",
      startDate: today,
    },
    201
  );
  expect(await countSuccess(user, "GET", "/api/dashboard")).toBe(PARALLEL);
  await expectBalances(user, { [bank]: 850_000 });

  const { items } = await user.api<{
    items: { lastRunDate: string; nextRunDate: string }[];
  }>("GET", "/api/recurring");
  expect(items[0].lastRunDate).toBe(today);
  expect(items[0].nextRunDate > today).toBe(true);
  await user.api("PATCH", `/api/recurring/${item.id}`, { isActive: false });
  await user.api("DELETE", `/api/recurring/${item.id}`);
  await user.api("DELETE", `/api/recurring/${item.id}`, undefined, 404);
});

test("anggaran sama antara dashboard dan halaman anggaran", async ({
  baseURL,
  browser,
  user,
}) => {
  const partner = await createUser(browser, baseURL ?? "", "Raka");
  await makeCouple(user, partner);
  const bank = await addWallet(user, "Bank", 1_000_000);
  const { categories } = await user.api<{ categories: { id: string }[] }>(
    "GET",
    "/api/categories?kind=EXPENSE"
  );
  const categoryId = categories[0].id;
  await user.api(
    "POST",
    "/api/budgets",
    { categoryId, month: "2026-05", limitAmount: 100_000 },
    201
  );
  const spend = (amount: number, changes: object) =>
    record(user, {
      type: "EXPENSE",
      amount,
      walletId: bank,
      categoryId,
      ...changes,
    });
  await spend(10_000, { date: "2026-05-01" });
  await spend(20_000, { date: "2026-05-31" });
  await spend(40_000, { date: "2026-05-15", splitMode: "EACH_PAYS" });
  await spend(99_000, { date: "2026-04-30" });
  await spend(99_000, { date: "2026-06-01" });

  const { budgets } = await user.api<{ budgets: { spentAmount: number }[] }>(
    "GET",
    "/api/budgets?month=2026-05"
  );
  const dashboard = await user.api<{
    budgets: unknown;
    cashflow: { totalExpense: number };
  }>("GET", "/api/dashboard?month=2026-05");
  expect(budgets[0].spentAmount).toBe(50_000);
  expect(dashboard.budgets).toEqual(budgets);
  expect(dashboard.cashflow.totalExpense).toBe(50_000);
});

test("daftar berhalaman dan pencarian menemukan catatan lama", async ({
  user,
}) => {
  const bank = await addWallet(user, "Bank", 1_000_000);
  await record(user, {
    type: "EXPENSE",
    amount: 5000,
    walletId: bank,
    description: "KOPI Lama",
    date: "2024-01-01",
  });
  await user.api("POST", "/api/transactions", {
    items: Array.from({ length: 45 }, (_, index) => ({
      type: "EXPENSE",
      amount: 1000,
      description: `Belanja ${index}`,
      walletId: bank,
      date: "2026-12-05",
    })),
  });

  const seen = new Set<string>();
  let cursor: string | null = "";
  while (cursor !== null) {
    // biome-ignore lint/performance/noAwaitInLoops: tiap halaman butuh kursor dari halaman sebelumnya
    const page: TransactionPage = await list(
      user,
      `limit=20${cursor && `&cursor=${encodeURIComponent(cursor)}`}`
    );
    expect(page.totals).toEqual(
      cursor ? undefined : { income: 0, expense: 50_000, count: 46 }
    );
    for (const { id } of page.transactions) {
      seen.add(id);
    }
    cursor = page.nextCursor;
  }
  expect(seen.size).toBe(46);

  const found = await list(user, "limit=20&search=kopi");
  expect(found.transactions[0].description).toBe("KOPI Lama");
  expect(found.totals?.count).toBe(1);
});

test("ekspor CSV, JSON, dan PDF", async ({ user }) => {
  const bank = await addWallet(user, "Bank", 1_000_000);
  await record(user, {
    type: "EXPENSE",
    amount: 25_000,
    walletId: bank,
    description: '=HYPERLINK("http://jahat.example")',
    date: "2026-05-31",
  });
  const download = async (format: string) => {
    const response = await user.page
      .context()
      .request.get(`/api/export?month=2026-05&format=${format}`);
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toBe("private, no-store");
    expect(response.headers()["content-disposition"]).toContain(
      `2026-05.${format}"`
    );
    return response;
  };
  const csv = await (await download("csv")).text();
  expect(csv).toContain(`"'=HYPERLINK(""http://jahat.example"")"`);
  const json = await (await download("json")).json();
  expect(json.summary).toEqual({
    totalIncome: 0,
    totalExpense: 25_000,
    netCashflow: -25_000,
    count: 1,
  });
  const pdf = await (await download("pdf")).body();
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  await user.api("GET", "/api/export?month=2026-13", undefined, 400);
});
