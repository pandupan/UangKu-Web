import { mkdirSync } from "node:fs";
import path from "node:path";
import type { BrowserContext, Page, Response } from "@playwright/test";
import { expect, test } from "@playwright/test";

/**
 * Valid 1x1 bright-yellow PNG binary (67 bytes) for upload tests
 * (settlement proof & profile avatar) so zero binary fixtures need to be checked in.
 */
const SAMPLE_PNG_BUFFER = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

/**
 * Minimal valid 0.1s 8kHz mono silent WAV header + PCM payload for testing
 * POST /api/voice/transcribe multipart upload validation & Workers AI STT behavior.
 */
function createSilentWavBuffer(): Buffer {
  const sampleRate = 8000;
  const numSamples = 800;
  const dataSize = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataSize, 40);
  return buffer;
}

interface WalletSummary {
  balance: number;
  id: string;
  isArchived: boolean;
  isSharedWithPartner: boolean;
  name: string;
  type: string;
}

interface CategorySummary {
  id: string;
  kind: string;
  name: string;
}

interface PageErrorTracker {
  pageErrors: string[];
  serverErrors: string[];
}

const INVITE_CODE_REGEX = /Kode:\s*(?<code>[A-Z0-9]{6,8})/u;
const DASHBOARD_URL_REGEX = /\/dashboard/u;
const REGISTER_URL_REGEX = /\/register/u;
const LANDING_HEADING_REGEX = /Catat Keuangan & Patungan/iu;
const GEMINI_MODEL_REGEX = /gemini/iu;
const SCREENSHOT_DIR = process.env.E2E_SCREENSHOT_DIR || "";

function attachErrorTrackers(
  page: Page,
  label: string,
  tracker: PageErrorTracker
): void {
  page.on("pageerror", (error) => {
    tracker.pageErrors.push(`[${label}] ${error.message}`);
  });

  page.on("response", (response: Response) => {
    const status = response.status();
    if (status < 500) {
      return;
    }
    const url = response.url();
    // Local offline Miniflare / unauthenticated remote AI binding returns documented 503 STT_UNAVAILABLE
    if (url.includes("/api/voice/transcribe") && status === 503) {
      return;
    }
    tracker.serverErrors.push(`[${label}] HTTP ${status} ${url}`);
  });
}

async function captureDesktopScreenshot(
  page: Page,
  filename: string,
  fullPage = false
): Promise<void> {
  if (!SCREENSHOT_DIR) {
    return;
  }
  mkdirSync(SCREENSHOT_DIR, { recursive: true });
  // Wait for web fonts & NumberTicker reel transitions (~900ms) to finish settling cleanly
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1100);
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, filename),
    fullPage,
  });
}

async function fetchWallets(page: Page): Promise<WalletSummary[]> {
  const res = await page.request.get("/api/wallets");
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { wallets: WalletSummary[] };
  return body.wallets;
}

async function findWalletByName(
  page: Page,
  name: string
): Promise<WalletSummary> {
  const wallets = await fetchWallets(page);
  const found = wallets.find((w) => w.name === name && !w.isArchived);
  expect(found, `Expected wallet "${name}" to exist`).toBeDefined();
  return found as WalletSummary;
}

async function fetchCategories(page: Page): Promise<CategorySummary[]> {
  const res = await page.request.get("/api/categories");
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { categories: CategorySummary[] };
  return body.categories;
}

async function registerUser(
  page: Page,
  params: { email: string; name: string; password: string }
): Promise<void> {
  await page.goto("/register", { waitUntil: "networkidle" });
  await page.getByTestId("register-name").fill(params.name);
  await page.getByTestId("register-email").fill(params.email);
  await page.getByTestId("register-password").fill(params.password);
  await page.getByTestId("register-submit").click();
  await expect(page).toHaveURL(DASHBOARD_URL_REGEX, { timeout: 20_000 });
  await expect(page.getByTestId("dashboard-page")).toBeVisible();
  await expect(page.getByText(`Halo, ${params.name}!`)).toBeVisible();
}

