"use client";

import { LayoutGrid } from "lucide-react";
import { useId, useState } from "react";
import { DomainIcon } from "./stickers";
import type { CategoryItem } from "./types";

const COLLAPSED_COUNT = 8;
const BOX_CLASS =
  "chip relative min-h-16 min-w-0 flex-col gap-1 px-0 py-2 text-center leading-tight tracking-tight";

/** Kategori sebagai kotak ikon. Yang berlebih disimpan di balik tombol "Semua". */
export function CategoryGrid({
  categories,
  onChange,
  value,
}: {
  categories: readonly CategoryItem[];
  onChange: (categoryId: string) => void;
  value: string;
}) {
  const name = useId();
  const [expanded, setExpanded] = useState(false);
  const isCollapsed = !expanded && categories.length > COLLAPSED_COUNT;
  const shown = isCollapsed
    ? categories.filter(
        (category, index) =>
          index < COLLAPSED_COUNT - 1 || category.id === value
      )
    : categories;

  return (
    <div
      aria-label="Kategori"
      className="grid grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] gap-1.5"
      data-testid="tx-category-select"
      role="radiogroup"
    >
      {shown.map((category) => (
        <label className={BOX_CLASS} key={category.id}>
          <input
            checked={category.id === value}
            className="absolute inset-0 size-full opacity-0"
            data-testid={`tx-category-select-option-${category.id}`}
            name={name}
            onChange={() => onChange(category.id)}
            type="radio"
            value={category.id}
          />
          <DomainIcon className="h-5 w-5 shrink-0" name={category.icon} />
          <span className="line-clamp-2 max-w-full break-words">
            {category.name}
          </span>
        </label>
      ))}
      {isCollapsed ? (
        <button
          className={BOX_CLASS}
          data-testid="tx-category-more-btn"
          onClick={() => setExpanded(true)}
          type="button"
        >
          <LayoutGrid aria-hidden="true" className="h-5 w-5 shrink-0" />
          Semua
        </button>
      ) : null}
    </div>
  );
}
