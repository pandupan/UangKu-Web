"use client";

import jsQR from "jsqr";
import {
  Camera,
  Check,
  Copy,
  Download,
  ImageUp,
  RefreshCw,
  Share2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { renderSVG } from "uqr";
import { Spinner } from "@/components/ui/spinner";
import { copyTextToClipboard, useModalEntered } from "./api";

const BARE_CODE_REGEX = /^[A-Z0-9]{6,8}$/iu;
const URL_CODE_REGEX = /[?&](?:add|join)=(?<code>[A-Za-z0-9]{6,8})(?:&|$|#)/iu;
const NON_ALNUM_REGEX = /[^A-Za-z0-9]/gu;
const MAX_UPLOAD_EDGE = 1280;
const SCAN_INTERVAL_MS = 200;

export function extractInviteCodeFromScan(
  raw: string,
  queryParam: "add" | "join"
): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return "";
  }

  try {
    const parsed =
      trimmed.startsWith("/") || trimmed.startsWith("?")
        ? new URL(trimmed, "https://uangku.local")
        : new URL(trimmed);
    const paramValue = parsed.searchParams.get(queryParam)?.trim() ?? "";
    const cleanedParam = paramValue.replace(NON_ALNUM_REGEX, "").toUpperCase();
    if (BARE_CODE_REGEX.test(cleanedParam)) {
      return cleanedParam;
    }
  } catch {
    // Not a URL; continue with regex and bare code checks
  }

  const regexMatch = URL_CODE_REGEX.exec(trimmed);
  if (regexMatch?.groups?.code) {
    const cleaned = regexMatch.groups.code
      .replace(NON_ALNUM_REGEX, "")
      .toUpperCase();
    if (BARE_CODE_REGEX.test(cleaned)) {
      return cleaned;
    }
  }

  const cleanedBare = trimmed.replace(NON_ALNUM_REGEX, "").toUpperCase();
  if (trimmed === cleanedBare || BARE_CODE_REGEX.test(trimmed)) {
    return BARE_CODE_REGEX.test(cleanedBare) ? cleanedBare : "";
  }

  return "";
}

function buildQrSvgDataUrl(value: string): string {
  const svg = renderSVG(value, {
    ecc: "M",
    border: 2,
    pixelSize: 10,
    whiteColor: "#FFFFFF",
    blackColor: "#111111",
  });
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Gagal memuat gambar."));
    img.src = src;
  });
}

async function renderQrPngBlob(params: {
  code: string;
  svgDataUrl: string;
  title: string;
}): Promise<Blob> {
  const img = await loadImageElement(params.svgDataUrl);
  const canvas = document.createElement("canvas");
  canvas.width = 560;
  canvas.height = 660;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Peramban tidak mendukung ekspor gambar.");
  }

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = "#111111";
  ctx.lineWidth = 8;
  ctx.strokeRect(14, 14, canvas.width - 28, canvas.height - 28);

  const qrSize = 420;
  const qrX = (canvas.width - qrSize) / 2;
  const qrY = 56;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, qrX, qrY, qrSize, qrSize);

  ctx.fillStyle = "#111111";
  ctx.font = "700 22px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(params.title, canvas.width / 2, 526);

  ctx.fillStyle = "#FFD54F";
  ctx.fillRect(130, 548, 300, 62);
  ctx.strokeStyle = "#111111";
  ctx.lineWidth = 5;
  ctx.strokeRect(130, 548, 300, 62);

  ctx.fillStyle = "#111111";
  ctx.font = "700 32px monospace";
  ctx.fillText(params.code, canvas.width / 2, 590);

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("Gagal membuat file PNG."));
      }
    }, "image/png");
  });
}

function triggerDownloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface QrCodeCardProps {
  code: string;
  downloadFileName?: string;
  headerClassName?: string;
  shareText?: string;
  subtitle?: string;
  testIdPrefix?: string;
  title: string;
  value: string;
}

