import type { Browser, Page, TestInfo } from "@playwright/test";
import type { TestUser } from "./helpers";
import { createUser, expect, watchErrors } from "./helpers";

export interface Transaction {
  amount: number;
  date: string;
  debtStatus: string | null;
  description: string;
  id: string;
  type: string;
}

interface Wallet {
  balance: number;
  id: string;
  name: string;
}

/** Hari ini di Jakarta, digeser sekian hari. */
export function dateKey(shift = 0): string {
  return new Date(Date.now() + 7 * 3_600_000 + shift * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

/** Menyiapkan dua dompet: Tunai Rp 1.000.000 (terpilih lebih dulu) dan GoPay Rp 2.000.000. */
export async function seedWallets(user: TestUser) {
  const list = async () =>
    (await user.api<{ wallets: Wallet[] }>("GET", "/api/wallets")).wallets;
  const [cash] = await list();
  await user.api("PATCH", `/api/wallets/${cash.id}`, { balance: 1_000_000 });
  const { wallet: gopay } = await user.api<{ wallet: Wallet }>(
    "POST",
    "/api/wallets",
    { balance: 2_000_000, icon: "gopay", name: "GoPay", type: "EWALLET" }
  );
  return {
    gopay: gopay.id,
    tunai: cash.id,
    /** Memastikan saldo kedua dompet persis sekian. */
    async expectBalances(tunaiBalance: number, gopayBalance: number) {
      const wallets = await list();
      const find = (id: string) =>
        wallets.find((wallet) => wallet.id === id)?.balance;
      expect({ gopay: find(gopay.id), tunai: find(cash.id) }).toEqual({
        gopay: gopayBalance,
        tunai: tunaiBalance,
      });
    },
  };
}

export async function listTransactions(user: TestUser) {
  const { transactions } = await user.api<{ transactions: Transaction[] }>(
    "GET",
    "/api/transactions?limit=100"
  );
  return transactions;
}

/** Mencatat langsung lewat API, untuk menyiapkan isi halaman. */
export async function addTransaction(
  user: TestUser,
  values: Record<string, unknown>
) {
  const { transaction } = await user.api<{ transaction: Transaction }>(
    "POST",
    "/api/transactions",
    { amount: 10_000, date: dateKey(), type: "EXPENSE", ...values }
  );
  return transaction;
}

/** Membuka halaman Transaksi dan menunggu daftarnya termuat. */
export async function openList(page: Page, query = "") {
  await page.goto(`/transactions${query}`);
  await expect(
    page
      .getByTestId("transactions-list")
      .or(page.getByTestId("transactions-empty"))
  ).toBeVisible();
}

export async function openForm(page: Page) {
  await openList(page);
  await page
    .getByTestId("nav-add-btn")
    .or(page.getByTestId("floating-fab-btn"))
    .filter({ visible: true })
    .click();
  await expect(page.getByTestId("transaction-modal")).toBeVisible();
}

/** Mengetuk pilihan seperti pengguna: labelnya, bukan radio yang tersembunyi. */
export async function choose(page: Page, testId: string) {
  await page
    .locator("label")
    .filter({ has: page.getByTestId(testId) })
    .click();
}

export async function chooseCategory(page: Page, name: string) {
  await page.getByTestId("tx-category-select").getByText(name).click();
}

export async function save(page: Page) {
  await page.getByTestId("tx-submit-btn").click();
  await expect(page.getByTestId("transaction-modal")).toBeHidden();
}

export function row(page: Page, text: string) {
  return page
    .locator('[data-testid^="transaction-row-"]')
    .filter({ hasText: text });
}

/** Orang kedua dengan ukuran layar yang sama. Periksa `errors` di akhir tes. */
export async function addPerson(
  browser: Browser,
  info: TestInfo,
  name: string
) {
  const { baseURL, viewport } = info.project.use;
  const person = await createUser(browser, baseURL ?? "", name, { viewport });
  const { user: me } = await person.api<{ user: { id: string } }>(
    "GET",
    "/api/profile"
  );
  return { errors: watchErrors(person.page), id: me.id, person };
}

export async function befriend(user: TestUser, friend: TestUser) {
  const { myFriendCode } = await friend.api<{ myFriendCode: string }>(
    "GET",
    "/api/friends"
  );
  const { friendship } = await user.api<{ friendship: { id: string } }>(
    "POST",
    "/api/friends/request",
    { friendCode: myFriendCode }
  );
  await friend.api("PATCH", `/api/friends/${friendship.id}`, {
    action: "ACCEPT",
  });
}

export async function pair(user: TestUser, partner: TestUser) {
  const { space } = await user.api<{ space: { inviteCode: string } }>(
    "POST",
    "/api/couple",
    { name: "Rumah" }
  );
  await partner.api("POST", "/api/couple/join", {
    inviteCode: space.inviteCode,
  });
}
