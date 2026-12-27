# Roadmap & Arsitektur Aplikasi Mobile UangKU (2026)

> **Status dokumen:** Riset teknis & blueprint arsitektur (tanpa mengubah kode sumber).
> **Tanggal verifikasi:** Desember 2026.
> **Referensi domain:** [PRD.md](../PRD.md), [GLOSSARY.md](../../GLOSSARY.md), dan ADR 0001 sampai 0005.

---

## Ringkasan Eksekutif

**Rekomendasi jalur untuk UangKU:** Gunakan strategi **2 tahap**:
1. **Fase 1 (Quick Win, 3 sampai 5 hari):** Rilis **Installable PWA** langsung di atas `vinext` + Cloudflare Workers (manifest, Service Worker, App Shortcut ke `Catatan Suara`, dan perbaikan `MediaRecorder` iOS Safari).
2. **Fase 2 dan 3 (Aplikasi Native):** Ekstrak domain core (`accounting.ts` dan `api-types.ts`) ke `packages/core`, lalu bangun aplikasi **Expo (React Native) SDK 58** dalam monorepo (`apps/web`, `apps/mobile`, `packages/core`) dengan `@better-auth/expo`, `expo-audio`, `expo-sqlite` + TanStack Query, `expo-local-authentication`, `expo-notifications`, dan `expo-widgets`.

**Alasan utama:** UangKU sudah memiliki kontrak REST JSON lengkap, Zod schema murni (`src/lib/api-types.ts`), dan logika akuntansi IDR murni TypeScript (`src/lib/accounting.ts`) tanpa dependensi runtime Cloudflare/Prisma. **Expo** memungkinkan penggunaan ulang logika bisnis dan tipe data secara penuh, mendukung rekaman audio native serta widget layar utama untuk 1-tap `Catatan Suara`, dan menghindari risiko penolakan **Apple App Store Guideline 4.2** yang tinggi pada wrapper web seperti Capacitor.

---

## 1. Audit Kesiapan UangKU untuk Mobile

### 1.1 Aset yang Sudah Siap Dipakai Mobile

| Area | Kondisi Aktual di Repo | Dampak untuk Mobile |
|---|---|---|
| REST JSON API | 22 route handler di `src/app/api/**` (`transactions`, `wallets`, `budgets`, `categories`, `couple`, `voice`, `files`, `dashboard`, `export`, `profile`, `health`) | Dapat langsung dikonsumsi oleh klien PWA, Capacitor, maupun Expo tanpa membangun API layer baru. |
| Core Akuntansi Murni | `src/lib/accounting.ts` (953 baris) murni TypeScript tanpa import eksternal (`calculatePatunganSplit`, `calculateCreationDeltas`, `calculateOneWaySettlementDeltas`, `validatePartnerSettlementRequest`, `calculatePartnerSettlementConfirmDeltas`, `calculateCoupleDashboardSummary`, `calculateBudgetProgress`, `formatIDR`) | Langsung dapat dipindahkan ke `packages/core` untuk validasi optimistik dan kalkulasi UI offline di mobile. |
| Skema Validasi & Tipe | `src/lib/api-types.ts` (187 baris) hanya mengimpor `zod` (`createTransactionItemSchema`, `settleTransactionSchema`, `createWalletSchema`, dll.) | Bisa dipakai bersama antara backend Worker, `apps/web`, dan `apps/mobile` sebagai single source of truth. |
| Mata Uang IDR Integer | Seluruh nominal disimpan sebagai `Int` di `prisma/schema.prisma` tanpa desimal | Tidak ada risiko perbedaan presisi floating-point antar mesin JS/Hermes/SQLite. |
| Pipeline Suara 2-Tahap | `POST /api/voice/transcribe` (Workers AI `@cf/openai/whisper-large-v3-turbo` + fallback `@cf/openai/whisper`) dan `POST /api/voice/categorize` (Gemini `gemini-2.5-flash`) | `ALLOWED_AUDIO_MIME_TYPES` di `src/lib/voice.ts` sudah menerima `audio/m4a`, `audio/x-m4a`, `audio/mp4`, `audio/wav`, `audio/aac`, `audio/ogg`, `audio/webm`, dengan batas `MAX_AUDIO_FILE_SIZE_BYTES = 10 MB`. |
| Infrastruktur Cloudflare | D1 + Prisma v7 (`@prisma/adapter-d1`), R2 (`uangku-storage`), Workers AI binding (`AI`), cron terjadwal di `worker/index.ts` | Biaya operasional tetap rendah dan siap melayani trafik klien web + mobile secara global. |

### 1.2 Penghambat (Blockers) Saat Ini untuk Mobile

