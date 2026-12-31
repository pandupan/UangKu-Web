# UangKU — Product Requirements Document (PRD)

## 1. Overview & Vision

**UangKU** adalah aplikasi web pencatatan keuangan pribadi dan pasangan berbahasa Indonesia (mata uang **IDR / Rupiah**, bilangan bulat tanpa desimal) yang menggabungkan kemudahan **Catatan Suara berbasis AI** dengan pencatatan manual terstruktur, pengelolaan **Multi-Dompet**, **Hutang & Piutang**, serta **Ruang Pasangan** untuk transparansi keuangan bersama — seluruhnya **100% manual/suara tanpa integrasi bank atau API perbankan eksternal**.

Visual UangKU mengusung tema **playful neo-brutalist bergaya stiker ilustrasi Indonesia** terinspirasi dari Pelesir (`example-web1.jpeg` & `example-web2.jpeg`): latar belakang gelap bertekstur (`#161618` pola `+`, `#372c44` plum malam berbintik, `#1e1c36` kontur topografi navy), outline hitam tebal (`2–3px`), aksen **Kuning Batik (`#FFD54F`)**, **Oranye Bata (`#E85D26`)**, **Mint Pastel (`#8AE8A8`)**, navbar pil putih ber-border hitam, tipografi bulat tebal, serta komponen **affectUI (Free MIT)** untuk interaksi AI (thinking loader, pipeline trace, kartu konfirmasi/approval, KPI charts, dan kontrol UI).

---

## 2. Canonical Domain Terms & Architecture Decisions

Seluruh istilah kode, UI, dan database wajib merujuk pada [GLOSSARY.md](../GLOSSARY.md) serta 5 ADR:
- [ADR 0001](adr/0001-two-stage-voice-pipeline.md): Two-stage voice pipeline (Cloudflare Workers AI Whisper STT -> Gemini Flash LLM -> Kartu Konfirmasi; audio tidak disimpan di R2, hanya Lampiran Bukti opsional & Avatar di R2).
- [ADR 0002](adr/0002-prisma-v7-with-cloudflare-d1.md): Cloudflare D1 + Prisma v7 (`7.10.1`) & `@prisma/adapter-d1` (`runtime = "cloudflare"`).
- [ADR 0003](adr/0003-better-auth-on-cloudflare-d1.md): Better Auth berjalan di Cloudflare Workers + D1 (`transaction: false`, per-request instantiation).
- [ADR 0004](adr/0004-nextjs-runtime-vinext-on-workers.md): Next.js App Router on Cloudflare Workers via `vinext` (fallback terdokumentasi ke `@opennextjs/cloudflare` hanya bila ada blocker kompatibilitas awal).
- [ADR 0005](adr/0005-debt-and-split-accounting-model.md): Model akuntansi Hutang, Piutang, Patungan, dan Konfirmasi Pelunasan.

---

## 3. Core Features & Functional Requirements

### 3.1 Autentikasi & Profil (Better Auth on Cloudflare Workers + D1)
- Registrasi (Nama, Email, Password), Login, Logout, sesi cookie HTTP-only.
- Pengaturan profil termasuk unggah **Avatar** opsional ke **Cloudflare R2** (`/api/files/[key]`).
- Saat registrasi pertama, sistem otomatis men-seed:
  - 1 **Dompet** default: `Tunai` (saldo awal `Rp 0`, tipe `CASH`, privat).
  - **Kategori** bawaan berbahasa Indonesia:
    - Pengeluaran: `Makan & Minum`, `Transportasi`, `Belanja`, `Tagihan`, `Hiburan`, `Kesehatan`, `Lainnya`.
    - Pemasukan: `Gaji`, `Bonus`, `Hadiah`, `Lainnya`.
  - Pengguna bebas menambah, mengubah, atau menghapus kategori kustom miliknya.

### 3.2 Multi-Dompet, Transaksi, Transfer & Anggaran
- **Dompet**: CRUD Dompet dengan nama, tipe (`CASH`, `BANK`, `EWALLET`, `SHARED`), saldo awal/berjalan (integer IDR), warna/ikon, serta toggle `isSharedWithPartner` (default `false` untuk dompet pribadi; selalu `true` untuk **Dompet Bersama** di dalam **Ruang Pasangan**).
- **Transaksi**:
  - Jenis: `INCOME` (Pemasukan), `EXPENSE` (Pengeluaran), `TRANSFER` (Transfer antar Dompet), `DEBT` (Hutang), `RECEIVABLE` (Piutang).
  - Field: nominal (integer IDR > 0), **Dompet** asal (dan **Dompet** tujuan untuk Transfer), **Kategori**, tanggal, deskripsi/catatan, **Lampiran Bukti** (foto struk/bukti opsional di R2), flag `isCoupleShared`, serta metadata Hutang/Piutang/Patungan bila relevan.
  - **Transfer** mengurangi Dompet asal dan menambah Dompet tujuan **tanpa** dihitung dalam total Pemasukan ataupun total Pengeluaran.
  - Edit & Hapus Transaksi wajib membalikkan (revert) dan menghitung ulang mutasi saldo Dompet dengan akurat.
