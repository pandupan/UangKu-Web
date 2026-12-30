"use client";

import { Eye, EyeOff, Lock, Mail, User } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { UangkuMascotSticker } from "@/components/uangku/stickers";
import { Spinner } from "@/components/ui/spinner";
import { authClient, signUp, useSession } from "@/lib/auth-client";

function GoogleLogoSvg() {
  return (
    <svg aria-hidden="true" className="h-5 w-5 shrink-0" viewBox="0 0 24 24">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
    </svg>
  );
}

export default function RegisterPage() {
  const router = useRouter();
  const { data: session } = useSession();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (session?.user) {
      router.replace("/dashboard");
    }
  }, [session, router]);

  async function handleGoogleSignUp() {
    setError(null);
    setGoogleSubmitting(true);
    try {
      const result = await authClient.signIn.social({
        provider: "google",
        callbackURL: "/dashboard",
      });
      if (result?.error) {
        setError(
          result.error.message ||
            "Gagal mendaftar dengan Google. Periksa koneksi lalu coba lagi."
        );
        setGoogleSubmitting(false);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal mendaftar dengan Google. Silakan coba lagi."
      );
      setGoogleSubmitting(false);
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    if (!trimmedName) {
      setError("Masukkan nama lengkap kamu terlebih dahulu.");
      return;
    }
    if (!trimmedEmail) {
      setError("Masukkan alamat email yang aktif.");
      return;
    }
    if (password.length < 8) {
      setError("Buat kata sandi minimal 8 karakter.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await signUp.email({
        name: trimmedName,
        email: trimmedEmail,
        password,
      });

      if (result.error) {
        setError(
          result.error.message ||
            "Pendaftaran belum berhasil. Pastikan email belum terdaftar."
        );
        return;
      }

      router.replace("/dashboard");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Tidak dapat mendaftar saat ini. Periksa koneksi lalu coba lagi."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const isBusy = submitting || googleSubmitting;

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
              Buat Akun UangKU
            </h1>
            <p className="mt-1.5 text-sm leading-[1.5] text-[#DDD7EB]">
              Langsung disiapkan Dompet Tunai dan 11 kategori Bahasa Indonesia.
            </p>
          </div>

          <div className="p-6">
            <button
              className="sticker-btn t-btn t-focus flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-full bg-white px-5 py-2.5 text-sm font-extrabold text-[#111111] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD54F]"
              data-testid="register-google-btn"
              disabled={isBusy}
              onClick={handleGoogleSignUp}
              type="button"
            >
              {googleSubmitting ? (
                <Spinner size={16} />
              ) : (
                <>
                  <GoogleLogoSvg />
                  <span>Daftar dengan Google</span>
                </>
              )}
            </button>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-white/15" />
              <span className="text-xs font-semibold text-[#B8B3C5]">
                atau daftar dengan email
              </span>
              <div className="h-px flex-1 bg-white/15" />
            </div>

            <form
              className="space-y-4"
              method="post"
              noValidate
              onSubmit={handleSubmit}
            >
              <div>
                <label
                  className="mb-1.5 block text-xs font-bold text-[#FAF8F4]"
                  htmlFor="register-name"
                >
                  Nama Lengkap
                </label>
                <div className="relative">
                  <User
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#524E5E]"
                  />
                  <input
                    aria-describedby={error ? "register-error-msg" : undefined}
                    aria-invalid={Boolean(error)}
                    autoComplete="name"
                    className="t-focus w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] py-2.5 pr-3.5 pl-10 text-base font-semibold text-[#111111] placeholder:text-[#6B6678] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD54F] sm:text-sm"
                    data-testid="register-name"
                    id="register-name"
                    name="name"
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Andi Pratama"
                    required
                    type="text"
                    value={name}
                  />
                </div>
              </div>

              <div>
                <label
                  className="mb-1.5 block text-xs font-bold text-[#FAF8F4]"
                  htmlFor="register-email"
                >
                  Alamat Email
                </label>
                <div className="relative">
                  <Mail
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#524E5E]"
                  />
                  <input
                    aria-describedby={error ? "register-error-msg" : undefined}
                    aria-invalid={Boolean(error)}
                    autoComplete="email"
                    className="t-focus w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] py-2.5 pr-3.5 pl-10 text-base font-semibold text-[#111111] placeholder:text-[#6B6678] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD54F] sm:text-sm"
                    data-testid="register-email"
                    id="register-email"
                    name="email"
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@email.com"
                    required
                    type="email"
                    value={email}
                  />
                </div>
              </div>

              <div>
                <label
                  className="mb-1.5 block text-xs font-bold text-[#FAF8F4]"
                  htmlFor="register-password"
                >
                  Kata Sandi
                </label>
                <div className="relative">
                  <Lock
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#524E5E]"
                  />
                  <input
                    aria-describedby={
                      error
                        ? "register-password-hint register-error-msg"
                        : "register-password-hint"
                    }
                    aria-invalid={Boolean(error)}
                    autoComplete="new-password"
                    className="t-focus w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] py-2.5 pr-11 pl-10 text-base font-semibold text-[#111111] placeholder:text-[#6B6678] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD54F] sm:text-sm"
                    data-testid="register-password"
                    id="register-password"
                    minLength={8}
                    name="password"
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimal 8 karakter"
                    required
                    type={showPassword ? "text" : "password"}
                    value={password}
                  />
                  <button
                    aria-label={
                      showPassword
                        ? "Sembunyikan kata sandi"
                        : "Tampilkan kata sandi"
                    }
                    className="t-focus absolute top-1/2 right-1.5 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[#4A4656] hover:bg-[#111111]/10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#111111]"
                    onClick={() => setShowPassword((prev) => !prev)}
                    type="button"
                  >
                    {showPassword ? (
                      <EyeOff aria-hidden="true" className="h-4 w-4" />
                    ) : (
                      <Eye aria-hidden="true" className="h-4 w-4" />
                    )}
                  </button>
                </div>
                <p
                  className="mt-1.5 text-xs text-[#B8B3C5]"
                  id="register-password-hint"
                >
                  Gunakan minimal 8 karakter.
                </p>
              </div>

              {error ? (
                <div
                  className="rounded-xl border-2 border-[#111111] bg-[#E85D26] px-3.5 py-2.5 text-xs leading-relaxed font-bold text-[#111111]"
                  data-testid="register-error"
                  id="register-error-msg"
                  role="alert"
                >
                  {error}
                </div>
              ) : null}

              <button
                className="sticker-btn t-btn t-focus flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[#8AE8A8] px-6 py-3 text-sm font-extrabold text-[#111111] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                data-testid="register-submit"
                disabled={isBusy || !hydrated}
                type="submit"
              >
                {submitting ? (
                  <Spinner size={16} />
                ) : (
                  <span>Daftar &amp; Mulai Catat</span>
                )}
              </button>

              <p className="pt-2 text-center text-xs text-[#C8C3D6]">
                Sudah punya akun?{" "}
                <Link
                  className="t-focus font-extrabold text-[#FFD54F] underline decoration-2 underline-offset-4 hover:text-[#8AE8A8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD54F]"
                  href="/login"
                >
                  Masuk sekarang
                </Link>
              </p>
            </form>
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
