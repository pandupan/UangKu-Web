"use client";

import {
  BellRing,
  Check,
  CheckCircle2,
  Copy,
  FileDown,
  Image as ImageIcon,
  LogOut,
  Plus,
  QrCode,
  Scale,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import {
  apiFetch,
  buildAbsoluteInviteUrl,
  copyTextToClipboard,
  dispatchUangkuRefresh,
  formatDateID,
  getCurrentMonthKey,
  getFileUrlFromKey,
  getWalletTypeInfo,
  useModalEntered,
  useUangkuRefresh,
} from "@/components/uangku/api";
import { AppShell, useUangkuShell } from "@/components/uangku/app-shell";
import { CoupleComparisonBars } from "@/components/uangku/charts";
import { CoupleEmptyState } from "@/components/uangku/couple-empty-state";
import { MonthPicker } from "@/components/uangku/month-picker";
import {
  extractInviteCodeFromScan,
  QrCodeCard,
} from "@/components/uangku/qr-code";
import { ReceiptPreviewModal } from "@/components/uangku/receipt-preview-modal";
import type { SettleModalMode } from "@/components/uangku/settle-modal";
import { SettleModal } from "@/components/uangku/settle-modal";
import {
  DebtStatusBadge,
  TRANSACTION_TYPE_META,
  TransactionTypeBadge,
} from "@/components/uangku/stickers";
import type {
  CoupleResponse,
  CoupleSpaceDetail,
  TransactionItem,
} from "@/components/uangku/types";
import { WalletIcon } from "@/components/uangku/wallet-icons";
import { Avatar } from "@/components/ui/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { NumberTicker } from "@/components/ui/number-ticker";
import { Skeleton } from "@/components/ui/shimmer-loader";
import { Spinner } from "@/components/ui/spinner";
import { formatIDR } from "@/lib/accounting";

const ExportModal = lazy(() =>
  import("@/components/uangku/export-modal").then((mod) => ({
    default: mod.ExportModal,
  }))
);

function getNetDebtText(space: CoupleSpaceDetail): string {
  const { netDebt } = space.summary;
  if (
    !(netDebt.debtorUserId && netDebt.creditorUserId) ||
    netDebt.netAmount <= 0
  ) {
    return "Sudah impas! Tidak ada sisa patungan yang belum lunas.";
  }
  const debtor =
    space.members.find((m) => m.userId === netDebt.debtorUserId)?.user.name ??
    "Pasangan";
  const creditor =
    space.members.find((m) => m.userId === netDebt.creditorUserId)?.user.name ??
    "Pasangan";
  return `${debtor} berhutang ${formatIDR(netDebt.netAmount)} ke ${creditor}`;
}

function CoupleQrModal({
  space,
  onClose,
}: {
  onClose: () => void;
  space: CoupleSpaceDetail;
}) {
  const entered = useModalEntered(true);
  const inviteUrl = buildAbsoluteInviteUrl(
    space.inviteUrl || `/couple?join=${space.inviteCode}`
  );

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      aria-labelledby="couple-qr-modal-title"
      aria-modal="true"
      className={`t-modal-backdrop fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 ${entered ? "is-open" : ""}`}
      data-testid="couple-qr-modal"
      role="dialog"
    >
      <div
        className={`t-modal relative max-h-[92vh] w-full max-w-sm overflow-y-auto overscroll-contain rounded-3xl ${entered ? "is-open" : ""}`}
      >
        <button
          aria-label="Tutup QR undangan pasangan"
          className="sticker-btn t-btn t-btn--icon absolute top-3.5 right-3.5 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#111111]"
          data-testid="couple-qr-close-btn"
          onClick={onClose}
          type="button"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
        <h2 className="sr-only" id="couple-qr-modal-title">
          QR Undangan {space.name}
        </h2>
        <QrCodeCard
          code={space.inviteCode}
          downloadFileName={`uangku-pasangan-${space.inviteCode.toLowerCase()}.png`}
          headerClassName="px-10"
          shareText={`Gabung ke Ruang Pasangan "${space.name}" di UangKU pakai kode ${space.inviteCode}`}
          subtitle="Minta pasanganmu memindai QR ini atau masukkan kode undangan untuk bergabung."
          testIdPrefix="couple"
          title={`QR Undangan ${space.name}`}
          value={inviteUrl}
        />
      </div>
    </div>
  );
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
  const entered = useModalEntered(true);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !unpairing) {
        onCancel();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [unpairing, onCancel]);

  return (
    <div
      aria-labelledby="unpair-modal-title"
      aria-modal="true"
      className={`t-modal-backdrop fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 ${entered ? "is-open" : ""}`}
      data-testid="couple-unpair-modal"
      role="dialog"
    >
      <div
        className={`t-modal sticker-card-lg max-h-[92vh] w-full max-w-md overflow-hidden rounded-3xl bg-[#222226] ${entered ? "is-open" : ""}`}
      >
        <div className="bg-stripe-orange border-b-[2.5px] border-[#111111] px-5 py-4 text-white">
          <h2
            className="font-display text-xl font-bold"
            id="unpair-modal-title"
          >
            Keluar dari Ruang Pasangan?
          </h2>
        </div>
        <div className="space-y-4 overflow-y-auto overscroll-contain p-5">
          <p className="text-sm leading-relaxed text-[#E2DFEB]">
            Ruang <strong>{spaceName}</strong> akan langsung dihapus tanpa arsip
            riwayat. Pastikan kamu sudah menyimpan laporan jika diperlukan.
          </p>
          <ul className="space-y-1.5 rounded-2xl border-2 border-[#111111] bg-[#161618] p-3.5 text-xs text-[#C8C3D6]">
            <li>
              • Saldo dan riwayat transaksi pribadi masing-masing anggota tetap
              aman.
            </li>
            <li>
              • Dompet Bersama milik masing-masing orang diubah kembali menjadi
              dompet pribadi dengan saldo utuh.
            </li>
            <li>
              • Sisa hutang atau piutang pasangan yang belum lunas diubah
              menjadi catatan manual terpisah agar tidak hilang.
            </li>
          </ul>
          <div className="flex justify-end gap-2.5">
            <button
              className="sticker-btn t-btn min-h-10 rounded-full bg-[#2E2D38] px-4 py-2 text-xs font-bold text-[#FAF8F4]"
              disabled={unpairing}
              onClick={onCancel}
              type="button"
            >
              Batal
            </button>
            <button
              className="sticker-btn t-btn inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#E85D26] px-5 py-2 text-xs font-extrabold text-[#111111]"
              data-testid="couple-unpair-confirm-btn"
              disabled={unpairing}
              onClick={onConfirm}
              type="button"
            >
              {unpairing ? <Spinner size={13} /> : null}
              <span>Hapus Ruang & Keluar</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function CoupleSharedTransactionRow({ tx }: { tx: TransactionItem }) {
  const meta = TRANSACTION_TYPE_META[tx.type];
  const isPatungan = tx.splitMode === "EQUAL" || tx.splitMode === "CUSTOM";
  const isEachPays = tx.splitMode === "EACH_PAYS";
  const hasShares =
    (isPatungan || isEachPays) &&
    tx.payerShareAmount !== null &&
    tx.partnerShareAmount !== null;

  return (
    <li className="flex flex-col justify-between gap-3 rounded-2xl border-2 border-[#111111] bg-[#161618] px-4 py-3 sm:flex-row sm:items-start">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold text-[#FAF8F4]">
          {tx.description}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#A8A4B3]">
          <span>
            {formatDateID(tx.date)} · Dicatat oleh{" "}
            <strong className="text-[#FAF8F4]">
              {tx.user?.name ?? "Pasangan"}
            </strong>
          </span>
          {tx.wallet ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#24242C] px-2 py-0.5 text-[#D8D4E3]">
              <WalletIcon
                icon={tx.wallet.icon}
                size="xs"
                type={tx.wallet.type}
              />
              <span>{tx.wallet.name}</span>
            </span>
          ) : null}
          {isEachPays && tx.partnerWallet ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#24242C] px-2 py-0.5 text-[#D8D4E3]">
              <WalletIcon
                icon={tx.partnerWallet.icon}
                size="xs"
                type={tx.partnerWallet.type}
              />
              <span>{tx.partnerWallet.name}</span>
            </span>
          ) : null}
        </div>
        {hasShares ? (
          <p className="font-mono-code mt-1 text-[11px] text-[#FFD54F]">
            Porsi pembayar {formatIDR(tx.payerShareAmount ?? 0)} · Porsi
            pasangan {formatIDR(tx.partnerShareAmount ?? 0)}
            {isEachPays ? " · Potong dompet berdua" : ""}
          </p>
        ) : null}
      </div>

      <div className="flex shrink-0 flex-col items-end gap-1">
        <span
          className={`font-display text-base font-bold tabular-nums ${meta.textOnDark}`}
        >
          {meta.sign}
          {formatIDR(tx.amount)}
        </span>
        <div className="flex flex-wrap items-center justify-end gap-1">
          <TransactionTypeBadge isPatungan={isPatungan} type={tx.type} />
          {isEachPays ? (
            <span
              className="inline-flex items-center rounded-full border-2 border-[#111111] bg-[#8AE8A8] px-2.5 py-0.5 text-[11px] font-bold text-[#111111]"
              data-testid={`couple-each-pays-badge-${tx.id}`}
            >
              Bayar Masing-Masing
            </span>
          ) : null}
          <DebtStatusBadge status={tx.debtStatus} />
        </div>
      </div>
    </li>
  );
}

