import { describe, expect, test } from "bun:test";
import { toDateKey } from "@/lib/dates";
import type {
  FormContext,
  TransactionForm,
  TransactionModalDefaults,
} from "../transaction-form";
import {
  buildPayload,
  canSplit,
  createForm,
  getFallbackDescription,
  getShares,
  hasUnsavedInput,
  looksLikeRepayment,
  validateForm,
  withDefaults,
} from "../transaction-form";
import type { CategoryItem, TransactionItem, WalletItem } from "../types";

const CATEGORIES = [
  { id: "makan", kind: "EXPENSE", name: "Makan & Minum" },
  { id: "tagihan", kind: "EXPENSE", name: "Tagihan" },
  { id: "gaji", kind: "INCOME", name: "Gaji" },
] as CategoryItem[];

const WALLETS = [
  { balance: 100_000, coupleSpaceId: null, id: "tunai", name: "Tunai" },
  { balance: 500_000, coupleSpaceId: null, id: "bca", name: "BCA" },
  { balance: 0, coupleSpaceId: "ruang", id: "bersama", name: "Bersama" },
] as WalletItem[];

const COUPLE = {
  id: "ruang",
  name: "Rumah",
  partnerId: "sari",
  partnerName: "Sari",
  partnerWallets: [{ id: "dompet-sari", name: "Dompet Sari" }],
  pendingCount: 0,
} as FormContext["couple"];

const TRANSACTION = {
  amount: 50_000,
  categoryId: "makan",
  counterpartyName: null,
  counterpartyUserId: null,
  coupleSpaceId: null,
  date: "2026-03-05T12:00:00.000Z",
  description: "Bakso",
  id: "tx",
  isCoupleShared: false,
  partnerShareAmount: null,
  payerShareAmount: null,
  receiptKey: null,
  splitMode: "NONE",
  targetWalletId: null,
  type: "EXPENSE",
  walletId: "tunai",
} as TransactionItem;

function context(changes: Partial<FormContext> = {}): FormContext {
  return {
    categories: CATEGORIES,
    couple: null,
    editing: null,
    wallets: WALLETS,
    ...changes,
  };
}

/** Lembar baru yang dompet dan kategorinya sudah terisi otomatis. */
function fill(
  changes: Partial<TransactionForm>,
  ctx: FormContext = context(),
  defaults: TransactionModalDefaults | null = null
): TransactionForm {
  return withDefaults({ ...createForm(ctx, defaults), ...changes }, ctx, null);
}

describe("isian awal", () => {
  test("catatan baru: pengeluaran hari ini dengan kategori dan dompet pertama", () => {
    expect(fill({})).toMatchObject({
      amount: 0,
      categoryId: "makan",
      coupleMode: "NONE",
      date: toDateKey(),
      type: "EXPENSE",
      walletId: "tunai",
    });
  });

  test("dompet terakhir dipakai lagi, kecuali sudah tidak ada", () => {
    const form = createForm(context(), null);
    expect(withDefaults(form, context(), "bca").walletId).toBe("bca");
    expect(withDefaults(form, context(), "terhapus").walletId).toBe("tunai");
  });

  test("dompet tujuan tidak pernah sama dengan dompet asal", () => {
    expect(fill({ type: "TRANSFER" }).targetWalletId).toBe("bca");
    expect(
      fill({ targetWalletId: "bca", type: "TRANSFER", walletId: "bca" })
        .targetWalletId
    ).toBe("tunai");
  });

  test("ganti jenis mengganti kategori yang tidak cocok lagi", () => {
    expect(fill({ categoryId: "tagihan", type: "INCOME" }).categoryId).toBe(
      "gaji"
    );
  });

  test("titipan dari halaman lain dipakai, dan bagi berdua butuh pasangan", () => {
    const defaults: TransactionModalDefaults = {
      counterpartyName: "Bayu",
      counterpartyUserId: "bayu",
      enablePatungan: true,
      type: "RECEIVABLE",
    };
    expect(createForm(context(), defaults)).toMatchObject({
      counterpartyName: "Bayu",
      counterpartyUserId: "bayu",
      coupleMode: "NONE",
      type: "RECEIVABLE",
    });
    expect(createForm(context({ couple: COUPLE }), defaults).coupleMode).toBe(
      "TALANGI"
    );
  });

  test("mengubah catatan lama tidak mengisi yang kosong diam-diam", () => {
    const ctx = context({
      editing: { ...TRANSACTION, categoryId: null, walletId: "dihapus" },
    });
    expect(withDefaults(createForm(ctx, null), ctx, "bca")).toMatchObject({
      categoryId: "",
      date: "2026-03-05",
      walletId: "",
    });
  });
});

