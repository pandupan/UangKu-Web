import { describe, expect, test } from "bun:test";
import { ZodError, z } from "zod";
import {
  ApiError,
  applyWalletDeltasInD1,
  buildCoupleLeaveStatements,
  buildExportCsv,
  buildExportJsonPayload,
  calculateRecordReversalDeltas,
  computeFriendBalances,
  dispatchScheduledRecaps,
  escapeCsvCell,
  findPairedPartnerTransaction,
  formatNetDebtText,
  getCurrentMonthWIB,
  handleApiError,
  isAcceptedFriendship,
  normalizeUploadFolder,
  parseExportQuery,
  parseMonthRange,
  parseTransactionDate,
  resolveRecapWindow,
  serializeTransaction,
  toTransactionUndoSnapshot,
  withTimingJson,
} from "../api-helpers";
import {
  createCategorySchema,
  createCoupleSpaceSchema,
  createRecurringSchema,
  createTransactionsPayloadSchema,
  createWalletSchema,
  friendActionSchema,
  friendRequestSchema,
  joinCoupleSpaceSchema,
  restoreTransactionSchema,
  sendRecapSchema,
  settleTransactionSchema,
  updateProfileSchema,
  updateRecurringSchema,
  upsertBudgetSchema,
} from "../api-types";
import {
  buildPasswordResetEmail,
  buildRecapEmail,
  buildVerificationEmail,
  buildWelcomeEmail,
  isNonDeliverableTestEmail,
  sendEmail,
} from "../email";
import { ServerTiming } from "../perf";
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
    expect(
      updateProfileSchema.parse({
        emailWeeklyRecap: false,
        emailMonthlyRecap: true,
      })
    ).toEqual({
      emailWeeklyRecap: false,
      emailMonthlyRecap: true,
    });
    expect(sendRecapSchema.parse({ period: "weekly" })).toEqual({
      period: "weekly",
    });

    const investWallet = createWalletSchema.parse({
      name: "Bibit Reksadana",
      type: "INVESTMENT",
      balance: 2_500_000,
      icon: "img:wallets/user_1234567890/550e8400-e29b-41d4-a716-446655440000.png",
    });
    expect(investWallet.type).toBe("INVESTMENT");
    expect(investWallet.icon?.startsWith("img:wallets/")).toBe(true);

    const eachPaysTx = createTransactionsPayloadSchema.parse({
      type: "EXPENSE",
      amount: 100_000,
      description: "Jajan berdua",
      walletId: "w_a",
      partnerWalletId: "w_b",
      splitMode: "EACH_PAYS",
      payerShareAmount: 50_000,
      partnerShareAmount: 50_000,
      isCoupleShared: true,
    });
    expect("items" in eachPaysTx).toBe(false);
  });
});

