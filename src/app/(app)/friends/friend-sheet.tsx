"use client";

import { UserMinus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { apiFetch } from "@/components/uangku/api";
import { Notice } from "@/components/uangku/controls";
import { DebtList } from "@/components/uangku/debt-list";
import { Sheet } from "@/components/uangku/sheet";
import { useUangkuShell } from "@/components/uangku/shell-context";
import { useAction } from "@/components/uangku/use-action";
import { UserAvatar } from "@/components/uangku/user-avatar";
import type { Person } from "./people";
import { describeBalance, rupiah, sumDebts } from "./people";

/** Semua urusan dengan satu teman: hutang piutang, catat baru, dan hapus. */
export function FriendSheet({
  onClose,
  person,
}: {
  onClose: () => void;
  person: Person;
}) {
  const { activeCoupleSpace, openTransactionModal } = useUangkuShell();
  const [removing, setRemoving] = useState(false);
  const { busy, error, run } = useAction();
  const { debts, friendshipId } = person;
  const owedToMe = sumDebts(debts, "RECEIVABLE");
  const owedByMe = sumDebts(debts, "DEBT");

  function record(type: "DEBT" | "RECEIVABLE") {
    onClose();
    openTransactionModal({
      type,
      counterpartyName: person.name,
      counterpartyUserId: person.id,
    });
  }

  async function remove() {
    const removed = await run(() =>
      apiFetch(`/api/friends/${friendshipId}`, { method: "DELETE" })
    );
    if (removed) {
      onClose();
    }
  }

  if (removing) {
    return (
      <Sheet
        footer={
          <div className="flex gap-3">
            <button
              className="btn flex-1"
              disabled={busy}
              onClick={() => setRemoving(false)}
              type="button"
            >
              Batal
            </button>
            <button
              className="btn btn-danger flex-1"
              data-testid="friends-remove-confirm-btn"
              disabled={busy}
              onClick={() => void remove()}
              type="button"
            >
              Hapus
            </button>
          </div>
        }
        locked={busy}
        onClose={onClose}
        open
        size="sm"
        testId="friends-remove-sheet"
        title="Hapus teman ini?"
      >
        <p className="text-soft wrap-anywhere">
          {person.name} hilang dari daftar temanmu, dan kamu hilang dari
          daftarnya. Catatan hutang yang sudah ada tetap tersimpan.
        </p>
        {error ? <Notice>{error}</Notice> : null}
      </Sheet>
    );
  }

  return (
    <Sheet
      footer={
        friendshipId ? (
          <div className="grid grid-cols-2 gap-3">
            <button
              className="btn px-2 leading-tight"
              data-testid="friends-record-debt-btn"
              onClick={() => record("RECEIVABLE")}
              type="button"
            >
              Dia pinjam uangku
            </button>
            <button
              className="btn px-2 leading-tight"
              data-testid="friends-record-owe-btn"
              onClick={() => record("DEBT")}
              type="button"
            >
              Aku pinjam uangnya
            </button>
          </div>
        ) : null
      }
      onClose={onClose}
      open
      testId="friend-sheet"
      title={<span className="wrap-anywhere">{person.name}</span>}
    >
      <div className="grid grid-cols-1 gap-4">
        <div className="flex items-center gap-3">
          <UserAvatar image={person.image} name={person.name} />
          <p className="min-w-0 flex-1">
            <span className="block text-[15px] font-bold">
              {describeBalance(debts)}
            </span>
            <span className="text-muted block text-sm">
              {person.code
                ? `Kode ${person.code}`
                : "Kalian sudah tidak berteman"}
            </span>
          </p>
          {friendshipId ? (
            <button
              aria-label={`Hapus ${person.name} dari teman`}
              className="icon-btn text-coral"
              data-testid="friends-remove-btn"
              onClick={() => setRemoving(true)}
              type="button"
            >
              <UserMinus aria-hidden="true" className="h-5 w-5" />
            </button>
          ) : null}
        </div>
        {owedToMe > 0 && owedByMe > 0 ? (
          <p className="text-soft">
            Dia berhutang {rupiah(owedToMe)}, kamu berhutang {rupiah(owedByMe)}.
          </p>
        ) : null}
        <DebtList debts={debts} onLeave={onClose} />
        {activeCoupleSpace?.partnerId === person.id ? (
          <p className="text-soft">
            Hutang kalian yang baru tercatat di{" "}
            <Link className="text-kuning font-bold" href="/couple">
              Berdua
            </Link>
            .
          </p>
        ) : null}
      </div>
    </Sheet>
  );
}
