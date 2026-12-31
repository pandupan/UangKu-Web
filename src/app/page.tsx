import type { ReactNode } from "react";
import {
  CoupleHeartsSticker,
  UangkuMascotSticker,
} from "@/components/uangku/illustrations";
import { pageMetadata } from "@/lib/site";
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
        <section className={`${WRAP} pb-20`}>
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
        className={`btn ${primary} px-7 text-base in-data-masuk:hidden`}
        data-testid={`${id}-start-cta`}
        href="/register"
      >
        Mulai gratis
      </a>
      <a
        className="btn bg-transparent text-base text-current in-data-masuk:hidden"
        data-testid={`${id}-login-cta`}
        href="/login"
      >
        Sudah punya akun
      </a>
      <a
        className={`btn ${primary} hidden px-7 text-base in-data-masuk:inline-flex`}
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
    "t-focus--dark text-ink hover:bg-ink/8 flex min-h-11 items-center rounded-full px-3 text-[15px] font-bold whitespace-nowrap lg:px-4";
  return (
    <header className="sticky top-3 z-40 mx-auto max-w-[1200px] px-4 md:px-6">
      <div className="sticker-card text-ink flex items-center gap-1 rounded-full bg-white py-1.5 pr-1.5 pl-3">
        <a
          className="t-focus--dark mr-auto flex min-h-11 items-center gap-2 rounded-full"
          href="/"
        >
          <UangkuMascotSticker className="h-9 w-9" />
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
          className={`${link} hidden in-data-masuk:hidden sm:flex`}
          data-testid="landing-login-link"
          href="/login"
        >
          Masuk
        </a>
        <a
          className="btn btn-primary min-h-11 rounded-full whitespace-nowrap in-data-masuk:hidden"
          data-testid="landing-register-link"
          href="/register"
        >
          Mulai gratis
        </a>
        <a
          className="btn btn-primary hidden min-h-11 rounded-full whitespace-nowrap in-data-masuk:inline-flex"
          data-testid="landing-go-dashboard"
          href="/dashboard"
        >
          Buka Beranda
        </a>
        <button
          aria-label="Menu"
          className="t-focus--dark flex h-11 w-11 items-center justify-center rounded-full md:hidden"
          data-testid="landing-mobile-menu-btn"
          popoverTarget={MENU_ID}
          type="button"
        >
          <Icon className="h-6 w-6" name="menu" />
        </button>
      </div>
      <nav
        aria-label="Menu"
        className="sticker-card fixed inset-x-4 top-20 bottom-auto w-auto rounded-3xl bg-white p-3"
        id={MENU_ID}
        popover="auto"
      >
        {SECTIONS.map((section) => (
          <SectionLink className={link} href={section.href} key={section.href}>
            {section.label}
          </SectionLink>
        ))}
        <a className={`${link} in-data-masuk:hidden`} href="/login">
          Masuk
        </a>
      </nav>
    </header>
  );
}

function Hero() {
  return (
    <section className="bg-plum-dots -mt-16 overflow-hidden pt-16">
      <div
        className={`${WRAP} grid items-center gap-12 pt-14 md:grid-cols-[1.1fr_1fr] md:pt-20`}
      >
        <div className="md:pb-20">
          <h1 className="font-display text-[clamp(2.5rem,6vw,4.25rem)] leading-[1.08] font-semibold text-balance">
            {TAGLINE}
          </h1>
          <p className="text-soft mt-5 max-w-[34rem] text-lg text-pretty">
            {DEFINITION}
          </p>
          <div className="mt-8">
            <StartButtons id="hero" />
          </div>
          <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 font-semibold">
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
        </div>
        <div className="h-[430px] md:h-[530px] lg:h-[600px]">
          <PhonePreview />
        </div>
      </div>
    </section>
  );
}

function HowTo() {
  return (
    <section
      className={`${WRAP} grid items-center gap-10 py-20 md:grid-cols-2 md:gap-14`}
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
    <section className={`${WRAP} ${LATER} pb-20`} id="fitur">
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
            title="Bayu belum bayar"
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
      {title} <span className="whitespace-nowrap">{amount}</span>
      <span className="text-muted block text-sm font-medium">{detail}</span>
    </p>
  );
}

function Couple() {
  return (
    <section className={`${WRAP} ${LATER} pb-20`} id="berdua">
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
    <section className={`${WRAP} ${LATER} pb-20`} id="tanya-jawab">
      <h2 className={HEADING}>Tanya jawab</h2>
      <div className="mt-8 grid gap-x-12 gap-y-8 md:grid-cols-2">
        {FAQ.map(({ answer, question }) => (
          <div key={question}>
            <h3 className="font-display text-xl font-semibold">{question}</h3>
            <p className="text-soft mt-2 max-w-[60ch]">{answer}</p>
          </div>
        ))}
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
