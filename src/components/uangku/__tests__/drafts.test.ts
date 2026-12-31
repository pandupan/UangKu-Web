import { expect, test } from "bun:test";
import type { Drafts } from "../drafts";
import {
  countDrafts,
  findDraftProblem,
  getDraftContext,
  toDrafts,
  withoutSaved,
} from "../drafts";
import type { ActiveCoupleContextInfo } from "../shell-context";
import { buildPayload, withDefaults } from "../transaction-form";
import type { CategoryItem, VoiceDraftItem, WalletItem } from "../types";

const DRAFT: VoiceDraftItem = {
  amount: 45_001,
  categoryId: "makan",
  categoryName: "Makan",
  counterpartyName: null,
  date: "2026-03-05",
  description: " Warung Bu Tini ",
  isCoupleShared: false,
  partnerShareAmount: null,
  payerShareAmount: null,
  splitMode: "NONE",
  targetWalletId: null,
  tempId: "1",
  type: "EXPENSE",
  walletId: null,
  walletName: null,
};
const SEABANK = {
  balance: 500_000,
  color: "#FFFFFF",
  icon: "seabank",
  name: "SeaBank",
  tempId: "dompet-baru",
  type: "BANK",
} as const;
const COUPLE = {
  id: "ruang",
  partnerId: "sari",
  partnerWallets: [{ id: "dompet-sari" }],
} as ActiveCoupleContextInfo;
const SHELL = {
  categories: [
    { id: "makan", kind: "EXPENSE", name: "Makan" },
  ] as CategoryItem[],
  couple: null as ActiveCoupleContextInfo | null,
  wallets: [{ id: "tunai", name: "Tunai", type: "CASH" }] as WalletItem[],
};

const read = (
  changes: Partial<VoiceDraftItem>,
  wallets: (typeof SEABANK)[] = []
): Drafts =>
  toDrafts({
    drafts: [{ ...DRAFT, ...changes }],
    latencyMs: 1,
    model: "uji",
    summary: "",
    transcript: "",
    walletDrafts: wallets,
  });

function toPayload(drafts: Drafts, shell = SHELL) {
  const context = getDraftContext(drafts, shell);
  return drafts.notes.map(({ form }) =>
    buildPayload(withDefaults(form, context, null), context)
  )[0];
}

test("dompet yang tidak disebut memakai dompet pertama", () => {
  expect(toPayload(read({}))).toMatchObject({
    amount: 45_001,
    categoryId: "makan",
    date: "2026-03-05",
    description: "Warung Bu Tini",
    type: "EXPENSE",
    walletId: "tunai",
  });
});

test("dompet baru bisa dipakai catatan, dan diganti id asli setelah dibuat", () => {
  const drafts = read({ newWalletTempId: "dompet-baru" }, [SEABANK]);
  expect(countDrafts(drafts)).toBe(2);
  expect(toPayload(drafts)?.walletId).toBe("dompet-baru");

  const rest = withoutSaved(drafts, new Map([["dompet-baru", "id-asli"]]));
  expect(rest.wallets).toEqual([]);
  expect(rest.notes[0]?.form.walletId).toBe("id-asli");
});

test("dompet baru yang dibuang membuat catatannya kembali ke dompet pertama", () => {
  const drafts = read({ newWalletTempId: "dompet-baru" }, [SEABANK]);
  expect(toPayload({ ...drafts, wallets: [] })?.walletId).toBe("tunai");
});

test("bagi berdua selalu pas, dan diabaikan tanpa pasangan", () => {
  const drafts = read({ partnerShareAmount: 22_500, splitMode: "EQUAL" });
  expect(toPayload(drafts, { ...SHELL, couple: COUPLE })).toMatchObject({
    coupleSpaceId: "ruang",
    partnerShareAmount: 22_500,
    payerShareAmount: 22_501,
    splitMode: "EQUAL",
  });
  expect(toPayload(drafts)?.splitMode).toBeUndefined();
});

test("teman yang namanya mirip ditanyakan dulu", () => {
  const candidates = [
    { friendCode: "A", id: "budi-1", name: "Budi S" },
    { friendCode: "B", id: "budi-2", name: "Budi T" },
  ];
  const loan = { counterpartyName: "Budi", type: "RECEIVABLE" } as const;
  expect(
    read({ ...loan, friendCandidates: candidates }).notes[0]?.candidates
  ).toHaveLength(2);
  expect(
    read({
      ...loan,
      counterpartyUserId: "budi-1",
      friendCandidates: candidates,
    }).notes[0]?.candidates
  ).toEqual([]);
});

test("isian yang kurang disebut bersama nama catatannya", () => {
  const drafts = read({ amount: 0, description: "Roti" });
  expect(findDraftProblem(drafts, getDraftContext(drafts, SHELL))).toBe(
    "Roti: Isi nominalnya dulu."
  );
});
