"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { getCurrentMonthKey, shiftDateKey, shiftMonthKey } from "@/lib/dates";
import { ChipGroup, Notice } from "./controls";
import { MonthPicker } from "./month-picker";
import { Sheet } from "./sheet";
import { useUangkuShell } from "./shell-context";
import { StickerDatePicker } from "./sticker-date-picker";

export type ExportDataScope = "all" | "personal" | "couple";
type ExportScope = "month" | "range" | "all";
type ExportFormat = "pdf" | "csv" | "json";

export interface ExportModalProps {
  defaultDataScope?: ExportDataScope;
  /** "ALL" langsung memilih semua catatan. */
  defaultMonth: string;
  hasActiveCouple?: boolean;
  onClose: () => void;
  open: boolean;
}

const FORMAT_HINT: Record<ExportFormat, string> = {
  pdf: "Laporan rapi dengan grafik dan tabel, siap dicetak.",
  csv: "Bisa dibuka di Excel atau Google Sheets.",
  json: "Salinan lengkap untuk cadangan.",
};
const DATA_SCOPE_HINT: Record<ExportDataScope, string> = {
  all: "Catatan pribadimu dan catatan berdua.",
  personal: "Hanya catatan pribadimu.",
  couple: "Hanya catatan berdua di Ruang Pasangan.",
};
const FILENAME_REGEX = /filename="?(?<filename>[^";]+)/u;

async function downloadExport(query: URLSearchParams): Promise<string> {
  const response = await fetch(`/api/export?${query}`);
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(body?.error ?? "File belum bisa disiapkan. Coba lagi ya.");
  }
  const filename =
    FILENAME_REGEX.exec(response.headers.get("Content-Disposition") ?? "")
      ?.groups?.filename ?? `uangku.${query.get("format")}`;
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

/** Unduh catatan sebagai PDF, CSV, atau JSON. */
export function ExportModal({ open, ...props }: ExportModalProps) {
  return open ? <ExportSheet {...props} /> : null;
}

function ExportSheet({
  defaultDataScope = "all",
  defaultMonth,
  hasActiveCouple,
  onClose,
}: Omit<ExportModalProps, "open">) {
  const { activeCoupleSpace } = useUangkuShell();
  const hasCouple = hasActiveCouple ?? activeCoupleSpace !== null;
  const initialMonth =
    defaultMonth === "ALL" ? getCurrentMonthKey() : defaultMonth;

  const [format, setFormat] = useState<ExportFormat>("pdf");
  const [scope, setScope] = useState<ExportScope>(
    defaultMonth === "ALL" ? "all" : "month"
  );
  const [dataScope, setDataScope] = useState<ExportDataScope>(
    hasCouple ? defaultDataScope : "all"
  );
  const [month, setMonth] = useState(initialMonth);
  const [startDate, setStartDate] = useState(`${initialMonth}-01`);
  const [endDate, setEndDate] = useState(() =>
    shiftDateKey(`${shiftMonthKey(initialMonth, 1)}-01`, -1)
  );
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    message: string;
    tone: "danger" | "info";
  } | null>(null);

  async function download() {
    const query = new URLSearchParams({ dataScope, format, scope });
    if (scope === "month") {
      query.set("month", month);
    } else if (scope === "range") {
      query.set("startDate", startDate);
      query.set("endDate", endDate);
    }
    setBusy(true);
    setResult(null);
    try {
      const filename = await downloadExport(query);
      setResult({ message: `${filename} sudah diunduh.`, tone: "info" });
    } catch (cause) {
      setResult({
        message:
          cause instanceof Error
            ? cause.message
            : "File belum bisa disiapkan. Coba lagi ya.",
        tone: "danger",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      footer={
        <div className="grid grid-cols-1 gap-3">
          {result ? (
            <Notice testId="export-result" tone={result.tone}>
              {result.message}
            </Notice>
          ) : null}
          <button
            className="btn btn-primary"
            data-testid="export-download-btn"
            disabled={busy}
            onClick={() => void download()}
            type="button"
          >
            <Download aria-hidden="true" className="h-5 w-5" />
            {busy ? "Menyiapkan file" : `Unduh ${format.toUpperCase()}`}
          </button>
        </div>
      }
      locked={busy}
      onClose={onClose}
      open
      testId="export-modal"
      title="Unduh catatan"
    >
      <div className="grid grid-cols-1 gap-5">
        <div className="grid grid-cols-1 gap-2">
          <ChipGroup
            fill
            label="Jenis file"
            onChange={setFormat}
            options={[
              { label: "PDF", testId: "export-format-pdf", value: "pdf" },
              { label: "CSV", testId: "export-format-csv", value: "csv" },
              { label: "JSON", testId: "export-format-json", value: "json" },
            ]}
            value={format}
          />
          <p className="text-soft text-sm">{FORMAT_HINT[format]}</p>
        </div>

        <div className="grid grid-cols-1 gap-3">
          <p aria-hidden="true" className="font-bold">
            Catatan yang diunduh
          </p>
          <ChipGroup
            label="Catatan yang diunduh"
            onChange={setScope}
            options={[
              {
                label: "Sebulan",
                testId: "export-scope-month",
                value: "month",
              },
              {
                label: "Pilih tanggal",
                testId: "export-scope-range",
                value: "range",
              },
              { label: "Semua", testId: "export-scope-all", value: "all" },
            ]}
            value={scope}
          />
          {scope === "month" ? (
            <MonthPicker month={month} onChange={setMonth} />
          ) : null}
          {scope === "range" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <StickerDatePicker
                label="Dari"
                maxDate={endDate}
                onChange={setStartDate}
                testId="export-start-date"
                value={startDate}
              />
              <StickerDatePicker
                label="Sampai"
                minDate={startDate}
                onChange={setEndDate}
                testId="export-end-date"
                value={endDate}
              />
            </div>
          ) : null}
        </div>

        {hasCouple ? (
          <div className="grid grid-cols-1 gap-2">
            <p aria-hidden="true" className="font-bold">
              Milik siapa
            </p>
            <ChipGroup
              fill
              label="Milik siapa"
              onChange={setDataScope}
              options={[
                {
                  label: "Semua",
                  testId: "export-datascope-all",
                  value: "all",
                },
                {
                  label: "Pribadi",
                  testId: "export-datascope-personal",
                  value: "personal",
                },
                {
                  label: "Berdua",
                  testId: "export-datascope-couple",
                  value: "couple",
                },
              ]}
              value={dataScope}
            />
            <p className="text-soft text-sm">{DATA_SCOPE_HINT[dataScope]}</p>
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}
