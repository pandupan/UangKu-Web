// biome-ignore-all lint/performance/noAwaitInLoops: langkah tes memang harus berurutan
import type { Page } from "@playwright/test";
import { expect, expectNoSideScroll, PASSWORD, test } from "./visitor";

const JOIN_PATH = "/couple?join=ABCD2345";
const JOIN_NEXT = `next=${encodeURIComponent(JOIN_PATH)}`;

async function fillRegister(page: Page) {
  const email = `tes-${crypto.randomUUID()}@uangku.test`;
  await page.getByLabel("Nama panggilan").fill("Dinda");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Kata sandi", { exact: true }).fill(PASSWORD);
  await page.getByTestId("register-submit").click();
  return email;
}

async function fillLogin(page: Page, email: string, password = PASSWORD) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Kata sandi", { exact: true }).fill(password);
  await page.getByTestId("login-submit").click();
}

async function getJson(page: Page, path: string) {
  return (await page.request.get(path)).json();
}

test.describe("daftar", () => {
  test("lalu mengisi uang tunai", async ({ page }) => {
    await page.goto("/register");
    await fillRegister(page);
    await expect(page).toHaveURL("/mulai");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Uang tunaimu sekarang berapa?"
    );
    await expectNoSideScroll(page);
    await page.getByLabel("Uang tunai").fill("325000");
    await page.getByTestId("start-submit").click();
    await expect(page).toHaveURL("/dashboard");

    const { wallets } = await getJson(page, "/api/wallets");
    expect(wallets).toHaveLength(1);
    expect(wallets[0]).toMatchObject({ type: "CASH", balance: 325_000 });
    // Saldo awal bukan pemasukan.
    const { transactions } = await getJson(page, "/api/transactions");
    expect(transactions).toHaveLength(0);
  });

  test("lalu melewati uang tunai", async ({ page }) => {
    await page.goto("/register");
    await fillRegister(page);
    await page.getByTestId("start-skip").click();
    await expect(page).toHaveURL("/dashboard");
    const { wallets } = await getJson(page, "/api/wallets");
    expect(wallets[0].balance).toBe(0);
  });

  test("dari tautan undangan tetap sampai ke undangannya", async ({ page }) => {
    await page.goto(JOIN_PATH);
    await expect(page).toHaveURL(`/login?${JOIN_NEXT}`);
    await page.getByTestId("login-register-link").click();
    await expect(page).toHaveURL(`/register?${JOIN_NEXT}`);
    await fillRegister(page);
    await expect(page).toHaveURL(`/mulai?${JOIN_NEXT}`);
    await page.getByTestId("start-skip").click();
    await expect(page).toHaveURL(JOIN_PATH);
  });

  test("menunjukkan kolom yang perlu dibetulkan", async ({ page, user }) => {
    await page.goto("/register");
    const error = page.getByTestId("register-error");
    await page.getByTestId("register-submit").click();
    await expect(error).toHaveText("Isi nama panggilanmu.");
    await expect(page.getByLabel("Nama panggilan")).toBeFocused();

    await page.getByLabel("Nama panggilan").fill("Dinda");
    await page.getByLabel("Email").fill("dinda@");
    await page.getByTestId("register-submit").click();
    await expect(error).toContainText("Isi alamat emailmu");
    await expect(page.getByLabel("Nama panggilan")).toHaveValue("Dinda");

    await page.getByLabel("Email").fill(user.email);
    await page.getByLabel("Kata sandi", { exact: true }).fill("pendek");
    await page.getByTestId("register-submit").click();
    await expect(error).toHaveText("Kata sandinya minimal 8 karakter.");

    await page.getByLabel("Kata sandi", { exact: true }).fill(PASSWORD);
    await page.getByTestId("register-submit").click();
    await expect(error).toContainText("sudah terdaftar");
    await expect(page.getByLabel("Email")).toHaveAttribute(
      "aria-invalid",
      "true"
    );
  });
});

