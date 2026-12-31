import { ACTIVE_SPACE_ID } from "./sql";
import type { StorageKey } from "./storage-keys";

const IS_PARTNER = `EXISTS (SELECT 1 FROM "CoupleMember"
  WHERE "coupleSpaceId" = ${ACTIVE_SPACE_ID} AND "userId" = ?2)`;
const IS_FRIEND = `EXISTS (SELECT 1 FROM "Friendship" WHERE "status" = 'ACCEPTED'
  AND (("userId" = ?1 AND "friendUserId" = ?2) OR ("userId" = ?2 AND "friendUserId" = ?1)))`;

/** Struk atau bukti pelunasan pada catatan yang melibatkan pembaca `?1`. */
const HAS_SHARED_TRANSACTION = `EXISTS (SELECT 1 FROM "Transaction" t
  WHERE t."userId" = ?2 AND ?3 IN (t."receiptKey", t."settlementProofKey") AND (
    (t."counterpartyUserId" = ?1 AND (${IS_FRIEND} OR ${IS_PARTNER}))
    OR (t."isCoupleShared" = 1 AND t."coupleSpaceId" = ${ACTIVE_SPACE_ID})))`;

/** Foto dompet yang memang dibagikan ke pasangan. */
const HAS_SHARED_WALLET = `EXISTS (SELECT 1 FROM "Wallet" w
  WHERE w."userId" = ?2 AND w."isArchived" = 0 AND w."icon" = 'img:' || ?3
    AND w."isSharedWithPartner" = 1 AND ${IS_PARTNER})`;

const RULES: Record<StorageKey["folder"], string> = {
  avatars: `(${IS_PARTNER} OR ${IS_FRIEND})`,
  wallets: HAS_SHARED_WALLET,
  receipts: HAS_SHARED_TRANSACTION,
  settlements: HAS_SHARED_TRANSACTION,
};

/**
 * Berkas hanya boleh dibuka pemiliknya, atau pihak yang berhak: teman dan
 * pasangan untuk foto profil, pasangan untuk foto dompet yang dibagikan, dan
 * pihak yang terlibat untuk struk serta bukti pelunasan.
 */
export async function canReadFile(
  db: D1Database,
  viewerId: string,
  { folder, key, ownerId }: StorageKey
): Promise<boolean> {
  if (ownerId === viewerId) {
    return true;
  }
  const row = await db
    .prepare(`SELECT ${RULES[folder]} AS "allowed", ?3 AS "key"`)
    .bind(viewerId, ownerId, key)
    .first<{ allowed: number }>();
  return row?.allowed === 1;
}
