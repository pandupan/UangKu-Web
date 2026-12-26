import type { AppPrismaClient } from "./prisma";

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export const MAX_R2_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB (PRD 4)
export const MAX_D1_FALLBACK_FILE_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB fallback cap

export type StorageFolder = "avatars" | "receipts" | "settlements" | "wallets";

export interface StoredFileMetadata {
  backend: "r2" | "d1";
  contentType: string;
  key: string;
  size: number;
  url: string;
}

export interface RetrievedFile {
  backend: "r2" | "d1";
  bytes: Uint8Array;
  contentType: string;
  size: number;
}

const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x80_00;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Generates a safe, unique storage key scoped to a folder and user.
 */
export function buildStorageKey(
  folder: StorageFolder,
  userId: string,
  contentType: string
): string {
  const ext = MIME_TO_EXT[contentType] ?? "bin";
  const randomId = crypto.randomUUID();
  return `${folder}/${userId}/${randomId}.${ext}`;
}

/**
 * Returns the public API path for reading an uploaded file key.
 */
export function getFilePublicUrl(key: string): string {
  return `/api/files/${key
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/")}`;
}

/**
 * Validates file type and size before uploading to R2 or D1 fallback.
 */
export function validateImageUpload(
  contentType: string,
  size: number,
  maxBytes = MAX_R2_FILE_SIZE_BYTES
): void {
  if (!ALLOWED_IMAGE_MIME_TYPES.has(contentType)) {
    throw new Error(
      "Format gambar tidak didukung. Gunakan JPG, PNG, WebP, atau GIF."
    );
  }
  if (size <= 0) {
    throw new Error("File gambar kosong.");
  }
  if (size > maxBytes) {
    const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    throw new Error(`Ukuran gambar melebihi batas maksimal ${maxMb} MB.`);
  }
}

/**
 * Uploads an optional image attachment (avatar, receipt, or settlement proof).
 *
 * Uses Cloudflare R2 (`STORAGE` binding) when available, and gracefully falls
 * back to the D1 `FileAttachment` table (capped at 2 MB) if R2 is unavailable
 * or not yet enabled on the Cloudflare account.
 */
export async function uploadImageAttachment(params: {
  bytes: Uint8Array;
  contentType: string;
  db: AppPrismaClient;
  folder: StorageFolder;
  storage?: R2Bucket;
  userId: string;
}): Promise<StoredFileMetadata> {
  const { bytes, contentType, db, folder, storage, userId } = params;
  validateImageUpload(contentType, bytes.byteLength, MAX_R2_FILE_SIZE_BYTES);

  const key = buildStorageKey(folder, userId, contentType);

  if (storage) {
    try {
      await storage.put(key, bytes, {
        httpMetadata: {
          contentType,
          cacheControl: "public, max-age=31536000, immutable",
        },
      });
      return {
        key,
        url: getFilePublicUrl(key),
        backend: "r2",
        size: bytes.byteLength,
        contentType,
      };
    } catch {
      // Fall through to D1 fallback when R2 is not enabled or unavailable
    }
  }

  validateImageUpload(
    contentType,
    bytes.byteLength,
    MAX_D1_FALLBACK_FILE_SIZE_BYTES
  );

  await db.fileAttachment.create({
    data: {
      key,
      userId,
      contentType,
      size: bytes.byteLength,
      dataBase64: uint8ArrayToBase64(bytes),
    },
  });

  return {
    key,
    url: getFilePublicUrl(key),
    backend: "d1",
    size: bytes.byteLength,
    contentType,
  };
}

/**
 * Reads an image attachment from Cloudflare R2 first, falling back to D1.
 */
export async function getImageAttachment(params: {
  db: AppPrismaClient;
  key: string;
  storage?: R2Bucket;
}): Promise<RetrievedFile | null> {
  const { db, key, storage } = params;

  if (storage) {
    try {
      const object = await storage.get(key);
      if (object) {
        const buffer = await object.arrayBuffer();
        return {
          bytes: new Uint8Array(buffer),
          contentType:
            object.httpMetadata?.contentType ?? "application/octet-stream",
          size: object.size,
          backend: "r2",
        };
      }
    } catch {
      // Fall through to D1 lookup
    }
  }

  const record = await db.fileAttachment.findUnique({
    where: { key },
  });

  if (!record) {
    return null;
  }

  return {
    bytes: base64ToUint8Array(record.dataBase64),
    contentType: record.contentType,
    size: record.size,
    backend: "d1",
  };
}

/**
 * Deletes an attachment from R2 and/or D1 fallback storage.
 */
export async function deleteImageAttachment(params: {
  db: AppPrismaClient;
  key: string;
  storage?: R2Bucket;
}): Promise<void> {
  const { db, key, storage } = params;

  if (storage) {
    try {
      await storage.delete(key);
    } catch {
      // Ignore R2 errors during cleanup
    }
  }

  await db.fileAttachment.deleteMany({
    where: { key },
  });
}
