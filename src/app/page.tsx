import type { ReactNode } from "react";
import {
  CoupleHeartsSticker,
  UangkuMascotSticker,
} from "@/components/uangku/illustrations";
import {
  ANDROID_ALL_RELEASES_URL,
  ANDROID_DOWNLOAD_PATH,
  pageMetadata,
} from "@/lib/site";
import { MENU_ID, SectionLink, SessionFlag } from "./_depan/client";
import { DEFINITION, FAQ, STRUCTURED_DATA, TAGLINE } from "./_depan/content";
import { Icon } from "./_depan/icon";
import { BudgetBar, PhonePreview } from "./_depan/phone";
import { VoiceDemo } from "./_depan/voice-demo";

export const metadata = pageMetadata({
  title: "UangKU: aplikasi catat keuangan gratis, sendiri atau berdua",
  description:
    "Catat uang masuk, uang keluar, hutang, dan patungan lewat suara, foto struk, atau ketikan. Gratis, berbahasa Indonesia, tanpa menghubungkan rekening bank.",
  path: "/",
});

const SECTIONS = [
  { href: "#cara", label: "Cara pakai" },
  { href: "#fitur", label: "Fitur" },
  { href: "#berdua", label: "Berdua" },
  { href: "#tanya-jawab", label: "Tanya jawab" },
];

const STEPS = [
  {
    title: "Buat akun",
    text: "Cukup email atau akun Google. Dompet Tunai dan 11 kategori sudah siap dipakai.",
  },
  {
    title: "Ceritakan uangnya",
    text: "Ucapkan, foto struknya, atau ketik. Bahasa santai boleh, beberapa catatan sekaligus juga boleh.",
  },
  {
    title: "Cek, lalu simpan",
    text: "Nominal, dompet, kategori, dan tanggal bisa kamu ubah dulu. Saldo baru berubah setelah disimpan.",
  },
];

const WALLETS = [
  { group: "Bank", names: "BCA, Mandiri, BRI, BNI, BSI, SeaBank, Bank Jago" },
  { group: "E-wallet", names: "GoPay, OVO, DANA, ShopeePay, LinkAja" },
  { group: "Investasi", names: "Bibit, Stockbit, Ajaib, Bareksa, Pluang" },
];

const COUPLE_MODES = [
  {
    title: "Bayar sendiri-sendiri",
    text: "Satu orang mencatat, saldo kalian berdua berkurang sesuai bagian masing-masing.",
    rows: [
      ["Bagianmu", "Rp 50.000"],
      ["Bagian pasangan", "Rp 50.000"],
    ],
    note: "Tidak ada yang jadi berhutang.",
  },
  {
    title: "Patungan, satu orang bayar dulu",
    text: "Bagi rata atau atur porsinya. UangKU mengingat siapa yang perlu bayar ke siapa.",
    rows: [
      ["Kamu bayar dulu", "Rp 100.000"],
      ["Pasangan perlu bayar", "Rp 50.000"],
    ],
    note: "Lunas setelah yang menerima uang mengonfirmasi.",
  },
];

const HEADING = "font-display text-3xl font-semibold text-balance sm:text-4xl";
const WRAP = "mx-auto w-full max-w-[1200px] px-5 md:px-6";
/** Bagian di bawah layar pertama baru dihitung tata letaknya saat didekati. */
const LATER = "[contain-intrinsic-size:auto_700px] [content-visibility:auto]";

export default function LandingPage() {
  return (
    <>
      <a className="skip-link" href="#isi">
        Lewati ke isi halaman
      </a>
      <SessionFlag />
      <script
        // biome-ignore lint/security/noDangerouslySetInnerHtml: data tetap milik sendiri, "<" sudah diamankan
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(STRUCTURED_DATA).replaceAll("<", "\\u003c"),
        }}
        type="application/ld+json"
      />
      <Header />
      <main id="isi">
        <Hero />
        <HowTo />
        <Features />
        <Couple />
        <Questions />
        <AndroidSection />
        <section className={`${WRAP} pt-4 pb-20`}>
          <div className="sticker-card-lg bg-kuning text-ink flex flex-wrap items-center justify-between gap-6 rounded-[28px] p-7 sm:p-10">
            <div>
              <h2 className={HEADING}>Tadi beli apa?</h2>
              <p className="mt-2 text-lg font-medium">
                Mulai dari satu catatan kecil. Kopi pagi juga boleh.
              </p>
            </div>
            <StartButtons id="cta" primary="btn-white" />
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}

