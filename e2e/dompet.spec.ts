import type { Page } from "@playwright/test";
import type { TestUser } from "./helpers";
import { createUser, expect, test } from "./helpers";

interface Wallet {
  balance: number;
  icon: string;
  id: string;
  name: string;
}

const WALLETS_URL = /\/wallets$/u;
const PHOTO_ICON = /^img:wallets\//u;
const INVITE_CODE = /"inviteCode":"(?<code>[^"]+)"/u;
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8Dwn4EIwDiqEAAFLwP/dVJ2ZwAAAABJRU5ErkJggg==",
  "base64"
);

/** Radio dan sakelar tersembunyi di balik labelnya, jadi yang ditekan labelnya. */
function pick(page: Page, testId: string) {
  return page.locator("label", { has: page.getByTestId(testId) }).click();
}

async function addWallet(
  user: TestUser,
  data: { balance?: number; name: string } & Record<string, unknown>
): Promise<Wallet> {
  const { wallet } = await user.api<{ wallet: Wallet }>(
    "POST",
    "/api/wallets",
    { type: "BANK", ...data }
  );
  return wallet;
}

async function findWallet(user: TestUser, name: string): Promise<Wallet> {
  const { wallets } = await user.api<{ wallets: Wallet[] }>(
    "GET",
    "/api/wallets"
  );
  const wallet = wallets.find((item) => item.name === name);
  expect(wallet, `dompet ${name}`).toBeDefined();
  return wallet as Wallet;
}

function addExpense(user: TestUser, wallet: Wallet, amount: number) {
  return user.api("POST", "/api/transactions", {
    amount,
    description: "Belanja mingguan",
    type: "EXPENSE",
    walletId: wallet.id,
  });
}

async function openWallet(page: Page, wallet: Wallet) {
  await page.goto("/wallets");
  await page.getByTestId(`wallet-card-${wallet.id}`).click();
  await expect(page.getByTestId("wallet-detail-page")).toBeVisible();
}

test("dompet baru: nama mengikuti logo, lalu diubah dan dihapus", async ({
  user,
}) => {
  const { page } = user;
  await page.goto("/wallets");
  await page.getByTestId("wallets-add-btn").click();
  await pick(page, "wallet-type-EWALLET");
  await pick(page, "wallet-icon-option-gopay");
  await expect(page.getByTestId("wallet-name-input")).toHaveValue("GoPay");
  await page.getByTestId("wallet-balance-input").fill("150000");
  await expect(page.getByTestId("wallet-balance-input")).toHaveValue(
    "Rp 150.000"
  );
  await page.getByTestId("wallet-submit-btn").click();
  await expect(page.getByTestId("wallet-form-modal")).toBeHidden();
  await expect(page.getByTestId("wallets-total")).toHaveText("Rp 150.000");

  const wallet = await findWallet(user, "GoPay");
  expect(wallet).toMatchObject({ balance: 150_000, icon: "gopay" });

  await page.getByTestId(`wallet-card-${wallet.id}`).click();
  await page.getByTestId(`wallet-edit-btn-${wallet.id}`).click();
  await page.getByTestId("wallet-name-input").fill("GoPay harian");
  await page.getByTestId("wallet-balance-input").fill("175000");
  await page.getByTestId("wallet-submit-btn").click();
  await expect(
    page.getByRole("heading", { name: "GoPay harian" })
  ).toBeVisible();
  await expect(page.getByTestId(`wallet-balance-${wallet.id}`)).toHaveText(
    "Rp 175.000"
  );

  // Belum punya catatan, jadi dihapus dan bukan diarsipkan.
  await page.getByTestId(`wallet-delete-btn-${wallet.id}`).click();
  await expect(page.getByTestId("wallet-remove-sheet")).toContainText(
    "dihapus selamanya"
  );
  await page.getByTestId("wallet-remove-confirm").click();
  await expect(page).toHaveURL(WALLETS_URL);
  await expect(page.getByTestId("wallets-total")).toHaveText("Rp 0");
  await expect(page.getByText("GoPay harian")).toHaveCount(0);
});

