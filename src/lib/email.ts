import { formatIDR } from "./accounting";

export interface CloudflareSendEmailBinding {
  send: (message: {
    from: string;
    html?: string;
    subject: string;
    text?: string;
    to: string | string[];
  }) => Promise<{ messageId?: string } | undefined>;
}

export interface EmailRuntimeEnv {
  EMAIL?: CloudflareSendEmailBinding;
  EMAIL_FROM?: string;
  RESEND_API_KEY?: string;
}

export interface EmailTag {
  name: string;
  value: string;
}

export interface SendEmailPayload {
  html: string;
  idempotencyKey?: string;
  replyTo?: string;
  subject: string;
  tags?: readonly EmailTag[];
  text: string;
  to: string;
}

export interface EmailConfigurationStatus {
  canSendToAnyRecipient: boolean;
  from: string;
  hasCloudflareBinding: boolean;
  hasResendKey: boolean;
  hasVerifiedCustomDomain: boolean;
  isSandboxMode: boolean;
  provider: "cloudflare" | "resend" | "none";
  recommendation: string;
}

export type EmailResultCode =
  | "RESERVED_TEST_DOMAIN"
  | "RESEND_DOMAIN_RESTRICTED"
  | "MISSING_CONFIG"
  | "SKIPPED_EMPTY"
  | "SEND_FAILED";

export interface SendEmailResult {
  code?: EmailResultCode;
  error?: string;
  id?: string;
  ok: boolean;
  provider: "cloudflare" | "resend" | "noop" | "none";
  skipped?: boolean;
}

export interface BuiltEmailMessage {
  html: string;
  subject: string;
  text: string;
}

export interface RecapCategoryItem {
  amount: number;
  name: string;
  percentage?: number;
}

export interface RecapCoupleSummary {
  netDebtText: string;
  spaceName: string;
  totalSharedBalance: number;
  totalSharedExpense: number;
}

export interface RecapEmailInput {
  appUrl?: string;
  coupleSummary?: RecapCoupleSummary | null;
  name: string;
  netCashflow: number;
  periodLabel: string;
  topCategories: readonly RecapCategoryItem[];
  totalExpense: number;
  totalIncome: number;
}

const DEFAULT_EMAIL_FROM = "UangKU <onboarding@resend.dev>";
const RESEND_API_URL = "https://api.resend.com/emails";
const RESEND_DOMAIN_REGEX = /resend\.dev/iu;
const RESEND_DOMAIN_RESTRICTED_REGEX =
  /resend\.dev|testing domain|only send.*your own email|only send testing emails|verify a domain|testing emails/iu;
const TRAILING_DOTS_REGEX = /\.+$/u;
const RESERVED_TEST_TLDS = [
  ".test",
  ".example",
  ".invalid",
  ".localhost",
] as const;
const RESERVED_TEST_DOMAINS = [
  "example.com",
  "example.org",
  "example.net",
] as const;

const RESERVED_TEST_DOMAIN_ERROR =
  "Alamat email contoh/uji coba tidak dapat menerima email sungguhan.";
const RESEND_DOMAIN_RESTRICTED_ERROR =
  "Mode uji coba email saat ini hanya dapat mengirim ke alamat email pemilik akun. Verifikasi domain sendiri untuk mengirim ke semua pengguna.";

/**
 * Detects RFC 2606 / reserved test domains that cannot receive real email.
 */
