import { env } from "cloudflare:workers";
import { getPartnerWalletsForCouple, withTimingJson } from "@/lib/api-helpers";
import { getSessionFromRequest } from "@/lib/auth";
import { ServerTiming } from "@/lib/perf";
import { createPrismaClient } from "@/lib/prisma";
import {
  checkRateLimit,
  rateLimitResponse,
  verifyImageMagicBytes,
} from "@/lib/rate-limit";
import type {
  VoiceCategoryContext,
  VoicePartnerContext,
  VoiceWalletContext,
} from "@/lib/voice";
import {
  scanReceiptImageWithGemini,
  VoicePipelineError,
  validateReceiptImageUpload,
} from "@/lib/voice";

const RECEIPT_SCAN_LIMIT = 15;
const RECEIPT_SCAN_WINDOW_MS = 60_000;

function validateReceiptFormImage(formData: FormData):
  | {
      clientDate: string | undefined;
      imageEntry: Blob;
      mimeType: string;
      ok: true;
    }
  | { code?: string; error: string; ok: false; status: number } {
  const imageEntry = formData.get("image");
  if (!(imageEntry instanceof Blob)) {
    return {
      ok: false,
      status: 400,
      error: "Field 'image' wajib berisi berkas foto struk.",
    };
  }

  const rawClientDate = formData.get("clientDate");
  const clientDate =
    typeof rawClientDate === "string" && rawClientDate.trim().length > 0
      ? rawClientDate.trim().slice(0, 32)
      : undefined;

  const fileName =
    "name" in imageEntry && typeof imageEntry.name === "string"
      ? imageEntry.name
      : undefined;

  try {
    const mimeType = validateReceiptImageUpload({
      contentType: imageEntry.type,
      fileName,
      size: imageEntry.size,
    });
    return { ok: true, imageEntry, clientDate, mimeType };
  } catch (error) {
    if (error instanceof VoicePipelineError) {
      return {
        ok: false,
        status: error.status,
        error: error.message,
        code: error.code,
      };
    }
    return { ok: false, status: 400, error: "Berkas foto tidak valid." };
  }
}

/**
 * Ephemeral Receipt Photo OCR -> Structured Transaction Drafts.
 *
 * Processes `multipart/form-data` (`image`, optional `clientDate`) strictly in
 * memory via Gemini Flash multimodal vision without writing image bytes to R2
 * or D1. Never auto-saves transactions; returns the same response shape as
 * `POST /api/voice/categorize` so `VoiceDraftCard` can be reused directly.
 */
