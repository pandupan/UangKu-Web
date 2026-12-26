"use client";

import { ArrowRight, Lock, Mail, User } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { UangkuMascotSticker } from "@/components/uangku/stickers";
import { Spinner } from "@/components/ui/spinner";
import { signUp, useSession } from "@/lib/auth-client";

export default function RegisterPage() {
  const router = useRouter();
  const { data: session } = useSession();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (session?.user) {
      router.replace("/dashboard");
    }
  }, [session, router]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    if (!trimmedName) {
      setError("Nama lengkap wajib diisi.");
      return;
    }
    if (!trimmedEmail) {
      setError("Alamat email wajib diisi.");
      return;
    }
    if (password.length < 8) {
      setError("Kata sandi minimal terdiri dari 8 karakter.");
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
            "Pendaftaran gagal. Pastikan email belum terdaftar."
        );
        return;
      }

      router.replace("/dashboard");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal mendaftar. Silakan coba lagi."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <Link
            className="sticker-card-sm inline-flex items-center gap-2.5 rounded-full bg-white px-5 py-2 text-[#111111]"
            href="/"
          >
            <UangkuMascotSticker className="h-8 w-8" />
            <span className="font-display text-xl font-bold">UangKU</span>
          </Link>
        </div>

        <div className="sticker-card-lg overflow-hidden rounded-3xl bg-[#222226]">
          <div className="bg-plum-dots border-b-[2.5px] border-[#111111] px-6 py-5">
            <span className="bg-stripe-orange inline-block rounded-full border-2 border-[#111111] px-3 py-0.5 text-[11px] font-extrabold text-white">
              Gratis · Tanpa Koneksi Bank
            </span>
            <h1 className="font-display mt-2 text-3xl font-bold text-white">
              Buat Akun UangKU
            </h1>
            <p className="mt-1 text-xs text-[#D0CCDC]">
              Otomatis disiapkan Dompet Tunai & 11 Kategori Bahasa Indonesia.
            </p>
          </div>

          <form className="space-y-4 p-6" onSubmit={handleSubmit}>
            <div>
              <label
                className="mb-1.5 block text-xs font-bold text-[#FAF8F4]"
                htmlFor="register-name"
              >
                Nama Lengkap
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#524E5E]" />
                <input
                  autoComplete="name"
                  className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] py-2.5 pr-3.5 pl-10 text-sm font-semibold text-[#111111] placeholder:text-[#787484] focus:ring-2 focus:ring-[#FFD54F] focus:outline-none"
                  data-testid="register-name"
                  id="register-name"
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Mis. Andi Pratama"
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
                <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#524E5E]" />
                <input
                  autoComplete="email"
                  className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] py-2.5 pr-3.5 pl-10 text-sm font-semibold text-[#111111] placeholder:text-[#787484] focus:ring-2 focus:ring-[#FFD54F] focus:outline-none"
                  data-testid="register-email"
                  id="register-email"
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
                Kata Sandi (min. 8 karakter)
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#524E5E]" />
                <input
                  autoComplete="new-password"
                  className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] py-2.5 pr-3.5 pl-10 text-sm font-semibold text-[#111111] placeholder:text-[#787484] focus:ring-2 focus:ring-[#FFD54F] focus:outline-none"
                  data-testid="register-password"
                  id="register-password"
                  minLength={8}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 8 karakter"
                  required
                  type="password"
                  value={password}
                />
              </div>
            </div>

            {error ? (
              <div
                className="rounded-xl border-2 border-[#111111] bg-[#E85D26] px-3.5 py-2.5 text-xs font-bold text-[#111111]"
                data-testid="register-error"
                role="alert"
              >
                {error}
              </div>
            ) : null}

            <button
              className="sticker-btn flex w-full items-center justify-center gap-2 rounded-full bg-[#8AE8A8] px-6 py-3 text-sm font-extrabold text-[#111111]"
              data-testid="register-submit"
              disabled={submitting}
              type="submit"
            >
              {submitting ? (
                <Spinner size={15} />
              ) : (
                <>
                  <span>Daftar & Mulai Catat</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>

            <p className="pt-2 text-center text-xs text-[#A8A4B3]">
              Sudah punya akun?{" "}
              <Link
                className="font-extrabold text-[#FFD54F] underline decoration-2 underline-offset-4 hover:text-[#8AE8A8]"
                href="/login"
              >
                Masuk sekarang
              </Link>
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}
