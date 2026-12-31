import { ApiError, errorResponse } from "./http";

const MAX_KEYS = 5000;
const PRUNE_EVERY_CALLS = 200;
const DEFAULT_MESSAGE =
  "Terlalu banyak percobaan dalam waktu singkat. Coba lagi sebentar lagi ya.";

interface Bucket {
  expiresAt: number;
  hits: number[];
}

/**
 * Hitungan percobaan di memori satu isolate Worker. Cloudflare bisa menjalankan
 * banyak isolate sekaligus dan mengosongkannya kapan saja, jadi ini hanya
 * mengerem pemakaian berlebihan, bukan pertahanan keamanan yang pasti.
 */
const buckets = new Map<string, Bucket>();
let calls = 0;

function prune(now: number): void {
  for (const [key, bucket] of buckets) {
    if (bucket.expiresAt <= now) {
      buckets.delete(key);
    }
  }
  // Map menyimpan urutan pemakaian, jadi yang dibuang lebih dulu adalah yang paling lama.
  for (const key of buckets.keys()) {
    if (buckets.size <= MAX_KEYS) {
      break;
    }
    buckets.delete(key);
  }
}

/** Membatasi jumlah percobaan per kunci dalam jendela waktu yang bergeser. */
export function checkRateLimit(options: {
  key: string;
  limit: number;
  now?: number;
  windowMs: number;
}): { allowed: boolean; retryAfterSec: number } {
  const { key, limit, now = Date.now(), windowMs } = options;
  calls += 1;
  if (calls % PRUNE_EVERY_CALLS === 0) {
    prune(now);
  }
  const hits = (buckets.get(key)?.hits ?? []).filter(
    (hit) => hit > now - windowMs
  );
  const allowed = hits.length < limit;
  if (allowed) {
    hits.push(now);
  }
  buckets.delete(key);
  buckets.set(key, { hits, expiresAt: now + windowMs });
  return {
    allowed,
    retryAfterSec: allowed ? 0 : Math.ceil((hits[0] + windowMs - now) / 1000),
  };
}

const tooManyRequests = (retryAfterSec: number, message: string) =>
  new ApiError(429, message, "RATE_LIMITED", { retryAfterSec });

/** Jawaban 429 untuk route yang tidak memakai `userRoute`. */
export function rateLimitResponse(
  retryAfterSec: number,
  message = DEFAULT_MESSAGE
): Response {
  return errorResponse(tooManyRequests(retryAfterSec, message));
}

/** Menolak permintaan bila batas per menit pengguna untuk sebuah aksi sudah habis. */
export function limitPerMinute(
  action: string,
  userId: string,
  limit: number,
  message = DEFAULT_MESSAGE
): void {
  const { allowed, retryAfterSec } = checkRateLimit({
    key: `${action}:${userId}`,
    limit,
    windowMs: 60_000,
  });
  if (!allowed) {
    throw tooManyRequests(retryAfterSec, message);
  }
}

/**
 * Batas per alamat IP di jaringan Cloudflare, berlaku untuk semua isolate di
 * satu lokasi. Bila layanan pembatasnya bermasalah, permintaan tetap diteruskan.
 */
export async function isRateLimited(
  request: Request,
  limiter: RateLimit | undefined
): Promise<boolean> {
  // Hanya header ini yang tidak bisa dipalsukan klien. Di lokal header ini tidak ada.
  const ip = request.headers.get("cf-connecting-ip");
  if (!(limiter && ip)) {
    return false;
  }
  try {
    return !(await limiter.limit({ key: ip })).success;
  } catch (error) {
    console.warn("Pembatas Cloudflare tidak bisa dipakai:", error);
    return false;
  }
}
