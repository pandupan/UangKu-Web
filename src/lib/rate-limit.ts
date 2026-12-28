export interface RateLimitBinding {
  limit: (options: {
    delta?: number;
    key: string;
  }) => Promise<{ success: boolean }>;
}

export interface RateLimitEntry {
  expiresAt: number;
  timestamps: number[];
}

export interface SlidingWindowStore {
  entries: Map<string, RateLimitEntry>;
  lastPruneAt: number;
  maxKeys: number;
  writesSincePrune: number;
}

export interface CheckRateLimitOptions {
  binding?: RateLimitBinding | null;
  key: string;
  limit: number;
  now?: number;
  store?: SlidingWindowStore;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSec: number;
  source: "binding" | "memory";
}

export type StorageFolderName =
  "avatars" | "receipts" | "settlements" | "wallets";

export type DetectedImageMimeType =
  | "image/jpeg"
  | "image/png"
  | "image/webp"
  | "image/gif"
  | "image/heic"
  | "image/heif";

export interface ImageMagicCheckResult {
  detectedMime: DetectedImageMimeType | null;
  reason?: "EMPTY" | "INVALID_MAGIC_BYTES" | "MIME_MISMATCH";
  valid: boolean;
}

export interface ParsedStorageKey {
  filename: string;
  folder: StorageFolderName;
  key: string;
  ownerId: string;
}

export const MAX_RATE_LIMIT_KEYS = 5000;
const PRUNE_INTERVAL_MS = 30_000;
const PRUNE_WRITE_THRESHOLD = 64;
const DEFAULT_RATE_LIMIT_MESSAGE =
  "Terlalu banyak percobaan dalam waktu singkat. Coba lagi sebentar lagi ya.";

const IPV4_PART_REGEX = /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/u;
const IPV6_SAFE_REGEX = /^[0-9a-fA-F:]{2,45}$/u;
const SAFE_OWNER_ID_REGEX = /^[A-Za-z0-9_-]{1,128}$/u;
const SAFE_FILENAME_REGEX =
  /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,159}\.(?:jpg|jpeg|png|webp|gif|heic|heif)$/iu;
const ENCODED_TRAVERSAL_REGEX = /%2e|%2f|%5c/iu;

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

const ALLOWED_STORAGE_FOLDERS: ReadonlySet<string> = new Set([
  "avatars",
  "receipts",
  "settlements",
  "wallets",
]);

const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx"]);
const HEIF_BRANDS = new Set(["mif1", "msf1", "heif"]);

/**
 * Baseline security headers applied to every Worker HTTP response unless the
 * route handler already provided a stricter value for that header.
 */
export const BASELINE_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(self), microphone=(self), geolocation=()",
};

/**
 * Creates a bounded in-memory sliding-window store for local fallback rate limiting.
 */
export function createRateLimitStore(
  maxKeys = MAX_RATE_LIMIT_KEYS
): SlidingWindowStore {
  return {
    entries: new Map(),
    maxKeys: Math.max(1, Math.trunc(maxKeys)),
    lastPruneAt: 0,
    writesSincePrune: 0,
  };
}

const defaultRateLimitStore = createRateLimitStore();

/**
 * Removes expired entries from the sliding-window store to bound memory usage
 * across long-lived Worker isolates.
 */
export function pruneRateLimitStore(
  store: SlidingWindowStore = defaultRateLimitStore,
  now = Date.now()
): number {
  let removed = 0;

  for (const [key, entry] of store.entries) {
    if (entry.expiresAt <= now || entry.timestamps.length === 0) {
      store.entries.delete(key);
      removed += 1;
    }
  }

  if (store.entries.size > store.maxKeys) {
    const overflow = store.entries.size - store.maxKeys;
    let evicted = 0;
    for (const key of store.entries.keys()) {
      store.entries.delete(key);
      evicted += 1;
      removed += 1;
      if (evicted >= overflow) {
        break;
      }
    }
  }

  store.lastPruneAt = now;
  store.writesSincePrune = 0;
  return removed;
}

