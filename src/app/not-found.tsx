import type { Metadata } from "next";
import { MessagePage } from "./_depan/message-page";

export const metadata: Metadata = {
  title: "Halaman tidak ada",
  robots: { index: false },
};

export default function NotFound() {
  return (
    <MessagePage
      text="Mungkin alamatnya salah ketik, atau halamannya sudah pindah."
      title="Halaman ini tidak ada"
    >
      <a
        className="btn btn-primary"
        data-testid="not-found-app"
        href="/dashboard"
      >
        Buka Beranda
      </a>
      <a className="btn" data-testid="not-found-home" href="/">
        Ke halaman depan
      </a>
    </MessagePage>
  );
}
