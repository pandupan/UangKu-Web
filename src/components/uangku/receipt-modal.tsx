"use client";

import {
  Camera,
  CheckCircle2,
  ImagePlus,
  RotateCcw,
  ScanLine,
  ShieldAlert,
  X,
} from "lucide-react";
import type { ChangeEvent, RefObject } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import {
  apiFetch,
  dispatchUangkuRefresh,
  formatMonthLabel,
  getCurrentMonthKey,
  getTodayDateInput,
  splitEqualIDR,
  useModalEntered,
} from "./api";
import type {
  CategoryItem,
  CreateTransactionInput,
  PartnerWalletBrief,
  VoiceCategorizeResponse,
  VoiceDraftItem,
  WalletItem,
} from "./types";
import { VoiceDraftCard } from "./voice-draft-card";

const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

interface ReceiptModalProps {
  activeCoupleSpace: {
    id: string;
    name: string;
    partnerId: string | null;
    partnerName: string | null;
    partnerWallets: PartnerWalletBrief[];
  } | null;
  categories: readonly CategoryItem[];
  onClose: () => void;
  onSaved?: () => void;
  open: boolean;
  wallets: readonly WalletItem[];
}

function resolveDraftCoupleFields(
  draft: VoiceDraftItem,
  activeCoupleSpace: ReceiptModalProps["activeCoupleSpace"]
) {
  const coupleId = activeCoupleSpace?.partnerId ? activeCoupleSpace.id : null;
  const canShare = draft.type === "EXPENSE" && Boolean(coupleId);
  const isEachPays = canShare && draft.splitMode === "EACH_PAYS";
  const isTalangi =
    canShare && (draft.splitMode === "EQUAL" || draft.splitMode === "CUSTOM");

  if (!(isEachPays || isTalangi)) {
    return {
      isCoupleShared: draft.isCoupleShared,
      coupleSpaceId: null,
      splitMode: "NONE" as const,
      payerShareAmount: null,
      partnerShareAmount: null,
      partnerWalletId: null,
    };
  }

  const equalFallback = splitEqualIDR(draft.amount);
  return {
    isCoupleShared: true,
    coupleSpaceId: coupleId,
    splitMode: isEachPays ? ("EACH_PAYS" as const) : draft.splitMode,
    payerShareAmount: draft.payerShareAmount ?? equalFallback.payerShareAmount,
    partnerShareAmount:
      draft.partnerShareAmount ?? equalFallback.partnerShareAmount,
    partnerWalletId: isEachPays
      ? (draft.partnerWalletId ??
        activeCoupleSpace?.partnerWallets[0]?.id ??
        null)
      : null,
  };
}

function mapDraftToTransactionItem(
  draft: VoiceDraftItem,
  defaultWalletId: string | null,
  activeCoupleSpace: ReceiptModalProps["activeCoupleSpace"]
): CreateTransactionInput {
  const coupleFields = resolveDraftCoupleFields(draft, activeCoupleSpace);
  const walletId =
    draft.type === "DEBT" ? null : (draft.walletId ?? defaultWalletId);
  const categoryId =
    draft.type === "EXPENSE" || draft.type === "INCOME"
      ? draft.categoryId
      : null;
  const counterpartyName =
    draft.type === "DEBT" || draft.type === "RECEIVABLE"
      ? draft.counterpartyName
      : null;

  return {
    type: draft.type,
    amount: draft.amount,
    description: draft.description.trim() || "Belanja dari Struk",
    date: draft.date || getTodayDateInput(),
    walletId,
    targetWalletId: draft.type === "TRANSFER" ? draft.targetWalletId : null,
    categoryId,
    receiptKey: null,
    ...coupleFields,
    counterpartyName,
    counterpartyUserId:
      draft.type === "DEBT" || draft.type === "RECEIVABLE"
        ? (draft.counterpartyUserId ?? null)
        : null,
  };
}