/**
 * Clears the default isolate rate-limit store (used in unit tests).
 */
export function resetDefaultRateLimitStore(): void {
  defaultRateLimitStore.entries.clear();
  defaultRateLimitStore.lastPruneAt = 0;
  defaultRateLimitStore.writesSincePrune = 0;
}

/**
 * Returns the number of keys currently tracked in a rate-limit store.
 */
export function getRateLimitStoreSize(
  store: SlidingWindowStore = defaultRateLimitStore
): number {
  return store.entries.size;
}

function checkSlidingWindowMemory(options: {
  key: string;
  limit: number;
  now: number;
  store: SlidingWindowStore;
  windowMs: number;
}): RateLimitResult {
  const { key, limit, now, store, windowMs } = options;

  if (limit <= 0) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.max(1, Math.ceil(Math.max(windowMs, 1000) / 1000)),
      limit: 0,
      source: "memory",
    };
  }

  store.writesSincePrune += 1;
  if (
    store.entries.size >= store.maxKeys ||
    store.writesSincePrune >= PRUNE_WRITE_THRESHOLD ||
    now - store.lastPruneAt >= PRUNE_INTERVAL_MS
  ) {
    pruneRateLimitStore(store, now);
  }

  const windowStart = now - windowMs;
  const existing = store.entries.get(key);
  const recentTimestamps = existing
    ? existing.timestamps.filter((timestamp) => timestamp > windowStart)
    : [];

  if (recentTimestamps.length >= limit) {
    const oldest = recentTimestamps[0] ?? now;
    const retryAfterMs = Math.max(1000, oldest + windowMs - now);
    store.entries.delete(key);
    store.entries.set(key, {
      timestamps: recentTimestamps,
      expiresAt: oldest + windowMs,
    });
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.ceil(retryAfterMs / 1000),
      limit,
      source: "memory",
    };
  }

  recentTimestamps.push(now);

  if (!existing && store.entries.size >= store.maxKeys) {
    const oldestKey = store.entries.keys().next().value;
    if (oldestKey !== undefined) {
      store.entries.delete(oldestKey);
    }
  }

  // Re-insert so Map iteration order reflects recency for bounded eviction.
  store.entries.delete(key);
  store.entries.set(key, {
    timestamps: recentTimestamps,
    expiresAt: now + windowMs,
  });

  return {
    allowed: true,
    remaining: Math.max(0, limit - recentTimestamps.length),
    retryAfterSec: 0,
    limit,
    source: "memory",
  };
}

/**
 * Checks a request against an optional Cloudflare Workers `RateLimit` binding,
 * falling back to a bounded in-memory sliding-window `Map` when no binding is
 * configured or if the binding call fails.
 */
export async function checkRateLimit(
  options: CheckRateLimitOptions
): Promise<RateLimitResult> {
  const {
    binding,
    key,
    limit,
    now = Date.now(),
    store = defaultRateLimitStore,
    windowMs,
  } = options;

  const safeWindowMs = Math.max(1000, Math.trunc(windowMs));
  const safeLimit = Math.trunc(limit);

  if (binding && typeof binding.limit === "function") {
    try {
      const outcome = await binding.limit({ key });
      if (outcome.success) {
        return {
          allowed: true,
          remaining: Math.max(0, safeLimit - 1),
          retryAfterSec: 0,
          limit: safeLimit,
          source: "binding",
        };
      }
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.max(1, Math.ceil(safeWindowMs / 1000)),
        limit: safeLimit,
        source: "binding",
      };
    } catch {
      // Fall through to bounded in-memory limiter if Workers binding errors.
    }
  }

  return checkSlidingWindowMemory({
    key,
    limit: safeLimit,
    now,
    store,
    windowMs: safeWindowMs,
  });
}

/**
 * Builds a friendly Indonesian HTTP 429 JSON response with `Retry-After`.
 */
