import type { VoiceCategorizeResult } from "@/lib/voice";
import type { ExpectedDraft, VoiceCase } from "./cases";
import { CONTEXT } from "./cases";

type Result = Pick<
  VoiceCategorizeResult,
  "categoryDrafts" | "drafts" | "settlementDrafts" | "walletDrafts"
>;
type Draft = Result["drafts"][number];

const walletName = (id: string | null | undefined) =>
  CONTEXT.wallets.find((wallet) => wallet.id === id)?.name;

function compareDraft(expected: ExpectedDraft, draft: Draft): string[] {
  const actual = {
    category: draft.categoryName,
    date: draft.date,
    payerShare: draft.payerShareAmount,
    split: draft.splitMode,
    target: walletName(draft.targetWalletId),
    wallet: walletName(draft.walletId) ?? draft.walletName,
  };
  const mistakes = (Object.keys(actual) as (keyof typeof actual)[])
    .filter(
      (key) => expected[key] !== undefined && expected[key] !== actual[key]
    )
    .map((key) => `${key} ${actual[key]}, harusnya ${expected[key]}`);
  if (expected.who && !draft.counterpartyName?.includes(expected.who)) {
    mistakes.push(`orang ${draft.counterpartyName}, harusnya ${expected.who}`);
  }
  return mistakes;
}

function compareDrafts(
  expected: readonly ExpectedDraft[],
  drafts: readonly Draft[]
): string[] {
  const rest = [...drafts];
  const mistakes = expected.flatMap((item) => {
    const index = rest.findIndex(
      ({ amount, type }) => amount === item.amount && type === item.type
    );
    const [draft] = index < 0 ? [] : rest.splice(index, 1);
    return draft
      ? compareDraft(item, draft)
      : [`tidak ada ${item.type} ${item.amount}`];
  });
  return [
    ...mistakes,
    ...rest.map((draft) => `lebih: ${draft.type} ${draft.amount}`),
  ];
}

/** Daftar kesalahan satu hasil dibanding jawaban yang diharapkan. */
export function findMistakes(item: VoiceCase, result: Result): string[] {
  const { newCategories = [], newWallets = [], settlements = [] } = item;
  const mistakes = compareDrafts(item.drafts ?? [], result.drafts);

  for (const { amount, id } of settlements) {
    const found = result.settlementDrafts.find(
      (draft) => draft.transactionId === id
    );
    if (!found || (amount && found.amount !== amount)) {
      mistakes.push(`pelunasan ${id} ${found?.amount ?? "tidak ada"}`);
    }
  }
  for (const { balance, name } of newWallets) {
    if (
      !result.walletDrafts.some(
        (draft) => draft.name === name && draft.balance === balance
      )
    ) {
      mistakes.push(`dompet baru ${name} ${balance} tidak ada`);
    }
  }
  for (const { kind, name } of newCategories) {
    if (
      !result.categoryDrafts.some(
        (draft) =>
          draft.kind === kind && draft.name.toLowerCase() === name.toLowerCase()
      )
    ) {
      mistakes.push(`kategori baru ${name} tidak ada`);
    }
  }
  if (
    result.settlementDrafts.length > settlements.length ||
    result.walletDrafts.length > newWallets.length ||
    result.categoryDrafts.length > newCategories.length
  ) {
    mistakes.push("ada pelunasan, dompet, atau kategori yang tidak diminta");
  }
  return mistakes;
}
