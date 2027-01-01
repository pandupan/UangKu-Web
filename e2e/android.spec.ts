import { dateKey, pair } from "./catatan";
import type { TestUser } from "./helpers";
import { createUser, expect, test } from "./helpers";

/**
 * Aplikasi Android yang sudah terpasang memakai API yang sama dan tidak ikut
 * berubah saat web dirilis. Tes ini mengirim permintaan persis seperti aplikasi
 * versi 1.0.1 dan memeriksa setiap kolom yang dibacanya.
 */
test.skip(({ viewport }) => (viewport?.width ?? 0) < 600);

const TEXT = expect.any(String);
const NUMBER = expect.any(Number);
const LIST = expect.any(Array);
const YES_NO = expect.any(Boolean);
const DATE = expect.stringMatching(/^\d{4}-\d{2}-\d{2}/u);

/** Kolom yang boleh kosong tetap harus ada, karena aplikasi membedakan null dan tidak ada. */
function expectFields(
  item: object,
  filled: Record<string, unknown>,
  nullable: string[]
) {
  expect(item).toMatchObject(filled);
  expect(Object.keys(item)).toEqual(expect.arrayContaining(nullable));
}

const WALLET = {
  balance: NUMBER,
  icon: TEXT,
  id: TEXT,
  isArchived: YES_NO,
  isSharedWithPartner: YES_NO,
  name: TEXT,
  type: TEXT,
  userId: TEXT,
};
const WALLET_NULLABLE = ["coupleSpaceId"];

const TRANSACTION = {
  amount: NUMBER,
  date: DATE,
  description: TEXT,
  id: TEXT,
  isCoupleShared: YES_NO,
  type: TEXT,
  user: { name: TEXT },
  userId: TEXT,
};
const TRANSACTION_NULLABLE = [
  "categoryId",
  "counterpartyName",
  "counterpartyUserId",
  "coupleSpaceId",
  "debtStatus",
  "linkedTransactionId",
  "partnerShareAmount",
  "partnerWalletId",
  "payerShareAmount",
  "receiptKey",
  "settlementProofKey",
  "splitMode",
  "targetWalletId",
  "walletId",
];

/** Isi permintaan dari `buildPayload` milik aplikasi: semua kolom selalu dikirim. */
const payload = (changes: object) => ({
  amount: 25_000,
  categoryId: null,
  counterpartyName: null,
  counterpartyUserId: null,
  coupleSpaceId: null,
  date: dateKey(),
  description: "Dari aplikasi",
  isCoupleShared: false,
  partnerShareAmount: null,
  partnerWalletId: null,
  payerShareAmount: null,
  receiptKey: null,
  splitMode: "NONE",
  targetWalletId: null,
  type: "EXPENSE",
  walletId: null,
  ...changes,
});

const getWallets = async (user: TestUser) =>
  (
    await user.api<{ wallets: { balance: number; id: string }[] }>(
      "GET",
      "/api/wallets"
    )
  ).wallets;