export function rateLimitResponse(
  retryAfterSec: number,
  message = DEFAULT_RATE_LIMIT_MESSAGE
): Response {
  const safeRetryAfter = Math.max(
    1,
    Math.ceil(Number.isFinite(retryAfterSec) ? retryAfterSec : 60)
  );

  return Response.json(
    {
      error: message,
      code: "RATE_LIMITED",
      retryAfter: safeRetryAfter,
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(safeRetryAfter),
        "Cache-Control": "private, no-store",
      },
    }
  );
}

function isValidIpToken(raw: string): boolean {
  if (!raw || raw.length > 64 || hasControlChar(raw)) {
    return false;
  }

  const ipv4Parts = raw.split(".");
  if (ipv4Parts.length === 4) {
    return ipv4Parts.every((part) => IPV4_PART_REGEX.test(part));
  }

  if (raw.includes(":") && IPV6_SAFE_REGEX.test(raw)) {
    return true;
  }

  return false;
}

/**
 * Extracts a validated client IP from `cf-connecting-ip` or the first entry
 * of `x-forwarded-for`, returning `"unknown"` when absent or malformed.
 */
export function getClientIp(request: Request): string {
  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp && isValidIpToken(cfIp)) {
    return cfIp;
  }

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const firstIp = forwarded.split(",")[0]?.trim() ?? "";
    if (isValidIpToken(firstIp)) {
      return firstIp;
    }
  }

  return "unknown";
}

