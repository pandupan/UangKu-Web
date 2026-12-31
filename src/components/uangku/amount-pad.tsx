"use client";

import { Delete } from "lucide-react";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "000", "0"];
const MAX_AMOUNT = 999_999_999_999;

/** Papan angka untuk layar sentuh, supaya kategori dan tombol simpan tidak tertutup papan ketik HP. */
export function AmountPad({
  onChange,
  value,
}: {
  onChange: (value: number) => void;
  value: number;
}) {
  return (
    <div className="grid grid-cols-3 gap-1.5" data-testid="amount-pad">
      {KEYS.map((key) => (
        <button
          className="bg-raised font-display active:bg-line min-h-11 rounded-xl text-xl font-semibold"
          data-testid={`amount-pad-${key}`}
          key={key}
          onClick={() => {
            const next = Number(`${value}${key}`);
            if (next <= MAX_AMOUNT) {
              onChange(next);
            }
          }}
          type="button"
        >
          {key}
        </button>
      ))}
      <button
        aria-label="Hapus angka terakhir"
        className="active:bg-raised flex min-h-11 items-center justify-center rounded-xl"
        data-testid="amount-pad-delete"
        onClick={() => onChange(Math.floor(value / 10))}
        type="button"
      >
        <Delete aria-hidden="true" className="h-6 w-6" />
      </button>
    </div>
  );
}
