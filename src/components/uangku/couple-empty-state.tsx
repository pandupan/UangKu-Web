"use client";

import { EyeOff, Users, Wallet } from "lucide-react";
import type { FormEvent } from "react";
import { useId, useState } from "react";
import { apiFetch } from "./api";
import { Notice } from "./controls";
import { InviteCodeForm } from "./qr-code";
import { Sheet } from "./sheet";
import { useUangkuShell } from "./shell-context";
import { CoupleHeartsSticker } from "./stickers";
import { useAction } from "./use-action";

const BENEFITS = [
  { icon: Users, text: "Bagi pengeluaran tanpa hitung manual" },
  { icon: Wallet, text: "Punya satu Dompet Bersama" },
  {
    icon: EyeOff,
    text: "Saldo dompet pribadimu tetap tidak terlihat, kecuali kamu bagikan",
  },
];

/** Perkenalan fitur berdua: buat ruang untuk mengundang, atau gabung dengan kode. */
export function CoupleEmptyState({
  initialInviteCode,
}: {
  /** Kode dari tautan undangan. Lembar gabung langsung terbuka. */
  initialInviteCode: string;
}) {
  const [open, setOpen] = useState<"create" | "join" | null>(
    initialInviteCode ? "join" : null
  );
  return (
    <div
      className="sticker-card bg-plum mx-auto grid max-w-xl justify-items-center gap-6 rounded-3xl px-5 py-8 md:px-10"
      data-testid="couple-empty-state"
    >
      <CoupleHeartsSticker className="h-28 w-36" />
      <h1 className="font-display text-cream text-center text-3xl font-semibold">
        Kelola uang berdua
      </h1>
      <ul className="grid gap-4">
        {BENEFITS.map(({ icon: Icon, text }) => (
          <li className="text-cream flex gap-3" key={text}>
            <Icon aria-hidden="true" className="text-kuning h-6 w-6 shrink-0" />
            {text}
          </li>
        ))}
      </ul>
      <div className="grid w-full gap-3">
        <button
          className="btn btn-primary"
          data-testid="couple-create-open-btn"
          onClick={() => setOpen("create")}
          type="button"
        >
          Undang pasangan
        </button>
        <button
          className="btn"
          data-testid="couple-join-open-btn"
          onClick={() => setOpen("join")}
          type="button"
        >
          Aku punya kode
        </button>
      </div>
      {open === "create" ? <CreateSheet onClose={() => setOpen(null)} /> : null}
      {open === "join" ? (
        <JoinSheet
          initialCode={initialInviteCode}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </div>
  );
}

/** Membuat atau bergabung juga menyalakan tampilan berdua yang mungkin pernah dimatikan. */
function useEnterSpace() {
  const { setCoupleMode } = useUangkuShell();
  const { busy, error, run } = useAction();
  return {
    busy,
    error,
    enter: (path: string, body: object) =>
      run(async () => {
        await apiFetch(path, { method: "POST", body: JSON.stringify(body) });
        setCoupleMode(true);
      }),
  };
}

function CreateSheet({ onClose }: { onClose: () => void }) {
  const nameId = useId();
  const [name, setName] = useState("Rumah Kita");
  const { busy, enter, error } = useEnterSpace();

  function submit(event: FormEvent) {
    event.preventDefault();
    void enter("/api/couple", { name });
  }

  return (
    <Sheet
      locked={busy}
      onClose={onClose}
      open
      size="sm"
      testId="couple-create-sheet"
      title="Undang pasangan"
    >
      <form className="grid gap-4" onSubmit={submit}>
        <div>
          <label className="field-label" htmlFor={nameId}>
            Nama ruang kalian
          </label>
          <input
            autoComplete="off"
            className="field"
            data-testid="couple-create-name-input"
            id={nameId}
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
            required
            type="text"
            value={name}
          />
          <p className="text-muted mt-1.5 text-sm">
            Namanya belum bisa diganti setelah ruang dibuat.
          </p>
        </div>
        {error ? <Notice>{error}</Notice> : null}
        <button
          className="btn btn-primary"
          data-testid="couple-create-submit-btn"
          disabled={busy}
          type="submit"
        >
          Buat dan dapatkan kode
        </button>
      </form>
    </Sheet>
  );
}

function JoinSheet({
  initialCode,
  onClose,
}: {
  initialCode: string;
  onClose: () => void;
}) {
  const { busy, enter, error } = useEnterSpace();
  return (
    <Sheet
      locked={busy}
      onClose={onClose}
      open
      size="sm"
      testId="couple-join-sheet"
      title={initialCode ? "Kamu diundang berdua" : "Gabung dengan kode"}
    >
      <InviteCodeForm
        busy={busy}
        error={error}
        initialCode={initialCode}
        label="Kode atau tautan dari pasanganmu"
        onSubmit={(inviteCode) =>
          void enter("/api/couple/join", { inviteCode })
        }
        param="join"
        submitLabel="Gabung"
        testIdPrefix="couple-join"
      />
    </Sheet>
  );
}
