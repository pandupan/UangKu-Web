import { describe, expect, test } from "bun:test";
import { ZodError, z } from "zod";
import {
  ApiError,
  applyWalletDeltasInD1,
  findPairedPartnerTransaction,
  formatNetDebtText,
  getCurrentMonthWIB,
  handleApiError,
  normalizeUploadFolder,
  parseMonthRange,
  parseTransactionDate,
  serializeTransaction,
} from "../api-helpers";
import {
  createCategorySchema,
  createCoupleSpaceSchema,
  createTransactionsPayloadSchema,
  createWalletSchema,
  joinCoupleSpaceSchema,
  settleTransactionSchema,
  updateProfileSchema,
  upsertBudgetSchema,
} from "../api-types";
import type { AppPrismaClient } from "../prisma";

describe("API Payload Schemas (api-types)", () => {
  test("accepts both single transaction and batch { items } payloads", () => {
    const single = createTransactionsPayloadSchema.parse({
      type: "EXPENSE",
      amount: 25_000,
      description: "Kopi susu",
      walletId: "w_1",
    });
    expect("items" in single).toBe(false);

    const batch = createTransactionsPayloadSchema.parse({
      items: [
        {
          type: "EXPENSE",
          amount: 100_000,
          description: "Makan berdua",
          walletId: "w_1",
          splitMode: "EQUAL",
          isCoupleShared: true,
        },
        {
          type: "RECEIVABLE",
          amount: 50_000,
          description: "Pinjaman Budi",
          walletId: "w_1",
          counterpartyName: "Budi",
        },
      ],
    });
    expect("items" in batch && batch.items.length === 2).toBe(true);
  });

  test("rejects non-integer or non-positive IDR amounts", () => {
    expect(() =>
      createTransactionsPayloadSchema.parse({
        type: "EXPENSE",
        amount: 25_000.5,
        description: "Pecahan tidak boleh",
      })
    ).toThrow();

    expect(() =>
      createTransactionsPayloadSchema.parse({
        type: "INCOME",
        amount: 0,
        description: "Nol tidak boleh",
      })
    ).toThrow();
  });

  test("validates wallet, category, budget, settle, profile, and couple payloads", () => {
    const wallet = createWalletSchema.parse({
      name: "GoPay",
      type: "EWALLET",
      balance: 250_000,
    });
    expect(wallet.type).toBe("EWALLET");
    expect(wallet.balance).toBe(250_000);

    const category = createCategorySchema.parse({
      name: "Langganan",
      kind: "EXPENSE",
      color: "#E85D26",
    });
    expect(category.kind).toBe("EXPENSE");

    const budget = upsertBudgetSchema.parse({
      categoryId: "cat_1",
      month: "2026-12",
      limitAmount: 1_500_000,
    });
    expect(budget.month).toBe("2026-12");

    expect(() =>
      upsertBudgetSchema.parse({
        categoryId: "cat_1",
        month: "2026-13",
        limitAmount: 1_000_000,
      })
    ).toThrow();

    const settle = settleTransactionSchema.parse({
      action: "MARK_PAID",
      walletId: "w_b",
      proofKey: "settlements/user_b/proof.png",
    });
    expect(settle.action).toBe("MARK_PAID");

    expect(createCoupleSpaceSchema.parse({ name: "Rumah Kita" }).name).toBe(
      "Rumah Kita"
    );
    expect(
      joinCoupleSpaceSchema.parse({ inviteCode: "ABCD1234" }).inviteCode
    ).toBe("ABCD1234");
    expect(() => updateProfileSchema.parse({})).toThrow();
  });
});

