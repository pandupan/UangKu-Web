import type { APIRequestContext, Browser, Page } from "@playwright/test";
import { test as base, expect } from "@playwright/test";

const PASSWORD = "Lokal12345!";

export interface TestUser {
  /** Memanggil API sebagai pengguna ini dan memastikan statusnya sesuai. */
  api: <T = Record<string, unknown>>(
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    body?: unknown,
    expectedStatus?: number
  ) => Promise<T>;
  email: string;
  name: string;
  page: Page;
}

/** Alamat IP acak supaya batas percobaan daftar dan masuk tidak dihitung bersama antar tes. */
export function randomIp(): string {
  const part = () => Math.floor(Math.random() * 254) + 1;
  return `10.${part()}.${part()}.${part()}`;
}

function buildApi(request: APIRequestContext, origin: string): TestUser["api"] {
  return async (method, path, body, expectedStatus) => {
    const response = await request.fetch(path, {
      method,
      data: body,
      headers: { Origin: origin },
    });
    const text = await response.text();
    if (expectedStatus === undefined) {
      expect(response.ok(), `${method} ${path}: ${text}`).toBe(true);
    } else {
      expect(response.status(), `${method} ${path}: ${text}`).toBe(
        expectedStatus
      );
    }
    return text ? JSON.parse(text) : null;
  };
}

/** Membuat akun baru lewat API dengan jendela peramban sendiri. */
export async function createUser(
  browser: Browser,
  baseURL: string,
  name = "Dinda Lestari",
  contextOptions: Parameters<Browser["newContext"]>[0] = {}
): Promise<TestUser> {
  const context = await browser.newContext({
    ...contextOptions,
    baseURL,
    extraHTTPHeaders: { "cf-connecting-ip": randomIp() },
  });
  const email = `tes-${crypto.randomUUID()}@uangku.test`;
  const api = buildApi(context.request, baseURL);
  await api("POST", "/api/auth/sign-up/email", {
    name,
    email,
    password: PASSWORD,
  });
  return { api, email, name, page: await context.newPage() };
}

/** Kesalahan JavaScript, console.error, dan respons 5xx yang muncul di sebuah halaman. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    // Respons 4xx yang memang diuji ikut dicatat peramban sebagai error, jadi dilewati.
    if (
      message.type() === "error" &&
      !message.text().includes("Failed to load resource")
    ) {
      errors.push(`console: ${message.text()}`);
    }
  });
  page.on("response", (response) => {
    if (response.status() >= 500) {
      errors.push(`${response.status()} ${response.url()}`);
    }
  });
  return errors;
}

/**
 * `user`: akun baru yang sudah masuk, sesuai ukuran layar proyek yang berjalan.
 * Tes gagal bila halamannya memunculkan kesalahan JavaScript atau respons 5xx.
 */
export const test = base.extend<{ user: TestUser }>({
  user: async ({ browser, baseURL, contextOptions, viewport }, use) => {
    const user = await createUser(browser, baseURL ?? "", undefined, {
      ...contextOptions,
      viewport,
    });
    const errors = watchErrors(user.page);
    await use(user);
    expect(errors).toEqual([]);
    await user.page.context().close();
  },
});

export { expect } from "@playwright/test";
export { PASSWORD };