test("Android: dompet, kategori, catatan, anggaran, dan Beranda", async ({
  user,
}) => {
  await user.api("POST", "/api/wallets", {
    balance: 1_000_000,
    color: "#00AED6",
    icon: "gopay",
    isSharedWithPartner: false,
    name: "GoPay",
    type: "EWALLET",
  });
  const listed = await user.api<{
    partnerSharedWallets: unknown[];
    wallets: { id: string; name: string }[];
  }>("GET", "/api/wallets");
  expect(listed).toMatchObject({
    partnerSharedWallets: [],
    wallets: [WALLET, WALLET],
  });
  for (const wallet of listed.wallets) {
    expectFields(wallet, WALLET, WALLET_NULLABLE);
  }
  const gopay = listed.wallets.find(({ name }) => name === "GoPay")?.id;
  const cash = listed.wallets.find(({ name }) => name !== "GoPay")?.id;

  await user.api("POST", "/api/categories", {
    color: "#8B5CF6",
    icon: "tag",
    kind: "EXPENSE",
    name: "Skincare",
  });
  const { categories } = await user.api<{
    categories: { id: string; name: string }[];
  }>("GET", "/api/categories");
  for (const category of categories) {
    expect(category).toMatchObject({
      color: TEXT,
      icon: TEXT,
      id: TEXT,
      isDefault: YES_NO,
      kind: TEXT,
      name: TEXT,
    });
  }
  const categoryId = categories.find(({ name }) => name === "Skincare")?.id;

  await user.api(
    "POST",
    "/api/transactions",
    payload({ categoryId, walletId: gopay })
  );
  await user.api(
    "POST",
    "/api/transactions",
    payload({ targetWalletId: cash, type: "TRANSFER", walletId: gopay })
  );
  // Catat suara mengirim beberapa catatan sekaligus.
  await user.api("POST", "/api/transactions", {
    items: [
      payload({ type: "INCOME", walletId: gopay }),
      payload({ counterpartyName: "Budi", type: "DEBT" }),
    ],
  });
  const month = dateKey().slice(0, 7);
  const { transactions } = await user.api<{
    transactions: { id: string; type: string }[];
  }>("GET", `/api/transactions?month=${month}`);
  expect(transactions).toHaveLength(4);
  for (const transaction of transactions) {
    expectFields(transaction, TRANSACTION, TRANSACTION_NULLABLE);
  }
  const expense = transactions.find(({ type }) => type === "EXPENSE");
  expect(
    await user.api("GET", `/api/transactions/${expense?.id}`)
  ).toMatchObject({
    transaction: {
      ...TRANSACTION,
      category: { color: TEXT, icon: TEXT, id: categoryId, name: "Skincare" },
      wallet: { icon: "gopay", id: gopay, name: "GoPay", type: "EWALLET" },
    },
  });
  await user.api(
    "PATCH",
    `/api/transactions/${expense?.id}`,
    payload({ amount: 30_000, categoryId, walletId: gopay })
  );

  await user.api("POST", "/api/budgets", {
    categoryId,
    limitAmount: 100_000,
    month,
  });
  const budget = {
    category: { color: TEXT, icon: TEXT, name: "Skincare" },
    categoryId,
    id: TEXT,
    limitAmount: 100_000,
    percentage: 30,
    remainingAmount: 70_000,
    spentAmount: 30_000,
    status: "SAFE",
  };
  const { budgets } = await user.api<{ budgets: { id: string }[] }>(
    "GET",
    `/api/budgets?month=${month}`
  );
  expect(budgets).toMatchObject([budget]);
  expect(await user.api("GET", `/api/dashboard?month=${month}`)).toMatchObject({
    budgets: [budget],
    cashflow: {
      netCashflow: -5000,
      totalExpense: 30_000,
      totalIncome: 25_000,
      unpaidDebtTotal: 25_000,
      unpaidReceivableTotal: 0,
    },
    dailyTrend: expect.arrayContaining([
      { date: TEXT, expense: NUMBER, income: NUMBER },
    ]),
    month,
    recentTransactions: [TRANSACTION, TRANSACTION, TRANSACTION, TRANSACTION],
    spendingByCategory: [
      { amount: 30_000, categoryId, color: TEXT, name: "Skincare" },
    ],
    totalPersonalBalance: 995_000,
    user: { email: TEXT, id: TEXT, name: TEXT },
    wallets: [WALLET, WALLET],
  });

  const debt = transactions.find(({ type }) => type === "DEBT");
  await user.api("POST", `/api/transactions/${debt?.id}/settle`, {
    action: "SETTLE_EXTERNAL",
    proofKey: null,
    walletId: gopay,
  });
  await user.api("DELETE", `/api/transactions/${expense?.id}`);
  await user.api("DELETE", `/api/budgets/${budgets[0].id}`);
  await user.api("DELETE", `/api/wallets/${cash}`);
});

test("Android: profil, catat suara, ekspor, dan unggah foto", async ({
  user,
}) => {
  await user.api("PATCH", "/api/profile", { emailWeeklyRecap: false });
  await user.api("PATCH", "/api/profile", { name: "Dinda" });
  expect(await user.api("GET", "/api/profile")).toMatchObject({
    linkedProviders: ["credential"],
    user: {
      email: user.email,
      emailMonthlyRecap: YES_NO,
      emailVerified: false,
      emailWeeklyRecap: false,
      id: TEXT,
      image: null,
      name: "Dinda",
    },
  });
  expect(
    await user.api("POST", "/api/voice/categorize", {
      clientDate: dateKey(),
      transcript: "beli kopi 25rb",
    })
  ).toMatchObject({
    drafts: [
      {
        amount: 25_000,
        counterpartyName: null,
        date: dateKey(),
        description: TEXT,
        isCoupleShared: false,
        partnerShareAmount: null,
        partnerWalletId: null,
        payerShareAmount: null,
        splitMode: "NONE",
        targetWalletId: null,
        tempId: TEXT,
        type: "EXPENSE",
      },
    ],
  });

  const { request } = user.page.context();
  const month = dateKey().slice(0, 7);
  const files = await Promise.all(
    [
      `scope=month&format=csv&month=${month}`,
      `scope=range&format=json&startDate=${dateKey(-3)}&endDate=${dateKey()}`,
      "scope=all&format=csv",
    ].map((query) => request.get(`/api/export?${query}`))
  );
  expect(files.map((file) => file.status())).toEqual([200, 200, 200]);
  const upload = await request.post("/api/files/upload", {
    multipart: {
      file: {
        buffer: Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
          "base64"
        ),
        mimeType: "image/png",
        name: "struk.png",
      },
      folder: "receipt",
    },
  });
  const { key } = (await upload.json()) as { key: string };
  expect((await request.get(`/api/files/${key}`)).ok()).toBe(true);
});

