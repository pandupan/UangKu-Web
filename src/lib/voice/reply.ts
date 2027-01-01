import { z } from "zod";
import { getDebtCode } from "./prompt";
import type {
  RawVoiceCategoryDraft,
  RawVoiceDraft,
  RawVoiceSettlementDraft,
  RawVoiceWalletDraft,
  VoiceCategorizationContext,
} from "./types";

/** Kolom yang salah bentuk diabaikan, bukan menggagalkan seluruh jawaban. */
const text = z.string().trim().min(1).optional().catch(undefined);
const amount = z.union([z.number(), z.string()]).optional().catch(undefined);
const list = <T extends z.ZodType>(item: T) => z.array(item).catch([]);

const recordSchema = z.object({
  type: text,
  amount,
  description: text,
  date: text,
  wallet: text,
  targetWallet: text,
  category: text,
  person: text,
  split: text,
  myShare: amount,
});

const replySchema = z.object({
  offTopic: z.boolean().catch(false),
  records: list(recordSchema),
  settlements: list(
    z.object({
      direction: text,
      debt: text,
      amount,
      person: text,
      wallet: text,
    })
  ),
  newWallets: list(z.object({ name: text, type: text, balance: amount })),
  newCategories: list(z.object({ name: text, kind: text, color: text })),
  text,
  problem: text,
});

export interface ModelReply {
  categoryDrafts: RawVoiceCategoryDraft[];
  drafts: RawVoiceDraft[];
  isOutOfContext: boolean;
  /** Tulisan yang terbaca di struk. */
  receiptText?: string;
  settlementDrafts: RawVoiceSettlementDraft[];
  /** Penjelasan bila struk tidak terbaca. */
  summary?: string;
  walletDrafts: RawVoiceWalletDraft[];
}

function toRawDraft(record: z.infer<typeof recordSchema>): RawVoiceDraft {
  return {
    type: record.type,
    amount: record.amount,
    description: record.description,
    date: record.date,
    walletName: record.wallet,
    targetWalletName: record.targetWallet,
    categoryName: record.category,
    counterpartyName: record.person,
    isCoupleShared: record.split !== undefined,
    splitMode: record.split,
    payerShareAmount: record.myShare,
  };
}

/** Membaca jawaban model. Hasilnya null bila bukan JSON yang bisa dipakai. */
export function parseModelReply(
  json: string,
  context: VoiceCategorizationContext
): ModelReply | null {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return null;
  }
  const parsed = replySchema.safeParse(data);
  if (!parsed.success) {
    return null;
  }
  const reply = parsed.data;
  const debtIds = new Map(
    context.openDebts?.map((debt, index) => [
      getDebtCode(debt.type, index),
      debt.id,
    ])
  );

  return {
    isOutOfContext: reply.offTopic,
    drafts: reply.records.map(toRawDraft),
    settlementDrafts: reply.settlements.map((item) => ({
      direction:
        item.direction === "RECEIVED" ? "RECEIVE_REPAYMENT" : "PAY_DEBT",
      transactionId: debtIds.get(item.debt ?? ""),
      amount: item.amount,
      counterpartyName: item.person,
      walletName: item.wallet,
    })),
    walletDrafts: reply.newWallets.map((wallet, index) => ({
      ...wallet,
      tempId: `new-wallet-${index + 1}`,
    })),
    categoryDrafts: reply.newCategories.map((category, index) => ({
      ...category,
      tempId: `new-cat-${index + 1}`,
    })),
    receiptText: reply.text,
    summary: reply.problem,
  };
}
