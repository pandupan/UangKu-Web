"use client";

import { useEffect } from "react";
import { mutate } from "swr";
import { withNext } from "@/lib/site";
import type { FileUploadResponse } from "./types";

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const REFRESH_EVENT = "uangku:data-refresh";

export class ApiError extends Error {
  code?: string;
  status: number;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
      ...init?.headers,
    },
  });

  let data: Record<string, unknown> | null = null;
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    data = null;
  }

  if (response.status === 401) {
    // Sesi habis atau belum masuk. Muat halaman penuh supaya data lama di memori ikut hilang.
    window.location.replace(
      withNext("/login", window.location.pathname + window.location.search)
    );
  }

  if (!response.ok) {
    const message =
      typeof data?.error === "string"
        ? data.error
        : `Permintaan gagal (${response.status}).`;
    const code = typeof data?.code === "string" ? data.code : undefined;
    throw new ApiError(message, response.status, code);
  }

  return data as T;
}

/** Mengunggah foto lalu mengembalikan kuncinya. Yang terlalu besar ditolak sebelum dikirim. */
export async function uploadPhoto(
  file: File,
  folder: "avatar" | "receipt" | "settlement" | "wallet"
): Promise<string> {
  if (file.size > MAX_PHOTO_BYTES) {
    throw new Error("Fotonya terlalu besar. Pakai yang di bawah 5 MB ya.");
  }
  const body = new FormData();
  body.append("file", file);
  body.append("folder", folder);
  const { key } = await apiFetch<FileUploadResponse>("/api/files/upload", {
    body,
    method: "POST",
  });
  return key;
}

export function getFileUrlFromKey(key: string | null | undefined): string {
  if (!key) {
    return "";
  }
  if (key.startsWith("/api/files/") || key.startsWith("http")) {
    return key;
  }
  return `/api/files/${key
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/")}`;
}

export interface UangkuRefreshDetail {
  savedCount?: number;
  savedDates?: string[];
  source?: "receipt" | "voice" | "manual" | "settle";
}

/** Panggil setelah menyimpan sesuatu: data yang tampil dimuat ulang dan pemberitahuan muncul. */
export function dispatchUangkuRefresh(detail?: UangkuRefreshDetail): void {
  void refreshData();
  window.dispatchEvent(
    new CustomEvent<UangkuRefreshDetail>(REFRESH_EVENT, { detail })
  );
}

/** Memuat ulang semua data API yang sedang tampil. */
export async function refreshData(): Promise<void> {
  await mutate((key) => typeof key === "string" && key.startsWith("/api/"));
}

export function useUangkuRefresh(
  handler: (detail?: UangkuRefreshDetail) => void
): void {
  useEffect(() => {
    const listener = (event: Event) => {
      handler((event as CustomEvent<UangkuRefreshDetail>).detail);
    };
    window.addEventListener(REFRESH_EVENT, listener);
    return () => {
      window.removeEventListener(REFRESH_EVENT, listener);
    };
  }, [handler]);
}

const DIGITS_ONLY_REGEX = /[^\d]/gu;

export function parseIntegerIDR(raw: string): number {
  const cleaned = raw.replace(DIGITS_ONLY_REGEX, "");
  if (!cleaned) {
    return 0;
  }
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isSafeInteger(parsed) ? parsed : 0;
}

export function buildAbsoluteInviteUrl(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  if (typeof window === "undefined") {
    return normalized;
  }
  return `${window.location.origin}${normalized}`;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below for restricted clipboard contexts
    }
  }
  if (typeof document === "undefined") {
    return false;
  }
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "true");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}
