"use client";

import { HeartHandshake, KeyRound, PlusCircle, ScanQrCode } from "lucide-react";
import { useEffect, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { apiFetch, dispatchUangkuRefresh } from "./api";
import { extractInviteCodeFromScan, QrScannerModal } from "./qr-code";
import { CoupleHeartsSticker } from "./stickers";

interface CoupleEmptyStateProps {
  initialInviteCode?: string;
  onSpaceReady: () => Promise<void>;
}

export function CoupleEmptyState({
  initialInviteCode = "",
  onSpaceReady,
}: CoupleEmptyStateProps) {
  const [spaceName, setSpaceName] = useState("");
  const [inviteCode, setInviteCode] = useState(initialInviteCode);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);

  useEffect(() => {
    if (initialInviteCode) {
      setInviteCode(initialInviteCode);
      setJoinError(null);
    }
  }, [initialInviteCode]);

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
      setJoinError("Masukkan kode undangan 6-8 karakter dari pasanganmu.");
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

  function handleScanDetected(rawValue: string) {
    const code = extractInviteCodeFromScan(rawValue, "join");
    if (!code) {
      setJoinError(
        "QR yang dipindai bukan undangan Ruang Pasangan UangKU yang valid."
      );
      return;
    }
    setJoinError(null);
    setInviteCode(code);
  }

  return (
    <div className="space-y-6" data-testid="couple-empty-state">
      {/* Intro Banner */}
      <div className="sticker-card-lg bg-plum-dots flex flex-col items-center justify-between gap-5 rounded-3xl p-7 text-center md:flex-row md:text-left">
        <div className="max-w-xl">
          <span className="bg-stripe-mint border-ink text-ink inline-flex items-center gap-1.5 rounded-full border-2 px-3 py-0.5 text-xs font-extrabold">
            <HeartHandshake aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Keuangan Bersama</span>
          </span>
          <h1 className="font-display mt-2.5 text-3xl font-bold text-white sm:text-4xl">
            Mulai Ruang Pasangan Kamu
          </h1>
          <p className="text-soft mt-2 text-sm leading-relaxed">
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
        <div className="sticker-card bg-card rounded-3xl p-6">
          <div className="flex items-center gap-3">
            <span className="sticker-card-sm bg-kuning text-ink flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl">
              <PlusCircle aria-hidden="true" className="h-6 w-6" />
            </span>
            <div>
              <h2 className="font-display text-cream text-xl font-bold">
                Buat Ruang Pasangan
              </h2>
              <p className="text-muted text-xs">
                Otomatis dapat kode undangan, QR, dan 1 Dompet Bersama.
              </p>
            </div>
          </div>

          <form className="mt-5 space-y-4" onSubmit={handleCreate}>
            <div>
              <label
                className="text-cream mb-1.5 block text-xs font-bold"
                htmlFor="couple-space-name"
              >
                Nama Ruang Pasangan
              </label>
              <input
                className="border-ink bg-cream text-ink placeholder:text-ink-soft w-full rounded-xl border-2 px-3.5 py-2.5 text-base font-bold sm:text-sm"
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
              <div
                className="border-ink bg-bata text-ink rounded-xl border-2 px-3.5 py-2 text-xs font-bold"
                role="alert"
              >
                {createError}
              </div>
            ) : null}

            <button
              className="sticker-btn t-btn bg-kuning text-ink flex min-h-11 w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-extrabold"
              data-testid="couple-create-submit-btn"
              disabled={creating}
              type="submit"
            >
              {creating ? <Spinner size={14} /> : null}
              <span>Buat Ruang Pasangan</span>
            </button>
          </form>
        </div>

        {/* Join Couple Space */}
        <div className="sticker-card bg-topo-navy rounded-3xl p-6">
          <div className="flex items-center gap-3">
            <span className="sticker-card-sm bg-mint text-ink flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl">
              <KeyRound aria-hidden="true" className="h-6 w-6" />
            </span>
            <div>
              <h2 className="font-display text-cream text-xl font-bold">
                Gabung Pakai Kode atau QR
              </h2>
              <p className="text-soft text-xs">
                Punya kode atau gambar QR dari pasanganmu? Langsung terhubung di
                sini.
              </p>
            </div>
          </div>

          <form className="mt-5 space-y-4" onSubmit={handleJoin}>
            <div>
              <label
                className="text-cream mb-1.5 block text-xs font-bold"
                htmlFor="couple-invite-code"
              >
                Kode Undangan (6-8 Karakter)
              </label>
              <input
                className="border-ink bg-cream text-ink placeholder:text-ink-soft w-full rounded-xl border-2 px-3.5 py-2.5 text-base font-bold tracking-widest uppercase tabular-nums placeholder:font-sans placeholder:tracking-normal sm:text-sm"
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
              <div
                className="border-ink bg-bata text-ink rounded-xl border-2 px-3.5 py-2 text-xs font-bold"
                role="alert"
              >
                {joinError}
              </div>
            ) : null}

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                className="sticker-btn t-btn bg-mint text-ink flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-extrabold"
                data-testid="couple-join-submit-btn"
                disabled={joining}
                type="submit"
              >
                {joining ? <Spinner size={14} /> : null}
                <span>Gabung Ruang Pasangan</span>
              </button>
              <button
                className="sticker-btn t-btn text-ink inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-white px-4 py-3 text-xs font-extrabold"
                data-testid="couple-scan-qr-btn"
                onClick={() => setScannerOpen(true)}
                type="button"
              >
                <ScanQrCode aria-hidden="true" className="h-4 w-4 shrink-0" />
                <span>Scan QR Undangan</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      <QrScannerModal
        onClose={() => setScannerOpen(false)}
        onDetected={handleScanDetected}
        open={scannerOpen}
        title="Scan QR Undangan Pasangan"
      />
    </div>
  );
}
