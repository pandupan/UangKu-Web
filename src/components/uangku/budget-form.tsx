"use client";

import type { FormEvent } from "react";
import { useId, useState } from "react";
import { formatMonthLabel } from "@/lib/dates";
import { ApiError, apiFetch, dispatchUangkuRefresh } from "./api";
import { AmountField, ChipGroup, Notice } from "./controls";
import { Sheet } from "./sheet";
import type { BudgetItem, CategoryItem } from "./types";

/** Lembar untuk membuat anggaran baru, atau mengubah batas `budget` yang sudah ada. */
export function BudgetForm({
  budget,
  categories,
  month,
  onClose,
}: {
  budget: BudgetItem | null;
  /** Kategori yang bisa dipilih untuk anggaran baru. */
  categories: readonly CategoryItem[];
  month: string;
  onClose: () => void;
}) {
  const formId = useId();
  const [categoryId, setCategoryId] = useState(budget?.categoryId ?? null);
  const [limitAmount, setLimitAmount] = useState(budget?.limitAmount ?? 0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!categoryId) {
      setError("Pilih kategorinya dulu.");
      return;
    }
    if (limitAmount === 0) {
      setError("Isi batasnya dulu.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiFetch("/api/budgets", {
        method: "POST",
        body: JSON.stringify({ categoryId, limitAmount, month }),
      });
      dispatchUangkuRefresh();
      onClose();
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "Anggaran belum tersimpan. Cek internetmu ya."
      );
      setSaving(false);
    }
  }

  return (
    <Sheet
      footer={
        <button
          className="btn btn-primary w-full"
          data-testid="budget-submit-btn"
          disabled={saving}
          form={formId}
          type="submit"
        >
          {saving ? "Menyimpan..." : "Simpan"}
        </button>
      }
      locked={saving}
      onClose={onClose}
      open
      testId="budget-form-modal"
      title={budget ? `Anggaran ${budget.category.name}` : "Atur anggaran"}
    >
      <form className="grid gap-5" id={formId} onSubmit={save}>
        {budget ? null : (
          <ChipGroup
            label="Kategori"
            onChange={setCategoryId}
            options={categories.map((category) => ({
              label: category.name,
              testId: `budget-category-${category.id}`,
              value: category.id,
            }))}
            value={categoryId}
          />
        )}
        <AmountField
          autoFocus={budget !== null}
          label={`Batas untuk ${formatMonthLabel(month)}`}
          onChange={setLimitAmount}
          testId="budget-limit-input"
          value={limitAmount}
        />
        {error ? <Notice testId="budget-form-error">{error}</Notice> : null}
      </form>
    </Sheet>
  );
}
