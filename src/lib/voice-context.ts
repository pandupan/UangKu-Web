import { categoriesQuery } from "./categories";
import { coupleSpaceQuery } from "./couple";
import { readAll } from "./d1";
import { friendshipsQuery } from "./friends";
import { ApiError } from "./http";
import { UNSETTLED } from "./sql";
import { NEWEST_FIRST, transactionsQuery } from "./transactions/rows";
import type { VoiceCategorizationContext } from "./voice";
import { VoicePipelineError } from "./voice";
import {
  isOwnOrShared,
  partnerWalletsQuery,
  visibleWalletsQuery,
} from "./wallets";

const MAX_OPEN_DEBTS = 30;

/** Semua yang boleh dipilih AI saat membaca ucapan atau struk pengguna ini. */
export async function getVoiceContext(
  db: D1Database,
  userId: string
): Promise<VoiceCategorizationContext> {
  const data = await readAll(db, {
    categories: categoriesQuery(db, userId),
    friendships: friendshipsQuery(db, userId),
    partnerWallets: partnerWalletsQuery(db, userId),
    space: coupleSpaceQuery(db, userId),
    unsettled: transactionsQuery(
      db,
      `t."userId" = ?1 AND ${UNSETTLED} ORDER BY ${NEWEST_FIRST} LIMIT ?2`,
      userId,
      MAX_OPEN_DEBTS
    ),
    wallets: visibleWalletsQuery(db, userId),
  });
  const { partnerWallets, space } = data;
  const partner = space?.members.find((member) => member.userId !== userId);
  const [defaultPartnerWallet] = partnerWallets;

  return {
    categories: data.categories,
    friends: data.friendships
      .filter(({ status }) => status === "ACCEPTED")
      .map(({ friendUser, user }) => (user.id === userId ? friendUser : user)),
    openDebts: data.unsettled.flatMap((tx) =>
      tx.type === "DEBT" || tx.type === "RECEIVABLE"
        ? [
            {
              amount: tx.amount,
              counterpartyName:
                tx.counterpartyUser?.name ?? tx.counterpartyName,
              counterpartyUserId: tx.counterpartyUserId,
              date: tx.date.slice(0, 10),
              debtStatus:
                tx.debtStatus === "PENDING_CONFIRMATION"
                  ? "PENDING_CONFIRMATION"
                  : "UNPAID",
              description: tx.description,
              id: tx.id,
              isPaired: Boolean(
                tx.counterpartyUserId && tx.linkedTransactionId
              ),
              type: tx.type,
            },
          ]
        : []
    ),
    partner: space && {
      coupleSpaceId: space.id,
      defaultPartnerWalletId: defaultPartnerWallet?.id ?? null,
      defaultPartnerWalletName: defaultPartnerWallet?.name ?? null,
      partnerName: partner?.user.name ?? null,
      partnerUserId: partner?.userId ?? null,
      partnerWallets,
      spaceName: space.name,
    },
    wallets: data.wallets.filter(isOwnOrShared),
  };
}

/** Kesalahan pengolah suara dan struk diteruskan sebagai jawaban API biasa. */
export async function withVoiceErrors<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw error instanceof VoicePipelineError
      ? new ApiError(error.status, error.message, error.code, { cause: error })
      : error;
  }
}
