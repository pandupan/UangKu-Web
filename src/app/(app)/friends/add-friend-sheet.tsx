"use client";

import { useState } from "react";
import { apiFetch } from "@/components/uangku/api";
import { Loading, Notice } from "@/components/uangku/controls";
import { useApi } from "@/components/uangku/data";
import { PersonLine } from "@/components/uangku/person-line";
import { InviteCodeForm } from "@/components/uangku/qr-code";
import { Sheet } from "@/components/uangku/sheet";
import type {
  FriendLookupResponse,
  FriendRelationStatus,
} from "@/components/uangku/types";
import { useAction } from "@/components/uangku/use-action";

const REQUEST_LABEL: Partial<Record<FriendRelationStatus, string>> = {
  NONE: "Kirim permintaan",
  PENDING_IN: "Terima permintaan",
};

const RELATION_NOTE: Partial<Record<FriendRelationStatus, string>> = {
  ACCEPTED: "Kalian sudah berteman.",
  PENDING_OUT: "Permintaan terkirim. Tunggu dia menerimanya.",
  SELF: "Ini kodemu sendiri. Minta kode temanmu, ya.",
};

export function AddFriendSheet({
  initialCode,
  onClose,
}: {
  /** Kode dari tautan undangan. Langsung dicari. */
  initialCode: string;
  onClose: () => void;
}) {
  const [code, setCode] = useState(initialCode);
  const {
    data: found,
    error: lookupError,
    isLoading,
    mutate,
  } = useApi<FriendLookupResponse>(
    code ? `/api/friends?lookup=${encodeURIComponent(code)}` : null,
    { revalidateOnFocus: false, shouldRetryOnError: false }
  );
  const { busy, error, run } = useAction();
  const requestLabel = found && REQUEST_LABEL[found.relation];

  return (
    <Sheet
      locked={busy}
      onClose={onClose}
      open
      testId="friends-add-sheet"
      title="Tambah teman"
    >
      <div className="grid grid-cols-1 gap-4">
        <InviteCodeForm
          busy={isLoading}
          error={lookupError?.message}
          initialCode={initialCode}
          label="Kode atau tautan dari temanmu"
          onSubmit={(next) => (next === code ? void mutate() : setCode(next))}
          param="add"
          primary={!requestLabel}
          submitLabel="Cari"
          submitOnScan
          testIdPrefix="friends"
        />
        {isLoading ? <Loading height={64} /> : null}
        {found && !lookupError ? (
          <div className="grid gap-3" data-testid="friends-lookup-preview">
            <PersonLine
              image={found.candidate.image}
              name={found.candidate.name}
              note={RELATION_NOTE[found.relation] ?? found.candidate.friendCode}
            />
            {requestLabel ? (
              <button
                className="btn btn-primary"
                data-testid="friends-send-request-btn"
                disabled={busy}
                onClick={() =>
                  void run(() =>
                    apiFetch("/api/friends/request", {
                      method: "POST",
                      body: JSON.stringify({ friendCode: code }),
                    })
                  )
                }
                type="button"
              >
                {requestLabel}
              </button>
            ) : null}
          </div>
        ) : null}
        {error ? <Notice>{error}</Notice> : null}
      </div>
    </Sheet>
  );
}
