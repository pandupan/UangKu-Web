import { beforeEach, describe, expect, test } from "bun:test";
import { escapeCsvCell, handleApiError } from "../api-helpers";
import {
  applySecurityHeaders,
  BASELINE_SECURITY_HEADERS,
  checkRateLimit,
  createRateLimitStore,
  detectImageMimeFromBytes,
  getClientIp,
  getRateLimitStoreSize,
  isOwnedStorageKeyPrefix,
  parseSafeStorageKey,
  pruneRateLimitStore,
  rateLimitResponse,
  resetDefaultRateLimitStore,
  verifyImageMagicBytes,
} from "../rate-limit";

const PNG_HEADER = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const JPEG_HEADER = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const GIF89A_HEADER = new TextEncoder().encode("GIF89a\x01\x00\x01\x00");
const GIF87A_HEADER = new TextEncoder().encode("GIF87a\x01\x00\x01\x00");
const WEBP_HEADER = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);
const HEIC_HEADER = new Uint8Array([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63,
]);
const HEIF_HEADER = new Uint8Array([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x69, 0x66, 0x31,
]);

describe("Sliding-Window Rate Limiter", () => {
  beforeEach(() => {
    resetDefaultRateLimitStore();
  });

  test("allows requests up to limit, blocks excess with Retry-After, and resets after window", async () => {
    const store = createRateLimitStore();
    const baseTime = 1_700_000_000_000;

    const first = await checkRateLimit({
      key: "voice:u1",
      limit: 2,
      windowMs: 10_000,
      now: baseTime,
      store,
    });
    expect(first.allowed).toBe(true);
    expect(first.remaining).toBe(1);
    expect(first.source).toBe("memory");

    const second = await checkRateLimit({
      key: "voice:u1",
      limit: 2,
      windowMs: 10_000,
      now: baseTime + 2000,
      store,
    });
    expect(second.allowed).toBe(true);
    expect(second.remaining).toBe(0);

    const blocked = await checkRateLimit({
      key: "voice:u1",
      limit: 2,
      windowMs: 10_000,
      now: baseTime + 3000,
      store,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSec).toBe(7);

    // After oldest request expires at baseTime + 10_000, one slot opens again
    const reset = await checkRateLimit({
      key: "voice:u1",
      limit: 2,
      windowMs: 10_000,
      now: baseTime + 10_001,
      store,
    });
    expect(reset.allowed).toBe(true);
    expect(reset.remaining).toBe(0);

    // After both expire, full quota resets
    const fullyReset = await checkRateLimit({
      key: "voice:u1",
      limit: 2,
      windowMs: 10_000,
      now: baseTime + 25_000,
      store,
    });
    expect(fullyReset.allowed).toBe(true);
    expect(fullyReset.remaining).toBe(1);
  });

  test("prunes expired entries and bounds memory to maxKeys", async () => {
    const store = createRateLimitStore(3);
    const t0 = 1_700_000_000_000;

    await checkRateLimit({
      key: "k1",
      limit: 5,
      windowMs: 1000,
      now: t0,
      store,
    });
    await checkRateLimit({
      key: "k2",
      limit: 5,
      windowMs: 1000,
      now: t0,
      store,
    });
    await checkRateLimit({
      key: "k3",
      limit: 5,
      windowMs: 60_000,
      now: t0,
      store,
    });
    expect(getRateLimitStoreSize(store)).toBe(3);

    // Adding k4 before expiry evicts oldest entry to stay bounded at maxKeys=3
    await checkRateLimit({
      key: "k4",
      limit: 5,
      windowMs: 60_000,
      now: t0 + 100,
      store,
    });
    expect(getRateLimitStoreSize(store)).toBe(3);

    // Pruning after 5s removes k2 (1s window) and keeps k3 & k4
    const removed = pruneRateLimitStore(store, t0 + 5000);
    expect(removed).toBe(1);
    expect(getRateLimitStoreSize(store)).toBe(2);
  });

  test("uses optional Cloudflare Workers RateLimit binding and falls back when binding throws", async () => {
    const seenKeys: string[] = [];
    const allowedBinding = {
      limit(options: { key: string }) {
        seenKeys.push(options.key);
        return Promise.resolve({ success: true });
      },
    };
    const blockedBinding = {
      limit() {
        return Promise.resolve({ success: false });
      },
    };
    const failingBinding = {
      limit() {
        return Promise.reject(new Error("binding unavailable"));
      },
    };

    const ok = await checkRateLimit({
      key: "upload:u1",
      limit: 20,
      windowMs: 60_000,
      binding: allowedBinding,
    });
    expect(ok.allowed).toBe(true);
    expect(ok.source).toBe("binding");
    expect(seenKeys).toEqual(["upload:u1"]);

    const denied = await checkRateLimit({
      key: "upload:u1",
      limit: 20,
      windowMs: 60_000,
      binding: blockedBinding,
    });
    expect(denied.allowed).toBe(false);
    expect(denied.retryAfterSec).toBe(60);
    expect(denied.source).toBe("binding");

    const fallback = await checkRateLimit({
      key: "upload:u2",
      limit: 2,
      windowMs: 60_000,
      binding: failingBinding,
      store: createRateLimitStore(),
    });
    expect(fallback.allowed).toBe(true);
    expect(fallback.source).toBe("memory");
  });

  test("builds friendly Indonesian HTTP 429 JSON response with Retry-After and no-store", async () => {
    const response = rateLimitResponse(12.2);
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("13");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");

    const payload = (await response.json()) as {
      code: string;
      error: string;
      retryAfter: number;
    };
    expect(payload.code).toBe("RATE_LIMITED");
    expect(payload.retryAfter).toBe(13);
    expect(payload.error).not.toContain("—");
    expect(payload.error).not.toContain("–");
    expect(payload.error.length).toBeGreaterThan(10);
  });
});

describe("getClientIp", () => {
  test("prefers valid cf-connecting-ip over x-forwarded-for", () => {
    const req = new Request("https://uangku.example/api/test", {
      headers: {
        "cf-connecting-ip": "203.0.113.10",
        "x-forwarded-for": "198.51.100.2, 10.0.0.1",
      },
    });
    expect(getClientIp(req)).toBe("203.0.113.10");
  });

  test("reads first valid IP from x-forwarded-for including IPv6", () => {
    const ipv4Req = new Request("https://uangku.example/api/test", {
      headers: { "x-forwarded-for": " 198.51.100.25 , 10.0.0.1 " },
    });
    expect(getClientIp(ipv4Req)).toBe("198.51.100.25");

    const ipv6Req = new Request("https://uangku.example/api/test", {
      headers: { "cf-connecting-ip": "2001:db8::1" },
    });
    expect(getClientIp(ipv6Req)).toBe("2001:db8::1");
  });

  test("returns unknown when headers are missing or malformed", () => {
    expect(getClientIp(new Request("https://uangku.example/api/test"))).toBe(
      "unknown"
    );
    expect(
      getClientIp(
        new Request("https://uangku.example/api/test", {
          headers: {
            "cf-connecting-ip": "999.999.999.999",
            "x-forwarded-for": "not-an-ip, 1.2.3.4",
          },
        })
      )
    ).toBe("unknown");
  });
});

describe("Image Magic-Byte Verification", () => {
  test("recognizes valid PNG, JPEG, WebP, GIF, HEIC, and HEIF signatures", () => {
    expect(detectImageMimeFromBytes(PNG_HEADER)).toBe("image/png");
    expect(detectImageMimeFromBytes(JPEG_HEADER)).toBe("image/jpeg");
    expect(detectImageMimeFromBytes(WEBP_HEADER)).toBe("image/webp");
    expect(detectImageMimeFromBytes(GIF89A_HEADER)).toBe("image/gif");
    expect(detectImageMimeFromBytes(GIF87A_HEADER)).toBe("image/gif");
    expect(detectImageMimeFromBytes(HEIC_HEADER)).toBe("image/heic");
    expect(detectImageMimeFromBytes(HEIF_HEADER)).toBe("image/heif");

    expect(verifyImageMagicBytes(PNG_HEADER, "image/png")).toEqual({
      valid: true,
      detectedMime: "image/png",
    });
    expect(verifyImageMagicBytes(JPEG_HEADER, "image/jpg")).toEqual({
      valid: true,
      detectedMime: "image/jpeg",
    });
    expect(verifyImageMagicBytes(HEIF_HEADER, "image/heic")).toEqual({
      valid: true,
      detectedMime: "image/heif",
    });
    expect(
      verifyImageMagicBytes(WEBP_HEADER, "application/octet-stream")
    ).toEqual({
      valid: true,
      detectedMime: "image/webp",
    });
  });

  test("rejects HTML, SVG, and JavaScript payloads disguised as image/png", () => {
    const encoder = new TextEncoder();
    const htmlBytes = encoder.encode(
      "<!doctype html><html><script>alert(1)</script></html>"
    );
    const svgBytes = encoder.encode(
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'
    );
    const jsBytes = encoder.encode("console.log('not an image');");

    for (const payload of [htmlBytes, svgBytes, jsBytes]) {
      expect(detectImageMimeFromBytes(payload)).toBeNull();
      const result = verifyImageMagicBytes(payload, "image/png");
      expect(result.valid).toBe(false);
      expect(result.detectedMime).toBeNull();
      expect(result.reason).toBe("INVALID_MAGIC_BYTES");
    }
  });

  test("rejects empty files and declared MIME mismatches", () => {
    expect(verifyImageMagicBytes(new Uint8Array(), "image/png")).toEqual({
      valid: false,
      detectedMime: null,
      reason: "EMPTY",
    });
    expect(verifyImageMagicBytes(JPEG_HEADER, "image/png")).toEqual({
      valid: false,
      detectedMime: "image/jpeg",
      reason: "MIME_MISMATCH",
    });
    expect(verifyImageMagicBytes(PNG_HEADER, "image/svg+xml")).toEqual({
      valid: false,
      detectedMime: "image/png",
      reason: "MIME_MISMATCH",
    });
  });
});

describe("Storage Key Path-Traversal Protection", () => {
  test("accepts canonical folder/owner/filename keys", () => {
    expect(
      parseSafeStorageKey([
        "receipts",
        "user_abc123",
        "550e8400-e29b-41d4-a716-446655440000.png",
      ])
    ).toEqual({
      folder: "receipts",
      ownerId: "user_abc123",
      filename: "550e8400-e29b-41d4-a716-446655440000.png",
      key: "receipts/user_abc123/550e8400-e29b-41d4-a716-446655440000.png",
    });
  });

  test("rejects path traversal, double encoding, backslashes, and unexpected folders/extensions", () => {
    expect(parseSafeStorageKey(["receipts", "..", "secret.png"])).toBeNull();
    expect(
      parseSafeStorageKey(["receipts", "user_1", "..%2fsecret.png"])
    ).toBeNull();
    expect(
      parseSafeStorageKey(["receipts", "user_1", "%252e%252e.png"])
    ).toBeNull();
    expect(parseSafeStorageKey(["receipts", "user_1", "a\\b.png"])).toBeNull();
    expect(parseSafeStorageKey(["receipts", "user_1", "bad.svg"])).toBeNull();
    expect(parseSafeStorageKey(["secrets", "user_1", "a.png"])).toBeNull();
    expect(parseSafeStorageKey(["receipts", "user_1"])).toBeNull();
    expect(
      parseSafeStorageKey(["receipts", "user_1", "a", "b.png"])
    ).toBeNull();
  });
});

describe("Baseline Security Headers Helper", () => {
  test("adds missing baseline headers without overwriting existing values", () => {
    const res = new Response("ok", {
      status: 200,
      headers: {
        "X-Frame-Options": "SAMEORIGIN",
        "Content-Type": "text/plain",
      },
    });
    const hardened = applySecurityHeaders(res);

    expect(hardened.headers.get("X-Content-Type-Options")).toBe(
      BASELINE_SECURITY_HEADERS["X-Content-Type-Options"]
    );
    expect(hardened.headers.get("X-Frame-Options")).toBe("SAMEORIGIN");
    expect(hardened.headers.get("Referrer-Policy")).toBe(
      BASELINE_SECURITY_HEADERS["Referrer-Policy"]
    );
    expect(hardened.headers.get("Permissions-Policy")).toBe(
      BASELINE_SECURITY_HEADERS["Permissions-Policy"]
    );
  });

  test("handles immutable redirect responses with multiple Set-Cookie headers", () => {
    const redirect = Response.redirect("https://uangku.example/dashboard", 302);
    const hardened = applySecurityHeaders(redirect);

    expect(hardened.status).toBe(302);
    expect(hardened.headers.get("Location")).toBe(
      "https://uangku.example/dashboard"
    );
    expect(hardened.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(hardened.headers.get("X-Frame-Options")).toBe("DENY");

    const cookies = new Headers();
    cookies.append("Set-Cookie", "a=1; Path=/; HttpOnly");
    cookies.append("Set-Cookie", "b=2; Path=/; HttpOnly");
    const multiCookie = applySecurityHeaders(
      new Response(null, { status: 204, headers: cookies })
    );
    expect(multiCookie.status).toBe(204);
    expect(multiCookie.headers.getSetCookie()).toEqual([
      "a=1; Path=/; HttpOnly",
      "b=2; Path=/; HttpOnly",
    ]);
  });
});

describe("Ownership Prefix, CSV Injection, and Error Redaction", () => {
  test("validates storage key ownership prefixes strictly", () => {
    const validKey =
      "receipts/user_abc/550e8400-e29b-41d4-a716-446655440000.png";
    expect(isOwnedStorageKeyPrefix(validKey, "receipts", "user_abc")).toBe(
      true
    );
    expect(isOwnedStorageKeyPrefix(validKey, "receipts", "user_other")).toBe(
      false
    );
    expect(isOwnedStorageKeyPrefix(validKey, "settlements", "user_abc")).toBe(
      false
    );
    expect(
      isOwnedStorageKeyPrefix(
        "receipts/user_abc/../user_other/a.png",
        "receipts",
        "user_abc"
      )
    ).toBe(false);
    expect(
      isOwnedStorageKeyPrefix("wallets/user_abc/bad.svg", "wallets", "user_abc")
    ).toBe(false);
  });

  test("neutralizes CSV formula injection prefixes without altering normal values", () => {
    expect(escapeCsvCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(escapeCsvCell("+1+1")).toBe("'+1+1");
    expect(escapeCsvCell("-1000")).toBe("'-1000");
    expect(escapeCsvCell("@cmd")).toBe("'@cmd");
    expect(escapeCsvCell("\t=1")).toBe("'\t=1");
    expect(escapeCsvCell("\r=1")).toBe('"\'\r=1"');
    expect(escapeCsvCell("Kopi susu")).toBe("Kopi susu");
    expect(escapeCsvCell(-50_000)).toBe("-50000");
  });

  test("redacts unexpected internal Error messages on HTTP 500 in handleApiError", async () => {
    const res = handleApiError(
      new Error("SQLITE_ERROR: near secret_table column password")
    );
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe("Terjadi kesalahan pada server.");
    expect(body.error).not.toContain("SQLITE_ERROR");
    expect(body.error).not.toContain("password");
  });
});
