"use client";

import {
  Copy,
  Download,
  ImageUp,
  QrCode,
  ScanQrCode,
  Share2,
} from "lucide-react";
import type { ChangeEvent, FormEvent, RefObject } from "react";
import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { buildAbsoluteInviteUrl, copyTextToClipboard } from "./api";
import { Notice } from "./controls";

const CODE_REGEX = /^[A-Z0-9]{6,8}$/u;
const LINK_REGEX = /[/?=]/u;
const SEPARATOR_REGEX = /[\s-]/gu;
const SCAN_INTERVAL_MS = 200;
const MAX_IMAGE_EDGE = 1280;
const QR_EDGE = 480;

/** Kode dari ketikan, tautan, atau isi QR. Teks kosong bila bukan kode untuk `param` ini. */
export function extractInviteCodeFromScan(
  raw: string,
  param: "add" | "join"
): string {
  const text = LINK_REGEX.test(raw)
    ? (new RegExp(`[?&]${param}=([^&#\\s]*)`, "u").exec(raw)?.[1] ?? "")
    : raw;
  const code = text.replace(SEPARATOR_REGEX, "").toUpperCase();
  return CODE_REGEX.test(code) ? code : "";
}

// ---------------------------------------------------------------- Bagikan kode

async function drawQr(
  canvas: HTMLCanvasElement,
  url: string,
  code: string
): Promise<void> {
  const { encode } = await import("uqr");
  const { data, size } = encode(url, { border: 2, ecc: "M" });
  const context = canvas.getContext("2d");
  if (!context) {
    return;
  }
  const cell = Math.floor(QR_EDGE / size);
  const offset = Math.floor((QR_EDGE - cell * size) / 2);
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#111111";
  for (const [y, row] of data.entries()) {
    for (const [x, filled] of row.entries()) {
      if (filled) {
        context.fillRect(offset + x * cell, offset + y * cell, cell, cell);
      }
    }
  }
  context.font = "700 44px system-ui, sans-serif";
  context.textAlign = "center";
  context.fillText(code, QR_EDGE / 2, QR_EDGE + 36);
}

function QrImage({
  canvasRef,
  code,
  onDone,
  url,
}: {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  code: string;
  onDone: (drawn: boolean) => void;
  url: string;
}) {
  const report = useEffectEvent(onDone);
  useEffect(() => {
    if (canvasRef.current) {
      drawQr(canvasRef.current, url, code).then(
        () => report(true),
        () => report(false)
      );
    }
  }, [canvasRef, code, url]);
  return (
    <canvas
      aria-label={`Kode QR ${code}`}
      className="mx-auto w-full max-w-60"
      height={QR_EDGE + 64}
      ref={canvasRef}
      role="img"
      width={QR_EDGE}
    />
  );
}

