import type { TestUser } from "./helpers";
import { expect, test } from "./helpers";
import { addPerson, fillWallet, getId, START_BALANCE } from "./orang-kedua";

interface Debt {
  amount: number;
  counterpartyUserId: string | null;
  coupleSpaceId: string | null;
  debtStatus: string;
  id: string;
  type: string;
}

interface SpaceData {
  activeSpace: {
    inviteCode: string;
    unsettledObligations: Debt[];
    wallets: { id: string; name: string }[];
  } | null;
}

async function getSpace(user: TestUser) {
  const { activeSpace } = await user.api<SpaceData>("GET", "/api/couple");
  if (!activeSpace) {
    throw new Error("Ruang Pasangan belum ada.");
  }
  return activeSpace;
}

/** Membuat ruang untuk dua orang lewat API, untuk tes yang tidak menguji undangan. */
async function pairUp(a: TestUser, b: TestUser): Promise<void> {
  await a.api("POST", "/api/couple", { name: "Rumah Kita" });
  const { inviteCode } = await getSpace(a);
  await b.api("POST", "/api/couple/join", { inviteCode });
}

function recordShared(
  user: TestUser,
  walletId: string,
  split: { mode: string; partner?: number; payer?: number },
  amount: number,
  description: string
) {
  return user.api("POST", "/api/transactions", {
    amount,
    date: new Date().toISOString(),
    description,
    isCoupleShared: true,
    partnerShareAmount: split.partner,
    payerShareAmount: split.payer,
    splitMode: split.mode,
    type: "EXPENSE",
    walletId,
  });
}

test("membuat ruang, mengundang, lalu pasangan bergabung lewat tautan", async ({
  browser,
  user,
}, info) => {
  const { errors, person: raka } = await addPerson(browser, info, "Raka");
  const { page } = user;
  await page.goto("/couple");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Kelola uang berdua"
  );
  await page.getByTestId("couple-create-open-btn").click();
  await page.getByTestId("couple-create-name-input").fill("Kontrakan Biru");
  await page.getByTestId("couple-create-submit-btn").click();
  await expect(page.getByTestId("couple-waiting")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Kontrakan Biru"
  );
  // Belum ada pasangan, jadi belum bisa patungan.
  await expect(page.getByTestId("couple-add-patungan-btn")).toHaveCount(0);

  const { inviteCode } = await getSpace(user);
  await expect(page.getByTestId("couple-my-code")).toHaveText(inviteCode);
  await page.getByTestId("couple-qr-open-btn").click();
  await expect(
    page.getByRole("img", { name: `Kode QR ${inviteCode}` })
  ).toBeVisible();
  const downloading = page.waitForEvent("download");
  await page.getByTestId("couple-qr-download-btn").click();
  const qrPath = await (await downloading).path();

  // QR ruang bukan QR teman.
  await raka.page.goto("/friends");
  await raka.page.getByTestId("friends-add-btn").click();
  await raka.page.getByTestId("friends-scan-qr-btn").click();
  await raka.page.getByTestId("qr-scanner-file-input").setInputFiles(qrPath);
  await expect(raka.page.getByTestId("friends-code-error")).toContainText(
    "bukan QR undangan yang cocok"
  );
  await raka.page.goto("/couple");
  await raka.page.getByTestId("couple-join-open-btn").click();
  await raka.page.getByTestId("couple-join-scan-qr-btn").click();
  await raka.page.getByTestId("qr-scanner-file-input").setInputFiles(qrPath);
  await expect(raka.page.getByTestId("couple-join-code-input")).toHaveValue(
    inviteCode
  );

  await raka.page.goto(`/couple?join=${inviteCode}`);
  await expect(raka.page.getByTestId("couple-join-code-input")).toHaveValue(
    inviteCode
  );
  await raka.page.getByTestId("couple-join-submit-btn").click();
  await expect(raka.page.getByRole("heading", { level: 1 })).toHaveText(
    "Kontrakan Biru"
  );
  await expect(raka.page.getByTestId("couple-net-debt-text")).toHaveText(
    "Kalian impas"
  );
  await page.reload();
  await expect(page.getByTestId("couple-add-patungan-btn")).toBeVisible();
  expect(errors).toEqual([]);
});

