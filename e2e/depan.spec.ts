// biome-ignore-all lint/performance/noAwaitInLoops: langkah tes memang harus berurutan
// biome-ignore-all lint/performance/useTopLevelRegex: pola hanya dipakai sekali di dekat pemeriksaannya
import type { Page } from "@playwright/test";
import { expect, expectNoSideScroll, test } from "./visitor";

const SITE_URL = "https://uangku-web.pandu-indietech.workers.dev";
const SECTIONS = ["cara", "fitur", "berdua", "tanya-jawab"];

async function meta(page: Page, selector: string, attribute = "content") {
  const values = await page
    .locator(`head ${selector}`)
    .evaluateAll(
      (elements, name) => elements.map((element) => element.getAttribute(name)),
      attribute
    );
  expect(values, selector).toHaveLength(1);
  return values[0] ?? "";
}

/** Alamat situs ini yang disebut di dalam teks, tanpa nama domainnya. */
function findPaths(text: string, pattern: RegExp) {
  return [...text.matchAll(pattern)].map(
    ({ groups }) => groups?.url.replace(SITE_URL, "") ?? ""
  );
}

test("semua tombol menuju halaman yang benar", async ({ isMobile, page }) => {
  const links = [
    ["landing-register-link", "/register"],
    ["hero-start-cta", "/register"],
    ["hero-login-cta", "/login"],
    ["cta-start-cta", "/register"],
    ["cta-login-cta", "/login"],
    ...(isMobile ? [] : [["landing-login-link", "/login"]]),
  ];
  for (const [testId, path] of links) {
    await page.goto("/");
    await page.getByTestId(testId).click();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
  for (const [name, path] of [
    ["Daftar", "/register"],
    ["Masuk", "/login"],
    ["Lupa kata sandi", "/forgot-password"],
  ]) {
    await page.goto("/");
    await page
      .getByRole("contentinfo")
      .getByRole("link", { name, exact: true })
      .click();
    await expect(page).toHaveURL(path);
  }
});

test("menu melompat ke bagian yang dipilih", async ({ isMobile, page }) => {
  await page.goto("/");
  const menu = page.getByRole("navigation", {
    name: isMobile ? "Menu" : "Bagian halaman",
  });
  for (const id of [...SECTIONS].reverse()) {
    if (isMobile) {
      await page.getByTestId("landing-mobile-menu-btn").click();
    }
    await menu.locator(`a[href="#${id}"]`).click();
    if (isMobile) {
      await expect(menu).toBeHidden();
    }
    await expect
      .poll(() =>
        page
          .locator(`#${id}`)
          .evaluate((section) => Math.round(section.getBoundingClientRect().y))
      )
      .toBe(112);
  }
});

test("contoh suara berganti sesuai ucapan yang dipilih", async ({ page }) => {
  await page.goto("/");
  const preview = page.getByTestId("hero-voice-preview");
  await expect(preview.getByText("Parkir")).toBeVisible();
  await page.getByTestId("hero-voice-example-berdua").click();
  await expect(preview.getByText("Bagian pasangan")).toBeVisible();
  await expect(preview.getByText("Parkir")).toBeHidden();
  await page.keyboard.press("ArrowDown");
  await expect(preview.getByText("Irsa pinjam uang")).toBeVisible();
});

test("yang sudah masuk ditawari membuka Beranda", async ({ user }) => {
  await user.page.goto("/");
  await expect(user.page.getByTestId("hero-start-cta")).toBeHidden();
  await expect(user.page.getByTestId("landing-register-link")).toBeHidden();
  await user.page.getByTestId("hero-dashboard-cta").click();
  await expect(user.page).toHaveURL("/dashboard");
});

test("terbaca penuh tanpa JavaScript", async ({ baseURL, browser }) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
  });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByTestId("hero-start-cta")).toBeVisible();
  for (const id of SECTIONS) {
    await expect(page.locator(`#${id} h2`)).toBeVisible();
  }
  await expect(page.getByText("tidak pernah meminta PIN")).toBeVisible();
  await page.getByTestId("hero-voice-example-piutang").click();
  await expect(page.getByText("Irsa pinjam uang")).toBeVisible();
  await context.close();
});

