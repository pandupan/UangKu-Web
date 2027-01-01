"use client";

import { ImagePlus } from "lucide-react";

/** Tombol pemilih foto. Fotonya diurus oleh `onPick`. */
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
