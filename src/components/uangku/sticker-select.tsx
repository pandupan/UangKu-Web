"use client";

import { Check, ChevronDown } from "lucide-react";
import type { KeyboardEvent, ReactNode } from "react";
import { useId, useRef, useState } from "react";
import { Sheet } from "./sheet";

/** Di atas jumlah ini pilihan bisa dicari. */
const SEARCH_THRESHOLD = 8;

export interface StickerSelectOption {
  badge?: string;
  colorDot?: string;
  disabled?: boolean;
  icon?: ReactNode;
  label: string;
  subtitle?: string;
  value: string;
}

export interface StickerSelectProps {
  className?: string;
  disabled?: boolean;
  emptyText?: string;
  id?: string;
  label?: string;
  onChange: (val: string) => void;
  options: readonly StickerSelectOption[];
  placeholder?: string;
  searchable?: boolean;
  triggerTestId?: string;
  value: string;
}

/** Pilihan tunggal untuk daftar panjang. Untuk 8 pilihan atau kurang, ChipGroup lebih cepat. */
export function StickerSelect({
  className,
  disabled = false,
  emptyText = "Tidak ada pilihan yang cocok.",
  id,
  label,
  onChange,
  options,
  placeholder = "Pilih salah satu",
  searchable = options.length > SEARCH_THRESHOLD,
  triggerTestId,
  value,
}: StickerSelectProps) {
  const generatedId = useId();
  const triggerId = id ?? generatedId;
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);

  return (
    <div className={className}>
      {label ? (
        <label className="field-label" htmlFor={triggerId}>
          {label}
        </label>
      ) : null}
      <button
        aria-describedby={`${triggerId}-value`}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="field flex items-center gap-2.5 text-left disabled:opacity-55"
        data-testid={triggerTestId}
        disabled={disabled}
        id={triggerId}
        onClick={() => setOpen(true)}
        type="button"
      >
        <span
          className="flex min-w-0 flex-1 items-center gap-2.5"
          id={`${triggerId}-value`}
        >
          {selected ? (
            <OptionContent option={selected} />
          ) : (
            <span className="text-muted truncate">{placeholder}</span>
          )}
        </span>
        <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0" />
      </button>
      <Sheet
        onClose={() => setOpen(false)}
        open={open}
        size="sm"
        title={label ?? placeholder}
      >
        <OptionList
          emptyText={emptyText}
          onPick={(next) => {
            setOpen(false);
            onChange(next);
          }}
          options={options}
          searchable={searchable}
          testId={triggerTestId}
          value={value}
        />
      </Sheet>
    </div>
  );
}

function OptionContent({ option }: { option: StickerSelectOption }) {
  return (
    <>
      {option.icon}
      {option.colorDot ? (
        <span
          aria-hidden="true"
          className="h-3 w-3 shrink-0 rounded-full"
          style={{ backgroundColor: option.colorDot }}
        />
      ) : null}
      <span className="min-w-0 flex-1 truncate font-semibold">
        {option.label}
      </span>
      {option.subtitle ? (
        <span className="max-w-1/2 shrink-0 truncate text-sm tabular-nums opacity-80">
          {option.subtitle}
        </span>
      ) : null}
      {option.badge ? (
        <span className="bg-mint text-ink shrink-0 rounded-full px-2 text-sm font-bold">
          {option.badge}
        </span>
      ) : null}
    </>
  );
}

function OptionList({
  emptyText,
  onPick,
  options,
  searchable,
  testId,
  value,
}: {
  emptyText: string;
  onPick: (value: string) => void;
  options: readonly StickerSelectOption[];
  searchable: boolean;
  testId?: string;
  value: string;
}) {
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const needle = query.trim().toLowerCase();
  const shown = options.filter((option) =>
    `${option.label} ${option.subtitle ?? ""}`.toLowerCase().includes(needle)
  );
  const enabled = shown.filter((option) => !option.disabled);
  const tabStop =
    enabled.find((option) => option.value === value) ?? enabled[0];

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    const items = [
      ...(listRef.current?.querySelectorAll<HTMLButtonElement>(
        "button:enabled"
      ) ?? []),
    ];
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const inList = index >= 0;
    let target: HTMLElement | null | undefined;
    if (event.key === "ArrowDown") {
      target = items[(index + 1) % items.length];
    } else if (event.key === "ArrowUp") {
      target = items.at(inList ? index - 1 : -1);
    } else if (inList && event.key === "Home") {
      [target] = items;
    } else if (inList && event.key === "End") {
      target = items.at(-1);
    } else if (inList && event.key.length === 1 && event.key !== " ") {
      // Huruf yang diketik saat menyusuri daftar langsung masuk ke kolom cari.
      searchRef.current?.focus();
      return;
    }
    if (target) {
      event.preventDefault();
      target.focus();
    }
  }

  return (
    <div className="grid gap-3">
      {searchable ? (
        <input
          aria-label="Cari pilihan"
          autoComplete="off"
          className="field"
          data-testid={testId ? `${testId}-search` : undefined}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              // Tanpa ini Enter ikut mengirim formulir di luar lembar.
              event.preventDefault();
              if (needle && enabled[0]) {
                onPick(enabled[0].value);
              }
              return;
            }
            handleKeyDown(event);
          }}
          placeholder="Cari"
          ref={searchRef}
          type="text"
          value={query}
        />
      ) : null}
      {shown.length === 0 ? (
        <p className="text-soft py-4 text-center" role="status">
          {emptyText}
        </p>
      ) : null}
      <div
        aria-label="Pilihan"
        onKeyDown={handleKeyDown}
        ref={listRef}
        role="listbox"
        tabIndex={-1}
      >
        {shown.map((option) => (
          <button
            aria-selected={option.value === value}
            className="hover:bg-raised aria-selected:bg-kuning aria-selected:text-ink flex min-h-12 w-full items-center gap-2.5 rounded-xl px-3 text-left disabled:opacity-45"
            data-autofocus={option === tabStop ? "" : undefined}
            data-testid={
              testId ? `${testId}-option-${option.value}` : undefined
            }
            disabled={option.disabled}
            key={option.value}
            onClick={() => onPick(option.value)}
            role="option"
            tabIndex={option === tabStop ? 0 : -1}
            type="button"
          >
            <OptionContent option={option} />
            {option.value === value ? (
              <Check aria-hidden="true" className="h-4 w-4 shrink-0" />
            ) : null}
          </button>
        ))}
      </div>
    </div>
  );
}