describe("API Helper Functions", () => {
  test("normalizes singular and plural upload folders cleanly", () => {
    expect(normalizeUploadFolder("receipt")).toBe("receipts");
    expect(normalizeUploadFolder("receipts")).toBe("receipts");
    expect(normalizeUploadFolder("settlement")).toBe("settlements");
    expect(normalizeUploadFolder("avatar")).toBe("avatars");
    expect(normalizeUploadFolder("wallet")).toBe("wallets");
    expect(normalizeUploadFolder("wallets")).toBe("wallets");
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

  test("parses YYYY-MM-DD dates at noon UTC to prevent timezone day shifts and defaults empty input to WIB noon", () => {
    const parsed = parseTransactionDate("2026-12-26");
    expect(parsed.toISOString()).toBe("2026-12-26T12:00:00.000Z");
    const defaultParsed = parseTransactionDate(undefined);
    expect(defaultParsed.toISOString().endsWith("T12:00:00.000Z")).toBe(true);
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

describe("Data Export Formatting (CSV & JSON)", () => {
  test("parses month, range, and all export queries and rejects invalid params", () => {
    const monthQ = parseExportQuery(
      new URL(
        "http://localhost/api/export?scope=month&month=2026-12&format=csv"
      )
    );
    expect(monthQ.scope).toBe("month");
    expect(monthQ.format).toBe("csv");
    expect(monthQ.label).toBe("2026-12");

    const rangeQ = parseExportQuery(
      new URL(
        "http://localhost/api/export?scope=range&startDate=2026-12-01&endDate=2026-12-15&format=json"
      )
    );
    expect(rangeQ.scope).toBe("range");
    expect(rangeQ.format).toBe("json");
    expect(rangeQ.label).toBe("2026-12-01-sd-2026-12-15");
    expect(rangeQ.end?.toISOString()).toBe("2026-12-16T00:00:00.000Z");

    const allQ = parseExportQuery(
      new URL("http://localhost/api/export?scope=all&format=csv")
    );
    expect(allQ.label).toBe("semua");
    expect(allQ.start).toBeNull();

    expect(() =>
      parseExportQuery(
        new URL(
          "http://localhost/api/export?scope=range&startDate=2026-12-20&endDate=2026-12-10"
        )
      )
    ).toThrow(ApiError);
  });

  test("escapes CSV cells and builds UTF-8 BOM CSV and structured JSON", () => {
    expect(escapeCsvCell('Bakso, "Enak"')).toBe('"Bakso, ""Enak"""');

    const sampleTxs = [
      {
        id: "tx_1",
        userId: "user_a",
        type: "EXPENSE" as const,
        amount: 100_000,
        description: 'Jajan, "berdua" di mall',
        date: new Date("2026-12-26T12:00:00.000Z"),
        category: { name: "Makan & Minum" },
        wallet: { name: "GoPay" },
        partnerWallet: { name: "BCA Siti" },
        isCoupleShared: true,
        splitMode: "EACH_PAYS" as const,
        payerShareAmount: 50_000,
        partnerShareAmount: 50_000,
        counterpartyName: "Siti",
        counterpartyUserId: "user_b",
        debtStatus: null,
      },
      {
        id: "tx_2",
        userId: "user_a",
        type: "INCOME" as const,
        amount: 5_000_000,
        description: "Gaji bulanan",
        date: new Date("2026-12-25T12:00:00.000Z"),
        category: { name: "Gaji" },
        wallet: { name: "BCA" },
        isCoupleShared: false,
        splitMode: null,
        debtStatus: null,
      },
    ];

    const csv = buildExportCsv(sampleTxs);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain(
      "Tanggal,Jenis,Deskripsi,Kategori,Dompet,Dompet Tujuan,Nominal (Rp),Mode Pasangan,Pihak,Status Hutang/Piutang"
    );
    expect(csv).toContain('"Jajan, ""berdua"" di mall"');
    expect(csv).toContain("Bayar Masing-Masing");
    expect(csv).toContain("BCA Siti");

    const jsonPayload = buildExportJsonPayload({
      scope: "month",
      label: "2026-12",
      month: "2026-12",
      startDate: null,
      endDate: null,
      transactions: sampleTxs,
      userId: "user_a",
      exportedAt: "2026-12-27T00:00:00.000Z",
    });

    expect(jsonPayload.summary).toEqual({
      totalIncome: 5_000_000,
      totalExpense: 50_000,
      netCashflow: 4_950_000,
      count: 2,
    });
    expect(jsonPayload.transactions).toHaveLength(2);
  });
});

describe("Email Templates & Provider Routing", () => {
  test("email templates render warm Indonesian copy with zero em dashes and safe HTML escaping", () => {
    const verify = buildVerificationEmail({
      name: "Andi <script>",
      url: "https://uangku.app/verify?token=abc",
    });
    const welcome = buildWelcomeEmail({
      name: "Andi",
      appUrl: "https://uangku.app/dashboard",
    });
    const reset = buildPasswordResetEmail({
      name: "Andi",
      url: "https://uangku.app/reset-password?token=xyz",
    });
    const recap = buildRecapEmail({
      name: "Andi",
      periodLabel: "Rekap Mingguan (21 Des - 27 Des 2026)",
      totalIncome: 5_000_000,
      totalExpense: 1_250_000,
      netCashflow: 3_750_000,
      topCategories: [
        { name: "Makan & Minum", amount: 750_000, percentage: 60 },
        { name: "Transportasi", amount: 500_000, percentage: 40 },
      ],
      coupleSummary: {
        spaceName: "Ruang Kita",
        totalSharedBalance: 1_900_000,
        totalSharedExpense: 200_000,
        netDebtText: "Sudah impas!",
      },
      appUrl: "https://uangku.app/dashboard",
    });

    for (const msg of [verify, welcome, reset, recap]) {
      expect(msg.subject).not.toContain("—");
      expect(msg.html).not.toContain("—");
      expect(msg.text).not.toContain("—");
    }

    expect(verify.html).toContain("Andi &lt;script&gt;");
    expect(verify.html).not.toContain("<script>");
    expect(recap.html).toContain("Rp 5.000.000");
    expect(recap.html).toContain("Ruang Kita");
    expect(recap.text).toContain("Makan & Minum: Rp 750.000 (60%)");
  });

  test("isNonDeliverableTestEmail detects RFC 2606 reserved domains without false positives", () => {
    expect(isNonDeliverableTestEmail("andi@uangku.test")).toBe(true);
    expect(isNonDeliverableTestEmail(" Sari@UangKU.TEST ")).toBe(true);
    expect(isNonDeliverableTestEmail("qa@sub.test.")).toBe(true);
    expect(isNonDeliverableTestEmail("user@foo.example")).toBe(true);
    expect(isNonDeliverableTestEmail("user@foo.invalid")).toBe(true);
    expect(isNonDeliverableTestEmail("user@app.localhost")).toBe(true);
    expect(isNonDeliverableTestEmail("user@example.com")).toBe(true);
    expect(isNonDeliverableTestEmail("user@mail.example.org")).toBe(true);
    expect(isNonDeliverableTestEmail("user@example.net")).toBe(true);

    expect(isNonDeliverableTestEmail("andi@uangku.id")).toBe(false);
    expect(isNonDeliverableTestEmail("budi@gmail.com")).toBe(false);
    expect(isNonDeliverableTestEmail("halo@myexample.com")).toBe(false);
    expect(isNonDeliverableTestEmail("admin@contest.id")).toBe(false);
    expect(isNonDeliverableTestEmail("")).toBe(false);
    expect(isNonDeliverableTestEmail("not-an-email")).toBe(false);
    expect(isNonDeliverableTestEmail("andi@")).toBe(false);
  });

  test("sendEmail skips reserved test domains before calling any provider", async () => {
    let fetchCalls = 0;
    let cfCalls = 0;
    const spyFetch = (() => {
      fetchCalls += 1;
      return Promise.resolve(new Response("{}", { status: 200 }));
    }) as unknown as typeof fetch;

    const testResult = await sendEmail(
      {
        EMAIL: {
          send: () => {
            cfCalls += 1;
            return Promise.resolve({ messageId: "should_not_send" });
          },
        },
        EMAIL_FROM: "UangKU <halo@uangku.id>",
        RESEND_API_KEY: "re_test_key",
      },
      {
        to: "andi@uangku.test",
        subject: "Verifikasi",
        html: "<p>Halo</p>",
        text: "Halo",
      },
      spyFetch
    );

    expect(testResult).toEqual({
      ok: false,
      skipped: true,
      provider: "none",
      code: "RESERVED_TEST_DOMAIN",
      error:
        "Alamat email contoh/uji coba tidak dapat menerima email sungguhan.",
    });
    expect(fetchCalls).toBe(0);
    expect(cfCalls).toBe(0);

    const exampleResult = await sendEmail(
      { RESEND_API_KEY: "re_test_key" },
      {
        to: "user@example.com",
        subject: "Tes",
        html: "<p>Halo</p>",
        text: "Halo",
      },
      spyFetch
    );
    expect(exampleResult.code).toBe("RESERVED_TEST_DOMAIN");
    expect(exampleResult.skipped).toBe(true);
    expect(fetchCalls).toBe(0);
  });

  test("sendEmail routes to Cloudflare Email when verified domain + binding exist, else Resend with graceful sandbox handling", async () => {
    const cfMessages: unknown[] = [];
    const cfResult = await sendEmail(
      {
        EMAIL: {
          send: (message) => {
            cfMessages.push(message);
            return Promise.resolve({ messageId: "cf_msg_1" });
          },
        },
        EMAIL_FROM: "UangKU <halo@uangku.id>",
      },
      {
        to: "andi@uangku.id",
        subject: "Tes",
        html: "<p>Halo</p>",
        text: "Halo",
      }
    );
    expect(cfResult).toEqual({
      ok: true,
      provider: "cloudflare",
      id: "cf_msg_1",
    });
    expect(cfMessages).toHaveLength(1);

    const resendOkFetch = (() =>
      Promise.resolve(
        new Response(JSON.stringify({ id: "re_123" }), { status: 200 })
      )) as unknown as typeof fetch;

    const resendOk = await sendEmail(
      {
        RESEND_API_KEY: "re_test_key",
        EMAIL_FROM: "UangKU <onboarding@resend.dev>",
      },
      {
        to: "andi@uangku.id",
        subject: "Tes",
        html: "<p>Halo</p>",
        text: "Halo",
      },
      resendOkFetch
    );
    expect(resendOk).toEqual({ ok: true, provider: "resend", id: "re_123" });

    const resendSandboxFetch = (() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            message:
              "Testing domain restriction: The resend.dev domain is for testing and can only send to your own email address.",
          }),
          { status: 403 }
        )
      )) as unknown as typeof fetch;

    const resendSandbox = await sendEmail(
      {
        RESEND_API_KEY: "re_test_key",
      },
      {
        to: "other@uangku.id",
        subject: "Tes",
        html: "<p>Halo</p>",
        text: "Halo",
      },
      resendSandboxFetch
    );
    expect(resendSandbox).toEqual({
      ok: false,
      provider: "resend",
      code: "RESEND_DOMAIN_RESTRICTED",
      error:
        "Mode uji coba email saat ini hanya dapat mengirim ke alamat email pemilik akun. Verifikasi domain sendiri untuk mengirim ke semua pengguna.",
    });
    expect(resendSandbox.error).not.toContain("—");

    const resendServerErrorFetch = (() =>
      Promise.resolve(
        new Response(JSON.stringify({ message: "Internal error" }), {
          status: 500,
        })
      )) as unknown as typeof fetch;

    const resendServerError = await sendEmail(
      { RESEND_API_KEY: "re_test_key" },
      {
        to: "other@uangku.id",
        subject: "Tes",
        html: "<p>Halo</p>",
        text: "Halo",
      },
      resendServerErrorFetch
    );
    expect(resendServerError).toEqual({
      ok: false,
      provider: "resend",
      code: "SEND_FAILED",
      error: "Gagal mengirim email melalui penyedia email. Silakan coba lagi.",
    });

    const noopRes = await sendEmail(
      {},
      {
        to: "andi@uangku.id",
        subject: "Tes",
        html: "<p>Halo</p>",
        text: "Halo",
      }
    );
    expect(noopRes.ok).toBe(false);
    expect(noopRes.provider).toBe("noop");
    expect(noopRes.code).toBe("MISSING_CONFIG");
  });

  test("resolveRecapWindow and dispatchScheduledRecaps compute Indonesian labels and dispatch opted-in users", async () => {
    const fixedNow = new Date("2026-12-27T12:00:00.000Z");
    const weekly = resolveRecapWindow("weekly", fixedNow);
    const monthly = resolveRecapWindow("monthly", fixedNow);

    expect(weekly.periodLabel).toBe(
      "Rekap Mingguan (21 Des 2026 - 27 Des 2026)"
    );
    expect(weekly.periodLabel).not.toContain("—");
    expect(monthly.periodLabel).toBe("Rekap Bulanan (Desember 2026)");

    const sentEmails: unknown[] = [];
    const mockPrisma = {
      user: {
        findMany: () => Promise.resolve([{ id: "u_1" }]),
        findUnique: () =>
          Promise.resolve({
            id: "u_1",
            name: "Andi",
            email: "andi@uangku.id",
            image: null,
            emailVerified: true,
            emailWeeklyRecap: true,
            emailMonthlyRecap: true,
          }),
      },
      transaction: {
        findMany: () =>
          Promise.resolve([
            {
              userId: "u_1",
              type: "INCOME",
              amount: 3_000_000,
              splitMode: null,
              payerShareAmount: null,
              partnerShareAmount: null,
              counterpartyUserId: null,
              category: { name: "Gaji" },
            },
            {
              userId: "u_1",
              type: "EXPENSE",
              amount: 250_000,
              splitMode: "NONE",
              payerShareAmount: null,
              partnerShareAmount: null,
              counterpartyUserId: null,
              category: { name: "Makan & Minum" },
            },
          ]),
      },
      coupleMember: {
        findFirst: () => Promise.resolve(null),
      },
    } as unknown as AppPrismaClient;

    const dispatchResult = await dispatchScheduledRecaps({
      prisma: mockPrisma,
      runtimeEnv: {
        EMAIL: {
          send: (msg) => {
            sentEmails.push(msg);
            return Promise.resolve({ messageId: "cron_1" });
          },
        },
        EMAIL_FROM: "UangKU <halo@uangku.id>",
      },
      period: "weekly",
      appOrigin: "https://uangku.id/",
      now: fixedNow,
    });

    expect(dispatchResult).toEqual({
      period: "weekly",
      totalEligible: 1,
      sentCount: 1,
      skippedCount: 0,
      failedCount: 0,
    });
    expect(sentEmails).toHaveLength(1);
  });

  test("dispatchScheduledRecaps skips empty periods and reserved test emails", async () => {
    const fixedNow = new Date("2026-12-27T12:00:00.000Z");
    const sentEmails: unknown[] = [];

    const mockPrisma = {
      user: {
        findMany: () => Promise.resolve([{ id: "u_empty" }, { id: "u_test" }]),
        findUnique: (args: { where: { id: string } }) => {
          if (args.where.id === "u_test") {
            return Promise.resolve({
              id: "u_test",
              name: "Andi Test",
              email: "andi@uangku.test",
              image: null,
              emailVerified: false,
              emailWeeklyRecap: true,
              emailMonthlyRecap: true,
            });
          }
          return Promise.resolve({
            id: "u_empty",
            name: "Budi Kosong",
            email: "budi@uangku.id",
            image: null,
            emailVerified: true,
            emailWeeklyRecap: true,
            emailMonthlyRecap: true,
          });
        },
      },
      transaction: {
        findMany: (args: { where: { AND?: unknown[] } }) => {
          if (args.where.AND) {
            return Promise.resolve([]);
          }
          return Promise.resolve([]);
        },
      },
      coupleMember: {
        findFirst: () => Promise.resolve(null),
      },
    } as unknown as AppPrismaClient;

    // Give u_test a transaction so it exercises the reserved-domain skip path too
    let lookupCount = 0;
    const mixedPrisma = {
      ...mockPrisma,
      transaction: {
        findMany: () => {
          lookupCount += 1;
          if (lookupCount === 1) {
            return Promise.resolve([]);
          }
          return Promise.resolve([
            {
              userId: "u_test",
              type: "EXPENSE",
              amount: 50_000,
              splitMode: "NONE",
              payerShareAmount: null,
              partnerShareAmount: null,
              counterpartyUserId: null,
              category: { name: "Makan & Minum" },
            },
          ]);
        },
      },
    } as unknown as AppPrismaClient;

    const dispatchResult = await dispatchScheduledRecaps({
      prisma: mixedPrisma,
      runtimeEnv: {
        EMAIL: {
          send: (msg) => {
            sentEmails.push(msg);
            return Promise.resolve({ messageId: "should_not_send" });
          },
        },
        EMAIL_FROM: "UangKU <halo@uangku.id>",
      },
      period: "weekly",
      appOrigin: "https://uangku.id",
      now: fixedNow,
    });

    expect(dispatchResult).toEqual({
      period: "weekly",
      totalEligible: 2,
      sentCount: 0,
      skippedCount: 2,
      failedCount: 0,
    });
    expect(sentEmails).toHaveLength(0);
  });
});

describe("Friends, Couple Leave Batch, and Server-Timing (v3)", () => {
  test("validates friendRequestSchema and friendActionSchema cleanly", () => {
    expect(friendRequestSchema.parse({ friendCode: " abcd2345 " })).toEqual({
      friendCode: "abcd2345",
    });
    expect(() => friendRequestSchema.parse({ friendCode: "AB12" })).toThrow();
    expect(() =>
      friendRequestSchema.parse({ friendCode: "ABCDEFGHIJKLM" })
    ).toThrow();

    expect(friendActionSchema.parse({ action: "ACCEPT" })).toEqual({
      action: "ACCEPT",
    });
    expect(friendActionSchema.parse({ action: "REJECT" })).toEqual({
      action: "REJECT",
    });
    expect(() => friendActionSchema.parse({ action: "IGNORE" })).toThrow();
  });

  test("computeFriendBalances aggregates debt/receivable netBalance per friend", () => {
    const balances = computeFriendBalances(
      [
        { type: "RECEIVABLE", amount: 150_000, counterpartyUserId: "f_1" },
        { type: "DEBT", amount: 50_000, counterpartyUserId: "f_1" },
        { type: "DEBT", amount: 80_000, counterpartyUserId: "f_2" },
        { type: "RECEIVABLE", amount: 999_000, counterpartyUserId: "stranger" },
        { type: "RECEIVABLE", amount: 10_000, counterpartyUserId: null },
      ],
      ["f_1", "f_2", "f_3"]
    );

    expect(balances.get("f_1")).toEqual({
      receivableTotal: 150_000,
      debtTotal: 50_000,
      netBalance: 100_000,
    });
    expect(balances.get("f_2")).toEqual({
      receivableTotal: 0,
      debtTotal: 80_000,
      netBalance: -80_000,
    });
    expect(balances.get("f_3")).toEqual({
      receivableTotal: 0,
      debtTotal: 0,
      netBalance: 0,
    });
    expect(balances.has("stranger")).toBe(false);
  });

  test("applyWalletDeltasInD1 executes merged deltas in one atomic D1 batch call", async () => {
    const prepared: Array<{ params: unknown[]; sql: string }> = [];
    let batchCalls = 0;

    const mockDb = {
      prepare: (sql: string) => ({
        bind: (...params: unknown[]) => {
          const stmt = { sql, params };
          prepared.push(stmt);
          return stmt;
        },
      }),
      batch: (statements: unknown[]) => {
        batchCalls += 1;
        return Promise.resolve(statements.map(() => ({ success: true })));
      },
    } as unknown as D1Database;

    const applied = await applyWalletDeltasInD1(mockDb, [
      { walletId: "w_a", delta: -75_000 },
      { walletId: "w_a", delta: 25_000 },
      { walletId: "w_b", delta: 40_000 },
      { walletId: "w_c", delta: 10_000 },
      { walletId: "w_c", delta: -10_000 },
    ]);

    expect(applied).toEqual([
      { walletId: "w_a", delta: -50_000 },
      { walletId: "w_b", delta: 40_000 },
    ]);
    expect(batchCalls).toBe(1);
    expect(prepared).toHaveLength(2);
    expect(prepared[0]?.sql).toContain('UPDATE "Wallet"');
  });

  test("buildCoupleLeaveStatements produces clean-unlink atomic batch with zero archive", () => {
    const statements: Array<{ params: unknown[]; sql: string }> = [];
    const mockDb = {
      prepare: (sql: string) => ({
        bind: (...params: unknown[]) => {
          const stmt = { sql, params };
          statements.push(stmt);
          return stmt;
        },
      }),
    } as unknown as D1Database;

    const built = buildCoupleLeaveStatements(mockDb, {
      spaceId: "cs_1",
      memberIds: ["u_a", "u_b"],
      nowIso: "2026-12-28T06:00:00.000+00:00",
    });

    expect(built).toHaveLength(7);
    expect(statements[0]?.sql).toContain(`"type" = 'CASH'`);
    expect(statements[0]?.sql).toContain(`"coupleSpaceId" = NULL`);
    expect(statements[2]?.sql).toContain(`"userId" IN (?, ?)`);
    expect(statements[3]?.sql).toContain(`"counterpartyUserId" = NULL`);
    expect(statements[3]?.sql).toContain("PENDING_CONFIRMATION");
    expect(statements[3]?.sql).toContain(`'UNPAID'`);
    expect(statements[5]?.sql).toContain('DELETE FROM "CoupleMember"');
    expect(statements[6]?.sql).toContain('DELETE FROM "CoupleSpace"');
  });

  test("withTimingJson attaches Server-Timing and private no-store Cache-Control headers", async () => {
    const timing = new ServerTiming();
    timing.record("auth", 1.2);
    timing.record("db", 8.4);

    const res = withTimingJson({ ok: true }, timing, { status: 201 });
    expect(res.status).toBe(201);
    expect(res.headers.get("Server-Timing")).toBe("auth;dur=1.2, db;dur=8.4");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ ok: true });
  });
});

