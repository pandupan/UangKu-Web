"use client";

import {
  BellRing,
  Check,
  CheckCircle2,
  HandCoins,
  Image as ImageIcon,
  KeyRound,
  ScanQrCode,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  apiFetch,
  buildAbsoluteInviteUrl,
  dispatchUangkuRefresh,
  getFileUrlFromKey,
  useModalEntered,
  useUangkuRefresh,
} from "@/components/uangku/api";
import {
  extractInviteCodeFromScan,
  QrCodeCard,
  QrScannerModal,
} from "@/components/uangku/qr-code";
import { ReceiptPreviewModal } from "@/components/uangku/receipt-preview-modal";
import type { SettleModalMode } from "@/components/uangku/settle-modal";
import { SettleModal } from "@/components/uangku/settle-modal";
import { useUangkuShell } from "@/components/uangku/shell-context";
import type { StickerSelectOption } from "@/components/uangku/sticker-select";
import { StickerSelect } from "@/components/uangku/sticker-select";
import {
  DebtStatusBadge,
  TransactionTypeBadge,
} from "@/components/uangku/stickers";
import type {
  FriendItem,
  FriendLookupResponse,
  FriendRequestItem,
  FriendRequestSubmitResponse,
  FriendsResponse,
  TransactionItem,
  WalletItem,
} from "@/components/uangku/types";
import { WalletIcon } from "@/components/uangku/wallet-icons";
import { Avatar } from "@/components/ui/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/shimmer-loader";
import { Spinner } from "@/components/ui/spinner";
import { formatIDR } from "@/lib/accounting";
import { formatDateID } from "@/lib/dates";

function getNetBalanceBadge(netBalance: number): {
  className: string;
  label: string;
} {
  if (netBalance > 0) {
    return {
      label: `Piutang ${formatIDR(netBalance)}`,
      className: "bg-kuning text-ink",
    };
  }
  if (netBalance < 0) {
    return {
      label: `Hutang ${formatIDR(Math.abs(netBalance))}`,
      className: "bg-lavender text-ink",
    };
  }
  return {
    label: "Impas",
    className: "bg-mint text-ink",
  };
}