| Blocker | Lokasi di Kode | Dampak & Risiko |
|---|---|---|
| Sesi cookie-only tanpa plugin Expo / Bearer | `src/lib/auth.ts` & `src/lib/auth-client.ts` | Hanya memakai `betterAuth()` standar dan `createAuthClient()` dari `better-auth/react`. Belum ada plugin `expo()` dari `@better-auth/expo` maupun `bearer()` dari `better-auth/plugins`. React Native tidak mengelola cookie browser secara otomatis. |
| `trustedOrigins` belum memuat skema deep-link | `src/lib/auth.ts` (`buildTrustedOrigins`) | Hanya mendaftarkan `http://localhost:*`, `http://127.0.0.1:*`, `BETTER_AUTH_URL`, dan `requestOrigin`. Belum ada skema kustom `uangku://` untuk callback OAuth Google atau deep-link native. |
| Belum ada CORS & ekspos header token | `src/app/api/**` | Klien lintas origin (Expo dev / WebView) membutuhkan konfigurasi CORS yang tepat bila memakai Bearer token (terutama mengekspos header `set-auth-token` dari Better Auth). |
| Tidak ada `idempotencyKey` & mutasi D1 berurutan | `prisma/schema.prisma` (`Transaction`), `src/app/api/transactions/route.ts`, `src/app/api/transactions/[id]/settle/route.ts` | Karena D1 menonaktifkan interactive transaction (`transaction: false`), `applyWalletDeltasInD1` dijalankan berurutan setelah update/create. Jika permintaan offline di-retry karena koneksi putus setelah server menulis, risiko **double-debit / double-credit** saldo `Dompet` sangat tinggi, terutama pada `EACH_PAYS` dan `Konfirmasi Pelunasan`. |
| Belum ada PWA Manifest / Service Worker | `src/app/`, `public/` | Tidak ada `app/manifest.ts`, ikon installable, `sw.js`, atau antrean tulis offline di browser. |
| `vinext` SSR tidak bisa langsung diekspor statis | `vite.config.ts`, `next.config.ts` | Aplikasi menggunakan `@cloudflare/vite-plugin` + `vinext()` dengan RSC/SSR (`next.config.ts` kosong tanpa `output: "export"`). Capacitor tidak bisa membungkus output server ini sebagai aset lokal statis tanpa merombak frontend ke SPA/static export atau memakai wrapper `server.url` jarak jauh. |
| Buffer audio di RAM & fallback ekstensi di web | `src/components/uangku/voice-modal.tsx` | Potongan rekaman `MediaRecorder` ditahan penuh di `audioChunksRef.current` (RAM), berisiko hilang jika iOS Safari membunuh tab saat rekaman panjang. Selain itu, ekstensi file selalu jatuh ke `.webm` apabila `audioBlob.type` tidak memuat string `"mp4"` (mis. `audio/x-m4a` atau `audio/aac`). |
| Belum ada Push Notification mobile | `worker/index.ts`, `prisma/schema.prisma` | Saat ini hanya ada rekap email mingguan/bulanan. Belum ada tabel token push perangkat (Expo Push Token / Web Push subscription) atau pemicu notifikasi saat pasangan menekan **"Tandai Sudah Bayar"** pada `Konfirmasi Pelunasan`. |
| Upload gambar belum menerima `image/heic` | `src/lib/storage.ts` | `ALLOWED_IMAGE_MIME_TYPES` hanya mengizinkan `jpeg`, `png`, `webp`, `gif` (maks 5 MB R2 / 2 MB fallback D1). Foto kamera iOS berformat HEIC wajib dikonversi ke JPEG/WebP di sisi mobile sebelum upload `Lampiran Bukti` atau Avatar. |

---

## 2. Perbandingan Head-to-Head (4 Opsi)

| Kriteria | Opsi A: Installable PWA (`vinext`) | Opsi B: Capacitor (Native Shell) | Opsi C: Expo (React Native) Monorepo | Opsi D: Flutter |
|---|---|---|---|---|
| **Effort ke MVP** | Sangat rendah (3 sampai 5 hari) | Sedang (2 sampai 4 minggu jika static SPA; berisiko jika `server.url`) | Menengah (4 sampai 6 minggu) | Tinggi (8 sampai 12 minggu) |
| **Reuse Kode TS UangKU** | 100% (kode yang sama) | ~90% UI + 100% domain (hanya jika diekspor statis) | **~100% domain (`accounting.ts`, `api-types.ts`)**, UI ditulis ulang native | **0%** (`accounting.ts`, Zod, Better Auth client harus ditulis ulang ke Dart) |
| **Rekam Suara (`Catatan Suara`)** | `MediaRecorder` web; perlu penanganan codec iOS (`audio/mp4` vs `webm`) & risiko tab dibunuh di latar belakang | Baik via plugin mic native, namun masih bergantung pada bridge WebView | **Terbaik**: `expo-audio` native (`m4a`/`wav`), hook-first, stabil dan cepat | Terbaik via plugin audio native Dart |
| **Offline Queue (Area Minim Sinyal)** | Terbatas di iOS (tidak ada Background Sync penuh di Safari; storage standalone terpisah) | Baik jika aset lokal + plugin SQLite native | **Terbaik**: `expo-sqlite` + TanStack Query + `NetInfo` + retry otomatis | Terbaik (Drift/Isar/SQLite Dart) |
| **Push Notification** | Android bagus; **iOS wajib Add to Home Screen**, wajib user gesture, **tidak ada silent push** (semua push wajib tampil) | Bagus (APNs/FCM native) | **Terbaik**: `expo-notifications` + Expo Push API via `fetch` dari Cloudflare Workers | Bagus (FCM/APNs) |
| **Widget Layar Utama & Biometrik** | Tidak ada home-screen widget; tidak ada biometrik app-lock native penuh (hanya Passkey/WebAuthn terbatas) | Biometrik bisa via plugin; **widget tidak bisa merender WebView** sehingga butuh ekstensi Swift/Kotlin terpisah | **Sangat baik**: `expo-local-authentication` + `expo-widgets` (iOS SwiftUI & Android Jetpack Compose di SDK 58) | Bagus, tetapi tetap butuh integrasi widget native |
| **Kepatuhan Store (Play Store / App Store)** | Play Store via **TWA** (`assetlinks.json`, tetap kena syarat 12 tester/14 hari untuk akun personal baru); **tidak masuk App Store** | **Risiko tinggi penolakan Apple Guideline 4.2** jika menggunakan `server.url` atau UI terasa seperti situs dibungkus ulang | **Aman**: UI native penuh, performa tinggi, pola navigasi standar iOS & Android | Aman: UI dirender native Skia/Impeller |
| **Risiko Jangka Panjang** | Rendah sebagai pendamping web, kurang memadai sebagai satu-satunya pengalaman mobile utama | Tinggi (beban refactor `vinext` ke static bundle + perawatan plugin bridge + risiko review Apple) | Rendah sampai sedang (ekosistem JS/TS selaras dengan tim web UangKU) | Tinggi untuk tim kecil berbasis TypeScript (dua bahasa & dua model domain) |

