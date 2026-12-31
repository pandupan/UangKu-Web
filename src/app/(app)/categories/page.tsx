"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import type { CategoryKind } from "@/components/uangku/category-form";
import { CategoryForm, KIND_OPTIONS } from "@/components/uangku/category-form";
import { ChipGroup, EmptyState, Loading } from "@/components/uangku/controls";
import { PageHeader } from "@/components/uangku/layout-parts";
import { useUangkuShell } from "@/components/uangku/shell-context";
import { DomainIcon } from "@/components/uangku/stickers";
import type { CategoryItem } from "@/components/uangku/types";

export default function CategoriesPage() {
  const { categories, user } = useUangkuShell();
  const [kind, setKind] = useState<CategoryKind>("EXPENSE");
  const [sheet, setSheet] = useState<{ category?: CategoryItem } | null>(null);
  const shown = categories.filter((category) => category.kind === kind);

  return (
    <div className="grid grid-cols-1 gap-5" data-testid="categories-page">
      <PageHeader
        actions={
          <button
            className="btn btn-primary px-3.5"
            data-testid="categories-add-btn"
            disabled={!user}
            onClick={() => setSheet({})}
            type="button"
          >
            <Plus aria-hidden="true" className="h-5 w-5" />
            Tambah
          </button>
        }
        backHref="/wallets"
        title="Kategori"
      />
      <div className="md:max-w-sm">
        <ChipGroup
          fill
          label="Jenis kategori"
          onChange={setKind}
          options={KIND_OPTIONS}
          value={kind}
        />
      </div>
      {user ? null : <Loading />}
      {user && shown.length === 0 ? (
        <EmptyState title="Belum ada kategori">
          Tambah satu supaya catatanmu lebih rapi.
        </EmptyState>
      ) : null}
      <ul className="grid grid-cols-1 gap-x-6 gap-y-1 md:grid-cols-2 lg:grid-cols-3">
        {shown.map((category) => (
          <li key={category.id}>
            <button
              className="hover:bg-card flex min-h-14 w-full items-center gap-3.5 rounded-2xl py-1.5 text-left"
              data-testid={`category-row-${category.id}`}
              onClick={() => setSheet({ category })}
              type="button"
            >
              <span
                aria-hidden="true"
                className="text-ink flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px]"
                style={{ backgroundColor: category.color }}
              >
                <DomainIcon className="h-5 w-5" name={category.icon} />
              </span>
              <span className="text-cream min-w-0 font-bold break-words">
                {category.name}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {sheet ? (
        <CategoryForm
          category={sheet.category}
          defaultKind={kind}
          onClose={() => setSheet(null)}
          onSaved={(savedKind) => {
            setKind(savedKind);
            setSheet(null);
          }}
        />
      ) : null}
    </div>
  );
}
