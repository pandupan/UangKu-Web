"use client";

import {
  Camera,
  CheckCircle2,
  Download,
  HeartHandshake,
  Info,
  Link2,
  LogOut,
  Mail,
  MailCheck,
  Send,
  ShieldAlert,
  User,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  apiFetch,
  dispatchUangkuRefresh,
  getFileUrlFromKey,
  uploadImageFile,
} from "@/components/uangku/api";
import { useUangkuShell } from "@/components/uangku/shell-context";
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
import { getCurrentMonthKey } from "@/lib/dates";
import type { EmailResultCode } from "@/lib/email";

const ExportModal = lazy(() =>
  import("@/components/uangku/export-modal").then((mod) => ({
    default: mod.ExportModal,
  }))
);

type RecapApiResponse = RecapResponse & {
  code?: EmailResultCode;
  skipped?: boolean;
};

interface RecapFeedbackState {
  hint?: string;
  message: string;
  preview?: RecapResponse["preview"];
  tone: "success" | "info";
}

function buildRecapFeedback(
  res: RecapApiResponse,
  period: "weekly" | "monthly",
  userEmail: string | undefined
): RecapFeedbackState {
  const label = period === "weekly" ? "mingguan" : "bulanan";
  const hasNoTransactions =
    (res.preview?.totalIncome ?? 0) === 0 &&
    (res.preview?.totalExpense ?? 0) === 0;
  const summaryLead = hasNoTransactions
    ? "Belum ada transaksi tercatat pada periode ini."
    : "Ringkasan periode ini tetap dihitung di bawah.";

  if (res.sent) {
    return {
      tone: "success",
      message: `Rekap ${label} dikirim ke ${userEmail ?? "email kamu"}.`,
      preview: res.preview,
    };
  }
  if (res.code === "RESERVED_TEST_DOMAIN") {
    return {
      tone: "info",
      message:
        res.error ??
        "Alamat email contoh/uji coba tidak dapat menerima email sungguhan.",
      hint: `${summaryLead} Gunakan alamat email aktif untuk menerima rekap ke kotak masuk.`,
      preview: res.preview,
    };
  }
  if (res.code === "RESEND_DOMAIN_RESTRICTED") {
    return {
      tone: "info",
      message:
        res.error ??
        "Mode uji coba email saat ini hanya dapat mengirim ke alamat email pemilik akun. Verifikasi domain sendiri untuk mengirim ke semua pengguna.",
      hint: `${summaryLead} Panduan verifikasi domain tersedia pada file dokumentasi docs/email-setup.md.`,
      preview: res.preview,
    };
  }
  return {
    tone: "info",
    message:
      res.error ??
      `Ringkasan rekap ${label} berhasil dihitung, tetapi pengiriman email belum tersedia untuk alamat ini.`,
    hint: hasNoTransactions ? summaryLead : undefined,
    preview: res.preview,
  };
}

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
      className="sticker-card bg-card rounded-3xl p-5"
      data-testid="settings-google-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="sticker-card-sm flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white">
            <GoogleLogoMark />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-cream text-lg font-bold">
                Akun Terhubung
              </h2>
              {isGoogleLinked ? (
                <span
                  className="border-ink bg-mint text-ink inline-flex items-center gap-1 rounded-full border-2 px-2.5 py-0.5 text-[11px] font-extrabold"
                  data-testid="settings-google-linked-badge"
                >
                  <CheckCircle2 aria-hidden="true" className="h-3 w-3" />
                  <span>Google Terhubung</span>
                </span>
              ) : (
                <span className="border-ink bg-raised text-soft inline-flex items-center rounded-full border-2 px-2.5 py-0.5 text-[11px] font-bold">
                  Belum Terhubung
                </span>
              )}
            </div>
            <p className="text-muted mt-0.5 text-xs">
              {isGoogleLinked
                ? "Kamu bisa masuk cepat menggunakan akun Google yang sudah tertaut."
                : "Hubungkan akun Google kamu agar bisa masuk satu klik tanpa perlu mengetik kata sandi."}
            </p>
          </div>
        </div>

        {isGoogleLinked ? null : (
          <button
            className="sticker-btn t-btn text-ink inline-flex min-h-10 items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-extrabold"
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
  recapFeedback: RecapFeedbackState | null;
  savingRecapPref: boolean;
  sendingRecap: "weekly" | "monthly" | null;
  weeklyRecap: boolean;
}) {
  return (
    <section
      className="sticker-card bg-card space-y-4 rounded-3xl p-5"
      data-testid="settings-recap-card"
    >
      <div className="flex items-center gap-3">
        <span className="sticker-card-sm bg-kuning text-ink flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl">
          <MailCheck aria-hidden="true" className="h-5 w-5" />
        </span>
        <div>
          <h2 className="font-display text-cream text-lg font-bold">
            Rekap Email Otomatis
          </h2>
          <p className="text-muted text-xs">
            Terima ringkasan pemasukan, pengeluaran, dan kategori terbesar ke
            email kamu.
          </p>
        </div>
      </div>

      <div className="space-y-2.5">
        <div className="uangku-switch border-ink bg-canvas rounded-2xl border-2 p-3.5">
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

        <div className="uangku-switch border-ink bg-canvas rounded-2xl border-2 p-3.5">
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

        <p
          className="text-muted px-1 text-[11px] leading-relaxed"
          data-testid="settings-recap-empty-note"
        >
          Rekap otomatis mingguan dan bulanan hanya dikirim jika terdapat
          transaksi tercatat pada periode tersebut agar kotak masuk kamu tetap
          rapi.
        </p>
      </div>

      <div className="flex flex-wrap gap-2.5 pt-1">
        <button
          className="sticker-btn t-btn bg-kuning text-ink inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold"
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
          className="sticker-btn t-btn bg-mint text-ink inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold"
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
          className={
            recapFeedback.tone === "info"
              ? "border-kuning space-y-2 rounded-2xl border-2 bg-[#262115] p-3.5"
              : "border-ink bg-canvas space-y-2 rounded-2xl border-2 p-3.5"
          }
          data-testid="settings-recap-feedback"
        >
          <p
            className={
              recapFeedback.tone === "info"
                ? "text-kuning flex items-start gap-2 text-xs font-bold"
                : "text-mint flex items-center gap-2 text-xs font-bold"
            }
          >
            {recapFeedback.tone === "info" ? (
              <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
            )}
            <span>{recapFeedback.message}</span>
          </p>
          {recapFeedback.hint ? (
            <p className="pl-6 text-[11px] leading-relaxed text-[#E7E2D8]">
              {recapFeedback.hint}
            </p>
          ) : null}
          {recapFeedback.preview ? (
            <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
              <div className="bg-card rounded-xl border border-white/10 p-2">
                <span className="text-muted block text-[10px]">Pemasukan</span>
                <span className="text-mint font-bold tabular-nums">
                  {formatIDR(recapFeedback.preview.totalIncome)}
                </span>
              </div>
              <div className="bg-card rounded-xl border border-white/10 p-2">
                <span className="text-muted block text-[10px]">
                  Pengeluaran
                </span>
                <span className="text-bata font-bold tabular-nums">
                  {formatIDR(recapFeedback.preview.totalExpense)}
                </span>
              </div>
              <div className="bg-card rounded-xl border border-white/10 p-2">
                <span className="text-muted block text-[10px]">
                  Arus Bersih
                </span>
                <span className="text-kuning font-bold tabular-nums">
                  {formatIDR(recapFeedback.preview.netCashflow)}
                </span>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {recapError ? (
        <div
          className="border-ink bg-bata text-ink flex items-start gap-2 rounded-xl border-2 px-3.5 py-2.5 text-xs font-bold"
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
  const { user, activeCoupleSpace, refreshShellMeta } = useUangkuShell();

  const [name, setName] = useState("");
  const [avatarKey, setAvatarKey] = useState<string | null>(null);
  const [emailVerified, setEmailVerified] = useState<boolean>(true);
  const [weeklyRecap, setWeeklyRecap] = useState<boolean>(true);
  const [monthlyRecap, setMonthlyRecap] = useState<boolean>(true);
  const [friendCode, setFriendCode] = useState<string | null>(null);
  const [linkedProviders, setLinkedProviders] = useState<string[]>([]);

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sendingVerify, setSendingVerify] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);
  const [linkingGoogle, setLinkingGoogle] = useState(false);
  const [savingRecapPref, setSavingRecapPref] = useState(false);
  const [sendingRecap, setSendingRecap] = useState<"weekly" | "monthly" | null>(
    null
  );
  const [recapFeedback, setRecapFeedback] = useState<RecapFeedbackState | null>(
    null
  );
  const [recapError, setRecapError] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportLoaded, setExportLoaded] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const profileFieldSeqRef = useRef({
    name: 0,
    avatarKey: 0,
    emailWeeklyRecap: 0,
    emailMonthlyRecap: 0,
  });

  const loadProfileDetails = useCallback(async () => {
    const seqSnapshot = { ...profileFieldSeqRef.current };
    try {
      const res = await apiFetch<ProfileResponse>("/api/profile");
      const { current } = profileFieldSeqRef;
      const fetched = res.user;
      const updates: Array<() => void> = [
        () => {
          setLinkedProviders(res.linkedProviders ?? []);
        },
        () => {
          setEmailVerified(fetched.emailVerified ?? false);
        },
        () => {
          setFriendCode(res.friendCode ?? fetched.friendCode ?? null);
        },
        ...(current.name === seqSnapshot.name
          ? [() => setName(fetched.name)]
          : []),
        ...(current.avatarKey === seqSnapshot.avatarKey
          ? [() => setAvatarKey(fetched.image ?? null)]
          : []),
        ...(current.emailWeeklyRecap === seqSnapshot.emailWeeklyRecap
          ? [() => setWeeklyRecap(fetched.emailWeeklyRecap ?? true)]
          : []),
        ...(current.emailMonthlyRecap === seqSnapshot.emailMonthlyRecap
          ? [() => setMonthlyRecap(fetched.emailMonthlyRecap ?? true)]
          : []),
      ];
      for (const apply of updates) {
        apply();
      }
    } catch {
      // Fallback to shell user
    }
  }, []);

  useEffect(() => {
    void loadProfileDetails();
  }, [loadProfileDetails]);

  useEffect(() => {
    if (user && !name && profileFieldSeqRef.current.name === 0) {
      setName(user.name);
      if (profileFieldSeqRef.current.avatarKey === 0) {
        setAvatarKey(user.image ?? null);
      }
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
      profileFieldSeqRef.current.avatarKey += 1;
      const avatarSeq = profileFieldSeqRef.current.avatarKey;
      const res = await apiFetch<{ user: UserSummary }>("/api/profile", {
        method: "PATCH",
        body: JSON.stringify({ image: uploaded.key }),
      });
      if (profileFieldSeqRef.current.avatarKey === avatarSeq) {
        setAvatarKey(res.user.image ?? uploaded.key);
      }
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
    profileFieldSeqRef.current.name += 1;
    const nameSeq = profileFieldSeqRef.current.name;
    try {
      const res = await apiFetch<{ user: UserSummary }>("/api/profile", {
        method: "PATCH",
        body: JSON.stringify({ name: trimmed }),
      });
      if (profileFieldSeqRef.current.name === nameSeq && res.user.name) {
        setName(res.user.name);
      }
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
    profileFieldSeqRef.current[field] += 1;
    const seq = profileFieldSeqRef.current[field];
    if (field === "emailWeeklyRecap") {
      setWeeklyRecap(nextVal);
    } else {
      setMonthlyRecap(nextVal);
    }

    setSavingRecapPref(true);
    try {
      const res = await apiFetch<ProfileResponse>("/api/profile", {
        method: "PATCH",
        body: JSON.stringify({ [field]: nextVal }),
      });
      if (profileFieldSeqRef.current[field] === seq && res.user) {
        const persisted = res.user[field];
        if (typeof persisted === "boolean") {
          if (field === "emailWeeklyRecap") {
            setWeeklyRecap(persisted);
          } else {
            setMonthlyRecap(persisted);
          }
        }
      }
      await refreshShellMeta();
    } catch (err) {
      if (profileFieldSeqRef.current[field] === seq) {
        if (field === "emailWeeklyRecap") {
          setWeeklyRecap(!nextVal);
        } else {
          setMonthlyRecap(!nextVal);
        }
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
      const res = await apiFetch<RecapApiResponse>("/api/reports/send-recap", {
        method: "POST",
        body: JSON.stringify({ period }),
      });
      setRecapFeedback(buildRecapFeedback(res, period, user?.email));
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
        <p className="text-kuning text-xs font-bold tracking-wider uppercase">
          Akun & Preferensi
        </p>
        <h1 className="font-display text-cream text-3xl font-bold">
          Pengaturan
        </h1>
      </div>

      {/* Profile & Email Verification Card */}
      <div className="sticker-card bg-card overflow-hidden rounded-3xl">
        <div className="bg-plum-dots border-ink flex flex-wrap items-center gap-4 border-b-[2.5px] p-6">
          <div className="border-ink bg-kuning relative rounded-full border-[3px] p-1 shadow-[3px_3px_0_#111111]">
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
            <p className="text-soft truncate text-xs">{user?.email}</p>
          </div>
          <label className="sticker-btn t-btn text-ink inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-extrabold">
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
              className="text-cream mb-1.5 block text-xs font-bold"
              htmlFor="settings-name"
            >
              Nama Lengkap
            </label>
            <div className="relative">
              <User
                aria-hidden="true"
                className="text-ink-soft pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
              />
              <input
                className="border-ink bg-cream text-ink w-full rounded-2xl border-[2.5px] py-2.5 pr-3.5 pl-10 text-base font-bold sm:text-sm"
                data-testid="settings-name-input"
                id="settings-name"
                onChange={(e) => {
                  profileFieldSeqRef.current.name += 1;
                  setName(e.target.value);
                }}
                required
                type="text"
                value={name}
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-muted block text-xs font-bold">
                Alamat Email & Verifikasi
              </span>
              {emailVerified ? (
                <span
                  className="border-ink bg-mint text-ink inline-flex items-center gap-1 rounded-full border-2 px-2.5 py-0.5 text-[11px] font-extrabold"
                  data-testid="settings-email-verified-badge"
                >
                  <CheckCircle2 aria-hidden="true" className="h-3 w-3" />
                  <span>Terverifikasi</span>
                </span>
              ) : (
                <span
                  className="border-ink bg-kuning text-ink inline-flex items-center rounded-full border-2 px-2.5 py-0.5 text-[11px] font-extrabold"
                  data-testid="settings-email-unverified-badge"
                >
                  Belum Terverifikasi
                </span>
              )}
            </div>

            <div className="border-ink bg-canvas text-soft flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border-2 px-3.5 py-2.5 text-sm font-semibold">
              <div className="flex min-w-0 items-center gap-2.5">
                <Mail aria-hidden="true" className="h-4 w-4 shrink-0" />
                <span className="truncate">{user?.email ?? "-"}</span>
              </div>
              {emailVerified ? null : (
                <button
                  className="sticker-btn t-btn bg-kuning text-ink inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold"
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
              <p className="border-ink bg-mint text-ink rounded-xl border-2 px-3 py-2 text-xs font-bold">
                {verifyMessage}
              </p>
            ) : null}
          </div>

          {message ? (
            <div
              className="border-ink bg-mint text-ink flex items-center gap-2 rounded-xl border-2 px-3.5 py-2.5 text-xs font-bold"
              data-testid="settings-success"
            >
              <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
              <span>{message}</span>
            </div>
          ) : null}

          {error ? (
            <div
              className="border-ink bg-bata text-ink rounded-xl border-2 px-3.5 py-2.5 text-xs font-bold"
              data-testid="settings-error"
              role="alert"
            >
              {error}
            </div>
          ) : null}

          <div className="flex justify-end">
            <button
              className="sticker-btn t-btn bg-kuning text-ink inline-flex min-h-10 items-center gap-2 rounded-full px-6 py-2.5 text-sm font-extrabold"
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
      <section className="sticker-card bg-card flex flex-wrap items-center justify-between gap-4 rounded-3xl p-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="sticker-card-sm bg-mint text-ink flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl">
            <Download aria-hidden="true" className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-cream text-lg font-bold">
              Ekspor Data Keuangan
            </h2>
            <p className="text-muted text-xs">
              Unduh riwayat transaksi dalam format PDF, CSV, atau cadangan data
              lengkap per bulan, periode, atau keseluruhan.
            </p>
          </div>
        </div>
        <button
          className="sticker-btn t-btn t-focus bg-cream text-ink inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold"
          data-testid="open-export-btn"
          onClick={() => {
            setExportLoaded(true);
            setExportOpen(true);
          }}
          type="button"
        >
          <Download aria-hidden="true" className="h-3.5 w-3.5" />
          <span>Ekspor Data</span>
        </button>
      </section>

      {/* Friend Code & QR Shortcut Card */}
      <section className="sticker-card bg-card flex flex-wrap items-center justify-between gap-4 rounded-3xl p-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="sticker-card-sm bg-kuning text-ink flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl">
            <Users aria-hidden="true" className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-cream text-lg font-bold">
              Kode Teman & QR
            </h2>
            <p className="text-muted text-xs">
              {friendCode ? (
                <>
                  Kode kamu:{" "}
                  <span className="text-kuning font-bold tabular-nums">
                    {friendCode}
                  </span>
                  . Bagikan QR atau kelola daftar teman di halaman Teman.
                </>
              ) : (
                "Bagikan kode atau QR untuk terhubung dengan teman dan catat hutang-piutang."
              )}
            </p>
          </div>
        </div>
        <Link
          className="sticker-btn t-btn t-focus bg-kuning text-ink inline-flex min-h-10 shrink-0 items-center rounded-full px-4 py-2 text-xs font-extrabold"
          data-testid="settings-open-friends-link"
          href="/friends"
        >
          Buka Teman
        </Link>
      </section>

      {/* Couple Space Shortcut Card */}
      <section className="sticker-card bg-topo-navy flex flex-wrap items-center justify-between gap-4 rounded-3xl p-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="sticker-card-sm bg-lavender text-ink flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl">
            <HeartHandshake aria-hidden="true" className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-cream text-lg font-bold">
              Ruang Pasangan
            </h2>
            <p className="text-soft text-xs">
              {activeCoupleSpace
                ? `Terhubung di "${activeCoupleSpace.name}"${activeCoupleSpace.partnerName ? ` bersama ${activeCoupleSpace.partnerName}` : " (menunggu pasangan bergabung)"}`
                : "Belum terhubung. Buat ruang baru atau gabung dengan kode pasangan."}
            </p>
          </div>
        </div>
        <Link
          className="sticker-btn t-btn t-focus text-ink inline-flex min-h-10 shrink-0 items-center rounded-full bg-white px-4 py-2 text-xs font-extrabold"
          data-testid="settings-open-couple-link"
          href="/couple"
        >
          Kelola Ruang
        </Link>
      </section>

      {/* Sign Out Card */}
      <section className="sticker-card bg-card flex flex-wrap items-center justify-between gap-4 rounded-3xl p-5">
        <div className="min-w-0">
          <h2 className="font-display text-cream text-lg font-bold">
            Keluar dari Akun
          </h2>
          <p className="text-muted text-xs">
            Mengakhiri sesi masuk kamu pada perangkat ini.
          </p>
        </div>
        <button
          className="sticker-btn t-btn t-focus bg-bata text-ink inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-2 rounded-full px-5 py-2.5 text-xs font-extrabold"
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

      {exportLoaded ? (
        <Suspense fallback={null}>
          <ExportModal
            defaultMonth={getCurrentMonthKey()}
            hasActiveCouple={Boolean(activeCoupleSpace)}
            onClose={() => setExportOpen(false)}
            open={exportOpen}
          />
        </Suspense>
      ) : null}
    </div>
  );
}

export default function SettingsPage() {
  return <SettingsContent />;
}
