import type { TestUser } from "./helpers";
import { createUser, expect, PASSWORD, randomIp, test } from "./helpers";

// PNG 1x1 piksel.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
);

type Method = Parameters<TestUser["api"]>[0];
type Attempt = [
  method: Method,
  path: string,
  body: object | undefined,
  status: number,
];

// API tidak bergantung pada ukuran layar, jadi cukup diuji di satu proyek.
test.skip(({ viewport }) => (viewport?.width ?? 0) < 600);

async function expectRejected(
  attacker: TestUser,
  attempts: Attempt[]
): Promise<void> {
  await Promise.all(
    attempts.map(([method, path, body, status]) =>
      attacker.api(method, path, body, status)
    )
  );
}

const upload = (
  user: TestUser,
  folder: string,
  buffer = PNG,
  mimeType = "image/png"
) =>
  user.page.context().request.post("/api/files/upload", {
    multipart: { folder, file: { name: "foto.png", mimeType, buffer } },
  });

const uploadKey = async (user: TestUser, folder: string): Promise<string> =>
  (await (await upload(user, folder)).json()).key;

const readFile = async (user: TestUser, key: string): Promise<number> =>
  (await user.page.context().request.get(`/api/files/${key}`)).status();

/** Korban dengan satu dompet, kategori, anggaran, aturan rutin, dan transaksi. */
async function fillAccount(user: TestUser) {
  const { wallet } = await user.api<{ wallet: { id: string } }>(
    "POST",
    "/api/wallets",
    { name: "Tabungan", type: "BANK", balance: 1_000_000 }
  );
  const { category } = await user.api<{ category: { id: string } }>(
    "POST",
    "/api/categories",
    { name: "Hobi", kind: "EXPENSE" }
  );
  await user.api("POST", "/api/budgets", {
    categoryId: category.id,
    month: "2026-05",
    limitAmount: 500_000,
  });
  const { item } = await user.api<{ item: { id: string } }>(
    "POST",
    "/api/recurring",
    {
      type: "EXPENSE",
      amount: 1000,
      description: "Iuran",
      walletId: wallet.id,
      frequency: "MONTHLY",
      startDate: "2099-01-01",
    }
  );
  const { transactions } = await user.api<{ transactions: { id: string }[] }>(
    "POST",
    "/api/transactions",
    {
      type: "DEBT",
      amount: 50_000,
      description: "Pinjam Budi",
      counterpartyName: "Budi",
    }
  );
  return {
    categoryId: category.id,
    recurringId: item.id,
    transactionId: transactions[0].id,
    walletId: wallet.id,
  };
}

test("tanpa login semua data ditolak", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL });
  const paths = [
    "budgets",
    "categories",
    "couple",
    "dashboard",
    "export",
    "files/avatars/a/b.png",
    "friends",
    "profile",
    "recurring",
    "transactions",
    "transactions/a",
    "wallets",
  ];
  const responses = await Promise.all(
    paths.map((path) => context.request.get(`/api/${path}`))
  );
  expect(responses.map((response) => response.status())).toEqual(
    paths.map(() => 401)
  );
  await context.close();
});

