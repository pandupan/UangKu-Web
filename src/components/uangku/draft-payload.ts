import { getTodayDateInput } from "@/lib/dates";
import type { ActiveCoupleContextInfo } from "./shell-context";
import { isLoan } from "./transaction-form";
import type { CreateTransactionInput, VoiceDraftItem } from "./types";

function getCoupleFields(
  draft: VoiceDraftItem,
  couple: ActiveCoupleContextInfo | null
): Partial<CreateTransactionInput> {
  const isShared =
    draft.type === "EXPENSE" &&
    draft.splitMode !== "NONE" &&
    Boolean(couple?.partnerId);
  if (!(isShared && couple)) {
    return { isCoupleShared: draft.isCoupleShared };
  }
  const equalShare = Math.floor(draft.amount / 2);
  return {
    isCoupleShared: true,
    coupleSpaceId: couple.id,
    splitMode: draft.splitMode,
    payerShareAmount: draft.payerShareAmount ?? draft.amount - equalShare,
    partnerShareAmount: draft.partnerShareAmount ?? equalShare,
    partnerWalletId:
      draft.splitMode === "EACH_PAYS"
        ? (draft.partnerWalletId ?? couple.partnerWallets[0]?.id ?? null)
        : null,
  };
}

/** Mengubah hasil bacaan struk yang sudah dicek pengguna menjadi catatan siap kirim. */
export function draftToPayload(
  draft: VoiceDraftItem,
  defaultWalletId: string | null,
  couple: ActiveCoupleContextInfo | null
): CreateTransactionInput {
  return {
    type: draft.type,
    amount: draft.amount,
    description: draft.description.trim() || "Belanja dari struk",
    date: draft.date || getTodayDateInput(),
    walletId:
      draft.type === "DEBT" ? null : (draft.walletId ?? defaultWalletId),
    targetWalletId: draft.type === "TRANSFER" ? draft.targetWalletId : null,
    categoryId:
      draft.type === "EXPENSE" || draft.type === "INCOME"
        ? draft.categoryId
        : null,
    ...getCoupleFields(draft, couple),
    ...(isLoan(draft.type)
      ? {
          counterpartyName: draft.counterpartyName,
          counterpartyUserId: draft.counterpartyUserId ?? null,
        }
      : {}),
  };
}

export function validateDraftItems(
  items: readonly CreateTransactionInput[]
): string | null {
  for (const item of items) {
    if (item.amount <= 0) {
      return `Isi nominal "${item.description}" dulu.`;
    }
    if (
      item.splitMode &&
      (item.payerShareAmount ?? 0) + (item.partnerShareAmount ?? 0) !==
        item.amount
    ) {
      return `Porsi berdua di "${item.description}" belum pas dengan nominalnya.`;
    }
  }
  return null;
}