function cloneResponseWithHeaders(
  response: Response,
  headers: Headers
): Response {
  const body = NULL_BODY_STATUSES.has(response.status) ? null : response.body;
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * Applies baseline security headers to a Response without overwriting headers
 * already set by a route handler, preserving redirects, streams, and assets.
 */
export function applySecurityHeaders(response: Response): Response {
  if (
    response.status === 101 ||
    ("webSocket" in response &&
      response.webSocket !== null &&
      response.webSocket !== undefined)
  ) {
    return response;
  }

  const missingEntries = Object.entries(BASELINE_SECURITY_HEADERS).filter(
    ([headerName]) => !response.headers.has(headerName)
  );
  if (missingEntries.length === 0) {
    return response;
  }

  try {
    for (const [headerName, headerValue] of missingEntries) {
      response.headers.set(headerName, headerValue);
    }
    return response;
  } catch {
    const clonedHeaders = new Headers(response.headers);
    for (const [headerName, headerValue] of missingEntries) {
      if (!clonedHeaders.has(headerName)) {
        clonedHeaders.set(headerName, headerValue);
      }
    }
    return cloneResponseWithHeaders(response, clonedHeaders);
  }
}

/**
 * Ensures `Cache-Control: private, no-store` is set on sensitive API responses.
 */
export function withPrivateNoStore(response: Response): Response {
  try {
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch {
    const clonedHeaders = new Headers(response.headers);
    clonedHeaders.set("Cache-Control", "private, no-store");
    return cloneResponseWithHeaders(response, clonedHeaders);
  }
}

function readAscii(bytes: Uint8Array, start: number, length: number): string {
  let out = "";
  for (let i = start; i < start + length; i += 1) {
    out += String.fromCharCode(bytes[i] ?? 0);
  }
  return out;
}

/**
 * Inspects binary magic bytes to detect supported raster image formats
 * (PNG, JPEG, WebP, GIF, HEIC, HEIF). Returns `null` for HTML, SVG, JS, or
 * unrecognized payloads.
 */
export function detectImageMimeFromBytes(
  bytes: Uint8Array
): DetectedImageMimeType | null {
  if (bytes.length < 4) {
    return null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  // GIF: GIF87a / GIF89a
  if (bytes.length >= 6) {
    const header = readAscii(bytes, 0, 6);
    if (header === "GIF87a" || header === "GIF89a") {
      return "image/gif";
    }
  }

  // WebP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    readAscii(bytes, 0, 4) === "RIFF" &&
    readAscii(bytes, 8, 4) === "WEBP"
  ) {
    return "image/webp";
  }

  // HEIC / HEIF (ISO BMFF ftyp box)
  if (bytes.length >= 12 && readAscii(bytes, 4, 4) === "ftyp") {
    const brand = readAscii(bytes, 8, 4).toLowerCase();
    if (HEIC_BRANDS.has(brand)) {
      return "image/heic";
    }
    if (HEIF_BRANDS.has(brand)) {
      return "image/heif";
    }
  }

  return null;
}

function normalizeClaimedMime(contentType?: string | null): string {
  const base = (contentType ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (base === "image/jpg") {
    return "image/jpeg";
  }
  return base;
}

function areCompatibleImageMimes(
  claimed: string,
  detected: DetectedImageMimeType
): boolean {
  if (!claimed || claimed === "application/octet-stream") {
    return true;
  }
  if (claimed === detected) {
    return true;
  }
  if (
    (claimed === "image/heic" && detected === "image/heif") ||
    (claimed === "image/heif" && detected === "image/heic")
  ) {
    return true;
  }
  return false;
}

/**
 * Verifies uploaded image bytes against magic signatures and ensures the
 * declared `Content-Type` matches the detected image format family.
 */
export function verifyImageMagicBytes(
  bytes: Uint8Array,
  claimedContentType?: string | null
): ImageMagicCheckResult {
  if (bytes.byteLength === 0) {
    return { valid: false, detectedMime: null, reason: "EMPTY" };
  }

  const detectedMime = detectImageMimeFromBytes(bytes);
  if (!detectedMime) {
    return { valid: false, detectedMime: null, reason: "INVALID_MAGIC_BYTES" };
  }

  const normalizedClaimed = normalizeClaimedMime(claimedContentType);
  if (!areCompatibleImageMimes(normalizedClaimed, detectedMime)) {
    return { valid: false, detectedMime, reason: "MIME_MISMATCH" };
  }

  return { valid: true, detectedMime };
}

/**
 * Strictly parses and validates `/api/files/[...key]` segments into a canonical
 * `<folder>/<ownerId>/<filename>` storage key, blocking path traversal,
 * double-encoded separators, backslashes, and null bytes.
 */
export function parseSafeStorageKey(
  segments: readonly string[]
): ParsedStorageKey | null {
  if (segments.length !== 3) {
    return null;
  }

  const decoded: string[] = [];
  for (const segment of segments) {
    if (!segment || hasControlChar(segment)) {
      return null;
    }
    let value: string;
    try {
      value = decodeURIComponent(segment);
    } catch {
      return null;
    }
    if (
      !value ||
      value === "." ||
      value === ".." ||
      value.includes("..") ||
      value.includes("/") ||
      value.includes("\\") ||
      hasControlChar(value) ||
      ENCODED_TRAVERSAL_REGEX.test(value)
    ) {
      return null;
    }
    decoded.push(value);
  }

  const [folder, ownerId, filename] = decoded;
  if (!(folder && ownerId && filename)) {
    return null;
  }
  if (!ALLOWED_STORAGE_FOLDERS.has(folder)) {
    return null;
  }
  if (!SAFE_OWNER_ID_REGEX.test(ownerId)) {
    return null;
  }
  if (!SAFE_FILENAME_REGEX.test(filename)) {
    return null;
  }

  return {
    folder: folder as StorageFolderName,
    ownerId,
    filename,
    key: `${folder}/${ownerId}/${filename}`,
  };
}

/**
 * Verifies that a client-supplied storage key is structurally safe (no path
 * traversal or unexpected folder/extension) and strictly scoped to the given
 * folder and authenticated owner user ID (`<folder>/<userId>/<filename>`).
 */
export function isOwnedStorageKeyPrefix(
  key: string,
  folder: StorageFolderName,
  userId: string
): boolean {
  if (!(key && userId)) {
    return false;
  }
  const parsed = parseSafeStorageKey(key.split("/"));
  if (!parsed) {
    return false;
  }
  return parsed.folder === folder && parsed.ownerId === userId;
}
