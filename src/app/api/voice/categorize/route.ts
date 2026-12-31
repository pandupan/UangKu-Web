import { env } from "cloudflare:workers";
import { z } from "zod";
import { getSessionFromRequest } from "@/lib/auth";
import { withPrivateNoStore } from "@/lib/http";
import { createPrismaClient } from "@/lib/prisma";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import type {
  VoiceCategoryContext,
  VoiceFriendContext,
  VoiceOpenDebtContext,
  VoicePartnerContext,
  VoiceWalletContext,
} from "@/lib/voice";
import {
  categorizeTranscript,
  MAX_TRANSCRIPT_LENGTH,
  VoicePipelineError,
} from "@/lib/voice";
import { getPartnerWalletsForCouple } from "@/lib/wallets";

const VOICE_CATEGORIZE_LIMIT = 25;
const VOICE_CATEGORIZE_WINDOW_MS = 60_000;

const categorizeRequestSchema = z.object({
  transcript: z
    .string()
    .trim()
    .min(1, "Transkrip catatan suara tidak boleh kosong.")
    .max(
      MAX_TRANSCRIPT_LENGTH,
      `Transkrip maksimal ${MAX_TRANSCRIPT_LENGTH} karakter.`
    ),
  clientDate: z.string().trim().max(32).optional(),
});

/**
 * Stage 2: Structured Indonesian Transaction Extraction.
 *
 * Loads the authenticated user's non-archived Dompet, Kategori, and active
 * Ruang Pasangan partner context (including partner wallets for EACH_PAYS) from D1
 * so extracted drafts map directly to valid domain IDs. Never auto-saves transactions.
 */
export async function POST(request: Request): Promise<Response> {
  const session = await getSessionFromRequest(request);
  if (!session?.user) {
    return withPrivateNoStore(
      Response.json(
        { error: "Sesi tidak ditemukan. Silakan masuk terlebih dahulu." },
        { status: 401 }
      )
    );
  }

  const rate = await checkRateLimit({
    key: `voice:categorize:${session.user.id}`,
    limit: VOICE_CATEGORIZE_LIMIT,
    windowMs: VOICE_CATEGORIZE_WINDOW_MS,
  });
  if (!rate.allowed) {
    return rateLimitResponse(
      rate.retryAfterSec,
      "Terlalu banyak permintaan catat suara dalam satu menit. Tunggu sebentar ya."
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return withPrivateNoStore(
      Response.json({ error: "Body JSON tidak valid." }, { status: 400 })
    );
  }

  const parsedBody = categorizeRequestSchema.safeParse(body);
  if (!parsedBody.success) {
    const firstIssue =
      parsedBody.error.issues[0]?.message ?? "Input transkrip tidak valid.";
    return withPrivateNoStore(
      Response.json({ error: firstIssue }, { status: 400 })
    );
  }

  const userId = session.user.id;
  const prisma = createPrismaClient(env.DB);

  try {
    const [
      activeMembership,
      personalWallets,
      categories,
      acceptedFriendships,
      openDebtRows,
    ] = await Promise.all([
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
      prisma.friendship.findMany({
        where: {
          status: "ACCEPTED",
          OR: [{ userId }, { friendUserId: userId }],
        },
        select: {
          userId: true,
          user: {
            select: {
              id: true,
              name: true,
              friendCode: true,
            },
          },
          friendUser: {
            select: {
              id: true,
              name: true,
              friendCode: true,
            },
          },
        },
      }),
      prisma.transaction.findMany({
        where: {
          userId,
          type: { in: ["DEBT", "RECEIVABLE"] },
          debtStatus: { in: ["UNPAID", "PENDING_CONFIRMATION"] },
        },
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        take: 30,
        select: {
          id: true,
          type: true,
          amount: true,
          description: true,
          date: true,
          counterpartyName: true,
          counterpartyUserId: true,
          debtStatus: true,
          linkedTransactionId: true,
          counterpartyUser: {
            select: {
              name: true,
            },
          },
        },
      }),
    ]);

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

      const [sharedWallets, partnerWallets] = await Promise.all([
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
      ]);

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

    const friendContext: VoiceFriendContext[] = acceptedFriendships.map(
      (row) => {
        const other = row.userId === userId ? row.friendUser : row.user;
        return {
          id: other.id,
          name: other.name,
          friendCode: other.friendCode,
        };
      }
    );

    const openDebts: VoiceOpenDebtContext[] = openDebtRows.flatMap((row) => {
      if (row.type !== "DEBT" && row.type !== "RECEIVABLE") {
        return [];
      }
      if (
        row.debtStatus !== "UNPAID" &&
        row.debtStatus !== "PENDING_CONFIRMATION"
      ) {
        return [];
      }
      return [
        {
          id: row.id,
          type: row.type,
          amount: row.amount,
          description: row.description,
          date: row.date.toISOString().slice(0, 10),
          counterpartyName:
            row.counterpartyUser?.name ?? row.counterpartyName ?? null,
          counterpartyUserId: row.counterpartyUserId,
          debtStatus: row.debtStatus,
          isPaired: Boolean(row.counterpartyUserId && row.linkedTransactionId),
        },
      ];
    });

    const result = await categorizeTranscript({
      transcript: parsedBody.data.transcript,
      apiKey: env.GOOGLE_AI_STUDIO_API_KEY,
      context: {
        clientDate: parsedBody.data.clientDate,
        wallets: combinedWallets,
        categories: categoryContext,
        friends: friendContext,
        openDebts,
        partner: partnerContext,
      },
    });

    return withPrivateNoStore(Response.json(result, { status: 200 }));
  } catch (error) {
    if (error instanceof VoicePipelineError) {
      return withPrivateNoStore(
        Response.json(
          { error: error.message, code: error.code },
          { status: error.status }
        )
      );
    }

    return withPrivateNoStore(
      Response.json(
        {
          error:
            "Gagal memproses kategorisasi catatan suara. Silakan coba lagi beberapa saat.",
        },
        { status: 500 }
      )
    );
  }
}