function CouplePendingConfirmationsBanner({
  incomingConfirmations,
  onPreviewProof,
  onConfirmTx,
}: {
  incomingConfirmations: TransactionItem[];
  onConfirmTx: (tx: TransactionItem) => void;
  onPreviewProof: (key: string) => void;
}) {
  if (incomingConfirmations.length === 0) {
    return null;
  }
  return (
    <section
      className="sticker-card bg-stripe-yellow rounded-3xl p-5 text-[#111111]"
      data-testid="couple-pending-confirmations-banner"
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#111111] bg-[#E85D26] text-white">
          <BellRing aria-hidden="true" className="h-4 w-4" />
        </span>
        <div>
          <h2 className="font-display text-xl font-bold">
            Permintaan Konfirmasi Pelunasan ({incomingConfirmations.length})
          </h2>
          <p className="text-xs font-bold">
            Pasanganmu sudah menandai pembayaran. Pilih dompet penerima lalu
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
            <div className="min-w-0 flex-1">
              <p className="text-sm font-extrabold break-words text-[#111111]">
                {tx.counterpartyUser?.name ?? tx.counterpartyName ?? "Pasangan"}{" "}
                melunasi:{" "}
                <span className="font-display text-lg text-[#E85D26] tabular-nums">
                  {formatIDR(tx.amount)}
                </span>
              </p>
              <p className="text-xs font-semibold break-words text-[#4E4B5A]">
                {tx.description} · {formatDateID(tx.date)}
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {tx.settlementProofKey ? (
                <button
                  className="sticker-btn t-btn inline-flex min-h-9 items-center gap-1 rounded-full bg-[#FAF8F4] px-3 py-1.5 text-xs font-bold text-[#111111]"
                  onClick={() => {
                    if (tx.settlementProofKey) {
                      onPreviewProof(tx.settlementProofKey);
                    }
                  }}
                  type="button"
                >
                  <ImageIcon aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Lihat Bukti</span>
                </button>
              ) : null}
              <button
                className="sticker-btn t-btn inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#8AE8A8] px-4 py-2 text-xs font-extrabold text-[#111111]"
                data-testid={`confirm-receive-btn-${tx.id}`}
                onClick={() => onConfirmTx(tx)}
                type="button"
              >
                <ShieldCheck aria-hidden="true" className="h-4 w-4" />
                <span>Konfirmasi Terima</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function CoupleObligationsCard({
  obligations,
  currentUserId,
  onMarkPaid,
  onConfirm,
}: {
  currentUserId: string;
  obligations: TransactionItem[];
  onConfirm: (tx: TransactionItem) => void;
  onMarkPaid: (tx: TransactionItem) => void;
}) {
  return (
    <section className="sticker-card rounded-3xl bg-[#222226] p-5 lg:col-span-7">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-xl font-bold text-[#FAF8F4]">
            Hutang & Piutang Pasangan Belum Lunas
          </h2>
          <p className="text-xs text-[#A8A4B3]">
            Pihak yang berhutang dapat klik Tandai Sudah Bayar dengan konfirmasi
            pelunasan dua arah
          </p>
        </div>
      </div>

      {obligations.length === 0 ? (
        <div className="uangku-empty">
          <EmptyState
            text="Semua patungan dan hutang-piutang antar pasangan sudah lunas."
            title="Tidak ada kewajiban belum lunas"
          />
        </div>
      ) : (
        <div className="space-y-2.5">
          {obligations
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
                        className="sticker-btn t-btn inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#FFD54F] px-3.5 py-1.5 text-xs font-extrabold text-[#111111]"
                        data-testid={`couple-mark-paid-btn-${tx.id}`}
                        onClick={() => onMarkPaid(tx)}
                        type="button"
                      >
                        <CheckCircle2
                          aria-hidden="true"
                          className="h-3.5 w-3.5"
                        />
                        <span>Tandai Sudah Bayar</span>
                      </button>
                    ) : null}

                    {canConfirm ? (
                      <button
                        className="sticker-btn t-btn inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#8AE8A8] px-3.5 py-1.5 text-xs font-extrabold text-[#111111]"
                        data-testid={`couple-confirm-btn-${tx.id}`}
                        onClick={() => onConfirm(tx)}
                        type="button"
                      >
                        <ShieldCheck
                          aria-hidden="true"
                          className="h-3.5 w-3.5"
                        />
                        <span>Konfirmasi Terima</span>
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
        </div>
      )}
    </section>
  );
}

function CoupleOutgoingPendingNote({ count }: { count: number }) {
  if (count <= 0) {
    return null;
  }
  return (
    <div className="sticker-card-sm rounded-2xl bg-[#2E2744] px-4 py-3 text-xs font-semibold text-[#EAE4FA]">
      Kamu punya <strong>{count}</strong> pelunasan yang sedang menunggu{" "}
      <strong>Konfirmasi Terima</strong> dari pasanganmu. Saldo dompet baru
      berubah setelah pasangan mengonfirmasi.
    </div>
  );
}

function CouplePageContent() {
  const searchParams = useSearchParams();
  const { user, wallets, openTransactionModal, refreshShellMeta } =
    useUangkuShell();
  const currentUserId = user?.id ?? "";
  const prefilledJoinCode = extractInviteCodeFromScan(
    searchParams.get("join") ?? "",
    "join"
  );

  const [month, setMonth] = useState(getCurrentMonthKey);
  const [data, setData] = useState<CoupleResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportLoaded, setExportLoaded] = useState(false);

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
    const ok = await copyTextToClipboard(code);
    if (ok) {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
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
  const myOwnedWallets = wallets.filter(
    (w) => !w.isArchived && (w.userId === currentUserId || w.type === "SHARED")
  );

  if (!activeSpace) {
    return (
      <div className="space-y-6" data-testid="couple-page">
        {error ? (
          <div
            className="sticker-card-sm rounded-2xl bg-[#E85D26] px-4 py-3 text-sm font-bold text-[#111111]"
            role="alert"
          >
            {error}
          </div>
        ) : null}
        <CoupleEmptyState
          initialInviteCode={prefilledJoinCode}
          onSpaceReady={async () => {
            await refreshShellMeta();
            await loadCouple();
          }}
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
        <div
          className="sticker-card-sm rounded-2xl bg-[#E85D26] px-4 py-3 text-sm font-bold text-[#111111]"
          role="alert"
        >
          {error}
        </div>
      ) : null}

      {/* Active Space Dotted Plum Header */}
      <div className="sticker-card-lg bg-plum-dots rounded-3xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="bg-stripe-mint inline-flex items-center gap-1 rounded-full border-2 border-[#111111] px-3 py-0.5 text-xs font-extrabold text-[#111111]">
                <Users aria-hidden="true" className="h-3.5 w-3.5" />
                <span>Ruang Pasangan Aktif</span>
              </span>
              <button
                aria-label={
                  copiedCode
                    ? `Kode undangan ${activeSpace.inviteCode} disalin`
                    : `Salin kode undangan ${activeSpace.inviteCode}`
                }
                className="sticker-btn t-btn font-mono-code inline-flex min-h-8 items-center gap-1.5 rounded-full bg-white px-3 py-0.5 text-xs font-bold text-[#111111]"
                data-testid="couple-invite-code-copy"
                onClick={() => void handleCopyCode(activeSpace.inviteCode)}
                title="Salin kode undangan"
                type="button"
              >
                <span>Kode: {activeSpace.inviteCode}</span>
                <span className="relative flex h-3.5 w-3.5 items-center justify-center">
                  <Copy
                    aria-hidden="true"
                    className={`absolute h-3.5 w-3.5 transition-[opacity,transform,filter] duration-300 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-opacity ${
                      copiedCode
                        ? "scale-[0.25] opacity-0 blur-[4px] motion-reduce:scale-100 motion-reduce:blur-none"
                        : "blur-0 scale-100 opacity-100"
                    }`}
                  />
                  <Check
                    aria-hidden="true"
                    className={`absolute h-3.5 w-3.5 text-[#1E8A4F] transition-[opacity,transform,filter] duration-300 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-opacity ${
                      copiedCode
                        ? "blur-0 scale-100 opacity-100"
                        : "scale-[0.25] opacity-0 blur-[4px] motion-reduce:scale-100 motion-reduce:blur-none"
                    }`}
                  />
                </span>
              </button>
              <button
                className="sticker-btn t-btn inline-flex min-h-8 items-center gap-1.5 rounded-full bg-[#FFD54F] px-3 py-0.5 text-xs font-extrabold text-[#111111]"
                data-testid="couple-qr-open-btn"
                onClick={() => setQrOpen(true)}
                type="button"
              >
                <QrCode aria-hidden="true" className="h-3.5 w-3.5" />
                <span>QR Undangan</span>
              </button>
            </div>

            <h1
              className="font-display text-3xl font-bold text-white sm:text-4xl"
              data-testid="couple-space-title"
            >
              {activeSpace.name}
            </h1>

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
              {hasPartner ? null : (
                <span className="rounded-full border-2 border-dashed border-[#FFD54F] px-3 py-1 text-xs font-bold text-[#FFD54F]">
                  Menunggu pasangan bergabung pakai kode{" "}
                  {activeSpace.inviteCode}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <MonthPicker month={month} onChange={setMonth} />
            <button
              className="sticker-btn t-btn t-focus inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-extrabold text-[#111111]"
              data-testid="couple-export-btn"
              onClick={() => {
                setExportLoaded(true);
                setExportOpen(true);
              }}
              type="button"
            >
              <FileDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              <span>Laporan PDF / Ekspor</span>
            </button>
            {hasPartner ? (
              <>
                <button
                  className="sticker-btn t-btn inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#8AE8A8] px-4 py-2 text-xs font-extrabold text-[#111111]"
                  data-testid="couple-add-each-pays-btn"
                  onClick={() =>
                    openTransactionModal({
                      type: "EXPENSE",
                      coupleMode: "EACH_PAYS",
                      coupleSpaceId: activeSpace.id,
                    })
                  }
                  type="button"
                >
                  <Plus aria-hidden="true" className="h-4 w-4" />
                  <span>Bayar Masing-Masing</span>
                </button>
                <button
                  className="sticker-btn t-btn inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#FFD54F] px-4 py-2 text-xs font-extrabold text-[#111111]"
                  data-testid="couple-add-patungan-btn"
                  onClick={() =>
                    openTransactionModal({
                      type: "EXPENSE",
                      enablePatungan: true,
                      coupleMode: "TALANGI",
                      coupleSpaceId: activeSpace.id,
                    })
                  }
                  type="button"
                >
                  <Plus aria-hidden="true" className="h-4 w-4" />
                  <span>Catat Patungan</span>
                </button>
              </>
            ) : null}
            <button
              className="sticker-btn t-btn inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#E85D26] px-4 py-2 text-xs font-extrabold text-[#111111]"
              data-testid="couple-unpair-open-btn"
              onClick={() => setUnpairOpen(true)}
              type="button"
            >
              <LogOut aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Keluar (Unpair)</span>
            </button>
          </div>
        </div>
      </div>

      {/* High-Visibility Konfirmasi Pelunasan Banner */}
      <CouplePendingConfirmationsBanner
        incomingConfirmations={incomingConfirmations}
        onConfirmTx={(tx) => {
          setSettleMode("CONFIRM");
          setSettleTx(tx);
        }}
        onPreviewProof={(key) => setPreviewKey(key)}
      />

      {/* Outgoing Pending Confirmations Info */}
      <CoupleOutgoingPendingNote count={outgoingConfirmations.length} />

      {/* 3 Hero Couple KPIs */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div
          className="sticker-card bg-batik-kawung rounded-3xl p-5 text-[#111111]"
          data-testid="couple-total-shared-balance-card"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#111111] bg-white px-3 py-0.5 text-xs font-extrabold">
            <Wallet aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Total Uang Bersama</span>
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
            Gabungan dompet bersama dan dompet pribadi yang dibagikan tanpa
            hitung ganda.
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
            Setiap pengeluaran bersama dihitung tepat satu kali sesuai nominal
            transaksi.
          </p>
        </div>

        <div
          className={`sticker-card rounded-3xl p-5 text-[#111111] ${
            isSettledEven ? "bg-[#8AE8A8]" : "bg-[#A78BFA]"
          }`}
          data-testid="couple-net-debt-card"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#111111] bg-white px-3 py-0.5 text-xs font-extrabold">
            <Scale aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Status Patungan Bersih</span>
          </span>
          <p
            className="font-display mt-4 text-xl leading-snug font-bold sm:text-2xl"
            data-testid="couple-net-debt-text"
          >
            {netDebtSentence}
          </p>
          <p className="mt-1.5 text-xs font-semibold opacity-85">
            Otomatis terhitung dari seluruh patungan dan hutang-piutang
            pasangan.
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
            Siapa yang membayar di awal dibanding porsi beban masing-masing
          </p>
          <CoupleComparisonBars
            effectiveShareByMember={activeSpace.summary.effectiveShareByMember}
            members={activeSpace.members}
            paidByMember={activeSpace.summary.paidByMember}
          />
        </section>

        <CoupleObligationsCard
          currentUserId={currentUserId}
          obligations={activeSpace.unsettledObligations}
          onConfirm={(tx) => {
            setSettleMode("CONFIRM");
            setSettleTx(tx);
          }}
          onMarkPaid={(tx) => {
            setSettleMode("MARK_PAID");
            setSettleTx(tx);
          }}
        />
      </div>

      {/* Bottom Row: Shared Wallets + Shared Transactions */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="sticker-card rounded-3xl bg-[#222226] p-5 lg:col-span-5">
          <h2 className="font-display text-xl font-bold text-[#FAF8F4]">
            Dompet Bersama & Dibagikan
          </h2>
          <p className="mb-4 text-xs text-[#A8A4B3]">
            Seluruh dompet yang masuk dalam hitungan Total Uang Bersama
          </p>

          {activeSpace.wallets.length === 0 ? (
            <p className="text-xs text-[#A8A4B3]">
              Belum ada dompet bersama atau dompet yang dibagikan.
            </p>
          ) : (
            <div className="space-y-2.5">
              {activeSpace.wallets.map((w) => {
                const meta = getWalletTypeInfo(w.type);
                return (
                  <div
                    className="flex items-center justify-between gap-3 rounded-2xl border-2 border-[#111111] bg-[#1E1C36] p-3.5"
                    key={w.id}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <WalletIcon icon={w.icon} size="sm" type={w.type} />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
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
            Aktivitas patungan, bayar masing-masing, dan dompet bersama bulan
            ini
          </p>

          {activeSpace.transactions.length === 0 ? (
            <div className="uangku-empty">
              <EmptyState
                text="Pilih Catat Patungan, Bayar Masing-Masing, atau gunakan Catat Suara untuk mencatat transaksi bersama."
                title="Belum ada Transaksi Bersama"
              />
            </div>
          ) : (
            <ul className="space-y-2.5">
              {activeSpace.transactions.map((tx) => (
                <CoupleSharedTransactionRow key={tx.id} tx={tx} />
              ))}
            </ul>
          )}
        </section>
      </div>

      {qrOpen ? (
        <CoupleQrModal onClose={() => setQrOpen(false)} space={activeSpace} />
      ) : null}

      {unpairOpen ? (
        <CoupleUnpairModal
          onCancel={() => setUnpairOpen(false)}
          onConfirm={() => void handleConfirmUnpair()}
          spaceName={activeSpace.name}
          unpairing={unpairing}
        />
      ) : null}

      <SettleModal
        mode={settleMode}
        onClose={() => setSettleTx(null)}
        onSuccess={() => void loadCouple()}
        transaction={settleTx}
        wallets={myOwnedWallets}
      />

      {exportLoaded ? (
        <Suspense fallback={null}>
          <ExportModal
            defaultDataScope="couple"
            defaultMonth={month}
            hasActiveCouple={true}
            onClose={() => setExportOpen(false)}
            open={exportOpen}
          />
        </Suspense>
      ) : null}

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
      <Suspense
        fallback={
          <div className="space-y-5">
            <Skeleton height={160} radius={24} />
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <Skeleton height={140} radius={24} />
              <Skeleton height={140} radius={24} />
              <Skeleton height={140} radius={24} />
            </div>
          </div>
        }
      >
        <CouplePageContent />
      </Suspense>
    </AppShell>
  );
}
