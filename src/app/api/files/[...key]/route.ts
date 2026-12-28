import { env } from "cloudflare:workers";
import {
  ApiError,
  getUserActiveCoupleSpace,
  handleApiError,
  isAcceptedFriendship,
  requireSession,
} from "@/lib/api-helpers";
import type { AppPrismaClient } from "@/lib/prisma";
import { createPrismaClient } from "@/lib/prisma";
import type { ParsedStorageKey } from "@/lib/rate-limit";
import {
  detectImageMimeFromBytes,
  parseSafeStorageKey,
} from "@/lib/rate-limit";
import { getImageAttachment } from "@/lib/storage";

interface RouteContext {
  params: Promise<{ key: string[] }>;
}

const FILE_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; img-src 'self'; sandbox",
  "Cross-Origin-Resource-Policy": "same-origin",
};

function applyFileSecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(FILE_SECURITY_HEADERS)) {
    headers.set(name, value);
  }
  if (!headers.has("Cache-Control")) {
    headers.set("Cache-Control", "private, no-store");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function authorizeSharedTransactionFile(params: {
  activeCoupleSpaceId: string | null;
  key: string;
  ownerId: string;
  prisma: AppPrismaClient;
  viewerUserId: string;
}): Promise<boolean> {
  const { activeCoupleSpaceId, key, ownerId, prisma, viewerUserId } = params;

  const sharedTx = await prisma.transaction.findFirst({
    where: {
      AND: [
        { userId: ownerId },
        {
          OR: [{ receiptKey: key }, { settlementProofKey: key }],
        },
        {
          OR: [
            { counterpartyUserId: viewerUserId },
            ...(activeCoupleSpaceId
              ? [
                  {
                    coupleSpaceId: activeCoupleSpaceId,
                    isCoupleShared: true,
                  },
                ]
              : []),
          ],
        },
      ],
    },
    select: { id: true },
  });

  return Boolean(sharedTx);
}

async function authorizeFileAccess(params: {
  parsed: ParsedStorageKey;
  prisma: AppPrismaClient;
  viewerUserId: string;
}): Promise<boolean> {
  const { parsed, prisma, viewerUserId } = params;

  if (parsed.ownerId === viewerUserId) {
    return true;
  }

  const activeSpace = await getUserActiveCoupleSpace(prisma, viewerUserId);
  const isActiveCouplePartner = activeSpace?.partner?.id === parsed.ownerId;

  if (isActiveCouplePartner && activeSpace) {
    if (parsed.folder === "avatars") {
      return true;
    }

    if (parsed.folder === "wallets") {
      const sharedWallet = await prisma.wallet.findFirst({
        where: {
          userId: parsed.ownerId,
          isArchived: false,
          icon: `img:${parsed.key}`,
          OR: [
            { type: "SHARED", coupleSpaceId: activeSpace.id },
            { isSharedWithPartner: true },
          ],
        },
        select: { id: true },
      });
      return Boolean(sharedWallet);
    }

    return await authorizeSharedTransactionFile({
      prisma,
      key: parsed.key,
      ownerId: parsed.ownerId,
      viewerUserId,
      activeCoupleSpaceId: activeSpace.id,
    });
  }

  const isFriend = await isAcceptedFriendship(
    prisma,
    viewerUserId,
    parsed.ownerId
  );
  if (!isFriend) {
    return false;
  }

  if (parsed.folder === "avatars") {
    return true;
  }

  if (parsed.folder === "receipts" || parsed.folder === "settlements") {
    return await authorizeSharedTransactionFile({
      prisma,
      key: parsed.key,
      ownerId: parsed.ownerId,
      viewerUserId,
      activeCoupleSpaceId: null,
    });
  }

  return false;
}

export async function GET(
  request: Request,
  context: RouteContext
): Promise<Response> {
  try {
    const [{ user }, { key: segments }] = await Promise.all([
      requireSession(request),
      context.params,
    ]);

    const parsed = parseSafeStorageKey(segments);
    if (!parsed) {
      throw new ApiError(400, "Kunci file tidak valid.", "INVALID_FILE_KEY");
    }

    const prisma = createPrismaClient(env.DB);
    const allowed = await authorizeFileAccess({
      prisma,
      parsed,
      viewerUserId: user.id,
    });
    if (!allowed) {
      throw new ApiError(
        403,
        "Kamu tidak memiliki akses ke file ini.",
        "FORBIDDEN"
      );
    }

    const file = await getImageAttachment({
      db: prisma,
      storage: env.STORAGE,
      key: parsed.key,
    });

    if (!file) {
      throw new ApiError(404, "File tidak ditemukan.", "NOT_FOUND");
    }

    const detectedMime = detectImageMimeFromBytes(file.bytes);
    if (!detectedMime) {
      return applyFileSecurityHeaders(
        Response.json(
          { error: "Konten file tidak valid." },
          { status: 415, headers: { "Cache-Control": "private, no-store" } }
        )
      );
    }

    const safeBytes = new Uint8Array(file.bytes);
    const body = new Blob([safeBytes], { type: detectedMime });

    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": detectedMime,
        "Content-Length": String(safeBytes.byteLength),
        "Content-Disposition": "inline",
        "Cache-Control": "private, max-age=3600",
        ...FILE_SECURITY_HEADERS,
      },
    });
  } catch (error) {
    return applyFileSecurityHeaders(handleApiError(error));
  }
}