function Chevron() {
  return (
    <span className="t-learn-chevron">
      <svg
        aria-hidden="true"
        className="h-4 w-4 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2.2"
        viewBox="0 0 16 16"
      >
        <path className="t-learn-arm t-learn-arm-top" d="M6 4L10 8" />
        <path className="t-learn-arm t-learn-arm-bot" d="M10 8L6 12" />
      </svg>
    </span>
  );
}

function DownloadIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="M7 10l5 5 5-5" />
      <path d="M12 15V3" />
    </svg>
  );
}

function SmartphoneIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      <rect height="20" rx="2" ry="2" width="14" x="5" y="2" />
      <path d="M12 18h.01" />
    </svg>
  );
}

/** Dua tombol untuk pengunjung baru, atau satu "Buka Beranda" bila sudah masuk. */
function StartButtons({
  id,
  primary = "btn-primary",
}: {
  id: string;
  primary?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <a
        className={`btn ${primary} t-press px-7 text-base in-data-masuk:hidden`}
        data-testid={`${id}-start-cta`}
        href="/register"
      >
        Mulai gratis
      </a>
      <a
        className="btn t-press t-learn gap-1.5 bg-transparent px-0 text-base text-current in-data-masuk:hidden sm:px-3"
        data-testid={`${id}-login-cta`}
        href="/login"
      >
        Sudah punya akun
        <Chevron />
      </a>
      <a
        className={`btn ${primary} t-press hidden px-7 text-base in-data-masuk:inline-flex`}
        data-testid={`${id}-dashboard-cta`}
        href="/dashboard"
      >
        Buka Beranda
      </a>
    </div>
  );
}

function Header() {
  const link =
    "focus-dark t-press text-ink hover:bg-ink/8 flex min-h-11 items-center rounded-full px-3 text-[15px] font-bold whitespace-nowrap md:px-2 lg:px-3 xl:px-4";
  return (
    <header className="sticky top-0 z-40 mx-auto max-w-[1200px] px-4 pt-3 md:px-6">
      <div className="sticker-card text-ink flex items-center gap-1 rounded-full bg-white py-1.5 pr-1.5 pl-3">
        <a
          className="focus-dark t-press mr-auto flex min-h-11 items-center gap-2 rounded-full"
          href="/"
        >
          <UangkuMascotSticker className="h-9 w-9 shrink-0" />
          <span className="font-display text-xl font-semibold max-[359px]:sr-only">
            UangKU
          </span>
        </a>
        <nav aria-label="Bagian halaman" className="hidden md:flex">
          {SECTIONS.map((section) => (
            <SectionLink
              className={link}
              href={section.href}
              key={section.href}
            >
              {section.label}
            </SectionLink>
          ))}
        </nav>
        <a
          aria-label="Unduh APK Android"
          className="focus-dark t-press text-ink hover:bg-ink/8 hidden min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-full text-[15px] font-bold whitespace-nowrap md:inline-flex md:w-11 md:px-0 lg:w-auto lg:pr-3.5 lg:pl-3"
          data-testid="landing-download-apk"
          href={ANDROID_DOWNLOAD_PATH}
          title="Unduh APK Android"
        >
          <DownloadIcon className="h-4 w-4" />
          <span className="hidden lg:inline">Unduh APK</span>
        </a>
        <a
          className={`${link} hidden in-data-masuk:hidden sm:flex`}
          data-testid="landing-login-link"
          href="/login"
        >
          Masuk
        </a>
        <a
          className="btn btn-primary t-press min-h-11 rounded-full whitespace-nowrap in-data-masuk:hidden md:px-3.5 lg:px-[18px]"
          data-testid="landing-register-link"
          href="/register"
        >
          Mulai gratis
        </a>
        <a
          className="btn btn-primary t-press hidden min-h-11 rounded-full whitespace-nowrap in-data-masuk:inline-flex md:px-3.5 lg:px-[18px]"
          data-testid="landing-go-dashboard"
          href="/dashboard"
        >
          Buka Beranda
        </a>
        <button
          aria-label="Menu"
          className="focus-dark t-press t-press--icon flex h-11 w-11 items-center justify-center rounded-full md:hidden"
          data-testid="landing-mobile-menu-btn"
          popoverTarget={MENU_ID}
          type="button"
        >
          <Icon className="h-6 w-6" name="menu" />
        </button>
      </div>
      <nav
        aria-label="Menu"
        className="sticker-card fixed inset-x-4 top-20 bottom-auto w-auto overscroll-contain rounded-3xl bg-white p-3"
        id={MENU_ID}
        popover="auto"
      >
        {SECTIONS.map((section) => (
          <SectionLink className={link} href={section.href} key={section.href}>
            {section.label}
          </SectionLink>
        ))}
        <a
          className={`${link} justify-between gap-2`}
          data-testid="landing-mobile-download-apk"
          href={ANDROID_DOWNLOAD_PATH}
        >
          Unduh APK Android
          <DownloadIcon className="h-4 w-4" />
        </a>
        <a className={`${link} in-data-masuk:hidden`} href="/login">
          Masuk
        </a>
      </nav>
    </header>
  );
}

