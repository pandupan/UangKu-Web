// biome-ignore-all lint/performance/noAwaitInLoops: langkah tes memang harus berurutan
// biome-ignore-all lint/performance/useTopLevelRegex: pola lebih mudah dibaca di dekat pemeriksaannya

import type { Page } from "@playwright/test";
import { formatMonthLabel, shiftMonthKey, toDateKey } from "@/lib/dates";
import type { TestUser } from "./helpers";
import { createUser, expect, test } from "./helpers";

const today = toDateKey();
const thisMonth = today.slice(0, 7);
const lastMonth = shiftMonthKey(thisMonth, -1);

interface Dashboard {
  categories: { id: string; kind: string; name: string }[];
  user: { friendCode: string; id: string };
  wallets: { id: string }[];
}

async function getSetup({ api }: TestUser) {
  const { categories, user, wallets } = await api<Dashboard>(
    "GET",
    "/api/dashboard"
  );
  const category = (name: string) =>
    categories.find((item) => item.name === name)?.id;
  return { category, user, walletId: wallets[0].id };
}

/**
 * Bulan ini: masuk 5 juta, keluar 300 ribu, Bayu pinjam 150 ribu, hutang ke Dina 75 ribu.
 * Bulan lalu: keluar 40 ribu. Saldo akhir 4.510.000.
 */
async function seed(user: TestUser) {
  const { category, walletId } = await getSetup(user);
  const base = { date: today, walletId };
  await user.api("POST", "/api/transactions", {
    items: [
      {
        ...base,
        amount: 5_000_000,
        categoryId: category("Gaji"),
        description: "Gaji",
        type: "INCOME",
      },
      {
        ...base,
        amount: 200_000,
        categoryId: category("Makan & Minum"),
        description: "Makan keluarga",
        type: "EXPENSE",
      },
      {
        ...base,
        amount: 100_000,
        categoryId: category("Belanja"),
        description: "Sabun",
        type: "EXPENSE",
      },
      {
        ...base,
        amount: 150_000,
        counterpartyName: "Bayu",
        description: "Pinjam bensin",
        type: "RECEIVABLE",
      },
      {
        amount: 75_000,
        counterpartyName: "Dina",
        date: today,
        description: "Talangan makan",
        type: "DEBT",
      },
      {
        ...base,
        amount: 40_000,
        categoryId: category("Transportasi"),
        date: `${lastMonth}-15`,
        description: "Ojek",
        type: "EXPENSE",
      },
    ],
  });
  return { category, walletId };
}

async function pickMonth(page: Page, month: string) {
  await page.getByTestId("month-picker-btn").click();
  const year = month.slice(0, 4);
  if (year < thisMonth.slice(0, 4)) {
    await page.getByTestId("month-year-prev").click();
  }
  await page.getByTestId(`month-option-${month}`).click();
}

function watchApi(page: Page): string[] {
  const calls: string[] = [];
  page.on("request", (request) => {
    const { pathname, search } = new URL(request.url());
    if (pathname.startsWith("/api/")) {
      calls.push(`${request.method()} ${pathname}${search}`);
    }
  });
  return calls;
}

test("akun kosong diajak mencatat yang pertama", async ({ user: { page } }) => {
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Halo, Dinda"
  );
  await expect(page.getByTestId("dashboard-total-balance")).toHaveText("Rp 0");
  await expect(page.getByText("Tadi beli apa?")).toBeVisible();
  await expect(page.getByText("Belum lunas")).toBeHidden();

  for (const way of ["manual", "voice", "receipt"]) {
    await page.getByTestId(`dashboard-empty-${way}-btn`).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
  }

  await page.getByTestId("dashboard-open-friends-link").click();
  await expect(page).toHaveURL(/\/friends$/u);
});

