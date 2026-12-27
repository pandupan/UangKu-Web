import { mkdirSync } from "node:fs";
import path from "node:path";
import type { BrowserContext, Page, Response } from "@playwright/test";
import { expect, test } from "@playwright/test";

/**
 * Valid 1x1 bright-yellow PNG binary (67 bytes) for upload tests
 * (wallet custom icon, settlement proof, & profile avatar).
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
  icon: string;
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

interface TransactionSummary {
  amount: number;
  date: string;
  description: string;
  id: string;
  partnerWalletId: string | null;
  splitMode: string;
  type: string;
}

interface PageErrorTracker {
  pageErrors: string[];
  serverErrors: string[];
}

const INVITE_CODE_REGEX = /Kode:\s*(?<code>[A-Z0-9]{6,8})/u;
const DASHBOARD_URL_REGEX = /\/dashboard/u;
const REGISTER_URL_REGEX = /\/register/u;
const FORGOT_PASSWORD_URL_REGEX = /\/forgot-password/u;
const HERO_BRAND_REGEX = /UangKU/u;
const HERO_TAGLINE_REGEX = /Catat keuangan semudah ngobrol\./iu;
const ISO_YMD_REGEX = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})$/u;
const FORBIDDEN_VOICE_JARGON = [
  "whisper",
  "gemini",
  "gemini-2.5-flash",
  "cloudflare-whisper",
  '"provider":',
  '"model":',
  "toolcall",
  "alasan ai",
  "% yakin",
  "2-tahap",
] as const;

const SCREENSHOT_DIR = process.env.E2E_SCREENSHOT_DIR || "";
const QA_SCREENSHOT_DIR = process.env.QA_SCREENSHOT_DIR || "";

function getTodayWibYmd(): string {
  const formatted = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  if (ISO_YMD_REGEX.test(formatted)) {
    return formatted;
  }
  const wib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const y = String(wib.getUTCFullYear()).padStart(4, "0");
  const m = String(wib.getUTCMonth() + 1).padStart(2, "0");
  const d = String(wib.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function shiftYmdDays(ymd: string, deltaDays: number): string {
  const match = ISO_YMD_REGEX.exec(ymd);
  if (!match?.groups) {
    return ymd;
  }
  const year = Number.parseInt(match.groups.year ?? "2026", 10);
  const month = Number.parseInt(match.groups.month ?? "1", 10);
  const day = Number.parseInt(match.groups.day ?? "1", 10);
  const shifted = new Date(Date.UTC(year, month - 1, day + deltaDays, 12));
  const y = String(shifted.getUTCFullYear()).padStart(4, "0");
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function pickSameMonthPastYmd(todayWib: string): string {
  const match = ISO_YMD_REGEX.exec(todayWib);
  const day = Number.parseInt(match?.groups?.day ?? "10", 10);
  if (day >= 4) {
    return shiftYmdDays(todayWib, -3);
  }
  if (day >= 2) {
    return shiftYmdDays(todayWib, -1);
  }
  return todayWib;
}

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

async function captureScreenshot(
  page: Page,
  filename: string,
  fullPage = false
): Promise<void> {
  if (!SCREENSHOT_DIR) {
    return;
  }
  mkdirSync(SCREENSHOT_DIR, { recursive: true });
  if (fullPage) {
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1100);
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, filename),
    fullPage,
  });
}

async function captureQaScreenshot(
  page: Page,
  filename: string,
  fullPage = false
): Promise<void> {
  if (!QA_SCREENSHOT_DIR) {
    return;
  }
  mkdirSync(QA_SCREENSHOT_DIR, { recursive: true });
  if (fullPage) {
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  await page.screenshot({
    path: path.join(QA_SCREENSHOT_DIR, filename),
    fullPage,
  });
}

async function assertDompetFilterSingleRow(
  page: Page,
  label: string
): Promise<void> {
  const pillIds = [
    "dompet-filter-all",
    "dompet-filter-bank",
    "dompet-filter-ewallet",
    "dompet-filter-investment",
  ];
  const tops = await Promise.all(
    pillIds.map(async (id) => {
      const box = await page.getByTestId(id).boundingBox();
      expect(box, `[${label}] Missing boundingBox for ${id}`).not.toBeNull();
      return box?.y ?? 0;
    })
  );
  const spread = Math.max(...tops) - Math.min(...tops);
  expect(
    spread,
    `[${label}] Expected all 4 #dompet filter pills on one row (y spread ${spread.toFixed(2)}px > 2px, tops=${tops.map((t) => t.toFixed(1)).join(",")})`
  ).toBeLessThanOrEqual(2);
}

async function assertDeduplicatedDashboardCtas(
  page: Page,
  label: string
): Promise<void> {
  await expect(
    page.getByTestId("nav-profile-link"),
    `[${label}] Expected nav-profile-link to be visible`
  ).toBeVisible();
  await Promise.all(
    [
      "nav-quick-add-btn",
      "open-voice-modal-btn",
      "dashboard-add-tx-btn",
      "dashboard-voice-btn",
    ].map((removedId) =>
      expect(
        page.getByTestId(removedId),
        `[${label}] Expected removed duplicate CTA ${removedId} to be absent`
      ).toHaveCount(0)
    )
  );
  await expect(
    page.getByTestId("floating-fab-btn"),
    `[${label}] Expected single FloatingFab button`
  ).toBeVisible();
}

function getPreviousMonthYmd(monthKey: string, day: number): string {
  const [yStr, mStr] = monthKey.split("-");
  const year = Number.parseInt(yStr ?? "2026", 10);
  const month = Number.parseInt(mStr ?? "12", 10);
  const prev = new Date(Date.UTC(year, month - 2, day, 12));
  return [
    String(prev.getUTCFullYear()).padStart(4, "0"),
    String(prev.getUTCMonth() + 1).padStart(2, "0"),
    String(prev.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

async function assertNoHorizontalOverflow(
  page: Page,
  label: string
): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `[${label}] Horizontal overflow detected (${metrics.scrollWidth} > ${metrics.innerWidth})`
  ).toBeLessThanOrEqual(metrics.innerWidth);
}

async function assertNoNativeSelectOrDate(
  page: Page,
  label: string
): Promise<void> {
  const nativeSelectCount = await page.locator("select").count();
  const nativeDateCount = await page.locator('input[type="date"]').count();
  expect(
    nativeSelectCount,
    `[${label}] Expected zero native <select> elements`
  ).toBe(0);
  expect(
    nativeDateCount,
    `[${label}] Expected zero native <input type="date"> elements`
  ).toBe(0);
}

async function assertNoVoiceTechnicalJargon(
  page: Page,
  label: string
): Promise<void> {
  const modalText = (
    await page.getByTestId("voice-modal").innerText()
  ).toLowerCase();
  for (const forbidden of FORBIDDEN_VOICE_JARGON) {
    expect(
      modalText,
      `[${label}] Forbidden technical jargon "${forbidden}" found in VoiceModal`
    ).not.toContain(forbidden);
  }
}

async function selectStickerOption(
  page: Page,
  triggerTestId: string,
  value: string
): Promise<void> {
  const trigger = page.getByTestId(triggerTestId);
  await expect(trigger).toBeVisible();
  await trigger.click();
  const option = page.getByTestId(`${triggerTestId}-option-${value}`);
  await expect(option).toBeVisible();
  await option.click();
}

async function openFabAction(
  page: Page,
  action: "voice" | "manual"
): Promise<void> {
  const fabBtn = page.getByTestId("floating-fab-btn");
  await expect(fabBtn).toBeVisible();
  await fabBtn.click();
  const actionBtn = page.getByTestId(
    action === "voice" ? "fab-voice-btn" : "fab-manual-btn"
  );
  await expect(actionBtn).toBeVisible();
  await expect(actionBtn).toBeEnabled();
  await actionBtn.click();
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
  await expect(page.getByTestId("register-google-btn")).toBeVisible();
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
    icon?: string;
    iconTab?: "bank" | "ewallet" | "investment" | "general";
    name: string;
    shareWithPartner?: boolean;
    type: "CASH" | "BANK" | "EWALLET" | "INVESTMENT";
    uploadPhoto?: boolean;
  }
): Promise<WalletSummary> {
  await page.goto("/wallets", { waitUntil: "networkidle" });
  await expect(page.getByTestId("wallets-page")).toBeVisible();
  await page.getByTestId("wallets-add-btn").click();
  await expect(page.getByTestId("wallet-form-modal")).toBeVisible();

  await page.getByTestId("wallet-name-input").fill(params.name);
  await selectStickerOption(page, "wallet-type-select", params.type);
  await page.getByTestId("wallet-balance-input").fill(String(params.balance));

  if (params.iconTab) {
    await page.getByTestId(`wallet-icon-tab-${params.iconTab}`).click();
  }
  if (params.icon) {
    await page.getByTestId(`wallet-icon-option-${params.icon}`).click();
  }

  if (params.uploadPhoto) {
    const uploadPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/files/upload") &&
        res.request().method() === "POST"
    );
    await page.getByTestId("wallet-icon-upload-input").setInputFiles({
      name: "dompet-custom.png",
      mimeType: "image/png",
      buffer: SAMPLE_PNG_BUFFER,
    });
    const uploadRes = await uploadPromise;
    expect(uploadRes.status()).toBe(201);
    const uploadJson = (await uploadRes.json()) as {
      key: string;
      url: string;
    };
    expect(uploadJson.url).toContain("/api/files/");
    const fileRes = await page.request.get(uploadJson.url);
    expect(fileRes.status()).toBe(200);
    expect(fileRes.headers()["content-type"]).toContain("image/png");
    await expect(page.getByText("Foto kustom aktif")).toBeVisible();
  }

  await page.getByTestId("wallet-submit-btn").click();
  await expect(page.getByTestId("wallet-form-modal")).toBeHidden();

  const created = await findWalletByName(page, params.name);
  await expect(page.getByTestId(`wallet-card-${created.id}`)).toBeVisible();

  if (params.uploadPhoto) {
    const walletImg = page
      .getByTestId(`wallet-card-${created.id}`)
      .locator("img")
      .first();
    await expect(walletImg).toBeVisible();
    await expect
      .poll(() =>
        walletImg.evaluate(
          (img: HTMLImageElement) => img.complete && img.naturalWidth > 0
        )
      )
      .toBe(true);
  }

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
  .serial("UangKU v2: Comprehensive E2E & Antislop Verification", () => {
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

    const todayWib = getTodayWibYmd();
    const currentMonth = todayWib.slice(0, 7);

    let contextA: BrowserContext;
    let contextB: BrowserContext;
    let mobileContext: BrowserContext;
    let pageA: Page;
    let pageB: Page;
    let mobilePage: Page;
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
      mobileContext = await browser.newContext({
        viewport: { width: 390, height: 844 },
        locale: "id-ID",
        timezoneId: "Asia/Jakarta",
      });

      pageA = await contextA.newPage();
      pageB = await contextB.newPage();
      mobilePage = await mobileContext.newPage();

      attachErrorTrackers(pageA, "UserA", tracker);
      attachErrorTrackers(pageB, "UserB", tracker);
      attachErrorTrackers(mobilePage, "Mobile", tracker);
    });

    test.afterAll(async () => {
      await contextA?.close();
      await contextB?.close();
      await mobileContext?.close();
    });

    test("Journey 1: Landing Page (Desktop & Mobile), Auth/OAuth/Reset UI, Registration & Single-User Couple Nav Hiding", async () => {
      // 1a. Landing Page Desktop (1440x900)
      await pageA.goto("/", { waitUntil: "networkidle" });
      const htmlLang = await pageA.locator("html").getAttribute("lang");
      expect(htmlLang).toBe("id");

      const h1 = pageA.locator("h1");
      await expect(h1).toHaveCount(1);
      await expect(h1).toContainText(HERO_BRAND_REGEX);
      await expect(h1).toContainText(HERO_TAGLINE_REGEX);
      await expect(pageA.getByTestId("hero-start-cta")).toBeVisible();

      // Verify section anchors & real target IDs + footer
      await Promise.all(
        ["kemudahan", "dompet", "pasangan", "ekspor"].map(async (anchor) => {
          await expect(
            pageA.locator(`header a[href="#${anchor}"]`).first()
          ).toBeVisible();
          await expect(pageA.locator(`#${anchor}`)).toBeAttached();
        })
      );
      await expect(pageA.locator("footer")).toBeVisible();

      // Zero horizontal overflow on desktop
      await assertNoHorizontalOverflow(pageA, "Landing Desktop");

      // Capture clean hero screenshot on Desktop
      await captureScreenshot(pageA, "01-landing-desktop.png", false);

      // Click interactive voice examples in hero
      await pageA.getByTestId("hero-voice-example-berdua").click();
      await expect(pageA.getByTestId("hero-voice-preview")).toContainText(
        "Jajan berdua"
      );
      await expect(pageA.getByTestId("hero-voice-preview")).toContainText(
        "-Rp 50.000"
      );

      await pageA.getByTestId("hero-voice-example-piutang").click();
      await expect(pageA.getByTestId("hero-voice-preview")).toContainText(
        "Pinjaman ke Budi"
      );
      await expect(pageA.getByTestId("hero-voice-preview")).toContainText(
        "Piutang"
      );

      await pageA.getByTestId("hero-voice-example-kopi").click();
      await expect(pageA.getByTestId("hero-voice-preview")).toContainText(
        "Kopi susu"
      );
      await expect(pageA.getByTestId("hero-voice-preview")).toContainText(
        "GoPay"
      );

      // Filter Bank / E-Wallet / Sekuritas tabs in #dompet
      const dompetSection = pageA.locator("#dompet");
      await pageA.getByTestId("dompet-filter-bank").click();
      await expect(dompetSection).toContainText("BCA");
      await expect(dompetSection).toContainText("Mandiri");

      await pageA.getByTestId("dompet-filter-ewallet").click();
      await expect(dompetSection).toContainText("GoPay");
      await expect(dompetSection).toContainText("OVO");
      await expect(dompetSection).toContainText("DANA");

      await pageA.getByTestId("dompet-filter-investment").click();
      await expect(dompetSection).toContainText("Bibit");
      await expect(dompetSection).toContainText("Stockbit");

      await pageA.getByTestId("dompet-filter-all").click();
      await expect(dompetSection).toContainText("BCA");
      await expect(dompetSection).toContainText("Bibit");

      // AFK #dompet assertions: single row at 1440x900, single honest note, zero repeated "Contoh saldo"
      await assertDompetFilterSingleRow(pageA, "Landing #dompet 1440x900");
      const dompetText = await dompetSection.innerText();
      expect(dompetText.toLowerCase()).toContain("contoh ilustrasi saldo");
      expect(dompetText.toLowerCase()).not.toContain("contoh saldo");

      // 1b. Landing Page Mobile (390x844) + Escape-closable mobile menu + zero overflow
      await mobilePage.goto("/", { waitUntil: "networkidle" });
      await assertNoHorizontalOverflow(mobilePage, "Landing Mobile");
      await captureScreenshot(mobilePage, "02-landing-mobile.png", false);

      await mobilePage.getByTestId("landing-mobile-menu-btn").click();
      await expect(mobilePage.locator("#mobile-nav-panel")).toBeVisible();
      await mobilePage.keyboard.press("Escape");
      await expect(mobilePage.locator("#mobile-nav-panel")).toBeHidden();

      // 1c. Auth & OAuth/Reset UI
      await pageA.goto("/login", { waitUntil: "networkidle" });
      await expect(pageA.getByTestId("login-google-btn")).toBeVisible();
      await pageA.getByTestId("login-forgot-link").click();
      await expect(pageA).toHaveURL(FORGOT_PASSWORD_URL_REGEX);

      // Forgot password validation & submission feedback
      await pageA.getByTestId("forgot-submit").click();
      await expect(pageA.getByTestId("forgot-error")).toBeVisible();
      await pageA.getByTestId("forgot-email").fill(userA.email);
      await pageA.getByTestId("forgot-submit").click();
      await expect(pageA.getByTestId("forgot-success")).toBeVisible();

      // Reset password invalid-token error state
      await pageA.goto("/reset-password", { waitUntil: "networkidle" });
      await expect(pageA.getByTestId("reset-invalid-token")).toBeVisible();
      await pageA.goto("/reset-password?error=INVALID_TOKEN", {
        waitUntil: "networkidle",
      });
      await expect(pageA.getByTestId("reset-invalid-token")).toBeVisible();

      // 1d. Register User A via landing CTA -> /register
      await pageA.goto("/", { waitUntil: "networkidle" });
      await pageA.getByTestId("landing-register-link").click();
      await expect(pageA).toHaveURL(REGISTER_URL_REGEX);
      await expect(pageA.getByTestId("register-google-btn")).toBeVisible();

      await pageA.getByTestId("register-name").fill(userA.name);
      await pageA.getByTestId("register-email").fill(userA.email);
      await pageA.getByTestId("register-password").fill(userA.password);
      await pageA.getByTestId("register-submit").click();
      await expect(pageA).toHaveURL(DASHBOARD_URL_REGEX, { timeout: 20_000 });
      await expect(pageA.getByTestId("dashboard-page")).toBeVisible();
      await expect(pageA.getByText(`Halo, ${userA.name}!`)).toBeVisible();

      // Verify auto-seeded Tunai + 11 Indonesian categories
      const walletsA = await fetchWallets(pageA);
      expect(walletsA).toHaveLength(1);
      expect(walletsA[0]?.name).toBe("Tunai");
      expect(walletsA[0]?.type).toBe("CASH");
      expect(walletsA[0]?.balance).toBe(0);
      walletTunaiAId = walletsA[0]?.id ?? "";

      const categoriesA = await fetchCategories(pageA);
      expect(categoriesA).toHaveLength(11);
      expect(categoriesA.filter((c) => c.kind === "EXPENSE")).toHaveLength(7);
      expect(categoriesA.filter((c) => c.kind === "INCOME")).toHaveLength(4);

      // Assert Pasangan link is HIDDEN when single
      await expect(pageA.getByTestId("nav-couple")).toHaveCount(0);

      // Assert Ruang Pasangan card sits at the VERY BOTTOM of /dashboard
      const coupleBanner = pageA.getByTestId("dashboard-couple-banner");
      await expect(coupleBanner).toBeVisible();
      await expect(
        pageA.getByTestId("dashboard-open-couple-link")
      ).toBeVisible();
      const isLastSection = await pageA
        .getByTestId("dashboard-page")
        .evaluate((root) => {
          const lastChild = root.lastElementChild;
          return (
            lastChild?.getAttribute("data-testid") === "dashboard-couple-banner"
          );
        });
      expect(
        isLastSection,
        "Expected Ruang Pasangan banner to be the very last section of /dashboard"
      ).toBe(true);

      await assertNoNativeSelectOrDate(pageA, "Dashboard");
      await assertDeduplicatedDashboardCtas(pageA, "Journey 1 Dashboard");

      // Register User B in separate session context
      await registerUser(pageB, userB);
      expect(await fetchWallets(pageB)).toHaveLength(1);
      expect(await fetchCategories(pageB)).toHaveLength(11);
      await expect(pageB.getByTestId("nav-couple")).toHaveCount(0);
    });

    test("Journey 2: Wallets (Brand Icons + INVESTMENT + Custom PNG), StickerSelect, StickerDatePicker Calendar, FAB, Transfer & Anggaran", async () => {
      // Create BCA bank wallet (bca icon)
      const bcaWallet = await createWalletViaUI(pageA, {
        name: "BCA",
        type: "BANK",
        iconTab: "bank",
        icon: "bca",
        balance: 0,
      });
      walletBcaAId = bcaWallet.id;
      expect(bcaWallet.icon).toBe("bca");

      // Create Bibit INVESTMENT wallet (bibit icon)
      const bibitWallet = await createWalletViaUI(pageA, {
        name: "Bibit",
        type: "INVESTMENT",
        iconTab: "investment",
        icon: "bibit",
        balance: 500_000,
      });
      expect(bibitWallet.type).toBe("INVESTMENT");
      expect(bibitWallet.icon).toBe("bibit");

      // Create custom photo wallet via WalletIconPicker upload -> verify <img> HTTP 200
      const customWallet = await createWalletViaUI(pageA, {
        name: "GoPay Pribadi",
        type: "EWALLET",
        balance: 100_000,
        uploadPhoto: true,
      });
      expect(customWallet.icon.startsWith("img:")).toBe(true);

      await assertNoNativeSelectOrDate(pageA, "Wallets Page");

      const categoriesA = await fetchCategories(pageA);
      const gajiCat = categoriesA.find(
        (c) => c.name === "Gaji" && c.kind === "INCOME"
      );
      const makanCat = categoriesA.find(
        (c) => c.name === "Makan & Minum" && c.kind === "EXPENSE"
      );
      expect(gajiCat).toBeDefined();
      expect(makanCat).toBeDefined();

      // Open TransactionModal via FloatingFab -> fab-manual-btn
      await openFabAction(pageA, "manual");
      await expect(pageA.getByTestId("transaction-modal")).toBeVisible();
      await assertNoNativeSelectOrDate(pageA, "TransactionModal (Income)");

      await pageA.getByTestId("tx-type-INCOME").click();
      await pageA.getByTestId("tx-amount-input").fill("1000000");
      await pageA.getByTestId("tx-description-input").fill("Gaji Bulanan Andi");
      await selectStickerOption(pageA, "tx-wallet-select", walletTunaiAId);
      await selectStickerOption(pageA, "tx-category-select", gajiCat?.id ?? "");
      await pageA.getByTestId("tx-submit-btn").click();
      await expect(pageA.getByTestId("transaction-modal")).toBeHidden();

      await expect(
        pageA.getByTestId(`wallet-balance-${walletTunaiAId}`)
      ).toHaveText("Rp 1.000.000");

      // Record Expense Rp 150.000 using StickerDatePicker calendar (Kemarin + explicit past date)
      await openFabAction(pageA, "manual");
      await expect(pageA.getByTestId("transaction-modal")).toBeVisible();
      await pageA.getByTestId("tx-type-EXPENSE").click();
      await pageA.getByTestId("tx-amount-input").fill("150000");
      await pageA
        .getByTestId("tx-description-input")
        .fill("Makan Siang Kantor");
      await selectStickerOption(pageA, "tx-wallet-select", walletTunaiAId);
      await selectStickerOption(
        pageA,
        "tx-category-select",
        makanCat?.id ?? ""
      );

      // Open StickerDatePicker calendar popup & capture screenshot
      await pageA.getByTestId("tx-date-input").click();
      await expect(
        pageA.getByTestId("tx-date-input-shortcut-yesterday")
      ).toBeVisible();
      await captureScreenshot(pageA, "04-dropdown-calendar.png", false);

      // Click "Kemarin" shortcut and verify trigger reflects Kemarin
      await pageA.getByTestId("tx-date-input-shortcut-yesterday").click();
      await expect(pageA.getByTestId("tx-date-input")).toContainText("Kemarin");

      // Open calendar again and pick an explicit past date in the current month
      const explicitPastYmd = pickSameMonthPastYmd(todayWib);
      await pageA.getByTestId("tx-date-input").click();
      const targetDayBtn = pageA.getByTestId(
        `tx-date-input-day-${explicitPastYmd}`
      );
      if (!(await targetDayBtn.isVisible())) {
        await pageA.getByRole("button", { name: "Bulan sebelumnya" }).click();
      }
      await expect(targetDayBtn).toBeVisible();
      await targetDayBtn.click();

      await pageA.getByTestId("tx-submit-btn").click();
      await expect(pageA.getByTestId("transaction-modal")).toBeHidden();

      // Verify transaction persisted with the exact chosen past date
      const txListRes = await pageA.request.get(
        `/api/transactions?month=${currentMonth}&search=Makan%20Siang%20Kantor`
      );
      expect(txListRes.status()).toBe(200);
      const txListBody = (await txListRes.json()) as {
        transactions: TransactionSummary[];
      };
      const savedLunch = txListBody.transactions.find(
        (tx) => tx.description === "Makan Siang Kantor"
      );
      expect(savedLunch).toBeDefined();
      expect(savedLunch?.date.slice(0, 10)).toBe(explicitPastYmd);

      await expect(
        pageA.getByTestId(`wallet-balance-${walletTunaiAId}`)
      ).toHaveText("Rp 850.000");

      // Transfer Rp 250.000 from Tunai -> BCA using StickerSelect
      await pageA.getByTestId("wallets-transfer-btn").click();
      await expect(pageA.getByTestId("transfer-modal")).toBeVisible();
      await assertNoNativeSelectOrDate(pageA, "TransferModal");
      await selectStickerOption(
        pageA,
        "transfer-source-select",
        walletTunaiAId
      );
      await selectStickerOption(pageA, "transfer-target-select", walletBcaAId);
      await pageA.getByTestId("transfer-amount-input").fill("250000");
      await pageA.getByTestId("transfer-submit-btn").click();
      await expect(pageA.getByTestId("transfer-modal")).toBeHidden();

      await expect(
        pageA.getByTestId(`wallet-balance-${walletTunaiAId}`)
      ).toHaveText("Rp 600.000");
      await expect(
        pageA.getByTestId(`wallet-balance-${walletBcaAId}`)
      ).toHaveText("Rp 250.000");

      // Create Monthly Anggaran Rp 200.000 for Makan & Minum (150k/200k = 75% WARNING)
      await pageA.getByTestId("budgets-add-btn").click();
      await expect(pageA.getByTestId("budget-form-modal")).toBeVisible();
      await selectStickerOption(
        pageA,
        "budget-category-select",
        makanCat?.id ?? ""
      );
      await pageA.getByTestId("budget-limit-input").fill("200000");
      await pageA.getByTestId("budget-submit-btn").click();
      await expect(pageA.getByTestId("budget-form-modal")).toBeHidden();

      await expect(pageA.getByText("Hampir Penuh · 75%")).toBeVisible();
      await expect(
        pageA.getByText("Sisa Rp 50.000 / Rp 200.000")
      ).toBeVisible();

      // Capture Wallets & Brand Icons screenshot (fullPage showing Bank, E-Wallet photo, Sekuritas, Anggaran)
      await captureScreenshot(pageA, "06-wallets-icons.png", true);

      // Navigate to /dashboard & verify Transfer did NOT inflate cashflow
      // Total balance: Tunai 600k + BCA 250k + Bibit 500k + GoPay Pribadi 100k = 1.450.000
      await pageA.getByTestId("nav-dashboard").click();
      await expect(pageA.getByTestId("dashboard-page")).toBeVisible();
      await expect(pageA.getByTestId("dashboard-income-amount")).toHaveText(
        "Rp 1.000.000"
      );
      await expect(pageA.getByTestId("dashboard-expense-amount")).toHaveText(
        "Rp 150.000"
      );
      await expect(pageA.getByTestId("dashboard-total-balance")).toContainText(
        "1.450.000"
      );

      // Capture v2 Dashboard screenshot (showing KPIs, charts, bottom Ruang Pasangan card, & FAB)
      await captureScreenshot(pageA, "03-dashboard-v2.png", true);
    });

    test("Journey 3: External Piutang & Hutang accounting (ADR 0005 Skenario 3)", async () => {
      await pageA.getByTestId("nav-transactions").click();
      await expect(pageA.getByTestId("transactions-page")).toBeVisible();
      await assertNoNativeSelectOrDate(pageA, "Transactions Page");

      expect((await findWalletByName(pageA, "Tunai")).balance).toBe(600_000);

      // 1. External Piutang to Budi Rp 100.000 -> Tunai drops immediately to 500k
      await pageA.getByTestId("transactions-add-btn").click();
      await expect(pageA.getByTestId("transaction-modal")).toBeVisible();
      await pageA.getByTestId("tx-type-RECEIVABLE").click();
      await pageA.getByTestId("tx-amount-input").fill("100000");
      await pageA.getByTestId("tx-description-input").fill("Piutang ke Budi");
      await selectStickerOption(pageA, "tx-wallet-select", walletTunaiAId);
      await pageA.getByTestId("tx-counterparty-input").fill("Budi");
      await pageA.getByTestId("tx-submit-btn").click();
      await expect(pageA.getByTestId("transaction-modal")).toBeHidden();

      const piutangRow = pageA
        .locator('[data-testid^="transaction-row-"]')
        .filter({ hasText: "Piutang ke Budi" });
      await expect(piutangRow).toBeVisible();
      await expect(piutangRow).toContainText("Belum Lunas");
      expect((await findWalletByName(pageA, "Tunai")).balance).toBe(500_000);

      // Mark Piutang Lunas -> Tunai increases back to 600k
      await piutangRow.locator('[data-testid^="tx-settle-btn-"]').click();
      await expect(pageA.getByTestId("settle-modal")).toBeVisible();
      await assertNoNativeSelectOrDate(pageA, "SettleModal (External)");
      await selectStickerOption(pageA, "settle-wallet-select", walletTunaiAId);
      await pageA.getByTestId("settle-external-submit-btn").click();
      await expect(pageA.getByTestId("settle-modal")).toBeHidden();

      await expect(piutangRow).toContainText("Lunas");
      expect((await findWalletByName(pageA, "Tunai")).balance).toBe(600_000);

      // 2. External Hutang to Toko Rp 50.000 -> wallet unchanged on creation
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

      // Mark Hutang Lunas from Tunai -> Tunai drops to 550k
      await hutangRow.locator('[data-testid^="tx-settle-btn-"]').click();
      await expect(pageA.getByTestId("settle-modal")).toBeVisible();
      await selectStickerOption(pageA, "settle-wallet-select", walletTunaiAId);
      await pageA.getByTestId("settle-external-submit-btn").click();
      await expect(pageA.getByTestId("settle-modal")).toBeHidden();

      await expect(hutangRow).toContainText("Lunas");
      expect((await findWalletByName(pageA, "Tunai")).balance).toBe(550_000);
    });

    test("Journey 4: Couple Nav Unlock, Bayar Masing-Masing (EACH_PAYS), Patungan 50/50 + Konfirmasi Pelunasan 2 Arah", async () => {
      // Navigate to /couple via bottom-of-dashboard card (nav-couple is still hidden!)
      await pageA.getByTestId("nav-dashboard").click();
      await expect(pageA.getByTestId("dashboard-page")).toBeVisible();
      await expect(pageA.getByTestId("nav-couple")).toHaveCount(0);
      await pageA.getByTestId("dashboard-open-couple-link").click();

      await expect(pageA.getByTestId("couple-empty-state")).toBeVisible();
      await pageA.getByTestId("couple-create-name-input").fill("Rumah Kita");
      await pageA.getByTestId("couple-create-submit-btn").click();
      await expect(pageA.getByTestId("couple-space-title")).toHaveText(
        "Rumah Kita"
      );

      // Once paired / space created, Pasangan nav link becomes VISIBLE!
      await expect(pageA.getByTestId("nav-couple")).toBeVisible();

      const inviteText = await pageA
        .getByTestId("couple-invite-code-copy")
        .innerText();
      const match = INVITE_CODE_REGEX.exec(inviteText);
      const parsedCode = match?.groups?.code ?? "";
      expect(parsedCode).toBeTruthy();
      coupleInviteCode = parsedCode;

      // User B opens /couple via bottom-of-dashboard link & joins -> nav-couple becomes visible
      await pageB.goto("/dashboard", { waitUntil: "networkidle" });
      await expect(pageB.getByTestId("nav-couple")).toHaveCount(0);
      await pageB.getByTestId("dashboard-open-couple-link").click();
      await expect(pageB.getByTestId("couple-empty-state")).toBeVisible();
      await pageB.getByTestId("couple-join-code-input").fill(coupleInviteCode);
      await pageB.getByTestId("couple-join-submit-btn").click();
      await expect(pageB.getByTestId("couple-space-title")).toHaveText(
        "Rumah Kita"
      );
      await expect(pageB.getByTestId("nav-couple")).toBeVisible();

      // Create shared wallets: Tabungan A (1.000.000) & Tabungan B (1.000.000)
      const sharedWalletA = await createWalletViaUI(pageA, {
        name: "Tabungan A",
        type: "BANK",
        iconTab: "bank",
        icon: "bca",
        balance: 1_000_000,
        shareWithPartner: true,
      });
      const sharedWalletB = await createWalletViaUI(pageB, {
        name: "Tabungan B",
        type: "BANK",
        iconTab: "bank",
        icon: "mandiri",
        balance: 1_000_000,
        shareWithPartner: true,
      });

      // Verify initial Couple Dashboard totals: Rp 2.000.000 balance, Rp 0 expense
      await pageA.getByTestId("nav-couple").click();
      await expect(
        pageA.getByTestId("couple-total-shared-balance")
      ).toContainText("2.000.000");
      await expect(pageA.getByTestId("couple-total-shared-expense")).toHaveText(
        "Rp 0"
      );

      // 4a. Test "Bayar Masing-Masing" (EACH_PAYS) Rp 100.000 (50k / 50k)
      await pageA.getByTestId("couple-add-each-pays-btn").click();
      await expect(pageA.getByTestId("transaction-modal")).toBeVisible();
      await pageA.getByTestId("tx-amount-input").fill("100000");
      await pageA
        .getByTestId("tx-description-input")
        .fill("Jajan Berdua Masing-Masing");
      await selectStickerOption(pageA, "tx-wallet-select", sharedWalletA.id);
      await expect(pageA.getByTestId("tx-payer-share-input")).toHaveValue(
        "50000"
      );
      await expect(pageA.getByTestId("tx-partner-share-input")).toHaveValue(
        "50000"
      );
      await selectStickerOption(
        pageA,
        "tx-partner-wallet-select",
        sharedWalletB.id
      );
      await pageA.getByTestId("tx-submit-btn").click();
      await expect(pageA.getByTestId("transaction-modal")).toBeHidden();

      // Assert BOTH wallets dropped -50k, ZERO debt/receivable created, Couple Expense = Rp 100.000 ONCE
      expect((await findWalletByName(pageA, "Tabungan A")).balance).toBe(
        950_000
      );
      expect((await findWalletByName(pageB, "Tabungan B")).balance).toBe(
        950_000
      );
      await expect(
        pageA.getByTestId("couple-total-shared-balance")
      ).toContainText("1.900.000");
      await expect(pageA.getByTestId("couple-total-shared-expense")).toHaveText(
        "Rp 100.000"
      );
      await expect(pageA.getByTestId("couple-net-debt-text")).toContainText(
        "Sudah impas!"
      );
      await expect(
        pageA.getByText("Bayar Masing-Masing").first()
      ).toBeVisible();

      // 4b. Test Patungan Talangan 50/50 Rp 100.000 + Konfirmasi Pelunasan 2 Arah
      await pageA.getByTestId("couple-add-patungan-btn").click();
      await expect(pageA.getByTestId("transaction-modal")).toBeVisible();
      await pageA.getByTestId("tx-amount-input").fill("100000");
      await pageA
        .getByTestId("tx-description-input")
        .fill("Makan Malam Berdua");
      await selectStickerOption(pageA, "tx-wallet-select", sharedWalletA.id);
      await expect(pageA.getByTestId("tx-split-equal-btn")).toBeVisible();
      await pageA.getByTestId("tx-submit-btn").click();
      await expect(pageA.getByTestId("transaction-modal")).toBeHidden();

      // Total Shared Balance = 1.800.000 (850k + 950k), Total Shared Expense = Rp 200.000 (100k EACH_PAYS + 100k Patungan)
      await expect(
        pageA.getByTestId("couple-total-shared-balance")
      ).toContainText("1.800.000");
      await expect(pageA.getByTestId("couple-total-shared-expense")).toHaveText(
        "Rp 200.000"
      );
      await expect(pageA.getByTestId("couple-net-debt-text")).toHaveText(
        `${userB.name} berhutang Rp 50.000 ke ${userA.name}`
      );
      expect((await findWalletByName(pageA, "Tabungan A")).balance).toBe(
        850_000
      );
      expect((await findWalletByName(pageB, "Tabungan B")).balance).toBe(
        950_000
      );

      // User B marks paid with PNG proof
      await pageB.getByTestId("nav-couple").click();
      await expect(
        pageB.getByTestId("couple-total-shared-balance")
      ).toContainText("1.800.000");
      await expect(pageB.getByTestId("couple-total-shared-expense")).toHaveText(
        "Rp 200.000"
      );

      const markPaidBtn = pageB
        .locator('[data-testid^="couple-mark-paid-btn-"]')
        .first();
      await expect(markPaidBtn).toBeVisible();
      await markPaidBtn.click();
      await expect(pageB.getByTestId("settle-modal")).toBeVisible();

      await selectStickerOption(
        pageB,
        "settle-wallet-select",
        sharedWalletB.id
      );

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
      const proofFetch = await pageB.request.get(uploadJson.url);
      expect(proofFetch.status()).toBe(200);
      expect(proofFetch.headers()["content-type"]).toContain("image/png");

      await expect(pageB.getByText("Foto bukti terunggah")).toBeVisible();
      await pageB.getByTestId("settle-mark-paid-submit-btn").click();
      await expect(pageB.getByTestId("settle-modal")).toBeHidden();

      // Verify Menunggu Konfirmasi & ZERO wallet mutation before creditor confirmation
      await expect(
        pageB.getByText("Menunggu Konfirmasi").first()
      ).toBeVisible();
      expect((await findWalletByName(pageA, "Tabungan A")).balance).toBe(
        850_000
      );
      expect((await findWalletByName(pageB, "Tabungan B")).balance).toBe(
        950_000
      );

      // User A reloads /couple -> sees Konfirmasi Pelunasan banner + EACH_PAYS + Patungan rows
      await pageA.reload();
      await expect(
        pageA.getByTestId("couple-pending-confirmations-banner")
      ).toBeVisible();

      // Capture Couple Sharing screenshot (EACH_PAYS + Patungan + Pending Confirmation)
      await captureScreenshot(pageA, "07-couple-sharing.png", true);

      // User A clicks Konfirmasi Terima & verifies proof image renders
      await pageA
        .locator('[data-testid^="confirm-receive-btn-"]')
        .first()
        .click();
      await expect(pageA.getByTestId("settle-modal")).toBeVisible();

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

      await selectStickerOption(
        pageA,
        "settle-wallet-select",
        sharedWalletA.id
      );
      await pageA.getByTestId("settle-confirm-btn").click();
      await expect(pageA.getByTestId("settle-modal")).toBeHidden();

      // Verify settled balances & zero double-count
      await expect(
        pageA.getByTestId("couple-pending-confirmations-banner")
      ).toBeHidden();
      await expect(
        pageA.getByTestId("couple-total-shared-balance")
      ).toContainText("1.800.000");
      await expect(pageA.getByTestId("couple-total-shared-expense")).toHaveText(
        "Rp 200.000"
      );
      await expect(pageA.getByTestId("couple-net-debt-text")).toContainText(
        "Sudah impas!"
      );
      expect((await findWalletByName(pageA, "Tabungan A")).balance).toBe(
        900_000
      );
      expect((await findWalletByName(pageB, "Tabungan B")).balance).toBe(
        900_000
      );
    });

    test("Journey 5: Clean Simplified Voice Modal (Zero Tech Jargon, EACH_PAYS & Multi-Draft Save) + Unpair Archive", async () => {
      // 5a. Verify POST /api/voice/transcribe handles invalid & audio uploads cleanly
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

      // 5b. Open clean Voice Modal via FloatingFab -> fab-voice-btn
      await pageA.getByTestId("nav-dashboard").click();
      await expect(pageA.getByTestId("dashboard-page")).toBeVisible();
      const tunaiBefore = (await findWalletByName(pageA, "Tunai")).balance;
      expect(tunaiBefore).toBe(550_000);

      await openFabAction(pageA, "voice");
      await expect(pageA.getByTestId("voice-modal")).toBeVisible();
      await assertNoNativeSelectOrDate(pageA, "VoiceModal (Idle)");
      await assertNoVoiceTechnicalJargon(pageA, "VoiceModal (Idle)");

      // 5c. Test live Voice EACH_PAYS categorization while paired
      await pageA
        .getByTestId("voice-transcript-input")
        .fill("Jajan berdua masing-masing 50rb pakai Tunai");
      const eachPaysCatPromise = pageA.waitForResponse(
        (res) =>
          res.url().includes("/api/voice/categorize") &&
          res.request().method() === "POST",
        { timeout: 35_000 }
      );
      await pageA.getByTestId("voice-categorize-btn").click();
      const eachPaysCatRes = await eachPaysCatPromise;
      expect(eachPaysCatRes.status()).toBe(200);
      const eachPaysJson = (await eachPaysCatRes.json()) as {
        drafts: Array<{
          amount: number;
          partnerShareAmount: number | null;
          payerShareAmount: number | null;
          splitMode: string;
        }>;
      };
      expect(eachPaysJson.drafts.length).toBeGreaterThanOrEqual(1);
      expect(eachPaysJson.drafts[0]?.splitMode).toBe("EACH_PAYS");
      expect(eachPaysJson.drafts[0]?.amount).toBe(100_000);
      await expect(
        pageA
          .getByTestId("voice-draft-card-0")
          .getByText("Bayar Masing-Masing", { exact: true })
      ).toBeVisible();
      await assertNoVoiceTechnicalJargon(pageA, "VoiceModal (EACH_PAYS Draft)");

      // 5d. Test live multi-draft categorization & inline edit + save via voice-save-all-btn
      await pageA
        .getByTestId("voice-transcript-input")
        .fill("Beli kopi susu 25rb pakai Tunai dan Budi pinjam 50rb");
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
      };
      expect(categorizeJson.drafts.length).toBeGreaterThanOrEqual(2);

      await expect(pageA.getByTestId("voice-draft-card-0")).toBeVisible();
      await expect(pageA.getByTestId("voice-draft-card-1")).toBeVisible();
      await assertNoVoiceTechnicalJargon(pageA, "VoiceModal (Multi-Draft)");
      await assertNoNativeSelectOrDate(pageA, "VoiceModal (Multi-Draft)");

      // Zero wallet mutation before clicking voice-save-all-btn
      expect((await findWalletByName(pageA, "Tunai")).balance).toBe(
        tunaiBefore
      );

      // Capture clean simplified Voice modal + confirmation drafts screenshot
      await pageA.getByTestId("voice-modal").evaluate((modal) => {
        const scroller = modal.querySelector(".overflow-y-auto");
        if (scroller) {
          scroller.scrollTop = 0;
        }
      });
      await captureScreenshot(pageA, "05-voice-modal-clean.png", false);

      // Edit draft #0 inline & select Tunai via StickerSelect
      await pageA
        .getByTestId("voice-draft-description-0")
        .fill("Kopi Susu Gula Aren");
      await pageA.getByTestId("voice-draft-amount-0").fill("30000");
      await selectStickerOption(pageA, "voice-draft-wallet-0", walletTunaiAId);
      await selectStickerOption(pageA, "voice-draft-wallet-1", walletTunaiAId);

      const draft1Amount = Number(
        await pageA.getByTestId("voice-draft-amount-1").inputValue()
      );
      expect(draft1Amount).toBe(50_000);

      await pageA.getByTestId("voice-save-all-btn").click();
      await expect(pageA.getByTestId("voice-modal")).toBeHidden();

      // Verify saved in /transactions & Tunai dropped 550k - 30k - 50k = 470k
      await pageA.getByTestId("nav-transactions").click();
      await expect(pageA.getByTestId("transactions-page")).toBeVisible();
      await expect(pageA.getByText("Kopi Susu Gula Aren")).toBeVisible();
      await expect
        .poll(async () => (await findWalletByName(pageA, "Tunai")).balance)
        .toBe(470_000);

      // 5e. Unpair Ruang Pasangan -> verify Arsip Ruang Pasangan (Baca-Saja) for both users
      await pageA.getByTestId("nav-couple").click();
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
      await expect(pageA.getByTestId("couple-archive-section")).toContainText(
        "Jajan Berdua Masing-Masing"
      );

      await pageB.reload();
      await expect(pageB.getByTestId("couple-archive-section")).toBeVisible();
      await expect(pageB.getByTestId("couple-archive-section")).toContainText(
        "Rumah Kita"
      );
    });

    test("Journey 6: Data Export (CSV & JSON), Settings (Google Pairing, Email Recaps, Verification, Avatar) & Zero Errors", async () => {
      // 6a. Data Export Modal on /transactions
      await pageA.getByTestId("nav-transactions").click();
      await expect(pageA.getByTestId("transactions-page")).toBeVisible();
      await pageA.getByTestId("open-export-btn").click();
      await expect(pageA.getByTestId("export-modal")).toBeVisible();
      await assertNoNativeSelectOrDate(pageA, "ExportModal");

      // Test Per Bulan, Per Periode, and Keseluruhan scopes
      await pageA.getByTestId("export-scope-month").click();
      await expect(pageA.getByTestId("export-month-select")).toBeVisible();

      await pageA.getByTestId("export-scope-range").click();
      await expect(pageA.getByTestId("export-start-date")).toBeVisible();
      await expect(pageA.getByTestId("export-end-date")).toBeVisible();

      await pageA.getByTestId("export-scope-all").click();
      await pageA.getByTestId("export-format-csv").click();

      const exportResponsePromise = pageA.waitForResponse(
        (res) =>
          res.url().includes("/api/export") && res.request().method() === "GET"
      );
      await pageA.getByTestId("export-submit-btn").click();
      const exportModalRes = await exportResponsePromise;
      expect(exportModalRes.status()).toBe(200);
      await expect(pageA.getByText("Berhasil mengunduh")).toBeVisible();

      // Escape closes ExportModal
      await pageA.keyboard.press("Escape");
      await expect(pageA.getByTestId("export-modal")).toBeHidden();

      // Verify /api/export CSV (UTF-8 BOM + headers) & JSON summary directly
      const csvAllRes = await pageA.request.get(
        "/api/export?scope=all&format=csv"
      );
      expect(csvAllRes.status()).toBe(200);
      expect(csvAllRes.headers()["content-type"]).toContain("text/csv");
      expect(csvAllRes.headers()["content-disposition"]).toContain(
        "attachment;"
      );
      const csvBuffer = await csvAllRes.body();
      // UTF-8 BOM: EF BB BF
      expect(csvBuffer[0]).toBe(0xef);
      expect(csvBuffer[1]).toBe(0xbb);
      expect(csvBuffer[2]).toBe(0xbf);
      const csvText = csvBuffer.toString("utf8");
      expect(csvText).toContain(
        "Tanggal,Jenis,Deskripsi,Kategori,Dompet,Dompet Tujuan,Nominal (Rp),Mode Pasangan,Pihak,Status Hutang/Piutang"
      );
      expect(csvText).toContain("Kopi Susu Gula Aren");

      const jsonAllRes = await pageA.request.get(
        "/api/export?scope=all&format=json"
      );
      expect(jsonAllRes.status()).toBe(200);
      const jsonAllBody = (await jsonAllRes.json()) as {
        scope: string;
        summary: {
          count: number;
          netCashflow: number;
          totalExpense: number;
          totalIncome: number;
        };
        transactions: unknown[];
      };
      expect(jsonAllBody.scope).toBe("all");
      expect(jsonAllBody.summary.totalIncome).toBe(1_000_000);
      expect(jsonAllBody.summary.totalExpense).toBeGreaterThanOrEqual(180_000);
      expect(jsonAllBody.summary.count).toBeGreaterThanOrEqual(5);
      expect(jsonAllBody.transactions.length).toBe(jsonAllBody.summary.count);

      const monthCsvRes = await pageA.request.get(
        `/api/export?scope=month&month=${currentMonth}&format=csv`
      );
      expect(monthCsvRes.status()).toBe(200);

      const rangeJsonRes = await pageA.request.get(
        `/api/export?scope=range&startDate=${currentMonth}-01&endDate=${todayWib}&format=json`
      );
      expect(rangeJsonRes.status()).toBe(200);

      // 6b. Settings: Google Pairing, Email Verification, Weekly/Monthly Recaps, Send Recap, Avatar & Name
      await pageA.getByTestId("nav-settings").click();
      await expect(pageA.getByTestId("settings-page")).toBeVisible();
      await assertNoNativeSelectOrDate(pageA, "Settings Page");

      // Google pairing button
      await expect(pageA.getByTestId("settings-link-google-btn")).toBeVisible();

      // Email verification badge + resend button
      await expect(
        pageA.getByTestId("settings-email-unverified-badge")
      ).toBeVisible();
      await expect(
        pageA.getByTestId("settings-resend-verification-btn")
      ).toBeVisible();

      // Weekly & Monthly Recap toggles -> PATCH /api/profile
      const weeklyToggle = pageA.getByTestId("settings-weekly-recap-toggle");
      const monthlyToggle = pageA.getByTestId("settings-monthly-recap-toggle");
      await expect(weeklyToggle).toBeChecked();
      await expect(monthlyToggle).toBeChecked();

      const patchWeeklyPromise = pageA.waitForResponse(
        (res) =>
          res.url().includes("/api/profile") &&
          res.request().method() === "PATCH"
      );
      await weeklyToggle.click();
      expect((await patchWeeklyPromise).status()).toBe(200);
      await expect(weeklyToggle).not.toBeChecked();

      const patchMonthlyPromise = pageA.waitForResponse(
        (res) =>
          res.url().includes("/api/profile") &&
          res.request().method() === "PATCH"
      );
      await monthlyToggle.click();
      expect((await patchMonthlyPromise).status()).toBe(200);
      await expect(monthlyToggle).not.toBeChecked();

      // Trigger POST /api/reports/send-recap
      await expect(
        pageA.getByTestId("settings-recap-empty-note")
      ).toBeVisible();
      const sendRecapPromise = pageA.waitForResponse(
        (res) =>
          res.url().includes("/api/reports/send-recap") &&
          res.request().method() === "POST"
      );
      await pageA.getByTestId("settings-send-weekly-recap-btn").click();
      const sendRecapRes = await sendRecapPromise;
      expect(sendRecapRes.status()).toBe(200);
      const sendRecapBody = (await sendRecapRes.json()) as {
        code?: string;
        preview: { totalExpense: number; totalIncome: number };
        sent?: boolean;
        skipped?: boolean;
      };
      expect(sendRecapBody.preview.totalIncome).toBe(1_000_000);
      expect(sendRecapBody.sent).toBe(false);
      expect(sendRecapBody.skipped).toBe(true);
      expect(sendRecapBody.code).toBe("RESERVED_TEST_DOMAIN");
      const recapFeedback = pageA.getByTestId("settings-recap-feedback");
      await expect(recapFeedback).toBeVisible();
      await expect(recapFeedback).toContainText(
        "tidak dapat menerima email sungguhan"
      );
      const recapBorderColor = await recapFeedback.evaluate(
        (el) => getComputedStyle(el).borderColor
      );
      // Warm amber border #FFD54F -> rgb(255, 213, 79)
      expect(recapBorderColor).toBe("rgb(255, 213, 79)");
      await recapFeedback.scrollIntoViewIfNeeded();
      await captureQaScreenshot(pageA, "10-settings-email-notice.png", false);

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
      const avatarFetch = await pageA.request.get(avatarJson.url);
      expect(avatarFetch.status()).toBe(200);
      expect(avatarFetch.headers()["content-type"]).toContain("image/png");
      await expect(pageA.getByTestId("settings-success")).toContainText(
        "Foto profil diperbarui."
      );

      // Update display name
      const updatedName = "Andi Pratama Verified";
      await pageA.getByTestId("settings-name-input").fill(updatedName);
      await pageA.getByTestId("settings-save-btn").click();
      await expect(pageA.getByTestId("settings-success")).toContainText(
        "Profil kamu disimpan."
      );

      // Verify Export button exists on Settings too
      await expect(pageA.getByTestId("open-export-btn")).toBeVisible();

      // Capture Settings & Export screenshot
      await captureScreenshot(pageA, "08-settings-export.png", true);

      // Reload and verify persisted profile & recap preferences
      await pageA.reload();
      await expect(pageA.getByTestId("settings-page")).toBeVisible();
      await expect(pageA.getByTestId("settings-name-input")).toHaveValue(
        updatedName
      );
      await expect(
        pageA.getByRole("heading", { name: updatedName })
      ).toBeVisible();
      await expect(
        pageA.getByTestId("settings-weekly-recap-toggle")
      ).not.toBeChecked();
      await expect(
        pageA.getByTestId("settings-monthly-recap-toggle")
      ).not.toBeChecked();

      const profileRes = await pageA.request.get("/api/profile");
      expect(profileRes.status()).toBe(200);
      const profileBody = (await profileRes.json()) as {
        user: {
          emailMonthlyRecap: boolean;
          emailWeeklyRecap: boolean;
          image: string | null;
          name: string;
        };
      };
      expect(profileBody.user.name).toBe(updatedName);
      expect(profileBody.user.image).toBe(avatarJson.key);
      expect(profileBody.user.emailWeeklyRecap).toBe(false);
      expect(profileBody.user.emailMonthlyRecap).toBe(false);

      // Assert ZERO uncaught pageerrors & ZERO unexpected HTTP 5xx across entire suite
      expect(tracker.pageErrors, "Uncaught page errors detected").toEqual([]);
      expect(
        tracker.serverErrors,
        "Unexpected HTTP 5xx responses detected"
      ).toEqual([]);
    });

    test("Journey 7: AFK QA — Landing Responsive, Outlier Cashflow Tabs/Keyboard, 390px Overflow Audit & Reduced Motion", async ({
      browser,
    }) => {
      // 7a. Landing #dompet responsive verification & screenshots (1440, 768, 390)
      await pageA.setViewportSize({ width: 1440, height: 900 });
      await pageA.goto("/", { waitUntil: "networkidle" });
      await assertNoHorizontalOverflow(pageA, "Landing 1440x900");
      await pageA.locator("#dompet").scrollIntoViewIfNeeded();
      await assertDompetFilterSingleRow(pageA, "Landing #dompet 1440x900 QA");
      await captureQaScreenshot(pageA, "01-landing-dompet-desktop.png", false);

      const tabletContext = await browser.newContext({
        viewport: { width: 768, height: 1024 },
        locale: "id-ID",
        timezoneId: "Asia/Jakarta",
      });
      const tabletPage = await tabletContext.newPage();
      attachErrorTrackers(tabletPage, "Tablet", tracker);
      await tabletPage.goto("/", { waitUntil: "networkidle" });
      await assertNoHorizontalOverflow(tabletPage, "Landing 768x1024");
      await tabletPage.locator("#dompet").scrollIntoViewIfNeeded();
      await assertDompetFilterSingleRow(
        tabletPage,
        "Landing #dompet 768x1024 QA"
      );
      await captureQaScreenshot(
        tabletPage,
        "02-landing-dompet-tablet.png",
        false
      );
      await tabletContext.close();

      await mobilePage.setViewportSize({ width: 390, height: 844 });
      await mobilePage.goto("/", { waitUntil: "networkidle" });
      await assertNoHorizontalOverflow(mobilePage, "Landing 390x844 QA");
      await captureQaScreenshot(mobilePage, "03-landing-mobile.png", false);

      // Auth pages 390x844 overflow audit
      const auditMobileRoute = async (
        targetPage: Page,
        routePath: string,
        screenshotName: string | null = null
      ): Promise<void> => {
        await targetPage.goto(routePath, { waitUntil: "networkidle" });
        await assertNoHorizontalOverflow(
          targetPage,
          `Mobile 390px ${routePath}`
        );
        if (screenshotName) {
          await captureQaScreenshot(targetPage, screenshotName, false);
        }
      };

      await auditMobileRoute(mobilePage, "/login");
      await auditMobileRoute(mobilePage, "/register");
      await auditMobileRoute(mobilePage, "/forgot-password");

      // 7b. Outlier Cashflow Chart Scenario (fresh isolated User C)
      const contextC = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        locale: "id-ID",
        timezoneId: "Asia/Jakarta",
      });
      const pageC = await contextC.newPage();
      attachErrorTrackers(pageC, "UserC-Outlier", tracker);

      const userC = {
        name: "Bima Sakti",
        email: `bima.${runId}@uangku.test`,
        password: "PasswordBima123!",
      };
      await registerUser(pageC, userC);
      await assertDeduplicatedDashboardCtas(pageC, "UserC Dashboard");

      const [tunaiC] = await fetchWallets(pageC);
      expect(tunaiC).toBeDefined();
      const catsC = await fetchCategories(pageC);
      const gajiCatC = catsC.find((c) => c.kind === "INCOME");
      const makanCatC = catsC.find((c) => c.kind === "EXPENSE");
      expect(gajiCatC).toBeDefined();
      expect(makanCatC).toBeDefined();

      const todayDay = Number.parseInt(todayWib.slice(8, 10), 10);
      const useCurrentMonth = todayDay >= 27;
      const day25 = useCurrentMonth
        ? `${currentMonth}-25`
        : getPreviousMonthYmd(currentMonth, 25);
      const day26 = useCurrentMonth
        ? `${currentMonth}-26`
        : getPreviousMonthYmd(currentMonth, 26);
      const day27 = useCurrentMonth
        ? `${currentMonth}-27`
        : getPreviousMonthYmd(currentMonth, 27);

      const seedTxRes = await pageC.request.post("/api/transactions", {
        data: {
          items: [
            {
              type: "INCOME",
              amount: 5_000_000,
              description: "Gaji Outlier Test",
              date: day25,
              walletId: tunaiC?.id,
              categoryId: gajiCatC?.id,
            },
            {
              type: "EXPENSE",
              amount: 45_000,
              description: "Makan Siang Outlier",
              date: day26,
              walletId: tunaiC?.id,
              categoryId: makanCatC?.id,
            },
            {
              type: "EXPENSE",
              amount: 28_000,
              description: "Kopi Susu Outlier",
              date: day27,
              walletId: tunaiC?.id,
              categoryId: makanCatC?.id,
            },
          ],
        },
      });
      expect(seedTxRes.status()).toBe(201);

      await pageC.goto("/dashboard", { waitUntil: "networkidle" });
      if (!useCurrentMonth) {
        await pageC.getByRole("button", { name: "Bulan sebelumnya" }).click();
      }
      await expect(pageC.getByTestId("dashboard-income-amount")).toHaveText(
        "Rp 5.000.000"
      );
      await expect(pageC.getByTestId("dashboard-expense-amount")).toHaveText(
        "Rp 73.000"
      );

      // Default tab: Arus Kas (cumulative) with outlier notice
      const tabCumulative = pageC.getByTestId("cashflow-tab-cumulative");
      const tabExpense = pageC.getByTestId("cashflow-tab-expense");
      const tabTable = pageC.getByTestId("cashflow-tab-table");
      await expect(tabCumulative).toHaveAttribute("aria-selected", "true");
      await expect(
        pageC.getByText("Pemasukan jauh lebih besar dari pengeluaran harian.")
      ).toBeVisible();

      // Capture full dashboard cumulative view (checks .bg-topo-navy seams, wallet chips, chart, FAB)
      await captureQaScreenshot(
        pageC,
        "04-dashboard-chart-cumulative.png",
        true
      );

      // Click day 26 marker -> verify role="status" readout updates
      const chartRegion = pageC.locator('[role="tabpanel"]');
      const day26Marker = chartRegion.locator('button[aria-label*="26 "]');
      await day26Marker.click();
      const chartStatus = pageC
        .locator('[role="status"]')
        .filter({ hasText: "Kumulatif" });
      await expect(chartStatus).toBeVisible();
      await expect(chartStatus).toContainText("45.000");

      // Keyboard ArrowRight -> Pengeluaran tab
      await tabCumulative.focus();
      await pageC.keyboard.press("ArrowRight");
      await expect(tabExpense).toHaveAttribute("aria-selected", "true");
      await expect(chartRegion).toContainText("Rata-rata hari aktif");
      await expect(chartRegion).toContainText("45");
      await expect(chartRegion).toContainText("28");
      await chartRegion.evaluate((el) =>
        el.scrollIntoView({ block: "center" })
      );
      await captureQaScreenshot(pageC, "05-dashboard-chart-expense.png", false);

      // Keyboard ArrowRight -> Tabel tab
      await pageC.keyboard.press("ArrowRight");
      await expect(tabTable).toHaveAttribute("aria-selected", "true");
      const table = chartRegion.locator("table");
      await expect(table).toBeVisible();
      await expect(table).toContainText("5.000.000");
      await expect(table).toContainText("45.000");
      await expect(table).toContainText("28.000");
      await chartRegion.evaluate((el) =>
        el.scrollIntoView({ block: "center" })
      );
      await captureQaScreenshot(pageC, "06-dashboard-chart-table.png", false);

      // Keyboard ArrowLeft back to Pengeluaran then Arus Kas
      await pageC.keyboard.press("ArrowLeft");
      await expect(tabExpense).toHaveAttribute("aria-selected", "true");
      await pageC.keyboard.press("ArrowLeft");
      await expect(tabCumulative).toHaveAttribute("aria-selected", "true");

      // Click outlier CTA button -> jumps to Pengeluaran tab
      await pageC.getByRole("button", { name: "Lihat Pengeluaran" }).click();
      await expect(tabExpense).toHaveAttribute("aria-selected", "true");

      // Reduced motion check across /, /dashboard, and cashflow-tab-expense
      await pageC.emulateMedia({ reducedMotion: "reduce" });
      await pageC.goto("/", { waitUntil: "networkidle" });
      await expect(pageC.locator("h1")).toBeVisible();
      await pageC.goto("/dashboard", { waitUntil: "networkidle" });
      await expect(pageC.getByTestId("dashboard-page")).toBeVisible();
      await pageC.getByTestId("cashflow-tab-expense").click();
      await expect(pageC.getByText("Rata-rata hari aktif")).toBeVisible();

      await contextC.close();

      // 7c. Logged-in Mobile 390x844 Overflow Audit across ALL pages (using rich data from User A)
      await pageA.setViewportSize({ width: 390, height: 844 });
      await auditMobileRoute(pageA, "/dashboard", "07-dashboard-mobile.png");
      await auditMobileRoute(pageA, "/wallets", "08-wallets-mobile.png");
      await auditMobileRoute(
        pageA,
        "/transactions",
        "09-transactions-mobile.png"
      );
      await auditMobileRoute(pageA, "/couple");
      await auditMobileRoute(pageA, "/settings");

      expect(tracker.pageErrors, "Uncaught page errors detected").toEqual([]);
      expect(
        tracker.serverErrors,
        "Unexpected HTTP 5xx responses detected"
      ).toEqual([]);
    });
  });
