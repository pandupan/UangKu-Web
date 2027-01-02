"use client";

import {
  CircleAlert,
  CircleCheck,
  Download,
  HeartHandshake,
  Link2,
  LogOut,
  Mail,
  Pencil,
  RotateCcw,
  Smartphone,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { lazy, Suspense, useId, useState } from "react";
import { apiFetch, dispatchUangkuRefresh } from "@/components/uangku/api";
import { ConfirmSheet } from "@/components/uangku/confirm-sheet";
import { Loading, Notice, Toggle } from "@/components/uangku/controls";
import { useApi } from "@/components/uangku/data";
import { MenuLink, PageHeader, Panel } from "@/components/uangku/layout-parts";
import { Sheet } from "@/components/uangku/sheet";
import type { ActiveCoupleContextInfo } from "@/components/uangku/shell-context";
import { useUangkuShell } from "@/components/uangku/shell-context";
import { CoupleHeartsSticker } from "@/components/uangku/stickers";
import type { ToastContent } from "@/components/uangku/toast";
import { Toast } from "@/components/uangku/toast";
import type { ProfileResponse, UserSummary } from "@/components/uangku/types";
import { useAction } from "@/components/uangku/use-action";
import { UserAvatar } from "@/components/uangku/user-avatar";
import { linkSocial, sendVerificationEmail, signOut } from "@/lib/auth-client";
import { getCurrentMonthKey } from "@/lib/dates";

const ExportModal = lazy(() =>
  import("@/components/uangku/export-modal").then((mod) => ({
    default: mod.ExportModal,
  }))
);
const ProfileForm = lazy(() =>
  import("./profile-form").then((mod) => ({ default: mod.ProfileForm }))
);

/** Better Auth mengembalikan kegagalan, bukan melemparnya. */
async function orThrow(
  request: Promise<{ error?: { message?: string } | null }>,
  message: string
) {
  const { error } = await request;
  if (error) {
    throw new Error(message);
  }
}

function describeRecap(user: UserSummary | undefined): string {
  const active = [
    user?.emailWeeklyRecap === false ? null : "mingguan",
    user?.emailMonthlyRecap === false ? null : "bulanan",
  ].filter(Boolean);
  return active.length > 0 ? `Dikirim ${active.join(" dan ")}` : "Mati";
}

function describeCouple(space: ActiveCoupleContextInfo | null): string {
  if (!space) {
    return "Undang pasanganmu";
  }
  return space.partnerName ? space.name : "Menunggu pasanganmu bergabung";
}

export default function SettingsPage() {
  const router = useRouter();
  const {
    activeCoupleSpace,
    coupleMode,
    pendingFriendRequestsCount,
    refreshShellMeta,
    setCoupleMode,
    user,
  } = useUangkuShell();
  const { data: profile } = useApi<ProfileResponse>("/api/profile");
  const google = useAction();
  const logout = useAction();
  const [sheet, setSheet] = useState<
    "edit" | "export" | "hide-couple" | "reset" | null
  >(null);
  const [toast, setToast] = useState<ToastContent | null>(null);
  const closeSheet = () => setSheet(null);

  if (!user) {
    return (
      <div className="grid grid-cols-1 gap-5">
        <PageHeader title="Profil" />
        <Loading />
      </div>
    );
  }

  const friendCode = profile?.user.friendCode;
  const partnerName = activeCoupleSpace?.partnerName;
  const isGoogleLinked = profile?.linkedProviders?.includes("google");

  function toggleCouple(enabled: boolean) {
    if (enabled) {
      setCoupleMode(true);
      if (!activeCoupleSpace) {
        router.push("/couple");
      }
    } else if (activeCoupleSpace) {
      setSheet("hide-couple");
    } else {
      setCoupleMode(false);
    }
  }

  function signOutNow() {
    void logout.run(async () => {
      await orThrow(signOut(), "Belum berhasil keluar. Coba lagi ya.");
      // Muat halaman penuh supaya data akun ini hilang dari memori, juga saat tombol Kembali ditekan.
      window.addEventListener("pageshow", () => window.location.reload());
      window.location.replace("/login");
    });
  }

  return (
    <div className="grid grid-cols-1 gap-5" data-testid="settings-page">
      <PageHeader title="Profil" />
      <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2">
        <div className="grid grid-cols-1 gap-5">
          <ProfileCard onEdit={() => setSheet("edit")} user={user} />
          <Panel className="py-2">
            <div className="flex items-center gap-3.5">
              <CoupleHeartsSticker className="h-10 w-12 shrink-0" />
              <div className="min-w-0 flex-1">
                <Toggle
                  checked={coupleMode}
                  description={
                    partnerName ? `Bersama ${partnerName}` : "Atur uang berdua"
                  }
                  label="Mode Pasangan"
                  onChange={toggleCouple}
                  testId="couple-mode-toggle"
                />
              </div>
            </div>
          </Panel>
          <ul className="panel divide-line divide-y py-1.5">
            <li>
              <MenuLink
                badge={pendingFriendRequestsCount}
                description={friendCode ? `Kodemu ${friendCode}` : undefined}
                href="/friends"
                icon={<Users />}
                testId="settings-open-friends-link"
                title="Teman"
              />
            </li>
            {coupleMode ? (
              <li>
                <MenuLink
                  badge={activeCoupleSpace?.pendingCount}
                  description={describeCouple(activeCoupleSpace)}
                  href="/couple"
                  icon={<HeartHandshake />}
                  testId="settings-open-couple-link"
                  title="Berdua"
                />
              </li>
            ) : null}
          </ul>
        </div>

        <div className="grid grid-cols-1 gap-5">
          <ul className="panel divide-line divide-y py-1.5">
            <li>
              <MenuLink
                description={describeRecap(profile?.user)}
                href="/settings/recap"
                icon={<Mail />}
                testId="settings-open-recap-link"
                title="Rekap lewat email"
              />
            </li>
            <li>
              <ActionRow
                action={
                  <button
                    className="btn"
                    data-testid="open-export-btn"
                    onClick={() => setSheet("export")}
                    type="button"
                  >
                    Unduh
                  </button>
                }
                description="PDF, CSV, atau JSON"
                icon={<Download />}
                title="Unduh data"
              />
            </li>
            <li>
              <ActionRow
                action={
                  isGoogleLinked ? (
                    <span
                      className="text-mint flex items-center gap-1.5 font-bold"
                      data-testid="settings-google-linked-badge"
                    >
                      <CircleCheck aria-hidden="true" className="h-5 w-5" />
                      Terhubung
                    </span>
                  ) : (
                    <button
                      className="btn"
                      data-testid="settings-link-google-btn"
                      disabled={google.busy || !profile}
                      onClick={() =>
                        void google.run(() =>
                          orThrow(
                            linkSocial({
                              provider: "google",
                              callbackURL: "/settings",
                            }),
                            "Akun Google belum bisa dihubungkan. Coba lagi nanti."
                          )
                        )
                      }
                      type="button"
                    >
                      Hubungkan
                    </button>
                  )
                }
                description="Masuk tanpa mengetik sandi"
                icon={<Link2 />}
                testId="settings-google-card"
                title="Akun Google"
              />
            </li>
            <li>
              <ActionRow
                action={
                  <a
                    aria-label="Unduh APK Android"
                    className="btn shrink-0 whitespace-nowrap"
                    data-testid="settings-download-apk"
                    href="/api/download/android"
                  >
                    Unduh APK
                  </a>
                }
                description="Pasang APK resmi terbaru dari GitHub (Android 7.0+)"
                icon={<Smartphone />}
                testId="settings-android-card"
                title="Aplikasi Android"
              />
            </li>
          </ul>
          {google.error ? <Notice>{google.error}</Notice> : null}
          <div className="flex flex-wrap items-center gap-3">
            <button
              className="btn btn-danger"
              data-testid="settings-logout-btn"
              disabled={logout.busy}
              onClick={signOutNow}
              type="button"
            >
              <LogOut aria-hidden="true" className="h-5 w-5" />
              Keluar
            </button>
            <button
              className="btn border-coral/40 text-coral hover:bg-coral/10"
              data-testid="settings-reset-data-btn"
              disabled={logout.busy}
              onClick={() => setSheet("reset")}
              type="button"
            >
              <RotateCcw aria-hidden="true" className="h-5 w-5" />
              Reset Data
            </button>
          </div>
          {logout.error ? <Notice>{logout.error}</Notice> : null}
        </div>
      </div>

      <Suspense fallback={null}>
        {sheet === "edit" ? (
          <ProfileForm onClose={closeSheet} user={user} />
        ) : null}
        {sheet === "export" ? (
          <ExportModal
            defaultMonth={getCurrentMonthKey()}
            hasActiveCouple={coupleMode && activeCoupleSpace !== null}
            onClose={closeSheet}
            open
          />
        ) : null}
      </Suspense>
      {sheet === "hide-couple" ? (
        <ConfirmSheet
          confirmLabel="Sembunyikan"
          confirmTestId="couple-mode-hide-confirm"
          onClose={closeSheet}
          onConfirm={async () => setCoupleMode(false)}
          testId="couple-mode-sheet"
          title="Matikan Mode Pasangan?"
        >
          <p>
            Hanya tampilannya yang disembunyikan di perangkat ini. Catatan
            kalian tetap aman dan bisa dimunculkan lagi.
          </p>
          <p>
            Mau berpisah ruang?{" "}
            <Link className="text-link" href="/couple">
              Akhiri di halaman Berdua
            </Link>
          </p>
        </ConfirmSheet>
      ) : null}
      {sheet === "reset" ? (
        <ResetDataSheet
          hasActiveCouple={activeCoupleSpace !== null}
          onClose={closeSheet}
          onSuccess={async (unlinkedSpaceName) => {
            dispatchUangkuRefresh();
            await refreshShellMeta();
            closeSheet();
            setToast({
              id: crypto.randomUUID(),
              message: unlinkedSpaceName
                ? `Data direset ke Rp 0. Kamu keluar dari ${unlinkedSpaceName}.`
                : "Semua data keuangan berhasil direset ke Rp 0.",
              testId: "reset-success-toast",
            });
          }}
        />
      ) : null}
      {toast ? (
        <Toast key={toast.id} onClose={() => setToast(null)} toast={toast} />
      ) : null}
    </div>
  );
}

function ResetDataSheet({
  hasActiveCouple,
  onClose,
  onSuccess,
}: {
  hasActiveCouple: boolean;
  onClose: () => void;
  onSuccess: (unlinkedSpaceName: string | null) => Promise<void>;
}) {
  const formId = useId();
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isConfirmed = confirmText.trim().toUpperCase() === "RESET";

  async function submitReset() {
    if (!isConfirmed || busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await apiFetch<{
        ok: boolean;
        unlinkedSpaceName: string | null;
      }>("/api/profile/reset", {
        method: "POST",
        body: JSON.stringify({ confirmation: "RESET" }),
      });
      await onSuccess(result.unlinkedSpaceName);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Data belum berhasil direset. Coba lagi ya."
      );
      setBusy(false);
    }
  }

  return (
    <Sheet
      footer={
        <div className="flex flex-wrap gap-3">
          <button
            className="btn min-w-fit flex-1 whitespace-nowrap"
            disabled={busy}
            onClick={onClose}
            type="button"
          >
            Batal
          </button>
          <button
            className="btn bg-bata text-ink border-ink min-w-fit flex-1 whitespace-nowrap shadow-[3px_3px_0_var(--color-ink)]"
            data-testid="reset-data-confirm-btn"
            disabled={!isConfirmed || busy}
            form={formId}
            type="submit"
          >
            {busy ? "Mereset..." : "Reset Data"}
          </button>
        </div>
      }
      locked={busy}
      onClose={onClose}
      open
      size="sm"
      testId="reset-data-sheet"
      title="Reset semua data?"
    >
      <form
        className="text-soft grid grid-cols-1 gap-4"
        id={formId}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submitReset();
        }}
      >
        <p>
          Semua transaksi, dompet, kategori, anggaran, dan jadwal rutinmu akan
          dihapus lalu dikembalikan ke{" "}
          <strong className="text-cream tabular-nums">Rp 0</strong>.
        </p>
        <ul className="list-disc space-y-1.5 pl-5 text-sm">
          <li>
            Dibuat ulang 1 dompet <strong className="text-cream">Tunai</strong>{" "}
            (Rp 0) dan 11 kategori awal.
          </li>
          {hasActiveCouple ? (
            <li>
              Akunmu akan keluar dari Ruang Pasangan aktif dengan aman tanpa
              menghapus catatan pasangan.
            </li>
          ) : (
            <li>
              Jika terhubung ke Ruang Pasangan aktif, akunmu keluar dengan aman
              tanpa menghapus catatan pasangan.
            </li>
          )}
          <li>Akun, login, kode teman, dan daftar temanmu tetap aman.</li>
        </ul>
        <div>
          <label className="field-label" htmlFor={`${formId}-confirm`}>
            Ketik <span className="text-kuning">RESET</span> untuk konfirmasi
          </label>
          <input
            autoCapitalize="characters"
            autoComplete="off"
            className="field"
            data-testid="reset-data-confirmation-input"
            disabled={busy}
            id={`${formId}-confirm`}
            onChange={(event) => setConfirmText(event.target.value)}
            placeholder="RESET"
            spellCheck={false}
            type="text"
            value={confirmText}
          />
        </div>
        {error ? <Notice testId="reset-data-error">{error}</Notice> : null}
      </form>
    </Sheet>
  );
}

