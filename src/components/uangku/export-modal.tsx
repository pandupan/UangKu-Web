"use client";

import { Download, FileJson, FileSpreadsheet, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { formatMonthLabel, getCurrentMonthKey, shiftMonthKey } from "./api";
import { getTodayWibYmd, StickerDatePicker } from "./sticker-date-picker";
import type { StickerSelectOption } from "./sticker-select";
import { StickerSelect } from "./sticker-select";

export interface ExportModalProps {
  defaultMonth: string;
  onClose: () => void;
  open: boolean;
}

type ExportScope = "month" | "range" | "all";
type ExportFormat = "csv" | "json";
type ModalVisualState = "closed" | "open" | "closing";

const MODAL_CLOSE_MS = 150;
const MONTH_KEY_REGEX = /^\d{4}-\d{2}$/u;
const TRAILING_QUOTE_REGEX = /"$/u;
const CONTENT_DISPOSITION_FILENAME_REGEX =
  /filename\*?=(?:UTF-8''|")?(?<filename>[^";\n]+)/iu;

function getModalStateClass(state: ModalVisualState): string {
  if (state === "open") {
    return "is-open";
  }
  if (state === "closing") {
    return "is-closing";
  }
  return "";
}

function buildExportRequest(params: {
  endDate: string;
  format: ExportFormat;
  month: string;
  scope: ExportScope;
  startDate: string;
}): { error: string | null; fallbackFilename: string; url: string } {
  if (params.scope === "range") {
    if (!(params.startDate && params.endDate)) {
      return {
        error: "Pilih tanggal mulai dan tanggal selesai terlebih dahulu.",
        fallbackFilename: "",
        url: "",
      };
    }
    if (params.startDate > params.endDate) {
      return {
        error: "Tanggal mulai tidak boleh melebihi tanggal selesai.",
        fallbackFilename: "",
        url: "",
      };
    }
  }

  const query = new URLSearchParams();
  query.set("scope", params.scope);
  query.set("format", params.format);

  let label = "semua";
  if (params.scope === "month") {
    query.set("month", params.month);
    label = params.month;
  } else if (params.scope === "range") {
    query.set("startDate", params.startDate);
    query.set("endDate", params.endDate);
    label = `${params.startDate}-sd-${params.endDate}`;
  }

  return {
    error: null,
    fallbackFilename: `uangku-ekspor-${label}.${params.format}`,
    url: `/api/export?${query.toString()}`,
  };
}

