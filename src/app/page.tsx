"use client";

import {
  Calendar,
  Check,
  Download,
  Mail,
  Menu,
  Mic,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import type { PointerEvent as ReactPointerEvent } from "react";
import { useEffect, useRef, useState } from "react";
import {
  CoupleHeartsSticker,
  UangkuMascotSticker,
} from "@/components/uangku/stickers";
import { WalletIcon } from "@/components/uangku/wallet-icons";
import { useSession } from "@/lib/auth-client";

interface NavAnchor {
  href: string;
  label: string;
}

const NAV_ANCHORS: readonly NavAnchor[] = [
  { href: "#kemudahan", label: "Kemudahan" },
  { href: "#dompet", label: "Dompet" },
  { href: "#pasangan", label: "Pasangan" },
  { href: "#ekspor", label: "Ekspor" },
];

interface VoiceDemoItem {
  amountText: string;
  badgeBg: string;
  badgeLabel: string;
  categoryOrParty: string;
  categoryOrPartyLabel: string;
  description: string;
  id: string;
  note: string;
  phrase: string;
  splitDetail?: {
    partnerAmount: string;
    partnerWallet: string;
    partnerWalletIcon: string;
    payerAmount: string;
    payerWallet: string;
    payerWalletIcon: string;
  };
  walletIcon: string;
  walletName: string;
}

const VOICE_EXAMPLES: readonly VoiceDemoItem[] = [
  {
    id: "kopi",
    phrase: "Kopi susu 25rb pakai GoPay",
    badgeLabel: "Pengeluaran",
    badgeBg: "bg-bata text-ink",
    description: "Kopi susu",
    amountText: "-Rp 25.000",
    walletIcon: "gopay",
    walletName: "GoPay",
    categoryOrPartyLabel: "Kategori",
    categoryOrParty: "Makan & Minum",
    note: "Siap disimpan ke GoPay. Bisa diubah sebelum disimpan.",
  },
  {
    id: "berdua",
    phrase: "Jajan berdua masing-masing 50rb",
    badgeLabel: "Jajan Berdua",
    badgeBg: "bg-mint text-ink",
    description: "Jajan berdua",
    amountText: "Rp 100.000",
    walletIcon: "bca",
    walletName: "BCA & OVO",
    categoryOrPartyLabel: "Mode",
    categoryOrParty: "Bayar Masing-Masing (Tanpa Hutang)",
    splitDetail: {
      payerWallet: "BCA Kamu",
      payerWalletIcon: "bca",
      payerAmount: "-Rp 50.000",
      partnerWallet: "OVO Pasangan",
      partnerWalletIcon: "ovo",
      partnerAmount: "-Rp 50.000",
    },
    note: "Cukup satu orang yang mencatat, saldo berdua langsung sesuai.",
  },
  {
    id: "piutang",
    phrase: "Budi pinjam 100rb",
    badgeLabel: "Piutang",
    badgeBg: "bg-kuning text-ink",
    description: "Pinjaman ke Budi",
    amountText: "Rp 100.000",
    walletIcon: "wallet",
    walletName: "Tunai",
    categoryOrPartyLabel: "Pihak",
    categoryOrParty: "Budi (Belum Lunas)",
    note: "Saat Budi mengembalikan, tandai lunas dalam satu klik.",
  },
];

const HERO_WALLET_STRIP = [
  { id: "bca", label: "BCA" },
  { id: "mandiri", label: "Mandiri" },
  { id: "bri", label: "BRI" },
  { id: "gopay", label: "GoPay" },
  { id: "ovo", label: "OVO" },
  { id: "dana", label: "DANA" },
  { id: "bibit", label: "Bibit" },
  { id: "stockbit", label: "Stockbit" },
] as const;

type WalletFilterGroup = "all" | "bank" | "ewallet" | "investment";

interface ShowcaseWallet {
  group: Exclude<WalletFilterGroup, "all">;
  icon: string;
  name: string;
  sampleBalance: string;
  typeLabel: string;
}

const SHOWCASE_WALLETS: readonly ShowcaseWallet[] = [
  {
    icon: "bca",
    name: "BCA",
    group: "bank",
    typeLabel: "Bank",
    sampleBalance: "Rp 4.250.000",
  },
  {
    icon: "mandiri",
    name: "Mandiri",
    group: "bank",
    typeLabel: "Bank",
    sampleBalance: "Rp 2.800.000",
  },
  {
    icon: "gopay",
    name: "GoPay",
    group: "ewallet",
    typeLabel: "E-Wallet",
    sampleBalance: "Rp 420.000",
  },
  {
    icon: "ovo",
    name: "OVO",
    group: "ewallet",
    typeLabel: "E-Wallet",
    sampleBalance: "Rp 315.000",
  },
  {
    icon: "dana",
    name: "DANA",
    group: "ewallet",
    typeLabel: "E-Wallet",
    sampleBalance: "Rp 185.000",
  },
  {
    icon: "bibit",
    name: "Bibit",
    group: "investment",
    typeLabel: "Sekuritas",
    sampleBalance: "Rp 6.500.000",
  },
  {
    icon: "stockbit",
    name: "Stockbit",
    group: "investment",
    typeLabel: "Sekuritas",
    sampleBalance: "Rp 5.100.000",
  },
  {
    icon: "wallet",
    name: "Tunai",
    group: "bank",
    typeLabel: "Tunai",
    sampleBalance: "Rp 350.000",
  },
];

const WALLET_FILTER_TABS: readonly { id: WalletFilterGroup; label: string }[] =
  [
    { id: "all", label: "Semua" },
    { id: "bank", label: "Bank & Tunai" },
    { id: "ewallet", label: "E-Wallet" },
    { id: "investment", label: "Sekuritas" },
  ];

const TILT_MAX_DEG = 8;

function LandingHeader({ isLoggedIn }: { isLoggedIn: boolean }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileMenuOpen]);

  return (
    <header className="sticky top-4 z-50 mx-auto max-w-[1320px] px-4 sm:px-6">
      <div className="sticker-card text-ink relative rounded-full bg-white px-4 py-2 sm:px-5">
        <div className="flex items-center justify-between gap-3">
          <Link
            className="t-focus t-focus--dark inline-flex shrink-0 items-center gap-2 rounded-full py-0.5 pr-1 sm:gap-2.5 sm:pr-2"
            href="/"
          >
            <UangkuMascotSticker className="h-8 w-8 shrink-0 sm:h-9 sm:w-9" />
            <span className="font-display text-ink text-lg font-bold tracking-tight sm:text-xl">
              UangKU
            </span>
          </Link>

          <nav
            aria-label="Navigasi utama"
            className="hidden items-center gap-1 md:flex"
          >
            {NAV_ANCHORS.map((item) => (
              <a
                className="t-focus t-focus--dark text-ink hover:bg-cream rounded-full px-2.5 py-2 text-sm font-bold whitespace-nowrap transition-colors duration-150 lg:px-3.5"
                href={item.href}
                key={item.href}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {isLoggedIn ? (
              <Link
                className="sticker-btn t-btn t-focus t-focus--dark bg-ink inline-flex min-h-[40px] items-center rounded-full px-4 py-2 text-xs font-extrabold whitespace-nowrap text-white sm:px-5 sm:text-sm"
                data-testid="landing-go-dashboard"
                href="/dashboard"
              >
                Buka Beranda
              </Link>
            ) : (
              <>
                <Link
                  className="t-focus t-focus--dark text-ink hover:bg-cream hidden min-h-[40px] items-center rounded-full px-3 py-2 text-sm font-bold whitespace-nowrap transition-colors duration-150 sm:inline-flex lg:px-4"
                  data-testid="landing-login-link"
                  href="/login"
                >
                  Masuk
                </Link>
                <Link
                  className="sticker-btn t-btn t-focus t-focus--dark bg-ink inline-flex min-h-[40px] items-center rounded-full px-3.5 py-2 text-xs font-extrabold whitespace-nowrap text-white sm:px-4 lg:px-5 lg:text-sm"
                  data-testid="landing-register-link"
                  href="/register"
                >
                  <span className="lg:hidden">Mulai Gratis</span>
                  <span className="hidden lg:inline">Mulai Catat Gratis</span>
                </Link>
              </>
            )}

            <button
              aria-controls="mobile-nav-panel"
              aria-expanded={mobileMenuOpen}
              aria-label={
                mobileMenuOpen ? "Tutup menu navigasi" : "Buka menu navigasi"
              }
              className="t-btn t-focus t-focus--dark border-ink bg-cream text-ink hover:bg-kuning inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-150 md:hidden"
              data-testid="landing-mobile-menu-btn"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              type="button"
            >
              {mobileMenuOpen ? (
                <X aria-hidden="true" className="h-5 w-5" />
              ) : (
                <Menu aria-hidden="true" className="h-5 w-5" />
              )}
            </button>
          </div>
        </div>
      </div>

      {mobileMenuOpen ? (
        <nav
          aria-label="Navigasi seluler"
          className="sticker-card text-ink mt-2.5 max-h-[calc(100dvh-6rem)] overflow-y-auto overscroll-contain rounded-3xl bg-white p-4 md:hidden"
          id="mobile-nav-panel"
        >
          <div className="flex flex-col gap-1">
            {NAV_ANCHORS.map((item) => (
              <a
                className="t-focus t-focus--dark text-ink hover:bg-cream flex min-h-[44px] items-center rounded-xl px-3.5 py-2.5 text-base font-bold transition-colors duration-150"
                href={item.href}
                key={item.href}
                onClick={() => setMobileMenuOpen(false)}
              >
                {item.label}
              </a>
            ))}
          </div>
          {isLoggedIn ? null : (
            <div className="border-ink/10 mt-3 flex flex-col gap-2 border-t-2 pt-3">
              <Link
                className="sticker-btn t-btn t-focus t-focus--dark bg-cream text-ink flex min-h-[44px] items-center justify-center rounded-full px-4 py-2.5 text-sm font-extrabold"
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
              >
                Masuk
              </Link>
              <Link
                className="sticker-btn t-btn t-focus t-focus--dark bg-kuning text-ink flex min-h-[44px] items-center justify-center rounded-full px-4 py-2.5 text-sm font-extrabold"
                href="/register"
                onClick={() => setMobileMenuOpen(false)}
              >
                Buat Akun Gratis
              </Link>
            </div>
          )}
        </nav>
      ) : null}
    </header>
  );
}

function HeroVoiceShowcase() {
  const [selectedId, setSelectedId] = useState<string>(VOICE_EXAMPLES[0].id);
  const tiltRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const activeExample =
    VOICE_EXAMPLES.find((item) => item.id === selectedId) ?? VOICE_EXAMPLES[0];

  function resetTilt() {
    const tiltEl = tiltRef.current;
    const cardEl = cardRef.current;
    if (!(tiltEl && cardEl)) {
      return;
    }
    tiltEl.classList.remove("is-hover");
    cardEl.classList.remove("is-tilting");
    cardEl.style.setProperty("--tilt-rx", "0deg");
    cardEl.style.setProperty("--tilt-ry", "0deg");
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse") {
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const tiltEl = tiltRef.current;
    const cardEl = cardRef.current;
    if (!(tiltEl && cardEl)) {
      return;
    }
    const rect = tiltEl.getBoundingClientRect();
    const px = Math.min(
      1,
      Math.max(0, (event.clientX - rect.left) / rect.width)
    );
    const py = Math.min(
      1,
      Math.max(0, (event.clientY - rect.top) / rect.height)
    );
    tiltEl.classList.add("is-hover");
    cardEl.classList.add("is-tilting");
    cardEl.style.setProperty(
      "--tilt-ry",
      `${((px - 0.5) * TILT_MAX_DEG).toFixed(2)}deg`
    );
    cardEl.style.setProperty(
      "--tilt-rx",
      `${((0.5 - py) * TILT_MAX_DEG).toFixed(2)}deg`
    );
    cardEl.style.setProperty("--tilt-gx", `${(px * 100).toFixed(1)}%`);
    cardEl.style.setProperty("--tilt-gy", `${(py * 100).toFixed(1)}%`);
  }

  return (
    <div
      className="t-tilt touch-pan-y"
      onPointerCancel={resetTilt}
      onPointerLeave={resetTilt}
      onPointerMove={handlePointerMove}
      ref={tiltRef}
    >
      <div
        className="t-tilt-card sticker-card-lg bg-canvas text-cream p-5 sm:p-6"
        ref={cardRef}
        style={{ borderRadius: "24px" }}
      >
        <div aria-hidden="true" className="t-tilt-glare" />

        {/* Voice prompt selector header */}
        <div className="flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="sticker-card-sm bg-bata text-ink flex h-9 w-9 shrink-0 items-center justify-center rounded-xl">
              <Mic
                aria-hidden="true"
                className="h-4.5 w-4.5"
                strokeWidth={2.4}
              />
            </span>
            <div className="min-w-0">
              <p className="font-display text-[15px] leading-tight font-bold whitespace-nowrap text-white sm:text-base">
                Coba Catatan Suara
              </p>
              <p className="text-soft text-xs leading-snug">
                Pilih contoh ucapan untuk lihat hasilnya
              </p>
            </div>
          </div>
          <span className="border-ink bg-card text-kuning hidden shrink-0 rounded-full border-2 px-2.5 py-1 text-[11px] font-bold whitespace-nowrap min-[420px]:inline-flex">
            Interaktif
          </span>
        </div>

        {/* 3 Clickable Indonesian Voice Phrases */}
        <fieldset className="mt-4 flex min-w-0 flex-wrap gap-2 border-0 p-0">
          <legend className="sr-only">Contoh kalimat catatan suara</legend>
          {VOICE_EXAMPLES.map((item) => {
            const isActive = item.id === activeExample.id;
            return (
              <button
                aria-pressed={isActive}
                className={`t-btn t-focus border-ink min-h-[40px] rounded-xl border-2 px-3 py-2 text-left text-xs font-bold transition-colors duration-150 ${
                  isActive
                    ? "bg-kuning text-ink shadow-[2px_2px_0_#111111]"
                    : "bg-card text-soft hover:bg-raised"
                }`}
                data-testid={`hero-voice-example-${item.id}`}
                key={item.id}
                onClick={() => setSelectedId(item.id)}
                type="button"
              >
                &ldquo;{item.phrase}&rdquo;
              </button>
            );
          })}
        </fieldset>

        {/* Live Structured Preview Card */}
        <div
          aria-live="polite"
          className="sticker-card-sm bg-cream text-ink mt-4 rounded-2xl p-4"
          data-testid="hero-voice-preview"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <span
                className={`border-ink inline-block rounded-full border-2 px-2.5 py-0.5 text-[11px] font-extrabold ${activeExample.badgeBg}`}
              >
                {activeExample.badgeLabel}
              </span>
              <p className="font-display text-ink mt-1.5 text-lg leading-snug font-bold">
                {activeExample.description}
              </p>
            </div>
            <p className="font-display text-ink shrink-0 text-xl font-bold tabular-nums">
              {activeExample.amountText}
            </p>
          </div>

          {activeExample.splitDetail ? (
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="border-ink flex items-center justify-between gap-2 rounded-xl border-2 bg-white px-3 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <WalletIcon
                    icon={activeExample.splitDetail.payerWalletIcon}
                    size="xs"
                  />
                  <span className="text-ink truncate text-xs font-bold">
                    {activeExample.splitDetail.payerWallet}
                  </span>
                </div>
                <span className="text-ink shrink-0 text-xs font-extrabold tabular-nums">
                  {activeExample.splitDetail.payerAmount}
                </span>
              </div>
              <div className="border-ink flex items-center justify-between gap-2 rounded-xl border-2 bg-white px-3 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <WalletIcon
                    icon={activeExample.splitDetail.partnerWalletIcon}
                    size="xs"
                  />
                  <span className="text-ink truncate text-xs font-bold">
                    {activeExample.splitDetail.partnerWallet}
                  </span>
                </div>
                <span className="text-ink shrink-0 text-xs font-extrabold tabular-nums">
                  {activeExample.splitDetail.partnerAmount}
                </span>
              </div>
            </div>
          ) : (
            <div className="mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
              <div className="border-ink flex items-center gap-2 rounded-xl border-2 bg-white px-3 py-2">
                <WalletIcon icon={activeExample.walletIcon} size="xs" />
                <div className="min-w-0">
                  <p className="text-ink-soft text-[11px] font-semibold">
                    Dompet
                  </p>
                  <p className="text-ink truncate font-bold">
                    {activeExample.walletName}
                  </p>
                </div>
              </div>
              <div className="border-ink rounded-xl border-2 bg-white px-3 py-2">
                <p className="text-ink-soft text-[11px] font-semibold">
                  {activeExample.categoryOrPartyLabel}
                </p>
                <p className="text-ink truncate font-bold">
                  {activeExample.categoryOrParty}
                </p>
              </div>
            </div>
          )}

          <p className="border-ink/15 text-ink-soft mt-3 border-t pt-2.5 text-xs font-semibold">
            {activeExample.note}
          </p>
        </div>

        {/* Multi-Dompet Icon Strip */}
        <div className="mt-4 border-t border-white/10 pt-4">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="text-soft text-xs font-bold">
              Semua dompet dalam satu layar
            </span>
            <span className="text-soft text-xs font-semibold">
              Bank, E-Wallet, Sekuritas
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {HERO_WALLET_STRIP.map((wallet) => (
              <span
                className="border-ink bg-card text-cream inline-flex items-center gap-1.5 rounded-full border-2 py-1 pr-2.5 pl-1.5 text-xs font-bold"
                key={wallet.id}
              >
                <WalletIcon icon={wallet.id} size="xs" />
                <span>{wallet.label}</span>
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function EditorialVoiceSection() {
  return (
    <section
      aria-labelledby="heading-kemudahan"
      className="mx-auto max-w-[1320px] px-4 py-16 sm:px-6 lg:py-22"
      id="kemudahan"
    >
      <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
        {/* Left 7 columns: Editorial Story */}
        <div className="min-w-0 lg:col-span-7">
          <h2
            className="font-display text-cream text-[clamp(1.85rem,3.6vw,2.85rem)] leading-[1.15] font-bold tracking-[-0.015em] text-balance"
            id="heading-kemudahan"
          >
            Ngomong sekali, langsung rapi.
          </h2>
          <p className="text-soft mt-4 max-w-[56ch] text-base leading-[1.6] text-pretty">
            Baru selesai beli kopi, bayar parkir, lalu nitip makan siang? Tidak
            perlu buka formulir berulang kali. Cukup ucapkan atau ketik satu
            kalimat biasa dalam Bahasa Indonesia.
          </p>

          <ol className="mt-8 space-y-6">
            <li className="flex items-start gap-4">
              <span className="sticker-card-sm font-display bg-kuning text-ink flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg font-bold">
                1
              </span>
              <div className="min-w-0">
                <h3 className="font-display text-cream text-lg leading-snug font-bold">
                  Banyak transaksi dalam satu ucapan
                </h3>
                <p className="text-soft mt-1 max-w-[52ch] text-sm leading-[1.6]">
                  Sebutkan beberapa pengeluaran, pemasukan, atau piutang
                  sekaligus. Setiap pos langsung dipisahkan ke dompet dan
                  kategori yang pas.
                </p>
              </div>
            </li>

            <li className="flex items-start gap-4">
              <span className="sticker-card-sm font-display bg-mint text-ink flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg font-bold">
                2
              </span>
              <div className="min-w-0">
                <h3 className="font-display text-cream text-lg leading-snug font-bold">
                  Selalu bisa dicek dan diubah sebelum disimpan
                </h3>
                <p className="text-soft mt-1 max-w-[52ch] text-sm leading-[1.6]">
                  Nominal, dompet, kategori, sampai deskripsi tampil rapi di
                  kartu konfirmasi. Saldo dompet tidak akan berubah sebelum kamu
                  menekan simpan.
                </p>
              </div>
            </li>

            <li className="flex items-start gap-4">
              <span className="sticker-card-sm font-display bg-lavender-soft text-ink flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg font-bold">
                3
              </span>
              <div className="min-w-0">
                <h3 className="font-display text-cream text-lg leading-snug font-bold">
                  Tanggal fleksibel buat yang baru sempat catat
                </h3>
                <p className="text-soft mt-1 max-w-[52ch] text-sm leading-[1.6]">
                  Lupa catat belanja kemarin? Pilih langsung lewat kalender
                  dengan pintasan Hari ini atau Kemarin agar catatan bulanan
                  tetap jujur.
                </p>
              </div>
            </li>
          </ol>
        </div>

        {/* Right 5 columns: Multi-item Confirmation Card Preview */}
        <div className="min-w-0 lg:col-span-5">
          <div className="sticker-card-lg bg-cream text-ink rounded-[26px] p-5 sm:p-6">
            <div className="border-ink/10 flex items-center justify-between gap-2 border-b-2 pb-3.5">
              <div className="min-w-0">
                <p className="font-display text-ink text-lg font-bold">
                  Kartu Konfirmasi
                </p>
                <p className="text-ink-soft text-xs font-semibold">
                  2 catatan siap diperiksa
                </p>
              </div>
              <span className="border-ink bg-kuning text-ink inline-flex shrink-0 items-center gap-1.5 rounded-full border-2 px-3 py-1 text-xs font-extrabold whitespace-nowrap">
                <Calendar aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                <span>Hari ini</span>
              </span>
            </div>

            <div className="border-ink mt-4 rounded-2xl border-2 bg-white p-3.5">
              <p className="text-ink-soft text-[11px] font-bold">
                Catatan suara kamu
              </p>
              <p className="text-ink mt-1 text-sm leading-relaxed font-semibold">
                &ldquo;Tadi beli kopi susu 25rb pakai GoPay, terus bayar parkir
                5rb tunai&rdquo;
              </p>
            </div>

            <div className="mt-3.5 space-y-2.5">
              <div className="border-ink bg-card text-cream rounded-2xl border-2 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <WalletIcon icon="gopay" size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-white">
                        Kopi susu
                      </p>
                      <p className="text-soft truncate text-xs">
                        GoPay · Makan &amp; Minum
                      </p>
                    </div>
                  </div>
                  <span className="font-display text-kuning shrink-0 text-base font-bold tabular-nums">
                    -Rp 25.000
                  </span>
                </div>
              </div>

              <div className="border-ink bg-card text-cream rounded-2xl border-2 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <WalletIcon icon="wallet" size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-white">
                        Bayar parkir
                      </p>
                      <p className="text-soft truncate text-xs">
                        Tunai · Transportasi
                      </p>
                    </div>
                  </div>
                  <span className="font-display text-kuning shrink-0 text-base font-bold tabular-nums">
                    -Rp 5.000
                  </span>
                </div>
              </div>
            </div>

            <div className="border-ink bg-mint text-ink mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 px-3.5 py-2.5 text-xs font-extrabold">
              <span className="inline-flex items-center gap-1.5">
                <Check
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0"
                  strokeWidth={2.8}
                />
                <span>Saldo aman sebelum kamu konfirmasi</span>
              </span>
              <span className="tabular-nums">-Rp 30.000</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function WalletsShowcaseSection() {
  const [activeGroup, setActiveGroup] = useState<WalletFilterGroup>("all");

  const visibleWallets =
    activeGroup === "all"
      ? SHOWCASE_WALLETS
      : SHOWCASE_WALLETS.filter((item) => item.group === activeGroup);

  return (
    <section
      aria-labelledby="heading-dompet"
      className="bg-topo-navy border-ink border-y-[3px] py-16 lg:py-22"
      id="dompet"
    >
      <div className="mx-auto max-w-[1320px] px-4 sm:px-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-[36rem] min-w-0">
            <h2
              className="font-display text-[clamp(1.85rem,3.6vw,2.85rem)] leading-[1.15] font-bold tracking-[-0.015em] text-balance text-white"
              id="heading-dompet"
            >
              Semua dompet dan investasi di satu layar.
            </h2>
            <p className="text-soft mt-3 max-w-[54ch] text-base leading-[1.6] text-pretty">
              Pisahkan uang tunai, rekening bank, e-wallet, hingga akun
              sekuritas dengan ikon yang langsung dikenali. Kamu juga bisa
              unggah foto ikon dompet sendiri.
            </p>
            <p className="text-soft mt-2.5 text-xs font-semibold">
              Nominal di bawah adalah contoh ilustrasi saldo.
            </p>
          </div>

          {/* Interactive Wallet Filter Tabs */}
          <div className="-mx-4 max-w-[calc(100%+2rem)] min-w-0 shrink-0 scroll-px-4 overflow-x-auto overscroll-x-contain px-4 pt-1 pb-2 sm:mx-0 sm:max-w-full sm:px-1.5">
            <fieldset className="flex w-max flex-nowrap items-center gap-2 border-0 p-0">
              <legend className="sr-only">Filter jenis dompet</legend>
              {WALLET_FILTER_TABS.map((tab) => {
                const isSelected = activeGroup === tab.id;
                return (
                  <button
                    aria-pressed={isSelected}
                    className={`t-btn t-focus border-ink min-h-[40px] shrink-0 rounded-full border-2 px-4 py-1.5 text-sm font-bold whitespace-nowrap transition-colors duration-150 ${
                      isSelected
                        ? "bg-kuning text-ink shadow-[2px_2px_0_#111111]"
                        : "bg-card text-soft hover:bg-[#2E2C47]"
                    }`}
                    data-testid={`dompet-filter-${tab.id}`}
                    key={tab.id}
                    onClick={() => setActiveGroup(tab.id)}
                    type="button"
                  >
                    {tab.label}
                  </button>
                );
              })}
            </fieldset>
          </div>
        </div>

        {/* Real Brand Wallet Cards */}
        <div className="mt-8 grid grid-cols-2 gap-3.5 sm:gap-4 md:grid-cols-4 lg:gap-5">
          {visibleWallets.map((wallet) => (
            <div
              className="sticker-card bg-card flex min-w-0 flex-col rounded-2xl p-4 sm:p-5 lg:p-6"
              key={wallet.icon}
            >
              <div className="flex items-center justify-between gap-2">
                <WalletIcon icon={wallet.icon} size="md" />
                <span className="border-ink bg-canvas text-soft shrink-0 rounded-full border-2 px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap">
                  {wallet.typeLabel}
                </span>
              </div>
              <p className="font-display mt-4 truncate text-lg leading-snug font-bold text-white">
                {wallet.name}
              </p>
              <p className="font-display text-soft mt-auto pt-2 text-base font-bold whitespace-nowrap tabular-nums">
                {wallet.sampleBalance}
              </p>
            </div>
          ))}
        </div>

        {/* Horizontal 3-column Ledger Highlights (Non-card structural divider layout) */}
        <div className="sticker-card bg-canvas mt-10 grid grid-cols-1 divide-y divide-[#2E2D3D] rounded-3xl md:grid-cols-3 md:divide-x md:divide-y-0">
          <div className="min-w-0 p-5 sm:p-6">
            <h3 className="font-display text-lavender-soft text-lg leading-snug font-bold text-balance">
              Transfer tanpa hitung ganda
            </h3>
            <p className="text-soft mt-2 text-sm leading-[1.6] text-pretty">
              Top up GoPay dari BCA atau pindah uang ke Bibit hanya menggeser
              saldo antar dompet, tidak mengacaukan total pengeluaran bulanan.
            </p>
          </div>
          <div className="min-w-0 p-5 sm:p-6">
            <h3 className="font-display text-mint text-lg leading-snug font-bold text-balance">
              Anggaran bulanan jelas
            </h3>
            <p className="text-soft mt-2 text-sm leading-[1.6] text-pretty">
              Pasang batas bulanan per kategori seperti Makan &amp; Minum atau
              Belanja. Warna bar otomatis berubah saat mendekati atau melewati
              batas.
            </p>
          </div>
          <div className="min-w-0 p-5 sm:p-6">
            <h3 className="font-display text-kuning text-lg leading-snug font-bold text-balance">
              Hutang dan piutang simpel
            </h3>
            <p className="text-soft mt-2 text-sm leading-[1.6] text-pretty">
              Catat uang yang kamu pinjamkan atau kewajibanmu tanpa ribet
              cicilan. Lampirkan foto bukti opsional dan tandai lunas dalam satu
              klik.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

function CoupleShowcaseSection() {
  return (
    <section
      aria-labelledby="heading-pasangan"
      className="mx-auto max-w-[1320px] px-4 py-16 sm:px-6 lg:py-22"
      id="pasangan"
    >
      <div className="sticker-card-lg bg-plum-dots rounded-[28px] p-6 sm:p-10">
        <div className="flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl min-w-0">
            <h2
              className="font-display text-[clamp(1.85rem,3.6vw,2.85rem)] leading-[1.15] font-bold tracking-[-0.015em] text-balance text-white"
              id="heading-pasangan"
            >
              Kelola uang bareng pasangan, tetap fleksibel.
            </h2>
            <p className="text-soft mt-3 max-w-[56ch] text-base leading-[1.6] text-pretty">
              Dompet pribadimu tetap privat kecuali kamu memilih untuk
              membagikannya. Saat belanja berdua, pilih cara catat yang paling
              sesuai dengan kebiasaan kalian.
            </p>
          </div>
          <CoupleHeartsSticker className="h-24 w-28 shrink-0" />
        </div>

        {/* 2 Contrasting Mode Panels (Cream vs Dark Navy: asymmetric visual weight) */}
        <div className="mt-8 grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="sticker-card bg-cream text-ink min-w-0 rounded-3xl p-6 lg:col-span-7">
            <span className="border-ink bg-mint text-ink inline-block rounded-full border-2 px-3 py-1 text-xs font-extrabold">
              Cukup 1 orang yang mencatat
            </span>
            <h3 className="font-display text-ink mt-3 text-2xl leading-snug font-bold text-balance">
              Jajan Berdua, Potong Dompet Masing-Masing
            </h3>
            <p className="text-ink-soft mt-2 max-w-[54ch] text-sm leading-[1.6] text-pretty">
              Makan bareng total Rp 100.000 dan bayar masing-masing Rp 50.000?
              Cukup satu orang yang mencatat lewat suara atau manual. Saldo
              dompet kamu dan dompet pasangan langsung berkurang sesuai porsi
              masing-masing tanpa menciptakan hutang.
            </p>
            <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="border-ink flex items-center justify-between gap-2 rounded-2xl border-2 bg-white px-4 py-3">
                <span className="text-ink-soft min-w-0 truncate text-xs font-bold">
                  Dompet Kamu
                </span>
                <span className="font-display text-ink shrink-0 text-base font-bold whitespace-nowrap tabular-nums">
                  -Rp 50.000
                </span>
              </div>
              <div className="border-ink flex items-center justify-between gap-2 rounded-2xl border-2 bg-white px-4 py-3">
                <span className="text-ink-soft min-w-0 truncate text-xs font-bold">
                  Dompet Pasangan
                </span>
                <span className="font-display text-ink shrink-0 text-base font-bold whitespace-nowrap tabular-nums">
                  -Rp 50.000
                </span>
              </div>
            </div>
          </div>

          <div className="sticker-card bg-navy text-cream min-w-0 rounded-3xl p-6 lg:col-span-5">
            <span className="border-ink bg-kuning text-ink inline-block rounded-full border-2 px-3 py-1 text-xs font-extrabold">
              Konfirmasi terima dua arah
            </span>
            <h3 className="font-display mt-3 text-2xl leading-snug font-bold text-balance text-white">
              Patungan Talangan &amp; Dompet Bersama
            </h3>
            <p className="text-soft mt-2 text-sm leading-[1.6] text-pretty">
              Jika salah satu menalangi dulu, porsi 50/50 atau nominal bebas
              langsung tercatat rapi. Saat pasangan melunasi, kamu tinggal klik
              konfirmasi terima agar saldo kedua dompet langsung mutakhir.
            </p>
            <ul className="text-soft mt-5 space-y-2 text-xs font-semibold">
              <li className="flex items-center gap-2">
                <Check
                  aria-hidden="true"
                  className="text-mint h-4 w-4 shrink-0"
                  strokeWidth={2.5}
                />
                <span>Undang pasangan dengan kode singkat</span>
              </li>
              <li className="flex items-center gap-2">
                <Check
                  aria-hidden="true"
                  className="text-mint h-4 w-4 shrink-0"
                  strokeWidth={2.5}
                />
                <span>Dompet pribadi tetap privat sampai dibagikan</span>
              </li>
            </ul>
          </div>
        </div>

        <p className="text-soft mt-5 text-sm font-semibold">
          Pakai sendiri juga nyaman: menu Ruang Pasangan bersifat opsional dan
          tidak mengganggu saat kamu hanya mencatat keuangan pribadi.
        </p>
      </div>
    </section>
  );
}

function ExportAndCtaSection({ isLoggedIn }: { isLoggedIn: boolean }) {
  return (
    <div className="mx-auto max-w-[1320px] px-4 pb-16 sm:px-6 lg:pb-22">
      <section aria-labelledby="heading-ekspor" id="ekspor">
        <div className="mb-5">
          <h2
            className="font-display text-cream text-[clamp(1.65rem,3vw,2.35rem)] leading-[1.18] font-bold tracking-[-0.015em] text-balance"
            id="heading-ekspor"
          >
            Ekspor data &amp; rekap email otomatis.
          </h2>
        </div>

        {/* Compact Horizontal Strip for Export & Email Recaps */}
        <div className="sticker-card divide-ink bg-card grid grid-cols-1 divide-y-2 rounded-3xl md:grid-cols-2 md:divide-x-2 md:divide-y-0">
          <div className="flex items-start gap-4 p-6 sm:p-7">
            <span className="sticker-card-sm bg-mint text-ink flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl">
              <Download
                aria-hidden="true"
                className="h-5 w-5"
                strokeWidth={2.3}
              />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-xl leading-snug font-bold text-balance text-white">
                Ekspor PDF, CSV &amp; JSON kapan saja
              </h3>
              <p className="text-soft mt-1.5 text-sm leading-[1.6] text-pretty">
                Unduh riwayat transaksi per bulan, per rentang tanggal, atau
                keseluruhan dalam format PDF laporan, CSV untuk Excel dan Google
                Sheets, atau cadangan JSON.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-4 p-6 sm:p-7">
            <span className="sticker-card-sm bg-kuning text-ink flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl">
              <Mail aria-hidden="true" className="h-5 w-5" strokeWidth={2.3} />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-xl leading-snug font-bold text-balance text-white">
                Rekap mingguan &amp; bulanan ke email
              </h3>
              <p className="text-soft mt-1.5 text-sm leading-[1.6] text-pretty">
                Nyalakan rangkuman rutin agar total pemasukan, pengeluaran, dan
                kategori terbesar langsung terkirim ke kotak masukmu setiap
                pekan atau awal bulan.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Crisp Final CTA Banner */}
      <section
        aria-labelledby="heading-cta"
        className="sticker-card-lg bg-kuning text-ink mt-8 flex flex-col items-start justify-between gap-6 rounded-[28px] p-6 sm:p-10 lg:flex-row lg:items-center"
      >
        <div className="max-w-xl min-w-0">
          <h2
            className="font-display text-ink text-[clamp(1.75rem,3vw,2.4rem)] leading-[1.15] font-bold tracking-[-0.015em] text-balance"
            id="heading-cta"
          >
            Rapikan catatan uangmu hari ini.
          </h2>
          <p className="mt-2 text-base leading-[1.6] font-semibold text-pretty text-[#2C2836]">
            Daftar dengan akun Google atau email. Dompet Tunai dan 11 kategori
            Bahasa Indonesia langsung siap digunakan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            className="sticker-btn t-btn t-focus t-focus--dark bg-ink inline-flex min-h-[48px] items-center justify-center rounded-full px-6 py-3 text-center text-sm font-extrabold text-white sm:px-7 sm:text-base"
            href={isLoggedIn ? "/dashboard" : "/register"}
          >
            {isLoggedIn ? "Buka Beranda" : "Daftar dengan Google atau Email"}
          </Link>
          {isLoggedIn ? null : (
            <Link
              className="sticker-btn t-btn t-focus t-focus--dark text-ink inline-flex min-h-[48px] items-center justify-center rounded-full bg-white px-6 py-3 text-center text-sm font-extrabold sm:text-base"
              href="/login"
            >
              Masuk
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}

function LandingFooter({ isLoggedIn }: { isLoggedIn: boolean }) {
  return (
    <footer className="bg-topo-navy border-ink text-cream border-t-[3px]">
      <div className="mx-auto max-w-[1320px] px-4 py-12 sm:px-6">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
          <div className="md:col-span-6">
            <Link
              className="t-focus focus-visible:outline-kuning inline-flex items-center gap-2.5 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2"
              href="/"
            >
              <UangkuMascotSticker className="h-9 w-9 shrink-0" />
              <span className="font-display text-2xl font-bold text-white">
                UangKU
              </span>
            </Link>
            <p className="text-soft mt-3 max-w-[42ch] text-sm leading-[1.6]">
              Catatan keuangan harian untuk pribadi dan pasangan dalam Rupiah.
              Rekam suara singkat, kelola banyak dompet, dan ekspor datamu kapan
              saja.
            </p>
          </div>

          <div className="md:col-span-3">
            <p className="font-display text-kuning text-sm font-bold">
              Bagian Halaman
            </p>
            <ul className="text-soft mt-3 space-y-2 text-sm font-semibold">
              {NAV_ANCHORS.map((item) => (
                <li key={item.href}>
                  <a
                    className="t-focus hover:text-kuning focus-visible:outline-kuning inline-block py-0.5 focus-visible:outline-2 focus-visible:outline-offset-2"
                    href={item.href}
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div className="md:col-span-3">
            <p className="font-display text-kuning text-sm font-bold">Akun</p>
            <ul className="text-soft mt-3 space-y-2 text-sm font-semibold">
              {isLoggedIn ? (
                <li>
                  <Link
                    className="t-focus hover:text-kuning focus-visible:outline-kuning inline-block py-0.5 focus-visible:outline-2 focus-visible:outline-offset-2"
                    href="/dashboard"
                  >
                    Buka Beranda
                  </Link>
                </li>
              ) : (
                <>
                  <li>
                    <Link
                      className="t-focus hover:text-kuning focus-visible:outline-kuning inline-block py-0.5 focus-visible:outline-2 focus-visible:outline-offset-2"
                      href="/register"
                    >
                      Buat Akun Gratis
                    </Link>
                  </li>
                  <li>
                    <Link
                      className="t-focus hover:text-kuning focus-visible:outline-kuning inline-block py-0.5 focus-visible:outline-2 focus-visible:outline-offset-2"
                      href="/login"
                    >
                      Masuk
                    </Link>
                  </li>
                  <li>
                    <Link
                      className="t-focus hover:text-kuning focus-visible:outline-kuning inline-block py-0.5 focus-visible:outline-2 focus-visible:outline-offset-2"
                      href="/forgot-password"
                    >
                      Lupa Kata Sandi
                    </Link>
                  </li>
                </>
              )}
            </ul>
          </div>
        </div>

        <div className="text-soft mt-10 flex flex-col items-start justify-between gap-2 border-t border-white/10 pt-6 text-xs font-semibold sm:flex-row sm:items-center">
          <p>&copy; 2026 UangKU. Hak cipta dilindungi.</p>
          <p className="inline-flex items-center gap-1.5">
            <Wallet
              aria-hidden="true"
              className="text-kuning h-3.5 w-3.5 shrink-0"
            />
            <span>Bahasa Indonesia · Mata uang Rupiah (IDR)</span>
          </p>
        </div>
      </div>
    </footer>
  );
}

export default function LandingPage() {
  const { data: session } = useSession();
  const isLoggedIn = Boolean(session?.user);
  const [heroShown, setHeroShown] = useState(false);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      setHeroShown(true);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  return (
    <div className="min-h-dvh overflow-x-clip">
      <a
        className="border-ink bg-kuning text-ink sr-only fixed top-4 left-4 z-[60] rounded-full border-2 px-4 py-2 text-sm font-extrabold focus:not-sr-only focus:outline-2 focus:outline-offset-2 focus:outline-white"
        href="#konten-utama"
      >
        Lompat ke konten utama
      </a>

      <LandingHeader isLoggedIn={isLoggedIn} />

      <main id="konten-utama">
        {/* Hero Section: UangKU First + Interactive Voice & Multi-Wallet Showcase */}
        <section
          aria-labelledby="heading-hero"
          className="mx-auto mt-6 max-w-[1320px] px-4 sm:px-6"
        >
          <div className="sticker-card-lg bg-plum-dots rounded-[28px] px-5 py-8 sm:px-10 sm:py-12 lg:px-12 lg:py-14">
            <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-10">
              {/* Left 6 columns: Typography-led Brand + Ease of Use */}
              <div
                className={`t-stagger min-w-0 lg:col-span-6 ${heroShown ? "is-shown" : ""}`}
              >
                <h1 className="font-display text-balance" id="heading-hero">
                  <span className="t-stagger-line t-stagger-line--1 text-sticker-outline text-kuning block text-[clamp(3rem,6.5vw,4.75rem)] leading-[1.06] font-bold tracking-[-0.02em]">
                    UangKU
                  </span>
                  <span className="t-stagger-line t-stagger-line--2 mt-2 block text-[clamp(1.75rem,3.2vw,2.65rem)] leading-[1.14] font-bold tracking-[-0.015em] text-white">
                    Catat keuangan semudah ngobrol.
                  </span>
                </h1>

                <p className="t-stagger-line t-stagger-line--3 text-soft mt-5 max-w-[56ch] text-base leading-[1.6] font-medium text-pretty sm:text-lg">
                  Cukup rekam suara singkat, atur saldo banyak dompet, catat
                  hutang piutang, hingga kelola uang bareng pasangan dalam satu
                  tempat tanpa ribet hubungkan rekening bank.
                </p>

                <div className="t-stagger-line t-stagger-line--4 mt-7 flex flex-wrap items-center gap-3">
                  <Link
                    className="sticker-btn t-btn t-focus bg-kuning text-ink inline-flex min-h-[48px] items-center justify-center rounded-full px-7 py-3 text-base font-extrabold"
                    data-testid="hero-start-cta"
                    href={isLoggedIn ? "/dashboard" : "/register"}
                  >
                    {isLoggedIn ? "Masuk ke Beranda" : "Buat Akun Gratis"}
                  </Link>
                  {isLoggedIn ? null : (
                    <Link
                      className="sticker-btn t-btn t-focus text-ink inline-flex min-h-[48px] items-center justify-center rounded-full bg-white px-7 py-3 text-base font-extrabold"
                      data-testid="hero-login-cta"
                      href="/login"
                    >
                      Sudah Punya Akun
                    </Link>
                  )}
                </div>

                <ul className="text-soft mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-bold">
                  <li className="inline-flex items-center gap-1.5">
                    <Check
                      aria-hidden="true"
                      className="text-mint h-4 w-4 shrink-0"
                      strokeWidth={2.6}
                    />
                    <span>Gratis dipakai</span>
                  </li>
                  <li className="inline-flex items-center gap-1.5">
                    <Check
                      aria-hidden="true"
                      className="text-mint h-4 w-4 shrink-0"
                      strokeWidth={2.6}
                    />
                    <span>Tanpa hubungkan rekening bank</span>
                  </li>
                  <li className="inline-flex items-center gap-1.5">
                    <Check
                      aria-hidden="true"
                      className="text-mint h-4 w-4 shrink-0"
                      strokeWidth={2.6}
                    />
                    <span>100% Rupiah (IDR)</span>
                  </li>
                </ul>
              </div>

              {/* Right 6 columns: Interactive Live Voice & Multi-Wallet Showcase */}
              <div className="min-w-0 lg:col-span-6">
                <HeroVoiceShowcase />
              </div>
            </div>
          </div>
        </section>

        <EditorialVoiceSection />
        <WalletsShowcaseSection />
        <CoupleShowcaseSection />
        <ExportAndCtaSection isLoggedIn={isLoggedIn} />
      </main>

      <LandingFooter isLoggedIn={isLoggedIn} />
    </div>
  );
}
