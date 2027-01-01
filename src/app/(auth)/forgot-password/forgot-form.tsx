"use client";

import { useState } from "react";
import { postAuth } from "../auth-api";
import { AuthForm, EMAIL_FIELD } from "../auth-form";

const FIELDS = [EMAIL_FIELD];

export function ForgotForm() {
  const [sentTo, setSentTo] = useState<string | null>(null);

  if (sentTo) {
    return (
      <div className="space-y-5" data-testid="forgot-success" role="status">
        <p className="bg-mint text-ink rounded-2xl px-4 py-3 font-semibold break-words">
          Kalau {sentTo} terdaftar, tautannya sudah kami kirim. Cek kotak masuk
          dan folder spam ya.
        </p>
        <a className="btn btn-primary w-full" href="/login">
          Kembali ke halaman masuk
        </a>
        <button
          className="btn w-full"
          data-testid="forgot-again"
          onClick={() => setSentTo(null)}
          type="button"
        >
          Kirim ke email lain
        </button>
      </div>
    );
  }

  return (
    <AuthForm
      fields={FIELDS}
      id="forgot"
      onSubmit={async ({ email = "" }) => {
        const { problem } = await postAuth("request-password-reset", {
          email,
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (!problem) {
          setSentTo(email);
        }
        return problem;
      }}
      submitLabel="Kirim tautan"
    />
  );
}