### Catatan Khusus per Opsi

#### Opsi A: Installable PWA (`vinext` + Cloudflare Workers)
- **Kelebihan:** Nol biaya store, rilis instan lewat deploy Workers, 100% kode bersama, cocok untuk memvalidasi kebiasaan pengguna mencatat `Catatan Suara` dari layar utama lewat **Web App Manifest Shortcuts** (`/dashboard?voice=1`).
- **Keterbatasan iOS Safari yang wajib diketahui:**
  - Web Push hanya aktif jika PWA sudah ditambahkan ke Home Screen (`display: standalone`) dan diluncurkan dari ikon tersebut.
  - Konteks penyimpanan (cookie sesi & IndexedDB) pada PWA standalone **terpisah total** dari tab Safari biasa; pengguna harus login ulang setelah install.
  - Setiap pesan push di iOS **wajib** menampilkan notifikasi terlihat; tidak ada silent push atau background sync.
  - `MediaRecorder` pada Safari memakai `audio/mp4` (AAC), bukan `audio/webm` (Opus). Rekaman panjang sebaiknya di-flush ke IndexedDB atau OPFS agar tidak hilang saat proses web dibersihkan iOS.
- **TWA di Google Play Store:** Membutuhkan file `/.well-known/assetlinks.json` yang tervalidasi SHA-256 keystore. Jika verifikasi gagal, aplikasi turun kelas menjadi Chrome Custom Tab ber-address-bar.

#### Opsi B: Capacitor (Native Shell)
- Dokumentasi resmi Capacitor menegaskan bahwa `server.url` **hanya untuk live reload saat development**, bukan untuk produksi.
- Karena `UangKu-Web` dibangun dengan `vinext` SSR + RSC di Cloudflare Workers, mengemas UangKU ke Capacitor secara benar mengharuskan pembuatan bundel SPA statis terpisah (membuang keunggulan RSC/SSR `vinext`).
- Jika memaksa memakai `server.url` ke domain produksi, aplikasi sangat rentan ditolak berdasarkan **Apple App Store Review Guideline 4.2 (Minimum Functionality)** karena terdeteksi sebagai wrapper situs web (tampilan web, potensi layar putih saat koneksi lambat, minim nilai native).
- Karena alasan ini, **Opsi B dilewati** dan sumber daya difokuskan langsung ke Opsi A (cepat) lalu Opsi C (native penuh).

#### Opsi C: Expo (React Native) dalam Monorepo
- **Versi & Arsitektur 2026:** Per Desember 2026, rilis stabil terbaru adalah **Expo SDK 58** (rilis Oktober 2026; SDK 59 berada di fase beta). Sejak **Expo SDK 55** (Februari 2026), arsitektur lama resmi dihapus dan **New Architecture wajib aktif** di seluruh SDK 55 sampai 58.
- **Audio Native (`expo-audio`):** Paket lawas `expo-av` sudah **deprecated dan dihapus**. Gunakan `expo-audio` dengan pendekatan hook (`useAudioRecorder`, `useAudioPlayer`) yang otomatis membersihkan resource saat unmount.
- **Styling & Estetika Pelesir (`DESIGN.md` + font `Fredoka`):**
  - `NativeWind v4` (`v4.2.7+`) adalah opsi **paling stabil untuk produksi** saat ini (berbasis Tailwind CSS v3 + `tailwind.config.js`).
  - `NativeWind v5` tersedia sebagai **Release Candidate** (`nativewind@5.0.0-rc.0`, berbasis Tailwind CSS v4, konfigurasi CSS-first `@theme`, menghapus plugin Babel dan berpindah penuh ke Metro `withNativewind` + `@tailwindcss/postcss`). Evaluasi v5 RC hanya setelah kompatibilitas dengan SDK 58 diverifikasi; jika ingin risiko nol pada MVP, pakai **NativeWind v4** atau `StyleSheet` token terpusat.
  - Untuk gaya stiker neo-brutalist UangKU (`#161618`, `#372c44`, `#1e1c36`, outline solid `#111111` 2.5px, offset shadow keras tanpa blur, aksen Kuning Batik `#FFD54F`, Oranye Bata `#E85D26`, Mint Pastel `#8AE8A8`), **offset shadow di Android** sebaiknya diimplementasikan memakai komponen pembungkus `<StickerCard>` (lapisan `<View>` hitam bergeser `+3/+4 px` di belakang kartu utama) agar konsisten di iOS dan Android (karena `elevation` Android menghasilkan bayangan buram, bukan bayangan keras).
  - Font **Fredoka**, **Plus Jakarta Sans**, dan **JetBrains Mono** dimuat lewat `expo-font` (file `.ttf` lokal) sebelum `SplashScreen.hideAsync()`.
  - `Tamagui` opsional jika ingin primitif lintas web+mobile, tetapi untuk MVP lebih cepat memadukan token `DESIGN.md` langsung dengan NativeWind v4 + `<StickerCard>` agar tidak menambah kompleksitas kompilator.