test("angka di Beranda dan Ringkasan sesuai catatan", async ({ user }) => {
  const { page } = user;
  await seed(user);
  await page.goto("/dashboard");

  const amounts = {
    "dashboard-total-balance": "Rp 4.510.000",
    "dashboard-income-amount": "Rp 5.000.000",
    "dashboard-expense-amount": "Rp 300.000",
    "dashboard-net-amount": "+Rp 4.700.000",
    "kpi-card-receivable": "PiutangRp 150.000",
    "kpi-card-debt": "HutangRp 75.000",
  };
  for (const [testId, text] of Object.entries(amounts)) {
    await expect(page.getByTestId(testId)).toHaveText(text);
  }
  await expect(page.getByTestId("dashboard-spending")).toContainText(
    "Makan & Minum67%Rp 200.000"
  );
  await expect(page.getByTestId("dashboard-recent")).toContainText(
    "Makan keluarga"
  );
  await expect(page.getByTestId("kpi-card-income")).toHaveAttribute(
    "href",
    `/transactions?type=INCOME&month=${thisMonth}`
  );

  await page.getByTestId("dashboard-summary-link").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ringkasan");
  await expect(page.getByTestId("summary-selisih")).toHaveText("+Rp 4.700.000");
  await expect(page.getByTestId("summary-spending")).toContainText(
    "Belanja33%Rp 100.000"
  );
  await page.getByTestId("open-export-btn").click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("saldo yang disembunyikan tetap tersembunyi setelah muat ulang", async ({
  user,
}) => {
  const { page } = user;
  await seed(user);
  await page.goto("/dashboard");
  await expect(page.getByTestId("dashboard-total-balance")).toContainText(
    "4.510.000"
  );
  await page.getByRole("button", { name: "Sembunyikan saldo" }).click();
  await page.reload();
  await expect(page.getByTestId("dashboard-total-balance")).toContainText(
    "Saldo disembunyikan"
  );
  await expect(page.getByText("4.510.000")).toHaveCount(0);
  await expect(page.getByText("150.000", { exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "Tampilkan saldo" }).click();
  await expect(page.getByTestId("dashboard-total-balance")).toHaveText(
    "Rp 4.510.000"
  );
});

test("ganti bulan: angka lama redup sampai yang baru datang, dan bulannya ikut pindah halaman", async ({
  user,
}, { project }) => {
  const { page } = user;
  await seed(user);
  await page.goto("/dashboard");
  const expense = page.getByTestId("dashboard-expense-amount");
  await expect(expense).toHaveText("Rp 300.000");

  await page.route(`**/api/dashboard?month=${lastMonth}`, async (route) => {
    await new Promise((resolve) => {
      setTimeout(resolve, 700);
    });
    await route.continue();
  });
  await pickMonth(page, lastMonth);
  await expect(page.locator("[aria-busy=true]")).toContainText("Rp 300.000");
  await expect(expense).toHaveText("Rp 40.000");
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
  await expect(page.getByTestId("dashboard-total-balance")).toHaveText(
    "Rp 4.510.000"
  );

  await page.getByTestId("dashboard-summary-link").click();
  await expect(page.getByTestId("summary-keluar")).toHaveText("Rp 40.000");
  await page.getByRole("link", { name: "Kembali" }).click();
  await expect(expense).toHaveText("Rp 40.000");

  if (project.name === "desktop") {
    await page.getByTestId("month-next-btn").click();
    await expect(expense).toHaveText("Rp 300.000");
    await page.getByTestId("month-prev-btn").click();
  } else {
    await pickMonth(page, shiftMonthKey(lastMonth, -1));
  }
  const label =
    project.name === "desktop" ? lastMonth : shiftMonthKey(lastMonth, -1);
  await expect(page.getByTestId("month-picker-label")).toHaveText(
    formatMonthLabel(label)
  );
});

test("anggaran bisa dibuat, diubah, dan dihapus", async ({ user }) => {
  const { page } = user;
  const { category } = await seed(user);
  await page.goto("/dashboard");
  await page.getByTestId("budgets-link").click();
  await expect(page.getByText("Belum ada anggaran")).toBeVisible();

  await page.getByTestId("budgets-add-btn").click();
  await page.getByTestId("budget-submit-btn").click();
  await expect(page.getByTestId("budget-form-error")).toHaveText(
    "Pilih kategorinya dulu."
  );
  await page
    .getByTestId("budget-form-modal")
    .getByText("Makan & Minum")
    .click();
  await page.getByLabel(/^Batas untuk/u).fill("250000");
  await expect(page.getByTestId("budget-limit-input")).toHaveValue(
    "Rp 250.000"
  );
  await page.getByTestId("budget-submit-btn").click();

  const card = page.getByTestId(/^budget-card-/u);
  await expect(card).toContainText("Sisa Rp 50.000");
  await expect(card).toContainText("Hampir habis, 80%");

  await page
    .getByRole("button", { name: "Ubah anggaran Makan & Minum" })
    .click();
  await page.getByTestId("budget-limit-input").fill("160000");
  await page.getByTestId("budget-submit-btn").click();
  await expect(card).toContainText("Lewat Rp 40.000");
  await expect(card).toContainText("Lewat batas, 125%");

  // Kategori yang sudah punya anggaran tidak ditawarkan lagi.
  await page.getByTestId("budgets-add-btn").click();
  await expect(
    page.getByTestId(`budget-category-${category("Belanja")}`)
  ).toHaveCount(1);
  await expect(
    page.getByTestId(`budget-category-${category("Makan & Minum")}`)
  ).toHaveCount(0);
  await page.keyboard.press("Escape");

  await page.getByRole("link", { name: "Kembali" }).click();
  await expect(page.getByTestId("budget-panel")).toContainText(
    "Lewat Rp 40.000"
  );
  await page.getByTestId("budgets-link").click();
  await page
    .getByRole("button", { name: "Hapus anggaran Makan & Minum" })
    .click();
  await page.getByTestId("budget-delete-confirm-btn").click();
  await expect(card).toHaveCount(0);
  await expect(page.getByText("Belum ada anggaran")).toBeVisible();
});

test("piutang bisa dilunasi dari Beranda dan saldonya ikut berubah", async ({
  user,
}) => {
  const { page } = user;
  await seed(user);
  await page.goto("/dashboard");
  const debts = page.getByTestId("dashboard-debt-card");
  await expect(debts).toContainText("Bayu belum bayar Rp 150.000");
  await expect(debts).toContainText("Kamu perlu bayar Dina Rp 75.000");

  await debts.getByRole("button", { name: "Sudah dibayar" }).click();
  await page.getByTestId("settle-external-submit-btn").click();
  await expect(page.getByTestId("dashboard-total-balance")).toHaveText(
    "Rp 4.660.000"
  );
  await expect(page.getByTestId("kpi-card-receivable")).toHaveText(
    "PiutangRp 0"
  );
  await expect(debts).not.toContainText("Bayu");
  // Pelunasan bukan pemasukan.
  await expect(page.getByTestId("dashboard-income-amount")).toHaveText(
    "Rp 5.000.000"
  );
});

test("grafik Ringkasan bisa dipakai dengan keyboard dan sentuhan", async ({
  user,
}) => {
  const { page } = user;
  await seed(user);
  await page.goto(`/summary?month=${lastMonth}`);
  const slider = page.getByRole("slider", { name: "Pilih tanggal" });
  const day = page.getByTestId("cashflow-day");
  await expect(day).toContainText("Rp 40.000");
  await expect(slider).toHaveAttribute("aria-valuetext", /keluar Rp 40\.000/u);

  await slider.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(slider).toHaveAttribute("aria-valuetext", /14 .*keluar Rp 0/u);
  await expect(day).toContainText("14");
  await page.keyboard.press("End");
  await expect(day).toContainText("-Rp 40.000");

  // Menunjuk sisi kiri grafik memilih tanggal 1.
  const plot = page.getByTestId("cashflow-plot");
  await plot.click({ position: { x: 2, y: 40 } });
  await expect(slider).toHaveValue("0");

  await page.getByRole("radio", { name: "Arus kas" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText(/Rata-rata Rp 40\.000/u)).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(
    page.getByRole("row", { name: /^15 \w+ 0 40\.000 -40\.000$/u })
  ).toBeVisible();

  const category = page.getByRole("button", { name: /^Transportasi/u });
  await category.press("Enter");
  await expect(category).toHaveAttribute("aria-pressed", "true");
});

test("setiap halaman cukup satu panggilan API", async ({ user }) => {
  const { page } = user;
  await seed(user);
  const calls = watchApi(page);
  for (const path of ["/dashboard", "/summary", "/budgets"]) {
    calls.length = 0;
    await page.goto(path, { waitUntil: "networkidle" });
    await expect(page.getByTestId("month-picker-btn")).toBeVisible();
    expect(calls, path).toEqual(["GET /api/dashboard"]);
  }
});

test("gagal memuat bisa dicoba lagi", async ({ user: { page } }) => {
  await page.route("**/api/dashboard", (route) => route.abort());
  await page.goto("/dashboard");
  await expect(page.getByText("Datanya belum bisa dimuat.")).toBeVisible();
  await page.unroute("**/api/dashboard");
  await page.getByTestId("retry-btn").click();
  await expect(page.getByTestId("dashboard-total-balance")).toHaveText("Rp 0");
  await expect(page.getByTestId("retry-btn")).toHaveCount(0);
});

test("tampilan Berdua dan konfirmasi pelunasan dari pasangan", async ({
  baseURL,
  browser,
  user,
}) => {
  const { page } = user;
  const partner = await createUser(browser, baseURL ?? "", "Raka Putra");
  const { category, walletId } = await seed(user);
  const { space } = await user.api<{
    space: { id: string; inviteCode: string };
  }>("POST", "/api/couple", { name: "Rumah Kita" });
  await partner.api("POST", "/api/couple/join", {
    inviteCode: space.inviteCode,
  });
  await user.api("POST", "/api/transactions", {
    amount: 100_000,
    categoryId: category("Belanja"),
    coupleSpaceId: space.id,
    date: today,
    description: "Belanja bulanan",
    isCoupleShared: true,
    splitMode: "EQUAL",
    type: "EXPENSE",
    walletId,
  });

  await page.goto("/dashboard");
  await page
    .getByRole("radiogroup", { name: "Tampilan" })
    .getByText("Berdua")
    .click();
  await expect(page.getByTestId("couple-shared-expense")).toContainText(
    "Rp 100.000"
  );
  await expect(page.getByTestId("couple-net-debt")).toHaveText(
    "Raka Putra berhutang Rp 50.000 ke Dinda Lestari"
  );
  await expect(page.getByTestId("couple-unsettled")).toContainText(
    "Raka Putra belum bayar Rp 50.000"
  );
  await expect(page.getByTestId("dashboard-open-couple-link")).toHaveAttribute(
    "href",
    "/couple"
  );

  const partnerSetup = await getSetup(partner);
  const { unsettledTransactions } = await partner.api<{
    unsettledTransactions: { id: string }[];
  }>("GET", "/api/dashboard");
  await partner.api(
    "POST",
    `/api/transactions/${unsettledTransactions[0].id}/settle`,
    { action: "MARK_PAID", walletId: partnerSetup.walletId }
  );

  // Mode Pasangan mati: pengalihnya hilang, permintaannya tetap muncul.
  const { user: me } = await getSetup(user);
  await page.evaluate(
    (id) => localStorage.setItem(`uangku:mode-pasangan:${id}`, "0"),
    me.id
  );
  await page.reload();
  const request = page.getByRole("button", {
    name: /Raka Putra bilang sudah bayar/u,
  });
  await expect(request).toContainText("Rp 50.000");
  await expect(page.getByTestId("view-couple")).toHaveCount(0);
  await expect(page.getByTestId("dashboard-total-balance")).toHaveText(
    "Rp 4.410.000"
  );
  await request.click();
  await page.getByTestId("settle-confirm-btn").click();
  await expect(request).toHaveCount(0);
  await expect(page.getByTestId("dashboard-total-balance")).toHaveText(
    "Rp 4.460.000"
  );
  await partner.page.context().close();
});

test("permintaan pertemanan muncul di Beranda", async ({
  baseURL,
  browser,
  user,
}) => {
  const friend = await createUser(browser, baseURL ?? "", "Bayu");
  const { user: me } = await getSetup(user);
  await friend.api("POST", "/api/friends/request", {
    friendCode: me.friendCode,
  });
  await user.page.goto("/dashboard");
  await user.page.getByText("1 permintaan pertemanan").click();
  await expect(user.page).toHaveURL(/\/friends$/u);
  await friend.page.context().close();
});

test("pengingat verifikasi email bisa dikirim dan ditutup", async ({
  user: { page },
}) => {
  await page.route("**/api/auth/send-verification-email", (route) =>
    route.fulfill({ json: { status: true } })
  );
  await page.goto("/dashboard");
  const banner = page.getByTestId("dashboard-verify-email-banner");
  await banner.getByRole("button", { name: "Kirim email" }).click();
  await expect(banner).toContainText("Tautan sudah dikirim");
  await banner.getByRole("button", { name: "Tutup" }).click();
  await expect(banner).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("dashboard-total-balance")).toBeVisible();
  await expect(banner).toHaveCount(0);
});

test("nominal ratusan miliar dan nama panjang tidak merusak layar 320px", async ({
  user,
}) => {
  const { page } = user;
  const { category, walletId } = await getSetup(user);
  await user.api("PATCH", "/api/profile", {
    name: "Bartholomeusnugrahaningrat Kusumawardhana",
  });
  const longName = "Perusahaan Dagang Sumber Makmur Sejahtera Abadi";
  await user.api("POST", "/api/transactions", {
    items: [
      {
        amount: 900_000_000_000,
        date: today,
        description: longName,
        type: "INCOME",
        walletId,
      },
      {
        amount: 456_789_012_345,
        categoryId: category("Belanja"),
        date: today,
        description: longName.replaceAll(" ", ""),
        type: "EXPENSE",
        walletId,
      },
      {
        amount: 123_456_789_012,
        counterpartyName: longName,
        date: today,
        description: longName,
        type: "RECEIVABLE",
        walletId,
      },
    ],
  });
  await user.api("POST", "/api/budgets", {
    categoryId: category("Belanja"),
    limitAmount: 345_678_901_234,
    month: thisMonth,
  });
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ["/dashboard", "/summary", "/budgets"]) {
    await page.goto(path, { waitUntil: "networkidle" });
    await expect(page.getByTestId("month-picker-btn")).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});