test("kode salah, ruang sendiri, dan orang ketiga ditolak", async ({
  browser,
  user,
}, info) => {
  const { person: raka } = await addPerson(browser, info, "Raka");
  const { person: sari } = await addPerson(browser, info, "Sari");
  await pairUp(user, raka);
  const { inviteCode } = await getSpace(user);
  const { page } = sari;
  await page.goto("/couple");
  await page.getByTestId("couple-join-open-btn").click();
  const code = page.getByTestId("couple-join-code-input");
  const problem = page.getByTestId("couple-join-code-error");
  await code.fill("ABC");
  await page.getByTestId("couple-join-submit-btn").click();
  await expect(problem).toContainText("6 sampai 8");
  await code.fill("ZZZZZZZZ");
  await page.getByTestId("couple-join-submit-btn").click();
  await expect(problem).toContainText("tidak ditemukan");
  await code.fill(inviteCode);
  await page.getByTestId("couple-join-submit-btn").click();
  await expect(problem).toContainText("sudah penuh");
  expect((await sari.api<SpaceData>("GET", "/api/couple")).activeSpace).toBe(
    null
  );

  // Yang sudah punya ruang tidak bisa pindah tanpa mengakhiri ruangnya dulu.
  await sari.api("POST", "/api/couple", { name: "Ruang Sari" });
  const { inviteCode: sariCode } = await getSpace(sari);
  await raka.page.goto(`/couple?join=${sariCode}`);
  await expect(
    raka.page.getByText("Kamu sudah punya Ruang Pasangan")
  ).toBeVisible();
  await raka.api("POST", "/api/couple/join", { inviteCode: sariCode }, 409);
});

test("bagi rata, atur porsi, dan bayar sendiri-sendiri menghasilkan angka yang pas", async ({
  browser,
  user,
}, info) => {
  const { errors, person: raka } = await addPerson(browser, info, "Raka");
  const [mine, his] = [await fillWallet(user), await fillWallet(raka)];
  await pairUp(user, raka);
  await recordShared(user, mine.id, { mode: "EQUAL" }, 100_001, "Belanja");
  await recordShared(
    user,
    mine.id,
    { mode: "CUSTOM", partner: 60_000, payer: 36_000 },
    96_000,
    "Makan malam"
  );
  await recordShared(
    user,
    mine.id,
    { mode: "EACH_PAYS", partner: 30_000, payer: 50_000 },
    80_000,
    "Nonton"
  );
  await recordShared(raka, his.id, { mode: "EQUAL" }, 40_000, "Token listrik");
  expect(await mine.balance()).toBe(START_BALANCE - 100_001 - 96_000 - 50_000);
  expect(await his.balance()).toBe(START_BALANCE - 30_000 - 40_000);

  const { page } = user;
  await page.goto("/couple");
  await expect(page.getByTestId("couple-total-shared-expense")).toHaveText(
    "Rp 316.001"
  );
  // Raka berhutang 50.000 + 60.000, pengguna berhutang 20.000.
  await expect(page.getByTestId("couple-net-debt-text")).toHaveText(
    "Raka perlu bayar kamu Rp 90.000"
  );
  const comparison = page.getByTestId("couple-comparison");
  await expect(comparison).toContainText("Rp 246.001");
  await expect(comparison).toContainText("Rp 156.001");
  await expect(comparison).toContainText("Rp 70.000");
  await expect(comparison).toContainText("Rp 160.000");
  await expect(page.getByTestId("couple-obligations")).toContainText(
    "kamu perlu bayar Raka"
  );
  const list = page.getByTestId("couple-transactions");
  await expect(list).toContainText("dibayar Raka");
  await expect(list).toContainText("bayar sendiri-sendiri");

  await raka.page.goto("/couple");
  await expect(raka.page.getByTestId("couple-net-debt-text")).toHaveText(
    "Kamu perlu bayar Dinda Lestari Rp 90.000"
  );
  // Bulan lain kosong, tetapi hutang yang belum lunas tetap terlihat.
  await page.getByTestId("month-picker-btn").click();
  await page.getByTestId("month-year-prev").click();
  await page.locator('[data-testid^="month-option-"]').first().click();
  await expect(page.getByTestId("couple-total-shared-expense")).toHaveText(
    "Rp 0"
  );
  await expect(page.getByTestId("couple-obligations")).toBeVisible();
  expect(errors).toEqual([]);
});

test("catat patungan dari tombol, lalu dilunasi dengan konfirmasi dan penolakan", async ({
  browser,
  user,
}, info) => {
  const { errors, person: raka } = await addPerson(browser, info, "Raka");
  const [mine, his] = [await fillWallet(user), await fillWallet(raka)];
  await pairUp(user, raka);
  const { page } = user;
  await page.goto("/couple");
  await page.getByTestId("couple-add-patungan-btn").click();
  await page.getByTestId("tx-amount-input").fill("120000");
  await page.getByTestId("tx-more-btn").click();
  await page.getByTestId("tx-description-input").fill("Belanja bulanan");
  await page.getByTestId("tx-submit-btn").click();
  await expect(page.getByTestId("couple-net-debt-text")).toHaveText(
    "Raka perlu bayar kamu Rp 60.000"
  );
  expect(await mine.balance()).toBe(START_BALANCE - 120_000);

  const [debt] = (await getSpace(raka)).unsettledObligations;
  const [receivable] = (await getSpace(user)).unsettledObligations;
  const pay = async () => {
    await raka.page.goto("/couple");
    await raka.page.getByTestId(`debt-settle-${debt.id}`).click();
    await raka.page.getByTestId("settle-mark-paid-submit-btn").click();
    await expect(raka.page.getByTestId("couple-obligations")).toContainText(
      "menunggu Dinda Lestari mengecek"
    );
  };
  const banner = page.getByTestId("couple-pending-confirmations-banner");

  await pay();
  await page.reload();
  await expect(banner).toContainText("Raka bilang sudah bayar");
  await page.getByTestId(`debt-settle-${receivable.id}`).click();
  await page.getByTestId("settle-reject-btn").click();
  await expect(banner).toHaveCount(0);
  await expect(page.getByTestId("couple-obligations")).toContainText(
    "Raka perlu bayar kamu"
  );
  expect(await mine.balance()).toBe(START_BALANCE - 120_000);
  expect(await his.balance()).toBe(START_BALANCE);

  await pay();
  await page.reload();
  await page.getByTestId(`debt-settle-${receivable.id}`).click();
  await page.getByTestId("settle-confirm-btn").click();
  await expect(page.getByTestId("couple-net-debt-text")).toHaveText(
    "Kalian impas"
  );
  await expect(page.getByTestId("couple-obligations")).toHaveCount(0);
  await expect(page.getByTestId("couple-transactions")).toContainText(
    "sudah lunas"
  );
  expect(await mine.balance()).toBe(START_BALANCE - 60_000);
  expect(await his.balance()).toBe(START_BALANCE - 60_000);
  expect(errors).toEqual([]);
});