- **Home-Screen Widget untuk 1-Tap `Catatan Suara`:**
  - **`expo-widgets` (SDK 58):** Kini mendukung **Android** (via opsi config plugin `enableAndroid`, dirender ke Jetpack Compose menggunakan `@expo/ui/jetpack-compose` di atas runtime Hermes terisolasi) dan **iOS** (SwiftUI & Live Activities via `@expo/ui/swift-ui`). Membutuhkan development build (tidak jalan di Expo Go).
  - **`react-native-android-widget`:** Alternatif komunitas matang bila membutuhkan task handler Android yang lebih kustom.
  - Catatan penting: widget berjalan di runtime terisolasi (tanpa React hooks/network async penuh), sehingga tombol widget cukup memicu deep-link `uangku://voice?autostart=1` untuk membuka sheet rekam suara secara instan.
- **Push Notifications (`expo-notifications`):** Backend Cloudflare Workers dapat mengirim push langsung via HTTP `fetch` ke **Expo Push Service** (`https://exp.host/--/api/v2/push/send`) tanpa memerlukan Node.js Admin SDK FCM yang berat di Workers. Catatan: remote push Android **tidak berjalan di Expo Go** (sejak SDK 53), sehingga pengujian wajib memakai **EAS Development Build**.

#### Opsi D: Flutter
- Meskipun performa UI Flutter sangat baik, seluruh aset inti UangKU (`accounting.ts`, `api-types.ts`, helper format IDR, `@better-auth/expo`) ditulis dalam TypeScript. Membangun ulang dan menjaga paritas aturan akuntansi **Patungan**, `EACH_PAYS`, dan **Konfirmasi Pelunasan** di dua bahasa (TS dan Dart) meningkatkan risiko drift bug finansial secara signifikan.

---

## 3. Jalur Rekomendasi Bertahap untuk UangKU

```mermaid
flowchart LR
    P1["Fase 1: PWA Quick Win<br/>(3 sampai 5 hari)"] --> P2["Fase 2: Monorepo + Expo MVP<br/>(4 sampai 6 minggu)"]
    P2 --> P3["Fase 3: Offline Sync, Biometrik,<br/>Widget, Push & Store Release<br/>(3 sampai 4 minggu)"]
```

### Fase 1: PWA Quick Win (Tanpa Menunda Produk)
- Tambahkan `src/app/manifest.ts` (`display: "standalone"`, `theme_color: "#161618"`, `background_color: "#161618"`, ikon 192/512/maskable, dan `shortcuts` ke `/dashboard?voice=1` untuk akses cepat `Catatan Suara`).
- Tambahkan Service Worker ringan (`public/sw.js`): strategi **network-first** untuk navigasi HTML SSR `vinext` (mencegah app shell basi lintas deploy) dan **cache-first** untuk aset statis ber-hash (`/_next/static/*`).
- Perbaiki `src/components/uangku/voice-modal.tsx`: deteksi ekstensi berdasarkan MIME (`audio/mp4`, `audio/m4a`, `audio/aac`, `audio/ogg`, `audio/webm`) dan flush potongan `MediaRecorder` secara berkala ke IndexedDB untuk mencegah kehilangan rekaman di iOS Safari.
- Tampilkan panduan ringkas *"Tambahkan ke Layar Utama"* khusus pengguna iOS Safari jika ingin mengaktifkan notifikasi atau akses cepat.

### Fase 2: Ekstraksi Monorepo + Expo MVP (Android & iOS)
- Restrukturisasi repositori menjadi workspace Bun (`packages/core`, `apps/web`, `apps/mobile`).
- Pindahkan `src/lib/accounting.ts`, `src/lib/api-types.ts`, dan `src/lib/defaults.ts` ke `packages/core` tanpa mengubah perilaku domain.
- Integrasikan `@better-auth/expo` (dan opsional `bearer()`) pada backend Cloudflare Workers serta `expo-secure-store` di `apps/mobile`.
- Bangun 4 tab inti sesuai `DESIGN.md`: `Dashboard`, `Transaksi`, `Dompet`, dan `Ruang Pasangan`, ditambah modal/bottom-sheet `Catatan Suara` (`expo-audio` -> `/api/voice/transcribe` -> `/api/voice/categorize` -> `Kartu Konfirmasi`).
- Tambahkan `expo-image-manipulator` untuk mengonversi foto struk/avatar HEIC dari iOS menjadi JPEG (maks 1600px, < 2 MB) agar lolos validasi `ALLOWED_IMAGE_MIME_TYPES` di `src/lib/storage.ts`.