async function createWalletViaUI(
  page: Page,
  params: {
    balance: number;
    name: string;
    shareWithPartner?: boolean;
    type: "CASH" | "BANK" | "EWALLET";
  }
): Promise<WalletSummary> {
  await page.goto("/wallets", { waitUntil: "networkidle" });
  await expect(page.getByTestId("wallets-page")).toBeVisible();
  await page.getByTestId("wallets-add-btn").click();
  await expect(page.getByTestId("wallet-form-modal")).toBeVisible();

  await page.getByTestId("wallet-name-input").fill(params.name);
  await page.getByTestId(`wallet-type-${params.type}`).click();
  await page.getByTestId("wallet-balance-input").fill(String(params.balance));
  await page.getByTestId("wallet-submit-btn").click();
  await expect(page.getByTestId("wallet-form-modal")).toBeHidden();

  const created = await findWalletByName(page, params.name);
  await expect(page.getByTestId(`wallet-card-${created.id}`)).toBeVisible();

  if (params.shareWithPartner) {
    const shareToggle = page.getByTestId(`wallet-share-toggle-${created.id}`);
    await shareToggle.click();
    await expect
      .poll(
        async () =>
          (await findWalletByName(page, params.name)).isSharedWithPartner
      )
      .toBe(true);
  }

  return await findWalletByName(page, params.name);
}

