"use client";

import { ImagePlus, Trash2 } from "lucide-react";
import type { ChangeEvent } from "react";
import { useRef, useState } from "react";
import { getFileUrlFromKey, uploadImageFile } from "./api";
import { Notice } from "./controls";

/** Lampiran foto opsional. Fotonya langsung diunggah, induknya hanya menyimpan kuncinya. */
export function PhotoField({
  folder,
  label,
  onBusyChange,
  onChange,
  testId,
  value,
}: {
  folder: "receipt" | "settlement";
  label: string;
  /** Supaya tombol simpan menunggu sampai foto selesai diunggah. */
  onBusyChange: (busy: boolean) => void;
  onChange: (key: string | null) => void;
  testId: string;
  value: string | null;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }
    setError(null);
    setBusy(true);
    onBusyChange(true);
    try {
      onChange((await uploadImageFile(file, folder)).key);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Foto belum terunggah. Coba lagi ya."
      );
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }

  const buttonText = busy ? "Mengunggah foto" : label;

  return (
    <div className="grid grid-cols-1 gap-2">
      <input
        accept="image/jpeg,image/png,image/webp,image/gif"
        data-testid={testId}
        hidden
        onChange={upload}
        ref={inputRef}
        type="file"
      />
      {value ? (
        <div className="flex items-center gap-3">
          <a
            className="text-link min-w-0 flex-1 gap-3"
            href={getFileUrlFromKey(value)}
            rel="noopener noreferrer"
            target="_blank"
          >
            {/* biome-ignore lint/performance/noImgElement: foto milik pengguna dari /api/files */}
            <img
              alt=""
              className="h-14 w-14 rounded-xl object-cover"
              height={56}
              src={getFileUrlFromKey(value)}
              width={56}
            />
            Foto terlampir
          </a>
          <button
            aria-label="Hapus foto"
            className="icon-btn"
            data-testid={`${testId}-remove`}
            onClick={() => onChange(null)}
            type="button"
          >
            <Trash2 aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
      ) : (
        <button
          className="btn w-full"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          type="button"
        >
          <ImagePlus aria-hidden="true" className="h-5 w-5" />
          {buttonText}
        </button>
      )}
      {error ? <Notice>{error}</Notice> : null}
    </div>
  );
}