### Fase 3: Offline-First, Keamanan, Widget, Push & Rilis Store
- **Offline-first queue:** `expo-sqlite` + TanStack Query + `idempotencyKey` + guard atomik di D1 untuk area minim sinyal (supermarket/basement).
- **App Lock Biometrik:** `expo-local-authentication` (Face ID / Touch ID / Sidik Jari) saat aplikasi kembali dari background setelah jeda tertentu (mis. 60 detik), dengan fallback PIN perangkat.
- **Widget Layar Utama 1-Tap Suara:** `expo-widgets` (Android Jetpack Compose + iOS SwiftUI) dengan tombol utama `Catat Suara` yang membuka `uangku://voice?autostart=1` serta ringkasan saldo/status `Patungan` terbaru dari snapshot lokal.
- **Push Notifications:** Tambah tabel `PushToken` di `prisma/schema.prisma`, kirim push dari Worker via Expo Push API saat:
  - Pasangan menekan **"Tandai Sudah Bayar"** (`PENDING_CONFIRMATION`) pada `Konfirmasi Pelunasan`.
  - Pasangan menekan **"Konfirmasi Terima"** atau **"Tolak"`.
  - Transaksi `Patungan` / `EACH_PAYS` baru dicatat.
  - Ringkasan `Anggaran` >= 75% atau >= 100%.
- **Checklist Rilis Store:**
  - **Google Play:** Daftarkan akun developer ($25 sekali bayar), siapkan Privacy Policy & Data Safety (tegas menjelaskan audio tidak disimpan di server sesuai ADR 0001 dan tanpa integrasi bank), jalankan **Closed Test dengan minimal 12 tester selama 14 hari berturut-turut** (wajib untuk akun personal baru pasca November 2023), lalu ajukan produksi via `eas submit`.
  - **Apple App Store:** Daftarkan Apple Developer Program ($99/tahun), sertakan `NSMicrophoneUsageDescription`, `NSFaceIDUsageDescription`, dan `NSCameraUsageDescription`/`NSPhotoLibraryUsageDescription` berbahasa Indonesia, siapkan akun demo untuk reviewer (termasuk pasangan contoh di `Ruang Pasangan`), pastikan UI native murni (bebas tautan web clutter), lalu rilis via TestFlight & `eas submit`.

---

## 4. Blueprint Implementasi Konkret

### 4.1 Struktur Target Monorepo (`bun` workspaces)

```text
uangku/
├── package.json                  # workspaces: ["apps/*", "packages/*"]
├── biome.jsonc                   # aturan Ultracite / Biome bersama
├── packages/
│   └── core/
│       ├── package.json          # "@uangku/core" (dependensi: zod saja)
│       └── src/
│           ├── accounting.ts     # dipindah dari src/lib/accounting.ts
│           ├── api-types.ts      # dipindah dari src/lib/api-types.ts
│           ├── defaults.ts       # default Dompet & Kategori Indonesia
│           ├── tokens.ts         # warna Pelesir (#FFD54F, #E85D26, #8AE8A8, #161618)
│           └── index.ts
├── apps/
│   ├── web/                      # kode UangKu-Web saat ini (vinext + Workers + D1 + R2)
│   │   ├── prisma/schema.prisma  # tambah idempotencyKey & model PushToken
│   │   ├── migrations/
│   │   ├── worker/index.ts
│   │   └── src/app/
│   │       ├── manifest.ts       # Fase 1: PWA manifest
│   │       └── api/              # impor skema & kalkulasi dari @uangku/core
│   └── mobile/                   # Expo SDK 58 + Expo Router
│       ├── app.json              # scheme: "uangku", plugins: expo-audio, expo-widgets, dll.
│       ├── eas.json              # profil development, preview, production
│       ├── assets/fonts/         # Fredoka, PlusJakartaSans, JetBrainsMono (.ttf)
│       ├── src/
│       │   ├── app/
│       │   │   ├── _layout.tsx   # SQLiteProvider, QueryClientProvider, BiometricGate
│       │   │   ├── (auth)/       # login, register
│       │   │   ├── (tabs)/       # dashboard, transactions, wallets, couple
│       │   │   └── voice.tsx     # modal sheet / target deep-link uangku://voice
│       │   ├── components/       # StickerCard, PillButton, VoiceDraftSheet
│       │   ├── db/               # skema expo-sqlite & offline_mutations queue
│       │   ├── lib/
│       │   │   ├── auth-client.ts
│       │   │   ├── api.ts        # wrapper fetch + Cookie/Bearer + Idempotency-Key
│       │   │   └── sync.ts       # flusher antrean offline + handler konflik
│       │   └── widgets/          # definisi expo-widgets (QuickVoiceWidget)
```

### 4.2 Integrasi Better Auth Mobile (`@better-auth/expo` + `expo-secure-store`)

#### A. Perubahan Backend (`apps/web/src/lib/auth.ts`)
Tambahkan plugin `expo()` dan skema deep-link `uangku://` ke `trustedOrigins`. Opsi plugin `bearer()` juga bisa disertakan bila ingin mendukung header `Authorization: Bearer <token>` selain cookie mobile dari `expoClient`.