test("dompet yang punya catatan diarsipkan, lalu dipulihkan dengan saldo utuh", async ({
  user,
}) => {
  const { page } = user;
  const wallet = await addWallet(user, { balance: 500_000, name: "BCA" });
  await addExpense(user, wallet, 120_000);

  await openWallet(page, wallet);
  await expect(page.getByTestId(`wallet-balance-${wallet.id}`)).toHaveText(
    "Rp 380.000"
  );
  await expect(page.getByText("Belanja mingguan")).toBeVisible();
  await expect(page.getByTestId("wallet-all-transactions")).toHaveAttribute(
    "href",
    `/transactions?walletId=${wallet.id}&month=ALL`
  );

  await page.getByTestId(`wallet-delete-btn-${wallet.id}`).click();
  await expect(page.getByTestId("wallet-remove-sheet")).toContainText(
    "Catatannya tetap ada"
  );
  await page.getByTestId("wallet-remove-confirm").click();
  await expect(page.getByTestId("wallet-archived-notice")).toBeVisible();
  await expect(page.getByText("Belanja mingguan")).toBeVisible();

  // Tetap bisa dibuka lewat alamatnya setelah dimuat ulang.
  await page.reload();
  await expect(page.getByTestId("wallet-archived-notice")).toBeVisible();
  await page.getByTestId("wallet-restore-btn").click();
  await expect(page.getByTestId(`wallet-balance-${wallet.id}`)).toHaveText(
    "Rp 380.000"
  );
  await page.goto("/wallets");
  await expect(page.getByTestId("wallets-total")).toHaveText("Rp 380.000");
});

test("mengganti nama dompet tidak mengubah saldo yang sedang minus", async ({
  user,
}) => {
  const { page } = user;
  const wallet = await addWallet(user, { balance: 50_000, name: "Dana" });
  await addExpense(user, wallet, 80_000);
  await openWallet(page, wallet);
  await page.getByTestId(`wallet-edit-btn-${wallet.id}`).click();
  await page.getByTestId("wallet-name-input").fill("Dana lama");
  await page.getByTestId("wallet-submit-btn").click();
  await expect(page.getByRole("heading", { name: "Dana lama" })).toBeVisible();
  expect(await findWallet(user, "Dana lama")).toMatchObject({
    balance: -30_000,
  });
});

test("logo dari foto sendiri tampil di daftar dompet", async ({ user }) => {
  const { page } = user;
  await page.goto("/wallets");
  await page.getByTestId("wallets-add-btn").click();
  await page.getByTestId("wallet-name-input").fill("Celengan");
  await page.getByTestId("wallet-icon-upload-input").setInputFiles({
    buffer: Buffer.from("bukan gambar"),
    mimeType: "image/png",
    name: "salah.png",
  });
  await expect(page.getByTestId("wallet-form-error")).toContainText(
    "bukan gambar"
  );
  await page.getByTestId("wallet-icon-upload-input").setInputFiles({
    buffer: PNG,
    mimeType: "image/png",
    name: "celengan.png",
  });
  await expect(page.getByText("Ganti foto")).toBeVisible();
  await page.getByTestId("wallet-submit-btn").click();
  await expect(page.getByTestId("wallet-form-modal")).toBeHidden();

  const wallet = await findWallet(user, "Celengan");
  expect(wallet.icon).toMatch(PHOTO_ICON);
  const photo = page.getByTestId(`wallet-card-${wallet.id}`).locator("img");
  await expect
    .poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
});

test("transfer dari halaman Dompet memindahkan saldo tanpa mengubah total", async ({
  user,
}) => {
  const { page } = user;
  await page.goto("/wallets");
  await expect(page.getByTestId("wallets-grid")).toBeVisible();
  // Satu dompet belum bisa transfer.
  await expect(page.getByTestId("wallets-transfer-btn")).toHaveCount(0);

  const bca = await addWallet(user, { balance: 900_000, name: "BCA" });
  const cash = await findWallet(user, "Tunai");
  await page.reload();
  await page.getByTestId("wallets-transfer-btn").click();
  await page.getByTestId("tx-amount-input").fill("100000");
  await page.getByTestId("tx-more-btn").click();
  await page.getByTestId("tx-description-input").fill("Tarik tunai");
  await page.getByTestId("tx-wallet-select").click();
  await page.getByTestId(`tx-wallet-select-option-${bca.id}`).click();
  await page.getByTestId("tx-target-wallet-select").click();
  await page.getByTestId(`tx-target-wallet-select-option-${cash.id}`).click();
  await page.getByTestId("tx-submit-btn").click();
  await expect(page.getByTestId("transaction-modal")).toBeHidden();

  await expect(page.getByTestId(`wallet-balance-${bca.id}`)).toHaveText(
    "Rp 800.000"
  );
  await expect(page.getByTestId(`wallet-balance-${cash.id}`)).toHaveText(
    "Rp 100.000"
  );
  await expect(page.getByTestId("wallets-total")).toHaveText("Rp 900.000");
});

