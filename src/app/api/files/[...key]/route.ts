import { env } from "cloudflare:workers";
import { canReadFile } from "@/lib/file-access";
import { ApiError } from "@/lib/http";
import { detectImageType } from "@/lib/image-type";
import { readImage } from "@/lib/storage";
import { parseStorageKey } from "@/lib/storage-keys";
import { userRoute } from "@/lib/user-route";

const FILE_HEADERS = {
  "Content-Security-Policy": "default-src 'none'; img-src 'self'; sandbox",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Content-Disposition": "inline",
  "X-Content-Type-Options": "nosniff",
};

export const GET = userRoute<{ key: string[] }>(
  async ({ db, params, request, user }) => {
    const file = parseStorageKey(params.key);
    if (!file) {
      throw new ApiError(400, "Kunci file tidak valid.", "INVALID_FILE_KEY");
    }
    if (!(await canReadFile(db, user.id, file))) {
      throw new ApiError(
        403,
        "Kamu tidak memiliki akses ke file ini.",
        "FORBIDDEN"
      );
    }

    // Isi sebuah kunci tidak pernah berubah. Struk dan bukti bayar tetap ditanyakan
    // ulang supaya aksesnya langsung hilang saat hubungan akunnya berakhir.
    const isPicture = file.folder === "avatars" || file.folder === "wallets";
    const headers = {
      ...FILE_HEADERS,
      "Cache-Control": isPicture
        ? "private, max-age=604800, immutable"
        : "private, no-cache",
      ETag: `"${file.key}"`,
    };
    if (request.headers.get("if-none-match") === headers.ETag) {
      return new Response(null, { status: 304, headers });
    }

    const bytes = await readImage(env, file.key);
    if (!bytes) {
      throw new ApiError(404, "File tidak ditemukan.", "NOT_FOUND");
    }
    const contentType = detectImageType(bytes);
    if (!contentType) {
      throw new ApiError(415, "Konten file tidak valid.");
    }
    return new Response(bytes, {
      headers: { ...headers, "Content-Type": contentType },
    });
  }
);