test("tidak ada geser samping dari 320 sampai 1440px", async ({ page }) => {
  for (const path of ["/", "/login", "/register", "/forgot-password", "/x"]) {
    await page.goto(path);
    await expectNoSideScroll(page);
  }
});

test("tata letak tidak bergeser saat dimuat dan digulir", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) {
      window.scrollTo({ top: y, behavior: "instant" });
      await new Promise((resolve) => {
        setTimeout(resolve, 60);
      });
    }
  });
  const shift = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        new PerformanceObserver((list) => {
          let total = 0;
          for (const entry of list.getEntries()) {
            total += (entry as unknown as { value: number }).value;
          }
          resolve(total);
        }).observe({ type: "layout-shift", buffered: true });
        setTimeout(() => resolve(0), 500);
      })
  );
  expect(shift).toBeLessThan(0.02);
});

test("tiap halaman publik punya judul, deskripsi, dan alamat resmi sendiri", async ({
  page,
}) => {
  const seen = new Set<string>();
  const publicPages = ["/", "/register", "/login"];
  for (const path of publicPages) {
    await page.goto(path);
    const title = await page.title();
    const description = await meta(page, 'meta[name="description"]');
    expect(title.length, title).toBeLessThanOrEqual(60);
    expect(description.length, description).toBeGreaterThan(70);
    expect(description.length, description).toBeLessThanOrEqual(160);
    seen.add(title).add(description);

    const canonical = await meta(page, 'link[rel="canonical"]', "href");
    expect(new URL(canonical).href).toBe(new URL(path, SITE_URL).href);
    expect(await meta(page, 'meta[name="robots"]')).not.toContain("noindex");
    expect(await meta(page, 'meta[property="og:title"]')).toBe(title);
    expect(await meta(page, 'meta[property="og:image"]')).toBe(
      `${SITE_URL}/og-image.png`
    );
    expect(await meta(page, 'meta[name="twitter:card"]')).toBe(
      "summary_large_image"
    );
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("html")).toHaveAttribute("lang", "id");
  }
  expect(seen.size).toBe(publicPages.length * 2);

  for (const path of ["/forgot-password", "/reset-password", "/x"]) {
    await page.goto(path);
    const robots = page.locator('head meta[name="robots"]').first();
    await expect(robots, path).toHaveAttribute("content", /noindex/u);
  }
});

test("judul bagian berurutan dan setiap gambar punya keterangan", async ({
  page,
}) => {
  await page.goto("/");
  const levels = await page
    .locator("h1, h2, h3, h4")
    .evaluateAll((titles) => titles.map((title) => Number(title.tagName[1])));
  expect(levels[0]).toBe(1);
  for (const [index, level] of levels.entries()) {
    expect(level - (levels[index - 1] ?? 0)).toBeLessThanOrEqual(1);
  }
  await expect(page.locator("img:not([alt])")).toHaveCount(0);
  await expect(
    page.locator("svg:not([aria-hidden=true]):not([role=img])")
  ).toHaveCount(0);
});

test("data terstruktur cocok dengan isi halaman", async ({ page }) => {
  await page.goto("/");
  const text = await page
    .locator('script[type="application/ld+json"]')
    .textContent();
  const graph = JSON.parse(text ?? "")["@graph"] as Record<string, unknown>[];
  const find = (type: string) =>
    graph.find((item) => [item["@type"]].flat().includes(type));

  expect(find("WebSite")).toMatchObject({ name: "UangKU", inLanguage: "id" });
  expect(find("Organization")).toMatchObject({ url: `${SITE_URL}/` });
  const app = find("SoftwareApplication");
  expect(app).toMatchObject({ offers: { price: "0", priceCurrency: "IDR" } });
  // Belum ada penilaian pengguna, jadi tidak boleh ada rating.
  expect(app).not.toHaveProperty("aggregateRating");

  const faq = find("FAQPage")?.mainEntity as {
    acceptedAnswer: { text: string };
    name: string;
  }[];
  expect(faq.length).toBeGreaterThan(3);
  for (const { acceptedAnswer, name } of faq) {
    const section = page.locator("#tanya-jawab");
    await expect(section.getByRole("heading", { name })).toBeVisible();
    await expect(section.getByText(acceptedAnswer.text)).toBeVisible();
  }
});