test("dompet yang dibagikan ditandai hanya selama Mode Pasangan menyala", async ({
  baseURL,
  browser,
  user,
}) => {
  const { page } = user;
  const partner = await createUser(browser, baseURL ?? "", "Raka");
  const created = await user.api("POST", "/api/couple", { name: "Kami" });
  const inviteCode = JSON.stringify(created).match(INVITE_CODE)?.groups?.code;
  await partner.api("POST", "/api/couple/join", { inviteCode });
  const theirs = await addWallet(partner, {
    balance: 70_000,
    isSharedWithPartner: true,
    name: "Jago Raka",
  });
  const mine = await addWallet(user, { balance: 40_000, name: "BRI" });

  await openWallet(page, mine);
  await page.getByTestId(`wallet-edit-btn-${mine.id}`).click();
  await pick(page, "wallet-share-toggle");
  await page.getByTestId("wallet-submit-btn").click();
  await expect(page.getByTestId("wallet-form-modal")).toBeHidden();

  await page.goto("/wallets");
  await expect(page.getByTestId(`wallet-card-${mine.id}`)).toContainText(
    "Dibagikan ke Raka"
  );
  await expect(page.getByTestId(`wallet-card-${theirs.id}`)).toContainText(
    "Dibagikan oleh Raka"
  );
  // Uang pasangan tidak ikut dihitung sebagai uang pribadi.
  await expect(page.getByTestId("wallets-total")).toHaveText("Rp 40.000");

  await page.goto("/settings");
  await pick(page, "couple-mode-toggle");
  await page.getByTestId("couple-mode-hide-confirm").click();
  await page.goto("/wallets");
  await expect(page.getByTestId(`wallet-card-${mine.id}`)).toBeVisible();
  await expect(page.getByText("Dibagikan")).toHaveCount(0);
  await expect(page.getByTestId(`wallet-card-${theirs.id}`)).toHaveCount(0);
  await partner.page.context().close();
});

test("kategori: tambah, ubah, lalu hapus tanpa kehilangan catatan", async ({
  user,
}) => {
  const { page } = user;
  await page.goto("/categories");
  await page.getByTestId("categories-add-btn").click();
  await page.getByTestId("category-name-input").fill("Kopi");
  await pick(page, "category-icon-gift");
  await page.getByTestId("category-submit-btn").click();
  await expect(page.getByTestId("category-form-modal")).toBeHidden();
  await page.getByRole("button", { name: "Kopi" }).click();
  await page.getByTestId("category-name-input").fill("Kopi dan camilan");
  await page.getByTestId("category-submit-btn").click();
  const row = page.getByRole("button", { name: "Kopi dan camilan" });
  await expect(row).toBeVisible();

  const { categories } = await user.api<{
    categories: { icon: string; id: string; name: string }[];
  }>("GET", "/api/categories");
  const category = categories.find((item) => item.name === "Kopi dan camilan");
  expect(category?.icon).toBe("gift");
  const wallet = await findWallet(user, "Tunai");
  await user.api("POST", "/api/transactions", {
    amount: 25_000,
    categoryId: category?.id,
    description: "Kopi susu",
    type: "EXPENSE",
    walletId: wallet.id,
  });

  await row.click();
  await page.getByTestId("category-delete-btn").click();
  await expect(page.getByTestId("category-delete-modal")).toContainText(
    "jadi tanpa kategori"
  );
  await page.getByTestId("category-delete-confirm-btn").click();
  await expect(row).toHaveCount(0);

  const { transactions } = await user.api<{
    transactions: { amount: number; categoryId: string | null }[];
  }>("GET", `/api/transactions?walletId=${wallet.id}`);
  expect(transactions).toMatchObject([{ amount: 25_000, categoryId: null }]);
});

test("kategori kembar ditolak dan pemasukan masuk ke kelompoknya", async ({
  user,
}) => {
  const { page } = user;
  await page.goto("/categories");
  await page.getByTestId("categories-add-btn").click();
  await page.getByTestId("category-name-input").fill("Belanja");
  await page.getByTestId("category-submit-btn").click();
  await expect(page.getByTestId("category-form-error")).toContainText(
    "sudah ada"
  );
  await pick(page, "category-form-INCOME");
  await page.getByTestId("category-name-input").fill("Freelance");
  await page.getByTestId("category-submit-btn").click();
  await expect(page.getByTestId("category-kind-INCOME")).toBeChecked();
  await expect(page.getByRole("button", { name: "Freelance" })).toBeVisible();
});

