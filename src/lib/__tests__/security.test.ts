import { beforeEach, describe, expect, test } from "bun:test";
import { z } from "zod";
import { DomainError } from "../accounting";
import {
  createWalletSchema,
  parseCreateTransactions,
  updateProfileSchema,
  updateRecurringSchema,
} from "../api-types";
import { canReadFile } from "../file-access";
import { ApiError, errorResponse, readJsonBody } from "../http";
import { detectImageType } from "../image-type";
import { getProfile, updateProfile } from "../profile";
import {
  checkRateLimit,
  isRateLimited,
  rateLimitResponse,
} from "../rate-limit";
import { withSecurityHeaders } from "../security-headers";
import {
  isOwnedStorageKey,
  isOwnedWalletIcon,
  normalizeUploadFolder,
  parseStorageKey,
} from "../storage-keys";
import { createTransactions } from "../transactions/create";
import { addCouple, addFriendship, addUser, createTestDb } from "./test-db";

const FRIEND_CODE_REGEX = /^[A-HJ-NP-Z2-9]{8}$/u;

const bytes = (text: string) =>
  Uint8Array.from(text, (character) => character.charCodeAt(0));

describe("batas percobaan", () => {
  test("menolak setelah batas dan membuka lagi setelah jendela waktunya lewat", () => {
    const hit = (now: number, key = "a") =>
      checkRateLimit({ key, limit: 2, windowMs: 1000, now });
    expect(hit(0).allowed).toBe(true);
    expect(hit(400).allowed).toBe(true);
    expect(hit(500)).toEqual({ allowed: false, retryAfterSec: 1 });
    expect(hit(500, "b").allowed).toBe(true);
    expect(hit(1100).allowed).toBe(true);
    expect(hit(1200).allowed).toBe(false);
  });

  test("ingatan percobaan tidak bisa dibanjiri sampai penuh", () => {
    const hit = (key: string) =>
      checkRateLimit({ key, limit: 1, windowMs: 60_000, now: 1 }).allowed;
    expect(hit("lama")).toBe(true);
    expect(hit("lama")).toBe(false);
    for (let index = 0; index < 6000; index += 1) {
      hit(`banjir-${index}`);
    }
    expect(hit("lama")).toBe(true);
  });

  test("jawaban 429 menyebut kapan boleh mencoba lagi", async () => {
    const response = rateLimitResponse(12);
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("12");
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(await response.json()).toMatchObject({
      code: "RATE_LIMITED",
      retryAfter: 12,
    });
  });

  test("pembatas Cloudflare memakai alamat asli dan tidak menutup situs saat bermasalah", async () => {
    const keys: string[] = [];
    const limiter = (limit: RateLimit["limit"]): RateLimit => ({ limit });
    const full = limiter(({ key }) => {
      keys.push(key);
      return Promise.resolve({ success: false });
    });
    const request = (headers: Record<string, string>) =>
      new Request("https://uangku.test/api/wallets", { headers });
    const real = request({
      "cf-connecting-ip": "1.1.1.1",
      "x-forwarded-for": "9.9.9.9",
    });
    expect(await isRateLimited(real, full)).toBe(true);
    expect(keys).toEqual(["1.1.1.1"]);
    expect(
      await isRateLimited(request({ "x-forwarded-for": "9.9.9.9" }), full)
    ).toBe(false);
    const broken = limiter(() => Promise.reject(new Error("mati")));
    expect(await isRateLimited(real, broken)).toBe(false);
    expect(await isRateLimited(real, undefined)).toBe(false);
  });
});