```ts
import { expo } from "@better-auth/expo";
// opsional jika juga mengizinkan header Authorization: Bearer
import { bearer } from "better-auth/plugins";

function buildTrustedOrigins(
  configuredUrl?: string,
  requestOrigin?: string
): string[] {
  const origins = new Set<string>([
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:8787",
    "http://127.0.0.1:8787",
    "uangku://", // skema produksi di app.json
  ]);

  if (configuredUrl) {
    try {
      origins.add(new URL(configuredUrl).origin);
    } catch {
      // abaikan URL tidak valid
    }
  }
  if (requestOrigin) {
    try {
      origins.add(new URL(requestOrigin).origin);
    } catch {
      // abaikan origin tidak valid
    }
  }

  return Array.from(origins);
}

// Di dalam betterAuth({ ... }):
// plugins: [expo(), bearer()],
```

> **Catatan keamanan:** Jangan meninggalkan wildcard `exp://**` pada konfigurasi produksi; batasi `exp://` hanya saat `NODE_ENV === "development"` jika diperlukan untuk dev server lokal. Jika memakai `bearer()` di klien lintas origin, pastikan CORS mengekspos header `set-auth-token` agar token hasil login dapat dibaca oleh klien.

#### B. Konfigurasi Expo (`apps/mobile/app.json`)

```json
{
  "expo": {
    "name": "UangKU",
    "slug": "uangku",
    "scheme": "uangku",
    "android": {
      "package": "id.uangku.app"
    },
    "ios": {
      "bundleIdentifier": "id.uangku.app"
    },
    "plugins": [
      "expo-router",
      "expo-secure-store",
      [
        "expo-audio",
        {
          "microphonePermission": "Izinkan UangKU mengakses mikrofon untuk fitur Catatan Suara."
        }
      ],
      [
        "expo-local-authentication",
        {
          "faceIDPermission": "Izinkan UangKU menggunakan Face ID untuk mengunci catatan keuanganmu."
        }
      ],
      "expo-sqlite",
      "expo-notifications",
      [
        "expo-widgets",
        {
          "enableAndroid": true
        }
      ]
    ]
  }
}
```

#### C. Klien Auth & Fetch Terproteksi (`apps/mobile/src/lib/auth-client.ts` & `api.ts`)

```ts
import { expoClient } from "@better-auth/expo/client";
import { createAuthClient } from "better-auth/react";
import * as SecureStore from "expo-secure-store";

export const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL!;

export const authClient = createAuthClient({
  baseURL: API_BASE_URL,
  plugins: [
    expoClient({
      scheme: "uangku",
      storagePrefix: "uangku",
      storage: SecureStore,
    }),
  ],
});

// Helper request ke API kustom UangKU (mengikuti pola resmi @better-auth/expo):
export async function apiFetch(path: string, init: RequestInit = {}) {
  const cookie = authClient.getCookie();
  const headers = new Headers(init.headers);
  if (cookie) {
    headers.set("Cookie", cookie);
  }
  return fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
    // wajib "omit" agar tidak bentrok dengan header Cookie manual
    credentials: "omit",
  });
}
```

Kabar baiknya: `getSessionFromRequest(request)` di `apps/web/src/lib/auth.ts` sudah memanggil `auth.api.getSession({ headers: request.headers })`. Jadi seluruh 22 API route langsung mengenali sesi dari header `Cookie` yang dikirim oleh `apiFetch` maupun `Authorization: Bearer` (jika plugin `bearer()` diaktifkan).

### 4.3 Alur Mobile `Catatan Suara` (Native -> Whisper -> Gemini -> Konfirmasi)

```mermaid
sequenceDiagram
    participant U as Pengguna
    participant W as Widget / App
    participant A as expo-audio (m4a/wav)
    participant S1 as POST /api/voice/transcribe
    participant S2 as POST /api/voice/categorize
    participant Q as Offline Queue (expo-sqlite)
    participant DB as POST /api/transactions

    U->>W: Tap 1-Tap "Catat Suara" (uangku://voice?autostart=1)
    W->>A: Rekam mono 16kHz / AAC 48kbps (maks 60 detik)
    A-->>W: URI file lokal (m4a)
    alt Online
        W->>S1: multipart/form-data field "audio" (Cookie dari SecureStore)
        S1-->>W: { transcript, model: "whisper-large-v3-turbo" }
        W->>S2: { transcript, clientDate: "YYYY-MM-DD" }
        S2-->>W: { drafts: VoiceDraftTransaction[] }
        W-->>U: Bottom-Sheet Kartu Konfirmasi (edit/hapus draft)
        U->>W: Tap "Simpan Semua"
        W->>DB: Payload + header Idempotency-Key
    else Offline (di minimarket / basement)
        W->>Q: Simpan file URI audio lokal + metadata antrean
        W-->>U: Badge "Menunggu Sinyal" (tidak pernah auto-save saldo)
        Note over Q,DB: Saat online, jalankan transkrip -> kategorisasi -> notifikasi lokal agar pengguna tetap mengonfirmasi Kartu Konfirmasi sebelum simpan.
    end
```

