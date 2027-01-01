"use client";

import Link from "next/link";
import type { BudgetStatusLevel } from "@/lib/accounting";
import { formatMonthLabel } from "@/lib/dates";
import { Balance, Panel } from "./layout-parts";
import type { BudgetItem } from "./types";

const STATUS: Record<
  BudgetStatusLevel,
  { bar: string; label: string; text: string }
> = {
  SAFE: { bar: "bg-mint", label: "Aman", text: "text-mint" },
  WARNING: { bar: "bg-kuning", label: "Hampir habis", text: "text-kuning" },
  EXCEEDED: { bar: "bg-bata", label: "Lewat batas", text: "text-coral" },
};

export function BudgetStatus({ budget }: { budget: BudgetItem }) {
  const { label, text } = STATUS[budget.status];
  const word = budget.remainingAmount === 0 ? "Pas habis" : label;
  return (
    <span className={`text-[15px] font-bold ${text}`}>
      {word}, {budget.percentage}%
    </span>
  );
}

/** Nama kategori, sisa, dan batang pemakaian satu anggaran. */
export function BudgetProgress({ budget }: { budget: BudgetItem }) {
  const { bar, text } = STATUS[budget.status];
  const isOver = budget.remainingAmount < 0;
  return (
    <div>
      <div className="flex flex-wrap justify-between gap-x-3 text-[15px] font-bold">
        <span className="text-cream min-w-0 break-words">
          {budget.category.name}
        </span>
        <span className={text}>
          {isOver ? "Lewat" : "Sisa"}{" "}
          <Balance value={Math.abs(budget.remainingAmount)} />
        </span>
      </div>
      <div
        aria-hidden="true"
        className="bg-line my-1.5 h-2.5 overflow-hidden rounded-full"
      >
        <div
          className={`h-full rounded-full ${bar}`}
          style={{ width: `${Math.min(100, budget.percentage)}%` }}
        />
      </div>
      <p className="text-muted text-sm">
        <Balance value={budget.spentAmount} /> dari{" "}
        <span className="whitespace-nowrap">
          <Balance value={budget.limitAmount} />
        </span>
      </p>
    </div>
  );
}

/** Anggaran satu bulan, yang paling dekat ke batas lebih dulu. */
export function BudgetPanel({
  budgets,
  limit = budgets.length,
  month,
}: {
  budgets: readonly BudgetItem[];
  /** Banyaknya yang ditampilkan. Sisanya ada di halaman Anggaran. */
  limit?: number;
  month: string;
}) {
  const href = `/budgets?month=${month}`;
  const sorted = budgets.toSorted((a, b) => b.percentage - a.percentage);
  const hiddenCount = budgets.length - limit;
  return (
    <Panel
      action={
        <Link className="text-link" data-testid="budgets-link" href={href}>
          Atur
        </Link>
      }
      testId="budget-panel"
      title="Anggaran"
    >
      {budgets.length === 0 ? (
        <p className="text-muted">
          Belum ada batas belanja untuk {formatMonthLabel(month)}.
        </p>
      ) : (
        <ul className="grid gap-4">
          {sorted.slice(0, limit).map((budget) => (
            <li key={budget.id}>
              <BudgetProgress budget={budget} />
            </li>
          ))}
        </ul>
      )}
      {hiddenCount > 0 ? (
        <Link
          className="text-link mt-2"
          data-testid="budgets-more-link"
          href={href}
        >
          {hiddenCount} anggaran lain
        </Link>
      ) : null}
    </Panel>
  );
}
