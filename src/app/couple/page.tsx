"use client";

import {
  BellRing,
  Check,
  CheckCircle2,
  Copy,
  Image as ImageIcon,
  LogOut,
  Plus,
  Scale,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  apiFetch,
  dispatchUangkuRefresh,
  formatDateID,
  getCurrentMonthKey,
  getFileUrlFromKey,
  useUangkuRefresh,
} from "@/components/uangku/api";
import { AppShell, useUangkuShell } from "@/components/uangku/app-shell";
import { CoupleComparisonBars } from "@/components/uangku/charts";
import { CoupleArchiveSection } from "@/components/uangku/couple-archive-section";
import { CoupleEmptyState } from "@/components/uangku/couple-empty-state";
import { MonthPicker } from "@/components/uangku/month-picker";
import { ReceiptPreviewModal } from "@/components/uangku/receipt-preview-modal";
import type { SettleModalMode } from "@/components/uangku/settle-modal";
import { SettleModal } from "@/components/uangku/settle-modal";
import {
  DebtStatusBadge,
  TRANSACTION_TYPE_META,
  TransactionTypeBadge,
  WALLET_TYPE_META,
} from "@/components/uangku/stickers";
import type {
  CoupleResponse,
  CoupleSpaceDetail,
  TransactionItem,
} from "@/components/uangku/types";
import { Avatar } from "@/components/ui/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { NumberTicker } from "@/components/ui/number-ticker";
import { Skeleton } from "@/components/ui/shimmer-loader";
import { Spinner } from "@/components/ui/spinner";
import { formatIDR } from "@/lib/accounting";

function getNetDebtText(space: CoupleSpaceDetail): string {
  const { netDebt } = space.summary;
  if (
    !(netDebt.debtorUserId && netDebt.creditorUserId) ||
    netDebt.netAmount <= 0
  ) {
    return "Sudah impas! Tidak ada sisa Patungan yang belum lunas.";
  }
  const debtor =
    space.members.find((m) => m.userId === netDebt.debtorUserId)?.user.name ??
    "Pasangan";
  const creditor =
    space.members.find((m) => m.userId === netDebt.creditorUserId)?.user.name ??
    "Pasangan";
  return `${debtor} berhutang ${formatIDR(netDebt.netAmount)} ke ${creditor}`;
}