**Detail kritis Workers AI Whisper & ukuran audio:**
1. **Dukungan format:** Model `@cf/openai/whisper-large-v3-turbo` di Cloudflare Workers AI menerima audio berformat standar (MP3, WAV, M4A, OGG, FLAC, WebM, Opus) dan `src/lib/voice.ts` sudah mengizinkan `audio/m4a`, `audio/x-m4a`, `audio/mp4`, `audio/wav`, dan `audio/aac`.
2. **Batas memori Worker 128 MB & ekspansi base64 (~33%):** Di `src/lib/voice.ts`, byte audio dikonversi ke string base64 untuk model utama (`whisper-large-v3-turbo`) dan `Array.from(bytes)` (array angka JSON yang jauh lebih besar di RAM) untuk fallback `@cf/openai/whisper`. Mengirim file WAV mentah 8 sampai 10 MB sangat berisiko memicu error payload/OOM di Worker.
3. **Pengaturan rekaman wajib di `expo-audio`:** Rekam dalam profil suara terkompresi (**AAC `m4a`, mono 1 channel, sample rate 16 kHz, bitrate 32 sampai 48 kbps**). Satu menit rekaman hanya berukuran ~240 sampai 360 KB, jauh di bawah batas payload dan sangat cepat diunggah pada jaringan seluler Indonesia. Batasi durasi default 60 sampai 90 detik; jika nanti mendukung rekaman panjang, terapkan **chunking ~1 MB** sebelum dikirim ke `env.AI.run(...)`.
4. **Hapus file lokal:** Segera hapus file `.m4a` temporer di cache perangkat setelah transkripsi selesai agar konsisten dengan prinsip privasi ADR 0001 (audio tidak disimpan permanen).

### 4.4 Desain Offline-First Queue (Aman untuk Minimarket, `EACH_PAYS` & `Konfirmasi Pelunasan`)

Karena Cloudflare D1 tidak mendukung interactive transaction (`transaction: false`), ketahanan sinkronisasi offline bertumpu pada **3 lapis pengaman**:

#### Lapis 1: Antrean Persisten Lokal (`expo-sqlite`)

```sql
CREATE TABLE IF NOT EXISTS offline_mutations (
  id TEXT PRIMARY KEY,              -- UUID v4, juga dikirim sebagai Idempotency-Key
  endpoint TEXT NOT NULL,           -- contoh: "/api/transactions" atau "/api/transactions/{id}/settle"
  method TEXT NOT NULL,             -- "POST" | "PATCH" | "DELETE"
  payload TEXT NOT NULL,            -- JSON body
  expected_debt_status TEXT,        -- untuk settle: "UNPAID" | "PENDING_CONFIRMATION"
  status TEXT NOT NULL DEFAULT 'PENDING', -- PENDING | SYNCING | CONFLICT | FAILED
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS cached_snapshots (
  key TEXT PRIMARY KEY,             -- "dashboard", "wallets", "categories", "couple"
  json_body TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
```

#### Lapis 2: `Idempotency-Key` di Server & D1
- Tambahkan tabel ringan `IdempotencyRecord` (atau kolom unik `idempotencyKey String? @unique` pada `Transaction`):
  - `key` (`@id`), `userId`, `endpoint`, `statusCode`, `responseJson`, `createdAt`.
- Ketika klien mengirim `POST /api/transactions` dengan header `Idempotency-Key: <uuid>`, Worker memeriksa tabel tersebut terlebih dulu. Jika sudah ada dan dimiliki `userId` yang sama, langsung kembalikan `responseJson` tersimpan tanpa memanggil `applyWalletDeltasInD1` lagi.
- Ini mencegah **double-debit / double-credit** ketika sinyal 4G terputus tepat setelah server selesai menulis ke D1 namun sebelum HTTP 200 sampai ke HP pengguna.

#### Lapis 3: Resolusi Konflik untuk `EACH_PAYS` & `Konfirmasi Pelunasan`

| Skenario Offline | Risiko | Aturan Penyelesaian Aman |
|---|---|---|
| Pengeluaran pribadi / `TRANSFER` / `Patungan` baru (`POST /api/transactions`) | Retry duplikat atau saldo lokal sementara meleset | Aman diantrekan dengan `Idempotency-Key`. Saldo ditampilkan dengan label *"Perkiraan offline"* di atas snapshot terakhir; saat sinkron, saldo definitif diambil ulang dari server (`invalidateQueries`). |
| `EACH_PAYS` dibuat saat offline | Salah satu `Dompet` (milik pengguna atau `partnerWalletId`) sudah diarsipkan/dihapus oleh pasangan saat offline | Server memvalidasi ulang `assertWalletUsableByUser` dan `resolvePartnerWalletForEachPays`. Jika gagal (400/404/409), server menolak seluruh mutasi sebelum mengubah saldo; klien menandai baris antrean sebagai `CONFLICT` dan meminta pengguna memilih ulang `Dompet`. |
| `Konfirmasi Pelunasan` (`MARK_PAID`, `CONFIRM`, `REJECT`) | Pasangan sudah menekan `REJECT` atau memodifikasi transaksi, atau `Ruang Pasangan` berubah ke `ARCHIVED` | Gunakan **conditional atomic update** di D1: `prisma.transaction.updateMany({ where: { id, debtStatus: expectedStatus }, data: { debtStatus: nextStatus } })`. Hanya jalankan `applyWalletDeltasInD1` jika `count === 1`! Jika `count === 0`, kembalikan **HTTP 409 Conflict** agar mutasi ganda mustahil terjadi. |
| `Catatan Suara` direkam offline | Audio belum ditranskripsi menjadi draft | Sesuai prinsip human-in-the-loop (ADR 0001), **jangan auto-save transaksi** saat sinyal kembali. Simpan file audio lokal di SQLite/FileSystem, proses Whisper + Gemini di background saat online, lalu kirim notifikasi lokal *"Draft Catatan Suara siap dikonfirmasi"*. |