function Hero() {
  return (
    <section className="bg-plum-dots -mt-[76px] mb-10 overflow-hidden pt-[76px] md:mb-12">
      <div
        className={`${WRAP} grid items-center gap-10 pt-8 pb-10 md:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)] md:gap-12 md:pt-10 md:pb-12`}
      >
        <div className="t-stagger min-w-0">
          <h1 className="t-stagger-line t-stagger-line--1 font-display text-[clamp(2.5rem,5.4vw,4.1rem)] leading-[1.06] font-semibold text-balance">
            {TAGLINE}
          </h1>
          <p className="t-stagger-line t-stagger-line--2 text-soft mt-5 max-w-[34rem] text-lg text-pretty">
            {DEFINITION}
          </p>
          <div className="t-stagger-line t-stagger-line--3 mt-7">
            <StartButtons id="hero" />
          </div>
          <ul className="t-stagger-line t-stagger-line--4 mt-7 flex flex-wrap gap-x-6 gap-y-2.5 font-semibold">
            {[
              "Semua fitur gratis",
              "Tanpa hubungkan rekening bank",
              "Langsung dari browser HP",
            ].map((fact) => (
              <li className="flex items-center gap-2" key={fact}>
                <Icon className="text-mint h-5 w-5" name="check" />
                {fact}
              </li>
            ))}
          </ul>
          <div className="mt-6">
            <a
              className="t-press bg-canvas/80 text-cream hover:bg-card hover:border-mint/50 inline-flex min-h-11 max-w-full items-center gap-2 rounded-full border border-white/15 py-2 pr-4 pl-3.5 text-sm leading-snug font-bold"
              data-testid="hero-download-apk"
              href={ANDROID_DOWNLOAD_PATH}
            >
              <DownloadIcon className="text-mint h-4 w-4" />
              <span className="min-w-0">Unduh aplikasi Android (APK)</span>
            </a>
          </div>
        </div>
        <div className="min-w-0">
          <PhonePreview />
        </div>
      </div>
    </section>
  );
}

