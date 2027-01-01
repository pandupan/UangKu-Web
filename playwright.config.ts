import { defineConfig, devices } from "@playwright/test";

/**
 * Tanpa pengaturan apa pun, tes menjalankan `vite dev` di port 3000.
 * Isi E2E_BASE_URL untuk menguji server yang sudah berjalan, misalnya hasil `bun run start`,
 * dan CHROMIUM_PATH bila memakai Chromium yang sudah terpasang di komputer.
 */
const LOCAL_URL = "http://localhost:3000";
const baseURL = process.env.E2E_BASE_URL ?? LOCAL_URL;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  workers: 2,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL,
    locale: "id-ID",
    timezoneId: "Asia/Jakarta",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "hp", use: { ...devices["Pixel 7"] } },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "bunx vite dev --port 3000 --strictPort",
        url: `${LOCAL_URL}/api/health`,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
