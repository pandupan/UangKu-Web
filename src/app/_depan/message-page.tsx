import type { ReactNode } from "react";
import { UangkuMascotSticker } from "@/components/uangku/illustrations";

/** Halaman berisi satu pesan dan jalan keluarnya. */
export function MessagePage({
  children,
  text,
  title,
}: {
  /** Tombol. */
  children: ReactNode;
  text: string;
  title: string;
}) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 px-5 py-10 text-center">
      <UangkuMascotSticker className="h-24 w-24" />
      <h1 className="font-display mt-2 text-3xl font-semibold text-balance">
        {title}
      </h1>
      <p className="text-soft">{text}</p>
      <div className="mt-4 flex flex-wrap justify-center gap-3">{children}</div>
    </main>
  );
}
