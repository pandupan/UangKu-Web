"use client";

import { HeartHandshake, KeyRound, PlusCircle } from "lucide-react";
import { useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { apiFetch, dispatchUangkuRefresh } from "./api";
import { CoupleHeartsSticker } from "./stickers";

interface CoupleEmptyStateProps {
  onSpaceReady: () => Promise<void>;
}

export function CoupleEmptyState({ onSpaceReady }: CoupleEmptyStateProps) {
  const [spaceName, setSpaceName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    setCreateError(null);
    const trimmed = spaceName.trim();
    if (!trimmed) {
      setCreateError("Nama Ruang Pasangan wajib diisi.");
      return;
    }

    setCreating(true);
    try {
      await apiFetch("/api/couple", {
        method: "POST",
        body: JSON.stringify({ name: trimmed }),
      });
      setSpaceName("");
      dispatchUangkuRefresh();
      await onSpaceReady();
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : "Gagal membuat Ruang Pasangan."
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleJoin(event: React.FormEvent) {
    event.preventDefault();
    setJoinError(null);
    const code = inviteCode.trim().toUpperCase();
    if (code.length < 6) {
      setJoinError("Masukkan kode undangan 6–8 karakter dari pasanganmu.");
      return;
    }

    setJoining(true);
    try {
      await apiFetch("/api/couple/join", {
        method: "POST",
        body: JSON.stringify({ inviteCode: code }),
      });
      setInviteCode("");
      dispatchUangkuRefresh();
      await onSpaceReady();
    } catch (err) {
      setJoinError(
        err instanceof Error
          ? err.message
          : "Gagal bergabung ke Ruang Pasangan."
      );
    } finally {
      setJoining(false);
    }
  }

  return (
    <div className="space-y-6" data-testid="couple-empty-state">
      {/* Intro Banner */}
      <div className="sticker-card-lg bg-plum-dots flex flex-col items-center justify-between gap-5 rounded-3xl p-7 text-center md:flex-row md:text-left">
        <div className="max-w-xl">
          <span className="bg-stripe-mint inline-flex items-center gap-1.5 rounded-full border-2 border-[#111111] px-3 py-0.5 text-xs font-extrabold text-[#111111]">
            <HeartHandshake className="h-3.5 w-3.5" />
            Keuangan Bersama Model Hybrid
          </span>
          <h1 className="font-display mt-2.5 text-3xl font-bold text-white sm:text-4xl">
            Mulai Ruang Pasangan Kamu
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#E3DDF0]">
            Dompet pribadi tetap privat kecuali kamu memilih{" "}
            <strong>Bagikan ke Pasangan</strong>. Kelola Dompet Bersama, catat
            Patungan 50/50 atau kustom tanpa hitung ganda, dan selesaikan dengan
            Konfirmasi Pelunasan dua arah.
          </p>
        </div>
        <CoupleHeartsSticker className="h-28 w-32 shrink-0" />
      </div>

      {/* Dual Action Sticker Cards */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {/* Create Couple Space */}
        <div className="sticker-card rounded-3xl bg-[#222226] p-6">
          <div className="flex items-center gap-3">
            <span className="sticker-card-sm flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FFD54F] text-[#111111]">
              <PlusCircle className="h-6 w-6" />
            </span>
            <div>
              <h2 className="font-display text-xl font-bold text-[#FAF8F4]">
                Buat Ruang Pasangan
              </h2>
              <p className="text-xs text-[#A8A4B3]">
                Otomatis dapat kode undangan 8 karakter + 1 Dompet Bersama.
              </p>
            </div>
          </div>

          <form className="mt-5 space-y-4" onSubmit={handleCreate}>
            <div>
              <label
                className="mb-1.5 block text-xs font-bold text-[#FAF8F4]"
                htmlFor="couple-space-name"
              >
                Nama Ruang Pasangan
              </label>
              <input
                className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-sm font-bold text-[#111111] placeholder:text-[#787484]"
                data-testid="couple-create-name-input"
                id="couple-space-name"
                onChange={(e) => setSpaceName(e.target.value)}
                placeholder="Mis. Rumah Kita, Andi & Sari"
                required
                type="text"
                value={spaceName}
              />
            </div>

            {createError ? (
              <div className="rounded-xl border-2 border-[#111111] bg-[#E85D26] px-3.5 py-2 text-xs font-bold text-[#111111]">
                {createError}
              </div>
            ) : null}

            <button
              className="sticker-btn flex w-full items-center justify-center gap-2 rounded-full bg-[#FFD54F] px-5 py-3 text-sm font-extrabold text-[#111111]"
              data-testid="couple-create-submit-btn"
              disabled={creating}
              type="submit"
            >
              {creating ? <Spinner size={14} /> : null}
              Buat Ruang Pasangan
            </button>
          </form>
        </div>

        {/* Join Couple Space */}
        <div className="sticker-card bg-topo-navy rounded-3xl p-6">
          <div className="flex items-center gap-3">
            <span className="sticker-card-sm flex h-11 w-11 items-center justify-center rounded-2xl bg-[#8AE8A8] text-[#111111]">
              <KeyRound className="h-6 w-6" />
            </span>
            <div>
              <h2 className="font-display text-xl font-bold text-[#FAF8F4]">
                Gabung Pakai Kode Undangan
              </h2>
              <p className="text-xs text-[#C8C3D6]">
                Punya kode dari pasanganmu? Masukkan untuk langsung terhubung.
              </p>
            </div>
          </div>

          <form className="mt-5 space-y-4" onSubmit={handleJoin}>
            <div>
              <label
                className="mb-1.5 block text-xs font-bold text-[#FAF8F4]"
                htmlFor="couple-invite-code"
              >
                Kode Undangan (6–8 Karakter)
              </label>
              <input
                className="font-mono-code w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-base font-bold tracking-widest text-[#111111] uppercase placeholder:font-sans placeholder:tracking-normal placeholder:text-[#787484]"
                data-testid="couple-join-code-input"
                id="couple-invite-code"
                maxLength={8}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="Contoh: ABCD2345"
                required
                type="text"
                value={inviteCode}
              />
            </div>

            {joinError ? (
              <div className="rounded-xl border-2 border-[#111111] bg-[#E85D26] px-3.5 py-2 text-xs font-bold text-[#111111]">
                {joinError}
              </div>
            ) : null}

            <button
              className="sticker-btn flex w-full items-center justify-center gap-2 rounded-full bg-[#8AE8A8] px-5 py-3 text-sm font-extrabold text-[#111111]"
              data-testid="couple-join-submit-btn"
              disabled={joining}
              type="submit"
            >
              {joining ? <Spinner size={14} /> : null}
              Gabung Ruang Pasangan
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
