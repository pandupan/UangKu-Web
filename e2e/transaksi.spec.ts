import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import {
  addPerson,
  addTransaction,
  befriend,
  dateKey,
  openForm,
  openList,
  row,
  save,
  seedWallets,
} from "./catatan";
import type { TestUser } from "./helpers";
import { expect, test } from "./helpers";

interface Category {
  id: string;
  kind: string;
  name: string;
}

async function getCategoryId(user: TestUser, name: string) {
  const { categories } = await user.api<{ categories: Category[] }>(
    "GET",
    "/api/categories"
  );
  return categories.find((category) => category.name === name)?.id ?? "";
}

/** Catatan contoh: tiga bulan ini, satu dari dua bulan lalu. */
async function seedRecords(user: TestUser) {
  const wallets = await seedWallets(user);
  const food = await getCategoryId(user, "Makan & Minum");
  await addTransaction(user, {
    amount: 20_000,
    categoryId: food,
    description: "Kopi susu",
    walletId: wallets.tunai,
  });
  await addTransaction(user, {
    amount: 5_000_000,
    description: "Gaji kantor",
    type: "INCOME",
    walletId: wallets.gopay,
  });
  await addTransaction(user, {
    amount: 150_000,
    counterpartyName: "Bayu",
    description: "Pinjam Bayu",
    type: "RECEIVABLE",
    walletId: wallets.tunai,
  });
  await addTransaction(user, {
    amount: 60_000,
    counterpartyName: "Dina",
    date: dateKey(-62),
    description: "Makan bareng",
    type: "DEBT",
  });
  return { ...wallets, food };
}

/** Memastikan isi URL setelah tanda tanya, tempat semua saringan disimpan. */
const expectQuery = (page: Page, query: string) =>
  expect.poll(() => new URL(page.url()).search).toBe(query);

const rows = (page: Page) => page.locator('[data-testid^="transaction-row-"]');

test("saringan jenis masuk ke URL dan tombol kembali membatalkannya", async ({
  user,
}) => {
  const { page } = user;
  await seedRecords(user);
  await openList(page);
  await expect(rows(page)).toHaveCount(3);

  await page.getByTestId("filter-pill-INCOME").click();
  await expectQuery(page, "?type=INCOME");
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, "Gaji kantor")).toBeVisible();

  // Hutang lama tetap terlihat walau bukan dari bulan ini.
  await page.getByTestId("filter-pill-DEBT").click();
  await expect(row(page, "Makan bareng")).toBeVisible();
  await expect(page.getByTestId("month-picker-label")).toHaveText(
    "Semua bulan"
  );
  await page.getByTestId("filter-pill-UNPAID").click();
  await expectQuery(page, "?debtStatus=UNPAID");
  await expect(rows(page)).toHaveCount(2);

  await page.goBack();
  await expectQuery(page, "?type=DEBT");
  await expect(page.getByTestId("filter-pill-DEBT")).toBeChecked();
  await expect(rows(page)).toHaveCount(1);
  await page.goBack();
  await page.goBack();
  await expectQuery(page, "");
  await expect(rows(page)).toHaveCount(3);
  await page.goForward();
  await expect(page.getByTestId("filter-pill-INCOME")).toBeChecked();
});

test("lembar Saring: dompet, kategori, lalu dihapus satu per satu", async ({
  user,
}) => {
  const { page } = user;
  const { food, tunai } = await seedRecords(user);
  await openList(page);
  await page.getByTestId("open-filter-btn").click();
  await page.getByTestId(`filter-walletId-option-${tunai}`).click();
  await page.getByTestId(`filter-categoryId-option-${food}`).click();
  // Belum berlaku sampai ditekan Tampilkan.
  await expectQuery(page, "");
  await page.getByTestId("filter-apply-btn").click();
  await expect(page.getByTestId("filter-sheet")).toBeHidden();
  await expect(page.getByTestId("open-filter-btn")).toContainText("2");
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, "Kopi susu")).toBeVisible();

  // Muat ulang dan tautan langsung menampilkan hasil yang sama.
  await page.reload();
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByTestId("active-filter-walletId")).toContainText(
    "Tunai"
  );

  await page.getByTestId("active-filter-categoryId").click();
  await expect(rows(page)).toHaveCount(2);
  await openList(page, `?month=${dateKey().slice(0, 7)}&categoryId=${food}`);
  await expect(rows(page)).toHaveCount(1);
  await openList(page, `?walletId=${tunai}`);
  await page.getByTestId("clear-filters-btn").click();
  await expectQuery(page, "");
  await expect(rows(page)).toHaveCount(3);
});

