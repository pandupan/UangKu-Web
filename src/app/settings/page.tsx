"use client";

import {
  Camera,
  CheckCircle2,
  HeartHandshake,
  LogOut,
  Mail,
  User,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  apiFetch,
  dispatchUangkuRefresh,
  getFileUrlFromKey,
  uploadImageFile,
} from "@/components/uangku/api";
import { AppShell, useUangkuShell } from "@/components/uangku/app-shell";
import type { UserSummary } from "@/components/uangku/types";
import { Avatar } from "@/components/ui/avatar";
import { Spinner } from "@/components/ui/spinner";
import { signOut } from "@/lib/auth-client";

function SettingsContent() {
  const router = useRouter();
  const { user, activeCoupleSpace, refreshShellMeta } = useUangkuShell();

  const [name, setName] = useState("");
  const [avatarKey, setAvatarKey] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setAvatarKey(user.image ?? null);
    }
  }, [user]);

  async function handleAvatarUpload(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    setError(null);
    setMessage(null);
    setUploadingAvatar(true);
    try {
      const uploaded = await uploadImageFile(file, "avatar");
      await apiFetch<{ user: UserSummary }>("/api/profile", {
        method: "PATCH",
        body: JSON.stringify({ image: uploaded.key }),
      });
      setAvatarKey(uploaded.key);
      await refreshShellMeta();
      dispatchUangkuRefresh();
      setMessage("Foto profil berhasil diperbarui.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal mengunggah foto profil."
      );
    } finally {
      setUploadingAvatar(false);
      event.target.value = "";
    }
  }

  async function handleProfileSave(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setMessage(null);

    const trimmed = name.trim();
    if (!trimmed) {
      setError("Nama lengkap tidak boleh kosong.");
      return;
    }

    setSaving(true);
    try {
      await apiFetch<{ user: UserSummary }>("/api/profile", {
        method: "PATCH",
        body: JSON.stringify({ name: trimmed }),
      });
      await refreshShellMeta();
      dispatchUangkuRefresh();
      setMessage("Profil kamu berhasil disimpan.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memperbarui profil."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await signOut();
      router.replace("/login");
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6" data-testid="settings-page">
      <div>
        <p className="text-xs font-bold tracking-wider text-[#FFD54F] uppercase">
          Akun & Profil
        </p>
        <h1 className="font-display text-3xl font-bold text-[#FAF8F4]">
          Pengaturan
        </h1>
      </div>

      {/* Profile Card */}
      <div className="sticker-card overflow-hidden rounded-3xl bg-[#222226]">
        <div className="bg-plum-dots flex flex-wrap items-center gap-4 border-b-[2.5px] border-[#111111] p-6">
          <div className="relative rounded-full border-[3px] border-[#111111] bg-[#FFD54F] p-1 shadow-[3px_3px_0_#111111]">
            <Avatar
              name={name || user?.name || "Pengguna"}
              size={40}
              src={avatarKey ? getFileUrlFromKey(avatarKey) : undefined}
            />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-display truncate text-2xl font-bold text-white">
              {user?.name ?? "Pengguna"}
            </h2>
            <p className="truncate text-xs text-[#D0CCDC]">{user?.email}</p>
          </div>
          <label className="sticker-btn inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-extrabold text-[#111111]">
            {uploadingAvatar ? (
              <Spinner size={13} />
            ) : (
              <Camera className="h-3.5 w-3.5" />
            )}
            <span>{uploadingAvatar ? "Mengunggah..." : "Ganti Foto"}</span>
            <input
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="sr-only"
              data-testid="settings-avatar-input"
              disabled={uploadingAvatar}
              onChange={handleAvatarUpload}
              type="file"
            />
          </label>
        </div>

        <form className="space-y-4 p-6" onSubmit={handleProfileSave}>
          <div>
            <label
              className="mb-1.5 block text-xs font-bold text-[#FAF8F4]"
              htmlFor="settings-name"
            >
              Nama Lengkap
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#524E5E]" />
              <input
                className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] py-2.5 pr-3.5 pl-10 text-sm font-bold text-[#111111]"
                data-testid="settings-name-input"
                id="settings-name"
                onChange={(e) => setName(e.target.value)}
                required
                type="text"
                value={name}
              />
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-bold text-[#A8A4B3]">
              Alamat Email
            </span>
            <div className="flex items-center gap-2.5 rounded-xl border-2 border-[#111111] bg-[#161618] px-3.5 py-2.5 text-sm font-semibold text-[#A8A4B3]">
              <Mail className="h-4 w-4 shrink-0" />
              <span>{user?.email ?? "-"}</span>
            </div>
          </div>

          {message ? (
            <div
              className="flex items-center gap-2 rounded-xl border-2 border-[#111111] bg-[#8AE8A8] px-3.5 py-2.5 text-xs font-bold text-[#111111]"
              data-testid="settings-success"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{message}</span>
            </div>
          ) : null}

          {error ? (
            <div
              className="rounded-xl border-2 border-[#111111] bg-[#E85D26] px-3.5 py-2.5 text-xs font-bold text-[#111111]"
              data-testid="settings-error"
            >
              {error}
            </div>
          ) : null}

          <div className="flex justify-end">
            <button
              className="sticker-btn inline-flex items-center gap-2 rounded-full bg-[#FFD54F] px-6 py-2.5 text-sm font-extrabold text-[#111111]"
              data-testid="settings-save-btn"
              disabled={saving}
              type="submit"
            >
              {saving ? <Spinner size={14} /> : null}
              Simpan Profil
            </button>
          </div>
        </form>
      </div>

      {/* Couple Space Quick Card */}
      <div className="sticker-card bg-topo-navy flex flex-wrap items-center justify-between gap-4 rounded-3xl p-5">
        <div className="flex items-center gap-3">
          <span className="sticker-card-sm flex h-11 w-11 items-center justify-center rounded-2xl bg-[#A78BFA] text-[#111111]">
            <HeartHandshake className="h-5 w-5" />
          </span>
          <div>
            <h3 className="font-display text-lg font-bold text-[#FAF8F4]">
              Status Ruang Pasangan
            </h3>
            <p className="text-xs text-[#C8C3D6]">
              {activeCoupleSpace
                ? `Terhubung di "${activeCoupleSpace.name}"${activeCoupleSpace.partnerName ? ` bersama ${activeCoupleSpace.partnerName}` : " (menunggu pasangan bergabung)"}`
                : "Belum terhubung ke Ruang Pasangan."}
            </p>
          </div>
        </div>
        <Link
          className="sticker-btn rounded-full bg-white px-4 py-2 text-xs font-extrabold text-[#111111]"
          href="/couple"
        >
          Kelola Ruang
        </Link>
      </div>

      {/* Sign Out Card */}
      <div className="sticker-card flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-[#222226] p-5">
        <div>
          <h3 className="font-display text-lg font-bold text-[#FAF8F4]">
            Keluar dari Akun
          </h3>
          <p className="text-xs text-[#A8A4B3]">
            Mengakhiri sesi masuk kamu pada perangkat ini.
          </p>
        </div>
        <button
          className="sticker-btn inline-flex items-center gap-2 rounded-full bg-[#E85D26] px-5 py-2.5 text-xs font-extrabold text-[#111111]"
          data-testid="settings-logout-btn"
          disabled={loggingOut}
          onClick={() => void handleLogout()}
          type="button"
        >
          {loggingOut ? <Spinner size={13} /> : <LogOut className="h-4 w-4" />}
          Keluar
        </button>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <AppShell>
      <SettingsContent />
    </AppShell>
  );
}