function CoupleUnpairModal({
  spaceName,
  unpairing,
  onCancel,
  onConfirm,
}: {
  onCancel: () => void;
  onConfirm: () => void;
  spaceName: string;
  unpairing: boolean;
}) {
  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4"
      data-testid="couple-unpair-modal"
      role="dialog"
    >
      <div className="sticker-card-lg w-full max-w-md overflow-hidden rounded-3xl bg-[#222226]">
        <div className="bg-stripe-orange border-b-[2.5px] border-[#111111] px-5 py-4 text-white">
          <h3 className="font-display text-xl font-bold">
            Keluar dari Ruang Pasangan?
          </h3>
        </div>
        <div className="space-y-4 p-5">
          <p className="text-sm leading-relaxed text-[#E2DFEB]">
            Ruang <strong>{spaceName}</strong> akan dipindahkan ke{" "}
            <strong>Arsip Ruang Pasangan</strong> (status baca-saja).
          </p>
          <ul className="space-y-1.5 rounded-2xl border-2 border-[#111111] bg-[#161618] p-3.5 text-xs text-[#C8C3D6]">
            <li>
              • Riwayat Transaksi bersama & Dompet Bersama tidak dihapus dan
              tetap dapat dibaca oleh kedua akun.
            </li>
            <li>
              • Sisa Hutang & Piutang yang belum lunas tetap terlihat dan dapat
              dilunasi secara manual satu arah.
            </li>
          </ul>
          <div className="flex justify-end gap-2.5">
            <button
              className="sticker-btn rounded-full bg-[#2E2D38] px-4 py-2 text-xs font-bold text-[#FAF8F4]"
              disabled={unpairing}
              onClick={onCancel}
              type="button"
            >
              Batal
            </button>
            <button
              className="sticker-btn inline-flex items-center gap-1.5 rounded-full bg-[#E85D26] px-5 py-2 text-xs font-extrabold text-[#111111]"
              data-testid="couple-unpair-confirm-btn"
              disabled={unpairing}
              onClick={onConfirm}
              type="button"
            >
              {unpairing ? <Spinner size={13} /> : null}
              Ya, Arsipkan & Keluar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function CouplePageContent() {
  const { user, wallets, openTransactionModal, refreshShellMeta } =
    useUangkuShell();
  const currentUserId = user?.id ?? "";

  const [month, setMonth] = useState(getCurrentMonthKey);
  const [data, setData] = useState<CoupleResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const [settleTx, setSettleTx] = useState<TransactionItem | null>(null);
  const [settleMode, setSettleMode] = useState<SettleModalMode>("MARK_PAID");
  const [previewKey, setPreviewKey] = useState<string | null>(null);

  const [unpairOpen, setUnpairOpen] = useState(false);
  const [unpairing, setUnpairing] = useState(false);

  const loadCouple = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch<CoupleResponse>(
        `/api/couple?month=${encodeURIComponent(month)}`
      );
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memuat Ruang Pasangan."
      );
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    setLoading(true);
    void loadCouple();
  }, [loadCouple]);

  useUangkuRefresh(
    useCallback(() => {
      void loadCouple();
    }, [loadCouple])
  );

  async function handleCopyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  }

  async function handleConfirmUnpair() {
    setUnpairing(true);
    setError(null);
    try {
      await apiFetch("/api/couple/leave", { method: "POST" });
      setUnpairOpen(false);
      await refreshShellMeta();
      dispatchUangkuRefresh();
      await loadCouple();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal keluar dari Ruang Pasangan."
      );
    } finally {
      setUnpairing(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-5">
        <Skeleton height={160} radius={24} />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Skeleton height={140} radius={24} />
          <Skeleton height={140} radius={24} />
          <Skeleton height={140} radius={24} />
        </div>
      </div>
    );
  }

  const activeSpace = data?.activeSpace ?? null;
  const archivedSpaces = data?.archivedSpaces ?? [];
  const myOwnedWallets = wallets.filter(
    (w) => !w.isArchived && (w.userId === currentUserId || w.type === "SHARED")
  );

  if (!activeSpace) {
    return (
      <div className="space-y-6" data-testid="couple-page">
        {error ? (
          <div className="sticker-card-sm rounded-2xl bg-[#E85D26] px-4 py-3 text-sm font-bold text-[#111111]">
            {error}
          </div>
        ) : null}
        <CoupleEmptyState
          onSpaceReady={async () => {
            await refreshShellMeta();
            await loadCouple();
          }}
        />
        <CoupleArchiveSection
          archivedSpaces={archivedSpaces}
          currentUserId={currentUserId}
          onSettleArchivedDebt={(tx) => {
            setSettleMode("SETTLE_EXTERNAL");
            setSettleTx(tx);
          }}
        />
        <SettleModal
          mode={settleMode}
          onClose={() => setSettleTx(null)}
          onSuccess={() => void loadCouple()}
          transaction={settleTx}
          wallets={myOwnedWallets}
        />
      </div>
    );
  }

  const incomingConfirmations = activeSpace.pendingConfirmations.filter(
    (tx) => tx.type === "RECEIVABLE" && tx.userId === currentUserId
  );
  const outgoingConfirmations = activeSpace.pendingConfirmations.filter(
    (tx) => tx.type === "DEBT" && tx.userId === currentUserId
  );
  const netDebtSentence = getNetDebtText(activeSpace);
  const isSettledEven = activeSpace.summary.netDebt.netAmount <= 0;
  const hasPartner = activeSpace.members.length >= 2;

  return (
    <div className="space-y-6" data-testid="couple-page">
      {error ? (
        <div className="sticker-card-sm rounded-2xl bg-[#E85D26] px-4 py-3 text-sm font-bold text-[#111111]">
          {error}
        </div>
      ) : null}

      {/* Active Space Dotted Plum Header */}
      <div className="sticker-card-lg bg-plum-dots rounded-3xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="bg-stripe-mint inline-flex items-center gap-1 rounded-full border-2 border-[#111111] px-3 py-0.5 text-xs font-extrabold text-[#111111]">
                <Users className="h-3.5 w-3.5" />
                Ruang Pasangan Aktif
              </span>
              <button
                className="sticker-btn font-mono-code inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-0.5 text-xs font-bold text-[#111111]"
                data-testid="couple-invite-code-copy"
                onClick={() => void handleCopyCode(activeSpace.inviteCode)}
                title="Salin kode undangan"
                type="button"
              >
                <span>Kode: {activeSpace.inviteCode}</span>
                {copiedCode ? (
                  <Check className="h-3.5 w-3.5 text-[#1E8A4F]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            <h1
              className="font-display text-3xl font-bold text-white sm:text-4xl"
              data-testid="couple-space-title"
            >
              {activeSpace.name}
            </h1>

            {/* Paired Members */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {activeSpace.members.map((member) => (
                <div
                  className="inline-flex items-center gap-2 rounded-full border-2 border-[#111111] bg-[#161618] px-3 py-1"
                  key={member.userId}
                >
                  <Avatar
                    name={member.user.name}
                    size={24}
                    src={
                      member.user.image
                        ? getFileUrlFromKey(member.user.image)
                        : undefined
                    }
                  />
                  <span className="text-xs font-bold text-[#FAF8F4]">
                    {member.user.name}
                    {member.userId === currentUserId ? " (Kamu)" : ""}
                  </span>
                </div>
              ))}
              {!hasPartner && (
                <span className="rounded-full border-2 border-dashed border-[#FFD54F] px-3 py-1 text-xs font-bold text-[#FFD54F]">
                  Menunggu pasangan bergabung pakai kode{" "}
                  {activeSpace.inviteCode}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <MonthPicker month={month} onChange={setMonth} />
            {hasPartner && (
              <button
                className="sticker-btn inline-flex items-center gap-1.5 rounded-full bg-[#FFD54F] px-4 py-2 text-xs font-extrabold text-[#111111]"
                data-testid="couple-add-patungan-btn"
                onClick={() =>
                  openTransactionModal({
                    type: "EXPENSE",
                    enablePatungan: true,
                    coupleSpaceId: activeSpace.id,
                  })
                }
                type="button"
              >
                <Plus className="h-4 w-4" />
                Catat Patungan
              </button>
            )}
            <button
              className="sticker-btn inline-flex items-center gap-1.5 rounded-full bg-[#E85D26] px-4 py-2 text-xs font-extrabold text-[#111111]"
              data-testid="couple-unpair-open-btn"
              onClick={() => setUnpairOpen(true)}
              type="button"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar (Unpair)
            </button>
          </div>
        </div>
      </div>

      {/* High-Visibility Konfirmasi Pelunasan Banner (Creditor View) */}
      {incomingConfirmations.length > 0 && (
        <section
          className="sticker-card bg-stripe-yellow rounded-3xl p-5 text-[#111111]"
          data-testid="couple-pending-confirmations-banner"
        >
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#111111] bg-[#E85D26] text-white">
              <BellRing className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-display text-xl font-bold">
                Permintaan Konfirmasi Pelunasan ({incomingConfirmations.length})
              </h2>
              <p className="text-xs font-bold">
                Pasanganmu sudah menandai pembayaran. Pilih Dompet penerima lalu
                klik Konfirmasi Terima agar saldo keduanya diperbarui.
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {incomingConfirmations.map((tx) => (
              <div
                className="sticker-card-sm flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4"
                data-testid={`pending-confirmation-item-${tx.id}`}
                key={tx.id}
              >
                <div>
                  <p className="text-sm font-extrabold text-[#111111]">
                    {tx.counterpartyUser?.name ??
                      tx.counterpartyName ??
                      "Pasangan"}{" "}
                    melunasi:{" "}
                    <span className="font-display text-lg text-[#E85D26] tabular-nums">
                      {formatIDR(tx.amount)}
                    </span>
                  </p>
                  <p className="text-xs font-semibold text-[#4E4B5A]">
                    {tx.description} · {formatDateID(tx.date)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {tx.settlementProofKey ? (
                    <button
                      className="sticker-btn inline-flex items-center gap-1 rounded-full bg-[#FAF8F4] px-3 py-1.5 text-xs font-bold text-[#111111]"
                      onClick={() => setPreviewKey(tx.settlementProofKey)}
                      type="button"
                    >
                      <ImageIcon className="h-3.5 w-3.5" />
                      Lihat Bukti
                    </button>
                  ) : null}
                  <button
                    className="sticker-btn inline-flex items-center gap-1.5 rounded-full bg-[#8AE8A8] px-4 py-2 text-xs font-extrabold text-[#111111]"
                    data-testid={`confirm-receive-btn-${tx.id}`}
                    onClick={() => {
                      setSettleMode("CONFIRM");
                      setSettleTx(tx);
                    }}
                    type="button"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    Konfirmasi Terima
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Outgoing Pending Confirmations Info */}
      {outgoingConfirmations.length > 0 && (
        <div className="sticker-card-sm rounded-2xl bg-[#2E2744] px-4 py-3 text-xs font-semibold text-[#EAE4FA]">
          Kamu punya <strong>{outgoingConfirmations.length}</strong> pelunasan
          yang sedang menunggu <strong>Konfirmasi Terima</strong> dari
          pasanganmu. Saldo Dompet baru berubah setelah pasangan mengonfirmasi.
        </div>
      )}

      {/* 3 Hero Couple KPIs (Zero Double-Count!) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div
          className="sticker-card bg-batik-kawung rounded-3xl p-5 text-[#111111]"
          data-testid="couple-total-shared-balance-card"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#111111] bg-white px-3 py-0.5 text-xs font-extrabold">
            <Wallet className="h-3.5 w-3.5" />
            Total Uang Bersama
          </span>
          <div
            className="font-display mt-4 text-3xl font-bold tabular-nums sm:text-4xl"
            data-testid="couple-total-shared-balance"
          >
            <span className="mr-1">Rp</span>
            <NumberTicker
              locale="id-ID"
              value={activeSpace.summary.totalSharedBalance}
            />
          </div>
          <p className="mt-1.5 text-xs font-semibold text-[#2E291C]">
            Gabungan Dompet Bersama + Dompet pribadi yang dibagikan (tanpa
            hitung ganda).
          </p>
        </div>

        <div
          className="sticker-card rounded-3xl bg-[#E85D26] p-5 text-[#111111]"
          data-testid="couple-total-shared-expense-card"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#111111] bg-white px-3 py-0.5 text-xs font-extrabold">
            Total Pengeluaran Bersama
          </span>
          <p
            className="font-display mt-4 text-3xl font-bold tabular-nums sm:text-4xl"
            data-testid="couple-total-shared-expense"
          >
            {formatIDR(activeSpace.summary.totalSharedExpense)}
          </p>
          <p className="mt-1.5 text-xs font-semibold text-[#2D1106]">
            Setiap Patungan dihitung tepat 1x sesuai nominal transaksi.
          </p>
        </div>

        <div
          className={`sticker-card rounded-3xl p-5 text-[#111111] ${
            isSettledEven ? "bg-[#8AE8A8]" : "bg-[#A78BFA]"
          }`}
          data-testid="couple-net-debt-card"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#111111] bg-white px-3 py-0.5 text-xs font-extrabold">
            <Scale className="h-3.5 w-3.5" />
            Status Patungan Bersih
          </span>
          <p
            className="font-display mt-4 text-xl leading-snug font-bold sm:text-2xl"
            data-testid="couple-net-debt-text"
          >
            {netDebtSentence}
          </p>
          <p className="mt-1.5 text-xs font-semibold opacity-85">
            Otomatis terhitung dari seluruh Patungan & Hutang-Piutang pasangan.
          </p>
        </div>
      </div>

      {/* Middle Row: Partner Comparison + Unsettled Obligations */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="sticker-card bg-topo-navy rounded-3xl p-5 lg:col-span-5">
          <h2 className="font-display text-xl font-bold text-[#FAF8F4]">
            Perbandingan Pengeluaran Pasangan
          </h2>
          <p className="mb-4 text-xs text-[#A8A4B3]">
            Siapa yang membayar di awal vs porsi beban efektif masing-masing
          </p>
          <CoupleComparisonBars
            effectiveShareByMember={activeSpace.summary.effectiveShareByMember}
            members={activeSpace.members}
            paidByMember={activeSpace.summary.paidByMember}
          />
        </section>

        <section className="sticker-card rounded-3xl bg-[#222226] p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-bold text-[#FAF8F4]">
                Hutang & Piutang Pasangan Belum Lunas
              </h2>
              <p className="text-xs text-[#A8A4B3]">
                Pihak yang berhutang dapat klik Tandai Sudah Bayar dengan
                Konfirmasi Pelunasan dua arah
              </p>
            </div>
          </div>

          {activeSpace.unsettledObligations.length === 0 ? (
            <div className="uangku-empty">
              <EmptyState
                text="Semua Patungan & Hutang-Piutang antar pasangan sudah lunas!"
                title="Tidak ada kewajiban belum lunas"
              />
            </div>
          ) : (
            <div className="space-y-2.5">
              {activeSpace.unsettledObligations
                .filter((tx) => tx.userId === currentUserId)
                .map((tx) => {
                  const canMarkPaid =
                    tx.type === "DEBT" && tx.debtStatus === "UNPAID";
                  const canConfirm =
                    tx.type === "RECEIVABLE" &&
                    tx.debtStatus === "PENDING_CONFIRMATION";

                  return (
                    <div
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#111111] bg-[#161618] p-4"
                      data-testid={`couple-obligation-${tx.id}`}
                      key={tx.id}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-[#FAF8F4]">
                          {tx.description}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                          <TransactionTypeBadge type={tx.type} />
                          <DebtStatusBadge status={tx.debtStatus} />
                          <span className="text-[#A8A4B3]">
                            · {tx.type === "DEBT" ? "Kepada " : "Dari "}
                            {tx.counterpartyUser?.name ??
                              tx.counterpartyName ??
                              "Pasangan"}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-display text-lg font-bold text-[#FFD54F] tabular-nums">
                          {formatIDR(tx.amount)}
                        </span>

                        {canMarkPaid ? (
                          <button
                            className="sticker-btn inline-flex items-center gap-1.5 rounded-full bg-[#FFD54F] px-3.5 py-1.5 text-xs font-extrabold text-[#111111]"
                            data-testid={`couple-mark-paid-btn-${tx.id}`}
                            onClick={() => {
                              setSettleMode("MARK_PAID");
                              setSettleTx(tx);
                            }}
                            type="button"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Tandai Sudah Bayar
                          </button>
                        ) : null}

                        {canConfirm ? (
                          <button
                            className="sticker-btn inline-flex items-center gap-1.5 rounded-full bg-[#8AE8A8] px-3.5 py-1.5 text-xs font-extrabold text-[#111111]"
                            data-testid={`couple-confirm-btn-${tx.id}`}
                            onClick={() => {
                              setSettleMode("CONFIRM");
                              setSettleTx(tx);
                            }}
                            type="button"
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Konfirmasi Terima
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </section>
      </div>

      {/* Bottom Row: Shared Wallets + Shared Transactions */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="sticker-card rounded-3xl bg-[#222226] p-5 lg:col-span-5">
          <h2 className="font-display text-xl font-bold text-[#FAF8F4]">
            Dompet Bersama & Dibagikan
          </h2>
          <p className="mb-4 text-xs text-[#A8A4B3]">
            Seluruh Dompet yang masuk dalam hitungan Total Uang Bersama
          </p>

          {activeSpace.wallets.length === 0 ? (
            <p className="text-xs text-[#A8A4B3]">
              Belum ada Dompet Bersama atau Dompet yang dibagikan.
            </p>
          ) : (
            <div className="space-y-2.5">
              {activeSpace.wallets.map((w) => {
                const meta = WALLET_TYPE_META[w.type];
                return (
                  <div
                    className="flex items-center justify-between gap-3 rounded-2xl border-2 border-[#111111] bg-[#1E1C36] p-3.5"
                    key={w.id}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="h-3 w-3 rounded-full border border-[#111111]"
                          style={{ backgroundColor: w.color || meta.accent }}
                        />
                        <p className="truncate text-sm font-bold text-[#FAF8F4]">
                          {w.name}
                        </p>
                        <span className="font-mono-code rounded-full border border-[#111111] bg-[#FFD54F] px-2 py-0.5 text-[10px] font-bold text-[#111111]">
                          {meta.code}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#A8A4B3]">
                        {w.type === "SHARED"
                          ? "Dompet Bersama"
                          : `Dibagikan oleh ${w.user?.name ?? "Pasangan"}`}
                      </p>
                    </div>
                    <span className="font-display shrink-0 text-base font-bold text-[#FFD54F] tabular-nums">
                      {formatIDR(w.balance)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="sticker-card rounded-3xl bg-[#222226] p-5 lg:col-span-7">
          <h2 className="font-display text-xl font-bold text-[#FAF8F4]">
            Transaksi Bersama
          </h2>
          <p className="mb-4 text-xs text-[#A8A4B3]">
            Aktivitas Patungan & Dompet Bersama di bulan ini
          </p>

          {activeSpace.transactions.length === 0 ? (
            <div className="uangku-empty">
              <EmptyState
                text="Klik Catat Patungan di atas atau gunakan Catatan Suara AI untuk mencatat transaksi bersama."
                title="Belum ada Transaksi Bersama"
              />
            </div>
          ) : (
            <ul className="space-y-2.5">
              {activeSpace.transactions.map((tx) => {
                const meta = TRANSACTION_TYPE_META[tx.type];
                const isPatungan =
                  tx.splitMode === "EQUAL" || tx.splitMode === "CUSTOM";
                return (
                  <li
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#111111] bg-[#161618] px-4 py-3"
                    key={tx.id}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#FAF8F4]">
                        {tx.description}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#A8A4B3]">
                        {formatDateID(tx.date)} · Dicatat oleh{" "}
                        <strong className="text-[#FAF8F4]">
                          {tx.user?.name ?? "Pasangan"}
                        </strong>
                        {tx.wallet ? ` · ${tx.wallet.name}` : ""}
                      </p>
                      {isPatungan &&
                      tx.payerShareAmount !== null &&
                      tx.partnerShareAmount !== null ? (
                        <p className="font-mono-code mt-1 text-[11px] text-[#FFD54F]">
                          Porsi pembayar {formatIDR(tx.payerShareAmount)} ·
                          Porsi pasangan {formatIDR(tx.partnerShareAmount)}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span
                        className={`font-display text-base font-bold tabular-nums ${meta.textOnDark}`}
                      >
                        {meta.sign}
                        {formatIDR(tx.amount)}
                      </span>
                      <div className="flex items-center gap-1">
                        <TransactionTypeBadge
                          isPatungan={isPatungan}
                          type={tx.type}
                        />
                        <DebtStatusBadge status={tx.debtStatus} />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Archived Couple Spaces (if any from past) */}
      <CoupleArchiveSection
        archivedSpaces={archivedSpaces}
        currentUserId={currentUserId}
        onSettleArchivedDebt={(tx) => {
          setSettleMode("SETTLE_EXTERNAL");
          setSettleTx(tx);
        }}
      />

      {/* Unpair Confirmation Modal */}
      {unpairOpen ? (
        <CoupleUnpairModal
          onCancel={() => setUnpairOpen(false)}
          onConfirm={() => void handleConfirmUnpair()}
          spaceName={activeSpace.name}
          unpairing={unpairing}
        />
      ) : null}

      {/* Settlement & Receipt Modals */}
      <SettleModal
        mode={settleMode}
        onClose={() => setSettleTx(null)}
        onSuccess={() => void loadCouple()}
        transaction={settleTx}
        wallets={myOwnedWallets}
      />

      <ReceiptPreviewModal
        fileKey={previewKey}
        onClose={() => setPreviewKey(null)}
        title="Lampiran Bukti Pelunasan"
      />
    </div>
  );
}

export default function CouplePage() {
  return (
    <AppShell>
      <CouplePageContent />
    </AppShell>
  );
}