describe("berkas gambar", () => {
  test("jenis dibaca dari isi berkas", () => {
    const samples: [string, string | null][] = [
      ["\x89PNG\r\n\x1a\n", "image/png"],
      ["\xff\xd8\xff\xe0", "image/jpeg"],
      ["GIF89a", "image/gif"],
      ["RIFF\0\0\0\0WEBPVP8 ", "image/webp"],
      ["\0\0\0\x18ftypheic", "image/heic"],
      ["\0\0\0\x18ftypmif1", "image/heif"],
      ["<!doctype html><script>alert(1)</script>", null],
      ['<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">', null],
      ["%PDF-1.7", null],
      ["", null],
    ];
    for (const [content, type] of samples) {
      expect(detectImageType(bytes(content))).toBe(type as never);
    }
  });

  test("kunci berkas yang mencoba keluar folder ditolak", () => {
    const parse = (key: string) => parseStorageKey(key.split("/"));
    expect(parse("receipts/andi/550e8400.png")).toEqual({
      folder: "receipts",
      ownerId: "andi",
      key: "receipts/andi/550e8400.png",
    });
    for (const key of [
      "receipts/../rahasia.png",
      "receipts/andi/..%2frahasia.png",
      "receipts/andi/%252e%252e.png",
      "receipts/andi/a\\b.png",
      "receipts/andi/a..png",
      "receipts/andi/a.svg",
      "receipts/andi/a/b.png",
      "receipts/andi",
      "rahasia/andi/a.png",
    ]) {
      expect(parse(key)).toBeNull();
    }
    expect(isOwnedStorageKey("receipts/andi/a.png", "receipts", "andi")).toBe(
      true
    );
    expect(isOwnedStorageKey("receipts/andi/a.png", "receipts", "sari")).toBe(
      false
    );
    expect(isOwnedStorageKey("receipts/andi/a.png", "avatars", "andi")).toBe(
      false
    );
    expect(isOwnedWalletIcon("bank", "andi")).toBe(true);
    expect(isOwnedWalletIcon("img:wallets/sari/a.png", "andi")).toBe(false);
  });

  test("nama folder unggahan boleh tunggal atau jamak", () => {
    expect(normalizeUploadFolder("avatar")).toBe("avatars");
    expect(normalizeUploadFolder("Wallets")).toBe("wallets");
    expect(normalizeUploadFolder("../rahasia")).toBe("receipts");
    expect(normalizeUploadFolder(null)).toBe("receipts");
  });

  test("hanya pihak yang berhak yang bisa membuka berkas", async () => {
    const db = createTestDb();
    const andi = await addUser(db, "andi");
    const sari = await addUser(db, "sari");
    const budi = await addUser(db, "budi");
    await addUser(db, "maling");
    await addCouple(db, andi, sari);
    await addFriendship(db, andi, budi);
    const spend = (changes: object) => ({
      type: "EXPENSE" as const,
      amount: 1000,
      description: "x",
      walletId: "andi-tunai",
      ...changes,
    });
    await createTransactions(db, andi, [
      spend({ receiptKey: "receipts/andi/pribadi.png" }),
      spend({ receiptKey: "receipts/andi/berdua.png", splitMode: "EQUAL" }),
    ]);
    const access: [string, string[]][] = [
      ["receipts/andi/pribadi.png", ["andi"]],
      ["receipts/andi/berdua.png", ["andi", "sari"]],
      ["receipts/andi/lepas.png", ["andi"]],
      ["avatars/andi/foto.png", ["andi", "sari", "budi"]],
    ];
    for (const [path, allowed] of access) {
      const key = parseStorageKey(path.split("/"));
      const viewers = ["andi", "sari", "budi", "maling"];
      // biome-ignore lint/performance/noAwaitInLoops: tabel hak akses diperiksa satu per satu
      const results = await Promise.all(
        viewers.map((viewer) => key && canReadFile(db, viewer, key))
      );
      expect([path, viewers.filter((_, index) => results[index])]).toEqual([
        path,
        allowed,
      ]);
    }
  });
});