- **Anggaran**: Batas pengeluaran bulanan opsional per **Kategori** (per bulan `YYYY-MM`) dengan progress bar dan peringatan warna (hijau < 75%, kuning 75–99%, oranye/merah >= 100%).

### 3.3 Hutang, Piutang & Konfirmasi Pelunasan (ADR 0005)
- Menyatu di dalam daftar **Transaksi** (bisa difilter cepat: Semua, Pengeluaran, Pemasukan, Transfer, Hutang, Piutang, Belum Lunas).
- Tanpa fitur jatuh tempo & tanpa cicilan parsial — cukup catat:
  - **Kontak/Pihak** (nama orang luar atau otomatis terhubung ke akun pasangan jika transaksi di dalam **Ruang Pasangan**),
  - nominal, catatan, dan status (`UNPAID` / `PENDING_CONFIRMATION` / `SETTLED`).
- **Aturan Mutasi Saldo (Skenario 3 — Wajib Tepat 100%)**:
  1. **Piutang (Menghutangi pihak luar)**:
     - Saat dicatat: langsung **mengurangi** saldo Dompet pemberi sebesar nominal.
     - Saat ditandai `Lunas` (pilih Dompet tujuan penerimaan): **menambah** saldo Dompet tujuan sebesar nominal.
  2. **Hutang (Berhutang ke pihak luar / Paylater)**:
     - Saat dicatat: **tidak mengubah** saldo Dompet.
     - Saat ditandai `Lunas` (pilih Dompet pembayaran): **mengurangi** saldo Dompet pembayaran sebesar nominal.
  3. **Hutang / Piutang antar Pasangan (Konfirmasi Pelunasan Dua Arah)**:
     - Pihak yang berhutang memilih Dompet pembayaran (+ opsional unggah **Lampiran Bukti** ke R2) dan klik **"Tandai Sudah Bayar"** -> status berubah ke `PENDING_CONFIRMATION`.
     - Pasangan penerima melihat permintaan di tab/notifikasi Konfirmasi, memilih Dompet penerima, lalu klik **"Konfirmasi Terima"** (atau Tolak jika salah) -> hanya setelah dikonfirmasi barulah Dompet pembayar berkurang, Dompet penerima bertambah, dan status kedua sisi menjadi `SETTLED` (`Lunas`).

### 3.4 Ruang Pasangan (Couple Space — Model Hybrid)
- **Pairing**: Pengguna dapat membuat **Ruang Pasangan** (menghasilkan kode undangan 6–8 karakter unik & link undangan) atau bergabung memakai kode pasangan. Satu Ruang Pasangan berisi maksimal 2 pengguna aktif.
- **Privasi Hybrid**:
  - **Dompet Pribadi** bersifat privat secara default; pemilik bisa menyalakan toggle *"Bagikan ke Pasangan"* jika ingin saldo & transaksinya ikut masuk ringkasan bersama.
  - **Dompet Bersama** terlihat & bisa dipakai transaksi oleh kedua pasangan.
- **Patungan (Split Bill)**:
  - Saat mencatat pengeluaran di Ruang Pasangan, pengguna bisa mengaktifkan **Patungan** (default **50/50**, mendukung **Porsi Kustom** nominal per pasangan selama total porsi == nominal transaksi).
  - Contoh validasi wajib:
    - A punya saldo `Rp 1.000.000`, B punya saldo `Rp 1.000.000` (Total berdua `Rp 2.000.000`).
    - A bayar makan berdua `Rp 100.000` (50/50) dari Dompet A:
      - Dompet A menjadi `Rp 900.000`; Dompet B tetap `Rp 1.000.000`.
      - Otomatis terbentuk 1 pasangan relasi: **Piutang A ke B (`+Rp 50.000`)** & **Hutang B ke A (`-Rp 50.000`)**.
      - **Dashboard Ruang Pasangan**:
        - **Total Uang Bersama** = `Rp 1.900.000` (penjumlahan saldo semua Dompet Bersama + Dompet Pribadi yang dibagikan, tanpa double-count).
        - **Total Pengeluaran Bersama** = `Rp 100.000` (bukan `Rp 150.000` / `Rp 200.000`).
        - **Status Patungan Bersih**: *"B berhutang Rp 50.000 ke A"*.
    - Saat B melunasi `Rp 50.000` dan A mengonfirmasi terima:
      - Dompet B -> `Rp 950.000`, Dompet A -> `Rp 950.000`.
      - Total Uang Bersama tetap `Rp 1.900.000`; Total Pengeluaran Bersama tetap `Rp 100.000`; Hutang/Piutang -> `Lunas`.