describe("API Helper Functions", () => {
  test("normalizes singular and plural upload folders cleanly", () => {
    expect(normalizeUploadFolder("receipt")).toBe("receipts");
    expect(normalizeUploadFolder("receipts")).toBe("receipts");
    expect(normalizeUploadFolder("settlement")).toBe("settlements");
    expect(normalizeUploadFolder("avatar")).toBe("avatars");
    expect(normalizeUploadFolder(null)).toBe("receipts");
  });

  test("parses YYYY-MM month ranges into exact UTC [start, end) bounds", () => {
    const range = parseMonthRange("2026-12");
    expect(range.month).toBe("2026-12");
    expect(range.start.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(range.end.toISOString()).toBe("2027-01-01T00:00:00.000Z");

    expect(() => parseMonthRange("2026/12")).toThrow(ApiError);
  });

  test("computes WIB current month string accurately across UTC midnight", () => {
    // 2026-12-31 18:00 UTC === 2027-01-01 01:00 WIB
    const utcEvening = new Date("2026-12-31T18:00:00.000Z");
    expect(getCurrentMonthWIB(utcEvening)).toBe("2027-01");
  });

  test("parses YYYY-MM-DD dates at noon UTC to prevent timezone day shifts", () => {
    const parsed = parseTransactionDate("2026-12-26");
    expect(parsed.toISOString()).toBe("2026-12-26T12:00:00.000Z");
    expect(() => parseTransactionDate("not-a-date")).toThrow(ApiError);
  });

  test("formats net couple debt text in Bahasa Indonesia", () => {
    const names = new Map([
      ["user_a", "Andi"],
      ["user_b", "Budi"],
    ]);
    expect(
      formatNetDebtText(
        { debtorUserId: "user_b", creditorUserId: "user_a", netAmount: 50_000 },
        names
      )
    ).toBe("Budi berhutang Rp 50.000 ke Andi");

    expect(
      formatNetDebtText(
        { debtorUserId: null, creditorUserId: null, netAmount: 0 },
        names
      )
    ).toBe("Sudah impas!");
  });

  test("serializes transaction receipt and settlement proof URLs", () => {
    const serialized = serializeTransaction({
      id: "tx_1",
      receiptKey: "receipts/user_a/struk 1.png",
      settlementProofKey: null,
    });
    expect(serialized.receiptUrl).toBe(
      "/api/files/receipts/user_a/struk%201.png"
    );
    expect(serialized.settlementProofUrl).toBeNull();
  });

  test("maps ApiError, ZodError, and accounting Error cleanly in handleApiError", async () => {
    const authRes = handleApiError(
      new ApiError(401, "Silakan login terlebih dahulu.", "UNAUTHORIZED")
    );
    expect(authRes.status).toBe(401);
    expect(await authRes.json()).toEqual({
      error: "Silakan login terlebih dahulu.",
      code: "UNAUTHORIZED",
    });

    const zodResult = z.object({ amount: z.number().positive() }).safeParse({
      amount: -5,
    });
    expect(zodResult.success).toBe(false);
    if (!zodResult.success) {
      expect(zodResult.error).toBeInstanceOf(ZodError);
      const zodRes = handleApiError(zodResult.error);
      expect(zodRes.status).toBe(400);
    }

    const domainRes = handleApiError(
      new Error("Dompet asal dan Dompet tujuan tidak boleh sama.")
    );
    expect(domainRes.status).toBe(400);
  });
});

describe("D1 Wallet Delta & Partner Pairing Helpers", () => {
  test("applyWalletDeltasInD1 merges duplicate wallet deltas and skips zero-net updates", async () => {
    const updates: Array<{ delta: number; walletId: string }> = [];
    const mockPrisma = {
      wallet: {
        update: (args: {
          data: { balance: { increment: number } };
          where: { id: string };
        }) => {
          updates.push({
            walletId: args.where.id,
            delta: args.data.balance.increment,
          });
          return Promise.resolve({});
        },
      },
    } as unknown as AppPrismaClient;

    const applied = await applyWalletDeltasInD1(mockPrisma, [
      { walletId: "w_a", delta: -100_000 },
      { walletId: "w_a", delta: 50_000 },
      { walletId: "w_b", delta: 50_000 },
      { walletId: "w_b", delta: -50_000 },
    ]);

    expect(applied).toEqual([{ walletId: "w_a", delta: -50_000 }]);
    expect(updates).toEqual([{ walletId: "w_a", delta: -50_000 }]);
  });

  test("findPairedPartnerTransaction resolves both Patungan sibling and direct partner links", async () => {
    const records = [
      {
        id: "tx_parent",
        type: "EXPENSE",
        userId: "user_a",
        counterpartyUserId: "user_b",
        linkedTransactionId: null,
      },
      {
        id: "tx_rec_split",
        type: "RECEIVABLE",
        userId: "user_a",
        counterpartyUserId: "user_b",
        linkedTransactionId: "tx_parent",
      },
      {
        id: "tx_debt_split",
        type: "DEBT",
        userId: "user_b",
        counterpartyUserId: "user_a",
        linkedTransactionId: "tx_parent",
      },
      {
        id: "tx_rec_direct",
        type: "RECEIVABLE",
        userId: "user_a",
        counterpartyUserId: "user_b",
        linkedTransactionId: "tx_debt_direct",
      },
      {
        id: "tx_debt_direct",
        type: "DEBT",
        userId: "user_b",
        counterpartyUserId: "user_a",
        linkedTransactionId: "tx_rec_direct",
      },
    ];

    const mockPrisma = {
      transaction: {
        findFirst: (args: {
          where: {
            id?: string | { not: string };
            linkedTransactionId?: string;
            type?: string;
            userId?: string;
          };
        }) => {
          const found = records.find((row) => {
            if (args.where.type && row.type !== args.where.type) {
              return false;
            }
            if (args.where.userId && row.userId !== args.where.userId) {
              return false;
            }
            if (typeof args.where.id === "string" && row.id !== args.where.id) {
              return false;
            }
            if (
              typeof args.where.id === "object" &&
              args.where.id !== null &&
              row.id === args.where.id.not
            ) {
              return false;
            }
            if (
              args.where.linkedTransactionId &&
              row.linkedTransactionId !== args.where.linkedTransactionId
            ) {
              return false;
            }
            return true;
          });
          return Promise.resolve(found ?? null);
        },
      },
    } as unknown as AppPrismaClient;

    // Patungan split: DEBT -> RECEIVABLE via shared parent linkedTransactionId
    const pairedRec = await findPairedPartnerTransaction(
      mockPrisma,
      records[2]
    );
    expect(pairedRec?.id).toBe("tx_rec_split");

    // Patungan split: RECEIVABLE -> DEBT via shared parent linkedTransactionId
    const pairedDebt = await findPairedPartnerTransaction(
      mockPrisma,
      records[1]
    );
    expect(pairedDebt?.id).toBe("tx_debt_split");

    // Direct partner loan: DEBT <-> RECEIVABLE via mutual linkedTransactionId
    const pairedDirectRec = await findPairedPartnerTransaction(
      mockPrisma,
      records[4]
    );
    expect(pairedDirectRec?.id).toBe("tx_rec_direct");
  });
});
