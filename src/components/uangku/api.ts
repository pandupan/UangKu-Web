"use client";

import { useEffect, useState } from "react";
import { mutate } from "swr";
import { withNext } from "@/lib/site";
import type { FileUploadResponse, WalletTypeValue } from "./types";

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

export async function uploadImageFile(
  file: File,
  folder: "receipt" | "settlement" | "avatar" | "wallet"
): Promise<FileUploadResponse> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("folder", folder);

  return await apiFetch<FileUploadResponse>("/api/files/upload", {
    method: "POST",
    body: formData,
  });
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

export function splitEqualIDR(totalAmount: number): {
  partnerShareAmount: number;
  payerShareAmount: number;
} {
  if (totalAmount <= 0) {
    return { payerShareAmount: 0, partnerShareAmount: 0 };
  }
  const partnerShareAmount = Math.floor(totalAmount / 2);
  return {
    payerShareAmount: totalAmount - partnerShareAmount,
    partnerShareAmount,
  };
}

export interface WalletTypeInfo {
  accent: string;
  code: string;
  icon: string;
  label: string;
}

export const WALLET_TYPE_INFO: Record<WalletTypeValue, WalletTypeInfo> = {
  CASH: {
    label: "Tunai",
    code: "TUNAI",
    accent: "#8AE8A8",
    icon: "wallet",
  },
  BANK: {
    label: "Bank",
    code: "BANK",
    accent: "#A78BFA",
    icon: "bank",
  },
  EWALLET: {
    label: "E-Wallet",
    code: "E-WALLET",
    accent: "#E85D26",
    icon: "ewallet",
  },
  INVESTMENT: {
    label: "Sekuritas / Investasi",
    code: "INVESTASI",
    accent: "#60A5FA",
    icon: "investment",
  },
  SHARED: {
    label: "Dompet Bersama",
    code: "BERSAMA",
    accent: "#FFD54F",
    icon: "shared",
  },
};

export function getWalletTypeInfo(type: string): WalletTypeInfo {
  if (type in WALLET_TYPE_INFO) {
    return WALLET_TYPE_INFO[type as WalletTypeValue];
  }
  return WALLET_TYPE_INFO.CASH;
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

export function useModalEntered(open: boolean): boolean {
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    if (!open) {
      setEntered(false);
      return;
    }
    const frameId = requestAnimationFrame(() => {
      setEntered(true);
    });
    return () => cancelAnimationFrame(frameId);
  }, [open]);

  return entered;
}
