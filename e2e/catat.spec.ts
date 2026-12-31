import {
  addPerson,
  befriend,
  chooseCategory,
  dateKey,
  listTransactions,
  openForm,
  openList,
  pair,
  row,
  save,
  seedWallets,
} from "./catatan";
import { createUser, expect, test, watchErrors } from "./helpers";

const PHOTO = {
  buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64"
  ),
  mimeType: "image/png",
  name: "struk.png",
};

test("mencatat pengeluaran cukup nominal, kategori, simpan", async ({
  user,
}) => {
  const { page } = user;
  const { expectBalances } = await seedWallets(user);
  await openForm(page);
  await expect(page.getByTestId("tx-amount-input")).toBeFocused();
  await page.keyboard.type("25000");
  await expect(page.getByTestId("tx-amount-input")).toHaveValue("Rp 25.000");
  await chooseCategory(page, "Tagihan");
  await save(page);

  await expect(page.getByTestId("save-success-toast")).toBeVisible();
  await expect(row(page, "Tagihan")).toContainText("-Rp 25.000");
  await expectBalances(975_000, 2_000_000);
  expect(await listTransactions(user)).toMatchObject([
    { amount: 25_000, description: "Tagihan", type: "EXPENSE" },
  ]);
});

test("pemasukan menambah dompet yang dipilih, dan dompetnya diingat", async ({
  user,
}) => {
  const { page } = user;
  const { gopay, expectBalances } = await seedWallets(user);
  await openForm(page);
  await page.getByTestId("tx-type-INCOME").click();
  await page.getByTestId("tx-amount-input").fill("7500000");
  await chooseCategory(page, "Gaji");
  await page.getByTestId(`tx-wallet-select-option-${gopay}`).click();
  await save(page);
  await expect(row(page, "Gaji")).toContainText("+Rp 7.500.000");
  await expectBalances(1_000_000, 9_500_000);

  // Diingat per jenis: pemasukan ke GoPay, pengeluaran tetap dari Tunai.
  await openForm(page);
  await expect(page.getByTestId("tx-wallet-select")).toContainText("Tunai");
  await expect(
    page.getByTestId(`tx-wallet-select-option-${gopay}`)
  ).not.toBeChecked();
  await page.getByTestId("tx-type-INCOME").click();
  await expect(
    page.getByTestId(`tx-wallet-select-option-${gopay}`)
  ).toBeChecked();
});

test("transfer memindahkan saldo antar dompet", async ({ user }) => {
  const { page } = user;
  const { gopay, expectBalances, tunai } = await seedWallets(user);
  await openForm(page);
  await page.getByTestId("tx-type-other").click();
  await page.getByTestId("tx-amount-input").fill("300000");
  await page.getByTestId(`tx-wallet-select-option-${gopay}`).click();
  // Dompet asal tidak bisa jadi tujuan.
  await expect(
    page.getByTestId(`tx-target-wallet-select-option-${gopay}`)
  ).toHaveCount(0);
  await expect(
    page.getByTestId(`tx-target-wallet-select-option-${tunai}`)
  ).toBeChecked();
  await save(page);
  await expectBalances(1_300_000, 1_700_000);
});

test("piutang mengurangi saldo, hutang tidak", async ({ user }) => {
  const { page } = user;
  const { expectBalances } = await seedWallets(user);
  await openForm(page);
  await page.getByTestId("tx-type-other").click();
  await page.getByTestId("tx-type-RECEIVABLE").click();
  await page.getByTestId("tx-amount-input").fill("150000");
  await page.getByTestId("tx-submit-btn").click();
  await expect(page.getByTestId("tx-form-error")).toContainText(
    "siapa yang pinjam"
  );
  await page.getByTestId("tx-counterparty-input").fill("Bayu");
  await save(page);
  await expect(row(page, "Bayu")).toContainText("Rp 150.000");
  await expectBalances(850_000, 2_000_000);

  await openForm(page);
  await page.getByTestId("tx-type-other").click();
  await page.getByTestId("tx-type-DEBT").click();
  await expect(page.getByTestId("tx-wallet-select")).toHaveCount(0);
  await page.getByTestId("tx-amount-input").fill("75000");
  await page.getByTestId("tx-counterparty-input").fill("Dina");
  await page.getByTestId("tx-more-btn").click();
  await page.getByTestId("tx-description-input").fill("bayar hutang makan");
  await expect(page.getByTestId("tx-debt-repayment-warning")).toBeVisible();
  await page.getByTestId("tx-description-input").fill("Makan siang");
  await expect(page.getByTestId("tx-debt-repayment-warning")).toHaveCount(0);
  await save(page);
  await expect(row(page, "Dina")).toContainText("Rp 75.000");
  await expectBalances(850_000, 2_000_000);
});

