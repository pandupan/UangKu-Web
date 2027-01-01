import { formatD1Timestamp } from "./d1";
import { ApiError } from "./http";
import { detectImageType } from "./image-type";
import type { StorageFolder } from "./storage-keys";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/** Batas satu baris D1, dipakai hanya bila R2 belum aktif. */
const MAX_D1_IMAGE_BYTES = 1.4 * 1024 * 1024;

const EXTENSIONS: Partial<Record<string, string>> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

export function getFilePublicUrl(key: string): string {
  return `/api/files/${key}`;
}

function assertSize(size: number, maxBytes: number): void {
  if (size === 0) {
    throw new ApiError(400, "File gambar kosong.");
  }
  if (size > maxBytes) {
    const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    throw new ApiError(
      400,
      `Ukuran gambar melebihi batas maksimal ${maxMb} MB.`
    );
  }
}

/** Menyimpan gambar ke R2, atau ke D1 bila R2 belum aktif di akun Cloudflare. */
export async function storeImage(
  { DB, STORAGE }: { DB: D1Database; STORAGE?: R2Bucket },
  userId: string,
  folder: StorageFolder,
  file: Blob
) {
  assertSize(file.size, MAX_IMAGE_BYTES);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const contentType = detectImageType(bytes);
  const extension = contentType && EXTENSIONS[contentType];
  if (!extension) {
    throw new ApiError(
      400,
      "Isi file bukan gambar yang didukung. Gunakan JPG, PNG, WebP, atau GIF.",
      "INVALID_IMAGE_FILE"
    );
  }

  const key = `${folder}/${userId}/${crypto.randomUUID()}.${extension}`;
  const stored = {
    key,
    url: getFilePublicUrl(key),
    size: bytes.byteLength,
    contentType,
  };
  if (STORAGE) {
    try {
      await STORAGE.put(key, bytes, { httpMetadata: { contentType } });
      return { ...stored, backend: "r2" };
    } catch (error) {
      console.warn("R2 gagal menyimpan, beralih ke D1:", error);
    }
  }

  assertSize(bytes.byteLength, MAX_D1_IMAGE_BYTES);
  await DB.prepare(
    `INSERT INTO "FileAttachment" ("key", "userId", "contentType", "size", "dataBase64", "createdAt")
     VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(
      key,
      userId,
      contentType,
      bytes.byteLength,
      Buffer.from(bytes).toString("base64"),
      formatD1Timestamp()
    )
    .run();
  return { ...stored, backend: "d1" };
}

export async function readImage(
  { DB, STORAGE }: { DB: D1Database; STORAGE?: R2Bucket },
  key: string
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (STORAGE) {
    try {
      const object = await STORAGE.get(key);
      if (object) {
        return new Uint8Array(await object.arrayBuffer());
      }
    } catch (error) {
      console.warn("R2 gagal membaca, beralih ke D1:", error);
    }
  }
  const row = await DB.prepare(
    `SELECT "dataBase64" FROM "FileAttachment" WHERE "key" = ?`
  )
    .bind(key)
    .first<{ dataBase64: string }>();
  return row ? new Uint8Array(Buffer.from(row.dataBase64, "base64")) : null;
}