/** Kode undangan yang bisa disalin, dibagikan sebagai tautan, atau dipindai sebagai QR. */
export function InviteCard({
  code,
  path,
  primary = false,
  shareText,
  testIdPrefix,
}: {
  code: string;
  /** Alamat undangan di aplikasi ini, misalnya "/friends?add=KODE". */
  path: string;
  /** Jadikan "Bagikan" tombol utama di layar ini. */
  primary?: boolean;
  shareText: string;
  testIdPrefix: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [qr, setQr] = useState<"closed" | "drawing" | "drawn">("closed");
  const [status, setStatus] = useState("");
  const url = buildAbsoluteInviteUrl(path);

  async function copy(text: string, doneMessage: string) {
    const copied = await copyTextToClipboard(text);
    setStatus(copied ? doneMessage : `Belum tersalin. Catat kodenya: ${code}`);
  }

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ text: shareText, title: "UangKU", url });
        return;
      } catch (cause) {
        if (cause instanceof DOMException && cause.name === "AbortError") {
          return;
        }
      }
    }
    await copy(url, "Tautan undangan disalin.");
  }

  function download() {
    const link = document.createElement("a");
    link.href = canvasRef.current?.toDataURL("image/png") ?? "";
    link.download = `uangku-${code.toLowerCase()}.png`;
    link.click();
  }

  return (
    <div className="grid gap-4" data-testid={`${testIdPrefix}-qr-card`}>
      <div className="sticker-card text-ink rounded-3xl bg-white px-4 py-5 text-center">
        {qr === "closed" ? (
          <p
            className="font-display text-3xl font-semibold tracking-[0.12em] wrap-anywhere select-all"
            data-testid={`${testIdPrefix}-my-code`}
          >
            {code}
          </p>
        ) : (
          <QrImage
            canvasRef={canvasRef}
            code={code}
            onDone={(drawn) => {
              setQr(drawn ? "drawn" : "closed");
              setStatus(drawn ? "" : "QR belum bisa dibuat. Coba lagi ya.");
            }}
            url={url}
          />
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <button
          className={`btn col-span-2 ${primary ? "btn-primary" : "btn-white"}`}
          data-testid={`${testIdPrefix}-qr-share-btn`}
          onClick={() => void share()}
          type="button"
        >
          <Share2 aria-hidden="true" className="h-4.5 w-4.5" />
          Bagikan
        </button>
        <button
          className="btn px-2 leading-tight"
          data-testid={`${testIdPrefix}-copy-btn`}
          onClick={() => void copy(code, "Kode disalin.")}
          type="button"
        >
          <Copy aria-hidden="true" className="h-4.5 w-4.5" />
          Salin kode
        </button>
        {qr === "closed" ? (
          <button
            className="btn px-2 leading-tight"
            data-testid={`${testIdPrefix}-qr-open-btn`}
            onClick={() => setQr("drawing")}
            type="button"
          >
            <QrCode aria-hidden="true" className="h-4.5 w-4.5" />
            Lihat QR
          </button>
        ) : (
          <button
            className="btn px-2 leading-tight"
            data-testid={`${testIdPrefix}-qr-download-btn`}
            disabled={qr === "drawing"}
            onClick={download}
            type="button"
          >
            <Download aria-hidden="true" className="h-4.5 w-4.5" />
            Unduh QR
          </button>
        )}
      </div>
      <p
        className="text-mint text-center text-sm font-bold empty:hidden"
        role="status"
      >
        {status}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- Masukkan kode

/** Mencari QR di satu gambar. Pembacanya baru diunduh saat pertama kali dipakai. */
async function readQr(
  image: CanvasImageSource,
  width: number,
  height: number
): Promise<string | null> {
  const { default: jsQR } = await import("jsqr");
  const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!(context && canvas.width && canvas.height)) {
    return null;
  }
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(data, canvas.width, canvas.height)?.data || null;
}

function describeCameraError(cause: unknown): string {
  const name = cause instanceof DOMException ? cause.name : "";
  if (name === "NotAllowedError") {
    return "Izin kamera ditolak. Nyalakan izin kamera untuk situs ini di pengaturan peramban, atau unggah gambar QR.";
  }
  if (name === "NotReadableError") {
    return "Kamera sedang dipakai aplikasi lain. Tutup dulu aplikasinya, atau unggah gambar QR.";
  }
  return "Kamera tidak bisa dipakai di perangkat ini. Unggah gambar QR saja.";
}

/** Kamera menyala selama komponen ini tampil dan mati begitu komponen ini hilang. */
function QrScanner({ onDetected }: { onDetected: (text: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [attempt, setAttempt] = useState(1);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const report = useEffectEvent(onDetected);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` memulai ulang kamera saat tombol coba lagi ditekan
  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;

    function stop() {
      stopped = true;
      clearTimeout(timer);
      for (const track of stream?.getTracks() ?? []) {
        track.stop();
      }
    }

    async function scan(video: HTMLVideoElement) {
      const text = await readQr(video, video.videoWidth, video.videoHeight);
      if (stopped) {
        return;
      }
      if (text) {
        stop();
        report(text);
        return;
      }
      timer = setTimeout(() => void scan(video), SCAN_INTERVAL_MS);
    }

    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
        const video = videoRef.current;
        // Lembar bisa saja sudah ditutup selama menunggu izin kamera.
        if (stopped || !video) {
          stop();
          return;
        }
        video.srcObject = stream;
        await video.play();
        await scan(video);
      } catch (cause) {
        if (!stopped) {
          stop();
          setCameraError(describeCameraError(cause));
        }
      }
    }

    void start();
    return stop;
  }, [attempt]);

  async function readImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }
    setImageError(null);
    try {
      const image = await createImageBitmap(file);
      const text = await readQr(image, image.width, image.height);
      image.close();
      if (text) {
        onDetected(text);
      } else {
        setImageError("QR tidak terbaca. Pakai gambar yang terang dan utuh.");
      }
    } catch {
      setImageError("Gambar ini tidak bisa dibuka. Coba gambar lain.");
    }
  }

  return (
    <div className="grid gap-3" data-testid="qr-scanner">
      {cameraError ? (
        <Notice
          action={
            <button
              className="btn"
              data-testid="qr-scanner-retry-btn"
              onClick={() => {
                setCameraError(null);
                setAttempt(attempt + 1);
              }}
              type="button"
            >
              Coba lagi
            </button>
          }
          testId="qr-scanner-camera-error"
          tone="info"
        >
          {cameraError}
        </Notice>
      ) : (
        <video
          aria-label="Arahkan kamera ke kode QR"
          className="bg-canvas aspect-square w-full rounded-2xl object-cover"
          muted
          playsInline
          ref={videoRef}
        />
      )}
      <label className="btn has-focus-visible:outline-kuning has-focus-visible:outline-2 has-focus-visible:outline-offset-2">
        <ImageUp aria-hidden="true" className="h-4.5 w-4.5" />
        Unggah gambar QR
        <input
          accept="image/*"
          className="sr-only"
          data-testid="qr-scanner-file-input"
          onChange={(event) => void readImage(event)}
          type="file"
        />
      </label>
      {imageError ? <Notice>{imageError}</Notice> : null}
    </div>
  );
}

/** Kolom kode undangan: diketik, ditempel sebagai tautan, atau dipindai dari QR. */
export function InviteCodeForm({
  busy,
  error,
  initialCode,
  label,
  onSubmit,
  param,
  primary = true,
  submitLabel,
  submitOnScan = false,
  testIdPrefix,
}: {
  busy: boolean;
  error?: string | null;
  initialCode: string;
  label: string;
  onSubmit: (code: string) => void;
  param: "add" | "join";
  /** Matikan bila sudah ada tombol utama lain di lembar yang sama. */
  primary?: boolean;
  submitLabel: string;
  /** Langsung lanjut setelah QR terbaca, tanpa menekan tombol. */
  submitOnScan?: boolean;
  testIdPrefix: string;
}) {
  const inputId = useId();
  const [text, setText] = useState(initialCode);
  const [scanning, setScanning] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  function read(raw: string, problemMessage: string): string {
    const code = extractInviteCodeFromScan(raw, param);
    setProblem(code ? null : problemMessage);
    return code;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const code = read(text, "Kode berisi 6 sampai 8 huruf dan angka.");
    if (code) {
      setText(code);
      onSubmit(code);
    }
  }

  const shownError = problem ?? error;

  return (
    <form className="grid gap-4" onSubmit={submit}>
      <div>
        <label className="field-label" htmlFor={inputId}>
          {label}
        </label>
        <input
          aria-describedby={shownError ? `${inputId}-error` : undefined}
          aria-invalid={shownError ? true : undefined}
          autoCapitalize="characters"
          autoComplete="off"
          className="field"
          data-testid={`${testIdPrefix}-code-input`}
          id={inputId}
          onChange={(event) => {
            setText(event.target.value);
            setProblem(null);
          }}
          placeholder="Misalnya ABCD2345"
          spellCheck={false}
          type="text"
          value={text}
        />
      </div>
      {shownError ? (
        <div id={`${inputId}-error`}>
          <Notice testId={`${testIdPrefix}-code-error`}>{shownError}</Notice>
        </div>
      ) : null}
      {scanning ? (
        <QrScanner
          onDetected={(raw) => {
            setScanning(false);
            const code = read(raw, "Ini bukan QR undangan yang cocok.");
            setText(code);
            if (code && submitOnScan) {
              onSubmit(code);
            }
          }}
        />
      ) : null}
      <div className="grid grid-cols-2 gap-3">
        <button
          className="btn px-2 leading-tight"
          data-testid={`${testIdPrefix}-scan-qr-btn`}
          onClick={() => setScanning(!scanning)}
          type="button"
        >
          <ScanQrCode aria-hidden="true" className="h-4.5 w-4.5" />
          {scanning ? "Tutup kamera" : "Pindai QR"}
        </button>
        <button
          className={`btn px-2 ${primary ? "btn-primary" : ""}`}
          data-testid={`${testIdPrefix}-submit-btn`}
          disabled={busy}
          type="submit"
        >
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