export function isNonDeliverableTestEmail(email: string): boolean {
  const trimmed = email.trim().toLowerCase();
  const atIndex = trimmed.lastIndexOf("@");
  if (atIndex === -1 || atIndex === trimmed.length - 1) {
    return false;
  }

  const domain = trimmed.slice(atIndex + 1).replace(TRAILING_DOTS_REGEX, "");
  if (!domain) {
    return false;
  }

  for (const tld of RESERVED_TEST_TLDS) {
    const bareTld = tld.slice(1);
    if (domain === bareTld || domain.endsWith(tld)) {
      return true;
    }
  }

  for (const reservedDomain of RESERVED_TEST_DOMAINS) {
    if (domain === reservedDomain || domain.endsWith(`.${reservedDomain}`)) {
      return true;
    }
  }

  return false;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function hasVerifiedNonResendFrom(from?: string): boolean {
  const trimmed = from?.trim() ?? "";
  return (
    trimmed.length > 0 &&
    trimmed.includes("@") &&
    !RESEND_DOMAIN_REGEX.test(trimmed)
  );
}

/**
 * Inspects runtime email bindings and sender domain configuration without
 * exposing secrets. Useful for health checks and Settings status banners.
 */
export function getEmailConfigurationStatus(
  runtimeEnv: EmailRuntimeEnv
): EmailConfigurationStatus {
  const from = runtimeEnv.EMAIL_FROM?.trim() || DEFAULT_EMAIL_FROM;
  const hasCloudflareBinding = Boolean(
    runtimeEnv.EMAIL && typeof runtimeEnv.EMAIL.send === "function"
  );
  const hasResendKey = Boolean(runtimeEnv.RESEND_API_KEY?.trim());
  const hasVerifiedCustomDomain = hasVerifiedNonResendFrom(
    runtimeEnv.EMAIL_FROM
  );

  if (hasCloudflareBinding && hasVerifiedCustomDomain) {
    return {
      provider: "cloudflare",
      from,
      hasCloudflareBinding,
      hasResendKey,
      hasVerifiedCustomDomain,
      isSandboxMode: false,
      canSendToAnyRecipient: true,
      recommendation:
        "Pengiriman aktif melalui Cloudflare Email Service dengan domain sendiri.",
    };
  }

  if (hasResendKey) {
    const isSandboxMode = !hasVerifiedCustomDomain;
    return {
      provider: "resend",
      from,
      hasCloudflareBinding,
      hasResendKey,
      hasVerifiedCustomDomain,
      isSandboxMode,
      canSendToAnyRecipient: hasVerifiedCustomDomain,
      recommendation: isSandboxMode
        ? "Mode uji coba Resend aktif. Verifikasi domain sendiri (bukan *.workers.dev) dan perbarui EMAIL_FROM agar bisa mengirim ke semua pengguna."
        : "Pengiriman aktif melalui Resend dengan domain kustom terverifikasi.",
    };
  }

  return {
    provider: "none",
    from,
    hasCloudflareBinding,
    hasResendKey,
    hasVerifiedCustomDomain,
    isSandboxMode: false,
    canSendToAnyRecipient: false,
    recommendation:
      "Pasang RESEND_API_KEY atau binding EMAIL dengan domain sendiri terverifikasi.",
  };
}

function renderEmailShell(params: {
  badge: string;
  bodyHtml: string;
  footerNote: string;
  preheader: string;
  title: string;
}): string {
  const { badge, bodyHtml, footerNote, preheader, title } = params;

  return [
    "<!DOCTYPE html>",
    '<html lang="id">',
    "<head>",
    '<meta charset="utf-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    `<title>${escapeHtml(title)}</title>`,
    "</head>",
    "<body style=\"margin:0;padding:0;background-color:#FDFBF7;color:#111111;font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;\">",
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>`,
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#FDFBF7;padding:28px 16px;">',
    '<tr><td align="center">',
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#FFFFFF;border:2.5px solid #111111;border-radius:20px;overflow:hidden;">',
    '<tr><td style="background-color:#FFD54F;padding:20px 24px;border-bottom:2.5px solid #111111;">',
    `<span style="display:inline-block;background-color:#111111;color:#FFFFFF;font-size:11px;font-weight:700;letter-spacing:0.04em;padding:4px 10px;border-radius:999px;text-transform:uppercase;">${escapeHtml(badge)}</span>`,
    `<h1 style="margin:12px 0 0 0;font-size:22px;line-height:1.25;font-weight:800;color:#111111;">${escapeHtml(title)}</h1>`,
    "</td></tr>",
    `<tr><td style="padding:24px;font-size:15px;line-height:1.6;color:#1F2937;">${bodyHtml}</td></tr>`,
    '<tr><td style="padding:16px 24px;background-color:#F8F4EC;border-top:2px solid #E5DFD3;font-size:12px;line-height:1.5;color:#6B7280;">',
    `<p style="margin:0;">${escapeHtml(footerNote)}</p>`,
    '<p style="margin:6px 0 0 0;font-weight:700;color:#111111;">UangKU, Catat Keuangan Lebih Ringan</p>',
    "</td></tr>",
    "</table>",
    "</td></tr>",
    "</table>",
    "</body>",
    "</html>",
  ].join("");
}

function renderActionButton(label: string, url: string): string {
  const safeUrl = escapeHtml(url);
  return [
    '<table role="presentation" cellspacing="0" cellpadding="0" style="margin:22px 0;">',
    "<tr><td>",
    `<a href="${safeUrl}" style="display:inline-block;background-color:#FFD54F;color:#111111;font-size:15px;font-weight:800;text-decoration:none;padding:12px 22px;border:2.5px solid #111111;border-radius:14px;">${escapeHtml(label)}</a>`,
    "</td></tr>",
    "</table>",
  ].join("");
}

/**
 * Builds the Indonesian email verification message.
 */
export function buildVerificationEmail(params: {
  name: string;
  url: string;
}): BuiltEmailMessage {
  const safeName = params.name.trim() || "Teman UangKU";
  const subject = "Verifikasi email akun UangKU kamu";

  const bodyHtml = [
    `<p style="margin:0 0 12px 0;">Halo <strong>${escapeHtml(safeName)}</strong>,</p>`,
    '<p style="margin:0 0 12px 0;">Terima kasih sudah bergabung di UangKU. Klik tombol di bawah ini untuk memverifikasi alamat email kamu supaya akun tetap aman dan siap menerima rekap keuangan.</p>',
    renderActionButton("Verifikasi Email Sekarang", params.url),
    '<p style="margin:0 0 8px 0;font-size:13px;color:#4B5563;">Jika tombol tidak bisa diklik, salin tautan berikut ke browser kamu:</p>',
    `<p style="margin:0;font-size:12px;word-break:break-all;color:#111111;">${escapeHtml(params.url)}</p>`,
  ].join("");

  const html = renderEmailShell({
    badge: "Verifikasi Email",
    title: "Konfirmasi Email Akun UangKU",
    preheader:
      "Satu klik lagi untuk memverifikasi alamat email akun UangKU kamu.",
    bodyHtml,
    footerNote:
      "Jika kamu tidak merasa mendaftar di UangKU, abaikan email ini.",
  });

  const text = [
    `Halo ${safeName},`,
    "",
    "Terima kasih sudah bergabung di UangKU.",
    "Buka tautan berikut untuk memverifikasi alamat email kamu:",
    params.url,
    "",
    "Jika kamu tidak merasa mendaftar di UangKU, abaikan email ini.",
  ].join("\n");

  return { subject, html, text };
}

/**
 * Builds the Indonesian welcome email after account verification or Google signup.
 */
export function buildWelcomeEmail(params: {
  appUrl: string;
  name: string;
}): BuiltEmailMessage {
  const safeName = params.name.trim() || "Teman UangKU";
  const subject = "Selamat datang di UangKU";

  const bodyHtml = [
    `<p style="margin:0 0 12px 0;">Halo <strong>${escapeHtml(safeName)}</strong>,</p>`,
    '<p style="margin:0 0 12px 0;">Akun UangKU kamu sudah aktif. Dompet Tunai dan kategori transaksi harian sudah langsung siap dipakai.</p>',
    '<ul style="margin:0 0 16px 0;padding-left:20px;color:#1F2937;">',
    '<li style="margin-bottom:6px;">Catat transaksi cukup dengan rekaman suara singkat atau formulir manual.</li>',
    '<li style="margin-bottom:6px;">Pantau saldo Tunai, Bank, E-Wallet, hingga akun Investasi di satu tempat.</li>',
    "<li>Atur pengeluaran bareng di Ruang Pasangan tanpa hitungan ganda.</li>",
    "</ul>",
    renderActionButton("Buka Dashboard UangKU", params.appUrl),
  ].join("");

  const html = renderEmailShell({
    badge: "Selamat Datang",
    title: "Dompet dan Catatanmu Siap Dipakai",
    preheader:
      "Akun UangKU kamu sudah siap. Mulai catat transaksi harian dengan lebih santai.",
    bodyHtml,
    footerNote:
      "Kamu bisa mengatur preferensi email rekap kapan saja melalui halaman Pengaturan di UangKU.",
  });

  const text = [
    `Halo ${safeName},`,
    "",
    "Akun UangKU kamu sudah aktif. Dompet Tunai dan kategori harian sudah langsung siap dipakai.",
    "- Catat transaksi dengan rekaman suara singkat atau formulir manual.",
    "- Pantau saldo Tunai, Bank, E-Wallet, hingga akun Investasi di satu tempat.",
    "- Atur pengeluaran bareng di Ruang Pasangan tanpa hitungan ganda.",
    "",
    `Buka UangKU di sini: ${params.appUrl}`,
  ].join("\n");

  return { subject, html, text };
}

/**
 * Builds the Indonesian password reset email.
 */
export function buildPasswordResetEmail(params: {
  name: string;
  url: string;
}): BuiltEmailMessage {
  const safeName = params.name.trim() || "Teman UangKU";
  const subject = "Atur ulang kata sandi UangKU";

  const bodyHtml = [
    `<p style="margin:0 0 12px 0;">Halo <strong>${escapeHtml(safeName)}</strong>,</p>`,
    '<p style="margin:0 0 12px 0;">Kami menerima permintaan untuk mengatur ulang kata sandi akun UangKU kamu. Klik tombol di bawah ini untuk membuat kata sandi baru.</p>',
    renderActionButton("Atur Ulang Kata Sandi", params.url),
    '<p style="margin:0 0 8px 0;font-size:13px;color:#4B5563;">Atau buka tautan berikut di browser kamu:</p>',
    `<p style="margin:0 0 12px 0;font-size:12px;word-break:break-all;color:#111111;">${escapeHtml(params.url)}</p>`,
    '<p style="margin:0;font-size:13px;color:#6B7280;">Tautan ini hanya berlaku sementara. Jika kamu tidak meminta pengaturan ulang kata sandi, tidak ada perubahan yang dibuat pada akunmu.</p>',
  ].join("");

  const html = renderEmailShell({
    badge: "Keamanan Akun",
    title: "Permintaan Atur Ulang Kata Sandi",
    preheader:
      "Gunakan tautan ini untuk membuat kata sandi baru akun UangKU kamu.",
    bodyHtml,
    footerNote:
      "Demi keamanan akunmu, jangan bagikan tautan atur ulang kata sandi ini ke siapa pun.",
  });

  const text = [
    `Halo ${safeName},`,
    "",
    "Kami menerima permintaan untuk mengatur ulang kata sandi akun UangKU kamu.",
    "Buka tautan berikut untuk membuat kata sandi baru:",
    params.url,
    "",
    "Jika kamu tidak meminta ini, abaikan saja email ini.",
  ].join("\n");

  return { subject, html, text };
}

function buildRecapCategoriesHtml(
  topCategories: readonly RecapCategoryItem[]
): string {
  if (topCategories.length === 0) {
    return '<p style="margin:12px 0 0 0;font-size:14px;color:#6B7280;">Belum ada pengeluaran yang tercatat pada periode ini.</p>';
  }

  const rows = topCategories
    .map((item) => {
      const pctText =
        typeof item.percentage === "number" ? ` (${item.percentage}%)` : "";
      return [
        "<tr>",
        `<td style="padding:8px 0;border-bottom:1px solid #ECE7DC;font-weight:600;color:#111111;">${escapeHtml(item.name)}</td>`,
        `<td align="right" style="padding:8px 0;border-bottom:1px solid #ECE7DC;font-weight:700;color:#111111;">${escapeHtml(formatIDR(item.amount))}${escapeHtml(pctText)}</td>`,
        "</tr>",
      ].join("");
    })
    .join("");

  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:8px;">${rows}</table>`;
}

function buildRecapCoupleHtml(
  coupleSummary: RecapCoupleSummary | null | undefined
): string {
  if (!coupleSummary) {
    return "";
  }

  return [
    '<div style="margin-top:20px;padding:16px;background-color:#F5F0FF;border:2px solid #111111;border-radius:14px;">',
    `<p style="margin:0 0 8px 0;font-size:13px;font-weight:800;text-transform:uppercase;color:#111111;">Ruang Pasangan: ${escapeHtml(coupleSummary.spaceName)}</p>`,
    `<p style="margin:0 0 4px 0;font-size:14px;color:#1F2937;">Saldo Bersama: <strong>${escapeHtml(formatIDR(coupleSummary.totalSharedBalance))}</strong></p>`,
    `<p style="margin:0 0 4px 0;font-size:14px;color:#1F2937;">Pengeluaran Bersama: <strong>${escapeHtml(formatIDR(coupleSummary.totalSharedExpense))}</strong></p>`,
    `<p style="margin:0;font-size:14px;color:#1F2937;">Status Patungan: <strong>${escapeHtml(coupleSummary.netDebtText)}</strong></p>`,
    "</div>",
  ].join("");
}

/**
 * Builds the Indonesian weekly or monthly financial recap email.
 */
export function buildRecapEmail(params: RecapEmailInput): BuiltEmailMessage {
  const safeName = params.name.trim() || "Teman UangKU";
  const subject = `${params.periodLabel}: Ringkasan Keuangan UangKU`;
  const netColor = params.netCashflow >= 0 ? "#166534" : "#B91C1C";

  const bodyHtml = [
    `<p style="margin:0 0 12px 0;">Halo <strong>${escapeHtml(safeName)}</strong>,</p>`,
    `<p style="margin:0 0 16px 0;">Berikut ringkasan arus kas kamu untuk <strong>${escapeHtml(params.periodLabel)}</strong>.</p>`,
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:separate;border-spacing:0 8px;">',
    "<tr>",
    '<td style="padding:12px 14px;background-color:#ECFDF5;border:2px solid #111111;border-radius:12px;">',
    '<div style="font-size:12px;color:#374151;">Total Pemasukan</div>',
    `<div style="font-size:18px;font-weight:800;color:#166534;margin-top:2px;">${escapeHtml(formatIDR(params.totalIncome))}</div>`,
    "</td>",
    "</tr>",
    "<tr>",
    '<td style="padding:12px 14px;background-color:#FFF7ED;border:2px solid #111111;border-radius:12px;">',
    '<div style="font-size:12px;color:#374151;">Total Pengeluaran</div>',
    `<div style="font-size:18px;font-weight:800;color:#C2410C;margin-top:2px;">${escapeHtml(formatIDR(params.totalExpense))}</div>`,
    "</td>",
    "</tr>",
    "<tr>",
    '<td style="padding:12px 14px;background-color:#FEFCE8;border:2px solid #111111;border-radius:12px;">',
    '<div style="font-size:12px;color:#374151;">Selisih Bersih</div>',
    `<div style="font-size:18px;font-weight:800;color:${netColor};margin-top:2px;">${escapeHtml(formatIDR(params.netCashflow))}</div>`,
    "</td>",
    "</tr>",
    "</table>",
    '<h2 style="margin:20px 0 4px 0;font-size:15px;font-weight:800;color:#111111;">Kategori Pengeluaran Terbesar</h2>',
    buildRecapCategoriesHtml(params.topCategories),
    buildRecapCoupleHtml(params.coupleSummary),
    params.appUrl
      ? renderActionButton("Lihat Detail di UangKU", params.appUrl)
      : "",
  ].join("");

  const html = renderEmailShell({
    badge: "Rekap Keuangan",
    title: params.periodLabel,
    preheader: `Pemasukan ${formatIDR(params.totalIncome)}, Pengeluaran ${formatIDR(params.totalExpense)}, Selisih ${formatIDR(params.netCashflow)}.`,
    bodyHtml,
    footerNote:
      "Kamu bisa menyalakan atau mematikan rekap email mingguan dan bulanan di menu Pengaturan UangKU.",
  });

  const categoryLines =
    params.topCategories.length > 0
      ? params.topCategories.map((item, idx) => {
          const pct =
            typeof item.percentage === "number" ? ` (${item.percentage}%)` : "";
          return `${idx + 1}. ${item.name}: ${formatIDR(item.amount)}${pct}`;
        })
      : ["Belum ada pengeluaran yang tercatat pada periode ini."];

  const coupleLines = params.coupleSummary
    ? [
        "",
        `Ruang Pasangan (${params.coupleSummary.spaceName}):`,
        `- Saldo Bersama: ${formatIDR(params.coupleSummary.totalSharedBalance)}`,
        `- Pengeluaran Bersama: ${formatIDR(params.coupleSummary.totalSharedExpense)}`,
        `- Status Patungan: ${params.coupleSummary.netDebtText}`,
      ]
    : [];

  const text = [
    `Halo ${safeName},`,
    "",
    `Ringkasan Keuangan UangKU (${params.periodLabel})`,
    `- Total Pemasukan: ${formatIDR(params.totalIncome)}`,
    `- Total Pengeluaran: ${formatIDR(params.totalExpense)}`,
    `- Selisih Bersih: ${formatIDR(params.netCashflow)}`,
    "",
    "Kategori Pengeluaran Terbesar:",
    ...categoryLines,
    ...coupleLines,
    ...(params.appUrl ? ["", `Buka UangKU: ${params.appUrl}`] : []),
  ].join("\n");

  return { subject, html, text };
}

async function sendViaCloudflare(
  emailBinding: CloudflareSendEmailBinding,
  from: string,
  payload: SendEmailPayload
): Promise<SendEmailResult> {
  try {
    const cfResult = await emailBinding.send({
      from,
      to: payload.to,
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
    });
    return {
      ok: true,
      provider: "cloudflare",
      id: cfResult?.messageId,
    };
  } catch (cfError) {
    return {
      ok: false,
      provider: "cloudflare",
      code: "SEND_FAILED",
      error:
        cfError instanceof Error
          ? cfError.message
          : "Gagal mengirim email melalui layanan email Cloudflare.",
    };
  }
}

async function sendViaResend(
  resendApiKey: string,
  from: string,
  payload: SendEmailPayload,
  fetchImpl: typeof fetch
): Promise<SendEmailResult> {
  try {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${resendApiKey}`,
      "Content-Type": "application/json",
      "User-Agent": "uangku-web/1.0",
    };
    const idempotencyKey = payload.idempotencyKey?.trim().slice(0, 256);
    if (idempotencyKey) {
      headers["Idempotency-Key"] = idempotencyKey;
    }

    const requestBody: Record<string, unknown> = {
      from,
      to: payload.to,
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
    };
    const replyTo = payload.replyTo?.trim();
    if (replyTo) {
      requestBody.reply_to = replyTo;
    }
    if (payload.tags && payload.tags.length > 0) {
      requestBody.tags = payload.tags.slice(0, 10).map((tag) => ({
        name: tag.name.trim().slice(0, 256),
        value: tag.value.trim().slice(0, 256),
      }));
    }

    const response = await fetchImpl(RESEND_API_URL, {
      method: "POST",
      headers,
      body: JSON.stringify(requestBody),
    });

    let body: { id?: string; message?: string; name?: string } | null = null;
    try {
      body = (await response.json()) as {
        id?: string;
        message?: string;
        name?: string;
      };
    } catch {
      body = null;
    }

    if (!response.ok) {
      const rawMessage = body?.message ?? `HTTP ${response.status}`;
      const isDomainRestricted =
        response.status === 403 ||
        RESEND_DOMAIN_RESTRICTED_REGEX.test(rawMessage);

      return {
        ok: false,
        provider: "resend",
        code: isDomainRestricted ? "RESEND_DOMAIN_RESTRICTED" : "SEND_FAILED",
        error: isDomainRestricted ? RESEND_DOMAIN_RESTRICTED_ERROR : rawMessage,
      };
    }

    return {
      ok: true,
      provider: "resend",
      id: body?.id,
    };
  } catch {
    return {
      ok: false,
      provider: "resend",
      code: "SEND_FAILED",
      error: "Gagal terhubung ke layanan pengiriman email. Silakan coba lagi.",
    };
  }
}

/**
 * Sends a transactional email via Cloudflare Email Service (when `EMAIL` binding
 * and a verified non-resend domain `EMAIL_FROM` are configured) or Resend REST API.
 *
 * Skips RFC 2606 reserved test domains immediately and gracefully handles Resend
 * sandbox domain restrictions so auth flows never crash or waste quota.
 */
export async function sendEmail(
  runtimeEnv: EmailRuntimeEnv,
  payload: SendEmailPayload,
  fetchImpl: typeof fetch = fetch
): Promise<SendEmailResult> {
  if (isNonDeliverableTestEmail(payload.to)) {
    return {
      ok: false,
      skipped: true,
      provider: "none",
      code: "RESERVED_TEST_DOMAIN",
      error: RESERVED_TEST_DOMAIN_ERROR,
    };
  }

  const from = runtimeEnv.EMAIL_FROM?.trim() || DEFAULT_EMAIL_FROM;
  const resendApiKey = runtimeEnv.RESEND_API_KEY?.trim();

  if (
    runtimeEnv.EMAIL &&
    typeof runtimeEnv.EMAIL.send === "function" &&
    hasVerifiedNonResendFrom(runtimeEnv.EMAIL_FROM)
  ) {
    const cfResult = await sendViaCloudflare(runtimeEnv.EMAIL, from, payload);
    if (cfResult.ok || !resendApiKey) {
      return cfResult;
    }
    // Fall through to Resend if configured
  }

  if (!resendApiKey) {
    return {
      ok: false,
      provider: "noop",
      code: "MISSING_CONFIG",
      error: "Layanan pengiriman email belum dikonfigurasi.",
    };
  }

  return await sendViaResend(resendApiKey, from, payload, fetchImpl);
}