test.describe("masuk", () => {
  test("salah lalu benar", async ({ page, user }) => {
    await page.goto("/login");
    await fillLogin(page, user.email, "salah-sekali");
    await expect(page.getByTestId("login-error")).toContainText(
      "Email atau kata sandinya salah"
    );
    await expect(page.getByLabel("Email")).toHaveValue(user.email);
    await fillLogin(page, user.email);
    await expect(page).toHaveURL("/dashboard");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Dinda"
    );
  });

  test("kata sandi bisa dilihat, dan kolomnya dikenali pengelola sandi", async ({
    page,
  }) => {
    await page.goto("/login");
    const password = page.getByLabel("Kata sandi", { exact: true });
    await expect(password).toHaveAttribute("autocomplete", "current-password");
    await expect(page.getByLabel("Email")).toHaveAttribute(
      "autocomplete",
      "username"
    );
    await password.fill("rahasia");
    await expect(password).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Lihat kata sandi" }).click();
    await expect(password).toHaveAttribute("type", "text");
    await expect(password).toHaveValue("rahasia");
  });

  test("dari tautan teman tetap sampai ke tujuannya", async ({
    page,
    user,
  }) => {
    const path = "/friends?add=ABCD2345";
    await page.goto(path);
    await fillLogin(page, user.email);
    await expect(page).toHaveURL(path);
  });

  test("tujuan ke situs lain diabaikan", async ({ baseURL, page, user }) => {
    // Bentuk lainnya diuji di `src/lib/__tests__/site.test.ts`.
    for (const next of ["//jahat.example/dashboard", "/\\jahat.example"]) {
      const query = `next=${encodeURIComponent(next)}`;
      // Yang sudah masuk langsung dialihkan oleh server.
      await user.page.goto(`/login?${query}`);
      await expect(user.page, next).toHaveURL("/dashboard");
      await page.goto(`/login?${query}`);
      await expect(page.getByTestId("login-register-link")).toHaveAttribute(
        "href",
        "/register"
      );
      // Tautan "Lewati dulu" dan formulirnya memakai aturan yang sama.
      await user.page.goto(`/mulai?${query}`);
      await expect(user.page.getByTestId("start-skip")).toHaveAttribute(
        "href",
        "/dashboard"
      );
    }
    await fillLogin(page, user.email);
    await expect(page).toHaveURL(`${baseURL}/dashboard`);
  });

  test("yang sudah masuk tidak melihat formulir", async ({ user }) => {
    for (const path of ["/login", "/register"]) {
      const response = await user.page.request.get(path, { maxRedirects: 0 });
      expect(response.status()).toBe(307);
      expect(response.headers().location).toBe("/dashboard");
    }
    await user.page.goto(`/login?${JOIN_NEXT}`);
    await expect(user.page).toHaveURL(JOIN_PATH);
  });

  test("cookie basi tidak membuat halaman saling melempar", async ({
    baseURL,
    page,
  }) => {
    await page.context().addCookies([
      {
        name: "better-auth.session_token",
        value: "basi.basi",
        url: baseURL,
      },
    ]);
    await page.goto("/transactions?type=EXPENSE");
    await expect(page).toHaveURL(
      `/login?next=${encodeURIComponent("/transactions?type=EXPENSE")}`
    );
    await expect(page.getByTestId("login-submit")).toBeVisible();
  });

  test("tombol yang ditekan sebelum halaman siap tetap bekerja", async ({
    page,
    user,
  }) => {
    const { promise: ready, resolve: release } = Promise.withResolvers<void>();
    await page.route("**/*.js", async (route) => {
      await ready;
      await route.continue();
    });
    await page.goto("/login", { waitUntil: "commit" });
    await fillLogin(page, user.email);
    release();
    await expect(page).toHaveURL("/dashboard");
  });

  test("Google membawa tujuan, dan gagalnya dijelaskan", async ({ page }) => {
    let sent: Record<string, string> = {};
    await page.route("**/api/auth/sign-in/social", async (route) => {
      sent = route.request().postDataJSON();
      await route.fulfill({
        status: 404,
        json: { code: "PROVIDER_NOT_FOUND" },
      });
    });
    await page.goto(`/login?${JOIN_NEXT}`);
    await page.getByTestId("login-google-btn").click();
    await expect(page.getByTestId("login-google-error")).toContainText(
      "sedang tidak tersedia"
    );
    expect(sent).toMatchObject({
      callbackURL: JOIN_PATH,
      errorCallbackURL: `/login?${JOIN_NEXT}`,
      newUserCallbackURL: `/mulai?${JOIN_NEXT}`,
      provider: "google",
    });
    await page.goto("/login?error=access_denied");
    await expect(page.getByTestId("login-google-error")).toContainText(
      "belum berhasil"
    );
  });
});

test.describe("lupa kata sandi", () => {
  test("jawabannya sama untuk email terdaftar dan tidak", async ({
    page,
    user,
  }) => {
    await page.goto("/login");
    await page.getByTestId("login-forgot-link").click();
    await expect(page).toHaveURL("/forgot-password");
    for (const email of [user.email, "tidak-ada@uangku.test"]) {
      await page.getByLabel("Email").fill(email);
      await page.getByTestId("forgot-submit").click();
      await expect(page.getByTestId("forgot-success")).toContainText(
        `Kalau ${email} terdaftar`
      );
      await page.getByTestId("forgot-again").click();
    }
  });

  test("tautan yang salah ditolak dan bisa minta yang baru", async ({
    page,
  }) => {
    await page.goto("/reset-password");
    await expect(page.getByTestId("reset-invalid-token")).toBeVisible();

    await page.goto("/reset-password?token=karangan");
    await page.getByLabel("Kata sandi baru").fill("pendek");
    await page.getByTestId("reset-submit").click();
    await expect(page.getByTestId("reset-error")).toContainText("minimal 8");
    await page.getByLabel("Kata sandi baru").fill("SandiBaru123");
    await page.getByTestId("reset-submit").click();
    await expect(page.getByTestId("reset-error")).toContainText(
      "sudah tidak berlaku"
    );
    await page.getByTestId("reset-new-link").click();
    await expect(page).toHaveURL("/forgot-password");
  });
});