describe("masukan", () => {
  const item = { type: "EXPENSE", amount: 1000, description: "Kopi" };

  test("nominal di luar batas ditolak dengan pesan Indonesia", () => {
    for (const amount of [0, -1, 1.5, 1e12 + 1, 2 ** 60, "1000", null]) {
      expect(() => parseCreateTransactions({ ...item, amount })).toThrow(
        "Nominal"
      );
    }
    expect(() =>
      createWalletSchema.parse({ name: "a", balance: 1e16 })
    ).toThrow("Saldo terlalu besar");
    expect(() => parseCreateTransactions({ items: [] })).toThrow(
      "Minimal satu transaksi"
    );
    expect(parseCreateTransactions({ items: [item, item] })).toHaveLength(2);
  });

  test("isian yang tidak dikenal dibuang", () => {
    expect(
      parseCreateTransactions({
        ...item,
        userId: "sari",
        debtStatus: "SETTLED",
      })
    ).toEqual([item] as never);
    expect(
      updateProfileSchema.parse({
        name: "A",
        email: "x@y.z",
        emailVerified: true,
      })
    ).toEqual({ name: "A" });
    expect(() => updateProfileSchema.parse({ email: "x@y.z" })).toThrow(
      "Tidak ada yang diubah"
    );
    expect(() =>
      updateRecurringSchema.parse({ nextRunDate: "2026-02-31" })
    ).toThrow("benar-benar ada");
  });

  test("foto profil dari situs lain ditolak", async () => {
    const db = createTestDb();
    await addUser(db, "andi");
    for (const image of [
      "https://pelacak.example/a.png",
      "https://googleusercontent.com.pelacak.example/a.png",
      "javascript:alert(1)",
      "avatars/sari/a.png",
      "receipts/andi/a.png",
    ]) {
      // biome-ignore lint/performance/noAwaitInLoops: urutan percobaan tidak penting
      await expect(updateProfile(db, "andi", { image })).rejects.toMatchObject({
        status: 400,
      });
    }
    for (const image of [
      "https://lh3.googleusercontent.com/a/b",
      "/api/files/avatars/andi/a.png",
      "avatars/andi/a.png",
    ]) {
      // biome-ignore lint/performance/noAwaitInLoops: urutan percobaan tidak penting
      expect((await updateProfile(db, "andi", { image })).user.image).toBe(
        image
      );
    }
    expect(
      (await updateProfile(db, "andi", { image: "" })).user.image
    ).toBeNull();
  });

  test("Kode Teman akun lama dibuatkan saat dibutuhkan", async () => {
    const db = createTestDb();
    await addUser(db, "andi");
    await db.prepare(`UPDATE "user" SET "friendCode" = NULL`).bind().run();
    const { user } = await getProfile(db, "andi");
    expect(user.friendCode).toMatch(FRIEND_CODE_REGEX);
    expect((await getProfile(db, "andi")).user.friendCode).toBe(
      user.friendCode
    );
  });
});

describe("jawaban", () => {
  const read = async (error: unknown) => {
    const response = errorResponse(error);
    return { response, body: await response.json() };
  };

  let logged: unknown[] = [];
  beforeEach(() => {
    logged = [];
  });

  test("kesalahan yang dikenal memakai pesannya sendiri", async () => {
    const limited = await read(
      new ApiError(429, "Tunggu", "RATE_LIMITED", { retryAfterSec: 7 })
    );
    expect(limited.response.headers.get("Retry-After")).toBe("7");
    expect(limited.body).toEqual({
      error: "Tunggu",
      code: "RATE_LIMITED",
      retryAfter: 7,
    });
    const invalid = z.object({ a: z.number() }).safeParse({ a: "x" });
    expect((await read(invalid.error)).body).toEqual({
      error: "Data yang dikirim tidak lengkap atau tidak valid.",
      code: "VALIDATION_ERROR",
    });
    expect(
      (await read(new DomainError("Tidak boleh sama."))).response.status
    ).toBe(400);
  });

  test("rincian kesalahan server tidak sampai ke klien", async () => {
    const original = console.error;
    console.error = (...values) => logged.push(values);
    const { body, response } = await read(
      new Error("SQLITE_ERROR: near secret_table")
    );
    console.error = original;
    expect(response.status).toBe(500);
    expect(body).toEqual({ error: "Terjadi kesalahan pada server." });
    expect(logged).toHaveLength(1);
  });

  test("isi permintaan yang rusak atau terlalu besar ditolak", async () => {
    const send = (body: string) =>
      readJsonBody(new Request("http://x", { method: "POST", body }));
    await expect(send("{")).rejects.toMatchObject({ status: 400 });
    await expect(send(`"${"a".repeat(300_000)}"`)).rejects.toMatchObject({
      status: 413,
    });
  });

  test("header keamanan ditambahkan tanpa menimpa atau membuang cookie", () => {
    const headers = new Headers({ "X-Frame-Options": "SAMEORIGIN" });
    headers.append("Set-Cookie", "a=1");
    headers.append("Set-Cookie", "b=2");
    const secured = withSecurityHeaders(
      new Response(null, { status: 204, headers })
    );
    expect(secured.headers.get("X-Frame-Options")).toBe("SAMEORIGIN");
    expect(secured.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(secured.headers.getSetCookie()).toEqual(["a=1", "b=2"]);

    const redirect = withSecurityHeaders(
      Response.redirect("https://uangku.id/dashboard", 302)
    );
    expect(redirect.status).toBe(302);
    expect(redirect.headers.get("X-Frame-Options")).toBe("DENY");
  });
});
