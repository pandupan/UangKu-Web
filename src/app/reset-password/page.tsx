"use client";

import { AlertCircle, CheckCircle2, Eye, EyeOff, Lock } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { UangkuMascotSticker } from "@/components/uangku/stickers";
import { Spinner } from "@/components/ui/spinner";

function ResetPasswordContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";
  const urlError = searchParams.get("error")?.trim() ?? "";
  const isTokenInvalid = !token || urlError === "INVALID_TOKEN";

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [succeeded, setSucceeded] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setHydrated(true);
  }, []);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (newPassword.length < 8) {
      setError("Buat kata sandi baru minimal 8 karakter.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Konfirmasi kata sandi belum sama. Periksa kembali inputmu.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          newPassword,
          token,
        }),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          message?: string;
        } | null;
        setError(
          body?.message ||
            "Tautan atur ulang sudah tidak berlaku. Minta tautan baru lalu coba lagi."
        );
        return;
      }

      setSucceeded(true);
    } catch {
      setError(
        "Tidak dapat menyimpan kata sandi saat ini. Periksa koneksi lalu coba lagi."
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (succeeded) {
    return (
      <div className="space-y-5" data-testid="reset-success" role="status">
        <div className="rounded-2xl border-2 border-[#111111] bg-[#8AE8A8] p-4 text-[#111111]">
          <div className="flex items-start gap-3">
            <CheckCircle2
              aria-hidden="true"
              className="mt-0.5 h-5 w-5 shrink-0"
            />
            <div className="min-w-0">
              <p className="text-sm leading-snug font-extrabold">
                Kata sandi baru berhasil disimpan.
              </p>
              <p className="mt-1 text-xs leading-relaxed font-semibold text-[#1E2E24]">
                Sekarang kamu bisa masuk ke UangKU memakai kata sandi yang baru.
              </p>
            </div>
          </div>
        </div>

        <Link
          className="sticker-btn t-btn t-focus flex min-h-[46px] w-full items-center justify-center rounded-full bg-[#FFD54F] px-6 py-3 text-sm font-extrabold text-[#111111] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          href="/login"
        >
          Masuk ke UangKU
        </Link>
      </div>
    );
  }

  if (isTokenInvalid) {
    return (
      <div className="space-y-5" data-testid="reset-invalid-token" role="alert">
        <div className="rounded-2xl border-2 border-[#111111] bg-[#E85D26] p-4 text-[#111111]">
          <div className="flex items-start gap-3">
            <AlertCircle
              aria-hidden="true"
              className="mt-0.5 h-5 w-5 shrink-0"
            />
            <div className="min-w-0">
              <p className="text-sm leading-snug font-extrabold">
                Tautan atur ulang tidak valid atau sudah kedaluwarsa.
              </p>
              <p className="mt-1 text-xs leading-relaxed font-semibold text-[#111111]">
                Ajukan permintaan tautan baru agar kami bisa mengirim link atur
                ulang ke email kamu.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <Link
            className="sticker-btn t-btn t-focus flex min-h-[46px] w-full items-center justify-center rounded-full bg-[#FFD54F] px-6 py-3 text-sm font-extrabold text-[#111111] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            href="/forgot-password"
          >
            Minta Tautan Baru
          </Link>
          <Link
            className="t-focus flex min-h-[40px] w-full items-center justify-center rounded-full py-2 text-xs font-bold text-[#C8C3D6] hover:text-[#FFD54F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD54F]"
            href="/login"
          >
            Kembali ke halaman masuk
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form
      className="space-y-4"
      method="post"
      noValidate
      onSubmit={handleSubmit}
    >
      <div>
        <label
          className="mb-1.5 block text-xs font-bold text-[#FAF8F4]"
          htmlFor="reset-password"
        >
          Kata Sandi Baru
        </label>
        <div className="relative">
          <Lock
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#524E5E]"
          />
          <input
            aria-describedby={
              error
                ? "reset-password-hint reset-error-msg"
                : "reset-password-hint"
            }
            aria-invalid={Boolean(error)}
            autoComplete="new-password"
            className="t-focus w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] py-2.5 pr-11 pl-10 text-base font-semibold text-[#111111] placeholder:text-[#6B6678] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD54F] sm:text-sm"
            data-testid="reset-password"
            id="reset-password"
            minLength={8}
            name="newPassword"
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Minimal 8 karakter"
            required
            type={showNewPassword ? "text" : "password"}
            value={newPassword}
          />
          <button
            aria-label={
              showNewPassword
                ? "Sembunyikan kata sandi baru"
                : "Tampilkan kata sandi baru"
            }
            className="t-focus absolute top-1/2 right-1.5 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[#4A4656] hover:bg-[#111111]/10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#111111]"
            onClick={() => setShowNewPassword((prev) => !prev)}
            type="button"
          >
            {showNewPassword ? (
              <EyeOff aria-hidden="true" className="h-4 w-4" />
            ) : (
              <Eye aria-hidden="true" className="h-4 w-4" />
            )}
          </button>
        </div>
        <p className="mt-1.5 text-xs text-[#B8B3C5]" id="reset-password-hint">
          Gunakan minimal 8 karakter.
        </p>
      </div>

      <div>
        <label
          className="mb-1.5 block text-xs font-bold text-[#FAF8F4]"
          htmlFor="reset-confirm-password"
        >
          Ulangi Kata Sandi Baru
        </label>
        <div className="relative">
          <Lock
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#524E5E]"
          />
          <input
            aria-describedby={error ? "reset-error-msg" : undefined}
            aria-invalid={Boolean(error)}
            autoComplete="new-password"
            className="t-focus w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] py-2.5 pr-11 pl-10 text-base font-semibold text-[#111111] placeholder:text-[#6B6678] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD54F] sm:text-sm"
            data-testid="reset-confirm-password"
            id="reset-confirm-password"
            minLength={8}
            name="confirmPassword"
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Ketik ulang kata sandi baru"
            required
            type={showConfirmPassword ? "text" : "password"}
            value={confirmPassword}
          />
          <button
            aria-label={
              showConfirmPassword
                ? "Sembunyikan konfirmasi kata sandi"
                : "Tampilkan konfirmasi kata sandi"
            }
            className="t-focus absolute top-1/2 right-1.5 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[#4A4656] hover:bg-[#111111]/10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#111111]"
            onClick={() => setShowConfirmPassword((prev) => !prev)}
            type="button"
          >
            {showConfirmPassword ? (
              <EyeOff aria-hidden="true" className="h-4 w-4" />
            ) : (
              <Eye aria-hidden="true" className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {error ? (
        <div
          className="rounded-xl border-2 border-[#111111] bg-[#E85D26] px-3.5 py-2.5 text-xs leading-relaxed font-bold text-[#111111]"
          data-testid="reset-error"
          id="reset-error-msg"
          role="alert"
        >
          {error}
        </div>
      ) : null}

      <button
        className="sticker-btn t-btn t-focus flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[#8AE8A8] px-6 py-3 text-sm font-extrabold text-[#111111] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        data-testid="reset-submit"
        disabled={submitting || !hydrated}
        type="submit"
      >
        {submitting ? (
          <Spinner size={16} />
        ) : (
          <span>Simpan Kata Sandi Baru</span>
        )}
      </button>

      <p className="pt-1 text-center text-xs text-[#C8C3D6]">
        Tautan bermasalah?{" "}
        <Link
          className="t-focus font-extrabold text-[#FFD54F] underline decoration-2 underline-offset-4 hover:text-[#8AE8A8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD54F]"
          href="/forgot-password"
        >
          Minta tautan baru
        </Link>
      </p>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center p-4 sm:p-6">
      <header className="mb-6 flex justify-center">
        <Link
          className="sticker-card-sm t-focus inline-flex min-h-[44px] items-center gap-2.5 rounded-full bg-white px-5 py-2 text-[#111111] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD54F]"
          href="/"
        >
          <UangkuMascotSticker className="h-8 w-8 shrink-0" />
          <span className="font-display text-xl font-bold">UangKU</span>
        </Link>
      </header>

      <main className="w-full max-w-md">
        <div className="sticker-card-lg rounded-3xl bg-[#222226]">
          <div className="bg-plum-dots rounded-t-[21px] border-b-[2.5px] border-[#111111] px-6 py-6">
            <h1 className="font-display text-3xl leading-[1.15] font-bold text-balance text-white">
              Buat Kata Sandi Baru
            </h1>
            <p className="mt-1.5 text-sm leading-[1.5] text-[#DDD7EB]">
              Masukkan kata sandi baru untuk akun UangKU kamu.
            </p>
          </div>

          <div className="p-6">
            <Suspense
              fallback={
                <div className="flex items-center justify-center py-8 text-sm font-semibold text-[#C8C3D6]">
                  <Spinner className="mr-2" size={16} />
                  <span>Memeriksa tautan…</span>
                </div>
              }
            >
              <ResetPasswordContent />
            </Suspense>
          </div>
        </div>
      </main>

      <footer className="mt-6 text-center text-xs font-semibold text-[#B8B3C5]">
        <Link
          className="t-focus hover:text-[#FFD54F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD54F]"
          href="/"
        >
          Kembali ke halaman utama
        </Link>
      </footer>
    </div>
  );
}
