export type ImageType =
  | "image/gif"
  | "image/heic"
  | "image/heif"
  | "image/jpeg"
  | "image/png"
  | "image/webp";

/** Penanda di awal berkas, dibaca sebagai teks satu byte per karakter. */
const SIGNATURES: readonly [ImageType, RegExp][] = [
  ["image/png", /^\x89PNG\r\n/u],
  ["image/jpeg", /^\xff\xd8\xff/u],
  ["image/gif", /^GIF8[79]a/u],
  ["image/webp", /^RIFF[\s\S]{4}WEBP/u],
  ["image/heic", /^[\s\S]{4}ftyphe(?:ic|ix|vc|vx)/u],
  ["image/heif", /^[\s\S]{4}ftyp(?:mif1|msf1|heif)/u],
];

/**
 * Jenis gambar dari isi berkasnya, bukan dari nama atau jenis yang diakui klien.
 * HTML, SVG, dan isi lain menghasilkan null.
 */
export function detectImageType(bytes: Uint8Array): ImageType | null {
  const header = String.fromCharCode(...bytes.subarray(0, 12));
  return SIGNATURES.find(([, regex]) => regex.test(header))?.[0] ?? null;
}