test("lembar Saring: status lunas dan hapus semua", async ({ user }) => {
  const { page } = user;
  await seedRecords(user);
  await openList(page);
  await page.getByTestId("open-filter-btn").click();
  await page.getByTestId("filter-debtStatus-option-SETTLED").click();
  await page.getByTestId("filter-apply-btn").click();
  await expect(page.getByTestId("transactions-empty")).toContainText(
    "Tidak ada yang cocok"
  );
  await page.getByTestId("tx-reset-filters-btn").click();
  await expect(rows(page)).toHaveCount(3);

  await page.getByTestId("open-filter-btn").click();
  await page.getByTestId("filter-debtStatus-option-SETTLED").click();
  await page.getByTestId("filter-reset-btn").click();
  await expectQuery(page, "");
  await expect(rows(page)).toHaveCount(3);
});

test("pencarian menunggu selesai mengetik", async ({ user }) => {
  const { page } = user;
  await seedRecords(user);
  await openList(page);
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/transactions?")) {
      requests.push(new URL(request.url()).searchParams.get("search") ?? "");
    }
  });
  const search = page.getByTestId("transactions-search-input");
  await search.pressSequentially("kopi susu", { delay: 40 });
  await expect(rows(page)).toHaveCount(1);
  await expectQuery(page, "?q=kopi+susu");
  expect(requests).toEqual(["kopi susu"]);

  // Nama orang juga dicari, dan karakter khusus tidak merusak URL.
  await search.fill("bayu");
  await expect(row(page, "Pinjam Bayu")).toBeVisible();
  await search.fill("100% & # ?");
  await expect(page.getByTestId("transactions-empty")).toBeVisible();
  await page.reload();
  await expect(search).toHaveValue("100% & # ?");

  // Satu kali kembali cukup untuk keluar dari pencarian.
  await page.goBack();
  await expect(search).toHaveValue("");
  await expect(rows(page)).toHaveCount(3);
});

test("bulan bisa diganti sampai semua bulan", async ({ user }) => {
  const { page } = user;
  await seedRecords(user);
  await openList(page);
  await expect(row(page, "Makan bareng")).toHaveCount(0);
  await page.getByTestId("month-picker-btn").click();
  await page.getByTestId("month-picker-sheet").getByText("Semua bulan").click();
  await expectQuery(page, "?month=ALL");
  await expect(rows(page)).toHaveCount(4);
  await page.goto(`/transactions?month=${dateKey(-62).slice(0, 7)}`);
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, "Makan bareng")).toBeVisible();
});

test("saringan teman dari tautan halaman Teman", async ({
  browser,
  user,
}, info) => {
  const { page } = user;
  const { tunai } = await seedRecords(user);
  const { errors, id, person } = await addPerson(browser, info, "Rara Anjani");
  await befriend(user, person);
  await addTransaction(user, {
    counterpartyUserId: id,
    date: dateKey(-62),
    description: "Tiket konser",
    type: "RECEIVABLE",
    walletId: tunai,
  });
  await openList(page, `?friendId=${id}`);
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, "Tiket konser")).toBeVisible();
  await expect(page.getByTestId("active-filter-friendId")).toContainText(
    "Rara Anjani"
  );
  await page.getByTestId("active-filter-friendId").click();
  await expect(rows(page)).toHaveCount(3);
  expect(errors).toEqual([]);
  await person.page.context().close();
});

