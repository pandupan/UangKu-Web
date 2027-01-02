import { describe, expect, test } from "bun:test";
import type { AndroidDownloadFetch } from "../android-download";
import {
  ANDROID_LATEST_RELEASE_API_URL,
  isAllowedAndroidApkUrl,
  resolveLatestAndroidApkUrl,
} from "../android-download";
import { ANDROID_RELEASES_URL } from "../site";

const VALID_APK_V1_URL =
  "https://github.com/pandupan/Uangku-App/releases/download/v1.1.0/UangKU-1.1.0.apk";
const VALID_APK_V2_URL =
  "https://github.com/pandupan/Uangku-App/releases/download/v1.2.0/UangKU-1.2.0.apk";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("isAllowedAndroidApkUrl", () => {
  test("menerima URL rilis APK resmi GitHub", () => {
    expect(isAllowedAndroidApkUrl(VALID_APK_V2_URL)).toBe(true);
  });

  test.each([
    "http://github.com/pandupan/Uangku-App/releases/download/v1.2.0/UangKU-1.2.0.apk",
    "https://evil.example/pandupan/Uangku-App/releases/download/v1.2.0/UangKU-1.2.0.apk",
    "https://github.com.evil.example/pandupan/Uangku-App/releases/download/v1.2.0/UangKU-1.2.0.apk",
    "https://github.com/other-user/Uangku-App/releases/download/v1.2.0/UangKU-1.2.0.apk",
    "https://github.com/pandupan/Other-Repo/releases/download/v1.2.0/UangKU-1.2.0.apk",
    "https://github.com/pandupan/Uangku-App/releases/download/v1.2.0/../../other/releases/download/v1/evil.apk",
    "https://github.com/pandupan/Uangku-App/releases/download/v1.2.0/UangKU-1.2.0.apk?next=https://evil.example",
    "https://github.com/pandupan/Uangku-App/releases/download/v1.2.0/UangKU-1.2.0.apk#.apk",
    "https://github.com/pandupan/Uangku-App/releases/download/v1.2.0/evil.exe?file=.apk",
    "https://github.com/pandupan/Uangku-App/releases/download/v1.2.0/sub/UangKU-1.2.0.apk",
    "https://github.com/pandupan/Uangku-App/releases/download/v1.2.0%2f..%2fUangKU-1.2.0.apk",
    "https://user:pass@github.com/pandupan/Uangku-App/releases/download/v1.2.0/UangKU-1.2.0.apk",
    "https://github.com/pandupan/Uangku-App/releases/download/v1.2.0/checksums.txt",
    "https://github.com/pandupan/Uangku-App/releases/download/v1.2.0/.apk",
    "",
    null,
    undefined,
  ])("menolak URL berbahaya atau tidak valid: %p", (url) => {
    expect(isAllowedAndroidApkUrl(url)).toBe(false);
  });
});