function FriendsPendingConfirmationsBanner({
  incomingConfirmations,
  wallets,
  busyId,
  onPreviewProof,
  onConfirm,
  onReject,
}: {
  busyId: string | null;
  incomingConfirmations: TransactionItem[];
  onConfirm: (tx: TransactionItem, walletId: string) => void;
  onPreviewProof: (key: string) => void;
  onReject: (tx: TransactionItem) => void;
  wallets: readonly WalletItem[];
}) {
  const walletOptions = useMemo<StickerSelectOption[]>(
    () =>
      wallets.map((w) => ({
        value: w.id,
        label: w.name,
        subtitle: formatIDR(w.balance),
        icon: <WalletIcon icon={w.icon} size="xs" type={w.type} />,
      })),
    [wallets]
  );

  const defaultWalletId = wallets[0]?.id ?? "";
  const [selectedByTx, setSelectedByTx] = useState<Record<string, string>>({});

  if (incomingConfirmations.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby="friends-pending-confirmations-title"
      className="sticker-card bg-stripe-yellow text-ink rounded-3xl p-5"
      data-testid="friends-pending-confirmations-banner"
    >
      <div className="mb-3 flex flex-wrap items-center gap-2.5">
        <span className="border-ink bg-bata flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 text-white">
          <BellRing aria-hidden="true" className="h-4 w-4 shrink-0" />
        </span>
        <div className="min-w-0">
          <h2
            className="font-display text-xl font-bold"
            id="friends-pending-confirmations-title"
          >
            Konfirmasi Pelunasan Teman ({incomingConfirmations.length})
          </h2>
          <p className="text-xs font-bold">
            Temanmu sudah menandai pembayaran. Pilih dompet penerima lalu klik
            Konfirmasi Terima atau Tolak.
          </p>
        </div>
      </div>

      <div className="space-y-3">
        {incomingConfirmations.map((tx) => {
          const friendName =
            tx.counterpartyUser?.name ?? tx.counterpartyName ?? "Teman";
          const pickedWalletId = selectedByTx[tx.id] ?? defaultWalletId;
          const isBusy = busyId === tx.id;

          return (
            <div
              className="sticker-card-sm space-y-3 rounded-2xl bg-white p-4"
              data-testid={`friends-pending-item-${tx.id}`}
              key={tx.id}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-ink text-sm font-extrabold break-words">
                    {friendName} melunasi:{" "}
                    <span className="font-display text-bata text-lg tabular-nums">
                      {formatIDR(tx.amount)}
                    </span>
                  </p>
                  <p className="text-ink-soft text-xs font-semibold break-words">
                    {tx.description} · {formatDateID(tx.date)}
                  </p>
                </div>

                {tx.settlementProofKey ? (
                  <button
                    className="sticker-btn t-btn t-focus bg-cream text-ink inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold"
                    onClick={() => {
                      if (tx.settlementProofKey) {
                        onPreviewProof(tx.settlementProofKey);
                      }
                    }}
                    type="button"
                  >
                    <ImageIcon
                      aria-hidden="true"
                      className="h-3.5 w-3.5 shrink-0"
                    />
                    <span>Lihat Bukti</span>
                  </button>
                ) : null}
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
                <div className="min-w-0 flex-1">
                  <label
                    className="text-ink mb-1 block text-xs font-bold"
                    htmlFor={`friends-confirm-wallet-${tx.id}`}
                  >
                    Dompet Penerima
                  </label>
                  <StickerSelect
                    id={`friends-confirm-wallet-${tx.id}`}
                    onChange={(walletId) =>
                      setSelectedByTx((prev) => ({
                        ...prev,
                        [tx.id]: walletId,
                      }))
                    }
                    options={walletOptions}
                    placeholder="Pilih dompet"
                    triggerTestId={`friends-confirm-wallet-${tx.id}`}
                    value={pickedWalletId}
                  />
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    className="sticker-btn t-btn t-focus bg-bata text-ink inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-full px-3.5 py-2 text-xs font-extrabold"
                    data-testid={`friends-reject-confirm-btn-${tx.id}`}
                    disabled={isBusy}
                    onClick={() => onReject(tx)}
                    type="button"
                  >
                    <XCircle
                      aria-hidden="true"
                      className="h-3.5 w-3.5 shrink-0"
                    />
                    <span>Tolak</span>
                  </button>
                  <button
                    className="sticker-btn t-btn t-focus bg-mint text-ink inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold"
                    data-testid={`friends-confirm-receive-btn-${tx.id}`}
                    disabled={isBusy || !pickedWalletId}
                    onClick={() => onConfirm(tx, pickedWalletId)}
                    type="button"
                  >
                    {isBusy ? (
                      <Spinner size={13} />
                    ) : (
                      <ShieldCheck
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0"
                      />
                    )}
                    <span>Konfirmasi Terima</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function FriendsUnsettledDebtsSection({
  unsettledDebts,
  currentUserId,
  onSettle,
}: {
  currentUserId: string;
  onSettle: (tx: TransactionItem, mode: SettleModalMode) => void;
  unsettledDebts: TransactionItem[];
}) {
  const ownUnsettled = unsettledDebts.filter(
    (tx) => tx.userId === currentUserId
  );
  if (ownUnsettled.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby="friends-unsettled-title"
      className="sticker-card bg-card rounded-3xl p-5"
      data-testid="friends-unsettled-section"
    >
      <div className="mb-3">
        <h2
          className="font-display text-cream text-xl font-bold"
          id="friends-unsettled-title"
        >
          Hutang & Piutang Antar Teman ({ownUnsettled.length})
        </h2>
        <p className="text-muted text-xs">
          Lunasi hutang atau konfirmasi penerimaan langsung dari sini.
        </p>
      </div>

      <div className="space-y-2.5">
        {ownUnsettled.map((tx) => {
          const isPaired = Boolean(
            tx.counterpartyUserId && tx.linkedTransactionId
          );
          const canMarkPaid =
            isPaired && tx.type === "DEBT" && tx.debtStatus === "UNPAID";
          const canSettleOneWay = !isPaired && tx.debtStatus !== "SETTLED";
          const canConfirm =
            isPaired &&
            tx.type === "RECEIVABLE" &&
            tx.debtStatus === "PENDING_CONFIRMATION";
          const counterpartyLabel =
            tx.counterpartyUser?.name ?? tx.counterpartyName ?? "Teman";

          return (
            <div
              className="border-ink bg-canvas flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 p-4"
              data-testid={`friends-unsettled-item-${tx.id}`}
              key={tx.id}
            >
              <div className="min-w-0 flex-1">
                <p className="text-cream text-sm font-bold break-words">
                  {tx.description}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                  <TransactionTypeBadge type={tx.type} />
                  <DebtStatusBadge status={tx.debtStatus} />
                  <span className="text-muted">
                    · {tx.type === "DEBT" ? "Kepada " : "Dari "}
                    {counterpartyLabel}
                  </span>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                <span className="font-display text-kuning text-lg font-bold tabular-nums">
                  {formatIDR(tx.amount)}
                </span>

                {canMarkPaid ? (
                  <button
                    className="sticker-btn t-btn t-focus bg-kuning text-ink inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold"
                    data-testid={`friends-mark-paid-btn-${tx.id}`}
                    onClick={() => onSettle(tx, "MARK_PAID")}
                    type="button"
                  >
                    <CheckCircle2
                      aria-hidden="true"
                      className="h-3.5 w-3.5 shrink-0"
                    />
                    <span>Tandai Sudah Bayar</span>
                  </button>
                ) : null}

                {canConfirm ? (
                  <button
                    className="sticker-btn t-btn t-focus bg-mint text-ink inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold"
                    data-testid={`friends-debt-confirm-btn-${tx.id}`}
                    onClick={() => onSettle(tx, "CONFIRM")}
                    type="button"
                  >
                    <ShieldCheck
                      aria-hidden="true"
                      className="h-3.5 w-3.5 shrink-0"
                    />
                    <span>Konfirmasi Terima</span>
                  </button>
                ) : null}

                {canSettleOneWay ? (
                  <button
                    className="sticker-btn t-btn t-focus bg-mint text-ink inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold"
                    data-testid={`friends-settle-oneway-btn-${tx.id}`}
                    onClick={() => onSettle(tx, "SETTLE_EXTERNAL")}
                    type="button"
                  >
                    <CheckCircle2
                      aria-hidden="true"
                      className="h-3.5 w-3.5 shrink-0"
                    />
                    <span>Tandai Lunas</span>
                  </button>
                ) : null}

                {isPaired &&
                tx.type === "DEBT" &&
                tx.debtStatus === "PENDING_CONFIRMATION" ? (
                  <span className="border-raised bg-raised text-kuning rounded-full border px-2.5 py-1 text-[11px] font-bold">
                    Menunggu konfirmasi
                  </span>
                ) : null}

                {isPaired &&
                tx.type === "RECEIVABLE" &&
                tx.debtStatus === "UNPAID" ? (
                  <span className="border-raised bg-raised text-soft rounded-full border px-2.5 py-1 text-[11px] font-bold">
                    Menunggu pembayaran
                  </span>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function RemoveFriendModal({
  friend,
  removing,
  onCancel,
  onConfirm,
}: {
  friend: FriendItem;
  onCancel: () => void;
  onConfirm: () => void;
  removing: boolean;
}) {
  const entered = useModalEntered(true);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !removing) {
        onCancel();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onCancel, removing]);

  return (
    <div
      aria-labelledby="remove-friend-title"
      aria-modal="true"
      className={`t-modal-backdrop fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 ${entered ? "is-open" : ""}`}
      data-testid="friends-remove-modal"
      role="dialog"
    >
      <div
        className={`t-modal sticker-card-lg bg-card max-h-[92vh] w-full max-w-md overflow-hidden rounded-3xl ${entered ? "is-open" : ""}`}
      >
        <div className="bg-stripe-orange border-ink border-b-[2.5px] px-5 py-4 text-white">
          <h2
            className="font-display text-xl font-bold"
            id="remove-friend-title"
          >
            Hapus Teman?
          </h2>
        </div>
        <div className="space-y-4 overflow-y-auto overscroll-contain p-5">
          <p className="text-soft text-sm leading-relaxed">
            Kamu akan menghapus <strong>{friend.user.name}</strong> dari daftar
            teman. Riwayat transaksi, hutang, dan piutang yang sudah tercatat
            tetap aman dan tidak berubah.
          </p>
          <div className="flex justify-end gap-2.5">
            <button
              className="sticker-btn t-btn bg-raised text-cream min-h-10 rounded-full px-4 py-2 text-xs font-bold"
              disabled={removing}
              onClick={onCancel}
              type="button"
            >
              Batal
            </button>
            <button
              className="sticker-btn t-btn bg-bata text-ink inline-flex min-h-10 items-center gap-1.5 rounded-full px-5 py-2 text-xs font-extrabold"
              data-testid="friends-remove-confirm-btn"
              disabled={removing}
              onClick={onConfirm}
              type="button"
            >
              {removing ? <Spinner size={13} /> : null}
              <span>Hapus Teman</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function LookupPreviewCard({
  lookupResult,
  sendingRequest,
  onSendRequest,
}: {
  lookupResult: FriendLookupResponse;
  onSendRequest: (friendCode: string) => void;
  sendingRequest: boolean;
}) {
  const { candidate, relation } = lookupResult;
  const candidateCode = candidate.friendCode ?? "";

  return (
    <div
      className="sticker-card-sm bg-canvas mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4"
      data-testid="friends-lookup-preview"
    >
      <div className="flex min-w-0 items-center gap-3">
        <Avatar
          name={candidate.name}
          size={40}
          src={candidate.image ? getFileUrlFromKey(candidate.image) : undefined}
        />
        <div className="min-w-0">
          <p className="text-cream truncate text-sm font-extrabold">
            {candidate.name}
          </p>
          <p className="text-kuning text-xs font-bold tabular-nums">
            {candidate.friendCode}
          </p>
        </div>
      </div>

      {relation === "NONE" && candidateCode ? (
        <button
          className="sticker-btn t-btn bg-mint text-ink inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold"
          data-testid="friends-send-request-btn"
          disabled={sendingRequest}
          onClick={() => onSendRequest(candidateCode)}
          type="button"
        >
          {sendingRequest ? (
            <Spinner size={13} />
          ) : (
            <UserPlus aria-hidden="true" className="h-3.5 w-3.5" />
          )}
          <span>Kirim Permintaan</span>
        </button>
      ) : null}

      {relation === "PENDING_IN" && candidateCode ? (
        <button
          className="sticker-btn t-btn bg-mint text-ink inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold"
          data-testid="friends-send-request-btn"
          disabled={sendingRequest}
          onClick={() => onSendRequest(candidateCode)}
          type="button"
        >
          {sendingRequest ? (
            <Spinner size={13} />
          ) : (
            <Check aria-hidden="true" className="h-3.5 w-3.5" />
          )}
          <span>Terima Permintaan</span>
        </button>
      ) : null}

      {relation === "SELF" ? (
        <span className="border-ink bg-raised text-soft rounded-full border-2 px-3 py-1 text-xs font-bold">
          Ini kode kamu sendiri
        </span>
      ) : null}

      {relation === "ACCEPTED" ? (
        <span className="border-ink bg-mint text-ink rounded-full border-2 px-3 py-1 text-xs font-extrabold">
          Sudah berteman
        </span>
      ) : null}

      {relation === "PENDING_OUT" ? (
        <span className="border-ink bg-kuning text-ink rounded-full border-2 px-3 py-1 text-xs font-extrabold">
          Menunggu konfirmasi
        </span>
      ) : null}
    </div>
  );
}

function AddFriendSection({
  addTab,
  codeInput,
  lookingUp,
  lookupError,
  lookupResult,
  sendingRequest,
  onChangeTab,
  onChangeCode,
  onOpenScanner,
  onSubmitLookup,
  onSendRequest,
}: {
  addTab: "code" | "scan";
  codeInput: string;
  lookingUp: boolean;
  lookupError: string | null;
  lookupResult: FriendLookupResponse | null;
  onChangeCode: (value: string) => void;
  onChangeTab: (tab: "code" | "scan") => void;
  onOpenScanner: () => void;
  onSendRequest: (friendCode: string) => void;
  onSubmitLookup: (event: React.FormEvent) => void;
  sendingRequest: boolean;
}) {
  return (
    <section
      className="sticker-card bg-card rounded-3xl p-5"
      data-testid="friends-add-card"
    >
      <div className="flex items-center gap-3">
        <span className="sticker-card-sm bg-kuning text-ink flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl">
          <UserPlus aria-hidden="true" className="h-5 w-5" />
        </span>
        <div>
          <h2 className="font-display text-cream text-xl font-bold">
            Tambah Teman
          </h2>
          <p className="text-muted text-xs">
            Cari lewat kode teman atau pindai kode QR dari kamera maupun foto.
          </p>
        </div>
      </div>

      <div
        aria-label="Pilih cara tambah teman"
        className="border-ink bg-canvas mt-4 inline-flex rounded-full border-2 p-1"
        role="tablist"
      >
        <button
          aria-selected={addTab === "code"}
          className={`t-btn inline-flex min-h-9 items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-extrabold transition-[background-color,color,box-shadow] duration-150 ease-out ${
            addTab === "code"
              ? "border-ink bg-kuning text-ink border-2 shadow-[2px_2px_0_#111111]"
              : "text-soft border-2 border-transparent hover:text-white"
          }`}
          data-testid="friends-tab-code"
          onClick={() => onChangeTab("code")}
          role="tab"
          type="button"
        >
          <KeyRound aria-hidden="true" className="h-3.5 w-3.5" />
          <span>Masukkan Kode</span>
        </button>
        <button
          aria-selected={addTab === "scan"}
          className={`t-btn inline-flex min-h-9 items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-extrabold transition-[background-color,color,box-shadow] duration-150 ease-out ${
            addTab === "scan"
              ? "border-ink bg-mint text-ink border-2 shadow-[2px_2px_0_#111111]"
              : "text-soft border-2 border-transparent hover:text-white"
          }`}
          data-testid="friends-tab-scan"
          onClick={() => {
            onChangeTab("scan");
            onOpenScanner();
          }}
          role="tab"
          type="button"
        >
          <ScanQrCode aria-hidden="true" className="h-3.5 w-3.5" />
          <span>Scan QR</span>
        </button>
      </div>

      {addTab === "code" ? (
        <form
          className="mt-4 flex flex-col gap-2.5 sm:flex-row"
          onSubmit={onSubmitLookup}
        >
          <input
            aria-label="Kode teman"
            className="border-ink bg-cream text-ink placeholder:text-ink-soft min-h-11 flex-1 rounded-2xl border-2 px-4 py-2.5 text-base font-bold tracking-widest uppercase tabular-nums placeholder:font-sans placeholder:tracking-normal sm:text-sm"
            data-testid="friends-code-input"
            maxLength={32}
            onChange={(e) => onChangeCode(e.target.value)}
            placeholder="Contoh: ABCD2345"
            type="text"
            value={codeInput}
          />
          <button
            className="sticker-btn t-btn bg-kuning text-ink inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-extrabold"
            data-testid="friends-lookup-btn"
            disabled={lookingUp}
            type="submit"
          >
            {lookingUp ? (
              <Spinner size={13} />
            ) : (
              <Search aria-hidden="true" className="h-4 w-4 shrink-0" />
            )}
            <span>Cari Teman</span>
          </button>
        </form>
      ) : (
        <div className="border-ink-soft bg-canvas mt-4 rounded-2xl border-2 border-dashed p-5 text-center">
          <p className="text-soft text-xs">
            Buka pemindai kamera atau unggah tangkapan layar QR milik temanmu.
          </p>
          <button
            className="sticker-btn t-btn bg-mint text-ink mt-3 inline-flex min-h-10 items-center gap-2 rounded-full px-5 py-2 text-xs font-extrabold"
            data-testid="friends-scan-qr-btn"
            onClick={onOpenScanner}
            type="button"
          >
            <ScanQrCode aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span>Buka Pemindai QR</span>
          </button>
        </div>
      )}

      {lookupError ? (
        <div
          className="border-ink bg-bata text-ink mt-3 rounded-xl border-2 px-3.5 py-2.5 text-xs font-bold"
          data-testid="friends-lookup-error"
          role="alert"
        >
          {lookupError}
        </div>
      ) : null}

      {lookupResult ? (
        <LookupPreviewCard
          lookupResult={lookupResult}
          onSendRequest={onSendRequest}
          sendingRequest={sendingRequest}
        />
      ) : null}

      {addTab === "code" ? (
        <div className="mt-3 flex justify-end">
          <button
            className="t-btn border-raised text-soft hover:border-mint hover:text-mint inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border-2 px-3.5 py-1.5 text-xs font-bold transition-[border-color,color] duration-150"
            data-testid="friends-scan-qr-btn"
            onClick={onOpenScanner}
            type="button"
          >
            <ScanQrCode aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Buka Kamera / Pilih Foto QR</span>
          </button>
        </div>
      ) : null}
    </section>
  );
}

function FriendRequestsSection({
  incomingRequests,
  outgoingRequests,
  actionBusyId,
  onRespond,
  onCancel,
}: {
  actionBusyId: string | null;
  incomingRequests: FriendRequestItem[];
  onCancel: (friendshipId: string) => void;
  onRespond: (friendshipId: string, action: "ACCEPT" | "REJECT") => void;
  outgoingRequests: FriendRequestItem[];
}) {
  if (incomingRequests.length === 0 && outgoingRequests.length === 0) {
    return null;
  }

  return (
    <section
      className="sticker-card bg-card rounded-3xl p-5"
      data-testid="friends-requests-section"
    >
      <h2 className="font-display text-cream text-xl font-bold">
        Permintaan Pertemanan
      </h2>
      <div className="mt-3 space-y-2.5">
        {incomingRequests.map((req) => (
          <div
            className="border-ink bg-navy flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 p-3.5"
            data-testid={`friends-incoming-${req.friendshipId}`}
            key={req.friendshipId}
          >
            <div className="flex min-w-0 items-center gap-3">
              <Avatar
                name={req.user.name}
                size={32}
                src={
                  req.user.image ? getFileUrlFromKey(req.user.image) : undefined
                }
              />
              <div className="min-w-0">
                <p className="text-cream truncate text-sm font-bold">
                  {req.user.name}
                </p>
                <p className="text-soft text-[11px]">
                  Ingin berteman{" "}
                  {req.user.friendCode ? (
                    <span className="text-kuning font-bold tabular-nums">
                      ({req.user.friendCode})
                    </span>
                  ) : null}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                className="sticker-btn t-btn bg-mint text-ink inline-flex min-h-9 items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-extrabold"
                data-friendship-id={req.friendshipId}
                data-testid="friends-accept-btn"
                disabled={actionBusyId === req.friendshipId}
                onClick={() => onRespond(req.friendshipId, "ACCEPT")}
                type="button"
              >
                {actionBusyId === req.friendshipId ? (
                  <Spinner size={12} />
                ) : (
                  <Check aria-hidden="true" className="h-3.5 w-3.5" />
                )}
                <span>Terima</span>
              </button>
              <button
                className="sticker-btn t-btn bg-raised text-cream inline-flex min-h-9 items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-bold"
                data-friendship-id={req.friendshipId}
                data-testid="friends-reject-btn"
                disabled={actionBusyId === req.friendshipId}
                onClick={() => onRespond(req.friendshipId, "REJECT")}
                type="button"
              >
                <X aria-hidden="true" className="h-3.5 w-3.5" />
                <span>Tolak</span>
              </button>
            </div>
          </div>
        ))}

        {outgoingRequests.map((req) => (
          <div
            className="border-ink bg-canvas flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 p-3.5"
            data-testid={`friends-outgoing-${req.friendshipId}`}
            key={req.friendshipId}
          >
            <div className="flex min-w-0 items-center gap-3">
              <Avatar
                name={req.user.name}
                size={32}
                src={
                  req.user.image ? getFileUrlFromKey(req.user.image) : undefined
                }
              />
              <div className="min-w-0">
                <p className="text-cream truncate text-sm font-bold">
                  {req.user.name}
                </p>
                <p className="text-muted text-[11px]">
                  Menunggu konfirmasi
                  {req.user.friendCode ? ` (${req.user.friendCode})` : ""}
                </p>
              </div>
            </div>

            <button
              className="sticker-btn t-btn bg-raised text-cream inline-flex min-h-9 items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-bold"
              data-friendship-id={req.friendshipId}
              data-testid="friends-cancel-btn"
              disabled={actionBusyId === req.friendshipId}
              onClick={() => onCancel(req.friendshipId)}
              type="button"
            >
              {actionBusyId === req.friendshipId ? <Spinner size={12} /> : null}
              <span>Batalkan</span>
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

function FriendCard({
  confirmableReceivables,
  friend,
  payableDebts,
  onRecordDebt,
  onRemove,
  onSettle,
}: {
  confirmableReceivables: TransactionItem[];
  friend: FriendItem;
  onRecordDebt: (friend: FriendItem) => void;
  onRemove: (friend: FriendItem) => void;
  onSettle: (tx: TransactionItem, mode: SettleModalMode) => void;
  payableDebts: TransactionItem[];
}) {
  const badge = getNetBalanceBadge(friend.netBalance);
  const [firstPayable] = payableDebts;
  const [firstConfirmable] = confirmableReceivables;

  function handlePayDebtClick() {
    if (!firstPayable) {
      return;
    }
    if (payableDebts.length === 1) {
      const isPaired = Boolean(
        firstPayable.counterpartyUserId && firstPayable.linkedTransactionId
      );
      onSettle(firstPayable, isPaired ? "MARK_PAID" : "SETTLE_EXTERNAL");
      return;
    }
    document
      .querySelector("#friends-unsettled-title")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <article
      className="sticker-card bg-card flex flex-col justify-between gap-4 rounded-3xl p-5"
      data-testid={`friend-card-${friend.user.id}`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <Avatar
          name={friend.user.name}
          size={40}
          src={
            friend.user.image ? getFileUrlFromKey(friend.user.image) : undefined
          }
        />
        <div className="min-w-0">
          <h3 className="font-display text-cream truncate text-lg font-bold">
            {friend.user.name}
          </h3>
          {friend.user.friendCode ? (
            <p className="text-muted text-xs font-bold tabular-nums">
              {friend.user.friendCode}
            </p>
          ) : null}
        </div>
      </div>

      <div className="space-y-1.5">
        <span
          className={`border-ink inline-flex items-center rounded-full border-2 px-3 py-1 text-xs font-extrabold tabular-nums ${badge.className}`}
        >
          {badge.label}
        </span>
        {friend.receivableTotal > 0 || friend.debtTotal > 0 ? (
          <p className="text-muted text-[11px] tabular-nums">
            Piutang {formatIDR(friend.receivableTotal)} · Hutang{" "}
            {formatIDR(friend.debtTotal)}
          </p>
        ) : null}
      </div>

      <div className="space-y-2">
        {firstPayable ? (
          <button
            className="sticker-btn t-btn t-focus bg-mint text-ink inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-extrabold"
            data-friend-id={friend.user.id}
            data-testid="friends-card-pay-debt-btn"
            onClick={handlePayDebtClick}
            type="button"
          >
            <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            <span>
              {payableDebts.length > 1
                ? `Bayar Hutang (${payableDebts.length})`
                : "Bayar Hutang"}
            </span>
          </button>
        ) : null}

        {!firstPayable && firstConfirmable ? (
          <button
            className="sticker-btn t-btn t-focus bg-mint text-ink inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-extrabold"
            data-friend-id={friend.user.id}
            data-testid="friends-card-confirm-btn"
            onClick={() => onSettle(firstConfirmable, "CONFIRM")}
            type="button"
          >
            <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            <span>Konfirmasi Terima</span>
          </button>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <button
            className={`sticker-btn t-btn t-focus inline-flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-extrabold ${
              firstPayable || firstConfirmable
                ? "bg-raised text-cream"
                : "bg-kuning text-ink"
            }`}
            data-friend-id={friend.user.id}
            data-testid="friends-record-debt-btn"
            onClick={() => onRecordDebt(friend)}
            type="button"
          >
            <HandCoins aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            <span>Catat Hutang/Piutang</span>
          </button>

          <button
            aria-label={`Hapus ${friend.user.name} dari daftar teman`}
            className="sticker-btn t-btn t-btn--icon bg-raised text-cream hover:bg-bata hover:text-ink inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
            data-friendship-id={friend.friendshipId}
            data-testid="friends-remove-btn"
            onClick={() => onRemove(friend)}
            title="Hapus Teman"
            type="button"
          >
            <Trash2 aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      </div>
    </article>
  );
}

function FriendsPageContent() {
  const searchParams = useSearchParams();
  const { user, wallets, openTransactionModal, refreshShellMeta } =
    useUangkuShell();
  const currentUserId = user?.id ?? "";

  const [data, setData] = useState<FriendsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [addTab, setAddTab] = useState<"code" | "scan">("code");
  const [codeInput, setCodeInput] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);

  const [lookingUp, setLookingUp] = useState(false);
  const [lookupResult, setLookupResult] = useState<FriendLookupResponse | null>(
    null
  );
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [sendingRequest, setSendingRequest] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [settleBusyId, setSettleBusyId] = useState<string | null>(null);
  const [settleTx, setSettleTx] = useState<TransactionItem | null>(null);
  const [settleMode, setSettleMode] = useState<SettleModalMode>("MARK_PAID");
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<FriendItem | null>(null);
  const [removing, setRemoving] = useState(false);

  const handledDeepLinkRef = useRef<string | null>(null);

  const loadFriends = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch<FriendsResponse>("/api/friends");
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memuat daftar teman."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFriends();
  }, [loadFriends]);

  useUangkuRefresh(
    useCallback(() => {
      void loadFriends();
    }, [loadFriends])
  );

  const runLookup = useCallback(async (rawCode: string) => {
    const cleaned = extractInviteCodeFromScan(rawCode, "add");
    if (cleaned.length < 6) {
      setLookupResult(null);
      setLookupError("Masukkan kode teman 6-8 karakter yang valid.");
      return;
    }

    setCodeInput(cleaned);
    setLookupError(null);
    setActionMessage(null);
    setLookingUp(true);
    try {
      const res = await apiFetch<FriendLookupResponse>(
        `/api/friends?lookup=${encodeURIComponent(cleaned)}`
      );
      setLookupResult(res);
    } catch (err) {
      setLookupResult(null);
      setLookupError(
        err instanceof Error ? err.message : "Kode teman tidak ditemukan."
      );
    } finally {
      setLookingUp(false);
    }
  }, []);

  const addQueryParam = searchParams.get("add") ?? "";
  useEffect(() => {
    if (!addQueryParam) {
      return;
    }
    const normalized = extractInviteCodeFromScan(addQueryParam, "add");
    if (!normalized || handledDeepLinkRef.current === normalized) {
      return;
    }
    handledDeepLinkRef.current = normalized;
    setAddTab("code");
    void runLookup(normalized);
  }, [addQueryParam, runLookup]);

  async function handleSendRequest(friendCode: string) {
    setLookupError(null);
    setActionMessage(null);
    setSendingRequest(true);
    try {
      const res = await apiFetch<FriendRequestSubmitResponse>(
        "/api/friends/request",
        {
          method: "POST",
          body: JSON.stringify({ friendCode }),
        }
      );
      const accepted = res.autoAccepted || res.status === "ACCEPTED";
      setActionMessage(
        accepted
          ? "Kalian sekarang langsung berteman!"
          : "Permintaan pertemanan terkirim."
      );
      setLookupResult((prev) =>
        prev
          ? { ...prev, relation: accepted ? "ACCEPTED" : "PENDING_OUT" }
          : prev
      );
      await Promise.all([loadFriends(), refreshShellMeta()]);
      dispatchUangkuRefresh();
    } catch (err) {
      setLookupError(
        err instanceof Error
          ? err.message
          : "Gagal mengirim permintaan pertemanan."
      );
    } finally {
      setSendingRequest(false);
    }
  }

  async function handleRespondRequest(
    friendshipId: string,
    action: "ACCEPT" | "REJECT"
  ) {
    setError(null);
    setActionMessage(null);
    setActionBusyId(friendshipId);
    try {
      await apiFetch(`/api/friends/${encodeURIComponent(friendshipId)}`, {
        method: "PATCH",
        body: JSON.stringify({ action }),
      });
      setActionMessage(
        action === "ACCEPT"
          ? "Permintaan pertemanan diterima."
          : "Permintaan pertemanan ditolak."
      );
      await Promise.all([loadFriends(), refreshShellMeta()]);
      dispatchUangkuRefresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal memproses permintaan pertemanan."
      );
    } finally {
      setActionBusyId(null);
    }
  }

  async function handleCancelOutgoing(friendshipId: string) {
    setError(null);
    setActionMessage(null);
    setActionBusyId(friendshipId);
    try {
      await apiFetch(`/api/friends/${encodeURIComponent(friendshipId)}`, {
        method: "DELETE",
      });
      setActionMessage("Permintaan pertemanan dibatalkan.");
      await Promise.all([loadFriends(), refreshShellMeta()]);
      dispatchUangkuRefresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal membatalkan permintaan pertemanan."
      );
    } finally {
      setActionBusyId(null);
    }
  }

  async function handleConfirmRemoveFriend() {
    if (!removeTarget) {
      return;
    }
    setRemoving(true);
    setError(null);
    try {
      await apiFetch(
        `/api/friends/${encodeURIComponent(removeTarget.friendshipId)}`,
        {
          method: "DELETE",
        }
      );
      setActionMessage(`${removeTarget.user.name} dihapus dari daftar teman.`);
      setRemoveTarget(null);
      await Promise.all([loadFriends(), refreshShellMeta()]);
      dispatchUangkuRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus teman.");
    } finally {
      setRemoving(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-5">
        <Skeleton height={140} radius={24} />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <Skeleton height={340} radius={24} />
          </div>
          <div className="lg:col-span-7">
            <Skeleton height={240} radius={24} />
          </div>
        </div>
      </div>
    );
  }

  async function handleConfirmFriendSettlement(
    tx: TransactionItem,
    walletId: string
  ) {
    if (!walletId) {
      setError("Pilih dompet penerima terlebih dahulu.");
      return;
    }
    setError(null);
    setActionMessage(null);
    setSettleBusyId(tx.id);
    try {
      await apiFetch(`/api/transactions/${encodeURIComponent(tx.id)}/settle`, {
        method: "POST",
        body: JSON.stringify({
          action: "CONFIRM",
          walletId,
        }),
      });
      setActionMessage("Pelunasan dikonfirmasi. Saldo dompet diperbarui.");
      await Promise.all([loadFriends(), refreshShellMeta()]);
      dispatchUangkuRefresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal mengonfirmasi pelunasan."
      );
    } finally {
      setSettleBusyId(null);
    }
  }

  async function handleRejectFriendSettlement(tx: TransactionItem) {
    setError(null);
    setActionMessage(null);
    setSettleBusyId(tx.id);
    try {
      await apiFetch(`/api/transactions/${encodeURIComponent(tx.id)}/settle`, {
        method: "POST",
        body: JSON.stringify({ action: "REJECT" }),
      });
      setActionMessage("Konfirmasi pelunasan ditolak.");
      await Promise.all([loadFriends(), refreshShellMeta()]);
      dispatchUangkuRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menolak pelunasan.");
    } finally {
      setSettleBusyId(null);
    }
  }

  const friends = data?.friends ?? [];
  const incomingRequests = data?.incomingRequests ?? [];
  const outgoingRequests = data?.outgoingRequests ?? [];
  const pendingConfirmations = data?.pendingConfirmations ?? [];
  const unsettledDebts = data?.unsettledDebts ?? [];
  const incomingConfirmations = pendingConfirmations.filter(
    (tx) => tx.type === "RECEIVABLE" && tx.userId === currentUserId
  );
  const outgoingConfirmations = pendingConfirmations.filter(
    (tx) => tx.type === "DEBT" && tx.userId === currentUserId
  );
  const myUsableWallets = wallets.filter(
    (w) => !w.isArchived && (w.userId === currentUserId || w.type === "SHARED")
  );
  const myCode = data?.myFriendCode ?? "";
  const inviteUrl = buildAbsoluteInviteUrl(
    data?.myInvitePath || `/friends?add=${myCode}`
  );

  return (
    <div className="space-y-6" data-testid="friends-page">
      <div className="sticker-card-lg bg-plum-dots rounded-3xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2">
            <span className="bg-stripe-mint border-ink text-ink inline-flex items-center gap-1.5 rounded-full border-2 px-3 py-0.5 text-xs font-extrabold">
              <Users aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Jaringan Teman</span>
            </span>
            <h1 className="font-display text-3xl font-bold text-white sm:text-4xl">
              Teman
            </h1>
            <p className="text-soft max-w-xl text-sm">
              Bagikan kode atau QR kamu untuk terhubung dengan teman dan catat
              hutang-piutang lebih cepat tanpa mengetik ulang nama.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="sticker-card-sm text-ink rounded-full bg-white px-3.5 py-1.5 text-xs font-extrabold tabular-nums">
              {friends.length} Teman
            </span>
            {incomingRequests.length > 0 ? (
              <span className="sticker-card-sm bg-bata text-ink rounded-full px-3.5 py-1.5 text-xs font-extrabold tabular-nums">
                {incomingRequests.length} Permintaan Masuk
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {error ? (
        <div
          className="sticker-card-sm bg-bata text-ink flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm font-bold"
          role="alert"
        >
          <span>{error}</span>
          <button
            className="sticker-btn t-btn text-ink min-h-8 rounded-full bg-white px-3 py-1 text-xs font-extrabold"
            onClick={() => {
              setLoading(true);
              void loadFriends();
            }}
            type="button"
          >
            Muat Ulang
          </button>
        </div>
      ) : null}

      {actionMessage ? (
        <div
          className="sticker-card-sm bg-mint text-ink flex items-center gap-2 rounded-2xl px-4 py-3 text-xs font-extrabold"
          data-testid="friends-action-feedback"
          role="status"
        >
          <Check aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span>{actionMessage}</span>
        </div>
      ) : null}

      <FriendsPendingConfirmationsBanner
        busyId={settleBusyId}
        incomingConfirmations={incomingConfirmations}
        onConfirm={(tx, walletId) =>
          void handleConfirmFriendSettlement(tx, walletId)
        }
        onPreviewProof={(key) => setPreviewKey(key)}
        onReject={(tx) => void handleRejectFriendSettlement(tx)}
        wallets={myUsableWallets}
      />

      {outgoingConfirmations.length > 0 ? (
        <div className="sticker-card-sm text-soft rounded-2xl bg-[#2E2744] px-4 py-3 text-xs font-semibold">
          Kamu punya <strong>{outgoingConfirmations.length}</strong> pelunasan
          teman yang sedang menunggu <strong>Konfirmasi Terima</strong>. Saldo
          dompet baru berubah setelah dikonfirmasi.
        </div>
      ) : null}

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <div className="lg:col-span-5">
          {myCode ? (
            <QrCodeCard
              code={myCode}
              downloadFileName={`uangku-qr-${myCode.toLowerCase()}.png`}
              shareText={`Tambahkan saya sebagai teman di UangKU dengan kode ${myCode}`}
              subtitle="Minta temanmu memindai QR ini atau masukkan kodenya untuk saling terhubung."
              testIdPrefix="friends"
              title="Kode & QR Saya"
              value={inviteUrl}
            />
          ) : (
            <div className="sticker-card bg-card text-muted rounded-3xl p-6 text-center text-xs">
              Kode teman belum tersedia. Muat ulang halaman untuk membuatnya.
            </div>
          )}
        </div>

        <div className="space-y-5 lg:col-span-7">
          <AddFriendSection
            addTab={addTab}
            codeInput={codeInput}
            lookingUp={lookingUp}
            lookupError={lookupError}
            lookupResult={lookupResult}
            onChangeCode={setCodeInput}
            onChangeTab={setAddTab}
            onOpenScanner={() => setScannerOpen(true)}
            onSendRequest={(code) => void handleSendRequest(code)}
            onSubmitLookup={(event) => {
              event.preventDefault();
              void runLookup(codeInput);
            }}
            sendingRequest={sendingRequest}
          />

          <FriendRequestsSection
            actionBusyId={actionBusyId}
            incomingRequests={incomingRequests}
            onCancel={(id) => void handleCancelOutgoing(id)}
            onRespond={(id, action) => void handleRespondRequest(id, action)}
            outgoingRequests={outgoingRequests}
          />
        </div>
      </div>

      <FriendsUnsettledDebtsSection
        currentUserId={currentUserId}
        onSettle={(tx, mode) => {
          setSettleMode(mode);
          setSettleTx(tx);
        }}
        unsettledDebts={unsettledDebts}
      />

      <section className="space-y-4">
        <div>
          <h2 className="font-display text-cream text-2xl font-bold">
            Daftar Teman ({friends.length})
          </h2>
          <p className="text-muted text-xs">
            Saldo bersih dihitung otomatis dari hutang dan piutang yang belum
            lunas.
          </p>
        </div>

        {friends.length === 0 ? (
          <div
            className="uangku-empty sticker-card bg-card rounded-3xl p-6"
            data-testid="friends-list"
          >
            <EmptyState
              text="Bagikan kode atau QR kamu di atas, atau masukkan kode temanmu untuk mulai terhubung."
              title="Belum ada teman terhubung"
            />
          </div>
        ) : (
          <div
            className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
            data-testid="friends-list"
          >
            {friends.map((friend) => {
              const payableDebts = unsettledDebts.filter(
                (tx) =>
                  tx.userId === currentUserId &&
                  tx.counterpartyUserId === friend.user.id &&
                  tx.type === "DEBT" &&
                  tx.debtStatus === "UNPAID"
              );
              const confirmableReceivables = unsettledDebts.filter(
                (tx) =>
                  tx.userId === currentUserId &&
                  tx.counterpartyUserId === friend.user.id &&
                  tx.type === "RECEIVABLE" &&
                  tx.debtStatus === "PENDING_CONFIRMATION"
              );
              return (
                <FriendCard
                  confirmableReceivables={confirmableReceivables}
                  friend={friend}
                  key={friend.friendshipId}
                  onRecordDebt={(target) =>
                    openTransactionModal({
                      type: "RECEIVABLE",
                      counterpartyName: target.user.name,
                      counterpartyUserId: target.user.id,
                    })
                  }
                  onRemove={(target) => setRemoveTarget(target)}
                  onSettle={(tx, mode) => {
                    setSettleMode(mode);
                    setSettleTx(tx);
                  }}
                  payableDebts={payableDebts}
                />
              );
            })}
          </div>
        )}
      </section>

      <QrScannerModal
        onClose={() => setScannerOpen(false)}
        onDetected={(rawValue) => {
          const extracted = extractInviteCodeFromScan(rawValue, "add");
          if (!extracted) {
            setAddTab("code");
            setLookupResult(null);
            setLookupError(
              "QR yang dipindai bukan kode teman UangKU yang valid. Pastikan kamu memindai QR dari halaman Teman."
            );
            return;
          }
          setAddTab("code");
          void runLookup(extracted);
        }}
        open={scannerOpen}
        title="Scan QR Teman"
      />

      {removeTarget ? (
        <RemoveFriendModal
          friend={removeTarget}
          onCancel={() => setRemoveTarget(null)}
          onConfirm={() => void handleConfirmRemoveFriend()}
          removing={removing}
        />
      ) : null}

      <SettleModal
        mode={settleMode}
        onClose={() => setSettleTx(null)}
        onSuccess={() => {
          void Promise.all([loadFriends(), refreshShellMeta()]);
        }}
        transaction={settleTx}
        wallets={myUsableWallets}
      />

      <ReceiptPreviewModal
        fileKey={previewKey}
        onClose={() => setPreviewKey(null)}
        title="Lampiran Bukti Pelunasan"
      />
    </div>
  );
}

export default function FriendsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-5">
          <Skeleton height={140} radius={24} />
          <Skeleton height={320} radius={24} />
        </div>
      }
    >
      <FriendsPageContent />
    </Suspense>
  );
}