describe("pemeriksaan isian", () => {
  test.each([
    ["nominal kosong", { amount: 0 }, "Isi nominalnya dulu."],
    [
      "piutang tanpa nama",
      { amount: 1, counterpartyName: "  ", type: "RECEIVABLE" },
      "Tulis siapa yang pinjam uangmu.",
    ],
    [
      "hutang tanpa nama",
      { amount: 1, type: "DEBT" },
      "Tulis kamu pinjam uang siapa.",
    ],
  ] as const)("%s ditolak", (_, changes, message) => {
    expect(validateForm(fill(changes), context())).toBe(message);
  });

  test("tanpa dompet hanya hutang yang bisa dicatat", () => {
    const ctx = context({ wallets: [] });
    expect(validateForm(fill({ amount: 1 }, ctx), ctx)).toBe(
      "Pilih dompetnya dulu."
    );
    expect(
      validateForm(
        fill({ amount: 1, counterpartyName: "Bayu", type: "DEBT" }, ctx),
        ctx
      )
    ).toBeNull();
  });

  test("transfer butuh dua dompet", () => {
    const ctx = context({ wallets: WALLETS.slice(0, 1) });
    expect(validateForm(fill({ amount: 1, type: "TRANSFER" }, ctx), ctx)).toBe(
      "Pilih dompet tujuannya dulu."
    );
  });

  test("porsi pasangan tidak boleh melebihi nominal", () => {
    const ctx = context({ couple: COUPLE });
    const split = { amount: 10_000, coupleMode: "TALANGI" } as const;
    expect(
      validateForm(fill({ ...split, partnerShare: 10_001 }, ctx), ctx)
    ).toBe("Porsi Sari melebihi Rp 10.000.");
    expect(
      validateForm(fill({ ...split, partnerShare: 10_000 }, ctx), ctx)
    ).toBeNull();
  });
});

describe("isi yang dikirim", () => {
  test("pengeluaran biasa memakai nama kategori bila catatannya kosong", () => {
    const form = fill({ amount: 25_000, date: "2026-03-05" });
    expect(buildPayload(form, context())).toEqual({
      type: "EXPENSE",
      amount: 25_000,
      description: "Makan & Minum",
      date: "2026-03-05",
      walletId: "tunai",
      targetWalletId: null,
      categoryId: "makan",
      receiptKey: null,
      isCoupleShared: false,
      coupleSpaceId: null,
    });
  });

  test("catatan yang diketik dirapikan dan dipakai", () => {
    expect(
      buildPayload(fill({ amount: 1, description: "  Kopi  " }), context())
        .description
    ).toBe("Kopi");
  });

  test("nama pengganti untuk jenis tanpa kategori", () => {
    const names = (["TRANSFER", "DEBT", "RECEIVABLE", "INCOME"] as const).map(
      (type) => getFallbackDescription({ ...fill({}), type }, [])
    );
    expect(names).toEqual([
      "Transfer",
      "Pinjam uang",
      "Pinjam uang",
      "Pemasukan",
    ]);
  });

  test("transfer tanpa kategori, dengan dompet tujuan", () => {
    expect(
      buildPayload(fill({ amount: 1, type: "TRANSFER" }), context())
    ).toMatchObject({
      categoryId: null,
      targetWalletId: "bca",
      walletId: "tunai",
    });
  });

  test("hutang tidak menyentuh dompet mana pun", () => {
    expect(
      buildPayload(
        fill({ amount: 1, counterpartyName: " Bayu ", type: "DEBT" }),
        context()
      )
    ).toMatchObject({
      categoryId: null,
      counterpartyName: "Bayu",
      counterpartyUserId: null,
      walletId: null,
    });
  });

  test("dompet bersama membuat catatannya terlihat berdua", () => {
    expect(
      buildPayload(fill({ amount: 1, walletId: "bersama" }), context())
    ).toMatchObject({ coupleSpaceId: "ruang", isCoupleShared: true });
  });

  test("piutang ke pasangan masuk ke ruang pasangan", () => {
    const ctx = context({ couple: COUPLE });
    const form = fill(
      { amount: 1, counterpartyUserId: "sari", type: "RECEIVABLE" },
      ctx
    );
    expect(buildPayload(form, ctx)).toMatchObject({
      coupleSpaceId: "ruang",
      isCoupleShared: true,
    });
  });
});

