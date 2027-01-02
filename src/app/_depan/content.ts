import { SITE_URL } from "@/lib/site";

export const TAGLINE = "Catat uang harian, semudah cerita ke teman";

/** Definisi satu kalimat. Dipakai di halaman, di hasil pencarian, dan di data terstruktur. */
export const DEFINITION =
  "UangKU adalah aplikasi web gratis berbahasa Indonesia untuk mencatat uang masuk, uang keluar, hutang, dan piutang, sendiri atau berdua dengan pasangan.";

/** Setiap jawaban harus cocok dengan perilaku aplikasi. Ubah `updated` di `lib/site.ts` bila diubah. */
export const FAQ = [
  {
    question: "Apa itu UangKU?",
    answer: `${DEFINITION} Caranya: ucapkan, foto struknya, atau ketik, lalu cek dan simpan.`,
  },
  {
    question: "Apakah UangKU benar-benar gratis?",
    answer:
      "Ya. Semua fiturnya bisa dipakai tanpa membayar dan tanpa memasukkan kartu.",
  },
  {
    question: "Apakah UangKU terhubung ke rekening bank?",
    answer:
      "Tidak. UangKU tidak pernah meminta PIN, kata sandi, atau akses ke rekeningmu. Saldo awal kamu isi sendiri, lalu berubah mengikuti catatanmu.",
  },
  {
    question: "Apakah rekaman suara dan foto struk disimpan?",
    answer:
      "Tidak kami simpan. Rekaman diubah jadi teks oleh layanan Cloudflare, lalu teks atau foto struknya dibaca oleh layanan Google supaya jadi catatan. Foto hanya tersimpan kalau kamu sendiri melampirkannya sebagai bukti.",
  },
  {
    question: "Apakah pasangan bisa melihat semua uangku?",
    answer:
      "Tidak. Pasangan hanya melihat Dompet Bersama, dompet yang kamu bagikan, dan catatan yang kamu bagi dengannya. Dompet lain tetap hanya bisa kamu lihat.",
  },
  {
    question: "Bisakah dipakai di HP tanpa memasang aplikasi?",
    answer:
      "Bisa. Buka lewat browser di HP atau laptop, asalkan ada internet. Supaya terbuka seperti aplikasi, pilih “Tambahkan ke layar utama” di menu browsermu. Kalau lebih suka aplikasi terpasang, unduh APK Android resmi dari tautan di halaman ini.",
  },
  {
    question: "Bagaimana kalau aku salah catat?",
    answer:
      "Ubah atau hapus saja, saldo dompetmu ikut dihitung ulang. Hasil dari suara dan foto struk juga selalu kamu cek dulu sebelum disimpan.",
  },
  {
    question: "Bisakah datanya diunduh?",
    answer:
      "Bisa, kapan saja. Pilih laporan PDF, CSV untuk Excel dan Google Sheets, atau JSON, untuk satu bulan, rentang tanggal, atau semuanya.",
  },
];

const ORGANIZATION = { "@id": `${SITE_URL}/#organization` };

export const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: `${SITE_URL}/`,
      name: "UangKU",
      inLanguage: "id",
      publisher: ORGANIZATION,
    },
    {
      "@type": "Organization",
      ...ORGANIZATION,
      name: "UangKU",
      url: `${SITE_URL}/`,
      logo: `${SITE_URL}/icon-512.png`,
    },
    {
      "@type": ["SoftwareApplication", "WebApplication"],
      "@id": `${SITE_URL}/#app`,
      name: "UangKU",
      url: `${SITE_URL}/`,
      description: DEFINITION,
      image: `${SITE_URL}/og-image.png?v=2`,
      applicationCategory: "FinanceApplication",
      operatingSystem: "Web, Android",
      browserRequirements: "Butuh JavaScript dan koneksi internet",
      inLanguage: "id",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "IDR" },
      publisher: ORGANIZATION,
    },
    {
      "@type": "FAQPage",
      "@id": `${SITE_URL}/#tanya-jawab`,
      inLanguage: "id",
      mainEntity: FAQ.map(({ answer, question }) => ({
        "@type": "Question",
        name: question,
        acceptedAnswer: { "@type": "Answer", text: answer },
      })),
    },
  ],
};