test("transaksi rutin: tercatat sekali hari ini, dijeda, diubah, dihapus", async ({
  user,
}) => {
  const { page } = user;
  const wallet = await addWallet(user, { balance: 1_000_000, name: "BCA" });
  await page.goto("/recurring");
  await expect(page.getByText("Belum ada transaksi rutin")).toBeVisible();

  await page.getByTestId("recurring-add-btn").click();
  await page.getByTestId("recurring-submit-btn").click();
  await expect(page.getByTestId("recurring-form-error")).toBeVisible();
  await page.getByTestId("recurring-amount-input").fill("50000");
  await page
    .getByTestId("recurring-description-input")
    .fill("Iuran kebersihan");
  await pick(page, "recurring-frequency-DAILY");
  await page.getByTestId("recurring-wallet-select").click();
  await page.getByRole("option", { name: "BCA" }).click();
  await page.getByTestId("recurring-submit-btn").click();
  await expect(page.getByTestId("recurring-modal")).toBeHidden();

  const card = page.getByRole("listitem").filter({ hasText: "Iuran" });
  await expect(card).toContainText("Tiap hari");
  // Yang hari ini sudah tercatat, jadi berikutnya bukan hari ini lagi.
  await expect(card).toContainText("Berikutnya");
  await expect(card).not.toContainText("Hari ini");
  await expect
    .poll(async () => (await findWallet(user, "BCA")).balance)
    .toBe(950_000);

  await card.getByRole("switch").click();
  await expect(card).toContainText("Dijeda");
  await page.reload();
  await expect(card.getByRole("switch")).not.toBeChecked();
  await card.getByRole("switch").click();
  await expect(card).toContainText("Aktif");

  await card.getByRole("button").click();
  await page.getByTestId("recurring-amount-input").fill("60000");
  await pick(page, "recurring-frequency-WEEKLY");
  await pick(page, "recurring-weekday-1");
  await page.getByTestId("recurring-submit-btn").click();
  await expect(page.getByTestId("recurring-modal")).toBeHidden();
  await expect(card).toContainText("Tiap Senin");
  await expect(card).toContainText("Rp 60.000");

  await card.getByRole("button").click();
  await page.getByTestId("recurring-delete-btn").click();
  await page.getByTestId("recurring-delete-confirm").click();
  await expect(page.getByText("Belum ada transaksi rutin")).toBeVisible();
  // Yang sudah tercatat tetap ada, dan tidak dobel.
  const { transactions } = await user.api<{
    transactions: { amount: number }[];
  }>("GET", `/api/transactions?walletId=${wallet.id}`);
  expect(transactions.filter((tx) => tx.amount === 50_000)).toHaveLength(1);
});

test("jadwal bulanan: tanggal dan hari pertamanya saling mengikuti", async ({
  user,
}) => {
  const { page } = user;
  await page.goto("/recurring");
  await page.getByTestId("recurring-add-btn").click();
  await pick(page, "recurring-type-INCOME");
  await page.getByTestId("recurring-amount-input").fill("6500000");
  await page.getByTestId("recurring-description-input").fill("Gaji");
  await page.getByTestId("recurring-day-of-month-select").click();
  await page.getByRole("option", { name: "Tanggal 31" }).click();
  await page.getByTestId("recurring-submit-btn").click();
  await expect(page.getByTestId("recurring-modal")).toBeHidden();
  await expect(page.getByTestId("recurring-list")).toContainText(
    "Tiap tanggal 31"
  );
  const { items } = await user.api<{
    items: { dayOfMonth: number; nextRunDate: string }[];
  }>("GET", "/api/recurring");
  expect(items[0].dayOfMonth).toBe(31);
  // Hari terakhir bulan itu: besoknya sudah tanggal 1.
  const dayAfter = new Date(`${items[0].nextRunDate}T00:00:00Z`);
  dayAfter.setUTCDate(dayAfter.getUTCDate() + 1);
  expect(dayAfter.getUTCDate()).toBe(1);
});

for (const path of ["/categories", "/recurring", "/settings/recap"]) {
  test(`halaman ${path} terbuka dan tidak melebar di layar 320px`, async ({
    user,
  }) => {
    await user.page.setViewportSize({ height: 640, width: 320 });
    await user.page.goto(path);
    await expect(user.page.getByRole("heading", { level: 1 })).toBeVisible();
    const overflow = await user.page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
