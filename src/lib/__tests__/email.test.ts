import { describe, expect, test } from "bun:test";
import {
  buildPasswordResetEmail,
  buildRecapEmail,
  buildVerificationEmail,
  buildWelcomeEmail,
  isNonDeliverableTestEmail,
  sendEmail,
} from "../email";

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
});