test("nominal nol ditolak, saldo kurang hanya diingatkan", async ({ user }) => {
  const { page } = user;
  const { expectBalances } = await seedWallets(user);
  await openForm(page);
  await page.getByTestId("tx-submit-btn").click();
  await expect(page.getByTestId("tx-form-error")).toHaveText(
    "Isi nominalnya dulu."
  );
  expect(await listTransactions(user)).toEqual([]);

  await page.getByTestId("tx-amount-input").fill("1000001");
  await expect(page.getByTestId("tx-form-error")).toHaveCount(0);
  await expect(page.getByTestId("tx-wallet-select-balance")).toContainText(
    "tidak cukup"
  );
  await save(page);
  await expectBalances(-1, 2_000_000);
});

test("isian tetap ada saat gagal disimpan", async ({ user }) => {
  const { page } = user;
  await page.route("**/api/transactions", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          json: { error: "Dompetnya sudah dihapus." },
          status: 409,
        })
      : route.continue()
  );
  await openForm(page);
  await page.getByTestId("tx-amount-input").fill("5000");
  await page.getByTestId("tx-submit-btn").click();
  await expect(page.getByTestId("tx-form-error")).toHaveText(
    "Dompetnya sudah dihapus."
  );
  await expect(page.getByTestId("tx-amount-input")).toHaveValue("Rp 5.000");
  await page.unroute("**/api/transactions");
  await save(page);
  expect(await listTransactions(user)).toHaveLength(1);
});

test("mengetuk Simpan dua kali cepat hanya membuat satu catatan", async ({
  user,
}) => {
  const { page } = user;
  const { expectBalances } = await seedWallets(user);
  await openForm(page);
  await page.getByTestId("tx-amount-input").fill("10000");
  await page.getByTestId("tx-submit-btn").dblclick();
  await expect(page.getByTestId("transaction-modal")).toBeHidden();
  await expect(page.getByTestId("save-success-toast")).toBeVisible();
  expect(await listTransactions(user)).toHaveLength(1);
  await expectBalances(990_000, 2_000_000);
});

test("mengubah catatan membetulkan saldo kedua dompet", async ({ user }) => {
  const { page } = user;
  const { gopay, expectBalances } = await seedWallets(user);
  await openForm(page);
  await page.getByTestId("tx-amount-input").fill("50000");
  await save(page);
  await expectBalances(950_000, 2_000_000);

  await row(page, "Rp 50.000").click();
  await page.getByTestId("tx-edit-btn").click();
  // Jenisnya tetap, dan semua isian lama terlihat.
  await expect(page.getByTestId("tx-type-EXPENSE")).toHaveCount(0);
  await expect(page.getByTestId("tx-amount-input")).toHaveValue("Rp 50.000");
  await page.getByTestId("tx-amount-input").fill("80000");
  await page.getByTestId(`tx-wallet-select-option-${gopay}`).click();
  await page.getByTestId("tx-description-input").fill("Belanja bulanan");
  await page.getByTestId("tx-submit-btn").click();
  await expect(page.getByTestId("transaction-modal")).toBeHidden();
  await expect(row(page, "Belanja bulanan")).toContainText("-Rp 80.000");
  await expectBalances(1_000_000, 1_920_000);
});

test("menghapus lalu membatalkan mengembalikan catatan dan saldonya", async ({
  user,
}) => {
  const { page } = user;
  const { expectBalances } = await seedWallets(user);
  await openForm(page);
  await page.getByTestId("tx-amount-input").fill("40000");
  await page.getByTestId("tx-more-btn").click();
  await page.getByTestId("tx-description-input").fill("Bensin");
  await save(page);

  await row(page, "Bensin").click();
  await page.getByTestId("tx-delete-btn").click();
  await expect(row(page, "Bensin")).toHaveCount(0);
  await expectBalances(1_000_000, 2_000_000);

  await page.getByTestId("undo-toast-action").click();
  await expect(row(page, "Bensin")).toBeVisible();
  await expectBalances(960_000, 2_000_000);
  expect(await listTransactions(user)).toHaveLength(1);
});