function ProfileCard({
  onEdit,
  user,
}: {
  onEdit: () => void;
  user: UserSummary;
}) {
  const verification = useAction();
  const [sentTo, setSentTo] = useState<string | null>(null);

  return (
    <Panel>
      <div className="flex items-start gap-3.5">
        <UserAvatar image={user.image} name={user.name} size={60} />
        <div className="min-w-0 flex-1">
          <h2
            className="font-display text-cream text-xl font-semibold break-words"
            data-testid="settings-user-name"
          >
            {user.name}
          </h2>
          <p className="text-soft break-words">{user.email}</p>
          {user.emailVerified ? (
            <p
              className="text-mint flex items-center gap-1.5 text-sm"
              data-testid="settings-email-verified-badge"
            >
              <CircleCheck aria-hidden="true" className="h-4 w-4 shrink-0" />
              Email terverifikasi
            </p>
          ) : (
            <p
              className="text-kuning flex items-center gap-1.5 text-sm"
              data-testid="settings-email-unverified-badge"
            >
              <CircleAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
              Email belum terverifikasi
            </p>
          )}
        </div>
        <button
          aria-label="Ubah profil"
          className="icon-btn"
          data-testid="settings-edit-btn"
          onClick={onEdit}
          type="button"
        >
          <Pencil aria-hidden="true" className="h-5 w-5" />
        </button>
      </div>
      {user.emailVerified ? null : (
        <div className="mt-4 grid grid-cols-1 gap-3">
          {sentTo ? (
            <Notice testId="settings-verification-sent" tone="info">
              Tautan verifikasi dikirim ke {sentTo}. Cek juga folder spam.
            </Notice>
          ) : (
            <button
              className="btn"
              data-testid="settings-resend-verification-btn"
              disabled={verification.busy}
              onClick={() =>
                void verification.run(async () => {
                  await orThrow(
                    sendVerificationEmail({
                      email: user.email,
                      callbackURL: "/dashboard",
                    }),
                    "Email verifikasi belum terkirim. Coba lagi nanti."
                  );
                  setSentTo(user.email);
                })
              }
              type="button"
            >
              Kirim ulang tautan verifikasi
            </button>
          )}
          {verification.error ? <Notice>{verification.error}</Notice> : null}
        </div>
      )}
    </Panel>
  );
}

/** Baris seperti `MenuLink`, tapi dengan tombol sendiri di kanan. */
function ActionRow({
  action,
  description,
  icon,
  testId,
  title,
}: {
  action: ReactNode;
  description: string;
  icon: ReactNode;
  testId?: string;
  title: string;
}) {
  return (
    <div
      className="flex flex-wrap items-center gap-x-3.5 gap-y-2 py-2.5"
      data-testid={testId}
    >
      <span aria-hidden="true" className="text-cream shrink-0">
        {icon}
      </span>
      <span className="min-w-0 flex-[1_1_8rem]">
        <span className="text-cream block text-[15px] font-bold">{title}</span>
        <span className="text-muted block text-sm">{description}</span>
      </span>
      {action}
    </div>
  );
}
