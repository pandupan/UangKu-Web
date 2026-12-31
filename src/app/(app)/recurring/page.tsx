"use client";

import { Plus } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { apiFetch } from "@/components/uangku/api";
import {
  EmptyState,
  Loading,
  Notice,
  Toggle,
} from "@/components/uangku/controls";
import { useApi } from "@/components/uangku/data";
import { PageHeader } from "@/components/uangku/layout-parts";
import { useUangkuShell } from "@/components/uangku/shell-context";
import {
  DomainIcon,
  TRANSACTION_TYPE_META,
} from "@/components/uangku/stickers";
import type { RecurringTransactionItem } from "@/components/uangku/types";
import { useAction } from "@/components/uangku/use-action";
import { formatIDR } from "@/lib/accounting";
import { formatDayLabel } from "@/lib/dates";
import { describeSchedule, refreshSchedules } from "./schedule";

const RecurringForm = lazy(() =>
  import("./recurring-form").then((mod) => ({ default: mod.RecurringForm }))
);

export default function RecurringPage() {
  const { user } = useUangkuShell();
  // Menunggu data Beranda, karena jadwal hari ini baru dicatat server saat data itu dibaca.
  const { data, error } = useApi<{ items: RecurringTransactionItem[] }>(
    user ? "/api/recurring" : null
  );
  const [sheet, setSheet] = useState<{
    item?: RecurringTransactionItem;
  } | null>(null);
  const items = data?.items;

  return (
    <div className="grid grid-cols-1 gap-5" data-testid="recurring-section">
      <PageHeader
        actions={
          <button
            className="btn btn-primary px-3.5"
            data-testid="recurring-add-btn"
            disabled={!user}
            onClick={() => setSheet({})}
            type="button"
          >
            <Plus aria-hidden="true" className="h-5 w-5" />
            Tambah
          </button>
        }
        backHref="/wallets"
        title="Transaksi rutin"
      />
      {error && !items ? <Notice>{error.message}</Notice> : null}
      {items || error ? null : <Loading />}
      {items?.length === 0 ? (
        <EmptyState title="Belum ada transaksi rutin">
          Gaji, tagihan, atau tabungan bisa tercatat sendiri tepat waktu.
        </EmptyState>
      ) : null}
      {items?.length ? (
        <ul
          className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
          data-testid="recurring-list"
        >
          {items.map((item) => (
            <RecurringCard
              item={item}
              key={item.id}
              onEdit={() => setSheet({ item })}
            />
          ))}
        </ul>
      ) : null}
      <Suspense fallback={null}>
        {sheet ? (
          <RecurringForm item={sheet.item} onClose={() => setSheet(null)} />
        ) : null}
      </Suspense>
    </div>
  );
}

function getStatusText(item: RecurringTransactionItem): string {
  if (!item.wallet || item.wallet.isArchived) {
    return "Dompetnya sudah tidak ada. Pilih dompet lain dulu.";
  }
  return item.isActive
    ? `Berikutnya: ${formatDayLabel(item.nextRunDate)}`
    : "Tidak dicatat sampai diaktifkan lagi";
}

function RecurringCard({
  item,
  onEdit,
}: {
  item: RecurringTransactionItem;
  onEdit: () => void;
}) {
  const toggle = useAction();
  const wallets = [item.wallet?.name, item.targetWallet?.name]
    .filter(Boolean)
    .join(" ke ");
  const schedule = describeSchedule({
    day: item.dayOfMonth ?? item.dayOfWeek ?? 1,
    frequency: item.frequency,
  });

  function changeActive(isActive: boolean) {
    void toggle.run(async () => {
      await apiFetch(`/api/recurring/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive }),
      });
      await refreshSchedules(item.nextRunDate);
    });
  }

  return (
    <li
      className="panel grid grid-cols-1 content-between gap-2"
      data-testid={`recurring-item-${item.id}`}
    >
      <button
        className="t-focus flex min-h-14 items-center gap-3.5 rounded-xl text-left"
        data-testid={`recurring-edit-btn-${item.id}`}
        onClick={onEdit}
        type="button"
      >
        <span
          aria-hidden="true"
          className="bg-raised flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px]"
          style={{ color: item.category?.color ?? "var(--color-kuning)" }}
        >
          <DomainIcon
            className="h-5 w-5"
            name={item.type === "TRANSFER" ? "transfer" : item.category?.icon}
          />
        </span>
        <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3">
          <span className="min-w-0 flex-[1_1_7rem]">
            <span className="text-cream block font-bold break-words">
              {item.description}
            </span>
            <span className="text-soft block text-sm">{schedule}</span>
            <span className="text-muted block text-sm break-words">
              {[item.category?.name, wallets].filter(Boolean).join(", ")}
            </span>
          </span>
          <span
            className={`font-bold tabular-nums ${item.type === "INCOME" ? "text-mint" : "text-cream"}`}
          >
            {TRANSACTION_TYPE_META[item.type].sign}
            {formatIDR(item.amount)}
          </span>
        </span>
      </button>
      <Toggle
        checked={item.isActive}
        description={getStatusText(item)}
        disabled={toggle.busy}
        label={
          <>
            {item.isActive ? "Aktif" : "Dijeda"}
            <span className="sr-only">, {item.description}</span>
          </>
        }
        onChange={changeActive}
        testId={`recurring-toggle-${item.id}`}
      />
      {toggle.error ? <Notice>{toggle.error}</Notice> : null}
    </li>
  );
}