test("orang lain tidak bisa membaca, mengubah, atau memakai data korban", async ({
  baseURL,
  browser,
  user: victim,
}) => {
  const attacker = await createUser(browser, baseURL ?? "", "Penyerang");
  const target = await fillAccount(victim);
  const own = await fillAccount(attacker);
  const snapshot = () =>
    Promise.all(
      ["wallets", "categories", "budgets?month=2026-05", "recurring"].map(
        (path) => victim.api("GET", `/api/${path}`)
      )
    );
  const before = await snapshot();

  const transaction = `/api/transactions/${target.transactionId}`;
  const wallet = `/api/wallets/${target.walletId}`;
  const category = `/api/categories/${target.categoryId}`;
  const recurring = `/api/recurring/${target.recurringId}`;
  const spend = { type: "EXPENSE", amount: 1000, description: "Curang" };
  const settleBody = { action: "SETTLE_EXTERNAL", walletId: own.walletId };
  const routine = { ...spend, frequency: "DAILY" };
  await expectRejected(attacker, [
    ["GET", transaction, undefined, 404],
    ["PATCH", transaction, { amount: 1 }, 404],
    ["DELETE", transaction, undefined, 404],
    ["POST", `${transaction}/settle`, settleBody, 404],
    ["PATCH", wallet, { balance: 0 }, 404],
    ["DELETE", wallet, undefined, 404],
    ["PATCH", category, { name: "Diretas" }, 404],
    ["DELETE", category, undefined, 404],
    ["PATCH", recurring, { amount: 1 }, 404],
    ["DELETE", recurring, undefined, 404],
    ["POST", "/api/transactions", { ...spend, walletId: target.walletId }, 404],
    [
      "POST",
      "/api/transactions",
      {
        ...spend,
        type: "TRANSFER",
        walletId: own.walletId,
        targetWalletId: target.walletId,
      },
      404,
    ],
    [
      "POST",
      "/api/transactions",
      { ...spend, walletId: own.walletId, categoryId: target.categoryId },
      400,
    ],
    [
      "PATCH",
      `/api/transactions/${own.transactionId}`,
      { walletId: target.walletId },
      404,
    ],
    [
      "POST",
      `/api/transactions/${own.transactionId}/settle`,
      { action: "SETTLE_EXTERNAL", walletId: target.walletId },
      404,
    ],
    ["POST", "/api/recurring", { ...routine, walletId: target.walletId }, 404],
    [
      "PATCH",
      `/api/recurring/${own.recurringId}`,
      { walletId: target.walletId },
      404,
    ],
    [
      "POST",
      "/api/budgets",
      { categoryId: target.categoryId, month: "2026-05", limitAmount: 1 },
      404,
    ],
  ]);
  expect(await snapshot()).toEqual(before);
  await victim.api("GET", transaction);
});

test("pertemanan dan pasangan hanya bisa diterima oleh yang diajak", async ({
  baseURL,
  browser,
  user: victim,
}) => {
  const attacker = await createUser(browser, baseURL ?? "", "Penyerang");
  const { user } = await victim.api<{
    user: { friendCode: string; id: string };
  }>("GET", "/api/profile");
  const { friendship } = await attacker.api<{ friendship: { id: string } }>(
    "POST",
    "/api/friends/request",
    { friendCode: user.friendCode }
  );
  const accept = { action: "ACCEPT" };
  const loan = {
    type: "DEBT",
    amount: 5_000_000,
    description: "Hutang palsu",
    counterpartyUserId: user.id,
  };
  await expectRejected(attacker, [
    ["PATCH", `/api/friends/${friendship.id}`, accept, 403],
    ["POST", "/api/transactions", loan, 403],
    ["POST", "/api/couple/join", { inviteCode: "SALAH123" }, 404],
  ]);

  const stranger = await createUser(browser, baseURL ?? "", "Orang Ketiga");
  await expectRejected(stranger, [
    ["PATCH", `/api/friends/${friendship.id}`, accept, 404],
    ["DELETE", `/api/friends/${friendship.id}`, undefined, 404],
  ]);
  const { transactions } = await victim.api<{ transactions: unknown[] }>(
    "GET",
    "/api/transactions"
  );
  expect(transactions).toEqual([]);
});

test("berkas hanya terbuka untuk pemilik dan pihak yang berhak", async ({
  baseURL,
  browser,
  user: owner,
}) => {
  const other = await createUser(browser, baseURL ?? "", "Teman");
  const avatar = await uploadKey(owner, "avatar");
  const receipt = await uploadKey(owner, "receipt");
  expect(await readFile(owner, avatar)).toBe(200);
  expect(await readFile(owner, receipt)).toBe(200);
  expect(await readFile(other, avatar)).toBe(403);
  expect(await readFile(other, receipt)).toBe(403);
  await other.api("PATCH", "/api/profile", { image: avatar }, 400);
  await other.api(
    "POST",
    "/api/transactions",
    {
      type: "DEBT",
      amount: 1000,
      description: "Struk curian",
      counterpartyName: "Budi",
      receiptKey: receipt,
    },
    403
  );

  const { user } = await other.api<{ user: { friendCode: string } }>(
    "GET",
    "/api/profile"
  );
  const { friendship } = await owner.api<{ friendship: { id: string } }>(
    "POST",
    "/api/friends/request",
    { friendCode: user.friendCode }
  );
  await other.api("PATCH", `/api/friends/${friendship.id}`, {
    action: "ACCEPT",
  });
  expect(await readFile(other, avatar)).toBe(200);
  expect(await readFile(other, receipt)).toBe(403);
  await other.api("DELETE", `/api/friends/${friendship.id}`);
  expect(await readFile(other, avatar)).toBe(403);
});

