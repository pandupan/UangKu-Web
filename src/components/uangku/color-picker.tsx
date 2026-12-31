"use client";

import { useId } from "react";

const COLOR_NAMES: Readonly<Record<string, string>> = {
  "#E85D26": "Oranye",
  "#FFD54F": "Kuning",
  "#8AE8A8": "Hijau",
  "#60A5FA": "Biru",
  "#A78BFA": "Ungu",
  "#F472B6": "Merah muda",
};

/** Pilihan warna. `extra` untuk warna di luar daftar, misalnya warna logo. */
export function ColorPicker({
  extra,
  onChange,
  value,
}: {
  extra?: string;
  onChange: (color: string) => void;
  value: string;
}) {
  const name = useId();
  const colors = [
    ...new Set([extra ?? value, value, ...Object.keys(COLOR_NAMES)]),
  ];
  return (
    <fieldset>
      <legend className="field-label">Warna</legend>
      <div className="flex flex-wrap gap-2.5">
        {colors.map((color) => (
          <input
            aria-label={COLOR_NAMES[color] ?? "Warna lain"}
            checked={color === value}
            className="border-card checked:border-ink checked:outline-cream h-11 w-11 cursor-pointer appearance-none rounded-full border-4 checked:outline-3 focus-visible:outline-3 focus-visible:outline-offset-3"
            data-testid={`color-${color.slice(1)}`}
            key={color}
            name={name}
            onChange={() => onChange(color)}
            style={{ backgroundColor: color }}
            type="radio"
          />
        ))}
      </div>
    </fieldset>
  );
}
