"use client";

import { ChevronRight, UserPlus } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { apiFetch } from "@/components/uangku/api";
import { EmptyState, Loading, Notice } from "@/components/uangku/controls";
import { useApi } from "@/components/uangku/data";
import { DebtList, isWaitingForMe } from "@/components/uangku/debt-list";
import { PageHeader, Panel } from "@/components/uangku/layout-parts";
import { PersonLine } from "@/components/uangku/person-line";
import {
  extractInviteCodeFromScan,
  InviteCard,
} from "@/components/uangku/qr-code";
import type { FriendsResponse } from "@/components/uangku/types";
import { useAction } from "@/components/uangku/use-action";
import { formatIDR } from "@/lib/accounting";
import { AddFriendSheet } from "./add-friend-sheet";
import { FriendSheet } from "./friend-sheet";
import { describeBalance, listPeople, sumDebts } from "./people";

function FriendsContent() {
  const invitedBy = extractInviteCodeFromScan(
    useSearchParams().get("add") ?? "",
    "add"
  );
  const { data, error, mutate } = useApi<FriendsResponse>("/api/friends");
  const [adding, setAdding] = useState(invitedBy !== "");
  const [openId, setOpenId] = useState<string | null>(null);

  const people = data ? listPeople(data) : [];
  const openPerson = people.find((person) => person.id === openId);

  return (
    <div className="grid gap-5" data-testid="friends-page">
      <PageHeader
        actions={
          <button
            className="btn btn-primary"
            data-testid="friends-add-btn"
            onClick={() => setAdding(true)}
            type="button"
          >
            <UserPlus aria-hidden="true" className="h-5 w-5" />
            Tambah
          </button>
        }
        title="Teman"
      />
      {error ? (
        <Notice
          action={
            <button className="btn" onClick={() => void mutate()} type="button">
              Muat ulang
            </button>
          }
        >
          {error.message}
        </Notice>
      ) : null}
      {data ? (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="grid grid-cols-1 gap-5">
            <Attention data={data} />
            <Panel
              testId="friends-list"
              title={
                data.friends.length > 0
                  ? `${data.friends.length} teman`
                  : undefined
              }
            >
              <DebtTotals data={data} />
              {people.length === 0 ? (
                <EmptyState title="Belum ada teman">
                  Hutang piutang dengan teman tercatat di dua akun sekaligus.
                  Tambah lewat kodenya, atau bagikan kodemu.
                </EmptyState>
              ) : (
                people.map((person) => (
                  <button
                    className="hover:bg-raised block w-full rounded-2xl"
                    data-testid={`friend-card-${person.id}`}
                    key={person.id}
                    onClick={() => setOpenId(person.id)}
                    type="button"
                  >
                    <PersonLine
                      image={person.image}
                      name={person.name}
                      note={
                        <span
                          className={
                            person.debts.length > 0 ? "text-kuning" : ""
                          }
                        >
                          {describeBalance(person.debts)}
                        </span>
                      }
                    >
                      <ChevronRight
                        aria-hidden="true"
                        className="text-muted h-5 w-5"
                      />
                    </PersonLine>
                  </button>
                ))
              )}
            </Panel>
          </div>
          <div className="grid grid-cols-1 gap-5">
            <Panel title="Kode kamu">
              <InviteCard
                code={data.myFriendCode}
                path={data.myInvitePath}
                shareText={`Tambahkan aku sebagai teman di UangKU. Kodeku ${data.myFriendCode}.`}
                testIdPrefix="friends"
              />
            </Panel>
            <SentRequests data={data} />
          </div>
        </div>
      ) : null}
      {data || error ? null : <Loading height={360} />}

      {adding ? (
        <AddFriendSheet
          initialCode={invitedBy}
          onClose={() => {
            setAdding(false);
            // Tanpa kode di alamat, memuat ulang halaman tidak membuka lembar ini lagi.
            window.history.replaceState(null, "", "/friends");
          }}
        />
      ) : null}
      {openPerson ? (
        <FriendSheet onClose={() => setOpenId(null)} person={openPerson} />
      ) : null}
    </div>
  );
}