test("mengakhiri ruang: hutang dan dompet tetap ada, tampilan berdua hilang", async ({
  browser,
  user,
}, info) => {
  const { errors, person: raka } = await addPerson(browser, info, "Raka");
  const mine = await fillWallet(user);
  await pairUp(user, raka);
  const [shared] = (await getSpace(user)).wallets;
  await user.api("PATCH", `/api/wallets/${shared.id}`, { balance: 250_000 });
  await recordShared(user, mine.id, { mode: "EQUAL" }, 100_000, "Belanja");

  const { page } = user;
  await page.goto("/couple");
  await expect(page.getByTestId("couple-total-shared-balance")).toHaveText(
    "Rp 250.000"
  );
  await page.getByTestId("couple-settings-btn").click();
  await expect(page.getByTestId("couple-space-sheet")).toContainText("Raka");
  await page.getByTestId("couple-export-btn").click();
  await expect(page.getByTestId("export-modal")).toBeVisible();
  await page.reload();
  await page.getByTestId("couple-settings-btn").click();
  await page.getByTestId("couple-unpair-open-btn").click();
  await page.getByTestId("couple-unpair-confirm-btn").click();
  await expect(page.getByTestId("couple-empty-state")).toBeVisible();
  await expect(page.getByTestId("nav-couple")).toHaveCount(0);

  await raka.page.goto("/couple");
  await expect(raka.page.getByTestId("couple-empty-state")).toBeVisible();

  const { wallets } = await user.api<{
    wallets: { balance: number; id: string; type: string }[];
  }>("GET", "/api/wallets");
  expect(wallets.find(({ id }) => id === shared.id)).toMatchObject({
    balance: 250_000,
    type: "CASH",
  });
  expect(await mine.balance()).toBe(START_BALANCE - 100_000);
  const { transactions } = await raka.api<{ transactions: Debt[] }>(
    "GET",
    "/api/transactions"
  );
  expect(transactions).toMatchObject([
    {
      amount: 50_000,
      counterpartyUserId: null,
      coupleSpaceId: null,
      debtStatus: "UNPAID",
      type: "DEBT",
    },
  ]);
  expect(errors).toEqual([]);
});

test("tampilan berdua yang dimatikan bisa dinyalakan lagi", async ({
  browser,
  user,
}, info) => {
  const { person: raka } = await addPerson(browser, info, "Raka");
  await pairUp(user, raka);
  const { page } = user;
  await page.goto("/couple");
  await expect(page.getByTestId("couple-page")).toBeVisible();
  await page.evaluate(
    (id) => {
      localStorage.setItem(`uangku:mode-pasangan:${id}`, "0");
    },
    await getId(user)
  );
  await page.reload();
  await expect(page.getByTestId("couple-mode-off")).toContainText("Rumah Kita");
  await page.getByTestId("couple-mode-on-btn").click();
  await expect(page.getByTestId("couple-page")).toBeVisible();
});

test("nama panjang dan nominal besar muat di layar 320px", async ({
  browser,
  user,
}, info) => {
  const { person } = await addPerson(
    browser,
    info,
    "Bartholomeus Kertanegara Wijayakusumahadiningrat Santosa"
  );
  const mine = await fillWallet(user);
  await user.api("PATCH", `/api/wallets/${mine.id}`, {
    balance: 900_000_000_000,
  });
  await pairUp(user, person);
  await recordShared(
    user,
    mine.id,
    { mode: "EQUAL" },
    700_000_000_000,
    "Uang muka rumah susun tepi pantai keluarga besar"
  );
  const { page } = user;
  await page.setViewportSize({ height: 700, width: 320 });
  await page.goto("/couple");
  await expect(page.getByTestId("couple-net-debt-text")).toContainText(
    "Rp 350.000.000.000"
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    )
  ).toBeLessThanOrEqual(0);
});