### 4.5 Estimasi Timeline & Rincian Biaya (2026)

| Fase | Estimasi Durasi | Catatan Eksekusi |
|---|---|---|
| **Fase 1: PWA Quick Win** | 3 sampai 5 hari kerja | Manifest, ikon, Service Worker, shortcut suara, perbaikan chunk `MediaRecorder`. |
| **Fase 2: Monorepo + Expo MVP** | 4 sampai 6 minggu | Ekstrak `@uangku/core`, `@better-auth/expo`, 4 tab UI Pelesir, `expo-audio`, Bottom-Sheet `Kartu Konfirmasi`, konversi HEIC->JPEG. |
| **Fase 3: Offline, Widget, Push & Rilis** | 3 sampai 4 minggu | `IdempotencyRecord`, conditional settle guard, `expo-sqlite` queue, biometrik, `expo-widgets`, Expo Push, closed test Play Store (14 hari berjalan paralel) & review App Store. |

| Komponen Biaya | Tier Gratis | Tier Berbayar | Catatan |
|---|---|---|---|
| **Cloudflare Workers + D1 + R2 + Workers AI** | Free tier sudah dipakai UangKU saat ini | Workers Paid mulai bila melewati kuota | Cek konsumsi neuron harian Whisper bila jumlah pengguna melonjak. |
| **Google AI Studio (`gemini-2.5-flash`)** | Free tier rate-limited | Pay-as-you-go sesuai token | Hanya dipanggil pada `POST /api/voice/categorize`. |
| **Expo SDK & Build Lokal** | **$0** (open-source, build lokal di Mac/Linux/CI gratis) | - | Build iOS lokal tetap membutuhkan macOS / Xcode. |
| **Expo EAS Build & Submit** | **$0/bulan**: 15 build Android + 15 build iOS/bulan (antrean prioritas rendah, timeout 45 menit, tanpa risiko overage) | Starter **$19/bulan** (+$45 kredit build); Production **$199/bulan** (+$225 kredit build) | Free tier cukup untuk MVP dan rilis awal tim kecil. |
| **Google Play Developer Console** | - | **$25 USD sekali bayar** (tanpa perpanjangan tahunan) | Akun personal baru (pasca Nov 2023) wajib closed test **12 tester selama 14 hari beruntun** sebelum produksi. |
| **Apple Developer Program** | - | **$99 USD/tahun** | Wajib untuk distribusi App Store, TestFlight, APNs push, dan signing iOS widget. |
| **Total Tahun Pertama (MVP + Rilis Kedua Store)** | $0 (PWA saja) | **~$124 USD/tahun pertama** ($25 + $99), lalu **$99 USD/tahun** | Dengan asumsi memakai EAS Free tier dan infrastruktur Cloudflare free tier. |

---

## 5. Referensi Resmi Terverifikasi

- **Expo Audio (`expo-audio`):** https://docs.expo.dev/versions/latest/sdk/audio/
- **Expo Widgets (`expo-widgets`, dukungan Android & iOS):** https://docs.expo.dev/versions/latest/sdk/widgets/
- **Expo SQLite (`expo-sqlite`):** https://docs.expo.dev/versions/latest/sdk/sqlite/
- **Expo Notifications (`expo-notifications`):** https://docs.expo.dev/versions/latest/sdk/notifications/
- **Expo Local Authentication (`expo-local-authentication`):** https://docs.expo.dev/versions/latest/sdk/local-authentication/
- **Expo Pricing (EAS Build/Submit Free & Paid):** https://expo.dev/pricing
- **Better Auth Expo Integration (`@better-auth/expo`):** https://www.better-auth.com/docs/integrations/expo
- **Better Auth Bearer Plugin:** https://www.better-auth.com/docs/plugins/bearer
- **Cloudflare Workers AI (`@cf/openai/whisper-large-v3-turbo`):** https://developers.cloudflare.com/workers-ai/models/whisper-large-v3-turbo/
- **Capacitor Configuration (`server.url` dev-only warning):** https://capacitorjs.com/docs/config
- **NativeWind Installation Docs:** https://www.nativewind.dev/docs/getting-started/installation
- **Apple App Store Review Guidelines (Guideline 4.2 Minimum Functionality):** https://developer.apple.com/app-store/review/guidelines/
- **Apple Developer Program Enrollment ($99/yr):** https://developer.apple.com/programs/enroll/
- **Apple Web Push Notifications for Web Apps:** https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers
- **Google Play Console Registration Fee ($25 one-time):** https://support.google.com/googleplay/android-developer/answer/6112435
- **Google Play App Testing Requirements (12 testers / 14 days):** https://support.google.com/googleplay/android-developer/answer/14151465
