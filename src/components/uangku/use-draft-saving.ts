"use client";

import type { UangkuRefreshDetail } from "./api";
import { dispatchUangkuRefresh } from "./api";
import type { Drafts } from "./drafts";
import {
  countDrafts,
  findDraftProblem,
  saveDrafts,
  withoutSaved,
} from "./drafts";
import type { FormContext } from "./transaction-form";
import { useAction } from "./use-action";

/** Menyimpan semua draf lalu menutup lembarnya. Bila gagal di tengah, yang tersisa tinggal yang belum tersimpan. */
export function useDraftSaving({
  onClose,
  setDrafts,
  source,
}: {
  onClose: () => void;
  setDrafts: (drafts: Drafts) => void;
  source: UangkuRefreshDetail["source"];
}) {
  const { busy, error, run, setError } = useAction();

  async function save(drafts: Drafts, context: FormContext) {
    const problem = findDraftProblem(drafts, context);
    if (problem) {
      setError(problem);
      return;
    }
    await run(async () => {
      const saved = new Map<string, string>();
      try {
        const savedDates = await saveDrafts(drafts, context, saved);
        onClose();
        dispatchUangkuRefresh({
          savedCount: countDrafts(drafts),
          savedDates,
          source,
        });
      } catch (cause) {
        setDrafts(withoutSaved(drafts, saved));
        throw cause;
      }
    });
  }

  return { busy, error, save, setError };
}