describe("Recurring, Undo Restore, and Two-Way Friend Settlement (v4)", () => {
  test("validates createRecurringSchema and updateRecurringSchema", () => {
    const monthly = createRecurringSchema.parse({
      type: "INCOME",
      amount: 7_500_000,
      description: "Gaji bulanan",
      walletId: "w_bca",
      categoryId: "cat_gaji",
      frequency: "MONTHLY",
      dayOfMonth: 25,
      startDate: "2026-12-25",
    });
    expect(monthly.frequency).toBe("MONTHLY");
    expect(monthly.dayOfMonth).toBe(25);

    const transfer = createRecurringSchema.parse({
      type: "TRANSFER",
      amount: 500_000,
      description: "Tabungan rutin",
      walletId: "w_bca",
      targetWalletId: "w_bibit",
      frequency: "WEEKLY",
      dayOfWeek: 1,
    });
    expect(transfer.targetWalletId).toBe("w_bibit");

    expect(() =>
      createRecurringSchema.parse({
        type: "TRANSFER",
        amount: 500_000,
        description: "Missing target",
        walletId: "w_bca",
        frequency: "DAILY",
      })
    ).toThrow();

    expect(() =>
      createRecurringSchema.parse({
        type: "TRANSFER",
        amount: 500_000,
        description: "Same wallet",
        walletId: "w_bca",
        targetWalletId: "w_bca",
        frequency: "DAILY",
      })
    ).toThrow();

    expect(() =>
      createRecurringSchema.parse({
        type: "EXPENSE",
        amount: 1000.5,
        description: "Non integer",
        walletId: "w_bca",
        frequency: "DAILY",
      })
    ).toThrow();

    expect(() =>
      createRecurringSchema.parse({
        type: "EXPENSE",
        amount: 50_000,
        description: "Bad day",
        walletId: "w_bca",
        frequency: "MONTHLY",
        dayOfMonth: 32,
      })
    ).toThrow();

    expect(() => updateRecurringSchema.parse({})).toThrow();
    expect(updateRecurringSchema.parse({ isActive: false })).toEqual({
      isActive: false,
    });
  });

  test("validates restoreTransactionSchema bounds and snapshot fields", () => {
    const validRow = {
      id: "tx_1",
      userId: "user_a",
      walletId: "w_a",
      targetWalletId: null,
      partnerWalletId: null,
      categoryId: "cat_1",
      coupleSpaceId: null,
      type: "EXPENSE" as const,
      amount: 45_000,
      description: "Makan siang",
      date: "2026-12-28T12:00:00.000Z",
      receiptKey: null,
      isCoupleShared: false,
      splitMode: "NONE" as const,
      payerShareAmount: null,
      partnerShareAmount: null,
      counterpartyName: null,
      counterpartyUserId: null,
      debtStatus: null,
      linkedTransactionId: null,
      settlementWalletId: null,
      settlementProofKey: null,
      settledAt: null,
    };

    const parsed = restoreTransactionSchema.parse({ snapshot: [validRow] });
    expect(parsed.snapshot).toHaveLength(1);
    expect(parsed.snapshot[0]?.id).toBe("tx_1");

    expect(() => restoreTransactionSchema.parse({ snapshot: [] })).toThrow();
    expect(() =>
      restoreTransactionSchema.parse({
        snapshot: Array.from({ length: 11 }, (_, idx) => ({
          ...validRow,
          id: `tx_${idx}`,
        })),
      })
    ).toThrow();
  });

  test("isAcceptedFriendship matches accepted friendships in either direction", async () => {
    let dbCalls = 0;
    const mockPrisma = {
      friendship: {
        findFirst: (args: {
          where: {
            OR: Array<{ friendUserId: string; userId: string }>;
            status: string;
          };
        }) => {
          dbCalls += 1;
          expect(args.where.status).toBe("ACCEPTED");
          const match = args.where.OR.some(
            (clause) =>
              (clause.userId === "u_a" && clause.friendUserId === "u_b") ||
              (clause.userId === "u_b" && clause.friendUserId === "u_a")
          );
          return Promise.resolve(match ? { id: "fr_1" } : null);
        },
      },
    } as unknown as AppPrismaClient;

    expect(await isAcceptedFriendship(mockPrisma, "u_a", "u_a")).toBe(false);
    expect(dbCalls).toBe(0);
    expect(await isAcceptedFriendship(mockPrisma, "u_a", "u_b")).toBe(true);
    expect(await isAcceptedFriendship(mockPrisma, "u_b", "u_a")).toBe(true);
    expect(await isAcceptedFriendship(mockPrisma, "u_a", "u_c")).toBe(false);
  });

  test("findPairedPartnerTransaction resolves accepted Friend pairs with coupleSpaceId null", async () => {
    const records = [
      {
        id: "tx_friend_rec",
        type: "RECEIVABLE",
        userId: "user_a",
        counterpartyUserId: "user_b",
        coupleSpaceId: null,
        linkedTransactionId: "tx_friend_debt",
      },
      {
        id: "tx_friend_debt",
        type: "DEBT",
        userId: "user_b",
        counterpartyUserId: "user_a",
        coupleSpaceId: null,
        linkedTransactionId: "tx_friend_rec",
      },
      {
        id: "tx_friend_oneway_parent",
        type: "DEBT",
        userId: "user_a",
        counterpartyUserId: "user_b",
        coupleSpaceId: null,
        linkedTransactionId: null,
      },
      {
        id: "tx_friend_oneway_child",
        type: "RECEIVABLE",
        userId: "user_b",
        counterpartyUserId: "user_a",
        coupleSpaceId: null,
        linkedTransactionId: "tx_friend_oneway_parent",
      },
      {
        id: "tx_detached",
        type: "DEBT",
        userId: "user_a",
        counterpartyUserId: null,
        coupleSpaceId: null,
        linkedTransactionId: null,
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

    // Mutual friend link with coupleSpaceId: null
    expect(
      (await findPairedPartnerTransaction(mockPrisma, records[1]))?.id
    ).toBe("tx_friend_rec");
    expect(
      (await findPairedPartnerTransaction(mockPrisma, records[0]))?.id
    ).toBe("tx_friend_debt");

    // One-way link (primary linkedTransactionId: null, counterpart points to primary.id)
    expect(
      (await findPairedPartnerTransaction(mockPrisma, records[2]))?.id
    ).toBe("tx_friend_oneway_child");

    // Detached row returns null cleanly
    expect(
      await findPairedPartnerTransaction(mockPrisma, records[4])
    ).toBeNull();
  });

  test("calculateRecordReversalDeltas and toTransactionUndoSnapshot preserve direct funded RECEIVABLE math", () => {
    const fundedFriendReceivable = {
      id: "tx_rec_1",
      userId: "user_a",
      walletId: "w_a",
      targetWalletId: null,
      partnerWalletId: null,
      categoryId: null,
      coupleSpaceId: null,
      type: "RECEIVABLE" as const,
      amount: 50_000,
      description: "Pinjam Budi",
      date: new Date("2026-12-28T12:00:00.000Z"),
      receiptKey: null,
      isCoupleShared: false,
      splitMode: null,
      payerShareAmount: null,
      partnerShareAmount: null,
      counterpartyName: "Budi",
      counterpartyUserId: "user_b",
      debtStatus: "SETTLED" as const,
      linkedTransactionId: "tx_debt_1",
      settlementWalletId: "w_a_in",
      settlementProofKey: null,
      settledAt: new Date("2026-12-28T14:00:00.000Z"),
    };

    const snapshot = toTransactionUndoSnapshot(fundedFriendReceivable);
    expect(snapshot.date).toBe("2026-12-28T12:00:00.000Z");
    expect(snapshot.settledAt).toBe("2026-12-28T14:00:00.000Z");

    // Deleting a settled direct funded RECEIVABLE must refund +50k to lender's source wallet
    // AND revert the +50k settlement deposit (-50k on settlementWalletId).
    expect(calculateRecordReversalDeltas(fundedFriendReceivable)).toEqual([
      { walletId: "w_a", delta: 50_000 },
      { walletId: "w_a_in", delta: -50_000 },
    ]);

    // Patungan/mirrored RECEIVABLE (walletId: null) still yields zero creation delta.
    expect(
      calculateRecordReversalDeltas({
        ...fundedFriendReceivable,
        walletId: null,
        debtStatus: "UNPAID",
        settlementWalletId: null,
      })
    ).toEqual([]);
  });
});
