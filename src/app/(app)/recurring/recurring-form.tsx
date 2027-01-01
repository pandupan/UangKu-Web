"use client";

import { Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { apiFetch, dispatchUangkuRefresh } from "@/components/uangku/api";
import { ConfirmSheet } from "@/components/uangku/confirm-sheet";
import { AmountField, ChipGroup, Notice } from "@/components/uangku/controls";
import { Sheet } from "@/components/uangku/sheet";
import { useUangkuShell } from "@/components/uangku/shell-context";
import { StickerDatePicker } from "@/components/uangku/sticker-date-picker";
import { StickerSelect } from "@/components/uangku/sticker-select";
import type {
  RecurringFrequency,
  RecurringTransactionItem,
  RecurringTransactionType,
} from "@/components/uangku/types";
import { useAction } from "@/components/uangku/use-action";
import { WalletIcon } from "@/components/uangku/wallet-icons";
import { formatIDR } from "@/lib/accounting";
import { DAY_NAMES, getTodayDateInput } from "@/lib/dates";
import { getFirstRunDate, getScheduleDay, refreshSchedules } from "./schedule";

const TYPE_OPTIONS = (
  [
    ["EXPENSE", "Keluar"],
    ["INCOME", "Masuk"],
    ["TRANSFER", "Transfer"],
  ] as const
).map(([value, label]) => ({
  label,
  testId: `recurring-type-${value}`,
  value,
}));

const FREQUENCY_OPTIONS = (
  [
    ["MONTHLY", "Bulanan"],
    ["WEEKLY", "Mingguan"],
    ["DAILY", "Harian"],
  ] as const
).map(([value, label]) => ({
  label,
  testId: `recurring-frequency-${value}`,
  value,
}));

const WEEKDAY_OPTIONS = [1, 2, 3, 4, 5, 6, 0].map((day) => ({
  label: DAY_NAMES[day],
  testId: `recurring-weekday-${day}`,
  value: String(day),
}));

const MONTH_DAY_OPTIONS = Array.from({ length: 31 }, (_, index) => ({
  label: `Tanggal ${index + 1}`,
  subtitle: index >= 28 ? "Akhir bulan kalau bulannya lebih pendek" : undefined,
  value: String(index + 1),
}));

/** Lembar tambah transaksi rutin, atau ubah dan hapus bila `item` diisi. */
export function RecurringForm({
  item,
  onClose,
}: {
  item?: RecurringTransactionItem;
  onClose: () => void;
}) {
  const formId = useId();
  const { categories, wallets } = useUangkuShell();
  const { busy, error, run, setError } = useAction();

  const [type, setType] = useState<RecurringTransactionType>(
    item?.type ?? "EXPENSE"
  );
  const [amount, setAmount] = useState(item?.amount ?? 0);
  const [description, setDescription] = useState(item?.description ?? "");
  const [frequency, setFrequency] = useState<RecurringFrequency>(
    item?.frequency ?? "MONTHLY"
  );
  const [runDate, setRunDate] = useState(
    item?.nextRunDate ?? getTodayDateInput()
  );
  const [day, setDay] = useState(
    item?.dayOfMonth ?? item?.dayOfWeek ?? getScheduleDay(frequency, runDate)
  );
  const [walletId, setWalletId] = useState(
    item?.walletId ?? wallets[0]?.id ?? ""
  );
  const [pickedTargetId, setTargetWalletId] = useState(
    item?.targetWalletId ?? ""
  );
  const [categoryId, setCategoryId] = useState(item?.categoryId ?? "");
  const [confirming, setConfirming] = useState(false);

  const targets = wallets.filter((wallet) => wallet.id !== walletId);
  const targetWalletId =
    targets.find((wallet) => wallet.id === pickedTargetId)?.id ??
    targets[0]?.id ??
    "";
  const isTransfer = type === "TRANSFER";
  const toOptions = (list: typeof wallets) =>
    list.map((wallet) => ({
      icon: <WalletIcon icon={wallet.icon} size="xs" type={wallet.type} />,
      label: wallet.name,
      subtitle: formatIDR(wallet.balance),
      value: wallet.id,
    }));

  /** Hari jadwal dan tanggal berikutnya selalu cocok satu sama lain. */
  function changeSchedule(nextFrequency: RecurringFrequency, nextDay: number) {
    setFrequency(nextFrequency);
    setDay(nextDay);
    setRunDate(getFirstRunDate({ day: nextDay, frequency: nextFrequency }));
  }

  function findProblem(): string | null {
    if (amount <= 0) {
      return "Isi nominalnya dulu ya.";
    }
    if (!description.trim()) {
      return "Tulis untuk apa catatan ini.";
    }
    return isTransfer && !targetWalletId
      ? "Transfer butuh dua dompet. Tambah satu dompet lagi dulu ya."
      : null;
  }

  function save() {
    const problem = findProblem();
    if (problem) {
      setError(problem);
      return;
    }
    const payload = {
      amount,
      dayOfMonth: frequency === "MONTHLY" ? day : null,
      dayOfWeek: frequency === "WEEKLY" ? day : null,
      description: description.trim(),
      frequency,
      type,
      walletId,
      ...(isTransfer
        ? { categoryId: null, targetWalletId }
        : { categoryId: categoryId || null, targetWalletId: null }),
    };
    void run(async () => {
      await (item
        ? apiFetch(`/api/recurring/${item.id}`, {
            method: "PATCH",
            body: JSON.stringify({ ...payload, nextRunDate: runDate }),
          })
        : apiFetch("/api/recurring", {
            method: "POST",
            body: JSON.stringify({ ...payload, startDate: runDate }),
          }));
      await refreshSchedules(runDate);
      onClose();
    });
  }

  if (item && confirming) {
    return (
      <ConfirmSheet
        confirmLabel="Hapus"
        confirmTestId="recurring-delete-confirm"
        onClose={onClose}
        onConfirm={async () => {
          await apiFetch(`/api/recurring/${item.id}`, { method: "DELETE" });
          dispatchUangkuRefresh();
        }}
        testId="recurring-delete-sheet"
        title={`Hapus ${item.description}?`}
      >
        <p>
          Tidak akan dicatat lagi. Yang sudah tercatat tetap ada. Kalau hanya
          mau berhenti sebentar, jeda saja.
        </p>
      </ConfirmSheet>
    );
  }

  return (
    <Sheet
      footer={
        <div className="flex gap-3">
          {item ? (
            <button
              className="btn btn-danger"
              data-testid="recurring-delete-btn"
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
            data-testid="recurring-submit-btn"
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
      testId="recurring-modal"
      title={item ? "Ubah transaksi rutin" : "Transaksi rutin baru"}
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
        <ChipGroup
          fill
          label="Jenis"
          onChange={(next) => {
            setType(next);
            setCategoryId("");
          }}
          options={TYPE_OPTIONS}
          value={type}
        />
        <AmountField
          big
          label="Nominal"
          onChange={setAmount}
          testId="recurring-amount-input"
          value={amount}
        />
        <div>
          <label className="field-label" htmlFor={`${formId}-description`}>
            Untuk apa
          </label>
          <input
            autoComplete="off"
            className="field"
            data-testid="recurring-description-input"
            id={`${formId}-description`}
            maxLength={240}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Misalnya gaji, listrik, atau sewa kos"
            value={description}
          />
        </div>

        <div className="grid grid-cols-1 gap-3">
          <p className="field-label mb-0">Seberapa sering</p>
          <ChipGroup
            fill
            label="Seberapa sering"
            onChange={(next) =>
              changeSchedule(next, getScheduleDay(next, runDate))
            }
            options={FREQUENCY_OPTIONS}
            value={frequency}
          />
          {frequency === "WEEKLY" ? (
            <ChipGroup
              label="Hari"
              onChange={(next) => changeSchedule("WEEKLY", Number(next))}
              options={WEEKDAY_OPTIONS}
              value={String(day)}
            />
          ) : null}
          {frequency === "MONTHLY" ? (
            <StickerSelect
              label="Tanggal"
              onChange={(next) => changeSchedule("MONTHLY", Number(next))}
              options={MONTH_DAY_OPTIONS}
              triggerTestId="recurring-day-of-month-select"
              value={String(day)}
            />
          ) : null}
          <StickerDatePicker
            label={item ? "Berikutnya" : "Mulai"}
            onChange={(next) => {
              setRunDate(next);
              setDay(getScheduleDay(frequency, next));
            }}
            testId="recurring-start-date"
            value={runDate}
          />
        </div>

        <StickerSelect
          label={isTransfer ? "Dari dompet" : "Dompet"}
          onChange={setWalletId}
          options={toOptions(wallets)}
          triggerTestId="recurring-wallet-select"
          value={walletId}
        />
        {isTransfer ? (
          <StickerSelect
            emptyText="Belum ada dompet lain."
            label="Ke dompet"
            onChange={setTargetWalletId}
            options={toOptions(targets)}
            triggerTestId="recurring-target-wallet-select"
            value={targetWalletId}
          />
        ) : (
          <StickerSelect
            label="Kategori (opsional)"
            onChange={setCategoryId}
            options={[
              { label: "Tanpa kategori", value: "" },
              ...categories
                .filter((category) => category.kind === type)
                .map((category) => ({
                  colorDot: category.color,
                  label: category.name,
                  value: category.id,
                })),
            ]}
            triggerTestId="recurring-category-select"
            value={categoryId}
          />
        )}
        {error ? <Notice testId="recurring-form-error">{error}</Notice> : null}
      </form>
    </Sheet>
  );
}
