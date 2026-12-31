"use client";

import type { ReactNode } from "react";
import { useEffect } from "react";

export const MENU_ID = "menu-bagian";

/**
 * Halaman depan sama untuk semua orang. Bila ternyata sudah masuk, tanda di <html>
 * ini membuat CSS mengganti tombol daftar dengan "Buka Beranda".
 */
export function SessionFlag() {
  useEffect(() => {
    fetch("/api/auth/get-session", { priority: "low" })
      .then((response) => response.json() as Promise<{ user?: object } | null>)
      .then((session) => {
        document.documentElement.toggleAttribute(
          "data-masuk",
          Boolean(session?.user)
        );
      })
      .catch(() => undefined);
  }, []);
  return null;
}

/** Tautan ke bagian halaman. Menutup menu HP, yang selebihnya diurus peramban lewat `popover`. */
export function SectionLink({
  children,
  className,
  href,
}: {
  children: ReactNode;
  className: string;
  href: string;
}) {
  return (
    <a
      className={className}
      href={href}
      onClick={() => {
        const menu = document.querySelector<HTMLElement>(`#${MENU_ID}`);
        if (menu?.matches(":popover-open")) {
          menu.hidePopover();
        }
      }}
    >
      {children}
    </a>
  );
}
