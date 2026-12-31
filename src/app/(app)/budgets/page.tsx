"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  ApiError,
  apiFetch,
  dispatchUangkuRefresh,
} from "@/components/uangku/api";
import { BudgetForm } from "@/components/uangku/budget-form";
import {
  BudgetProgress,
  BudgetStatus,
} from "@/components/uangku/budget-progress";
import { EmptyState, Notice } from "@/components/uangku/controls";
import { MonthPage } from "@/components/uangku/month-page";
import { Sheet } from "@/components/uangku/sheet";
import type { BudgetItem, DashboardResponse } from "@/components/uangku/types";
import { formatMonthLabel } from "@/lib/dates";

export default function BudgetsPage() {
  return (
    <MonthPage backHref="/dashboard" testId="budgets-page" title="Anggaran">
      {(data) => <Budgets data={data} />}
    </MonthPage>
  );
}

function Budgets({ data }: { data: DashboardResponse }) {
  const { month } = data;
  const [editing, setEditing] = useState<BudgetItem | "new" | null>(null);
  const [deleting, setDeleting] = useState<BudgetItem | null>(null);

  const budgets = data.budgets.toSorted((a, b) => b.percentage - a.percentage);
  const usedIds = new Set(budgets.map((budget) => budget.categoryId));
  const freeCategories = data.categories.filter(
    (category) => category.kind === "EXPENSE" && !usedIds.has(category.id)
  );

  return (
    <>
      {budgets.length === 0 ? (
        <EmptyState testId="budgets-empty" title="Belum ada anggaran">
          Pilih kategori, lalu tentukan batasnya untuk {formatMonthLabel(month)}
          .
        </EmptyState>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {budgets.map((budget) => (
            <li
              className="panel"
              data-testid={`budget-card-${budget.id}`}
              key={budget.id}
            >
              <BudgetProgress budget={budget} />
              <div className="border-line mt-3 flex items-center gap-2 border-t pt-2">
                <span className="mr-auto">
                  <BudgetStatus budget={budget} />
                </span>
                <button
                  aria-label={`Ubah anggaran ${budget.category.name}`}
                  className="icon-btn bg-transparent"
                  data-testid={`budget-edit-${budget.id}`}
                  onClick={() => setEditing(budget)}
                  type="button"
                >
                  <Pencil aria-hidden="true" className="h-5 w-5" />
                </button>
                <button
                  aria-label={`Hapus anggaran ${budget.category.name}`}
                  className="icon-btn text-coral bg-transparent"
                  data-testid={`budget-delete-${budget.id}`}
                  onClick={() => setDeleting(budget)}
                  type="button"
                >
                  <Trash2 aria-hidden="true" className="h-5 w-5" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {freeCategories.length > 0 ? (
        <button
          className="btn btn-primary w-full md:w-fit md:justify-self-center"
          data-testid="budgets-add-btn"
          onClick={() => setEditing("new")}
          type="button"
        >
          <Plus aria-hidden="true" className="h-5 w-5" strokeWidth={2.75} />
          Atur anggaran
        </button>
      ) : (
        <p className="text-muted text-center">
          Semua kategori sudah punya anggaran.
        </p>
      )}

      {editing ? (
        <BudgetForm
          budget={editing === "new" ? null : editing}
          categories={freeCategories}
          month={month}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {deleting ? (
        <DeleteBudget budget={deleting} onClose={() => setDeleting(null)} />
      ) : null}
    </>
  );
}

function DeleteBudget({
  budget,
  onClose,
}: {
  budget: BudgetItem;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/budgets/${budget.id}`, { method: "DELETE" });
      dispatchUangkuRefresh();
      onClose();
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "Anggaran belum terhapus. Cek internetmu ya."
      );
      setBusy(false);
    }
  }

  return (
    <Sheet
      footer={
        <div className="flex gap-3">
          <button
            className="btn flex-1"
            data-testid="budget-delete-cancel-btn"
            disabled={busy}
            onClick={onClose}
            type="button"
          >
            Batal
          </button>
          <button
            className="btn btn-danger flex-1"
            data-testid="budget-delete-confirm-btn"
            disabled={busy}
            onClick={() => void remove()}
            type="button"
          >
            Hapus
          </button>
        </div>
      }
      locked={busy}
      onClose={onClose}
      open
      size="sm"
      testId="budget-delete-sheet"
      title={`Hapus anggaran ${budget.category.name}?`}
    >
      <p className="text-soft">
        Hanya batas untuk {formatMonthLabel(budget.month)} yang dihapus.
        Catatanmu tetap ada.
      </p>
      {error ? <Notice>{error}</Notice> : null}
    </Sheet>
  );
}