async function readExportErrorMessage(response: Response): Promise<string> {
  const fallback = `Gagal mengekspor data (${response.status}).`;
  try {
    const payload = (await response.json()) as { error?: unknown };
    if (typeof payload.error === "string" && payload.error.trim()) {
      return payload.error;
    }
  } catch {
    return fallback;
  }
  return fallback;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

function resolveInitialMonth(defaultMonth: string): string {
  if (MONTH_KEY_REGEX.test(defaultMonth)) {
    return defaultMonth;
  }
  return getCurrentMonthKey();
}

function getMonthStartDate(monthKey: string): string {
  if (MONTH_KEY_REGEX.test(monthKey)) {
    return `${monthKey}-01`;
  }
  return `${getCurrentMonthKey()}-01`;
}

function extractFilenameFromHeader(
  headerValue: string | null,
  fallback: string
): string {
  if (!headerValue) {
    return fallback;
  }
  const match = CONTENT_DISPOSITION_FILENAME_REGEX.exec(headerValue);
  const raw = match?.groups?.filename?.trim().replace(TRAILING_QUOTE_REGEX, "");
  if (!raw) {
    return fallback;
  }
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function ExportModal({ open, onClose, defaultMonth }: ExportModalProps) {
  const [mounted, setMounted] = useState(open);
  const [visualState, setVisualState] = useState<ModalVisualState>(
    open ? "open" : "closed"
  );

  const initialMonth = useMemo(
    () => resolveInitialMonth(defaultMonth),
    [defaultMonth]
  );

  const [scope, setScope] = useState<ExportScope>("month");
  const [month, setMonth] = useState(initialMonth);
  const [startDate, setStartDate] = useState(() =>
    getMonthStartDate(initialMonth)
  );
  const [endDate, setEndDate] = useState(() => getTodayWibYmd());
  const [format, setFormat] = useState<ExportFormat>("csv");
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openFrameRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (openFrameRef.current !== null) {
      cancelAnimationFrame(openFrameRef.current);
      openFrameRef.current = null;
    }
  }, []);

  useEffect(() => {
    clearTimers();
    if (open) {
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      const nextMonth = resolveInitialMonth(defaultMonth);
      setMonth(nextMonth);
      setStartDate(getMonthStartDate(nextMonth));
      setEndDate(getTodayWibYmd());
      setError(null);
      setSuccessMessage(null);

      setMounted(true);
      setVisualState("closed");
      openFrameRef.current = requestAnimationFrame(() => {
        setVisualState("open");
        closeBtnRef.current?.focus();
        openFrameRef.current = null;
      });
      return;
    }

    setVisualState((prev) => (prev === "closed" ? prev : "closing"));
    closeTimerRef.current = setTimeout(() => {
      setVisualState("closed");
      setMounted(false);
      previousFocusRef.current?.focus();
      closeTimerRef.current = null;
    }, MODAL_CLOSE_MS);
  }, [clearTimers, defaultMonth, open]);

  useEffect(() => clearTimers, [clearTimers]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !downloading) {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [downloading, onClose, open]);

  const monthOptions = useMemo<StickerSelectOption[]>(() => {
    const current = getCurrentMonthKey();
    const seen = new Set<string>();
    const list: StickerSelectOption[] = [];

    const addMonth = (key: string) => {
      if (!MONTH_KEY_REGEX.test(key) || seen.has(key)) {
        return;
      }
      seen.add(key);
      list.push({
        value: key,
        label: formatMonthLabel(key),
        subtitle: key,
      });
    };

    addMonth(initialMonth);
    for (let i = 0; i < 24; i += 1) {
      addMonth(shiftMonthKey(current, -i));
    }

    list.sort((a, b) => b.value.localeCompare(a.value));
    return list;
  }, [initialMonth]);

  if (!mounted) {
    return null;
  }

  async function handleDownload(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSuccessMessage(null);

    const request = buildExportRequest({
      scope,
      month,
      startDate,
      endDate,
      format,
    });
    if (request.error) {
      setError(request.error);
      return;
    }

    setDownloading(true);
    try {
      const response = await fetch(request.url, {
        method: "GET",
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error(await readExportErrorMessage(response));
      }

      const blob = await response.blob();
      const filename = extractFilenameFromHeader(
        response.headers.get("Content-Disposition"),
        request.fallbackFilename
      );
      triggerBlobDownload(blob, filename);
      setSuccessMessage(`Berhasil mengunduh ${filename}.`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Terjadi kendala saat menyiapkan file ekspor."
      );
    } finally {
      setDownloading(false);
    }
  }

  const stateClass = getModalStateClass(visualState);

  return (
    <div
      aria-labelledby="export-modal-title"
      aria-modal="true"
      className={`t-modal-backdrop ${stateClass} fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4`}
      data-testid="export-modal"
      role="dialog"
    >
      <button
        aria-label="Tutup modal ekspor data"
        className="fixed inset-0 cursor-default bg-transparent"
        disabled={downloading}
        onClick={onClose}
        tabIndex={-1}
        type="button"
      />
      <div
        className={`t-modal ${stateClass} sticker-card-lg relative z-10 flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-[#222226] text-[#FAF8F4]`}
      >
        {/* Header */}
        <div className="bg-plum-dots flex items-center justify-between gap-3 border-b-[2.5px] border-[#111111] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[#111111] bg-[#FFD54F] text-[#111111] shadow-[2px_2px_0_#111111]"
            >
              <Download className="h-4 w-4" strokeWidth={2.5} />
            </span>
            <div>
              <h2
                className="font-display text-xl leading-tight font-bold text-white"
                id="export-modal-title"
              >
                Ekspor Riwayat Transaksi
              </h2>
              <p className="text-xs font-medium text-[#D8D3E6]">
                Unduh catatan keuanganmu untuk arsip atau olah di spreadsheet.
              </p>
            </div>
          </div>

          <button
            aria-label="Tutup modal ekspor data"
            className="sticker-btn t-btn t-btn--icon t-focus flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-[#111111]"
            disabled={downloading}
            onClick={onClose}
            ref={closeBtnRef}
            type="button"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <form
          className="space-y-5 overflow-y-auto overscroll-contain p-5"
          onSubmit={handleDownload}
        >
          {/* Rentang Data */}
          <fieldset className="space-y-2.5">
            <legend className="text-xs font-bold text-[#FAF8F4]">
              Rentang Data
            </legend>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "month", label: "Per Bulan" },
                  { id: "range", label: "Per Periode" },
                  { id: "all", label: "Keseluruhan" },
                ] as const
              ).map((item) => {
                const active = scope === item.id;
                return (
                  <button
                    aria-pressed={active}
                    className={`sticker-btn t-btn t-focus min-h-[42px] rounded-2xl px-3 py-2 text-xs font-extrabold ${
                      active
                        ? "bg-[#FFD54F] text-[#111111]"
                        : "bg-[#161618] text-[#FAF8F4] hover:bg-[#2B2B34]"
                    }`}
                    data-testid={`export-scope-${item.id}`}
                    key={item.id}
                    onClick={() => {
                      setScope(item.id);
                      setError(null);
                      setSuccessMessage(null);
                    }}
                    type="button"
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            {scope === "month" ? (
              <div className="pt-1">
                <StickerSelect
                  id="export-month-select"
                  label="Pilih Bulan"
                  onChange={(val) => {
                    setMonth(val);
                    setSuccessMessage(null);
                  }}
                  options={monthOptions}
                  searchable
                  triggerTestId="export-month-select"
                  value={month}
                />
              </div>
            ) : null}

            {scope === "range" ? (
              <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                <StickerDatePicker
                  id="export-start-date"
                  label="Tanggal Mulai"
                  maxDate={endDate || undefined}
                  onChange={(val) => {
                    setStartDate(val);
                    setError(null);
                    setSuccessMessage(null);
                  }}
                  testId="export-start-date"
                  value={startDate}
                />
                <StickerDatePicker
                  id="export-end-date"
                  label="Tanggal Selesai"
                  minDate={startDate || undefined}
                  onChange={(val) => {
                    setEndDate(val);
                    setError(null);
                    setSuccessMessage(null);
                  }}
                  testId="export-end-date"
                  value={endDate}
                />
              </div>
            ) : null}

            {scope === "all" ? (
              <p className="rounded-2xl border-2 border-[#111111] bg-[#161618] px-3.5 py-2.5 text-xs font-medium text-[#D0CCDC]">
                Mencakup seluruh riwayat transaksi pribadi dan transaksi ruang
                pasangan yang tersimpan di akunmu.
              </p>
            ) : null}
          </fieldset>

          {/* Format File */}
          <fieldset className="space-y-2.5">
            <legend className="text-xs font-bold text-[#FAF8F4]">
              Format File
            </legend>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                aria-pressed={format === "csv"}
                className={`sticker-btn t-btn t-focus flex items-start gap-3 rounded-2xl p-3.5 text-left ${
                  format === "csv"
                    ? "bg-[#8AE8A8] text-[#111111]"
                    : "bg-[#161618] text-[#FAF8F4] hover:bg-[#2B2B34]"
                }`}
                data-testid="export-format-csv"
                onClick={() => {
                  setFormat("csv");
                  setSuccessMessage(null);
                }}
                type="button"
              >
                <FileSpreadsheet
                  aria-hidden="true"
                  className="mt-0.5 h-5 w-5 shrink-0"
                />
                <span>
                  <span className="block text-sm font-extrabold">
                    CSV (Excel / Google Sheets)
                  </span>
                  <span
                    className={`mt-0.5 block text-xs leading-snug ${
                      format === "csv"
                        ? "font-semibold text-[#111111]/80"
                        : "text-[#A8A4B3]"
                    }`}
                  >
                    Siap dibuka di Excel, Numbers, atau Google Sheets.
                  </span>
                </span>
              </button>

              <button
                aria-pressed={format === "json"}
                className={`sticker-btn t-btn t-focus flex items-start gap-3 rounded-2xl p-3.5 text-left ${
                  format === "json"
                    ? "bg-[#C4B5FD] text-[#111111]"
                    : "bg-[#161618] text-[#FAF8F4] hover:bg-[#2B2B34]"
                }`}
                data-testid="export-format-json"
                onClick={() => {
                  setFormat("json");
                  setSuccessMessage(null);
                }}
                type="button"
              >
                <FileJson
                  aria-hidden="true"
                  className="mt-0.5 h-5 w-5 shrink-0"
                />
                <span>
                  <span className="block text-sm font-extrabold">
                    JSON (Backup Lengkap)
                  </span>
                  <span
                    className={`mt-0.5 block text-xs leading-snug ${
                      format === "json"
                        ? "font-semibold text-[#111111]/80"
                        : "text-[#A8A4B3]"
                    }`}
                  >
                    Cadangan data lengkap beserta ringkasan arus kas.
                  </span>
                </span>
              </button>
            </div>
          </fieldset>

          {/* Error alert */}
          {error ? (
            <div
              className="rounded-2xl border-2 border-[#111111] bg-[#E85D26] px-3.5 py-2.5 text-xs font-extrabold text-[#111111]"
              role="alert"
            >
              {error}
            </div>
          ) : null}

          {/* Polite live status region (always mounted for reliable screen-reader announcements) */}
          <div aria-live="polite" role="status">
            {successMessage ? (
              <div className="flex items-center gap-3 rounded-2xl border-2 border-[#111111] bg-[#8AE8A8] px-3.5 py-2.5 text-xs font-extrabold text-[#111111]">
                <span
                  aria-hidden="true"
                  className="t-success-check flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-[#111111] bg-white"
                  data-state="in"
                >
                  <svg
                    aria-hidden="true"
                    className="h-3.5 w-3.5"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <path
                      d="M5 12.5L10 17.5L19 7.5"
                      stroke="#111111"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="3"
                    />
                  </svg>
                </span>
                <span>{successMessage}</span>
              </div>
            ) : null}
          </div>

          {/* Footer actions */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-white/10 pt-3">
            <button
              className="sticker-btn t-btn t-focus min-h-[44px] rounded-full bg-[#2E2D38] px-4 py-2 text-xs font-bold text-[#FAF8F4]"
              disabled={downloading}
              onClick={onClose}
              type="button"
            >
              Tutup
            </button>

            <button
              className="sticker-btn t-btn t-focus inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#FFD54F] px-5 py-2 text-sm font-extrabold text-[#111111]"
              data-testid="export-submit-btn"
              disabled={downloading}
              type="submit"
            >
              {downloading ? (
                <Spinner size={15} />
              ) : (
                <Download aria-hidden="true" className="h-4 w-4" />
              )}
              <span>
                {downloading ? "Menyiapkan file..." : "Unduh Sekarang"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
