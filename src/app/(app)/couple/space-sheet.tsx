"use client";

import { FileDown, LogOut } from "lucide-react";
import { useState } from "react";
import { apiFetch } from "@/components/uangku/api";
import { Notice } from "@/components/uangku/controls";
import { PersonLine } from "@/components/uangku/person-line";
import { Sheet } from "@/components/uangku/sheet";
import { useUangkuShell } from "@/components/uangku/shell-context";
import type { CoupleSpaceDetail } from "@/components/uangku/types";
import { useAction } from "@/components/uangku/use-action";
import { formatDateID } from "@/lib/dates";

/** Pengaturan ruang: anggota, ekspor laporan, dan akhiri ruang. */
export function SpaceSheet({
  onClose,
  onExport,
  space,
}: {
  onClose: () => void;
  onExport: () => void;
  space: CoupleSpaceDetail;
}) {
  const { user } = useUangkuShell();
  const [ending, setEnding] = useState(false);
  if (ending) {
    return <EndSpaceSheet onBack={() => setEnding(false)} onClose={onClose} />;
  }
  return (
    <Sheet
      onClose={onClose}
      open
      size="sm"
      testId="couple-space-sheet"
      title={<span className="wrap-anywhere">{space.name}</span>}
    >
      <div className="grid gap-4">
        <div>
          {space.members.map((member) => (
            <PersonLine
              image={member.user.image}
              key={member.userId}
              name={`${member.user.name}${member.userId === user?.id ? " (kamu)" : ""}`}
              note={`${member.role === "OWNER" ? "Membuat ruang" : "Bergabung"} ${formatDateID(member.joinedAt)}`}
            />
          ))}
        </div>
        <p className="text-soft flex flex-wrap justify-between gap-x-4">
          Kode undangan
          <span
            className="text-cream font-bold tracking-wider select-all"
            data-testid="couple-space-code"
          >
            {space.inviteCode}
          </span>
        </p>
        <button
          className="btn"
          data-testid="couple-export-btn"
          onClick={onExport}
          type="button"
        >
          <FileDown aria-hidden="true" className="h-4.5 w-4.5" />
          Unduh laporan berdua
        </button>
        <button
          className="btn btn-danger"
          data-testid="couple-unpair-open-btn"
          onClick={() => setEnding(true)}
          type="button"
        >
          <LogOut aria-hidden="true" className="h-4.5 w-4.5" />
          Akhiri Ruang Pasangan
        </button>
      </div>
    </Sheet>
  );
}

function EndSpaceSheet({
  onBack,
  onClose,
}: {
  onBack: () => void;
  onClose: () => void;
}) {
  const { setCoupleMode } = useUangkuShell();
  const { busy, error, run } = useAction();

  return (
    <Sheet
      footer={
        <div className="flex gap-3">
          <button
            className="btn flex-1"
            disabled={busy}
            onClick={onBack}
            type="button"
          >
            Batal
          </button>
          <button
            className="btn btn-danger flex-1"
            data-testid="couple-unpair-confirm-btn"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await apiFetch("/api/couple/leave", { method: "POST" });
                setCoupleMode(false);
              })
            }
            type="button"
          >
            Akhiri
          </button>
        </div>
      }
      locked={busy}
      onClose={onClose}
      open
      size="sm"
      testId="couple-unpair-modal"
      title="Akhiri Ruang Pasangan?"
    >
      <div className="text-soft grid gap-3">
        <p>
          Ruang ini hilang untuk kalian berdua dan tidak bisa dibuka lagi. Unduh
          laporannya dulu bila perlu.
        </p>
        <ul className="grid list-disc gap-2 pl-5">
          <li>Semua catatan dan saldo tetap ada di akun masing-masing.</li>
          <li>Dompet Bersama menjadi dompet pribadi milik pembuatnya.</li>
          <li>
            Hutang yang belum lunas tetap tercatat, tetapi masing-masing harus
            melunasinya sendiri.
          </li>
        </ul>
        {error ? <Notice>{error}</Notice> : null}
      </div>
    </Sheet>
  );
}