test("melunasi piutang dan hutang lewat dompet yang dipilih", async ({
  user,
}) => {
  const { page } = user;
  const { expectBalances, gopay } = await seedRecords(user);
  await expectBalances(830_000, 7_000_000);
  await openList(page, "?debtStatus=UNPAID");

  await row(page, "Pinjam Bayu").click();
  await page.getByTestId("tx-settle-btn").click();
  await expect(
    page.getByRole("heading", { name: "Bayu sudah bayar Rp\u00a0150.000" })
  ).toBeVisible();
  await page.getByTestId(`settle-wallet-select-option-${gopay}`).click();
  await page.getByTestId("settle-external-submit-btn").click();
  await expect(row(page, "Pinjam Bayu")).toHaveCount(0);
  await expectBalances(830_000, 7_150_000);

  await row(page, "Makan bareng").click();
  await page.getByTestId("tx-settle-btn").click();
  await expect(
    page.getByRole("heading", { name: "Kamu sudah bayar Dina Rp\u00a060.000" })
  ).toBeVisible();
  await page.getByTestId("settle-external-submit-btn").click();
  await expect(page.getByTestId("transactions-empty")).toBeVisible();
  await expectBalances(770_000, 7_150_000);

  // Yang sudah lunas tidak bisa diubah atau dilunasi lagi.
  await openList(page, "?debtStatus=SETTLED");
  await expect(rows(page)).toHaveCount(2);
  await row(page, "Pinjam Bayu").click();
  await expect(page.getByTestId("tx-delete-btn")).toBeVisible();
  await expect(page.getByTestId("tx-settle-btn")).toHaveCount(0);
  await expect(page.getByTestId("tx-edit-btn")).toHaveCount(0);
});

test("pelunasan dengan teman: ditandai, ditolak, lalu dikonfirmasi", async ({
  browser,
  user,
}, info) => {
  const { page } = user;
  const { expectBalances, tunai } = await seedWallets(user);
  const { errors, id, person } = await addPerson(browser, info, "Rara Anjani");
  const friendWallets = await seedWallets(person);
  await befriend(user, person);
  await addTransaction(user, {
    amount: 100_000,
    counterpartyUserId: id,
    description: "Tiket konser",
    type: "RECEIVABLE",
    walletId: tunai,
  });
  await expectBalances(900_000, 2_000_000);

  const markPaid = async () => {
    await openList(person.page, "?debtStatus=UNPAID");
    await rows(person.page).first().click();
    await person.page.getByTestId("tx-settle-btn").click();
    await person.page.getByTestId("settle-mark-paid-submit-btn").click();
    await expect(person.page.getByTestId("settle-modal")).toBeHidden();
  };
  await markPaid();

  // "Belum lunas" tetap menampilkan yang menunggu konfirmasi.
  await openList(page, "?debtStatus=UNPAID");
  await row(page, "Tiket konser").click();
  await page.getByTestId("tx-settle-btn").click();
  await page.getByTestId("settle-reject-btn").click();
  await expect(page.getByTestId("settle-modal")).toBeHidden();
  await expectBalances(900_000, 2_000_000);

  await markPaid();
  await openList(page, "?debtStatus=PENDING_CONFIRMATION");
  await row(page, "Tiket konser").click();
  await page.getByTestId("tx-settle-btn").click();
  await page.getByTestId("settle-confirm-btn").click();
  await expect(page.getByTestId("transactions-empty")).toBeVisible();
  await expectBalances(1_000_000, 2_000_000);
  await friendWallets.expectBalances(900_000, 2_000_000);
  expect(errors).toEqual([]);
  await person.page.context().close();
});

test("mengunduh CSV, JSON, dan PDF dengan isi yang benar", async ({ user }) => {
  const { page } = user;
  await seedRecords(user);
  await openList(page);
  await page.getByTestId("open-export-btn").click();

  const download = async (format: string) => {
    await page.getByTestId(`export-format-${format}`).click();
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      page.getByTestId("export-download-btn").click(),
    ]);
    expect(file.suggestedFilename()).toMatch(new RegExp(`\\.${format}$`, "u"));
    await expect(page.getByTestId("export-result")).toContainText(
      file.suggestedFilename()
    );
    return readFile(await file.path());
  };

  const csv = (await download("csv")).toString("utf8");
  expect(csv).toContain("Kopi susu");
  expect(csv).toContain("5000000");
  expect(csv).not.toContain("Makan bareng");

  await page.getByTestId("export-scope-all").click();
  const json = JSON.parse((await download("json")).toString("utf8"));
  expect(json.summary).toMatchObject({
    count: 4,
    totalExpense: 20_000,
    totalIncome: 5_000_000,
  });

  // Rentang tanggal: hanya hari dua bulan lalu.
  await page.getByTestId("export-scope-range").click();
  const pickDate = async (testId: string, months: number) => {
    await page.getByTestId(testId).click();
    const previous = page
      .getByRole("dialog")
      .last()
      .getByRole("button", { name: "Bulan sebelumnya" });
    for (let step = 0; step < months; step += 1) {
      // biome-ignore lint/performance/noAwaitInLoops: kalender mundur sebulan setiap ketukan
      await previous.click();
    }
    await page.getByTestId(`${testId}-day-${dateKey(-62)}`).click();
  };
  const [year, month] = dateKey(-62).split("-").map(Number);
  const [thisYear, thisMonth] = dateKey().split("-").map(Number);
  const monthsAgo = (thisYear - year) * 12 + thisMonth - month;
  await pickDate("export-start-date", monthsAgo);
  await pickDate("export-end-date", monthsAgo);
  const range = JSON.parse((await download("json")).toString("utf8"));
  expect(range.transactions).toMatchObject([{ description: "Makan bareng" }]);

  await page.getByTestId("export-scope-month").click();
  const pdf = await download("pdf");
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  expect(pdf.length).toBeGreaterThan(3000);
});

