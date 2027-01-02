import { ANDROID_RELEASES_URL } from "./site";

export const ANDROID_LATEST_RELEASE_API_URL =
  "https://api.github.com/repos/pandupan/Uangku-App/releases/latest";
export const ANDROID_APK_DOWNLOAD_PREFIX =
  "https://github.com/pandupan/Uangku-App/releases/download/";

const ANDROID_APK_DOWNLOAD_PATH_PREFIX =
  "/pandupan/Uangku-App/releases/download/";
const GITHUB_API_TIMEOUT_MS = 4000;
const GITHUB_API_CACHE_TTL_SECONDS = 600;
const GITHUB_USER_AGENT = "UangKU-Web/1.0";
const GITHUB_ACCEPT = "application/vnd.github+json";
const ENCODED_SEPARATOR_PATTERN = /%(?:2f|5c)/iu;

export type AndroidDownloadFetch = (
  input: string,
  init?: RequestInit & {
    cf?: { cacheEverything?: boolean; cacheTtl?: number };
  }
) => Promise<Response>;

interface GitHubReleaseAsset {
  browser_download_url?: unknown;
  name?: unknown;
  updated_at?: unknown;
}

interface GitHubReleasePayload {
  assets?: unknown;
  draft?: unknown;
  prerelease?: unknown;
}

/**
 * Memastikan tautan unduhan benar-benar berasal dari rilis APK resmi
 * `pandupan/Uangku-App` di GitHub, supaya tidak bisa dipakai untuk open redirect.
 */
export function isAllowedAndroidApkUrl(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    !value.startsWith(ANDROID_APK_DOWNLOAD_PREFIX) ||
    !value.endsWith(".apk") ||
    value.includes("\\") ||
    !URL.canParse(value)
  ) {
    return false;
  }

  const parsed = new URL(value);
  if (
    parsed.protocol !== "https:" ||
    parsed.origin !== "https://github.com" ||
    parsed.username !== "" ||
    parsed.password !== "" ||
    parsed.search !== "" ||
    parsed.hash !== "" ||
    parsed.href !== value ||
    !parsed.pathname.startsWith(ANDROID_APK_DOWNLOAD_PATH_PREFIX) ||
    !parsed.pathname.endsWith(".apk")
  ) {
    return false;
  }

  const suffix = parsed.pathname.slice(ANDROID_APK_DOWNLOAD_PATH_PREFIX.length);
  if (ENCODED_SEPARATOR_PATTERN.test(suffix)) {
    return false;
  }

  const segments = suffix.split("/");
  if (segments.length !== 2) {
    return false;
  }
  const [tag, fileName] = segments;
  return (
    tag.length > 0 &&
    tag !== "." &&
    tag !== ".." &&
    fileName.length > 4 &&
    fileName !== ".apk" &&
    fileName.endsWith(".apk")
  );
}

function pickLatestApkAssetUrl(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }
  const release = payload as GitHubReleasePayload;
  if (
    release.draft === true ||
    release.prerelease === true ||
    !Array.isArray(release.assets)
  ) {
    return null;
  }

  let bestUrl: string | null = null;
  let bestTimestamp = Number.NEGATIVE_INFINITY;

  for (const item of release.assets) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const asset = item as GitHubReleaseAsset;
    if (
      typeof asset.name !== "string" ||
      !asset.name.endsWith(".apk") ||
      !isAllowedAndroidApkUrl(asset.browser_download_url)
    ) {
      continue;
    }

    const parsedTimestamp =
      typeof asset.updated_at === "string"
        ? Date.parse(asset.updated_at)
        : Number.NaN;

    if (
      bestUrl === null ||
      (!Number.isNaN(parsedTimestamp) && parsedTimestamp > bestTimestamp)
    ) {
      bestUrl = asset.browser_download_url;
      bestTimestamp = Number.isNaN(parsedTimestamp)
        ? Number.NEGATIVE_INFINITY
        : parsedTimestamp;
    }
  }

  return bestUrl;
}

/**
 * Mengambil tautan APK Android terbaru dari GitHub Releases API dengan
 * validasi allowlist ketat. Bila gagal, timeout, atau tidak valid, kembali
 * ke halaman rilis terbaru GitHub.
 */
export async function resolveLatestAndroidApkUrl(
  fetchImpl: AndroidDownloadFetch = fetch,
  timeoutMs = GITHUB_API_TIMEOUT_MS
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(ANDROID_LATEST_RELEASE_API_URL, {
      headers: {
        Accept: GITHUB_ACCEPT,
        "User-Agent": GITHUB_USER_AGENT,
      },
      signal: controller.signal,
      cf: {
        cacheTtl: GITHUB_API_CACHE_TTL_SECONDS,
        cacheEverything: true,
      },
    });
    if (!response.ok) {
      return ANDROID_RELEASES_URL;
    }
    const payload: unknown = await response.json();
    return pickLatestApkAssetUrl(payload) ?? ANDROID_RELEASES_URL;
  } catch {
    return ANDROID_RELEASES_URL;
  } finally {
    clearTimeout(timer);
  }
}
