"use client";

import {
  Camera,
  CheckCircle2,
  Download,
  HeartHandshake,
  Link2,
  LogOut,
  Mail,
  MailCheck,
  Send,
  ShieldAlert,
  User,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  apiFetch,
  dispatchUangkuRefresh,
  getCurrentMonthKey,
  getFileUrlFromKey,
  uploadImageFile,
} from "@/components/uangku/api";
import { AppShell, useUangkuShell } from "@/components/uangku/app-shell";
import { ExportModal } from "@/components/uangku/export-modal";
import type {
  ProfileResponse,
  RecapResponse,
  UserSummary,
} from "@/components/uangku/types";
import { Avatar } from "@/components/ui/avatar";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { formatIDR } from "@/lib/accounting";
import { authClient, signOut } from "@/lib/auth-client";

function GoogleLogoMark() {
  return (
    <svg aria-hidden="true" className="h-4 w-4 shrink-0" viewBox="0 0 24 24">
      <path
        d="M21.8 12.23c0-.72-.06-1.42-.19-2.09H12v3.96h5.5a4.7 4.7 0 0 1-2.04 3.09v2.57h3.3c1.93-1.78 3.04-4.4 3.04-7.53Z"
        fill="#4285F4"
      />
      <path
        d="M12 22c2.76 0 5.08-.91 6.77-2.47l-3.3-2.57c-.92.61-2.09.98-3.47.98-2.67 0-4.93-1.8-5.74-4.22H2.85v2.65A10 10 0 0 0 12 22Z"
        fill="#34A853"
      />
      <path
        d="M6.26 13.72A6.01 6.01 0 0 1 5.95 12c0-.6.11-1.18.31-1.72V7.63H2.85A10 10 0 0 0 2 12c0 1.61.39 3.14 1.07 4.49l3.19-2.77Z"
        fill="#FBBC05"
      />
      <path
        d="M12 6.06c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.07 3.01 14.76 2 12 2a10 10 0 0 0-9.15 5.63l3.41 2.65C7.07 7.86 9.33 6.06 12 6.06Z"
        fill="#EA4335"
      />
    </svg>
  );
}

