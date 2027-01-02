import {
  isAllowedAndroidApkUrl,
  resolveLatestAndroidApkUrl,
} from "@/lib/android-download";
import {
  ANDROID_DOWNLOAD_PATH,
  ANDROID_RELEASES_URL,
  SITE_URL,
} from "@/lib/site";

const RESOLVED_CACHE_MAX_AGE = 300;
const FALLBACK_CACHE_MAX_AGE = 60;
const EDGE_CACHE_KEY = `${SITE_URL}${ANDROID_DOWNLOAD_PATH}`;

function getEdgeCache(): Cache | undefined {
  if (typeof caches === "undefined") {
    return undefined;
  }
  const candidate = (caches as { default?: Cache }).default;
  return candidate &&
    typeof candidate.match === "function" &&
    typeof candidate.put === "function"
    ? candidate
    : undefined;
}

function buildRedirectResponse(targetUrl: string): Response {
  const isResolvedApk = isAllowedAndroidApkUrl(targetUrl);
  const maxAge = isResolvedApk
    ? RESOLVED_CACHE_MAX_AGE
    : FALLBACK_CACHE_MAX_AGE;
  return new Response(null, {
    status: 302,
    headers: {
      Location: isResolvedApk ? targetUrl : ANDROID_RELEASES_URL,
      "Cache-Control": `public, max-age=${maxAge}`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function isCacheableRedirect(response: Response): boolean {
  const location = response.headers.get("location");
  return (
    response.status === 302 &&
    location !== null &&
    (isAllowedAndroidApkUrl(location) || location === ANDROID_RELEASES_URL)
  );
}

export async function GET(): Promise<Response> {
  const edgeCache = getEdgeCache();
  const cacheKey = new Request(EDGE_CACHE_KEY, { method: "GET" });

  if (edgeCache) {
    try {
      const cached = await edgeCache.match(cacheKey);
      if (cached && isCacheableRedirect(cached)) {
        return cached;
      }
    } catch {
      // Lanjut ambil langsung dari GitHub bila cache edge tidak tersedia.
    }
  }

  const targetUrl = await resolveLatestAndroidApkUrl();
  const response = buildRedirectResponse(targetUrl);

  if (edgeCache) {
    try {
      await edgeCache.put(cacheKey, response.clone());
    } catch {
      // Kegagalan simpan cache tidak boleh menggagalkan redirect unduhan.
    }
  }

  return response;
}