- **Unpair (Arsip Ruang Pasangan)**:
  - Salah satu pasangan dapat keluar dari Ruang Pasangan kapan saja.
  - Status Ruang Pasangan menjadi `ARCHIVED`: riwayat transaksi bersama & Dompet Bersama tetap dapat dibaca (read-only archive) oleh kedua akun, tidak dihapus, dan sisa Hutang/Piutang yang belum lunas tetap terlihat dan dapat dilunasi manual satu arah.

### 3.5 Catatan Suara AI (Two-Stage Pipeline: Cloudflare Whisper -> Gemini Flash)
- **Akses Cepat**: Tombol rekam suara (FAB / pill CTA mencolok) tersedia di Dashboard & header navigasi; mendukung rekaman via `MediaRecorder` (`audio/webm` / `audio/mp4` / `audio/ogg`) + opsi input teks langsung (fallback jika mikrofon tidak tersedia/saat E2E test).
- **Tahap 1 — STT (Cloudflare Workers AI Whisper)**:
  - Audio dikirim ke `POST /api/voice/transcribe` -> diteruskan ke `env.AI.run("@cf/openai/whisper-large-v3-turbo", ...)` dengan hint Bahasa Indonesia (`language: "id"`).
  - Audio **tidak disimpan** di R2 (langsung dibuang setelah transkrip selesai).
  - Transkrip tampil ke pengguna dan bisa diedit cepat sebelum lanjut (atau langsung lanjut otomatis ke Tahap 2 dengan tombol edit ulang).
- **Tahap 2 — Kategorisasi LLM (Google AI Studio — Gemini Flash)**:
  - Teks transkrip + daftar **Dompet**, **Kategori**, dan info **Pasangan** milik pengguna dikirim ke `POST /api/voice/categorize` menggunakan `GOOGLE_AI_STUDIO_API_KEY` (model Gemini Flash Lite dengan Structured Output JSON schema; urutannya ada di ADR 0008).
  - Mendukung **multi-transaksi dalam satu kalimat** Bahasa Indonesia santai/slang (mis. *"tadi beli kopi susu 25rb pakai GoPay, terus bayarin makan siang bareng pasangan 100rb patungan 50 50, sama Budi pinjam 50rb"* -> menghasilkan 3 **Draft Transaksi AI**: 1 Expense, 1 Patungan 50/50, 1 Piutang ke Budi).
- **Tahap 3 — Kartu Konfirmasi (affectUI Approval Card)**:
  - Tampilkan proses pipeline secara transparan menggunakan pola **affectUI** (Thinking Loader / Tool Step status: *"Mentranskrip suara (Whisper)..."* -> *"Mengelompokkan transaksi (Gemini)..."* -> *"Menunggu Konfirmasi Kamu"*).
  - Pengguna bisa mengubah nominal, dompet, kategori, jenis, atau menghapus draft sebelum menekan **"Simpan Semua"** (tidak pernah auto-save tanpa konfirmasi!).

---

## 4. Technical Architecture & Stack

| Layer | Technology | Notes |
|---|---|---|
| Framework | Next.js (App Router) on **vinext** | Native Cloudflare Workers (`workerd`), fallback terdokumentasi ke `@opennextjs/cloudflare` bila diperlukan |
| Runtime / Pkg | **Bun** | Package manager, script runner, test runner |
| Hosting | **Cloudflare Workers** | `wrangler.jsonc`, `compatibility_flags: ["nodejs_compat"]`, `observability` logs & traces enabled |
| Database | **Cloudflare D1** + **Prisma v7 (`7.10.1`)** | `@prisma/adapter-d1`, `runtime = "cloudflare"`, SQL migrations applied via Wrangler D1 |
| Storage | **Cloudflare R2** | Optional receipt/proof photos & user avatars (validasi mime & max 5MB) |
| Auth | **Better Auth** on Workers + D1 | Email/Password + HTTP-only cookie sessions, per-request instantiation, `transaction: false` |
| Voice STT | **Cloudflare Workers AI** | `@cf/openai/whisper-large-v3-turbo` (free daily neurons) |
| Voice LLM | **Google AI Studio (Gemini)** | `gemini-3.1-flash-lite` lebih dulu, tiga model cadangan (ADR 0008), via `@google/genai` SDK, `GOOGLE_AI_STUDIO_API_KEY` in `.dev.vars` & Worker Secrets |
| UI & Design | **Stitch (`DESIGN.md`)** + **affectUI (Free MIT)** + **Tailwind CSS** | Tema Pelesir (playful neo-brutalist dark sticker aesthetic) |
| Lint/Format | **Ultracite (Biome)** | Zero-config strict Biome preset (`bun run lint`, `bun run format`) |
| Testing | **Bun unit tests** + **Playwright E2E** | Accounting invariants unit tests + full E2E flows (auth, wallet, transaction, debt/receivable, couple split & settlement confirmation, voice pipeline) |
| VCS | **GitHub** (`pandupan/UangKu-Web`, Private) | Clean commits, no secrets committed |