test.describe
  .serial("UangKU — Full PRD E2E Verification (Journeys 1–6)", () => {
    const runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const userA = {
      name: "Andi Pratama",
      email: `andi.${runId}@uangku.test`,
      password: "PasswordAndi123!",
    };
    const userB = {
      name: "Sari Dewi",
      email: `sari.${runId}@uangku.test`,
      password: "PasswordSari123!",
    };

    let contextA: BrowserContext;
    let contextB: BrowserContext;
    let pageA: Page;
    let pageB: Page;
    let tracker: PageErrorTracker;

    let walletTunaiAId = "";
    let walletBcaAId = "";
    let coupleInviteCode = "";

    test.beforeAll(async ({ browser }) => {
      tracker = { pageErrors: [], serverErrors: [] };

      contextA = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        locale: "id-ID",
        timezoneId: "Asia/Jakarta",
      });
      contextB = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        locale: "id-ID",
        timezoneId: "Asia/Jakarta",
      });

      pageA = await contextA.newPage();
      pageB = await contextB.newPage();
      attachErrorTrackers(pageA, "UserA", tracker);
      attachErrorTrackers(pageB, "UserB", tracker);
    });

    test.afterAll(async () => {
      await contextA?.close();
      await contextB?.close();
    });

    test("Journey 1: Landing page (Pelesir), Register User A & User B, verify auto-seeded Tunai + 11 Indonesian categories", async () => {
      await pageA.goto("/", { waitUntil: "networkidle" });
      await expect(
        pageA.getByRole("heading", { name: LANDING_HEADING_REGEX })
      ).toBeVisible();
      await expect(pageA.getByTestId("hero-start-cta")).toBeVisible();
      await captureDesktopScreenshot(pageA, "01-landing.png", false);

      // Register User A via landing CTA
      await pageA.getByTestId("landing-register-link").click();
      await expect(pageA).toHaveURL(REGISTER_URL_REGEX);
      await pageA.getByTestId("register-name").fill(userA.name);
      await pageA.getByTestId("register-email").fill(userA.email);
      await pageA.getByTestId("register-password").fill(userA.password);
      await pageA.getByTestId("register-submit").click();
      await expect(pageA).toHaveURL(DASHBOARD_URL_REGEX, { timeout: 20_000 });
      await expect(pageA.getByTestId("dashboard-page")).toBeVisible();
      await expect(pageA.getByText(`Halo, ${userA.name}!`)).toBeVisible();

      // Verify auto-seeded Tunai wallet + 11 default Indonesian categories for User A
      const walletsA = await fetchWallets(pageA);
      expect(walletsA).toHaveLength(1);
      expect(walletsA[0]?.name).toBe("Tunai");
      expect(walletsA[0]?.type).toBe("CASH");
      expect(walletsA[0]?.balance).toBe(0);
      expect(walletsA[0]?.isSharedWithPartner).toBe(false);
      walletTunaiAId = walletsA[0]?.id ?? "";

      const categoriesA = await fetchCategories(pageA);
      expect(categoriesA).toHaveLength(11);
      expect(categoriesA.filter((c) => c.kind === "EXPENSE")).toHaveLength(7);
      expect(categoriesA.filter((c) => c.kind === "INCOME")).toHaveLength(4);
      expect(categoriesA.map((c) => c.name)).toContain("Makan & Minum");
      expect(categoriesA.map((c) => c.name)).toContain("Gaji");

      // Register User B in separate session context
      await registerUser(pageB, userB);

      const walletsB = await fetchWallets(pageB);
      expect(walletsB).toHaveLength(1);
      expect(walletsB[0]?.name).toBe("Tunai");
      expect(walletsB[0]?.balance).toBe(0);

      const categoriesB = await fetchCategories(pageB);
      expect(categoriesB).toHaveLength(11);
    });

    test("Journey 2: Multi-Dompet (BCA), Income Rp 1.000.000, Expense, Transfer (no cashflow inflation), and Monthly Anggaran", async () => {
      // Add second wallet: BCA
      const bcaWallet = await createWalletViaUI(pageA, {
        name: "BCA",
        type: "BANK",
        balance: 0,
      });
      walletBcaAId = bcaWallet.id;

      // Record Income Rp 1.000.000 into Tunai
      await pageA.getByTestId("nav-quick-add-btn").click();
      await expect(pageA.getByTestId("transaction-modal")).toBeVisible();
      await pageA.getByTestId("tx-type-INCOME").click();
      await pageA.getByTestId("tx-amount-input").fill("1000000");
      await pageA.getByTestId("tx-description-input").fill("Gaji Bulanan Andi");
      await pageA.getByTestId("tx-wallet-select").selectOption(walletTunaiAId);
      const categoriesA = await fetchCategories(pageA);
      const gajiCat = categoriesA.find(
        (c) => c.name === "Gaji" && c.kind === "INCOME"
      );
      const makanCat = categoriesA.find(
        (c) => c.name === "Makan & Minum" && c.kind === "EXPENSE"
      );
      expect(gajiCat).toBeDefined();
      expect(makanCat).toBeDefined();
      await pageA
        .getByTestId("tx-category-select")
        .selectOption(gajiCat?.id ?? "");
      await pageA.getByTestId("tx-submit-btn").click();
      await expect(pageA.getByTestId("transaction-modal")).toBeHidden();

      await expect(
        pageA.getByTestId(`wallet-balance-${walletTunaiAId}`)
      ).toHaveText("Rp 1.000.000");

      // Record Expense Rp 150.000 from Tunai (Makan & Minum)
      await pageA.getByTestId("nav-quick-add-btn").click();
      await expect(pageA.getByTestId("transaction-modal")).toBeVisible();
      await pageA.getByTestId("tx-type-EXPENSE").click();
      await pageA.getByTestId("tx-amount-input").fill("150000");
      await pageA
        .getByTestId("tx-description-input")
        .fill("Makan Siang Kantor");
      await pageA.getByTestId("tx-wallet-select").selectOption(walletTunaiAId);
      await pageA
        .getByTestId("tx-category-select")
        .selectOption(makanCat?.id ?? "");
      await pageA.getByTestId("tx-submit-btn").click();
      await expect(pageA.getByTestId("transaction-modal")).toBeHidden();

      await expect(
        pageA.getByTestId(`wallet-balance-${walletTunaiAId}`)
      ).toHaveText("Rp 850.000");

      // Transfer Rp 250.000 from Tunai -> BCA
      await pageA.getByTestId("wallets-transfer-btn").click();
      await expect(pageA.getByTestId("transfer-modal")).toBeVisible();
      await pageA
        .getByTestId("transfer-source-select")
        .selectOption(walletTunaiAId);
      await pageA
        .getByTestId("transfer-target-select")
        .selectOption(walletBcaAId);
      await pageA.getByTestId("transfer-amount-input").fill("250000");
      await pageA.getByTestId("transfer-submit-btn").click();
      await expect(pageA.getByTestId("transfer-modal")).toBeHidden();

      // Both wallet balances exact: Tunai Rp 600.000, BCA Rp 250.000
      await expect(
        pageA.getByTestId(`wallet-balance-${walletTunaiAId}`)
      ).toHaveText("Rp 600.000");
      await expect(
        pageA.getByTestId(`wallet-balance-${walletBcaAId}`)
      ).toHaveText("Rp 250.000");

      // Create monthly Anggaran Rp 200.000 for Makan & Minum (spent Rp 150.000 -> 75% WARNING)
      await pageA.getByTestId("budgets-add-btn").click();
      await expect(pageA.getByTestId("budget-form-modal")).toBeVisible();
      await pageA
        .getByTestId("budget-category-select")
        .selectOption(makanCat?.id ?? "");
      await pageA.getByTestId("budget-limit-input").fill("200000");
      await pageA.getByTestId("budget-submit-btn").click();
      await expect(pageA.getByTestId("budget-form-modal")).toBeHidden();

      await expect(pageA.getByText("Hampir Penuh · 75%")).toBeVisible();
      await expect(
        pageA.getByText("Sisa Rp 50.000 / Rp 200.000")
      ).toBeVisible();

      await captureDesktopScreenshot(pageA, "03-wallets-budgets.png", false);

      // Verify Transfer did NOT inflate Pemasukan or Pengeluaran on Dashboard
      await pageA.getByTestId("nav-dashboard").click();
      await expect(pageA.getByTestId("dashboard-page")).toBeVisible();
      await expect(pageA.getByTestId("dashboard-income-amount")).toHaveText(
        "Rp 1.000.000"
      );
      await expect(pageA.getByTestId("dashboard-expense-amount")).toHaveText(
        "Rp 150.000"
      );
      await expect(pageA.getByTestId("dashboard-total-balance")).toContainText(
        "850.000"
      );
    });

    test("Journey 3: External Piutang & Hutang accounting (ADR 0005 Skenario 3)", async () => {
      await pageA.getByTestId("nav-transactions").click();
      await expect(pageA.getByTestId("transactions-page")).toBeVisible();

      // Baseline Tunai = Rp 600.000
      expect((await findWalletByName(pageA, "Tunai")).balance).toBe(600_000);

      // 1. Record external Piutang to "Budi" Rp 100.000 -> Tunai drops immediately to Rp 500.000
      await pageA.getByTestId("transactions-add-btn").click();
      await expect(pageA.getByTestId("transaction-modal")).toBeVisible();
      await pageA.getByTestId("tx-type-RECEIVABLE").click();
      await pageA.getByTestId("tx-amount-input").fill("100000");
      await pageA.getByTestId("tx-description-input").fill("Piutang ke Budi");
      await pageA.getByTestId("tx-wallet-select").selectOption(walletTunaiAId);
      await pageA.getByTestId("tx-counterparty-input").fill("Budi");
      await pageA.getByTestId("tx-submit-btn").click();
      await expect(pageA.getByTestId("transaction-modal")).toBeHidden();

      const piutangRow = pageA
        .locator('[data-testid^="transaction-row-"]')
        .filter({ hasText: "Piutang ke Budi" });
      await expect(piutangRow).toBeVisible();
      await expect(piutangRow).toContainText("Belum Lunas");
      expect((await findWalletByName(pageA, "Tunai")).balance).toBe(500_000);

      // Mark Piutang Lunas -> Tunai increases back to Rp 600.000
      await piutangRow.locator('[data-testid^="tx-settle-btn-"]').click();
      await expect(pageA.getByTestId("settle-modal")).toBeVisible();
      await pageA
        .getByTestId("settle-wallet-select")
        .selectOption(walletTunaiAId);
      await pageA.getByTestId("settle-external-submit-btn").click();
      await expect(pageA.getByTestId("settle-modal")).toBeHidden();

      await expect(piutangRow).toContainText("Lunas");
      expect((await findWalletByName(pageA, "Tunai")).balance).toBe(600_000);

      // 2. Record external Hutang to "Toko" Rp 50.000 -> wallet does NOT change on creation
      await pageA.getByTestId("transactions-add-btn").click();
      await expect(pageA.getByTestId("transaction-modal")).toBeVisible();
      await pageA.getByTestId("tx-type-DEBT").click();
      await pageA.getByTestId("tx-amount-input").fill("50000");
      await pageA.getByTestId("tx-description-input").fill("Hutang ke Toko");
      await pageA.getByTestId("tx-counterparty-input").fill("Toko");
      await pageA.getByTestId("tx-submit-btn").click();
      await expect(pageA.getByTestId("transaction-modal")).toBeHidden();

      const hutangRow = pageA
        .locator('[data-testid^="transaction-row-"]')
        .filter({ hasText: "Hutang ke Toko" });
      await expect(hutangRow).toBeVisible();
      await expect(hutangRow).toContainText("Belum Lunas");
      expect((await findWalletByName(pageA, "Tunai")).balance).toBe(600_000);
      expect((await findWalletByName(pageA, "BCA")).balance).toBe(250_000);

      // Mark Hutang Lunas from Tunai -> Tunai drops to Rp 550.000
      await hutangRow.locator('[data-testid^="tx-settle-btn-"]').click();
      await expect(pageA.getByTestId("settle-modal")).toBeVisible();
      await pageA
        .getByTestId("settle-wallet-select")
        .selectOption(walletTunaiAId);
      await pageA.getByTestId("settle-external-submit-btn").click();
      await expect(pageA.getByTestId("settle-modal")).toBeHidden();

      await expect(hutangRow).toContainText("Lunas");
      expect((await findWalletByName(pageA, "Tunai")).balance).toBe(550_000);
    });

    test("Journey 4: Couple Space, Patungan 50/50 (zero double-count), Two-Way Konfirmasi Pelunasan + PNG Proof, & Unpair Archive", async () => {
      // User A creates Ruang Pasangan & reads inviteCode
      await pageA.getByTestId("nav-couple").click();
      await expect(pageA.getByTestId("couple-empty-state")).toBeVisible();
      await pageA.getByTestId("couple-create-name-input").fill("Rumah Kita");
      await pageA.getByTestId("couple-create-submit-btn").click();
      await expect(pageA.getByTestId("couple-space-title")).toHaveText(
        "Rumah Kita"
      );

      const inviteText = await pageA
        .getByTestId("couple-invite-code-copy")
        .innerText();
      const match = INVITE_CODE_REGEX.exec(inviteText);
      const parsedCode = match?.groups?.code ?? "";
      expect(
        parsedCode,
        `Could not parse invite code from "${inviteText}"`
      ).toBeTruthy();
      coupleInviteCode = parsedCode;

      // User B joins Ruang Pasangan via inviteCode
      await pageB.getByTestId("nav-couple").click();
      await expect(pageB.getByTestId("couple-empty-state")).toBeVisible();
      await pageB.getByTestId("couple-join-code-input").fill(coupleInviteCode);
      await pageB.getByTestId("couple-join-submit-btn").click();
      await expect(pageB.getByTestId("couple-space-title")).toHaveText(
        "Rumah Kita"
      );

      // User A & User B each create a shared personal wallet with Rp 1.000.000 (Total = Rp 2.000.000)
      const sharedWalletA = await createWalletViaUI(pageA, {
        name: "Tabungan A",
        type: "BANK",
        balance: 1_000_000,
        shareWithPartner: true,
      });
      const sharedWalletB = await createWalletViaUI(pageB, {
        name: "Tabungan B",
        type: "BANK",
        balance: 1_000_000,
        shareWithPartner: true,
      });

      // Verify Couple Dashboard starts at Rp 2.000.000 & Rp 0 Pengeluaran Bersama
      await pageA.getByTestId("nav-couple").click();
      await expect(
        pageA.getByTestId("couple-total-shared-balance")
      ).toContainText("2.000.000");
      await expect(pageA.getByTestId("couple-total-shared-expense")).toHaveText(
        "Rp 0"
      );

      // User A logs Patungan 50/50 Rp 100.000 from Tabungan A
      await pageA.getByTestId("couple-add-patungan-btn").click();
      await expect(pageA.getByTestId("transaction-modal")).toBeVisible();
      await pageA.getByTestId("tx-amount-input").fill("100000");
      await pageA
        .getByTestId("tx-description-input")
        .fill("Makan Malam Berdua");
      await pageA
        .getByTestId("tx-wallet-select")
        .selectOption(sharedWalletA.id);
      await expect(pageA.getByTestId("tx-split-equal-btn")).toBeVisible();
      await pageA.getByTestId("tx-submit-btn").click();
      await expect(pageA.getByTestId("transaction-modal")).toBeHidden();

      // Verify ZERO double-count on Couple Dashboard
      await expect(
        pageA.getByTestId("couple-total-shared-balance")
      ).toContainText("1.900.000");
      await expect(pageA.getByTestId("couple-total-shared-expense")).toHaveText(
        "Rp 100.000"
      );
      await expect(pageA.getByTestId("couple-net-debt-text")).toHaveText(
        `${userB.name} berhutang Rp 50.000 ke ${userA.name}`
      );
      expect((await findWalletByName(pageA, "Tabungan A")).balance).toBe(
        900_000
      );
      expect((await findWalletByName(pageB, "Tabungan B")).balance).toBe(
        1_000_000
      );

      // User B opens /couple & clicks Tandai Sudah Bayar with optional PNG Lampiran Bukti
      await pageB.getByTestId("nav-couple").click();
      await expect(
        pageB.getByTestId("couple-total-shared-balance")
      ).toContainText("1.900.000");
      await expect(pageB.getByTestId("couple-total-shared-expense")).toHaveText(
        "Rp 100.000"
      );

      const markPaidBtn = pageB
        .locator('[data-testid^="couple-mark-paid-btn-"]')
        .first();
      await expect(markPaidBtn).toBeVisible();
      await markPaidBtn.click();
      await expect(pageB.getByTestId("settle-modal")).toBeVisible();

      await pageB
        .getByTestId("settle-wallet-select")
        .selectOption(sharedWalletB.id);

      const uploadResponsePromise = pageB.waitForResponse(
        (res) =>
          res.url().includes("/api/files/upload") &&
          res.request().method() === "POST"
      );
      await pageB.getByTestId("settle-proof-input").setInputFiles({
        name: "bukti-pelunasan.png",
        mimeType: "image/png",
        buffer: SAMPLE_PNG_BUFFER,
      });
      const uploadResponse = await uploadResponsePromise;
      expect(uploadResponse.status()).toBe(201);
      const uploadJson = (await uploadResponse.json()) as {
        key: string;
        url: string;
      };
      expect(uploadJson.url).toContain("/api/files/");

      // Verify uploaded proof image loads via /api/files/... with HTTP 200
      const proofFetch = await pageB.request.get(uploadJson.url);
      expect(proofFetch.status()).toBe(200);
      expect(proofFetch.headers()["content-type"]).toContain("image/png");

      await expect(pageB.getByText("Lampiran Bukti terunggah")).toBeVisible();
      await pageB.getByTestId("settle-mark-paid-submit-btn").click();
      await expect(pageB.getByTestId("settle-modal")).toBeHidden();

      // Verify Menunggu Konfirmasi status & ZERO wallet mutation yet
      await expect(
        pageB.getByText("Menunggu Konfirmasi").first()
      ).toBeVisible();
      expect((await findWalletByName(pageA, "Tabungan A")).balance).toBe(
        900_000
      );
      expect((await findWalletByName(pageB, "Tabungan B")).balance).toBe(
        1_000_000
      );

      // User A reloads /couple -> sees Konfirmasi Pelunasan banner
      await pageA.reload();
      await expect(
        pageA.getByTestId("couple-pending-confirmations-banner")
      ).toBeVisible();
      await captureDesktopScreenshot(pageA, "05-couple-dashboard.png", false);

      // Capture Dashboard Pribadi while active couple banner & pending badge are visible
      // Tunai (550k) + BCA (250k) + Tabungan A (900k, pre-confirmation) = Rp 1.700.000
      await pageA.getByTestId("nav-dashboard").click();
      await expect(pageA.getByTestId("dashboard-page")).toBeVisible();
      await expect(pageA.getByTestId("dashboard-total-balance")).toContainText(
        "1.700.000"
      );
      await captureDesktopScreenshot(pageA, "02-dashboard-pribadi.png", false);

      // User A returns to /couple and clicks Konfirmasi Terima
      await pageA.getByTestId("nav-couple").click();
      await expect(
        pageA.getByTestId("couple-pending-confirmations-banner")
      ).toBeVisible();
      await pageA
        .locator('[data-testid^="confirm-receive-btn-"]')
        .first()
        .click();
      await expect(pageA.getByTestId("settle-modal")).toBeVisible();

      // Verify settlement proof preview image rendered in confirmation modal
      const proofImg = pageA.locator(
        '[data-testid="settle-modal"] img[alt="Lampiran Bukti Pelunasan"]'
      );
      await expect(proofImg).toBeVisible();
      await expect
        .poll(() =>
          proofImg.evaluate(
            (img: HTMLImageElement) => img.complete && img.naturalWidth > 0
          )
        )
        .toBe(true);

      await pageA
        .getByTestId("settle-wallet-select")
        .selectOption(sharedWalletA.id);
      await pageA.getByTestId("settle-confirm-btn").click();
      await expect(pageA.getByTestId("settle-modal")).toBeHidden();

      // Verify settled balances & ZERO double-counting post-settlement
      await expect(
        pageA.getByTestId("couple-pending-confirmations-banner")
      ).toBeHidden();
      await expect(
        pageA.getByTestId("couple-total-shared-balance")
      ).toContainText("1.900.000");
      await expect(pageA.getByTestId("couple-total-shared-expense")).toHaveText(
        "Rp 100.000"
      );
      await expect(pageA.getByTestId("couple-net-debt-text")).toContainText(
        "Sudah impas!"
      );

      expect((await findWalletByName(pageA, "Tabungan A")).balance).toBe(
        950_000
      );
      expect((await findWalletByName(pageB, "Tabungan B")).balance).toBe(
        950_000
      );

      // Trigger Keluar dari Ruang Pasangan (Unpair) -> verify Arsip Ruang Pasangan
      await pageA.getByTestId("couple-unpair-open-btn").click();
      await expect(pageA.getByTestId("couple-unpair-modal")).toBeVisible();
      await pageA.getByTestId("couple-unpair-confirm-btn").click();
      await expect(pageA.getByTestId("couple-unpair-modal")).toBeHidden();

      await expect(pageA.getByTestId("couple-empty-state")).toBeVisible();
      await expect(pageA.getByTestId("couple-archive-section")).toBeVisible();
      await expect(pageA.getByTestId("couple-archive-section")).toContainText(
        "Rumah Kita"
      );
      await expect(pageA.getByTestId("couple-archive-section")).toContainText(
        "Arsip (Baca-Saja)"
      );
      await expect(pageA.getByTestId("couple-archive-section")).toContainText(
        "Makan Malam Berdua"
      );

      // Verify User B also sees read-only archived history
      await pageB.reload();
      await expect(pageB.getByTestId("couple-archive-section")).toBeVisible();
      await expect(pageB.getByTestId("couple-archive-section")).toContainText(
        "Rumah Kita"
      );
    });

    test("Journey 5: Catatan Suara AI (POST /api/voice/transcribe + live Gemini Flash categorize + Kartu Konfirmasi inline edit & save)", async () => {
      // 1. Verify POST /api/voice/transcribe handles invalid & audio uploads cleanly (never unhandled 500)
      const missingFieldRes = await pageA.request.post(
        "/api/voice/transcribe",
        {
          multipart: { note: "missing audio" },
        }
      );
      expect(missingFieldRes.status()).toBe(400);

      const wavRes = await pageA.request.post("/api/voice/transcribe", {
        multipart: {
          audio: {
            name: "silence.wav",
            mimeType: "audio/wav",
            buffer: createSilentWavBuffer(),
          },
        },
      });
      expect([200, 422, 503]).toContain(wavRes.status());
      const wavBody = (await wavRes.json()) as Record<string, unknown>;
      if (wavRes.status() === 200) {
        expect(wavBody.provider).toBe("cloudflare-whisper");
      } else if (wavRes.status() === 503) {
        expect(wavBody.code).toBe("STT_UNAVAILABLE");
      } else {
        expect(wavBody.code).toBe("EMPTY_TRANSCRIPT");
      }

      // 2. Navigate to /dashboard and open global Catat Suara modal
      await pageA.getByTestId("nav-dashboard").click();
      await expect(pageA.getByTestId("dashboard-page")).toBeVisible();
      const tunaiBefore = (await findWalletByName(pageA, "Tunai")).balance;
      expect(tunaiBefore).toBe(550_000);

      await pageA.getByTestId("open-voice-modal-btn").click();
      await expect(pageA.getByTestId("voice-modal")).toBeVisible();

      const utterance = "Beli kopi susu 25rb pakai Tunai dan Budi pinjam 50rb";
      await pageA.getByTestId("voice-transcript-input").fill(utterance);

      const categorizePromise = pageA.waitForResponse(
        (res) =>
          res.url().includes("/api/voice/categorize") &&
          res.request().method() === "POST",
        { timeout: 35_000 }
      );
      await pageA.getByTestId("voice-categorize-btn").click();

      const categorizeRes = await categorizePromise;
      expect(categorizeRes.status()).toBe(200);
      const categorizeJson = (await categorizeRes.json()) as {
        drafts: Array<{ amount: number; description: string; type: string }>;
        model: string;
      };
      expect(categorizeJson.drafts.length).toBeGreaterThanOrEqual(2);
      expect(categorizeJson.model).toMatch(GEMINI_MODEL_REGEX);

      // Verify Kartu Konfirmasi renders editable drafts & pipeline step trace
      await expect(pageA.getByTestId("voice-draft-card-0")).toBeVisible();
      await expect(pageA.getByTestId("voice-draft-card-1")).toBeVisible();
      await expect(
        pageA.getByText("1. Whisper STT", { exact: true })
      ).toBeVisible();
      await expect(
        pageA.getByText("2. Gemini Flash", { exact: true })
      ).toBeVisible();
      await expect(
        pageA.getByText("3. Kartu Konfirmasi", { exact: true })
      ).toBeVisible();

      // Confirm ZERO wallet mutation before clicking Simpan Semua
      expect((await findWalletByName(pageA, "Tunai")).balance).toBe(
        tunaiBefore
      );

      await captureDesktopScreenshot(pageA, "06-voice-ai-modal.png", false);

      // Edit draft #0 inline: update description & amount to Rp 30.000, ensure both use Tunai
      await pageA
        .getByTestId("voice-draft-description-0")
        .fill("Kopi Susu Gula Aren AI");
      await pageA.getByTestId("voice-draft-amount-0").fill("30000");
      await pageA
        .getByTestId("voice-draft-wallet-0")
        .selectOption(walletTunaiAId);
      await pageA
        .getByTestId("voice-draft-wallet-1")
        .selectOption(walletTunaiAId);

      // Read draft #1 final amount in case Gemini extracted 50000
      const draft1Amount = Number(
        await pageA.getByTestId("voice-draft-amount-1").inputValue()
      );
      expect(draft1Amount).toBe(50_000);

      // Save all drafts
      await pageA.getByTestId("voice-save-drafts-btn").click();
      await expect(pageA.getByTestId("voice-modal")).toBeHidden();

      // Navigate to /transactions & verify persisted drafts + updated Tunai balance
      await pageA.getByTestId("nav-transactions").click();
      await expect(pageA.getByTestId("transactions-page")).toBeVisible();
      await expect(pageA.getByText("Kopi Susu Gula Aren AI")).toBeVisible();
      await expect(pageA.getByText("Rp 30.000").first()).toBeVisible();

      // Expected Tunai balance: 550.000 - 30.000 (expense) - 50.000 (receivable to Budi) = 470.000
      await expect
        .poll(async () => (await findWalletByName(pageA, "Tunai")).balance)
        .toBe(470_000);

      await captureDesktopScreenshot(
        pageA,
        "04-transactions-history.png",
        false
      );
    });

    test("Journey 6: Profile display name update, optional Avatar upload, reload persistence & zero console/5xx errors", async () => {
      await pageA.getByTestId("nav-settings").click();
      await expect(pageA.getByTestId("settings-page")).toBeVisible();

      // Upload optional avatar PNG
      const avatarUploadPromise = pageA.waitForResponse(
        (res) =>
          res.url().includes("/api/files/upload") &&
          res.request().method() === "POST"
      );
      await pageA.getByTestId("settings-avatar-input").setInputFiles({
        name: "avatar-andi.png",
        mimeType: "image/png",
        buffer: SAMPLE_PNG_BUFFER,
      });
      const avatarUploadRes = await avatarUploadPromise;
      expect(avatarUploadRes.status()).toBe(201);
      const avatarJson = (await avatarUploadRes.json()) as {
        key: string;
        url: string;
      };
      expect(avatarJson.url).toContain("/api/files/");

      const avatarFetch = await pageA.request.get(avatarJson.url);
      expect(avatarFetch.status()).toBe(200);
      expect(avatarFetch.headers()["content-type"]).toContain("image/png");

      await expect(pageA.getByTestId("settings-success")).toContainText(
        "Foto profil berhasil diperbarui"
      );

      // Update display name
      const updatedName = "Andi Pratama Verified";
      await pageA.getByTestId("settings-name-input").fill(updatedName);
      await pageA.getByTestId("settings-save-btn").click();
      await expect(pageA.getByTestId("settings-success")).toContainText(
        "Profil kamu berhasil disimpan"
      );

      // Reload and verify persisted display name & avatar
      await pageA.reload();
      await expect(pageA.getByTestId("settings-page")).toBeVisible();
      await expect(pageA.getByTestId("settings-name-input")).toHaveValue(
        updatedName
      );
      await expect(
        pageA.getByRole("heading", { name: updatedName })
      ).toBeVisible();

      // Verify persisted via /api/profile as well
      const profileRes = await pageA.request.get("/api/profile");
      expect(profileRes.status()).toBe(200);
      const profileBody = (await profileRes.json()) as {
        user: { image: string | null; name: string };
      };
      expect(profileBody.user.name).toBe(updatedName);
      expect(profileBody.user.image).toBe(avatarJson.key);

      // Assert ZERO uncaught pageerrors & ZERO unexpected HTTP 5xx across entire suite
      expect(tracker.pageErrors, "Uncaught page errors detected").toEqual([]);
      expect(
        tracker.serverErrors,
        "Unexpected HTTP 5xx responses detected"
      ).toEqual([]);
    });
  });
