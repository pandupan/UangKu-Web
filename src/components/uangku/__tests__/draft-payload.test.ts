import { expect, test } from "bun:test";
import { getTodayDateInput } from "@/lib/dates";
import { draftToPayload, validateDraftItems } from "../draft-payload";
import type { ActiveCoupleContextInfo } from "../shell-context";
import type { VoiceDraftItem } from "../types";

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

const COUPLE = {
  id: "ruang",
  partnerId: "sari",
  partnerWallets: [{ id: "dompet-sari" }],
} as ActiveCoupleContextInfo;

test("struk biasa memakai dompet bawaan bila belum dipilih", () => {
  expect(draftToPayload(DRAFT, "tunai", null)).toEqual({
    type: "EXPENSE",
    amount: 45_001,
    description: "Warung Bu Tini",
    date: "2026-03-05",
    walletId: "tunai",
    targetWalletId: null,
    categoryId: "makan",
    isCoupleShared: false,
  });
});

test("nama dan tanggal yang tidak terbaca diberi pengganti", () => {
  expect(
    draftToPayload({ ...DRAFT, date: "", description: "" }, "tunai", null)
  ).toMatchObject({
    date: getTodayDateInput(),
    description: "Belanja dari struk",
  });
});

test("hutang tidak memakai dompet dan membawa nama orangnya", () => {
  expect(
    draftToPayload(
      { ...DRAFT, counterpartyName: "Bayu", type: "DEBT" },
      "tunai",
      null
    )
  ).toMatchObject({
    categoryId: null,
    counterpartyName: "Bayu",
    counterpartyUserId: null,
    walletId: null,
  });
});

test("bagi berdua selalu pas, dan diabaikan tanpa pasangan", () => {
  const equal: VoiceDraftItem = { ...DRAFT, splitMode: "EQUAL" };
  const item = draftToPayload(equal, "tunai", COUPLE);
  expect(item).toMatchObject({
    coupleSpaceId: "ruang",
    partnerShareAmount: 22_500,
    partnerWalletId: null,
    payerShareAmount: 22_501,
  });
  expect(validateDraftItems([item])).toBeNull();
  expect(
    draftToPayload({ ...equal, splitMode: "EACH_PAYS" }, "tunai", COUPLE)
      .partnerWalletId
  ).toBe("dompet-sari");
  expect(draftToPayload(equal, "tunai", null).splitMode).toBeUndefined();
});

test("nominal nol dan porsi yang tidak pas ditolak dengan nama catatannya", () => {
  const zero = draftToPayload({ ...DRAFT, amount: 0 }, "tunai", null);
  expect(validateDraftItems([zero])).toBe('Isi nominal "Warung Bu Tini" dulu.');
  const uneven = draftToPayload(
    {
      ...DRAFT,
      partnerShareAmount: 1,
      payerShareAmount: 1,
      splitMode: "CUSTOM",
    },
    "tunai",
    COUPLE
  );
  expect(validateDraftItems([uneven])).toBe(
    'Porsi berdua di "Warung Bu Tini" belum pas dengan nominalnya.'
  );
});