test("Android: Ruang Pasangan, patungan, pelunasan, dan keluar", async ({
  baseURL,
  browser,
  user,
}) => {
  const raka = await createUser(browser, baseURL ?? "", "Raka");
  await pair(user, raka);
  const [mine] = await getWallets(user);
  const [his] = await getWallets(raka);
  await user.api("PATCH", `/api/wallets/${mine.id}`, {
    isSharedWithPartner: true,
  });
  const { activeSpace } = await user.api<{
    activeSpace: { id: string; members: { userId: string }[] };
  }>("GET", "/api/couple");
  const split = {
    amount: 100_000,
    coupleSpaceId: activeSpace.id,
    isCoupleShared: true,
    partnerShareAmount: 50_000,
    payerShareAmount: 50_000,
    walletId: mine.id,
  };
  await user.api(
    "POST",
    "/api/transactions",
    payload({ ...split, splitMode: "EQUAL" })
  );
  await user.api(
    "POST",
    "/api/transactions",
    payload({ ...split, partnerWalletId: null, splitMode: "EACH_PAYS" })
  );
  const response = await user.api<{
    activeSpace: {
      transactions: object[];
      unsettledObligations: { id: string; type: string }[];
      wallets: object[];
    };
  }>("GET", `/api/couple?month=${dateKey().slice(0, 7)}`);
  expect(response).toMatchObject({
    activeSpace: {
      id: activeSpace.id,
      inviteCode: TEXT,
      members: [
        { role: TEXT, user: { name: TEXT }, userId: TEXT },
        { role: TEXT, user: { name: TEXT }, userId: TEXT },
      ],
      name: TEXT,
      netDebtText: expect.stringContaining("50.000"),
      partnerWallets: LIST,
      pendingConfirmations: [],
      summary: {
        effectiveShareByMember: expect.any(Object),
        netDebt: {
          creditorUserId: TEXT,
          debtorUserId: TEXT,
          netAmount: 50_000,
        },
        paidByMember: expect.any(Object),
        totalSharedBalance: NUMBER,
        totalSharedExpense: 200_000,
      },
      transactions: LIST,
      unsettledObligations: LIST,
      wallets: LIST,
    },
    archivedSpaces: [],
  });
  const { transactions, unsettledObligations, wallets } = response.activeSpace;
  for (const transaction of [...transactions, ...unsettledObligations]) {
    expectFields(transaction, TRANSACTION, TRANSACTION_NULLABLE);
  }
  for (const wallet of wallets) {
    expectFields(wallet, WALLET, WALLET_NULLABLE);
  }

  const find = async (person: TestUser, type: string) =>
    (
      await person.api<typeof response>("GET", "/api/couple")
    ).activeSpace.unsettledObligations.find((item) => item.type === type)?.id;
  await raka.api(
    "POST",
    `/api/transactions/${await find(raka, "DEBT")}/settle`,
    {
      action: "MARK_PAID",
      proofKey: null,
      walletId: his.id,
    }
  );
  const { activeSpace: waiting } = await user.api<{
    activeSpace: { pendingConfirmations: { id: string; type: string }[] };
  }>("GET", "/api/couple");
  const receivable = waiting.pendingConfirmations.find(
    ({ type }) => type === "RECEIVABLE"
  );
  await user.api("POST", `/api/transactions/${receivable?.id}/settle`, {
    action: "CONFIRM",
    proofKey: null,
    walletId: mine.id,
  });
  await user.api("POST", "/api/couple/leave");
  expect(await user.api("GET", "/api/couple")).toMatchObject({
    activeSpace: null,
    archivedSpaces: LIST,
  });
});
