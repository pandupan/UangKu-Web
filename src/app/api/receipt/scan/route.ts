import { env } from "cloudflare:workers";
import { categoriesQuery } from "@/lib/categories";
import { coupleSpaceQuery } from "@/lib/couple";
import { readAll } from "@/lib/d1";
import { ApiError } from "@/lib/http";
import { detectImageType } from "@/lib/image-type";
import { limitPerMinute } from "@/lib/rate-limit";
import { userRoute } from "@/lib/user-route";
import {
  scanReceiptImageWithGemini,
  VoicePipelineError,
  validateReceiptImageUpload,
} from "@/lib/voice";
import {
  isOwnOrShared,
  partnerWalletsQuery,
  visibleWalletsQuery,
} from "@/lib/wallets";

/** Dompet, kategori, dan pasangan yang boleh dipilih AI saat membaca struk. */
async function getScanContext(db: D1Database, userId: string) {
  const { categories, partnerWallets, space, wallets } = await readAll(db, {
    categories: categoriesQuery(db, userId),
    partnerWallets: partnerWalletsQuery(db, userId),
    space: coupleSpaceQuery(db, userId),
    wallets: visibleWalletsQuery(db, userId),
  });
  const partner = space?.members.find((member) => member.userId !== userId);
  const [defaultPartnerWallet] = partnerWallets;
  return {
    categories,
    wallets: wallets.filter(isOwnOrShared),
    partner: space && {
      coupleSpaceId: space.id,
      spaceName: space.name,
      partnerUserId: partner?.userId ?? null,
      partnerName: partner?.user.name ?? null,
      partnerWallets,
      defaultPartnerWalletId: defaultPartnerWallet?.id ?? null,
      defaultPartnerWalletName: defaultPartnerWallet?.name ?? null,
    },
  };
}

async function readReceiptForm(request: Request) {
  const form = await request.formData().catch((error: unknown) => {
    throw new ApiError(400, "Foto struk wajib dilampirkan.", undefined, {
      cause: error,
    });
  });
  const image = form.get("image");
  if (!(image instanceof Blob)) {
    throw new ApiError(400, "Foto struk wajib dilampirkan.");
  }
  validateReceiptImageUpload({
    contentType: image.type,
    fileName: image instanceof File ? image.name : undefined,
    size: image.size,
  });
  const bytes = new Uint8Array(await image.arrayBuffer());
  const mimeType = detectImageType(bytes);
  if (!mimeType || mimeType === "image/gif") {
    throw new ApiError(
      400,
      "Isi foto struk bukan gambar yang valid. Gunakan JPG, PNG, WebP, atau HEIC.",
      "INVALID_RECEIPT_MAGIC_BYTES"
    );
  }
  const clientDate = form.get("clientDate");
  return {
    bytes,
    mimeType,
    clientDate:
      typeof clientDate === "string"
        ? clientDate.trim().slice(0, 32) || undefined
        : undefined,
  };
}

/** Membaca foto struk menjadi draf transaksi. Foto tidak disimpan dan draf tidak langsung dicatat. */
export const POST = userRoute(async ({ db, request, timing, user }) => {
  limitPerMinute(
    "receipt-scan",
    user.id,
    15,
    "Terlalu banyak pemindaian struk dalam satu menit. Tunggu sebentar ya."
  );
  try {
    const { bytes, clientDate, mimeType } = await readReceiptForm(request);
    const context = await timing.measure("db", () =>
      getScanContext(db, user.id)
    );
    return await timing.measure("scan", () =>
      scanReceiptImageWithGemini({
        apiKey: env.GOOGLE_AI_STUDIO_API_KEY,
        bytes,
        mimeType,
        context: { ...context, clientDate },
      })
    );
  } catch (error) {
    if (error instanceof VoicePipelineError) {
      throw new ApiError(error.status, error.message, error.code, {
        cause: error,
      });
    }
    throw error;
  }
});