function HowTo() {
  return (
    <section
      className={`${WRAP} grid scroll-mt-6 items-center gap-10 pt-4 pb-16 md:grid-cols-2 md:gap-14`}
      id="cara"
    >
      <div>
        <h2 className={HEADING}>Tiga langkah, uangmu tercatat</h2>
        <ol className="mt-8 space-y-7">
          {STEPS.map((step, index) => (
            <li className="flex gap-4" key={step.title}>
              <span className="sticker-card-sm bg-kuning text-ink font-display flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-xl font-semibold">
                {index + 1}
              </span>
              <div>
                <h3 className="font-display text-xl font-semibold">
                  {step.title}
                </h3>
                <p className="text-soft mt-1">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
      <VoiceDemo />
    </section>
  );
}

function Features() {
  return (
    <section className={`${WRAP} ${LATER} scroll-mt-6 pt-4 pb-16`} id="fitur">
      <h2 className={HEADING}>Yang bisa kamu catat dan pantau</h2>
      <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Feature
          className="md:col-span-2"
          text="Isi saldonya sendiri, lalu saldo mengikuti catatanmu. Pindah uang antar dompet tidak dihitung sebagai pengeluaran."
          title="Semua dompet di satu layar"
        >
          <dl className="grid gap-3 sm:grid-cols-3">
            {WALLETS.map(({ group, names }) => (
              <div className="bg-raised rounded-2xl px-4 py-3" key={group}>
                <dt className="font-bold">{group}</dt>
                <dd className="text-soft text-[15px]">{names}</dd>
              </div>
            ))}
          </dl>
          <p className="text-muted mt-3 text-sm">
            Ikonnya sudah tersedia, dan dompet lain bisa kamu buat dengan foto
            sendiri. UangKU tidak bekerja sama dengan merek-merek ini.
          </p>
        </Feature>
        <Feature
          text="Pasang batas per kategori. Warnanya berubah saat hampir habis atau lewat."
          title="Anggaran bulanan"
        >
          <BudgetBar />
        </Feature>
        <Feature
          text="Catat siapa yang belum bayar, lalu tandai lunas. Teman yang terhubung lewat kode atau QR ikut mengonfirmasi."
          title="Hutang dan piutang"
        >
          <Example
            amount="Rp 150.000"
            detail="Sejak 26 Desember"
            title="Irsa belum bayar"
          />
        </Feature>
        <Feature
          text="Foto struk belanja, nota warung, atau bukti transfer. Isinya terbaca jadi catatan yang siap kamu cek."
          title="Foto struk"
        >
          <Example
            amount="Rp 87.500"
            detail="Belanja, dari Tunai"
            title="Toko Berkah"
          />
        </Feature>
        <Feature
          text="Gaji, kos, atau langganan tercatat sendiri tiap hari, minggu, atau bulan."
          title="Transaksi berulang"
        >
          <Example
            amount="Rp 1.200.000"
            detail="Tiap tanggal 1, dari BCA"
            title="Bayar kos"
          />
        </Feature>
        <Feature
          className="md:col-span-2 lg:col-span-3"
          text="Unduh laporan PDF, CSV untuk Excel dan Google Sheets, atau JSON. Kalau mau, rekap mingguan dan bulanan dikirim ke emailmu."
          title="Laporan dan rekap"
        />
      </div>
    </section>
  );
}

function Feature({
  children,
  className = "",
  text,
  title,
}: {
  children?: ReactNode;
  className?: string;
  text: string;
  title: string;
}) {
  return (
    <div className={`panel flex flex-col sm:p-6 ${className}`}>
      <h3 className="font-display text-xl font-semibold">{title}</h3>
      <p className="text-soft mt-2 mb-4 max-w-[70ch] last:mb-0">{text}</p>
      {children}
    </div>
  );
}

function Example({
  amount,
  detail,
  title,
}: {
  amount: string;
  detail: string;
  title: string;
}) {
  return (
    <p className="bg-raised mt-auto rounded-2xl px-4 py-3 font-bold">
      {title} <span className="whitespace-nowrap tabular-nums">{amount}</span>
      <span className="text-muted block text-sm font-medium">{detail}</span>
    </p>
  );
}

function Couple() {
  return (
    <section className={`${WRAP} ${LATER} scroll-mt-6 pt-4 pb-16`} id="berdua">
      <div className="sticker-card-lg bg-plum-dots rounded-[28px] p-6 sm:p-10">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
          <CoupleHeartsSticker className="h-24 w-28 shrink-0" />
          <div className="min-w-0 flex-1 basis-80">
            <h2 className={HEADING}>Urus uang berdua tanpa saling tebak</h2>
            <p className="text-soft mt-2 max-w-[60ch]">
              Undang pasangan dengan kode singkat, lalu pakai Dompet Bersama.
              Dompet pribadimu tetap tertutup sampai kamu sendiri yang
              membagikannya.
            </p>
          </div>
        </div>
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {COUPLE_MODES.map((mode) => (
            <div
              className="sticker-card bg-cream text-ink rounded-3xl p-5 sm:p-6"
              key={mode.title}
            >
              <h3 className="font-display text-xl font-semibold">
                {mode.title}
              </h3>
              <p className="text-ink-soft mt-1.5">{mode.text}</p>
              <p className="mt-4 text-sm font-semibold">
                Contoh makan berdua{" "}
                <span className="whitespace-nowrap">Rp 100.000</span>
              </p>
              <dl className="divide-ink/15 divide-y">
                {mode.rows.map(([who, amount]) => (
                  <div
                    className="flex justify-between gap-3 py-2 font-bold"
                    key={who}
                  >
                    <dt>{who}</dt>
                    <dd className="whitespace-nowrap">{amount}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-ink-soft mt-2 text-sm">{mode.note}</p>
            </div>
          ))}
        </div>
        <p className="text-soft mt-6">
          Mencatat sendiri saja? Fitur pasangan tidak akan mengganggu.
        </p>
      </div>
    </section>
  );
}

function Questions() {
  return (
    <section
      className={`${WRAP} ${LATER} scroll-mt-6 pt-4 pb-16`}
      id="tanya-jawab"
    >
      <h2 className={HEADING}>Tanya jawab</h2>
      <div className="mt-8 grid gap-4 md:grid-cols-2 md:gap-5">
        {FAQ.map(({ answer, question }) => (
          <article className="depan-faq-card min-w-0" key={question}>
            <h3 className="font-display text-xl font-semibold text-balance">
              {question}
            </h3>
            <p className="text-soft mt-2.5 max-w-[60ch] text-[15px] leading-relaxed text-pretty">
              {answer}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}

function AndroidSection() {
  return (
    <section
      className={`${WRAP} ${LATER} scroll-mt-6 pt-4 pb-16`}
      id="android"
    >
      <div className="bg-card flex flex-col gap-6 rounded-[28px] border border-transparent p-6 shadow-[0_0_0_1px_rgb(255_255_255/0.08),0_14px_32px_-20px_rgb(0_0_0/0.75)] sm:p-10 md:flex-row md:items-center md:justify-between md:gap-10">
        <div className="flex min-w-0 flex-1 flex-col items-start gap-4 sm:flex-row sm:gap-5">
          <span className="bg-raised text-mint flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/10 sm:h-14 sm:w-14">
            <SmartphoneIcon className="h-6 w-6 sm:h-7 sm:w-7" />
          </span>
          <div className="min-w-0">
            <h2 className={HEADING}>Pakai juga di HP Android</h2>
            <p className="text-soft mt-2.5 max-w-[58ch] text-[15px] leading-relaxed text-pretty sm:text-base">
              Pasang APK resmi terbaru dari GitHub Releases untuk Android 7.0 ke
              atas. Bisa masuk dengan Google, mencatat lewat suara, dan foto
              struk langsung dari HP.
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-3 md:flex-col md:items-start lg:flex-row lg:items-center">
          <a
            className="btn btn-mint t-press pr-6 pl-5 text-base whitespace-nowrap"
            data-testid="section-download-apk"
            href={ANDROID_DOWNLOAD_PATH}
          >
            <DownloadIcon className="h-5 w-5" />
            Unduh APK Android
          </a>
          <a
            className="btn t-press t-learn text-soft hover:text-cream gap-1.5 bg-transparent px-0 text-base whitespace-nowrap sm:px-3"
            href={ANDROID_ALL_RELEASES_URL}
            rel="noopener noreferrer"
            target="_blank"
          >
            Lihat semua rilis
            <Chevron />
          </a>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="bg-navy">
      <div
        className={`${WRAP} flex flex-wrap items-center justify-between gap-x-8 gap-y-4 py-10`}
      >
        <p className="flex items-center gap-2.5">
          <UangkuMascotSticker className="h-9 w-9" />
          <span className="text-soft">
            © 2026 UangKU. Bahasa Indonesia, mata uang Rupiah.
          </span>
        </p>
        <nav aria-label="Tautan bawah" className="flex flex-wrap gap-x-6">
          {SECTIONS.map((section) => (
            <a className="text-link" href={section.href} key={section.href}>
              {section.label}
            </a>
          ))}
          <a className="text-link" href={ANDROID_DOWNLOAD_PATH}>
            Unduh APK
          </a>
          <a className="text-link" href="/register">
            Daftar
          </a>
          <a className="text-link" href="/login">
            Masuk
          </a>
          <a className="text-link" href="/forgot-password">
            Lupa kata sandi
          </a>
        </nav>
      </div>
    </footer>
  );
}
