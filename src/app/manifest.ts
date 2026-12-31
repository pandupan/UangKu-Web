import type { MetadataRoute } from "next";

type Icon = NonNullable<MetadataRoute.Manifest["icons"]>[number];

function icon(src: string, size: number, purpose: Icon["purpose"]): Icon {
  return { src, sizes: `${size}x${size}`, type: "image/png", purpose };
}

/** Yang "maskable" berlatar penuh dengan koin di tengah, jadi aman dipotong Android. */
const ICONS = [
  icon("/icon-192.png", 192, "any"),
  icon("/icon-512.png", 512, "any"),
  icon("/icon-maskable-192.png", 192, "maskable"),
  icon("/icon-512.png", 512, "maskable"),
];

function shortcut(name: string, shortName: string, url: string) {
  return { name, short_name: shortName, url, icons: ICONS.slice(0, 1) };
}

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/dashboard",
    name: "UangKU",
    short_name: "UangKU",
    description:
      "Catat uang masuk, uang keluar, hutang, dan patungan lewat suara, foto struk, atau ketikan.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#161618",
    theme_color: "#FFD54F",
    lang: "id",
    categories: ["finance"],
    icons: ICONS,
    shortcuts: [
      shortcut("Catat pakai suara", "Suara", "/dashboard?voice=1"),
      shortcut("Foto struk", "Struk", "/dashboard?receipt=1"),
      shortcut("Lihat transaksi", "Transaksi", "/transactions"),
      shortcut("Teman", "Teman", "/friends"),
    ],
  };
}
