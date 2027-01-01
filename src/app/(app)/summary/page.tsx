"use client";

import { Download } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { BudgetPanel } from "@/components/uangku/budget-progress";
import { Loading } from "@/components/uangku/controls";
import { Balance, Panel } from "@/components/uangku/layout-parts";
import { MonthPage } from "@/components/uangku/month-page";
import { useUangkuShell } from "@/components/uangku/shell-context";
import type { DashboardResponse } from "@/components/uangku/types";

const CashflowChart = lazy(() =>
  import("@/components/uangku/charts").then((mod) => ({
    default: mod.CashflowChart,
  }))
);
const SpendingDonut = lazy(() =>
  import("@/components/uangku/charts").then((mod) => ({
    default: mod.SpendingDonut,
  }))
);
const ExportModal = lazy(() =>
  import("@/components/uangku/export-modal").then((mod) => ({
    default: mod.ExportModal,
  }))
);

export default function SummaryPage() {
  return (
    <MonthPage backHref="/dashboard" testId="summary-page" title="Ringkasan">
      {(data) => <Summary data={data} />}
    </MonthPage>
  );
}

function Summary({ data }: { data: DashboardResponse }) {
  const { activeCoupleSpace, coupleMode } = useUangkuShell();
  const [exportOpen, setExportOpen] = useState(false);
  const { cashflow, month } = data;
  const isShort = cashflow.netCashflow < 0;
  const totals = [
    { label: "Masuk", tone: "text-mint", value: cashflow.totalIncome },
    { label: "Keluar", tone: "text-coral", value: cashflow.totalExpense },
    {
      label: "Selisih",
      signed: true,
      tone: isShort ? "text-coral" : "text-kuning",
      value: cashflow.netCashflow,
    },
  ];

  return (
    <div className="grid grid-cols-1 items-start gap-4 md:gap-5 lg:grid-cols-[3fr_2fr] lg:grid-rows-[auto_1fr]">
      <Panel testId="summary-cashflow" title="Arus kas harian">
        <dl className="mb-4 grid gap-1 md:grid-cols-3">
          {totals.map(({ label, tone, ...amount }) => (
            <div className="flex justify-between gap-3 md:block" key={label}>
              <dt className="text-muted">{label}</dt>
              <dd
                className={`font-bold whitespace-nowrap ${tone}`}
                data-testid={`summary-${label.toLowerCase()}`}
              >
                <Balance {...amount} />
              </dd>
            </div>
          ))}
        </dl>
        <Suspense fallback={<Loading height={400} />}>
          <CashflowChart month={month} trend={data.dailyTrend} />
        </Suspense>
        <p className="text-muted mt-3 text-sm">
          Transfer antar dompet tidak dihitung.
        </p>
      </Panel>

      <div className="grid grid-cols-1 gap-4 md:gap-5 lg:row-span-2">
        <Panel testId="summary-spending" title="Uang keluar per kategori">
          <Suspense fallback={<Loading height={400} />}>
            <SpendingDonut items={data.spendingByCategory} month={month} />
          </Suspense>
        </Panel>
        <BudgetPanel budgets={data.budgets} month={month} />
      </div>

      <button
        className="btn w-full lg:w-fit"
        data-testid="open-export-btn"
        onClick={() => setExportOpen(true)}
        type="button"
      >
        <Download aria-hidden="true" className="h-5 w-5" />
        Unduh laporan
      </button>

      {exportOpen ? (
        <Suspense fallback={null}>
          <ExportModal
            defaultMonth={month}
            hasActiveCouple={coupleMode && activeCoupleSpace !== null}
            onClose={() => setExportOpen(false)}
            open
          />
        </Suspense>
      ) : null}
    </div>
  );
}
