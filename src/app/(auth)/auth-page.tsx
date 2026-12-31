import type { ReactNode } from "react";
import { UangkuMascotSticker } from "@/components/uangku/illustrations";

/** Kerangka halaman akun: formulir di tengah, ditemani maskot di layar lebar. */
export function AuthPage({
  backHref,
  children,
  lead,
  title,
}: {
  backHref?: string;
  children: ReactNode;
  lead?: string;
  title: string;
}) {
  return (
    <div className="md:grid md:min-h-dvh md:grid-cols-2">
      <aside className="bg-plum-dots hidden flex-col items-center justify-center gap-4 p-10 text-center md:flex">
        <UangkuMascotSticker className="h-36 w-36" />
        <p className="font-display text-4xl font-semibold">UangKU</p>
        <p className="text-soft max-w-64 text-lg text-balance">
          Catat uang harian, semudah cerita ke teman.
        </p>
      </aside>
      <main className="mx-auto w-full max-w-md px-5 py-6 md:my-auto">
        {backHref ? (
          <a className="icon-btn" href={backHref}>
            <span className="sr-only">Kembali</span>
            <svg
              aria-hidden="true"
              className="h-6 w-6"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              viewBox="0 0 24 24"
            >
              <path d="m15 18-6-6 6-6" />
            </svg>
          </a>
        ) : null}
        <h1 className="font-display mt-6 text-3xl font-semibold text-balance">
          {title}
        </h1>
        {lead ? <p className="text-soft mt-2">{lead}</p> : null}
        <div className="mt-6 space-y-5">{children}</div>
        <noscript>
          <p className="bg-bata text-ink mt-6 rounded-2xl px-4 py-3 font-semibold">
            Halaman ini butuh JavaScript. Nyalakan dulu di pengaturan browsermu.
          </p>
        </noscript>
      </main>
    </div>
  );
}
