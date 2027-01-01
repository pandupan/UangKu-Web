"use client";

import { Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { apiFetch, dispatchUangkuRefresh } from "./api";
import { ColorPicker } from "./color-picker";
import { ConfirmSheet } from "./confirm-sheet";
import { ChipGroup, Notice } from "./controls";
import { Sheet } from "./sheet";
import { DomainIcon } from "./stickers";
import type { CategoryItem } from "./types";
import { useAction } from "./use-action";

export type CategoryKind = CategoryItem["kind"];

export const KIND_OPTIONS = [
  { value: "EXPENSE", label: "Pengeluaran", testId: "category-kind-EXPENSE" },
  { value: "INCOME", label: "Pemasukan", testId: "category-kind-INCOME" },
] as const;

const ICONS = {
  tag: "Label",
  utensils: "Makan",
  car: "Kendaraan",
  "shopping-bag": "Belanja",
  receipt: "Tagihan",
  "gamepad-2": "Hiburan",
  "heart-pulse": "Kesehatan",
  bank: "Gedung",
  smartphone: "HP dan pulsa",
  users: "Keluarga",
  "credit-card": "Kartu",
  briefcase: "Kerja",
  banknote: "Uang",
  sparkles: "Bonus",
  gift: "Hadiah",
  "trending-up": "Investasi",
  wallet: "Dompet",
  "plus-circle": "Tambahan",
  "circle-ellipsis": "Lainnya",
} as const;

export type CategoryValues = Pick<
  CategoryItem,
  "color" | "icon" | "kind" | "name"
>;

/** Lembar tambah kategori, atau ubah dan hapus bila `category` diisi. */
export function CategoryForm({
  category,
  defaultKind = "EXPENSE",
  onClose,
  onDraftSave,
  onSaved,
}: {
  category?: CategoryItem;
  defaultKind?: CategoryKind;
  onClose: () => void;
  /** Untuk kategori yang belum dibuat: isiannya dikembalikan, tidak dikirim ke server. */
  onDraftSave?: (values: CategoryValues) => void;
  onSaved?: (kind: CategoryKind) => void;
}) {
  const formId = useId();
  const { busy, error, run, setError } = useAction();
  const [kind, setKind] = useState<CategoryKind>(category?.kind ?? defaultKind);
  const [name, setName] = useState(category?.name ?? "");
  const [icon, setIcon] = useState(category?.icon ?? "tag");
  const [color, setColor] = useState(category?.color ?? "#FFD54F");
  const [confirming, setConfirming] = useState(false);

  function save() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Tulis nama kategorinya dulu ya.");
      return;
    }
    if (onDraftSave) {
      onDraftSave({ color, icon, kind, name: trimmed });
      return;
    }
    void run(async () => {
      await apiFetch(
        category ? `/api/categories/${category.id}` : "/api/categories",
        {
          method: category ? "PATCH" : "POST",
          body: JSON.stringify({ color, icon, kind, name: trimmed }),
        }
      );
      dispatchUangkuRefresh();
      onSaved?.(kind);
    });
  }

  if (category && confirming) {
    return (
      <ConfirmSheet
        confirmLabel="Hapus kategori"
        confirmTestId="category-delete-confirm-btn"
        onClose={onClose}
        onConfirm={async () => {
          await apiFetch(`/api/categories/${category.id}`, {
            method: "DELETE",
          });
          dispatchUangkuRefresh();
        }}
        testId="category-delete-modal"
        title={`Hapus ${category.name}?`}
      >
        <p>
          Catatan dan transaksi rutinnya tetap ada, tapi jadi tanpa kategori.
        </p>
        {category.kind === "EXPENSE" ? (
          <p>Anggaran untuk kategori ini ikut terhapus.</p>
        ) : null}
      </ConfirmSheet>
    );
  }

  return (
    <Sheet
      footer={
        <div className="flex gap-3">
          {category && !onDraftSave ? (
            <button
              className="btn btn-danger"
              data-testid="category-delete-btn"
              disabled={busy}
              onClick={() => setConfirming(true)}
              type="button"
            >
              <Trash2 aria-hidden="true" className="h-4.5 w-4.5" />
              Hapus
            </button>
          ) : null}
          <button
            className="btn btn-primary flex-1"
            data-testid="category-submit-btn"
            disabled={busy}
            form={formId}
            type="submit"
          >
            Simpan
          </button>
        </div>
      }
      locked={busy}
      onClose={onClose}
      open
      testId="category-form-modal"
      title={category ? "Ubah kategori" : "Kategori baru"}
    >
      <form
        className="grid grid-cols-1 gap-5"
        id={formId}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        {category && !onDraftSave ? null : (
          <ChipGroup
            fill
            label="Jenis kategori"
            onChange={setKind}
            options={KIND_OPTIONS.map(({ label, value }) => ({
              label,
              testId: `category-form-${value}`,
              value,
            }))}
            value={kind}
          />
        )}
        <div>
          <label className="field-label" htmlFor={`${formId}-name`}>
            Nama
          </label>
          <input
            autoComplete="off"
            className="field"
            data-testid="category-name-input"
            id={`${formId}-name`}
            maxLength={50}
            onChange={(event) => setName(event.target.value)}
            placeholder={
              kind === "INCOME" ? "Misalnya Freelance" : "Misalnya Kopi"
            }
            value={name}
          />
        </div>
        <fieldset>
          <legend className="field-label">Ikon</legend>
          <div className="flex flex-wrap gap-2.5">
            {Object.entries(ICONS).map(([id, label]) => (
              <label
                className="bg-raised text-cream has-checked:text-ink has-focus-visible:outline-kuning flex h-11 w-11 cursor-pointer items-center justify-center rounded-[14px] has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
                key={id}
                style={icon === id ? { backgroundColor: color } : undefined}
              >
                <input
                  aria-label={label}
                  checked={icon === id}
                  className="sr-only"
                  data-testid={`category-icon-${id}`}
                  name={`${formId}-icon`}
                  onChange={() => setIcon(id)}
                  type="radio"
                />
                <DomainIcon className="h-5 w-5" name={id} />
              </label>
            ))}
          </div>
        </fieldset>
        <ColorPicker onChange={setColor} value={color} />
        {error ? <Notice testId="category-form-error">{error}</Notice> : null}
      </form>
    </Sheet>
  );
}