/** Permintaan teman dan pelunasan yang menunggu jawaban pengguna ini. */
function Attention({ data }: { data: FriendsResponse }) {
  const { busy, error, run } = useAction();
  const toCheck = (data.unsettledDebts ?? []).filter(isWaitingForMe);
  if (data.incomingRequests.length + toCheck.length === 0) {
    return error ? <Notice>{error}</Notice> : null;
  }

  function answer(friendshipId: string, action: "ACCEPT" | "REJECT") {
    return run(() =>
      apiFetch(`/api/friends/${friendshipId}`, {
        method: "PATCH",
        body: JSON.stringify({ action }),
      })
    );
  }

  return (
    <Panel
      className="bg-plum"
      testId="friends-attention"
      title="Perlu kamu cek"
    >
      {data.incomingRequests.map(({ friendshipId, user }) => (
        <PersonLine
          image={user.image}
          key={friendshipId}
          name={user.name}
          note="Ingin berteman denganmu"
          testId={`friends-incoming-${friendshipId}`}
        >
          <span className="ml-auto flex gap-2">
            <button
              className="btn min-h-11 px-4"
              data-testid="friends-reject-btn"
              disabled={busy}
              onClick={() => void answer(friendshipId, "REJECT")}
              type="button"
            >
              Tolak<span className="sr-only"> {user.name}</span>
            </button>
            <button
              className="btn btn-mint min-h-11 px-4"
              data-testid="friends-accept-btn"
              disabled={busy}
              onClick={() => void answer(friendshipId, "ACCEPT")}
              type="button"
            >
              Terima<span className="sr-only"> {user.name}</span>
            </button>
          </span>
        </PersonLine>
      ))}
      <DebtList debts={toCheck} />
      {error ? <Notice>{error}</Notice> : null}
    </Panel>
  );
}

function DebtTotals({ data }: { data: FriendsResponse }) {
  const debts = data.unsettledDebts ?? [];
  if (debts.length === 0) {
    return null;
  }
  const totals = [
    ["Uangmu di teman", sumDebts(debts, "RECEIVABLE")],
    ["Hutangmu ke teman", sumDebts(debts, "DEBT")],
  ] as const;
  return (
    <dl
      className="border-line mb-3 flex flex-wrap gap-x-8 gap-y-3 border-b pb-4"
      data-testid="friends-totals"
    >
      {totals.map(([label, amount]) => (
        <div key={label}>
          <dt className="text-soft text-sm">{label}</dt>
          <dd className="font-display text-2xl font-semibold tabular-nums">
            {formatIDR(amount)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function SentRequests({ data }: { data: FriendsResponse }) {
  const { busy, error, run } = useAction();
  if (data.outgoingRequests.length === 0) {
    return error ? <Notice>{error}</Notice> : null;
  }
  return (
    <Panel testId="friends-sent" title="Menunggu diterima">
      {data.outgoingRequests.map(({ friendshipId, user }) => (
        <PersonLine
          image={user.image}
          key={friendshipId}
          name={user.name}
          note={user.friendCode}
          testId={`friends-outgoing-${friendshipId}`}
        >
          <button
            className="btn ml-auto min-h-11 px-4"
            data-testid="friends-cancel-btn"
            disabled={busy}
            onClick={() =>
              void run(() =>
                apiFetch(`/api/friends/${friendshipId}`, { method: "DELETE" })
              )
            }
            type="button"
          >
            Batalkan<span className="sr-only"> permintaan ke {user.name}</span>
          </button>
        </PersonLine>
      ))}
      {error ? <Notice>{error}</Notice> : null}
    </Panel>
  );
}

export default function FriendsPage() {
  return (
    <Suspense
      fallback={
        <div className="grid gap-5">
          <PageHeader title="Teman" />
          <Loading height={360} />
        </div>
      }
    >
      <FriendsContent />
    </Suspense>
  );
}
