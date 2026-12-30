"use client";

import { ArrowLeft, CheckCircle2, Mail } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { UangkuMascotSticker } from "@/components/uangku/stickers";
import { Spinner } from "@/components/ui/spinner";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setHydrated(true);
  }, []);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Masukkan alamat email yang kamu daftarkan di UangKU.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/request-password-reset", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: trimmedEmail,
          redirectTo: `${window.location.origin}/reset-password`,
        }),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          message?: string;
        } | null;
        setError(
          body?.message ||
            "Gagal mengirim tautan atur ulang. Periksa kembali alamat email dan coba lagi."
        );
        return;
      }

      setSubmitted(true);
    } catch {
      setError(
        "Tidak dapat terhubung saat ini. Periksa koneksi internet lalu coba lagi."
      );
    } finally {
      setSubmitting(false);
    }
  }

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
              Atur Ulang Kata Sandi
            </h1>
            <p className="mt-1.5 text-sm leading-[1.5] text-[#DDD7EB]">
              Masukkan email akunmu untuk menerima tautan pembuatan kata sandi
              baru.
            </p>
          </div>

          <div className="p-6">
            {submitted ? (
              <div
                className="space-y-5"
                data-testid="forgot-success"
                role="status"
              >
                <div className="rounded-2xl border-2 border-[#111111] bg-[#8AE8A8] p-4 text-[#111111]">
                  <div className="flex items-start gap-3">
                    <CheckCircle2
                      aria-hidden="true"
                      className="mt-0.5 h-5 w-5 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm leading-snug font-extrabold">
                        Jika email terdaftar, tautan atur ulang kata sandi sudah
                        dikirim ke kotak masukmu.
                      </p>
                      <p className="mt-1.5 text-xs leading-relaxed font-semibold text-[#1E2E24]">
                        Periksa kotak masuk atau folder spam, lalu buka tautan
                        untuk membuat kata sandi baru.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-2.5">
                  <Link
                    className="sticker-btn t-btn t-focus flex min-h-[46px] w-full items-center justify-center rounded-full bg-[#FFD54F] px-6 py-3 text-sm font-extrabold text-[#111111] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    href="/login"
                  >
                    Kembali ke Halaman Masuk
                  </Link>
                  <button
                    className="t-focus min-h-[40px] w-full rounded-full py-2 text-xs font-bold text-[#C8C3D6] hover:text-[#FFD54F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD54F]"
                    onClick={() => {
                      setSubmitted(false);
                      setError(null);
                    }}
                    type="button"
                  >
                    Kirim ke alamat email lain
                  </button>
                </div>
              </div>
            ) : (
              <form
                className="space-y-4"
                method="post"
                noValidate
                onSubmit={handleSubmit}
              >
                <div>
                  <label
                    className="mb-1.5 block text-xs font-bold text-[#FAF8F4]"
                    htmlFor="forgot-email"
                  >
                    Alamat Email
                  </label>
                  <div className="relative">
                    <Mail
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#524E5E]"
                    />
                    <input
                      aria-describedby={error ? "forgot-error-msg" : undefined}
                      aria-invalid={Boolean(error)}
                      autoComplete="email"
                      className="t-focus w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] py-2.5 pr-3.5 pl-10 text-base font-semibold text-[#111111] placeholder:text-[#6B6678] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD54F] sm:text-sm"
                      data-testid="forgot-email"
                      id="forgot-email"
                      name="email"
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nama@email.com"
                      required
                      type="email"
                      value={email}
                    />
                  </div>
                </div>

                {error ? (
                  <div
                    className="rounded-xl border-2 border-[#111111] bg-[#E85D26] px-3.5 py-2.5 text-xs leading-relaxed font-bold text-[#111111]"
                    data-testid="forgot-error"
                    id="forgot-error-msg"
                    role="alert"
                  >
                    {error}
                  </div>
                ) : null}

                <button
                  className="sticker-btn t-btn t-focus flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[#FFD54F] px-6 py-3 text-sm font-extrabold text-[#111111] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  data-testid="forgot-submit"
                  disabled={submitting || !hydrated}
                  type="submit"
                >
                  {submitting ? (
                    <Spinner size={16} />
                  ) : (
                    <span>Kirim Tautan Atur Ulang</span>
                  )}
                </button>

                <div className="pt-2 text-center">
                  <Link
                    className="t-focus inline-flex items-center gap-1.5 text-xs font-extrabold text-[#FFD54F] hover:text-[#8AE8A8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD54F]"
                    href="/login"
                  >
                    <ArrowLeft
                      aria-hidden="true"
                      className="h-3.5 w-3.5 shrink-0"
                    />
                    <span>Kembali ke halaman masuk</span>
                  </Link>
                </div>
              </form>
            )}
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