export async function POST(request: Request): Promise<Response> {
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  const session = await timing.measure("auth", () =>
    getSessionFromRequest(request)
  );
  if (!session?.user) {
    stopTotal();
    return withTimingJson(
      { error: "Sesi tidak ditemukan. Silakan masuk terlebih dahulu." },
      timing,
      { status: 401 }
    );
  }

  const rate = await checkRateLimit({
    key: `receipt:scan:${session.user.id}`,
    limit: RECEIPT_SCAN_LIMIT,
    windowMs: RECEIPT_SCAN_WINDOW_MS,
  });
  if (!rate.allowed) {
    stopTotal();
    return timing.apply(
      rateLimitResponse(
        rate.retryAfterSec,
        "Terlalu banyak pemindaian struk dalam satu menit. Tunggu sebentar ya."
      )
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    stopTotal();
    return withTimingJson(
      {
        error:
          "Permintaan tidak valid. Kirim foto struk menggunakan multipart/form-data dengan field 'image'.",
      },
      timing,
      { status: 400 }
    );
  }

  const validated = validateReceiptFormImage(formData);
  if (!validated.ok) {
    stopTotal();
    return withTimingJson(
      validated.code
        ? { error: validated.error, code: validated.code }
        : { error: validated.error },
      timing,
      { status: validated.status }
    );
  }
  const { clientDate, imageEntry, mimeType } = validated;

  const userId = session.user.id;
  const prisma = createPrismaClient(env.DB);

  try {
    const [activeMembership, personalWallets, categories, imageBuffer] =
      await timing.measure("db", () =>
        Promise.all([
          prisma.coupleMember.findFirst({
            where: {
              userId,
              coupleSpace: {
                status: "ACTIVE",
              },
            },
            include: {
              coupleSpace: {
                include: {
                  members: {
                    include: {
                      user: {
                        select: {
                          id: true,
                          name: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          }),
          prisma.wallet.findMany({
            where: {
              userId,
              isArchived: false,
            },
            orderBy: {
              createdAt: "asc",
            },
            select: {
              id: true,
              name: true,
              type: true,
              isSharedWithPartner: true,
              coupleSpaceId: true,
            },
          }),
          prisma.category.findMany({
            where: {
              userId,
            },
            orderBy: [{ isDefault: "desc" }, { name: "asc" }],
            select: {
              id: true,
              name: true,
              kind: true,
            },
          }),
          imageEntry.arrayBuffer(),
        ])
      );

    let partnerContext: VoicePartnerContext | null = null;
    let combinedWallets: VoiceWalletContext[] = personalWallets.map((w) => ({
      id: w.id,
      name: w.name,
      type: w.type,
      isSharedWithPartner: w.isSharedWithPartner,
      coupleSpaceId: w.coupleSpaceId,
    }));

    if (activeMembership?.coupleSpace) {
      const { coupleSpace } = activeMembership;
      const partnerMember = coupleSpace.members.find(
        (member) => member.userId !== userId
      );

      const [sharedWallets, partnerWallets] = await timing.measure(
        "db_couple",
        () =>
          Promise.all([
            prisma.wallet.findMany({
              where: {
                coupleSpaceId: coupleSpace.id,
                type: "SHARED",
                isArchived: false,
                NOT: {
                  userId,
                },
              },
              orderBy: {
                createdAt: "asc",
              },
              select: {
                id: true,
                name: true,
                type: true,
                isSharedWithPartner: true,
                coupleSpaceId: true,
              },
            }),
            partnerMember
              ? getPartnerWalletsForCouple(prisma, partnerMember.user.id)
              : Promise.resolve([]),
          ])
      );

      const partnerWalletContexts: VoiceWalletContext[] = partnerWallets.map(
        (w) => ({
          id: w.id,
          name: w.name,
          type: w.type,
          isSharedWithPartner: w.isSharedWithPartner,
        })
      );

      partnerContext = {
        coupleSpaceId: coupleSpace.id,
        spaceName: coupleSpace.name,
        partnerUserId: partnerMember?.user.id ?? null,
        partnerName: partnerMember?.user.name ?? null,
        partnerWallets: partnerWalletContexts,
        defaultPartnerWalletId: partnerWalletContexts[0]?.id ?? null,
        defaultPartnerWalletName: partnerWalletContexts[0]?.name ?? null,
      };

      if (sharedWallets.length > 0) {
        combinedWallets = [
          ...combinedWallets,
          ...sharedWallets.map((w) => ({
            id: w.id,
            name: w.name,
            type: w.type,
            isSharedWithPartner: w.isSharedWithPartner,
            coupleSpaceId: w.coupleSpaceId,
          })),
        ];
      }
    }

    const categoryContext: VoiceCategoryContext[] = categories.map((c) => ({
      id: c.id,
      name: c.name,
      kind: c.kind,
    }));

    const imageBytes = new Uint8Array(imageBuffer);
    const { detectedMime, valid } = verifyImageMagicBytes(imageBytes, mimeType);
    if (!(valid && detectedMime)) {
      stopTotal();
      return withTimingJson(
        {
          error:
            "Isi foto struk bukan gambar yang valid. Gunakan JPG, PNG, WebP, atau HEIC.",
          code: "INVALID_RECEIPT_MAGIC_BYTES",
        },
        timing,
        { status: 400 }
      );
    }

    const result = await timing.measure("scan", () =>
      scanReceiptImageWithGemini({
        apiKey: env.GOOGLE_AI_STUDIO_API_KEY,
        bytes: imageBytes,
        mimeType: detectedMime,
        context: {
          clientDate,
          wallets: combinedWallets,
          categories: categoryContext,
          partner: partnerContext,
        },
      })
    );

    stopTotal();
    return withTimingJson(result, timing, { status: 200 });
  } catch (error) {
    stopTotal();
    if (error instanceof VoicePipelineError) {
      return withTimingJson(
        { error: error.message, code: error.code },
        timing,
        { status: error.status }
      );
    }

    return withTimingJson(
      {
        error:
          "Gagal memproses foto struk. Coba ulangi beberapa saat lagi atau catat secara manual.",
      },
      timing,
      { status: 500 }
    );
  }
}
