import type { Page } from "@playwright/test";
import { expect, PASSWORD, test } from "./helpers";

const LOGIN_URL = /\/login/u;
const COUPLE_URL = /\/couple$/u;
const FRIEND_CODE = /Kodemu [A-Z0-9]{8}/u;
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8Dwn4EIwDiqEAAFLwP/dVJ2ZwAAAABJRU5ErkJggg==",
  "base64"
);

/** Sakelar ditekan lewat labelnya, sama seperti pengguna. */
function toggle(page: Page, testId: string) {
  return page.locator("label", { has: page.getByTestId(testId) }).click();
}

test("nama dan foto berubah, bertahan setelah muat ulang, foto bisa dihapus", async ({
  user,
}) => {
  const { page } = user;
  await page.goto("/settings");
  await page.getByTestId("settings-edit-btn").click();
  await page.getByTestId("settings-avatar-input").setInputFiles({
    buffer: PNG,
    mimeType: "image/png",
    name: "foto.png",
  });
  await expect(page.getByTestId("settings-avatar-remove")).toBeVisible();
  await page.getByTestId("settings-name-input").fill("  ");
  await page.getByTestId("settings-save-btn").click();
  await expect(page.getByTestId("settings-error")).toBeVisible();
  await page.getByTestId("settings-name-input").fill("Dinda Ayu");
  await page.getByTestId("settings-save-btn").click();
  await expect(page.getByTestId("profile-form")).toBeHidden();

  await page.reload();
  await expect(page.getByTestId("settings-user-name")).toHaveText("Dinda Ayu");
  const photo = page.getByTestId("settings-page").locator("img");
  await expect
    .poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);

  await page.getByTestId("settings-edit-btn").click();
  await page.getByTestId("settings-avatar-remove").click();
  await expect(page.getByTestId("settings-avatar-remove")).toBeHidden();
  await page.getByTestId("settings-save-btn").click();
  await expect(photo).toHaveCount(0);
});

test("Mode Pasangan memunculkan dan menyembunyikan menu Berdua", async ({
  user,
}) => {
  const { page } = user;
  const link = page.getByTestId("settings-open-couple-link");
  await page.goto("/settings");
  await expect(page.getByTestId("couple-mode-toggle")).not.toBeChecked();
  await expect(link).toHaveCount(0);

  // Belum punya ruang: langsung diarahkan untuk mengundang.
  await toggle(page, "couple-mode-toggle");
  await expect(page).toHaveURL(COUPLE_URL);
  await page.goto("/settings");
  await expect(link).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("couple-mode-toggle")).toBeChecked();

  // Punya ruang: dijelaskan dulu, dan ruangnya tidak ikut berakhir.
  await user.api("POST", "/api/couple", { name: "Kami" });
  await page.reload();
  await expect(link).toContainText("Menunggu pasanganmu bergabung");
  await toggle(page, "couple-mode-toggle");
  await expect(page.getByTestId("couple-mode-sheet")).toContainText(
    "tetap aman"
  );
  await page.getByTestId("couple-mode-sheet-close").click();
  await expect(link).toBeVisible();
  await toggle(page, "couple-mode-toggle");
  await page.getByTestId("couple-mode-hide-confirm").click();
  await expect(link).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("couple-mode-toggle")).not.toBeChecked();
  await expect(link).toHaveCount(0);
  const { activeSpace } = await user.api<{ activeSpace: unknown }>(
    "GET",
    "/api/couple"
  );
  expect(activeSpace).not.toBeNull();
});

test("rekap email bisa diatur dan dihitung walau email belum terverifikasi", async ({
  user,
}) => {
  const { page } = user;
  const { wallets } = await user.api<{ wallets: { id: string }[] }>(
    "GET",
    "/api/wallets"
  );
  const addTransaction = (type: string, amount: number) =>
    user.api("POST", "/api/transactions", {
      amount,
      description: "Contoh",
      type,
      walletId: wallets[0].id,
    });
  await addTransaction("INCOME", 500_000);
  await addTransaction("EXPENSE", 125_000);

  await page.goto("/settings");
  await expect(
    page.getByTestId("settings-email-unverified-badge")
  ).toBeVisible();
  await page.getByTestId("settings-resend-verification-btn").click();
  await expect(page.getByTestId("settings-verification-sent")).toContainText(
    user.email
  );

  await page.getByTestId("settings-open-recap-link").click();
  await toggle(page, "settings-weekly-recap-toggle");
  await expect(
    page.getByTestId("settings-weekly-recap-toggle")
  ).not.toBeChecked();
  await page.getByTestId("settings-send-weekly-recap-btn").click();
  const result = page.getByTestId("settings-recap-feedback");
  await expect(result).toContainText("Rp 500.000");
  await expect(result).toContainText("Rp 125.000");
  await expect(result).toContainText("Rp 375.000");
  await expect(result).not.toContainText("Rekap dikirim");

  await page.reload();
  await expect(
    page.getByTestId("settings-weekly-recap-toggle")
  ).not.toBeChecked();
  await expect(page.getByTestId("settings-monthly-recap-toggle")).toBeChecked();
  await page.goto("/settings");
  await expect(page.getByTestId("settings-open-recap-link")).toContainText(
    "Dikirim bulanan"
  );
});

test("unduh data, akun Google, dan Teman tetap bisa dibuka dari Profil", async ({
  user,
}) => {
  const { page } = user;
  await page.goto("/settings");
  await expect(page.getByTestId("settings-link-google-btn")).toBeEnabled();
  await expect(page.getByTestId("settings-open-friends-link")).toContainText(
    FRIEND_CODE
  );
  await page.getByTestId("open-export-btn").click();
  await expect(page.getByTestId("export-modal")).toBeVisible();
});

test("setelah keluar, halaman lain meminta masuk dan data akun lama hilang", async ({
  baseURL,
  user,
}) => {
  const { page } = user;
  await user.api("POST", "/api/wallets", {
    balance: 777_000,
    name: "Rahasia Dinda",
    type: "BANK",
  });
  await page.goto("/wallets");
  await expect(page.getByText("Rahasia Dinda")).toBeVisible();
  await page.goto("/settings");
  await page.getByTestId("settings-logout-btn").click();
  await expect(page).toHaveURL(LOGIN_URL);

  await page.goBack();
  await expect(page).toHaveURL(LOGIN_URL);
  await page.goto("/wallets");
  await expect(page).toHaveURL(LOGIN_URL);
  await expect(page.getByText("Rahasia Dinda")).toHaveCount(0);

  // Orang lain masuk di peramban yang sama.
  const response = await page
    .context()
    .request.post("/api/auth/sign-up/email", {
      data: {
        email: `tes-${crypto.randomUUID()}@uangku.test`,
        name: "Raka",
        password: PASSWORD,
      },
      headers: { Origin: baseURL ?? "" },
    });
  expect(response.ok()).toBe(true);
  await page.goto("/wallets");
  await expect(page.getByTestId("wallets-total")).toHaveText("Rp 0");
  await expect(page.getByText("Rahasia Dinda")).toHaveCount(0);
});