test("robots, sitemap, dan llms.txt benar", async ({ request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  const [search = "", others = ""] = robots
    .split(/\n\s*\n/u)
    .filter((group) => group.includes("User-Agent"));
  expect(search).toContain("Googlebot");
  expect(search).toContain("Disallow: /api/");
  expect(search).not.toContain("/dashboard");
  for (const bot of ["*", "GPTBot", "ClaudeBot", "PerplexityBot"]) {
    expect(others).toContain(`User-Agent: ${bot}`);
  }
  expect(others).toContain("Allow: /\n");
  expect(others).toContain("Disallow: /dashboard");
  expect(robots).toContain(`Sitemap: ${SITE_URL}/sitemap.xml`);

  const sitemap = await (await request.get("/sitemap.xml")).text();
  const urls = findPaths(sitemap, /<loc>(?<url>.+?)<\/loc>/gu);
  expect(urls).toEqual(["/", "/register", "/login"]);
  for (const { groups } of sitemap.matchAll(
    /<lastmod>(?<date>.+?)<\/lastmod>/gu
  )) {
    expect(Date.parse(groups?.date ?? "")).toBeLessThanOrEqual(Date.now());
  }

  const llms = await request.get("/llms.txt");
  expect(llms.headers()["content-type"]).toContain("text/plain");
  const guide = await llms.text();
  expect(guide).toMatch(/^# UangKU\n\n> /u);
  const links = findPaths(guide, /\]\((?<url>.+?)\)/gu);
  expect(links.length).toBeGreaterThan(0);
  for (const path of [...urls, ...links]) {
    expect((await request.get(path)).status(), path).toBe(200);
  }
  const old = await request.get("/llms-full.txt", { maxRedirects: 0 });
  expect(old.status()).toBe(308);
});

test("bisa dipasang sebagai aplikasi, dan gambarnya sesuai ukuran", async ({
  page,
  request,
}) => {
  await page.goto("/");
  const path = await meta(page, 'link[rel="manifest"]', "href");
  const manifest = await (await request.get(path)).json();
  expect(manifest).toMatchObject({
    name: "UangKU",
    display: "standalone",
    start_url: "/dashboard",
  });
  const purposes = manifest.icons.map(
    (icon: { purpose: string; sizes: string }) =>
      `${icon.sizes} ${icon.purpose}`
  );
  expect(purposes).toContain("192x192 any");
  expect(purposes).toContain("512x512 maskable");
  const shortcuts = manifest.shortcuts.map((item: { url: string }) => item.url);
  expect(shortcuts).toContain("/dashboard?voice=1");
  expect(shortcuts).toContain("/dashboard?receipt=1");

  const images = manifest.icons.map((icon: { sizes: string; src: string }) => [
    icon.src,
    icon.sizes,
  ]);
  for (const [src, size] of [...images, ["/og-image.png", "1200x630"]]) {
    const actual = await page.evaluate(async (url) => {
      const image = new Image();
      image.src = url;
      await image.decode();
      return `${image.naturalWidth}x${image.naturalHeight}`;
    }, src);
    expect(actual, src).toBe(size);
  }
});

test("alamat yang tidak ada menjawab 404 dan memberi jalan pulang", async ({
  page,
}) => {
  const response = await page.goto("/tidak/ada");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Halaman ini tidak ada"
  );
  await page.getByTestId("not-found-home").click();
  await expect(page).toHaveURL("/");
});