---

## 5. Core Screens (To Be Designed First in Stitch)

1. **Dashboard Pribadi**: Navbar pil putih bergaya Pelesir + tombol rekam suara pil mencolok, kartu Total Saldo (Kuning Batik / Mint), kartu cepat Pemasukan/Pengeluaran/Hutang-Piutang bulan ini, grafik tren pengeluaran & ringkasan Anggaran, daftar Transaksi terbaru.
2. **Dashboard Ruang Pasangan (Couple Space)**: Kartu Total Uang Bersama & Total Pengeluaran Bersama, status Patungan bersih (*siapa menalangi siapa*), banner permintaan **Konfirmasi Pelunasan** (dengan tombol Konfirmasi Terima), grafik perbandingan pengeluaran berdua, dan daftar Transaksi/Dompet Bersama.
3. **Modal / Sheet Catatan Suara AI + Kartu Konfirmasi**: Rekam audio dengan gelombang/status animasi, indikator pipeline 2-tahap (Whisper STT -> Gemini LLM ala affectUI), tampilan transkrip yang bisa diedit, dan **Kartu Konfirmasi** berisi 1 atau banyak draft transaksi dengan tombol edit inline + 1-klik Simpan.
4. **Riwayat Transaksi & Hutang/Piutang**: Filter pil cepat (Semua, Pengeluaran, Pemasukan, Transfer, Hutang, Piutang, Belum Lunas), badge status warna semantik, tombol cepat **Tandai Lunas** / **Konfirmasi Terima**, lihat Lampiran Bukti opsional, dan tombol tambah manual.
5. **Dompet & Anggaran**: Grid kartu Dompet bergaya stiker ber-outline tebal (dengan toggle *Bagikan ke Pasangan* & badge Dompet Bersama), modal Transfer antar Dompet, serta daftar Anggaran bulanan per Kategori dengan progress bar.
6. *(Tambahan auth screens saat implementasi: Halaman Login / Daftar & Landing intro bergaya Pelesir yang senada dengan `DESIGN.md`).*

---

## 6. Acceptance Criteria & Verification Gates

- `bun run lint` (`ultracite check`) dan `bun run typecheck` lolos tanpa error.
- Unit test menyeluruh memverifikasi seluruh invarian akuntansi (Multi-Dompet, Transfer tidak double-count, Hutang/Piutang Skenario 3, Patungan 50/50 & kustom, Konfirmasi Pelunasan dua arah, Arsip Unpair).
- **Playwright E2E tests** berjalan penuh terhadap app yang aktif dan memverifikasi:
  1. Register/Login 2 akun pengguna (User A & User B).
  2. Tambah Dompet, catat Pemasukan, Pengeluaran, dan Transfer antar Dompet (saldo tepat).
  3. Catat Piutang & Hutang ke pihak luar -> tandai Lunas -> saldo mutasi tepat sesuai Skenario 3.
  4. Buat Ruang Pasangan (User A) -> Join dengan kode undangan (User B) -> Catat Patungan 50/50 Rp 100.000 -> Verifikasi Total Uang Bersama & Total Pengeluaran Bersama tidak double-count -> User B tandai bayar -> User A Konfirmasi Terima -> status Lunas & saldo keduanya akurat.
  5. Alur Catatan Suara AI (transkrip + kategorisasi Gemini + edit di Kartu Konfirmasi + simpan).
  6. Upload Lampiran Bukti opsional ke R2 & verifikasi tampil.
- Berhasil deploy live ke Cloudflare Workers (dengan D1 remote ter-migrasi, R2 bucket aktif, Workers AI binding aktif, secrets terpasang) dan seluruh kode ter-push rapi ke `pandupan/UangKu-Web` (Private).