test("catatan panjang dan nominal ratusan miliar tetap rapi", async ({
  user,
}) => {
  const { page } = user;
  const { gopay, tunai } = await seedWallets(user);
  await page.setViewportSize({ height: 700, width: 320 });
  await addTransaction(user, {
    amount: 987_654_321_987,
    counterpartyName: "Raden Mas Suryadiningrat Kusumawardhana",
    description: "Pembayaran".repeat(12),
    type: "RECEIVABLE",
    walletId: tunai,
  });
  await openList(page, `?walletId=${tunai}&debtStatus=UNPAID&month=ALL`);
  const measure = () =>
    page.evaluate(() =>
      [document.documentElement, ...document.querySelectorAll("dialog")].map(
        (element) => element.scrollWidth - element.clientWidth
      )
    );
  expect(Math.max(...(await measure()))).toBeLessThanOrEqual(0);
  await rows(page).first().click();
  await expect(page.getByTestId("transaction-detail")).toBeVisible();
  expect(Math.max(...(await measure()))).toBeLessThanOrEqual(0);
  await page.getByTestId("tx-settle-btn").click();
  await page.getByTestId(`settle-wallet-select-option-${gopay}`).click();
  expect(Math.max(...(await measure()))).toBeLessThanOrEqual(0);
});

test("daftar panjang dimuat bertahap, jumlahnya untuk semua hasil", async ({
  user,
}) => {
  const { page } = user;
  const { totals } = await user.api<{ totals?: unknown }>(
    "GET",
    "/api/transactions?limit=1"
  );
  test.skip(!totals, "server belum mendukung daftar per halaman");
  const { tunai } = await seedWallets(user);
  const item = (index: number) => ({
    amount: 1000,
    date: dateKey(),
    description: `Jajan ${index}`,
    type: "EXPENSE",
    walletId: tunai,
  });
  const batch = (start: number) =>
    user.api("POST", "/api/transactions", {
      items: Array.from({ length: 50 }, (_, index) => item(start + index)),
    });
  await batch(0);
  await batch(50);
  await addTransaction(user, item(100));

  await openList(page);
  await expect(page.getByTestId("transactions-totals")).toContainText(
    "Rp 101.000"
  );
  await expect(page.getByTestId("transactions-totals")).toContainText(
    "101 catatan"
  );
  await expect(rows(page)).toHaveCount(50);
  await rows(page).last().scrollIntoViewIfNeeded();
  await expect(rows(page)).toHaveCount(100);
  await rows(page).last().scrollIntoViewIfNeeded();
  await expect(rows(page)).toHaveCount(101);
  await expect(page.getByTestId("load-more-btn")).toHaveCount(0);
  const ids = await rows(page).evaluateAll((items) =>
    items.map((element) => element.getAttribute("data-testid"))
  );
  expect(new Set(ids).size).toBe(101);

  // Catatan baru langsung terlihat dan jumlahnya ikut berubah.
  await openForm(page);
  await page.getByTestId("tx-amount-input").fill("5000");
  await save(page);
  await expect(page.getByTestId("transactions-totals")).toContainText(
    "Rp 106.000"
  );
});