describe("resolveLatestAndroidApkUrl", () => {
  test("memilih aset .apk terbaru, mengirim header GitHub, dan memakai cache cf", async () => {
    let seenUrl = "";
    let seenInit: Parameters<AndroidDownloadFetch>[1];
    const mockFetch: AndroidDownloadFetch = (url, init) => {
      seenUrl = url;
      seenInit = init;
      return Promise.resolve(
        jsonResponse({
          tag_name: "v1.2.0",
          assets: [
            {
              name: "UangKU-1.1.0.apk",
              browser_download_url: VALID_APK_V1_URL,
              updated_at: "2026-12-30T00:00:00Z",
            },
            {
              name: "UangKU-1.2.0.apk",
              browser_download_url: VALID_APK_V2_URL,
              updated_at: "2027-01-01T09:05:00Z",
            },
          ],
        })
      );
    };

    const resolved = await resolveLatestAndroidApkUrl(mockFetch);
    expect(resolved).toBe(VALID_APK_V2_URL);
    expect(seenUrl).toBe(ANDROID_LATEST_RELEASE_API_URL);
    const headers = new Headers(seenInit?.headers);
    expect(headers.get("User-Agent")).toBe("UangKU-Web/1.0");
    expect(headers.get("Accept")).toBe("application/vnd.github+json");
    expect(seenInit?.signal).toBeInstanceOf(AbortSignal);
    expect(seenInit?.cf).toEqual({ cacheTtl: 600, cacheEverything: true });
  });

  test("mengabaikan aset non-.apk dan tetap memilih .apk yang sah", async () => {
    const mockFetch: AndroidDownloadFetch = () =>
      Promise.resolve(
        jsonResponse({
          assets: [
            {
              name: "SHA256SUMS.txt",
              browser_download_url:
                "https://github.com/pandupan/Uangku-App/releases/download/v1.2.0/SHA256SUMS.txt",
            },
            {
              name: "source-code.zip",
              browser_download_url:
                "https://github.com/pandupan/Uangku-App/releases/download/v1.2.0/source-code.zip",
            },
            {
              name: "UangKU-1.2.0.apk.sha256",
              browser_download_url:
                "https://github.com/pandupan/Uangku-App/releases/download/v1.2.0/UangKU-1.2.0.apk.sha256",
            },
            {
              name: "UangKU-1.2.0.apk",
              browser_download_url: VALID_APK_V2_URL,
            },
          ],
        })
      );

    expect(await resolveLatestAndroidApkUrl(mockFetch)).toBe(VALID_APK_V2_URL);
  });

  test("menolak URL redirect palsu atau non-GitHub dan kembali ke releases/latest", async () => {
    const mockFetch: AndroidDownloadFetch = () =>
      Promise.resolve(
        jsonResponse({
          assets: [
            {
              name: "UangKU-1.2.0.apk",
              browser_download_url: "https://evil.example/UangKU-1.2.0.apk",
            },
          ],
        })
      );

    expect(await resolveLatestAndroidApkUrl(mockFetch)).toBe(
      ANDROID_RELEASES_URL
    );
  });

  test("mengabaikan aset .apk ber-URL tidak sah dan memilih aset .apk yang sah", async () => {
    const mockFetch: AndroidDownloadFetch = () =>
      Promise.resolve(
        jsonResponse({
          assets: [
            {
              name: "UangKU-evil.apk",
              browser_download_url:
                "https://github.com/other/repo/releases/download/v1.2.0/UangKU-evil.apk",
            },
            {
              name: "UangKU-1.2.0.apk",
              browser_download_url: VALID_APK_V2_URL,
            },
          ],
        })
      );

    expect(await resolveLatestAndroidApkUrl(mockFetch)).toBe(VALID_APK_V2_URL);
  });

  test.each([403, 500])(
    "kembali ke releases/latest saat GitHub mengembalikan HTTP %i",
    async (status) => {
      const mockFetch: AndroidDownloadFetch = () =>
        Promise.resolve(jsonResponse({ message: "error" }, status));

      expect(await resolveLatestAndroidApkUrl(mockFetch)).toBe(
        ANDROID_RELEASES_URL
      );
    }
  );

  test("kembali ke releases/latest saat terjadi network error", async () => {
    const mockFetch: AndroidDownloadFetch = () =>
      Promise.reject(new TypeError("network down"));

    expect(await resolveLatestAndroidApkUrl(mockFetch)).toBe(
      ANDROID_RELEASES_URL
    );
  });

  test("kembali ke releases/latest saat timeout dan membatalkan AbortSignal", async () => {
    let wasAborted = false;
    const mockFetch: AndroidDownloadFetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          wasAborted = true;
          reject(new DOMException("The operation was aborted.", "AbortError"));
        });
      });

    expect(await resolveLatestAndroidApkUrl(mockFetch, 20)).toBe(
      ANDROID_RELEASES_URL
    );
    expect(wasAborted).toBe(true);
  });

  test("kembali ke releases/latest saat assets kosong atau respons tidak valid", async () => {
    const cases: unknown[] = [
      { assets: [] },
      {
        assets: [{ name: "README.md", browser_download_url: VALID_APK_V2_URL }],
      },
      {
        draft: true,
        assets: [
          { name: "UangKU-1.2.0.apk", browser_download_url: VALID_APK_V2_URL },
        ],
      },
      {
        prerelease: true,
        assets: [
          { name: "UangKU-1.2.0.apk", browser_download_url: VALID_APK_V2_URL },
        ],
      },
      null,
      {},
    ];

    const results = await Promise.all(
      cases.map((payload) => {
        const mockFetch: AndroidDownloadFetch = () =>
          Promise.resolve(jsonResponse(payload));
        return resolveLatestAndroidApkUrl(mockFetch);
      })
    );
    expect(results).toEqual(cases.map(() => ANDROID_RELEASES_URL));
  });
});
