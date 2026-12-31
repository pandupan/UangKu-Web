"use client";

import { ImagePlus } from "lucide-react";
import { uploadImageFile } from "./api";

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

/** Mengunggah foto lalu mengembalikan kuncinya. Yang terlalu besar ditolak sebelum dikirim. */
export async function uploadPhoto(
  file: File,
  folder: "avatar" | "wallet"
): Promise<string> {
  if (file.size > MAX_PHOTO_BYTES) {
    throw new Error("Fotonya terlalu besar. Pakai yang di bawah 5 MB ya.");
  }
  const { key } = await uploadImageFile(file, folder);
  return key;
}

export function PhotoButton({
  children,
  className = "",
  disabled,
  onPick,
  testId,
}: {
  children: string;
  className?: string;
  disabled: boolean;
  onPick: (file: File) => void;
  testId: string;
}) {
  return (
    <label
      className={`btn has-focus-visible:outline-kuning cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-disabled:opacity-55 ${className}`}
    >
      <ImagePlus aria-hidden="true" className="h-5 w-5" />
      {children}
      <input
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="sr-only"
        data-testid={testId}
        disabled={disabled}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) {
            onPick(file);
          }
        }}
        type="file"
      />
    </label>
  );
}
