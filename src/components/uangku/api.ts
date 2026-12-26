"use client";

import { useEffect } from "react";
import type { FileUploadResponse } from "./types";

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
    credentials: "include",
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
  folder: "receipt" | "settlement" | "avatar"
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

export function dispatchUangkuRefresh(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(REFRESH_EVENT));
  }
}

export function useUangkuRefresh(handler: () => void): void {
  useEffect(() => {
    window.addEventListener(REFRESH_EVENT, handler);
    return () => {
      window.removeEventListener(REFRESH_EVENT, handler);
    };
  }, [handler]);
}

export function getCurrentMonthKey(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

export function getTodayDateInput(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const INDONESIAN_MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const INDONESIAN_MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

export function formatMonthLabel(monthKey: string): string {
  const parts = monthKey.split("-");
  if (parts.length !== 2) {
    return monthKey;
  }
  const [year, monthPart] = parts;
  const monthIdx = Number.parseInt(monthPart, 10) - 1;
  const label = INDONESIAN_MONTHS[monthIdx];
  return label ? `${label} ${year}` : monthKey;
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [yStr, mStr] = monthKey.split("-");
  const year = Number.parseInt(yStr ?? "", 10);
  const month = Number.parseInt(mStr ?? "", 10);
  if (!(Number.isFinite(year) && Number.isFinite(month))) {
    return getCurrentMonthKey();
  }
  const date = new Date(year, month - 1 + deltaMonths, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function formatDateID(dateStr: string): string {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) {
    return dateStr;
  }
  const day = date.getDate();
  const month = INDONESIAN_MONTHS_SHORT[date.getMonth()] ?? "";
  const year = date.getFullYear();
  return `${day} ${month} ${year}`;
}

const ISO_DATE_INPUT_REGEX = /^\d{4}-\d{2}-\d{2}$/u;

export function formatDateInputValue(dateStr: string): string {
  if (ISO_DATE_INPUT_REGEX.test(dateStr)) {
    return dateStr;
  }
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) {
    return getTodayDateInput();
  }
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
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