test("tanggal lain dipilih dari kalender, dan bulannya ikut terbuka", async ({
  user,
}) => {
  const { page } = user;
  await openForm(page);
  await page.getByTestId("tx-amount-input").fill("12000");
  await page.getByTestId("tx-more-btn").click();
  await page.getByTestId("tx-date-yesterday").click();
  await page.getByTestId("tx-date-input").click();
  await page.getByRole("button", { name: "Bulan sebelumnya" }).last().click();
  const lastMonth = new Date(`${dateKey().slice(0, 7)}-01T00:00:00Z`);
  lastMonth.setUTCMonth(lastMonth.getUTCMonth() - 1);
  const target = `${lastMonth.toISOString().slice(0, 7)}-15`;
  await page.getByTestId(`tx-date-input-day-${target}`).click();
  await save(page);

  await expect(page).toHaveURL(new RegExp(`month=${target.slice(0, 7)}`, "u"));
  await expect(row(page, "Rp 12.000")).toBeVisible();
  const [saved] = await listTransactions(user);
  expect(saved.date.slice(0, 10)).toBe(target);
});

test("dari buka sampai simpan hanya dengan papan ketik", async ({ user }) => {
  const { page } = user;
  const { expectBalances } = await seedWallets(user);
  await openList(page);
  const add = page
    .getByTestId("nav-add-btn")
    .or(page.getByTestId("floating-fab-btn"))
    .filter({ visible: true });
  await add.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("tx-amount-input")).toBeFocused();
  await page.keyboard.type("15000");

  await page.keyboard.press("Tab");
  await expect(page.getByTestId("fab-voice-btn")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  // Panah berpindah kategori, seperti pilihan radio biasa.
  const categories = page.getByTestId("tx-category-select").getByRole("radio");
  await expect(categories.first()).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(categories.nth(1)).toBeChecked();
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Tab");
  await expect(page.getByTestId("tx-more-btn")).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Pulang kerja");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(page.getByTestId("tx-date-input")).toBeFocused();

  // Kalender: Enter membuka, panah memilih kemarin, Enter memakai.
  await page.keyboard.press("Enter");
  await expect(
    page.getByTestId(`tx-date-input-day-${dateKey()}`)
  ).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("tx-date-yesterday")).toBeChecked();
  await expect(page.getByTestId("tx-date-input")).toBeFocused();

  // Esc di kalender hanya menutup kalendernya.
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId(`tx-date-input-day-${dateKey()}`)).toHaveCount(
    0
  );
  await expect(page.getByTestId("discard-prompt")).toHaveCount(0);

  await page.getByTestId("tx-description-input").press("Enter");
  await expect(page.getByTestId("transaction-modal")).toBeHidden();
  await expectBalances(1_000_000, 1_985_000);
  const [saved] = await listTransactions(user);
  expect(saved).toMatchObject({
    amount: 15_000,
    description: "Pulang kerja",
  });
  expect(saved.date.slice(0, 10)).toBe(dateKey(-1));
});

test("menutup lembar berisi isian bertanya dulu", async ({ user }) => {
  const { page } = user;
  const modal = page.getByTestId("transaction-modal");

  // Belum ada yang diketik: langsung tertutup walau jenisnya sudah diganti.
  await openForm(page);
  await page.getByTestId("tx-type-INCOME").click();
  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();

  await openForm(page);
  await page.getByTestId("tx-amount-input").fill("9000");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("discard-prompt")).toBeVisible();
  await expect(page.getByTestId("discard-keep-btn")).toBeFocused();
  await page.getByTestId("discard-keep-btn").click();
  await expect(page.getByTestId("discard-prompt")).toHaveCount(0);
  await expect(page.getByTestId("tx-amount-input")).toHaveValue("Rp 9.000");

  await modal.getByRole("button", { name: "Tutup" }).click();
  await page.getByTestId("discard-confirm-btn").click();
  await expect(modal).toBeHidden();

  // Esc dua kali berturut-turut juga menutup.
  await openForm(page);
  await page.getByTestId("tx-amount-input").fill("9000");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("discard-prompt")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();
  expect(await listTransactions(user)).toEqual([]);
});

test("foto struk terlampir, bisa dilihat dan dilepas", async ({ user }) => {
  const { page } = user;
  await openForm(page);
  await page.getByTestId("tx-amount-input").fill("30000");
  await page.getByTestId("tx-more-btn").click();
  await page.getByTestId("tx-receipt-input").setInputFiles(PHOTO);
  await expect(page.getByText("Foto terlampir")).toBeVisible();
  await save(page);

  await row(page, "Rp 30.000").click();
  const link = page.getByTestId("tx-view-receipt");
  const photo = await page.request.get((await link.getAttribute("href")) ?? "");
  expect(photo.headers()["content-type"]).toBe("image/png");

  await page.getByTestId("tx-edit-btn").click();
  await page.getByTestId("tx-receipt-input-remove").click();
  await page.getByTestId("tx-description-input").fill("Tanpa foto");
  await page.getByTestId("tx-submit-btn").click();
  await expect(page.getByTestId("transaction-modal")).toBeHidden();
  await row(page, "Tanpa foto").click();
  await expect(page.getByTestId("tx-edit-btn")).toBeVisible();
  await expect(link).toHaveCount(0);
});

