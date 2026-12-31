"use client";

import { Send } from "lucide-react";
import { useState } from "react";
import { apiFetch, dispatchUangkuRefresh } from "@/components/uangku/api";
import { Loading, Notice, Toggle } from "@/components/uangku/controls";
import { useApi } from "@/components/uangku/data";
import { PageHeader, Panel } from "@/components/uangku/layout-parts";
import type { ProfileResponse, RecapResponse } from "@/components/uangku/types";
import { useAction } from "@/components/uangku/use-action";
import { formatIDR } from "@/lib/accounting";
import type { EmailResultCode } from "@/lib/email";

type Period = "weekly" | "monthly";
type SendResult = RecapResponse & { code?: EmailResultCode };

const PERIODS: readonly {
  description: string;
  field: "emailMonthlyRecap" | "emailWeeklyRecap";
  label: string;
  period: Period;
}[] = [
  {
    period: "weekly",
    field: "emailWeeklyRecap",
    label: "Mingguan",
    description: "Ringkasan 7 hari, tiap akhir pekan",
  },
  {
    period: "monthly",
    field: "emailMonthlyRecap",
    label: "Bulanan",
    description: "Ringkasan sebulan, tiap awal bulan",
  },
];

export default function RecapPage() {
  const { data, error, mutate } = useApi<ProfileResponse>("/api/profile");
  const preference = useAction();
  const sending = useAction();
  const [result, setResult] = useState<SendResult | null>(null);
  const user = data?.user;

  function changePreference(change: Partial<ProfileResponse["user"]>) {
    void preference.run(async () => {
      await mutate(
        apiFetch<ProfileResponse>("/api/profile", {
          method: "PATCH",
          body: JSON.stringify(change),
        }),
        {
          optimisticData: (current) =>
            ({
              ...current,
              user: { ...current?.user, ...change },
            }) as ProfileResponse,
          revalidate: false,
        }
      );
      dispatchUangkuRefresh();
    });
  }

  function sendNow(period: Period) {
    setResult(null);
    void sending.run(async () => {
      setResult(
        await apiFetch<SendResult>("/api/reports/send-recap", {
          method: "POST",
          body: JSON.stringify({ period }),
        })
      );
    });
  }

  return (
    <div className="grid grid-cols-1 gap-5" data-testid="recap-page">
      <PageHeader backHref="/settings" title="Rekap lewat email" />
      {error && !user ? <Notice>{error.message}</Notice> : null}
      {user || error ? null : <Loading />}
      {user ? (
        <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2">
          <Panel>
            {PERIODS.map(({ description, field, label, period }) => (
              <Toggle
                checked={user[field] ?? true}
                description={description}
                disabled={preference.busy}
                key={field}
                label={label}
                onChange={(checked) => changePreference({ [field]: checked })}
                testId={`settings-${period}-recap-toggle`}
              />
            ))}
            <p
              className="text-muted mt-2"
              data-testid="settings-recap-empty-note"
            >
              Hanya dikirim kalau ada catatan di periode itu.
            </p>
            {preference.error ? <Notice>{preference.error}</Notice> : null}
          </Panel>
          <Panel title="Kirim sekarang">
            <div className="grid grid-cols-1 gap-4">
              <p className="text-soft break-words">Ke {user.email}</p>
              <div className="flex flex-wrap gap-3">
                {PERIODS.map(({ label, period }) => (
                  <button
                    className="btn btn-white flex-1"
                    data-testid={`settings-send-${period}-recap-btn`}
                    disabled={sending.busy}
                    key={period}
                    onClick={() => sendNow(period)}
                    type="button"
                  >
                    <Send aria-hidden="true" className="h-4.5 w-4.5" />
                    {label}
                  </button>
                ))}
              </div>
              {sending.error ? <Notice>{sending.error}</Notice> : null}
              {result ? (
                <RecapResult email={user.email} result={result} />
              ) : null}
            </div>
          </Panel>
        </div>
      ) : null}
    </div>
  );
}

function getResultMessage(result: SendResult, email: string): string {
  if (result.sent) {
    return `Rekap dikirim ke ${email}.`;
  }
  // Pesan server untuk kode ini ditujukan ke pengelola situs, bukan pengguna.
  const isSetupIssue = result.code === "RESEND_DOMAIN_RESTRICTED";
  return (
    (isSetupIssue ? null : result.error) ??
    "Email belum bisa dikirim ke alamat ini. Coba lagi nanti."
  );
}

function RecapResult({ email, result }: { email: string; result: SendResult }) {
  const { preview } = result;
  const totals = preview
    ? ([
        ["Masuk", preview.totalIncome],
        ["Keluar", preview.totalExpense],
        ["Selisih", preview.netCashflow],
      ] as const)
    : [];
  return (
    <div
      className="grid grid-cols-1 gap-3"
      data-testid="settings-recap-feedback"
    >
      <Notice tone="info">{getResultMessage(result, email)}</Notice>
      {preview ? (
        <div>
          <p className="mb-2 font-bold">{preview.periodLabel}</p>
          <dl className="grid grid-cols-1 gap-1.5">
            {totals.map(([label, value]) => (
              <div className="flex justify-between gap-4" key={label}>
                <dt className="text-soft">{label}</dt>
                <dd className="font-bold tabular-nums">{formatIDR(value)}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
    </div>
  );
}