function validateDraftItems(
  items: readonly CreateTransactionInput[]
): string | null {
  for (const item of items) {
    if (!Number.isSafeInteger(item.amount) || item.amount <= 0) {
      return "Pastikan setiap draf catatan memiliki nominal lebih dari Rp 0.";
    }
    if (item.splitMode === "EACH_PAYS" || item.splitMode === "CUSTOM") {
      const payer = item.payerShareAmount ?? 0;
      const partner = item.partnerShareAmount ?? 0;
      if (payer + partner !== item.amount) {
        return `Total porsi kamu dan pasangan pada "${item.description}" harus sama dengan nominal transaksi.`;
      }
    }
  }
  return null;
}

function ReceiptCapturePanel({
  cameraOpen,
  cameraLoading,
  previewUrl,
  scanning,
  busy,
  videoRef,
  onPickFile,
  onStartCamera,
  onStopCamera,
  onCaptureFrame,
  onRetake,
  onScan,
}: {
  busy: boolean;
  cameraLoading: boolean;
  cameraOpen: boolean;
  onCaptureFrame: () => void;
  onPickFile: () => void;
  onRetake: () => void;
  onScan: () => void;
  onStartCamera: () => void;
  onStopCamera: () => void;
  previewUrl: string | null;
  scanning: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
}) {
  if (cameraOpen) {
    return (
      <div className="sticker-card-sm space-y-3 rounded-2xl bg-[#161618] p-4">
        <div className="relative overflow-hidden rounded-2xl border-2 border-[#111111] bg-black outline-1 -outline-offset-1 outline-white/10">
          <video
            autoPlay
            className="aspect-[4/3] w-full object-cover"
            muted
            playsInline
            ref={videoRef}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <button
            className="sticker-btn t-btn t-focus min-h-11 rounded-full bg-[#2E2D38] px-4 py-2 text-xs font-bold text-[#FAF8F4]"
            onClick={onStopCamera}
            type="button"
          >
            Tutup Kamera
          </button>
          <button
            className="sticker-btn t-btn t-focus inline-flex min-h-12 items-center gap-2 rounded-full bg-[#C4B5FD] px-6 py-2.5 text-sm font-extrabold text-[#111111]"
            data-testid="receipt-shutter-btn"
            onClick={onCaptureFrame}
            type="button"
          >
            <Camera aria-hidden="true" className="h-5 w-5 shrink-0" />
            <span>Potret Struk</span>
          </button>
        </div>
      </div>
    );
  }

  if (previewUrl) {
    return (
      <div className="sticker-card-sm space-y-4 rounded-2xl bg-[#FAF8F4] p-4 text-[#111111]">
        <div className="overflow-hidden rounded-2xl border-2 border-[#111111] bg-[#161618] outline-1 -outline-offset-1 outline-white/10">
          {/* biome-ignore lint/performance/noImgElement: Ephemeral local blob preview; avoids bundling next/image in ReceiptModal lazy chunk */}
          <img
            alt="Pratinjau foto struk yang dipilih"
            className="max-h-72 w-full object-contain"
            height={480}
            src={previewUrl}
            width={640}
          />
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs font-medium text-[#524E5E]">
            Foto tidak disimpan, hanya dipakai untuk membaca nominal.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              className="sticker-btn t-btn t-focus inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#EFECE4] px-4 py-2 text-xs font-bold text-[#111111]"
              data-testid="receipt-retake-btn"
              disabled={busy}
              onClick={onRetake}
              type="button"
            >
              <RotateCcw aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              <span>Foto Ulang</span>
            </button>
            <button
              className="sticker-btn t-btn t-focus inline-flex min-h-10 items-center gap-2 rounded-full bg-[#111111] px-5 py-2 text-xs font-extrabold text-white"
              data-testid="receipt-scan-btn"
              disabled={busy}
              onClick={onScan}
              type="button"
            >
              {scanning ? (
                <Spinner size={13} />
              ) : (
                <ScanLine
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0 text-[#C4B5FD]"
                />
              )}
              <span>Baca Struk</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="sticker-card-sm space-y-4 rounded-2xl bg-[#1E1C36] p-5">
      <div className="flex flex-col items-center gap-2 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-[#111111] bg-[#C4B5FD] text-[#111111] shadow-[2px_2px_0_#111111]">
          <Camera aria-hidden="true" className="h-6 w-6" />
        </div>
        <p className="font-display text-base font-bold text-[#FAF8F4]">
          Pilih cara memfoto struk
        </p>
        <p className="max-w-md text-xs text-[#D8D3E8]">
          Cocok untuk struk minimarket, nota makan, atau bukti bayar. Foto tidak
          disimpan, hanya dipakai untuk membaca nominal.
        </p>
      </div>

      <div className="flex flex-col justify-center gap-2.5 sm:flex-row">
        <button
          className="sticker-btn t-btn t-focus inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#C4B5FD] px-5 py-2.5 text-sm font-extrabold text-[#111111]"
          disabled={cameraLoading}
          onClick={onPickFile}
          type="button"
        >
          <ImagePlus aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span>Ambil Foto / Pilih Gambar</span>
        </button>
        <button
          className="sticker-btn t-btn t-focus inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#FAF8F4] px-5 py-2.5 text-sm font-extrabold text-[#111111]"
          data-testid="receipt-camera-btn"
          disabled={cameraLoading}
          onClick={onStartCamera}
          type="button"
        >
          {cameraLoading ? (
            <Spinner size={15} />
          ) : (
            <Camera aria-hidden="true" className="h-4 w-4 shrink-0" />
          )}
          <span>Buka Kamera Langsung</span>
        </button>
      </div>
    </div>
  );
}

function ReceiptDraftsSection({
  drafts,
  hasScanned,
  summaryText,
  activeCoupleSpace,
  categories,
  wallets,
  onChangeDraft,
  onRemoveDraft,
  onRetake,
  onSetOutOfMonthToToday,
}: {
  activeCoupleSpace: ReceiptModalProps["activeCoupleSpace"];
  categories: readonly CategoryItem[];
  drafts: VoiceDraftItem[];
  hasScanned: boolean;
  onChangeDraft: (updated: VoiceDraftItem) => void;
  onRemoveDraft: (tempId: string) => void;
  onRetake: () => void;
  onSetOutOfMonthToToday: () => void;
  summaryText: string;
  wallets: readonly WalletItem[];
}) {
  const currentMonthKey = getCurrentMonthKey();
  const otherMonthKeys = Array.from(
    new Set(
      drafts
        .map((draft) => draft.date.slice(0, 7))
        .filter((m) => m.length === 7 && m !== currentMonthKey)
    )
  );

  let bodyContent = (
    <div className="rounded-2xl border-2 border-dashed border-[#4D4A5E] bg-[#161618] px-5 py-7 text-center">
      <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-2xl border-2 border-[#111111] bg-[#2E2D38] text-[#C4B5FD]">
        <ScanLine aria-hidden="true" className="h-5 w-5" />
      </div>
      <p className="font-display text-base font-bold text-[#FAF8F4]">
        Belum ada draf catatan
      </p>
      <p className="mx-auto mt-1 max-w-md text-xs text-[#A8A4B3]">
        Foto atau pilih gambar struk di atas, lalu tekan Baca Struk. Semua
        rincian masih bisa kamu ubah sebelum disimpan.
      </p>
    </div>
  );

  if (drafts.length > 0) {
    const otherMonthLabel =
      otherMonthKeys.length === 1
        ? formatMonthLabel(otherMonthKeys[0] ?? "")
        : otherMonthKeys.map((m) => formatMonthLabel(m)).join(", ");

    bodyContent = (
      <div className="space-y-3">
        {otherMonthKeys.length > 0 ? (
          <div
            className="sticker-card-sm flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#FFD54F] p-3.5 text-xs text-[#111111]"
            data-testid="receipt-other-month-notice"
            role="status"
          >
            <p className="min-w-0 flex-1 leading-relaxed font-bold">
              Tanggal di struk terbaca di bulan {otherMonthLabel} (bukan bulan
              ini). Catatan akan tersimpan di bulan tersebut, atau ubah ke hari
              ini agar langsung muncul di ringkasan bulan ini.
            </p>
            <button
              className="sticker-btn t-btn t-focus min-h-9 shrink-0 cursor-pointer rounded-full bg-white px-3.5 py-1.5 text-xs font-extrabold text-[#111111]"
              data-testid="receipt-set-today-btn"
              onClick={onSetOutOfMonthToToday}
              type="button"
            >
              Ubah ke Hari Ini
            </button>
          </div>
        ) : null}
        {drafts.map((draft, idx) => (
          <VoiceDraftCard
            activeCoupleSpace={activeCoupleSpace}
            categories={categories}
            draft={draft}
            index={idx}
            key={draft.tempId}
            onChange={onChangeDraft}
            onRemove={onRemoveDraft}
            wallets={wallets}
          />
        ))}
      </div>
    );
  } else if (hasScanned) {
    bodyContent = (
      <div className="rounded-2xl border-2 border-dashed border-[#E85D26] bg-[#161618] px-5 py-6 text-center">
        <p className="font-display text-base font-bold text-[#FAF8F4]">
          Nominal di foto belum terbaca jelas
        </p>
        <p className="mx-auto mt-1 max-w-md text-xs text-[#D0CCDC]">
          {summaryText ||
            "Coba pastikan struk tidak buram, cukup terang, dan seluruh total terlihat."}
        </p>
        <button
          className="sticker-btn t-btn t-focus mt-4 inline-flex min-h-10 items-center gap-2 rounded-full bg-[#C4B5FD] px-4 py-2 text-xs font-extrabold text-[#111111]"
          onClick={onRetake}
          type="button"
        >
          <RotateCcw aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          <span>Foto Ulang</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="receipt-approval-section">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-lg font-bold text-[#FAF8F4]">
            Cek Draf Catatan
          </h3>
          {summaryText ? (
            <p className="text-xs text-[#C8C3D6]">{summaryText}</p>
          ) : null}
        </div>
        {drafts.length > 0 ? (
          <span className="rounded-full border-2 border-[#111111] bg-[#C4B5FD] px-3 py-0.5 text-xs font-extrabold text-[#111111]">
            {drafts.length} draf siap dicek
          </span>
        ) : null}
      </div>

      {bodyContent}
    </div>
  );
}

export function ReceiptModal({
  open,
  wallets,
  categories,
  activeCoupleSpace,
  onClose,
  onSaved,
}: ReceiptModalProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [hasScanned, setHasScanned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [summaryText, setSummaryText] = useState("");
  const [drafts, setDrafts] = useState<VoiceDraftItem[]>([]);
  const [errorText, setErrorText] = useState<string | null>(null);

  const entered = useModalEntered(open);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const stopCameraStream = useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraOpen(false);
    setCameraLoading(false);
  }, []);

  const replacePreviewUrl = useCallback((nextUrl: string | null) => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    previewUrlRef.current = nextUrl;
    setPreviewUrl(nextUrl);
  }, []);

  const resetCaptureState = useCallback(() => {
    stopCameraStream();
    replacePreviewUrl(null);
    setSelectedFile(null);
    setHasScanned(false);
    setSummaryText("");
    setDrafts([]);
    setErrorText(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, [replacePreviewUrl, stopCameraStream]);

  useEffect(
    () => () => {
      stopCameraStream();
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    },
    [stopCameraStream]
  );

  useEffect(() => {
    if (!open) {
      stopCameraStream();
      return;
    }
    setErrorText(null);
  }, [open, stopCameraStream]);

  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => {
        // Browser keeps user-triggered stream attached for retry
      });
    }
  }, [cameraOpen]);

  useEffect(() => {
    if (!open) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !saving) {
        stopCameraStream();
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, saving, stopCameraStream, onClose]);

  const applyPickedFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith("image/")) {
        setErrorText("Pilih file gambar seperti JPG, PNG, atau WebP.");
        return;
      }
      if (file.size > MAX_RECEIPT_BYTES) {
        setErrorText(
          "Ukuran foto maksimal 5 MB. Coba pilih foto yang lebih kecil."
        );
        return;
      }
      stopCameraStream();
      setSelectedFile(file);
      replacePreviewUrl(URL.createObjectURL(file));
      setHasScanned(false);
      setDrafts([]);
      setSummaryText("");
      setErrorText(null);
    },
    [replacePreviewUrl, stopCameraStream]
  );

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) {
      applyPickedFile(file);
    }
    event.target.value = "";
  }

  async function handleStartCamera() {
    setErrorText(null);

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setErrorText(
        "Kamera langsung belum tersedia di perangkat ini. Gunakan tombol Ambil Foto / Pilih Gambar."
      );
      return;
    }

    setCameraLoading(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
    } catch {
      setErrorText(
        "Izin kamera belum aktif. Aktifkan izin kamera atau gunakan tombol Ambil Foto / Pilih Gambar."
      );
    } finally {
      setCameraLoading(false);
    }
  }

  function handleCaptureFrame() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setErrorText("Kamera masih bersiap. Tunggu sebentar lalu coba lagi.");
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setErrorText("Gagal memotret dari kamera. Coba pilih file gambar.");
      return;
    }

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setErrorText("Gagal memotret dari kamera. Coba ulang sebentar.");
          return;
        }
        applyPickedFile(
          new File([blob], "foto-struk.jpg", { type: "image/jpeg" })
        );
      },
      "image/jpeg",
      0.9
    );
  }

  async function handleScanReceipt() {
    if (!selectedFile) {
      setErrorText("Ambil atau pilih foto struk dulu.");
      return;
    }

    setErrorText(null);
    setScanning(true);
    setHasScanned(false);

    const formData = new FormData();
    formData.append("image", selectedFile);
    formData.append("clientDate", getTodayDateInput());

    try {
      const data = await apiFetch<VoiceCategorizeResponse>(
        "/api/receipt/scan",
        {
          method: "POST",
          body: formData,
        }
      );

      setDrafts(data.drafts);
      setSummaryText(data.summary);
      setHasScanned(true);
    } catch (err) {
      setErrorText(
        err instanceof Error
          ? err.message
          : "Struk belum terbaca. Coba foto ulang di tempat yang lebih terang."
      );
    } finally {
      setScanning(false);
    }
  }

  async function handleSaveAllDrafts() {
    if (drafts.length === 0) {
      return;
    }
    setErrorText(null);
    const defaultWalletId = wallets.find((w) => !w.isArchived)?.id ?? null;
    const items = drafts.map((draft) =>
      mapDraftToTransactionItem(draft, defaultWalletId, activeCoupleSpace)
    );

    const validationError = validateDraftItems(items);
    if (validationError) {
      setErrorText(validationError);
      return;
    }

    setSaving(true);
    try {
      await apiFetch("/api/transactions", {
        method: "POST",
        body: JSON.stringify({ items }),
      });
      dispatchUangkuRefresh({
        savedDates: items.map((item) => item.date),
        savedCount: items.length,
        source: "receipt",
      });
      resetCaptureState();
      onSaved?.();
      onClose();
    } catch (err) {
      setErrorText(
        err instanceof Error
          ? err.message
          : "Tidak bisa menyimpan catatan. Periksa koneksi lalu coba lagi."
      );
    } finally {
      setSaving(false);
    }
  }

  function handleClose() {
    stopCameraStream();
    onClose();
  }

  if (!open) {
    return null;
  }

  const busy = scanning || saving;

  return (
    <div
      aria-labelledby="receipt-modal-title"
      aria-modal="true"
      className={`t-modal-backdrop fixed inset-0 z-[65] flex items-center justify-center bg-black/80 p-3 sm:p-5 ${entered ? "is-open" : ""}`}
      data-testid="receipt-modal"
      role="dialog"
    >
      <div
        className={`t-modal sticker-card-lg flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl bg-[#222226] ${entered ? "is-open" : ""}`}
      >
        <div className="bg-plum-dots flex items-start justify-between gap-3 border-b-[2.5px] border-[#111111] px-5 py-4">
          <div>
            <h2
              className="font-display text-xl font-bold text-[#FAF8F4] sm:text-2xl"
              id="receipt-modal-title"
            >
              Foto Struk
            </h2>
            <p className="mt-0.5 text-xs text-[#E2DCF0] sm:text-sm">
              Foto struk belanja atau bukti bayar, lalu cek sebelum disimpan.
            </p>
          </div>
          <button
            aria-label="Tutup jendela Foto Struk"
            className="sticker-btn t-btn t-focus flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-[#111111]"
            data-testid="receipt-close-btn"
            disabled={saving}
            onClick={handleClose}
            type="button"
          >
            <X aria-hidden="true" className="h-4 w-4 shrink-0" />
          </button>
        </div>

        <input
          accept="image/*"
          capture="environment"
          className="sr-only"
          data-testid="receipt-file-input"
          onChange={handleFileChange}
          ref={fileInputRef}
          tabIndex={-1}
          type="file"
        />

        <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain p-5">
          <ReceiptCapturePanel
            busy={busy}
            cameraLoading={cameraLoading}
            cameraOpen={cameraOpen}
            onCaptureFrame={handleCaptureFrame}
            onPickFile={() => fileInputRef.current?.click()}
            onRetake={resetCaptureState}
            onScan={() => void handleScanReceipt()}
            onStartCamera={() => void handleStartCamera()}
            onStopCamera={stopCameraStream}
            previewUrl={previewUrl}
            scanning={scanning}
            videoRef={videoRef}
          />

          {scanning ? (
            <div
              className="sticker-card-sm space-y-2 rounded-2xl bg-[#161618] px-4 py-3.5"
              data-testid="receipt-loading-pill"
            >
              <div className="flex items-center gap-2.5 text-sm font-bold text-[#C4B5FD]">
                <Spinner size={15} />
                <span>Membaca nominal di struk...</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full border-2 border-[#111111] bg-[#2B2B34]">
                <div className="h-full w-full origin-left scale-x-75 rounded-full bg-[#C4B5FD] transition-transform duration-500 ease-out motion-reduce:transition-none" />
              </div>
            </div>
          ) : null}

          {errorText ? (
            <div
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#111111] bg-[#E85D26] p-3 text-xs font-bold text-[#111111]"
              data-testid="receipt-error-banner"
              role="alert"
            >
              <div className="flex min-w-0 items-start gap-2">
                <ShieldAlert
                  aria-hidden="true"
                  className="mt-0.5 h-4 w-4 shrink-0"
                />
                <span>{errorText}</span>
              </div>
              {selectedFile ? (
                <button
                  className="sticker-btn t-btn t-focus min-h-9 shrink-0 rounded-full bg-white px-3 py-1.5 text-xs font-extrabold text-[#111111]"
                  onClick={resetCaptureState}
                  type="button"
                >
                  Foto Ulang
                </button>
              ) : null}
            </div>
          ) : null}

          <ReceiptDraftsSection
            activeCoupleSpace={activeCoupleSpace}
            categories={categories}
            drafts={drafts}
            hasScanned={hasScanned}
            onChangeDraft={(updated) => {
              setDrafts((prev) =>
                prev.map((item) =>
                  item.tempId === updated.tempId ? updated : item
                )
              );
            }}
            onRemoveDraft={(tempId) => {
              setDrafts((prev) =>
                prev.filter((item) => item.tempId !== tempId)
              );
            }}
            onRetake={resetCaptureState}
            onSetOutOfMonthToToday={() => {
              const today = getTodayDateInput();
              const currentMonth = getCurrentMonthKey();
              setDrafts((prev) =>
                prev.map((item) =>
                  item.date && item.date.slice(0, 7) !== currentMonth
                    ? { ...item, date: today }
                    : item
                )
              );
            }}
            summaryText={summaryText}
            wallets={wallets}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t-[2.5px] border-[#111111] bg-[#161618] px-5 py-3.5">
          <p className="text-xs font-semibold text-[#C4B5FD]">
            Saldo dompet belum berubah sebelum kamu tekan Simpan Semua.
          </p>
          <div className="flex items-center gap-2.5">
            <button
              className="sticker-btn t-btn t-focus min-h-10 rounded-full bg-[#2E2D38] px-4 py-2 text-xs font-bold text-[#FAF8F4]"
              disabled={saving}
              onClick={handleClose}
              type="button"
            >
              Batal
            </button>
            <button
              className="sticker-btn t-btn t-focus inline-flex min-h-10 items-center gap-2 rounded-full bg-[#8AE8A8] px-5 py-2 text-sm font-extrabold text-[#111111]"
              data-testid="receipt-save-all-btn"
              disabled={saving || drafts.length === 0 || scanning}
              onClick={() => void handleSaveAllDrafts()}
              type="button"
            >
              {saving ? (
                <Spinner size={14} />
              ) : (
                <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
              )}
              <span>
                {drafts.length > 0
                  ? `Simpan Semua (${drafts.length})`
                  : "Simpan Semua"}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
