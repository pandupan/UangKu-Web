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
      <div className="sticker-card-lg w-full max-w-lg overflow-hidden rounded-3xl bg-[#222226]">
        <div className="bg-plum-dots flex items-center justify-between border-b-[2.5px] border-[#111111] px-5 py-3.5">
          <h3 className="font-display text-lg font-bold text-[#FAF8F4]">
            {title}
          </h3>
          <div className="flex items-center gap-2">
            <a
              className="sticker-btn inline-flex items-center gap-1 rounded-full bg-[#FFD54F] px-3 py-1 text-xs font-bold text-[#111111]"
              href={imageUrl}
              rel="noreferrer"
              target="_blank"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Buka
            </a>
            <button
              aria-label="Tutup pratinjau"
              className="sticker-btn flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#111111]"
              onClick={onClose}
              type="button"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="flex max-h-[70vh] items-center justify-center overflow-auto bg-[#161618] p-4">
          {/* biome-ignore lint/performance/noImgElement: User-uploaded R2/D1 binary served dynamically via /api/files */}
          <img
            alt={title}
            className="max-h-[62vh] w-auto rounded-2xl border-2 border-[#111111] object-contain"
            height={600}
            src={imageUrl}
            width={600}
          />
        </div>
      </div>
    </div>
  );
}
