"use client";

import { ExternalLink, X } from "lucide-react";
import { getFileUrlFromKey } from "./api";

export function ReceiptPreviewModal({
  fileKey,
  title = "Lampiran Bukti",
  onClose,
}: {
  fileKey: string | null;
  onClose: () => void;
  title?: string;
}) {
  if (!fileKey) {
    return null;
  }

  const imageUrl = getFileUrlFromKey(fileKey);

  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4"
      data-testid="receipt-preview-modal"
      role="dialog"
    >
      <div className="sticker-card-lg bg-card w-full max-w-lg overflow-hidden rounded-3xl">
        <div className="bg-plum-dots border-ink flex items-center justify-between border-b-[2.5px] px-5 py-3.5">
          <h3 className="font-display text-cream text-lg font-bold">{title}</h3>
          <div className="flex items-center gap-2">
            <a
              className="sticker-btn bg-kuning text-ink inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold"
              href={imageUrl}
              rel="noreferrer"
              target="_blank"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Buka
            </a>
            <button
              aria-label="Tutup pratinjau"
              className="sticker-btn text-ink flex h-8 w-8 items-center justify-center rounded-full bg-white"
              onClick={onClose}
              type="button"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="bg-canvas flex max-h-[70vh] items-center justify-center overflow-auto p-4">
          {/* biome-ignore lint/performance/noImgElement: User-uploaded R2/D1 binary served dynamically via /api/files */}
          <img
            alt={title}
            className="border-ink max-h-[62vh] w-auto rounded-2xl border-2 object-contain"
            height={600}
            src={imageUrl}
            width={600}
          />
        </div>
      </div>
    </div>
  );
}