test("foto struk dibaca, dicek, lalu disimpan sekaligus", async ({ user }) => {
  const { page } = user;
  const { expectBalances } = await seedWallets(user);
  const draft = (tempId: string, amount: number, description: string) => ({
    amount,
    categoryId: null,
    categoryName: null,
    counterpartyName: null,
    date: dateKey(),
    description,
    isCoupleShared: false,
    partnerShareAmount: null,
    payerShareAmount: null,
    splitMode: "NONE",
    targetWalletId: null,
    tempId,
    type: "EXPENSE",
    walletId: null,
    walletName: null,
  });
  await page.route("**/api/receipt/scan", (route) =>
    route.fulfill({
      json: {
        drafts: [draft("a", 21_000, "Roti"), draft("b", 9000, "Susu")],
        summary: "Dua belanjaan",
      },
    })
  );
  await page.route(
    "**/api/receipt/scan",
    (route) =>
      route.fulfill({ json: { error: "Struknya buram." }, status: 422 }),
    { times: 1 }
  );

  await openForm(page);
  await page.getByTestId("fab-receipt-btn").click();
  await expect(page.getByTestId("transaction-modal")).toBeHidden();
  await page.getByTestId("receipt-file-input").setInputFiles(PHOTO);
  await expect(page.getByTestId("receipt-error-banner")).toHaveText(
    "Struknya buram."
  );
  await page.getByTestId("receipt-scan-btn").click();
  const names = page.getByRole("textbox", { name: "Deskripsi" });
  await expect(names).toHaveCount(2);
  await expect(names.first()).toHaveValue("Roti");

  // Hasil bacaan yang belum disimpan juga dijaga.
  await page.keyboard.press("Escape");
  await page.getByTestId("discard-keep-btn").click();
  await page.getByTestId("receipt-save-all-btn").click();
  await expect(page.getByTestId("receipt-modal")).toBeHidden();
  await expect(row(page, "Roti")).toBeVisible();
  await expect(row(page, "Susu")).toBeVisible();
  await expectBalances(970_000, 2_000_000);
});

test("lebih dari delapan dompet jadi daftar yang bisa dicari", async ({
  user,
}) => {
  const { page } = user;
  const { expectBalances, gopay } = await seedWallets(user);
  await Promise.all(
    Array.from({ length: 7 }, (_, index) =>
      user.api("POST", "/api/wallets", {
        balance: 0,
        name: `Celengan ${index + 1}`,
        type: "CASH",
      })
    )
  );
  await openForm(page);
  await page.getByTestId("tx-amount-input").fill("20000");
  const trigger = page.getByTestId("tx-wallet-select");
  const list = page.getByRole("listbox");
  await trigger.click();
  await expect(list.getByRole("option")).toHaveCount(9);

  // Esc hanya menutup daftarnya. Isian di lembar tetap ada dan tidak ditanya apa-apa.
  await page.keyboard.press("Escape");
  await expect(list).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page.getByTestId("discard-prompt")).toHaveCount(0);
  await expect(page.getByTestId("tx-amount-input")).toHaveValue("Rp 20.000");

  // Papan ketik: huruf langsung mencari, Enter memilih tanpa mengirim formulir.
  await page.keyboard.press("Enter");
  await page.keyboard.type("gopay");
  await expect(list.getByRole("option")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(list).toHaveCount(0);
  await expect(page.getByTestId("transaction-modal")).toBeVisible();
  await expect(trigger).toContainText("GoPay");

  await trigger.click();
  await expect(
    page.getByTestId(`tx-wallet-select-option-${gopay}`)
  ).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Escape");
  await save(page);
  await expectBalances(1_000_000, 1_980_000);
});

test("membatalkan pilih file tidak menutup lembarnya", async ({ user }) => {
  const { page } = user;
  await openForm(page);
  await page.getByTestId("tx-more-btn").click();
  await page
    .getByTestId("tx-receipt-input")
    .evaluate((input) =>
      input.dispatchEvent(new Event("cancel", { bubbles: true }))
    );
  await expect(page.getByTestId("tx-description-input")).toBeVisible();
});