describe("bagi berdua", () => {
  const ctx = context({ couple: COUPLE });

  test("bagi rata nominal ganjil tetap pas jumlahnya", () => {
    const form = fill({ amount: 10_001, coupleMode: "TALANGI" }, ctx);
    expect(getShares(form)).toEqual({ partner: 5000, payer: 5001 });
    expect(buildPayload(form, ctx)).toMatchObject({
      coupleSpaceId: "ruang",
      isCoupleShared: true,
      partnerShareAmount: 5000,
      partnerWalletId: null,
      payerShareAmount: 5001,
      splitMode: "EQUAL",
    });
  });

  test("porsi sendiri dan bayar masing-masing", () => {
    expect(
      buildPayload(
        fill(
          { amount: 10_000, coupleMode: "TALANGI", partnerShare: 3000 },
          ctx
        ),
        ctx
      )
    ).toMatchObject({
      partnerShareAmount: 3000,
      payerShareAmount: 7000,
      splitMode: "CUSTOM",
    });
    expect(
      buildPayload(fill({ amount: 10_000, coupleMode: "EACH_PAYS" }, ctx), ctx)
    ).toMatchObject({
      partnerWalletId: "dompet-sari",
      splitMode: "EACH_PAYS",
    });
  });

  test("hanya untuk pengeluaran, dan pilihan lama tidak ikut terkirim", () => {
    const form = fill(
      { amount: 1000, coupleMode: "TALANGI", type: "INCOME" },
      ctx
    );
    expect(canSplit(form, ctx)).toBe(false);
    expect(buildPayload(form, ctx).splitMode).toBeUndefined();
  });

  test("mengubah catatan patungan tanpa pasangan aktif tidak menyentuh pembagiannya", () => {
    const editing = {
      ...TRANSACTION,
      coupleSpaceId: "ruang",
      isCoupleShared: true,
      partnerShareAmount: 20_000,
      payerShareAmount: 30_000,
      splitMode: "CUSTOM",
    } as TransactionItem;
    const alone = context({ editing });
    const payload = buildPayload(
      { ...createForm(alone, null), description: "Bakso urat" },
      alone
    );
    expect(payload).not.toHaveProperty("splitMode");
    expect(payload).not.toHaveProperty("isCoupleShared");

    const together = context({ couple: COUPLE, editing });
    expect(buildPayload(createForm(together, null), together)).toMatchObject({
      partnerShareAmount: 20_000,
      payerShareAmount: 30_000,
      splitMode: "CUSTOM",
    });
  });
});

describe("pengingat di lembar", () => {
  test("melunasi hutang jangan dicatat sebagai hutang baru", () => {
    const debt = (description: string) =>
      looksLikeRepayment({ ...fill({}), description, type: "DEBT" });
    expect(debt("bayar hutang ke Bayu")).toBe(true);
    expect(debt("utang bulan lalu sudah lunas")).toBe(true);
    expect(debt("beli bakso")).toBe(false);
    expect(
      looksLikeRepayment({ ...fill({}), description: "bayar hutang" })
    ).toBe(false);
  });

  test("hanya isian yang diketik yang dianggap belum disimpan", () => {
    const initial = createForm(context(), null);
    const isUnsaved = (changes: Partial<TransactionForm>, isEditing = false) =>
      hasUnsavedInput({ ...initial, ...changes }, initial, isEditing);
    expect(isUnsaved({ type: "INCOME", walletId: "bca" })).toBe(false);
    expect(isUnsaved({ amount: 5 })).toBe(true);
    expect(isUnsaved({ walletId: "bca" }, true)).toBe(true);
    expect(isUnsaved({}, true)).toBe(false);
  });
});
