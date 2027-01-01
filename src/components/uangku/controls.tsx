"use client";

import type { ReactNode } from "react";
import { useId } from "react";
import { formatIDR } from "@/lib/accounting";
import { parseIntegerIDR } from "./api";

export interface ChipOption<T extends string> {
  icon?: ReactNode;
  label: ReactNode;
  testId?: string;
  value: T;
}

/** Pilihan tunggal berbentuk chip. Tombol panah berfungsi karena memakai radio bawaan. */
export function ChipGroup<T extends string>({
  fill = false,
  label,
  onChange,
  options,
  value,
}: {
  /** Bagi rata selebar wadah, untuk 2 sampai 4 pilihan. */
  fill?: boolean;
  label: string;
  onChange: (value: T) => void;
  options: readonly ChipOption<T>[];
  value: T | null;
}) {
  const name = useId();
  return (
    <div
      aria-label={label}
      className={fill ? "flex gap-2" : "flex flex-wrap gap-2"}
      role="radiogroup"
    >
      {options.map((option) => (
        <label
          className={`chip relative ${fill ? "min-w-0 flex-1 text-center" : ""}`}
          key={option.value}
        >
          {/* Radio tembus pandang selebar chip, supaya bingkai fokus pembaca layar pas di chipnya. */}
          <input
            checked={option.value === value}
            className="absolute inset-0 size-full opacity-0"
            data-testid={option.testId}
            name={name}
            onChange={() => onChange(option.value)}
            type="radio"
            value={option.value}
          />
          {option.icon}
          {option.label}
        </label>
      ))}
    </div>
  );
}

const DIGIT_REGEX = /\d/u;
const NON_DIGITS_REGEX = /\D/gu;

/** Letak kursor setelah titik ribuan disusun ulang: sebelum `digitsAfter` angka terakhir. */
function getCaret(text: string, digitsAfter: number): number {
  let caret = text.length;
  for (let left = digitsAfter; left > 0 && caret > 0; caret -= 1) {
    if (DIGIT_REGEX.test(text.charAt(caret - 1))) {
      left -= 1;
    }
  }
  return text.charAt(caret - 1) === "." ? caret - 1 : caret;
}

/** Kolom nominal Rupiah. Titik ribuan muncul saat mengetik. */
export function AmountField({
  autoFocus = false,
  big = false,
  error,
  hint,
  inputMode = "numeric",
  label,
  onChange,
  testId,
  value,
}: {
  autoFocus?: boolean;
  /** Angka besar di tengah, untuk nominal utama sebuah lembar. */
  big?: boolean;
  error?: string | null;
  hint?: string;
  /** "none" bila lembarnya punya papan angka sendiri. */
  inputMode?: "none" | "numeric";
  label: string;
  onChange: (value: number) => void;
  testId?: string;
  value: number;
}) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div>
      <label className={big ? "sr-only" : "field-label"} htmlFor={id}>
        {label}
      </label>
      <input
        aria-describedby={note ? `${id}-note` : undefined}
        aria-invalid={error ? true : undefined}
        autoComplete="off"
        className={
          big
            ? `font-display placeholder:text-muted w-full rounded-2xl bg-transparent py-2 text-center font-semibold tabular-nums ${value >= 1_000_000_000 ? "text-3xl" : "text-5xl"}`
            : "field tabular-nums"
        }
        data-autofocus={autoFocus ? "" : undefined}
        data-testid={testId}
        id={id}
        inputMode={inputMode}
        onChange={({ target }) => {
          const caret = target.selectionStart ?? target.value.length;
          const digitsAfter = target.value
            .slice(caret)
            .replace(NON_DIGITS_REGEX, "").length;
          const next = parseIntegerIDR(target.value);
          target.value = next ? formatIDR(next) : "";
          const position = getCaret(target.value, digitsAfter);
          target.setSelectionRange(position, position);
          onChange(next);
        }}
        placeholder="Rp 0"
        type="text"
        value={value ? formatIDR(value) : ""}
      />
      {note ? (
        <p
          className={`mt-1.5 text-sm ${error ? "text-coral" : "text-muted"} ${big ? "text-center" : ""}`}
          id={`${id}-note`}
        >
          {note}
        </p>
      ) : null}
    </div>
  );
}

/** Sakelar hidup atau mati yang langsung berlaku. */
export function Toggle({
  checked,
  description,
  disabled = false,
  label,
  onChange,
  testId,
}: {
  checked: boolean;
  description?: ReactNode;
  disabled?: boolean;
  label: ReactNode;
  onChange: (checked: boolean) => void;
  testId?: string;
}) {
  return (
    <label className="flex min-h-14 items-center justify-between gap-4 py-2">
      <span className="min-w-0">
        <span className="text-cream block text-[15px] font-bold">{label}</span>
        {description ? (
          <span className="text-muted block text-sm">{description}</span>
        ) : null}
      </span>
      <input
        checked={checked}
        className="toggle"
        data-testid={testId}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        // biome-ignore lint/a11y/useAriaPropsForRole: checkbox bawaan sudah menyampaikan hidup atau mati
        role="switch"
        type="checkbox"
      />
    </label>
  );
}

/** Pesan di dalam halaman atau lembar. `danger` langsung dibacakan pembaca layar. */
export function Notice({
  action,
  children,
  testId,
  tone = "danger",
}: {
  action?: ReactNode;
  children: ReactNode;
  testId?: string;
  tone?: "danger" | "info";
}) {
  return (
    <div
      className={`flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3 text-[15px] font-semibold ${
        tone === "danger" ? "bg-bata text-ink" : "bg-plum text-cream"
      }`}
      data-testid={testId}
      role={tone === "danger" ? "alert" : "status"}
    >
      <span className="min-w-0 flex-1">{children}</span>
      {action}
    </div>
  );
}

/** Keadaan kosong: satu kalimat ajakan dan paling banyak dua tombol. */
export function EmptyState({
  action,
  children,
  testId,
  title,
}: {
  action?: ReactNode;
  children?: ReactNode;
  testId?: string;
  title: string;
}) {
  return (
    <div
      className="flex flex-col items-center gap-2 px-4 py-10 text-center"
      data-testid={testId}
    >
      <p className="font-display text-cream text-xl font-semibold">{title}</p>
      {children ? <p className="text-soft max-w-sm">{children}</p> : null}
      {action ? (
        <div className="mt-3 flex flex-wrap justify-center gap-3">{action}</div>
      ) : null}
    </div>
  );
}

/** Kotak abu-abu selama data pertama kali dimuat. */
export function Loading({ height = 240 }: { height?: number }) {
  return (
    <div className="skeleton" role="status" style={{ height }}>
      <span className="sr-only">Memuat</span>
    </div>
  );
}
