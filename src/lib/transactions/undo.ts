import { ApiError } from "../http";
import type { StoredTransaction } from "./rows";

const UNDO_WINDOW_MS = 10 * 60 * 1000;

interface UndoPayload {
  expiresAt: number;
  rows: StoredTransaction[];
  userId: string;
}

const encoder = new TextEncoder();

function importKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(`undo:${secret}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

/**
 * Isi catatan yang dihapus, ditandatangani server. Klien hanya menyimpannya
 * untuk tombol "Batalkan" dan tidak bisa mengubah isinya.
 */
export async function createUndoToken(
  secret: string,
  userId: string,
  rows: StoredTransaction[]
): Promise<string> {
  const payload: UndoPayload = {
    userId,
    rows,
    expiresAt: Date.now() + UNDO_WINDOW_MS,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = await crypto.subtle.sign(
    "HMAC",
    await importKey(secret),
    encoder.encode(body)
  );
  return `${body}.${Buffer.from(signature).toString("base64url")}`;
}

export async function readUndoToken(
  secret: string,
  userId: string,
  token: string | undefined
): Promise<StoredTransaction[]> {
  const [body = "", signature = ""] = token?.split(".") ?? [];
  const isGenuine = await crypto.subtle.verify(
    "HMAC",
    await importKey(secret),
    Buffer.from(signature, "base64url"),
    encoder.encode(body)
  );
  if (!isGenuine) {
    throw new ApiError(
      403,
      "Transaksi ini tidak bisa dikembalikan.",
      "INVALID_UNDO"
    );
  }
  const payload: UndoPayload = JSON.parse(
    Buffer.from(body, "base64url").toString()
  );
  if (payload.userId !== userId) {
    throw new ApiError(
      403,
      "Kamu hanya dapat memulihkan transaksi milikmu sendiri.",
      "INVALID_UNDO"
    );
  }
  if (payload.expiresAt < Date.now()) {
    throw new ApiError(
      410,
      "Waktu untuk membatalkan penghapusan sudah habis.",
      "UNDO_EXPIRED"
    );
  }
  return payload.rows;
}