test("piutang ke teman ikut muncul sebagai hutang di akunnya", async ({
  browser,
  user,
}, info) => {
  const { page } = user;
  const { expectBalances } = await seedWallets(user);
  const { errors, id, person } = await addPerson(browser, info, "Bayu Saputra");
  await befriend(user, person);

  await openForm(page);
  await page.getByTestId("tx-type-other").click();
  await page.getByTestId("tx-type-RECEIVABLE").click();
  await page.getByTestId("tx-amount-input").fill("60000");
  await page.getByTestId(`tx-person-option-${id}`).click();
  await expect(page.getByTestId("tx-counterparty-input")).toHaveCount(0);
  await save(page);
  await expectBalances(940_000, 2_000_000);
  expect(await listTransactions(person)).toMatchObject([
    { amount: 60_000, debtStatus: "UNPAID", type: "DEBT" },
  ]);
  expect(errors).toEqual([]);
  await person.page.context().close();
});

test("bagi dengan pasangan: talangi, atur porsi, dan bayar masing-masing", async ({
  browser,
  user,
}, info) => {
  const { page } = user;
  const { expectBalances } = await seedWallets(user);
  const { errors, person } = await addPerson(browser, info, "Sari Utami");
  const partnerWallets = await seedWallets(person);
  await pair(user, person);

  await openForm(page);
  await page.getByTestId("tx-amount-input").fill("100001");
  await page.getByTestId("tx-couple-toggle").click();
  await expect(page.getByTestId("tx-split-summary")).toHaveText(
    "Sari Utami perlu bayar Rp 50.000 ke kamu."
  );
  await page.getByTestId("tx-split-custom-btn").click();
  await page.getByTestId("tx-partner-share-input").fill("200000");
  await page.getByTestId("tx-submit-btn").click();
  await expect(page.getByTestId("tx-form-error")).toContainText("melebihi");
  await page.getByTestId("tx-payer-share-input").fill("70001");
  await expect(page.getByTestId("tx-partner-share-input")).toHaveValue(
    "Rp 30.000"
  );
  await save(page);
  await expectBalances(899_999, 2_000_000);
  expect(await listTransactions(user)).toContainEqual(
    expect.objectContaining({ amount: 30_000, type: "RECEIVABLE" })
  );

  await openForm(page);
  await page.getByTestId("tx-amount-input").fill("40000");
  await page.getByTestId("tx-couple-toggle").click();
  await page.getByTestId("tx-couple-mode-EACH_PAYS").click();
  await page
    .getByTestId(`tx-partner-wallet-select-option-${partnerWallets.gopay}`)
    .click();
  await expect(page.getByTestId("tx-split-summary")).toHaveText(
    "Rp 20.000 keluar dari dompetmu, Rp 20.000 dari dompet Sari Utami."
  );
  await save(page);
  await expectBalances(879_999, 2_000_000);
  await partnerWallets.expectBalances(1_000_000, 1_980_000);
  expect(errors).toEqual([]);
  await person.page.context().close();
});

test("papan angka di layar sentuh", async ({ baseURL, browser }, info) => {
  test.skip(info.project.name !== "hp", "khusus layar sentuh");
  const user = await createUser(browser, baseURL ?? "", "Dinda", {
    hasTouch: true,
    isMobile: true,
    viewport: { height: 568, width: 320 },
  });
  const errors = watchErrors(user.page);
  const { page } = user;
  const amount = page.getByTestId("tx-amount-input");
  const press = async (...keys: string[]) => {
    for (const key of keys) {
      // biome-ignore lint/performance/noAwaitInLoops: urutan ketukan menentukan nominalnya
      await page.getByTestId(`amount-pad-${key}`).tap();
    }
  };

  await openForm(page);
  await expect(amount).toHaveAttribute("inputmode", "none");
  await press("4", "5", "000", "delete", "0", "0");
  await expect(amount).toHaveValue("Rp 450.000");
  // Nominal dua belas angka masih muat, lebih dari itu diabaikan.
  await press("9", "9", "9", "9", "9", "9", "9");
  await expect(amount).toHaveValue("Rp 450.000.999.999");
  await expect(amount).toBeInViewport();
  await press(...Array.from({ length: 9 }, () => "delete"));
  await expect(amount).toHaveValue("Rp 450");

  // Mengetik nama memakai papan ketik HP, jadi papan angkanya menyingkir.
  await page.getByTestId("tx-type-other").click();
  await page.getByTestId("tx-type-DEBT").click();
  await page.getByTestId("tx-counterparty-input").tap();
  await expect(page.getByTestId("amount-pad")).toHaveCount(0);
  await page.getByTestId("tx-counterparty-input").fill("Bayu");
  await amount.tap();
  await press("000");
  await save(page);
  expect(await listTransactions(user)).toMatchObject([
    { amount: 450_000, type: "DEBT" },
  ]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
  await page.context().close();
});