export function QrCodeCard({
  value,
  code,
  title,
  subtitle,
  downloadFileName,
  headerClassName,
  shareText,
  testIdPrefix,
}: QrCodeCardProps) {
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const svgDataUrl = useMemo(() => {
    if (!value) {
      return "";
    }
    return buildQrSvgDataUrl(value);
  }, [value]);

  const cardTestId = testIdPrefix ? `${testIdPrefix}-qr-card` : "qr-code-card";
  const codeTestId = testIdPrefix ? `${testIdPrefix}-my-code` : "qr-code-value";

  const showTransientFeedback = useCallback((text: string) => {
    setError(null);
    setFeedback(text);
    window.setTimeout(() => {
      setFeedback((prev) => (prev === text ? null : prev));
    }, 2200);
  }, []);

  async function handleCopyCode() {
    const ok = await copyTextToClipboard(code);
    if (ok) {
      setCopied(true);
      showTransientFeedback("Kode disalin.");
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      setError("Gagal menyalin kode. Salin secara manual.");
    }
  }

  async function handleDownload() {
    if (!svgDataUrl || downloading) {
      return;
    }
    setDownloading(true);
    setError(null);
    try {
      const blob = await renderQrPngBlob({ code, svgDataUrl, title });
      triggerDownloadBlob(
        blob,
        downloadFileName ?? `uangku-qr-${code.toLowerCase()}.png`
      );
      showTransientFeedback("QR berhasil diunduh.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal mengunduh gambar QR."
      );
    } finally {
      setDownloading(false);
    }
  }

  async function handleShare() {
    setError(null);
    const sharePayload = {
      title,
      text: shareText ?? `${title}: ${code}`,
      url: value,
    };

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share(sharePayload);
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        // Fallback to copying link below
      }
    }

    const copiedUrl = await copyTextToClipboard(value);
    if (copiedUrl) {
      showTransientFeedback("Tautan undangan disalin.");
    } else {
      setError("Gagal membagikan tautan.");
    }
  }

  return (
    <div
      className="sticker-card bg-topo-navy flex flex-col items-center rounded-3xl p-5 text-center"
      data-testid={cardTestId}
    >
      <div className={`w-full space-y-1 ${headerClassName ?? ""}`}>
        <h2 className="font-display text-xl font-bold break-words text-[#FAF8F4]">
          {title}
        </h2>
        {subtitle ? (
          <p className="mx-auto max-w-xs text-xs leading-relaxed text-[#C8C3D6]">
            {subtitle}
          </p>
        ) : null}
      </div>

      {/* Crisp White Sticker QR Container */}
      <div
        aria-label={`Kode QR untuk ${title}, kode ${code}`}
        className="sticker-card mt-4 rounded-2xl bg-white p-3.5"
        role="img"
      >
        {svgDataUrl ? (
          // biome-ignore lint/performance/noImgElement: Data-URL SVG from uqr renders crisp offline QR without dangerouslySetInnerHTML
          <img
            alt={`QR ${code}`}
            className="block h-48 w-48 select-none sm:h-52 sm:w-52"
            decoding="sync"
            height={208}
            src={svgDataUrl}
            style={{ imageRendering: "pixelated" }}
            width={208}
          />
        ) : (
          <div className="flex h-48 w-48 items-center justify-center sm:h-52 sm:w-52">
            <Spinner size={24} />
          </div>
        )}
      </div>

      {/* Copyable Monospace Code Pill with Copy -> Check Cross-fade */}
      <button
        aria-label={copied ? `Kode ${code} disalin` : `Salin kode ${code}`}
        className="sticker-btn t-btn mt-4 inline-flex min-h-10 items-center gap-2 rounded-full bg-[#FFD54F] px-4 py-1.5 text-[#111111]"
        data-testid={codeTestId}
        onClick={() => void handleCopyCode()}
        type="button"
      >
        <span className="font-mono-code text-sm font-extrabold tracking-widest uppercase">
          {code}
        </span>
        <span className="relative flex h-4 w-4 items-center justify-center">
          <Copy
            aria-hidden="true"
            className={`absolute h-4 w-4 transition-[opacity,transform,filter] duration-300 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-opacity ${
              copied
                ? "scale-[0.25] opacity-0 blur-[4px] motion-reduce:scale-100 motion-reduce:blur-none"
                : "blur-0 scale-100 opacity-100"
            }`}
          />
          <Check
            aria-hidden="true"
            className={`absolute h-4 w-4 text-[#111111] transition-[opacity,transform,filter] duration-300 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-opacity ${
              copied
                ? "blur-0 scale-100 opacity-100"
                : "scale-[0.25] opacity-0 blur-[4px] motion-reduce:scale-100 motion-reduce:blur-none"
            }`}
          />
        </span>
        <span className="text-[11px] font-extrabold">
          {copied ? "Tersalin" : "Salin"}
        </span>
      </button>

      {/* Action Buttons */}
      <div className="mt-4 flex w-full flex-wrap items-center justify-center gap-2.5">
        <button
          className="sticker-btn t-btn inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-extrabold text-[#111111]"
          data-testid={
            testIdPrefix ? `${testIdPrefix}-qr-download-btn` : "qr-download-btn"
          }
          disabled={downloading || !svgDataUrl}
          onClick={() => void handleDownload()}
          type="button"
        >
          {downloading ? (
            <Spinner size={13} />
          ) : (
            <Download aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>Unduh QR</span>
        </button>

        <button
          className="sticker-btn t-btn inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-[#8AE8A8] px-4 py-2 text-xs font-extrabold text-[#111111]"
          data-testid={
            testIdPrefix ? `${testIdPrefix}-qr-share-btn` : "qr-share-btn"
          }
          disabled={!value}
          onClick={() => void handleShare()}
          type="button"
        >
          <Share2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          <span>Bagikan</span>
        </button>
      </div>

      {feedback ? (
        <p
          aria-live="polite"
          className="mt-3 text-xs font-bold text-[#8AE8A8]"
          role="status"
        >
          {feedback}
        </p>
      ) : null}

      {error ? (
        <p
          className="mt-3 rounded-xl border-2 border-[#111111] bg-[#E85D26] px-3 py-1.5 text-xs font-bold text-[#111111]"
          role="alert"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

interface DetectedBarcode {
  rawValue?: string;
}

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<DetectedBarcode[]>;
}

type BarcodeDetectorConstructor = new (options: {
  formats: string[];
}) => BarcodeDetectorLike;

function getBarcodeDetectorCtor(): BarcodeDetectorConstructor | null {
  if (typeof globalThis === "undefined" || !("BarcodeDetector" in globalThis)) {
    return null;
  }
  const ctor = (
    globalThis as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }
  ).BarcodeDetector;
  return typeof ctor === "function" ? ctor : null;
}

async function decodeImageFileToQr(file: File): Promise<string | null> {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("Peramban tidak mendukung pembacaan gambar.");
  }

  let width = 0;
  let height = 0;
  let cleanup: (() => void) | null = null;
  let drawSource: CanvasImageSource | null = null;

  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file);
    ({ width, height } = bitmap);
    drawSource = bitmap;
    cleanup = () => bitmap.close();
  } else {
    const objectUrl = URL.createObjectURL(file);
    const img = await loadImageElement(objectUrl);
    width = img.naturalWidth || img.width;
    height = img.naturalHeight || img.height;
    drawSource = img;
    cleanup = () => URL.revokeObjectURL(objectUrl);
  }

  try {
    if (width <= 0 || height <= 0 || !drawSource) {
      return null;
    }
    const scale = Math.min(1, MAX_UPLOAD_EDGE / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    ctx.drawImage(drawSource, 0, 0, canvas.width, canvas.height);

    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const decoded = jsQR(imageData.data, canvas.width, canvas.height, {
      inversionAttempts: "attemptBoth",
    });
    return decoded?.data?.trim() || null;
  } finally {
    cleanup?.();
  }
}

export interface QrScannerModalProps {
  onClose: () => void;
  onDetected: (rawValue: string) => void;
  open: boolean;
  title?: string;
}

export function QrScannerModal({
  open,
  onClose,
  onDetected,
  title = "Scan Kode QR",
}: QrScannerModalProps) {
  const entered = useModalEntered(open);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const handledRef = useRef<boolean>(false);

  const [cameraStatus, setCameraStatus] = useState<
    "idle" | "starting" | "active" | "error"
  >("idle");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [decodingFile, setDecodingFile] = useState(false);

  const stopCamera = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const handleDetected = useCallback(
    (rawValue: string) => {
      if (handledRef.current) {
        return;
      }
      handledRef.current = true;
      stopCamera();
      onDetected(rawValue);
      onClose();
    },
    [onClose, onDetected, stopCamera]
  );

  const startCamera = useCallback(async () => {
    stopCamera();
    handledRef.current = false;
    setCameraError(null);
    setUploadError(null);

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setCameraStatus("error");
      setCameraError(
        "Kamera tidak tersedia di perangkat atau peramban ini. Gunakan tombol Unggah Foto QR di bawah."
      );
      return;
    }

    setCameraStatus("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;

      const video = videoRef.current;
      if (!video) {
        stopCamera();
        return;
      }
      video.srcObject = stream;
      await video.play();
      setCameraStatus("active");

      const DetectorCtor = getBarcodeDetectorCtor();
      const detector = DetectorCtor
        ? new DetectorCtor({ formats: ["qr_code"] })
        : null;

      timerRef.current = window.setInterval(() => {
        const currentVideo = videoRef.current;
        if (
          !currentVideo ||
          handledRef.current ||
          currentVideo.readyState < 2 ||
          currentVideo.videoWidth === 0
        ) {
          return;
        }

        if (detector) {
          detector
            .detect(currentVideo)
            .then((results) => {
              const first = results.find((item) => item.rawValue?.trim());
              if (first?.rawValue) {
                handleDetected(first.rawValue.trim());
              }
            })
            .catch(() => {
              // Ignore single-frame detection failures
            });
          return;
        }

        const canvas = canvasRef.current;
        if (!canvas) {
          return;
        }
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          return;
        }
        canvas.width = currentVideo.videoWidth;
        canvas.height = currentVideo.videoHeight;
        ctx.drawImage(currentVideo, 0, 0, canvas.width, canvas.height);
        const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const result = jsQR(frame.data, canvas.width, canvas.height, {
          inversionAttempts: "dontInvert",
        });
        if (result?.data?.trim()) {
          handleDetected(result.data.trim());
        }
      }, SCAN_INTERVAL_MS);
    } catch {
      stopCamera();
      setCameraStatus("error");
      setCameraError(
        "Izin kamera ditolak atau kamera sedang dipakai aplikasi lain. Kamu tetap bisa unggah foto QR di bawah."
      );
    }
  }, [handleDetected, stopCamera]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setCameraStatus("idle");
      setCameraError(null);
      setUploadError(null);
      handledRef.current = false;
      return;
    }

    void startCamera();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        stopCamera();
        onClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      stopCamera();
    };
  }, [onClose, open, startCamera, stopCamera]);

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }
    setUploadError(null);
    setDecodingFile(true);
    try {
      const value = await decodeImageFileToQr(file);
      if (!value) {
        setUploadError(
          "Kode QR tidak terbaca pada foto ini. Pastikan gambar jelas, terang, dan tidak terpotong."
        );
        return;
      }
      handleDetected(value);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Gagal membaca foto QR."
      );
    } finally {
      setDecodingFile(false);
    }
  }

  if (!open) {
    return null;
  }

  return (
    <div
      aria-labelledby="qr-scanner-modal-title"
      aria-modal="true"
      className={`t-modal-backdrop fixed inset-0 z-[75] flex items-center justify-center bg-black/75 p-4 ${entered ? "is-open" : ""}`}
      data-testid="qr-scanner-modal"
      role="dialog"
    >
      <div
        className={`t-modal sticker-card-lg flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-[#222226] ${entered ? "is-open" : ""}`}
      >
        <div className="bg-plum-dots flex items-center justify-between gap-3 border-b-[2.5px] border-[#111111] px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <span className="sticker-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFD54F] text-[#111111]">
              <Camera aria-hidden="true" className="h-4 w-4" />
            </span>
            <h2
              className="font-display text-xl font-bold"
              id="qr-scanner-modal-title"
            >
              {title}
            </h2>
          </div>
          <button
            aria-label="Tutup pemindai QR"
            className="sticker-btn t-btn t-btn--icon flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-[#111111]"
            data-testid="qr-scanner-close-btn"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            type="button"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto overscroll-contain p-5">
          {/* Live Camera Viewfinder */}
          <div className="relative aspect-square w-full overflow-hidden rounded-2xl border-[2.5px] border-[#111111] bg-[#161618]">
            <video
              aria-label="Pratinjau kamera pemindai QR"
              className={`h-full w-full object-cover transition-opacity duration-200 ${cameraStatus === "active" ? "opacity-100" : "opacity-0"}`}
              muted
              playsInline
              ref={videoRef}
            />
            <canvas className="hidden" ref={canvasRef} />

            {/* Viewfinder Frame Overlay */}
            {cameraStatus === "active" ? (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-10 rounded-2xl border-2 border-[#FFD54F]/90 shadow-[inset_0_0_0_2px_rgba(17,17,17,0.5)]"
              />
            ) : null}

            {cameraStatus === "starting" ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-5 text-center">
                <Spinner size={24} />
                <p className="text-xs font-bold text-[#FAF8F4]">
                  Menyalakan kamera...
                </p>
              </div>
            ) : null}

            {cameraStatus === "error" ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-[#111111] bg-[#E85D26] text-[#111111]">
                  <Camera aria-hidden="true" className="h-5 w-5" />
                </span>
                <p className="text-xs leading-relaxed font-semibold text-[#E2DFEB]">
                  {cameraError}
                </p>
                <button
                  className="sticker-btn t-btn inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#FFD54F] px-4 py-1.5 text-xs font-extrabold text-[#111111]"
                  data-testid="qr-scanner-retry-btn"
                  onClick={() => void startCamera()}
                  type="button"
                >
                  <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Coba Kamera Lagi</span>
                </button>
              </div>
            ) : null}
          </div>

          <p className="text-center text-xs text-[#C8C3D6]">
            Arahkan kamera ke kode QR teman atau undangan pasangan. Semua proses
            pemindaian berjalan langsung di perangkat kamu.
          </p>

          {/* Local Photo Upload Fallback */}
          <div className="rounded-2xl border-2 border-dashed border-[#5E596E] bg-[#161618] p-4 text-center">
            <label className="sticker-btn t-btn inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-full bg-white px-5 py-2 text-xs font-extrabold text-[#111111]">
              {decodingFile ? (
                <Spinner size={13} />
              ) : (
                <ImageUp aria-hidden="true" className="h-4 w-4 shrink-0" />
              )}
              <span>
                {decodingFile ? "Membaca Foto QR..." : "Unggah Foto QR"}
              </span>
              <input
                accept="image/*"
                className="sr-only"
                data-testid="qr-scanner-file-input"
                disabled={decodingFile}
                onChange={handleFileChange}
                type="file"
              />
            </label>
            <p className="mt-2 text-[11px] text-[#A8A4B3]">
              Cocok jika memakai laptop atau sudah punya tangkapan layar QR.
            </p>
          </div>

          {uploadError ? (
            <div
              className="rounded-xl border-2 border-[#111111] bg-[#E85D26] px-3.5 py-2.5 text-xs font-bold text-[#111111]"
              role="alert"
            >
              {uploadError}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
