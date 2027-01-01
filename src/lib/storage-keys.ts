export type StorageFolder = "avatars" | "receipts" | "settlements" | "wallets";

export interface StorageKey {
  folder: StorageFolder;
  key: string;
  ownerId: string;
}

const FOLDERS: ReadonlySet<string> = new Set<StorageFolder>([
  "avatars",
  "receipts",
  "settlements",
  "wallets",
]);
const OWNER_ID_REGEX = /^[\w-]{1,128}$/u;
const FILENAME_REGEX =
  /^[\w-](?:[\w-]|\.(?!\.)){0,159}\.(?:jpg|jpeg|png|webp|gif|heic|heif)$/iu;

/**
 * Membaca kunci berkas `<folder>/<pemilik>/<nama>`. Hanya huruf, angka, garis,
 * dan titik tunggal yang diterima, sehingga `..`, garis miring terselubung, dan
 * karakter kendali otomatis tertolak.
 */
export function parseStorageKey(
  segments: readonly string[]
): StorageKey | null {
  const [folder, ownerId, filename, ...rest] = segments;
  if (
    rest.length > 0 ||
    !FOLDERS.has(folder) ||
    !OWNER_ID_REGEX.test(ownerId ?? "") ||
    !FILENAME_REGEX.test(filename ?? "")
  ) {
    return null;
  }
  return {
    folder: folder as StorageFolder,
    ownerId,
    key: segments.join("/"),
  };
}

/** Kunci berkas kiriman klien harus berada di folder yang benar dan milik pengguna itu sendiri. */
export function isOwnedStorageKey(
  key: string,
  folder: StorageFolder,
  userId: string
): boolean {
  const parsed = parseStorageKey(key.split("/"));
  return parsed?.folder === folder && parsed.ownerId === userId;
}

/** Ikon dompet boleh nama ikon biasa atau `img:<kunci berkas milik sendiri>`. */
export function isOwnedWalletIcon(icon: string, userId: string): boolean {
  return (
    !icon.startsWith("img:") ||
    isOwnedStorageKey(icon.slice("img:".length), "wallets", userId)
  );
}

export function normalizeUploadFolder(input: unknown): StorageFolder {
  const folder = typeof input === "string" ? input.trim().toLowerCase() : "";
  const plural = folder.endsWith("s") ? folder : `${folder}s`;
  return FOLDERS.has(plural) ? (plural as StorageFolder) : "receipts";
}
