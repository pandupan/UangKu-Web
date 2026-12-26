"use client";

import {
  ArrowRight,
  CheckCircle2,
  HeartHandshake,
  Mic,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import {
  CoupleHeartsSticker,
  NightSkyMoonSticker,
  UangkuMascotSticker,
  VoiceMicSticker,
} from "@/components/uangku/stickers";
import { useSession } from "@/lib/auth-client";

const RIBBON_BADGES = [
  "Catatan Suara AI",
  "Multi-Dompet",
  "Ruang Pasangan",
  "Patungan 50/50",
  "Hutang & Piutang",
  "Anggaran Bulanan",
  "100% Rupiah (IDR)",
] as const;

const FEATURE_CARDS = [
  {
    title: "Catatan Suara AI 2-Tahap",
    badge: "Whisper + Gemini",
    accent: "bg-[#E85D26]",
    description:
      "Cukup ucapkan satu kalimat santai dalam Bahasa Indonesia—misalnya beli kopi 25rb dan patungan makan 100rb. AI mengekstrak banyak Draft Transaksi AI sekaligus ke Kartu Konfirmasi sebelum saldo berubah.",
    icon: Mic,
  },
  {
    title: "Ruang Pasangan & Patungan",
    badge: "Anti Double-Count",
    accent: "bg-[#8AE8A8]",
    description:
      "Undang pasangan dengan kode 8 karakter, kelola Dompet Bersama, bagikan Dompet pribadi secara opsional, dan catat Patungan 50/50 atau kustom dengan Konfirmasi Pelunasan dua arah.",
    icon: HeartHandshake,
  },
  {
    title: "Multi-Dompet & Anggaran",
    badge: "Tunai · Bank · E-Wallet",
    accent: "bg-[#FFD54F]",
    description:
      "Pisahkan Tunai, Bank, E-Wallet, dan Dompet Bersama. Transfer antar Dompet tidak mengacaukan laporan arus kas, dilengkapi progress Anggaran bulanan berwarna lampu lalu lintas.",
    icon: Wallet,
  },
  {
    title: "Hutang & Piutang Transparan",
    badge: "Skenario Akuntansi Tepat",
    accent: "bg-[#A78BFA]",
    description:
      "Catat siapa yang kamu talangi (Piutang) atau kewajibanmu (Hutang) tanpa ribet jatuh tempo. Lampirkan foto struk opsional dan tandai Lunas dalam satu klik.",
    icon: ShieldCheck,
  },
] as const;

export default function LandingPage() {
  const { data: session } = useSession();
  const isLoggedIn = Boolean(session?.user);

  return (
    <div className="min-h-screen">
      {/* Floating White Pill Header */}
      <header className="sticky top-4 z-50 mx-auto max-w-[1320px] px-4 sm:px-6">
        <div className="sticker-card flex items-center justify-between gap-3 rounded-full bg-white px-4 py-2 text-[#111111] sm:px-6">
          <Link className="flex items-center gap-2.5" href="/">
            <UangkuMascotSticker className="h-9 w-9" />
            <span className="font-display text-xl font-bold tracking-tight text-[#111111]">
              UangKU
            </span>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            {isLoggedIn ? (
              <Link
                className="sticker-btn inline-flex items-center gap-2 rounded-full bg-[#111111] px-5 py-2 text-sm font-extrabold text-white"
                data-testid="landing-go-dashboard"
                href="/dashboard"
              >
                Buka Beranda
                <ArrowRight className="h-4 w-4 text-[#FFD54F]" />
              </Link>
            ) : (
              <>
                <Link
                  className="sticker-btn rounded-full bg-[#FAF8F4] px-4 py-2 text-sm font-bold text-[#111111]"
                  data-testid="landing-login-link"
                  href="/login"
                >
                  Masuk
                </Link>
                <Link
                  className="sticker-btn inline-flex items-center gap-1.5 rounded-full bg-[#111111] px-5 py-2 text-sm font-extrabold text-white"
                  data-testid="landing-register-link"
                  href="/register"
                >
                  <span>Mulai Gratis</span>
                  <ArrowRight className="h-4 w-4 text-[#FFD54F]" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Pelesir Night-Sky Dotted Plum + Topographic Navy Hero */}
      <section className="mx-auto mt-6 max-w-[1320px] px-4 sm:px-6">
        <div className="sticker-card-lg overflow-hidden rounded-[28px] bg-[#372C44]">
          {/* Upper Dotted Plum Sky */}
          <div className="bg-plum-dots relative px-6 pt-12 pb-16 sm:px-12 sm:pt-16 sm:pb-20">
            <div className="pointer-events-none absolute top-6 left-6 hidden lg:block">
              <NightSkyMoonSticker className="h-24 w-24 -rotate-6" />
            </div>
            <div className="pointer-events-none absolute top-10 right-10 hidden lg:block">
              <VoiceMicSticker className="h-24 w-24 rotate-6" />
            </div>

            <div className="mx-auto max-w-3xl text-center">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border-2 border-[#111111] bg-[#FFD54F] px-4 py-1 text-xs font-extrabold text-[#111111] shadow-[3px_3px_0_#111111]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Keuangan Pribadi & Pasangan · 100% Bahasa Indonesia</span>
              </div>

              <h1 className="font-display text-sticker-outline text-4xl leading-tight font-bold tracking-tight text-white sm:text-5xl md:text-6xl">
                Catat Keuangan & Patungan{" "}
                <span className="bg-stripe-orange inline-block -rotate-2 rounded-2xl border-[2.5px] border-[#111111] px-4 py-0.5 text-white shadow-[4px_4px_0_#111111]">
                  Lewat Suara!
                </span>
              </h1>

              <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed font-medium text-[#EDE9F5] sm:text-lg">
                Atur Multi-Dompet, Hutang & Piutang, Anggaran bulanan, hingga
                Ruang Pasangan tanpa sambungan bank. Cukup ngomong santai,
                tinjau di Kartu Konfirmasi, lalu simpan sekali klik.
              </p>

              <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
                <Link
                  className="sticker-btn inline-flex items-center gap-2 rounded-full bg-[#FFD54F] px-7 py-3.5 text-base font-extrabold text-[#111111]"
                  data-testid="hero-start-cta"
                  href={isLoggedIn ? "/dashboard" : "/register"}
                >
                  <span>
                    {isLoggedIn ? "Masuk ke Beranda" : "Buat Akun Gratis"}
                  </span>
                  <ArrowRight className="h-5 w-5" />
                </Link>
                {!isLoggedIn && (
                  <Link
                    className="sticker-btn inline-flex items-center gap-2 rounded-full bg-white px-7 py-3.5 text-base font-extrabold text-[#111111]"
                    data-testid="hero-login-cta"
                    href="/login"
                  >
                    Sudah Punya Akun
                  </Link>
                )}
              </div>
            </div>
          </div>

          {/* Lower Curved Topographic Navy Horizon */}
          <div className="bg-topo-navy relative border-t-[3px] border-[#111111] px-6 py-8 sm:px-12">
            <div className="mx-auto grid max-w-4xl grid-cols-1 items-center gap-5 md:grid-cols-3">
              <div className="sticker-card-sm rounded-2xl bg-[#222226] p-4">
                <span className="bg-stripe-mint inline-block rounded-full border-2 border-[#111111] px-2.5 py-0.5 text-[11px] font-extrabold text-[#111111]">
                  Pasti Akurat
                </span>
                <p className="font-display mt-2 text-2xl font-bold text-[#FFD54F] tabular-nums">
                  Rp 1.900.000
                </p>
                <p className="mt-0.5 text-xs text-[#A8A4B3]">
                  Total Uang Bersama tanpa hitung ganda saat Patungan 50/50.
                </p>
              </div>

              <div className="flex flex-col items-center justify-center text-center">
                <CoupleHeartsSticker className="h-24 w-28" />
                <span className="font-display mt-1 text-sm font-bold text-[#FAF8F4]">
                  Transparan Bareng Pasangan
                </span>
              </div>

              <div className="sticker-card-sm rounded-2xl bg-[#FAF8F4] p-4 text-[#111111]">
                <span className="inline-flex items-center gap-1 rounded-full border-2 border-[#111111] bg-[#FFD54F] px-2.5 py-0.5 text-[11px] font-extrabold">
                  <CheckCircle2 className="h-3 w-3" />
                  Kartu Konfirmasi AI
                </span>
                <p className="mt-2 text-xs leading-snug font-bold">
                  &ldquo;Beli kopi susu 25rb pakai Tunai dan makan bareng
                  pasangan 100rb patungan 50 50&rdquo;
                </p>
                <p className="font-mono-code mt-1.5 text-[11px] font-semibold text-[#524E5E]">
                  → 2 Draft siap dikonfirmasi
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Kuning Batik Ribbon (Pelesir ref 1 inspired) */}
      <section className="bg-batik-kawung my-10 border-y-[3px] border-[#111111] py-4">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-center gap-2.5 px-4">
          {RIBBON_BADGES.map((label) => (
            <span
              className="sticker-card-sm font-display rounded-full bg-white px-4 py-1.5 text-sm font-bold text-[#111111]"
              key={label}
            >
              {label}
            </span>
          ))}
        </div>
      </section>

      {/* 4 Bento Sticker Feature Cards */}
      <section className="mx-auto max-w-[1320px] px-4 pb-16 sm:px-6">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="bg-stripe-mint inline-block rounded-full border-2 border-[#111111] px-3 py-1 text-xs font-extrabold text-[#111111]">
              Fitur Lengkap
            </span>
            <h2 className="font-display mt-2 text-3xl font-bold text-[#FAF8F4] sm:text-4xl">
              Semua Kebutuhan Keuangan Harian dalam Satu Papan
            </h2>
          </div>
          <p className="max-w-md text-sm text-[#A8A4B3]">
            Dirancang khusus untuk kebiasaan pencatatan uang orang Indonesia:
            cepat, jujur, tanpa akses rekening bank, dan aman bersama pasangan.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {FEATURE_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <div
                className="sticker-card flex flex-col justify-between rounded-3xl bg-[#222226] p-6"
                key={card.title}
              >
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <span
                      className={`sticker-card-sm flex h-12 w-12 items-center justify-center rounded-2xl text-[#111111] ${card.accent}`}
                    >
                      <Icon className="h-6 w-6" />
                    </span>
                    <span className="font-mono-code rounded-full border-2 border-[#111111] bg-[#161618] px-3 py-1 text-xs font-bold text-[#FFD54F]">
                      {card.badge}
                    </span>
                  </div>
                  <h3 className="font-display mt-5 text-2xl font-bold text-[#FAF8F4]">
                    {card.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-[#C8C3D6]">
                    {card.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom CTA */}
        <div className="sticker-card-lg bg-plum-dots mt-10 flex flex-col items-center justify-between gap-5 rounded-3xl p-8 text-center sm:flex-row sm:text-left">
          <div>
            <h3 className="font-display text-2xl font-bold text-white sm:text-3xl">
              Siap rapikan Dompet & Patungan hari ini?
            </h3>
            <p className="mt-1 text-sm text-[#DDD7EB]">
              Daftar dalam 10 detik — langsung dapat Dompet Tunai & 11 Kategori
              Bahasa Indonesia otomatis.
            </p>
          </div>
          <Link
            className="sticker-btn inline-flex shrink-0 items-center gap-2 rounded-full bg-[#8AE8A8] px-7 py-3.5 text-base font-extrabold text-[#111111]"
            href={isLoggedIn ? "/dashboard" : "/register"}
          >
            <span>{isLoggedIn ? "Ke Beranda" : "Daftar Sekarang"}</span>
            <ArrowRight className="h-5 w-5" />
          </Link>
        </div>
      </section>
    </div>
  );
}
