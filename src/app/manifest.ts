import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "UangKU",
    short_name: "UangKU",
    description:
      "Aplikasi pencatatan keuangan pribadi dan pasangan berbahasa Indonesia dengan catatan suara, multi-dompet, hutang piutang, ruang pasangan, teman, dan laporan PDF.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#161618",
    theme_color: "#FFD54F",
    lang: "id",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Catat Suara",
        short_name: "Suara",
        description: "Catat transaksi cepat lewat suara",
        url: "/dashboard?voice=1",
        icons: [
          {
            src: "/icon-192.png",
            sizes: "192x192",
            type: "image/png",
          },
        ],
      },
      {
        name: "Riwayat Transaksi",
        short_name: "Transaksi",
        description: "Lihat daftar transaksi, hutang, dan piutang",
        url: "/transactions",
        icons: [
          {
            src: "/icon-192.png",
            sizes: "192x192",
            type: "image/png",
          },
        ],
      },
      {
        name: "Teman",
        short_name: "Teman",
        description: "Tambah teman dan pantau hutang piutang",
        url: "/friends",
        icons: [
          {
            src: "/icon-192.png",
            sizes: "192x192",
            type: "image/png",
          },
        ],
      },
    ],
  };
}
