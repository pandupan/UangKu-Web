"use client";

import { Mail } from "lucide-react";
import { useState } from "react";
import { useUangkuShell } from "@/components/uangku/shell-context";
import { useStoredFlag } from "@/components/uangku/use-stored-flag";
import { getCurrentMonthKey } from "@/lib/dates";

const SEND_ERROR = "Email belum terkirim. Coba lagi nanti.";

type SendState = "idle" | "sending" | "sent" | { error: string };

/** Pengingat verifikasi email. Setelah ditutup, muncul lagi bulan depan. */
export function VerifyEmail() {
  const { user } = useUangkuShell();
  const [dismissed, setDismissed] = useStoredFlag(
    `uangku:nanti-verifikasi:${user?.id}:${getCurrentMonthKey()}`
  );
  const [state, setState] = useState<SendState>("idle");
  if (user?.emailVerified !== false || dismissed) {
    return null;
  }
  const { email } = user;

  async function send() {
    setState("sending");
    try {
      const { authClient } = await import("@/lib/auth-client");
      const { error } = await authClient.sendVerificationEmail({
        email,
        callbackURL: "/dashboard",
      });
      setState(error ? { error: error.message ?? SEND_ERROR } : "sent");
    } catch {
      setState({ error: SEND_ERROR });
    }
  }

  return (
    <section
      aria-label="Verifikasi email"
      className="bg-plum flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[20px] px-4 py-2"
      data-testid="dashboard-verify-email-banner"
    >
      <Mail aria-hidden="true" className="text-kuning h-5 w-5 shrink-0" />
      <p
        className="text-cream min-w-48 flex-1 text-sm break-words"
        role="status"
      >
        {state === "sent"
          ? `Tautan sudah dikirim ke ${email}. Cek juga folder spam.`
          : "Verifikasi emailmu supaya rekap dan pemulihan akun aktif."}
        {typeof state === "object" ? (
          <span className="text-coral block">{state.error}</span>
        ) : null}
      </p>
      <div className="flex gap-5">
        {state === "sent" ? null : (
          <button
            className="text-link"
            data-testid="dashboard-resend-verification-btn"
            disabled={state === "sending"}
            onClick={() => void send()}
            type="button"
          >
            {state === "sending" ? "Mengirim..." : "Kirim email"}
          </button>
        )}
        <button
          className="text-link text-cream"
          data-testid="dashboard-dismiss-verification-btn"
          onClick={() => setDismissed(true)}
          type="button"
        >
          {state === "sent" ? "Tutup" : "Nanti"}
        </button>
      </div>
    </section>
  );
}
