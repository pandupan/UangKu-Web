/** Potongan SQL yang dipakai bersama. `?1` selalu id pengguna yang sedang masuk. */

/** Id Ruang Pasangan aktif, atau NULL. */
export const ACTIVE_SPACE_ID = `(
  SELECT m."coupleSpaceId" FROM "CoupleMember" m
  JOIN "CoupleSpace" s ON s."id" = m."coupleSpaceId" AND s."status" = 'ACTIVE'
  WHERE m."userId" = ?1 LIMIT 1)`;

export const PARTNER_ID = `(SELECT "userId" FROM "CoupleMember"
  WHERE "coupleSpaceId" = ${ACTIVE_SPACE_ID} AND "userId" <> ?1 LIMIT 1)`;

const MEMBER_IDS = `(SELECT "userId" FROM "CoupleMember" WHERE "coupleSpaceId" = ${ACTIVE_SPACE_ID})`;

/** Catatan di Ruang Pasangan, atau yang memakai dompet bersama maupun dompet yang dibagikan. */
export const SHARED_SCOPE = `t."userId" IN ${MEMBER_IDS} AND (
  t."coupleSpaceId" = ${ACTIVE_SPACE_ID} OR t."walletId" IN (
    SELECT "id" FROM "Wallet" WHERE "isArchived" = 0 AND (
      "coupleSpaceId" = ${ACTIVE_SPACE_ID}
      OR ("isSharedWithPartner" = 1 AND "userId" IN ${MEMBER_IDS}))))`;

/** Porsi pengeluaran pengguna. Aturannya sama dengan `personalExpense` di accounting.ts. */
export const PERSONAL_EXPENSE = `(CASE
  WHEN t."type" <> 'EXPENSE' THEN 0
  WHEN t."splitMode" = 'EACH_PAYS' AND t."userId" = ?1
    THEN COALESCE(t."payerShareAmount", t."amount" - t."partnerShareAmount", t."amount" - t."amount" / 2)
  WHEN t."splitMode" = 'EACH_PAYS' AND t."counterpartyUserId" = ?1
    THEN COALESCE(t."partnerShareAmount", t."amount" - t."payerShareAmount", t."amount" / 2)
  WHEN t."splitMode" IS NOT 'EACH_PAYS' AND t."userId" = ?1 THEN t."amount"
  ELSE 0 END)`;

export const PERSONAL_INCOME = `iif(t."type" = 'INCOME' AND t."userId" = ?1, t."amount", 0)`;

/** Catatan sendiri, dan pengeluaran bayar masing-masing yang dicatat pasangan. */
export const PERSONAL_SCOPE = `(t."userId" = ?1
  OR (t."counterpartyUserId" = ?1 AND t."splitMode" = 'EACH_PAYS'))`;

export const UNSETTLED = `t."type" IN ('DEBT', 'RECEIVABLE')
  AND t."debtStatus" IN ('UNPAID', 'PENDING_CONFIRMATION')`;
