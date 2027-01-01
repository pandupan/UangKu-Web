// biome-ignore-all lint/performance/noAwaitInLoops: langkah tes memang harus berurutan
import type { Page } from "@playwright/test";
import { test as base, expect, randomIp, watchErrors } from "./helpers";

/** `page` di sini adalah pengunjung yang belum masuk. Kesalahan JavaScript dan 5xx menggagalkan tes. */
export const test = base.extend({
  page: async ({ page }, use) => {
    await page
      .context()
      .setExtraHTTPHeaders({ "cf-connecting-ip": randomIp() });
    const errors = watchErrors(page);
    await use(page);
    expect(errors).toEqual([]);
  },
});

/** Lebar layar yang diuji, dari HP kecil sampai layar besar. */
export async function expectNoSideScroll(page: Page) {
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const extra = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(extra, `${page.url()} pada ${width}px`).toBeLessThanOrEqual(0);
  }
}

export { expect, PASSWORD } from "./helpers";