function GoogleLinkingCard({
  isGoogleLinked,
  linkingGoogle,
  onLinkGoogle,
}: {
  isGoogleLinked: boolean;
  linkingGoogle: boolean;
  onLinkGoogle: () => void;
}) {
  return (
    <section
      className="sticker-card rounded-3xl bg-[#222226] p-5"
      data-testid="settings-google-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="sticker-card-sm flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white">
            <GoogleLogoMark />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-bold text-[#FAF8F4]">
                Akun Terhubung
              </h2>
              {isGoogleLinked ? (
                <span
                  className="inline-flex items-center gap-1 rounded-full border-2 border-[#111111] bg-[#8AE8A8] px-2.5 py-0.5 text-[11px] font-extrabold text-[#111111]"
                  data-testid="settings-google-linked-badge"
                >
                  <CheckCircle2 aria-hidden="true" className="h-3 w-3" />
                  <span>Google Terhubung</span>
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full border-2 border-[#111111] bg-[#2E2D38] px-2.5 py-0.5 text-[11px] font-bold text-[#D0CCDC]">
                  Belum Terhubung
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-[#A8A4B3]">
              {isGoogleLinked
                ? "Kamu bisa masuk cepat menggunakan akun Google yang sudah tertaut."
                : "Hubungkan akun Google kamu agar bisa masuk satu klik tanpa perlu mengetik kata sandi."}
            </p>
          </div>
        </div>

        {isGoogleLinked ? null : (
          <button
            className="sticker-btn t-btn inline-flex min-h-10 items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-extrabold text-[#111111]"
            data-testid="settings-link-google-btn"
            disabled={linkingGoogle}
            onClick={onLinkGoogle}
            type="button"
          >
            {linkingGoogle ? (
              <Spinner size={13} />
            ) : (
              <Link2 aria-hidden="true" className="h-3.5 w-3.5" />
            )}
            <span>Hubungkan Akun Google</span>
          </button>
        )}
      </div>
    </section>
  );
}

function EmailRecapCard({
  weeklyRecap,
  monthlyRecap,
  savingRecapPref,
  sendingRecap,
  recapFeedback,
  recapError,
  onToggleWeekly,
  onToggleMonthly,
  onSendRecap,
}: {
  monthlyRecap: boolean;
  onSendRecap: (period: "weekly" | "monthly") => void;
  onToggleMonthly: (next: boolean) => void;
  onToggleWeekly: (next: boolean) => void;
  recapError: string | null;
  recapFeedback: {
    message: string;
    preview?: RecapResponse["preview"];
  } | null;
  savingRecapPref: boolean;
  sendingRecap: "weekly" | "monthly" | null;
  weeklyRecap: boolean;
}) {
  return (
    <section
      className="sticker-card space-y-4 rounded-3xl bg-[#222226] p-5"
      data-testid="settings-recap-card"
    >
      <div className="flex items-center gap-3">
        <span className="sticker-card-sm flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FFD54F] text-[#111111]">
          <MailCheck aria-hidden="true" className="h-5 w-5" />
        </span>
        <div>
          <h2 className="font-display text-lg font-bold text-[#FAF8F4]">
            Rekap Email Otomatis
          </h2>
          <p className="text-xs text-[#A8A4B3]">
            Terima ringkasan pemasukan, pengeluaran, dan kategori terbesar ke
            email kamu.
          </p>
        </div>
      </div>

      <div className="space-y-2.5">
        <div className="uangku-switch rounded-2xl border-2 border-[#111111] bg-[#161618] p-3.5">
          <Switch
            checked={weeklyRecap}
            data-testid="settings-weekly-recap-toggle"
            description="Kirim ringkasan transaksi 7 hari terakhir setiap akhir pekan"
            disabled={savingRecapPref}
            label="Rekap Mingguan"
            onChange={(e) => onToggleWeekly(e.target.checked)}
            placement="end"
          />
        </div>

        <div className="uangku-switch rounded-2xl border-2 border-[#111111] bg-[#161618] p-3.5">
          <Switch
            checked={monthlyRecap}
            data-testid="settings-monthly-recap-toggle"
            description="Kirim ringkasan arus kas bulanan setiap awal bulan"
            disabled={savingRecapPref}
            label="Rekap Bulanan"
            onChange={(e) => onToggleMonthly(e.target.checked)}
            placement="end"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2.5 pt-1">
        <button
          className="sticker-btn t-btn inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#FFD54F] px-4 py-2 text-xs font-extrabold text-[#111111]"
          data-testid="settings-send-weekly-recap-btn"
          disabled={sendingRecap !== null}
          onClick={() => onSendRecap("weekly")}
          type="button"
        >
          {sendingRecap === "weekly" ? (
            <Spinner size={13} />
          ) : (
            <Send aria-hidden="true" className="h-3.5 w-3.5" />
          )}
          <span>Kirim Rekap Mingguan Sekarang</span>
        </button>

        <button
          className="sticker-btn t-btn inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#8AE8A8] px-4 py-2 text-xs font-extrabold text-[#111111]"
          data-testid="settings-send-monthly-recap-btn"
          disabled={sendingRecap !== null}
          onClick={() => onSendRecap("monthly")}
          type="button"
        >
          {sendingRecap === "monthly" ? (
            <Spinner size={13} />
          ) : (
            <Send aria-hidden="true" className="h-3.5 w-3.5" />
          )}
          <span>Kirim Rekap Bulanan Sekarang</span>
        </button>
      </div>

      {recapFeedback ? (
        <div
          className="space-y-2 rounded-2xl border-2 border-[#111111] bg-[#161618] p-3.5"
          data-testid="settings-recap-feedback"
        >
          <p className="flex items-center gap-2 text-xs font-bold text-[#8AE8A8]">
            <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span>{recapFeedback.message}</span>
          </p>
          {recapFeedback.preview ? (
            <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
              <div className="rounded-xl border border-white/10 bg-[#222226] p-2">
                <span className="block text-[10px] text-[#A8A4B3]">
                  Pemasukan
                </span>
                <span className="font-bold text-[#8AE8A8] tabular-nums">
                  {formatIDR(recapFeedback.preview.totalIncome)}
                </span>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#222226] p-2">
                <span className="block text-[10px] text-[#A8A4B3]">
                  Pengeluaran
                </span>
                <span className="font-bold text-[#E85D26] tabular-nums">
                  {formatIDR(recapFeedback.preview.totalExpense)}
                </span>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#222226] p-2">
                <span className="block text-[10px] text-[#A8A4B3]">
                  Arus Bersih
                </span>
                <span className="font-bold text-[#FFD54F] tabular-nums">
                  {formatIDR(recapFeedback.preview.netCashflow)}
                </span>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {recapError ? (
        <div
          className="flex items-start gap-2 rounded-xl border-2 border-[#111111] bg-[#E85D26] px-3.5 py-2.5 text-xs font-bold text-[#111111]"
          role="alert"
        >
          <ShieldAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{recapError}</span>
        </div>
      ) : null}
    </section>
  );
}

function SettingsContent() {
  const router = useRouter();
  const {
    user,
    activeCoupleSpace,
    linkedProviders: shellProviders,
    refreshShellMeta,
  } = useUangkuShell();

  const [name, setName] = useState("");
  const [avatarKey, setAvatarKey] = useState<string | null>(null);
  const [emailVerified, setEmailVerified] = useState<boolean>(true);
  const [weeklyRecap, setWeeklyRecap] = useState<boolean>(true);
  const [monthlyRecap, setMonthlyRecap] = useState<boolean>(true);
  const [linkedProviders, setLinkedProviders] =
    useState<string[]>(shellProviders);

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sendingVerify, setSendingVerify] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);
  const [linkingGoogle, setLinkingGoogle] = useState(false);
  const [savingRecapPref, setSavingRecapPref] = useState(false);
  const [sendingRecap, setSendingRecap] = useState<"weekly" | "monthly" | null>(
    null
  );
  const [recapFeedback, setRecapFeedback] = useState<{
    message: string;
    preview?: RecapResponse["preview"];
  } | null>(null);
  const [recapError, setRecapError] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadProfileDetails = useCallback(async () => {
    try {
      const res = await apiFetch<ProfileResponse>("/api/profile");
      if (res.user) {
        setName(res.user.name);
        setAvatarKey(res.user.image ?? null);
        setEmailVerified(res.user.emailVerified ?? false);
        setWeeklyRecap(res.user.emailWeeklyRecap ?? true);
        setMonthlyRecap(res.user.emailMonthlyRecap ?? true);
      }
      setLinkedProviders(res.linkedProviders ?? []);
    } catch {
      // Fallback to shell user
    }
  }, []);

  useEffect(() => {
    void loadProfileDetails();
  }, [loadProfileDetails]);

  useEffect(() => {
    if (user && !name) {
      setName(user.name);
      setAvatarKey(user.image ?? null);
      if (typeof user.emailVerified === "boolean") {
        setEmailVerified(user.emailVerified);
      }
    }
  }, [user, name]);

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
      setMessage("Foto profil diperbarui.");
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
      setMessage("Profil kamu disimpan.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memperbarui profil."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleResendVerification() {
    if (!user?.email) {
      return;
    }
    setError(null);
    setVerifyMessage(null);
    setSendingVerify(true);
    try {
      const result = await authClient.sendVerificationEmail({
        email: user.email,
        callbackURL: "/dashboard",
      });
      if (result?.error) {
        setError(
          result.error.message ??
            "Gagal mengirim email verifikasi. Coba lagi nanti."
        );
      } else {
        setVerifyMessage(
          `Tautan verifikasi dikirim ke ${user.email}. Cek kotak masuk atau folder spam.`
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal mengirim email verifikasi. Coba lagi nanti."
      );
    } finally {
      setSendingVerify(false);
    }
  }

  async function handleLinkGoogle() {
    setError(null);
    setLinkingGoogle(true);
    try {
      const result = await authClient.linkSocial({
        provider: "google",
        callbackURL: "/settings",
      });
      if (result?.error) {
        setError(
          result.error.message ??
            "Gagal menghubungkan akun Google. Coba lagi nanti."
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal menghubungkan akun Google. Coba lagi nanti."
      );
    } finally {
      setLinkingGoogle(false);
    }
  }

  async function handleToggleRecap(
    field: "emailWeeklyRecap" | "emailMonthlyRecap",
    nextVal: boolean
  ) {
    setRecapError(null);
    if (field === "emailWeeklyRecap") {
      setWeeklyRecap(nextVal);
    } else {
      setMonthlyRecap(nextVal);
    }

    setSavingRecapPref(true);
    try {
      await apiFetch<ProfileResponse>("/api/profile", {
        method: "PATCH",
        body: JSON.stringify({ [field]: nextVal }),
      });
      await refreshShellMeta();
    } catch (err) {
      if (field === "emailWeeklyRecap") {
        setWeeklyRecap(!nextVal);
      } else {
        setMonthlyRecap(!nextVal);
      }
      setRecapError(
        err instanceof Error
          ? err.message
          : "Gagal menyimpan preferensi rekap email."
      );
    } finally {
      setSavingRecapPref(false);
    }
  }

  async function handleSendRecapNow(period: "weekly" | "monthly") {
    setRecapError(null);
    setRecapFeedback(null);
    setSendingRecap(period);
    try {
      const res = await apiFetch<RecapResponse>("/api/reports/send-recap", {
        method: "POST",
        body: JSON.stringify({ period }),
      });
      const label = period === "weekly" ? "mingguan" : "bulanan";
      if (res.sent) {
        setRecapFeedback({
          message: `Rekap ${label} dikirim ke ${user?.email ?? "email kamu"}.`,
          preview: res.preview,
        });
      } else {
        setRecapFeedback({
          message:
            res.error ??
            `Ringkasan rekap ${label} berhasil dihitung, tetapi pengiriman email belum tersedia untuk alamat ini.`,
          preview: res.preview,
        });
      }
    } catch (err) {
      setRecapError(
        err instanceof Error ? err.message : "Gagal mengirim rekap email."
      );
    } finally {
      setSendingRecap(null);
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

  const isGoogleLinked = linkedProviders.includes("google");

  return (
    <div className="mx-auto max-w-2xl space-y-6" data-testid="settings-page">
      <div>
        <p className="text-xs font-bold tracking-wider text-[#FFD54F] uppercase">
          Akun & Preferensi
        </p>
        <h1 className="font-display text-3xl font-bold text-[#FAF8F4]">
          Pengaturan
        </h1>
      </div>

      {/* Profile & Email Verification Card */}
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
          <label className="sticker-btn t-btn inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-extrabold text-[#111111]">
            {uploadingAvatar ? (
              <Spinner size={13} />
            ) : (
              <Camera aria-hidden="true" className="h-3.5 w-3.5" />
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
              <User
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#524E5E]"
              />
              <input
                className="w-full rounded-2xl border-[2.5px] border-[#111111] bg-[#FAF8F4] py-2.5 pr-3.5 pl-10 text-base font-bold text-[#111111] sm:text-sm"
                data-testid="settings-name-input"
                id="settings-name"
                onChange={(e) => setName(e.target.value)}
                required
                type="text"
                value={name}
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="block text-xs font-bold text-[#A8A4B3]">
                Alamat Email & Verifikasi
              </span>
              {emailVerified ? (
                <span
                  className="inline-flex items-center gap-1 rounded-full border-2 border-[#111111] bg-[#8AE8A8] px-2.5 py-0.5 text-[11px] font-extrabold text-[#111111]"
                  data-testid="settings-email-verified-badge"
                >
                  <CheckCircle2 aria-hidden="true" className="h-3 w-3" />
                  <span>Terverifikasi</span>
                </span>
              ) : (
                <span
                  className="inline-flex items-center rounded-full border-2 border-[#111111] bg-[#FFD54F] px-2.5 py-0.5 text-[11px] font-extrabold text-[#111111]"
                  data-testid="settings-email-unverified-badge"
                >
                  Belum Terverifikasi
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border-2 border-[#111111] bg-[#161618] px-3.5 py-2.5 text-sm font-semibold text-[#D0CCDC]">
              <div className="flex min-w-0 items-center gap-2.5">
                <Mail aria-hidden="true" className="h-4 w-4 shrink-0" />
                <span className="truncate">{user?.email ?? "-"}</span>
              </div>
              {emailVerified ? null : (
                <button
                  className="sticker-btn t-btn inline-flex min-h-8 items-center gap-1.5 rounded-full bg-[#FFD54F] px-3 py-1 text-xs font-extrabold text-[#111111]"
                  data-testid="settings-resend-verification-btn"
                  disabled={sendingVerify}
                  onClick={() => void handleResendVerification()}
                  type="button"
                >
                  {sendingVerify ? <Spinner size={12} /> : null}
                  <span>Kirim Ulang Verifikasi</span>
                </button>
              )}
            </div>

            {verifyMessage ? (
              <p className="rounded-xl border-2 border-[#111111] bg-[#8AE8A8] px-3 py-2 text-xs font-bold text-[#111111]">
                {verifyMessage}
              </p>
            ) : null}
          </div>

          {message ? (
            <div
              className="flex items-center gap-2 rounded-xl border-2 border-[#111111] bg-[#8AE8A8] px-3.5 py-2.5 text-xs font-bold text-[#111111]"
              data-testid="settings-success"
            >
              <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
              <span>{message}</span>
            </div>
          ) : null}

          {error ? (
            <div
              className="rounded-xl border-2 border-[#111111] bg-[#E85D26] px-3.5 py-2.5 text-xs font-bold text-[#111111]"
              data-testid="settings-error"
              role="alert"
            >
              {error}
            </div>
          ) : null}

          <div className="flex justify-end">
            <button
              className="sticker-btn t-btn inline-flex min-h-10 items-center gap-2 rounded-full bg-[#FFD54F] px-6 py-2.5 text-sm font-extrabold text-[#111111]"
              data-testid="settings-save-btn"
              disabled={saving}
              type="submit"
            >
              {saving ? <Spinner size={14} /> : null}
              <span>Simpan Profil</span>
            </button>
          </div>
        </form>
      </div>

      {/* Connected Accounts (Google Pairing) */}
      <GoogleLinkingCard
        isGoogleLinked={isGoogleLinked}
        linkingGoogle={linkingGoogle}
        onLinkGoogle={() => void handleLinkGoogle()}
      />

      {/* Email Auto Recap */}
      <EmailRecapCard
        monthlyRecap={monthlyRecap}
        onSendRecap={(period) => void handleSendRecapNow(period)}
        onToggleMonthly={(next) =>
          void handleToggleRecap("emailMonthlyRecap", next)
        }
        onToggleWeekly={(next) =>
          void handleToggleRecap("emailWeeklyRecap", next)
        }
        recapError={recapError}
        recapFeedback={recapFeedback}
        savingRecapPref={savingRecapPref}
        sendingRecap={sendingRecap}
        weeklyRecap={weeklyRecap}
      />

      {/* Export Data Card */}
      <section className="sticker-card flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-[#222226] p-5">
        <div className="flex items-center gap-3">
          <span className="sticker-card-sm flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#8AE8A8] text-[#111111]">
            <Download aria-hidden="true" className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-display text-lg font-bold text-[#FAF8F4]">
              Ekspor Data Keuangan
            </h2>
            <p className="text-xs text-[#A8A4B3]">
              Unduh riwayat transaksi dalam format CSV atau JSON per bulan,
              periode, atau keseluruhan.
            </p>
          </div>
        </div>
        <button
          className="sticker-btn t-btn inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#FAF8F4] px-4 py-2 text-xs font-extrabold text-[#111111]"
          data-testid="open-export-btn"
          onClick={() => setExportOpen(true)}
          type="button"
        >
          <Download aria-hidden="true" className="h-3.5 w-3.5" />
          <span>Ekspor Data</span>
        </button>
      </section>

      {/* Couple Space Shortcut Card */}
      <section className="sticker-card bg-topo-navy flex flex-wrap items-center justify-between gap-4 rounded-3xl p-5">
        <div className="flex items-center gap-3">
          <span className="sticker-card-sm flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#A78BFA] text-[#111111]">
            <HeartHandshake aria-hidden="true" className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-display text-lg font-bold text-[#FAF8F4]">
              Ruang Pasangan
            </h2>
            <p className="text-xs text-[#C8C3D6]">
              {activeCoupleSpace
                ? `Terhubung di "${activeCoupleSpace.name}"${activeCoupleSpace.partnerName ? ` bersama ${activeCoupleSpace.partnerName}` : " (menunggu pasangan bergabung)"}`
                : "Belum terhubung. Buat ruang baru atau gabung dengan kode pasangan."}
            </p>
          </div>
        </div>
        <Link
          className="sticker-btn t-btn inline-flex min-h-10 items-center rounded-full bg-white px-4 py-2 text-xs font-extrabold text-[#111111]"
          data-testid="settings-open-couple-link"
          href="/couple"
        >
          Kelola Ruang
        </Link>
      </section>

      {/* Sign Out Card */}
      <section className="sticker-card flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-[#222226] p-5">
        <div>
          <h2 className="font-display text-lg font-bold text-[#FAF8F4]">
            Keluar dari Akun
          </h2>
          <p className="text-xs text-[#A8A4B3]">
            Mengakhiri sesi masuk kamu pada perangkat ini.
          </p>
        </div>
        <button
          className="sticker-btn t-btn inline-flex min-h-10 items-center gap-2 rounded-full bg-[#E85D26] px-5 py-2.5 text-xs font-extrabold text-[#111111]"
          data-testid="settings-logout-btn"
          disabled={loggingOut}
          onClick={() => void handleLogout()}
          type="button"
        >
          {loggingOut ? (
            <Spinner size={13} />
          ) : (
            <LogOut aria-hidden="true" className="h-4 w-4" />
          )}
          <span>Keluar</span>
        </button>
      </section>

      <ExportModal
        defaultMonth={getCurrentMonthKey()}
        onClose={() => setExportOpen(false)}
        open={exportOpen}
      />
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
