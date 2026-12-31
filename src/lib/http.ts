import { ZodError, z } from "zod";
import { DomainError } from "./accounting";

const MAX_JSON_BYTES = 256 * 1024;
export const PRIVATE_NO_STORE = "private, no-store";

// Pesan bawaan zod berbahasa Inggris. Pesan yang ditulis di skema tetap dipakai.
z.config({
  customError: () => "Data yang dikirim tidak lengkap atau tidak valid.",
});

/** Kesalahan yang pesannya aman ditampilkan ke pengguna. */
export class ApiError extends Error {
  readonly code?: string;
  /** Hanya untuk 429: berapa detik lagi boleh mencoba. */
  readonly retryAfterSec?: number;
  readonly status: number;

  constructor(
    status: number,
    message: string,
    code?: string,
    options: ErrorOptions & { retryAfterSec?: number } = {}
  ) {
    super(message, options);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.retryAfterSec = options.retryAfterSec;
  }
}

export function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": PRIVATE_NO_STORE },
  });
}

/** Melarang peramban dan perantara menyimpan jawaban berisi data pribadi. */
export function withPrivateNoStore(response: Response): Response {
  response.headers.set("Cache-Control", PRIVATE_NO_STORE);
  return response;
}

export async function readJsonBody(request: Request): Promise<unknown> {
  const tooLarge = () => new ApiError(413, "Data yang dikirim terlalu besar.");
  if (Number(request.headers.get("content-length") ?? 0) > MAX_JSON_BYTES) {
    throw tooLarge();
  }
  const text = await request.text();
  if (text.length > MAX_JSON_BYTES) {
    throw tooLarge();
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new ApiError(400, "Format data tidak bisa dibaca.", "INVALID_JSON", {
      cause: error,
    });
  }
}

/** Mengubah kesalahan apa pun menjadi jawaban JSON. Rincian kesalahan server hanya masuk log. */
export function errorResponse(error: unknown): Response {
  if (error instanceof ApiError) {
    const { code, message, retryAfterSec, status } = error;
    const response = json(
      { error: message, code, retryAfter: retryAfterSec },
      status
    );
    if (retryAfterSec) {
      response.headers.set("Retry-After", String(retryAfterSec));
    }
    return response;
  }
  if (error instanceof ZodError) {
    const message = error.issues[0]?.message ?? "Data tidak valid.";
    return json({ error: message, code: "VALIDATION_ERROR" }, 400);
  }
  if (error instanceof DomainError) {
    return json({ error: error.message }, 400);
  }
  console.error("Kesalahan server:", error);
  return json({ error: "Terjadi kesalahan pada server." }, 500);
}