test("berkas berbahaya ditolak dan gambar dikirim dengan header aman", async ({
  user,
}) => {
  const html = Buffer.from("<script>alert(document.cookie)</script>");
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>');
  const rejected = await Promise.all([
    upload(user, "avatar", html),
    upload(user, "avatar", svg, "image/svg+xml"),
    upload(user, "avatar", Buffer.alloc(6 * 1024 * 1024, PNG)),
    upload(user, "avatar", Buffer.alloc(0)),
  ]);
  for (const response of rejected) {
    expect(response.status()).toBe(400);
  }

  // Jenis yang diakui klien tidak dipakai saat gambar dikirim kembali.
  const disguised = await upload(user, "avatar", PNG, "text/html");
  const { key } = await disguised.json();
  const { request } = user.page.context();
  const response = await request.get(`/api/files/${key}`);
  const headers = response.headers();
  expect(headers).toMatchObject({
    "cache-control": "private, max-age=604800, immutable",
    "content-type": "image/png",
    "x-content-type-options": "nosniff",
  });
  expect(headers["content-security-policy"]).toContain("sandbox");
  const unchanged = await request.get(`/api/files/${key}`, {
    headers: { "If-None-Match": headers.etag },
  });
  expect(unchanged.status()).toBe(304);
});

test("isian tambahan dan isian aneh tidak diterima", async ({ user }) => {
  const { walletId } = await fillAccount(user);
  const spend = {
    type: "EXPENSE",
    amount: 1000,
    description: "Kopi",
    walletId,
  };
  const invalid = [
    { amount: 0 },
    { amount: -5000 },
    { amount: 0.5 },
    { amount: "1000" },
    { amount: Number.MAX_SAFE_INTEGER },
    { amount: 1e300 },
    { date: "2026-13-01" },
    { date: "2026-02-31" },
    { date: "besok" },
    { description: "a".repeat(241) },
    { type: "HADIAH" },
    { splitMode: "EQUAL" },
  ];
  await expectRejected(
    user,
    invalid.map((change) => [
      "POST",
      "/api/transactions",
      { ...spend, ...change },
      400,
    ])
  );
  await expectRejected(user, [
    ["PATCH", `/api/wallets/${walletId}`, { balance: 1e300 }, 400],
    ["GET", "/api/transactions?month=2026-99", undefined, 400],
    ["GET", "/api/transactions?cursor=rusak", undefined, 400],
    ["GET", "/api/dashboard?month=abc", undefined, 400],
  ]);

  const updateUser = await user.page
    .context()
    .request.post("/api/auth/update-user", { data: { name: "Lain" } });
  expect(updateUser.status()).toBe(404);

  await user.api("PATCH", "/api/profile", {
    name: "Nama Baru",
    email: "korban@uangku.test",
    emailVerified: true,
    friendCode: "AAAAAA",
    id: "lain",
  });
  const { user: profile } = await user.api<{ user: Record<string, unknown> }>(
    "GET",
    "/api/profile"
  );
  expect(profile).toMatchObject({
    email: user.email,
    emailVerified: false,
    name: "Nama Baru",
  });
  expect(profile.friendCode).not.toBe("AAAAAA");
});

test("tanda batalkan hapus tidak bisa dipalsukan atau dipakai orang lain", async ({
  baseURL,
  browser,
  user,
}) => {
  const attacker = await createUser(browser, baseURL ?? "", "Penyerang");
  const { transactionId } = await fillAccount(user);
  const { undoSnapshot } = await user.api<{
    undoSnapshot: { undoToken: string }[];
  }>("DELETE", `/api/transactions/${transactionId}`);
  const [{ undoToken }] = undoSnapshot;
  const restore = (token?: string) => ({
    snapshot: [{ ...undoSnapshot[0], amount: 9_000_000, undoToken: token }],
  });
  const path = "/api/transactions/restore";
  await attacker.api("POST", path, restore(undoToken), 403);
  await user.api("POST", path, restore(), 403);
  await user.api("POST", path, restore(`A${undoToken.slice(1)}`), 403);

  await user.api("POST", path, restore(undoToken));
  const { transactions } = await user.api<{
    transactions: { amount: number }[];
  }>("GET", "/api/transactions");
  expect(transactions.map(({ amount }) => amount)).toEqual([50_000]);
});

test("batas percobaan masuk tidak bisa dilewati dengan x-forwarded-for", async ({
  baseURL,
  playwright,
  user,
}) => {
  const request = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { "cf-connecting-ip": randomIp() },
  });
  const statuses: number[] = [];
  for (let attempt = 0; attempt < 7; attempt += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: percobaan harus berurutan supaya hitungannya pasti
    const response = await request.post("/api/auth/sign-in/email", {
      data: { email: user.email, password: "SalahSemua1!" },
      headers: { Origin: baseURL ?? "", "x-forwarded-for": randomIp() },
    });
    statuses.push(response.status());
  }
  expect(statuses).toEqual([401, 401, 401, 401, 401, 429, 429]);
  await request.dispose();
});

test("sering memeriksa sesi tidak membuat pengguna dianggap keluar", async ({
  user,
}) => {
  const { request } = user.page.context();
  const statuses = new Set<number>();
  for (let round = 0; round < 8; round += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: dikirim bertahap supaya server lokal tidak kewalahan
    const responses = await Promise.all(
      Array.from({ length: 40 }, () => request.get("/api/auth/get-session"))
    );
    for (const response of responses) {
      statuses.add(response.status());
    }
  }
  expect([...statuses]).toEqual([200]);
});

test("login menerima aplikasi Android dan menolak situs lain", async ({
  baseURL,
  playwright,
  user,
}) => {
  const signIn = async (
    headers: Record<string, string>,
    callbackURL: string
  ) => {
    const request = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: { "cf-connecting-ip": randomIp() },
    });
    const response = await request.post("/api/auth/sign-in/email", {
      data: { email: user.email, password: PASSWORD, callbackURL },
      headers,
    });
    await request.dispose();
    return response.status();
  };
  const web = { Origin: baseURL ?? "" };
  expect(await signIn({ "expo-origin": "uangku://" }, "uangku://")).toBe(200);
  expect(await signIn(web, "/dashboard")).toBe(200);
  expect(await signIn(web, "https://jahat.example")).toBe(403);
  expect(
    await signIn({ Origin: "https://jahat.example", Cookie: "a=b" }, "/")
  ).toBe(403);
});

test("header keamanan dan pesan kesalahan tidak membocorkan apa pun", async ({
  user,
}) => {
  const { request } = user.page.context();
  const response = await request.get("/api/wallets", {
    headers: { Origin: "https://jahat.example" },
  });
  const headers = response.headers();
  expect(headers).toMatchObject({
    "cache-control": "private, no-store",
    "referrer-policy": "strict-origin-when-cross-origin",
    "server-timing": expect.stringContaining("total;dur="),
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
  });
  expect(headers["content-security-policy"]).toContain(
    "frame-ancestors 'none'"
  );
  expect(headers["access-control-allow-origin"]).toBeUndefined();

  const broken = await request.post("/api/wallets", {
    data: Buffer.from("{rusak"),
    headers: { "Content-Type": "application/json" },
  });
  expect(broken.status()).toBe(400);
  expect(await broken.json()).toEqual({
    code: "INVALID_JSON",
    error: "Format data tidak bisa dibaca.",
  });
});
