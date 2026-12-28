# Panduan Pengaturan Email UangKU

Panduan ini menjelaskan batas paket gratis **Resend**, langkah rotasi API key, cara verifikasi domain pengirim, alasan error HTTP 403 pada akun uji coba `.test`, serta perbandingan dengan **Cloudflare Email Service**.

## 1. Batas Paket Gratis Resend

| Komponen | Batas Paket Gratis |
| --- | --- |
| Kuota bulanan | **3.000 email/bulan** |
| Kuota harian | **100 email/hari** (batas keras, reset pukul `00:00 UTC` / `07:00 WIB`) |
| Domain terverifikasi | Maksimal **3 domain terverifikasi** |
| Pengirim bawaan (`onboarding@resend.dev`) | Hanya dapat mengirim ke **alamat email pemilik akun Resend sendiri** |

Catatan kuota:

- Setiap penerima di kolom `To`, `CC`, atau `BCC` dihitung sebagai email terpisah.
- Jika batas harian atau bulanan habis, Resend menghentikan pengiriman dan mengembalikan error `429 daily_quota_exceeded` atau `429 monthly_quota_exceeded`.
- Agar kuota 100/hari tetap awet, UangKU otomatis melewati pengiriman untuk alamat domain contoh/uji coba (`isNonDeliverableTestEmail`) dan melewati rekap terjadwal (Cron) bagi akun tanpa transaksi pada periode tersebut (`code: "SKIPPED_EMPTY"`).

## 2. Peringatan Keamanan: Rotasi API Key

Jika API key `UangKu` dengan akses **Full access** pernah terlihat di tangkapan layar, chat, atau log bersama, segera lakukan rotasi:

1. Buka dashboard Resend di menu **API Keys**.
2. **Hapus (revoke)** kunci lama yang memiliki akses **Full access**.
3. Buat kunci baru dengan izin **Sending access** saja dan batasi (*scope*) ke domain terverifikasi milik kamu.
4. Simpan kunci baru ke Cloudflare Worker Secrets (jangan pernah menulis kunci asli ke repo, chat, atau `.env.example`):

```bash
bunx wrangler secret put RESEND_API_KEY
```

5. Untuk pengembangan lokal, perbarui nilai `RESEND_API_KEY` di file `.dev.vars` (file ini diabaikan oleh Git).

## 3. Kenapa `andi@uangku.test` dan `sari@uangku.test` Mendapat HTTP 403

Dua pembatasan terjadi bersamaan saat aplikasi mengirim email ke akun contoh:

1. **Domain `.test` bukan alamat email sungguhan.** Sesuai RFC 2606, domain `.test` (serta `.example`, `.invalid`, `.localhost`, `example.com`, `example.org`, dan `example.net`) memang tidak dapat menerima email di dunia nyata.
2. **Mode uji coba `onboarding@resend.dev`.** Selama `EMAIL_FROM` masih memakai `onboarding@resend.dev`, Resend menolak semua penerima selain alamat email pemilik akun Resend dengan HTTP **403** (`Testing domain restriction: The resend.dev domain is for testing and can only send to your own email address.`).

Perilaku aplikasi saat ini (`src/lib/email.ts`):

- `isNonDeliverableTestEmail(email)` dijalankan sebelum memanggil Resend maupun Cloudflare Email Service.
- Alamat `.test`, `.example`, `.invalid`, `.localhost`, `example.com`, `example.org`, dan `example.net` langsung dilewati tanpa request jaringan dan mengembalikan `{ ok: false, skipped: true, provider: "none", code: "RESERVED_TEST_DOMAIN" }`.
- Jika alamat valid tetap terkena HTTP 403 dari Resend (atau pesan error mengandung `resend.dev`, `testing domain`, atau `only send ... your own email`), `sendEmail` mengembalikan `code: "RESEND_DOMAIN_RESTRICTED"` dengan pesan ramah berbahasa Indonesia agar halaman Pengaturan menampilkan info yang jelas.

## 4. Langkah Verifikasi Domain Sendiri di Resend

> **Penting: `*.workers.dev` tidak bisa diverifikasi di Resend.**
> Subdomain bawaan Cloudflare Workers (`nama-app.akun.workers.dev`) bukan milik kamu sehingga kamu tidak dapat menambahkan record DNS (SPF, DKIM, DMARC). Untuk mengirim email ke semua pengguna, kamu **wajib memiliki domain kustom sendiri** (misalnya `.id`, `.com`, atau `.my.id`) yang DNS-nya bisa kamu kelola.

Supaya email verifikasi, reset kata sandi, dan rekap keuangan bisa terkirim ke semua pengguna:

1. Siapkan domain kustom (contoh: `domainkamu.id` atau subdomain khusus `mail.domainkamu.id`).
2. Masuk ke dashboard Resend, buka **Domains > Add Domain**, lalu masukkan domain/subdomain tersebut.
3. Tambahkan record DNS yang ditampilkan Resend ke pengelola DNS kamu:
   - **SPF** (record `TXT`/`MX` untuk otorisasi pengirim)
   - **DKIM** (record `TXT`/`CNAME` untuk tanda tangan kriptografi)
   - **DMARC** (record `TXT` opsional namun sangat disarankan untuk reputasi deliverability)
   - *Catatan Cloudflare DNS*: pastikan status proxy (ikon awan) diset ke **DNS only (abu-abu / unproxied)** agar verifikasi Resend berhasil.
4. Tunggu sampai status domain di Resend berubah menjadi **Verified**.
5. Perbarui `EMAIL_FROM` di produksi menggunakan alamat dari domain tersebut:

```bash
bunx wrangler secret put EMAIL_FROM
```

Contoh format nilai `EMAIL_FROM`:

```text
UangKU <halo@domainkamu.id>
```

6. Perbarui juga `EMAIL_FROM` di `.dev.vars` bila ingin menguji pengiriman lokal.

### Checklist Cepat Deliverability

- [ ] Domain kustom aktif (bukan `*.workers.dev` dan bukan `onboarding@resend.dev`).
- [ ] Record SPF, DKIM, dan DMARC berstatus **Verified** di Resend (mode **DNS only** di Cloudflare).
- [ ] API key Resend hanya memiliki izin **Sending access** dan dibatasi (*scoped*) ke domain tersebut.
- [ ] Gunakan parameter opsional `idempotencyKey` (header `Idempotency-Key`, maksimal 256 karakter, dedup 24 jam), `replyTo` (`reply_to`), dan `tags` pada `sendEmail(...)` di `src/lib/email.ts`.
- [ ] Cek status konfigurasi runtime menggunakan helper `getEmailConfigurationStatus(env)` (tanpa membocorkan secret).

## 5. Perbandingan: Resend vs Cloudflare Email Service

Cloudflare menyediakan **Cloudflare Email Service** dengan binding `send_email` langsung di Workers. Syarat utamanya adalah domain kustom kamu harus aktif di **Cloudflare DNS**.

| Aspek | Resend Free | Cloudflare Email Service (Workers Free) | Cloudflare Email Service (Workers Paid) |
| --- | --- | --- | --- |
| Biaya dasar | `$0/bln` | `$0/bln` | `$5/bln` (paket Workers Paid) |
| Penerima yang diizinkan | Semua penerima (setelah domain terverifikasi); hanya email sendiri jika pakai `onboarding@resend.dev` | Hanya **verified destination addresses** (email admin milik sendiri di akun Cloudflare) | **Semua penerima** secara global |
| Kuota keluar | `3.000/bln`, `100/hari` | Khusus alamat admin terverifikasi (tidak untuk pengguna umum) | **3.000 email/bln termasuk** |
| Biaya kelebihan | Berhenti (HTTP 429 hard cap) | Tidak berlaku | **$0,35 per 1.000 email** tambahan |
| Syarat domain | Verifikasi DNS di Resend | Domain kustom di Cloudflare DNS | Domain kustom di Cloudflare DNS |

Catatan tambahan untuk Cloudflare Email Service:

- Email ke *verified destination addresses* tetap gratis dan tidak memotong kuota 3.000/bulan pada paket Workers Paid.
- Batas per pesan: maksimal 50 penerima gabungan (`to`, `cc`, `bcc`) dan ukuran pesan 25 MiB.

### Cara Aplikasi Otomatis Beralih ke `env.EMAIL`

Kode di `src/lib/email.ts` sudah mendukung perpindahan otomatis tanpa ubah logika bisnis:

1. Tambahkan binding `send_email` bernama `EMAIL` pada `wrangler.jsonc`, lalu jalankan `bun run cf-typegen`.
2. Set `EMAIL_FROM` ke alamat domain terverifikasi milik kamu (bukan `onboarding@resend.dev`).
3. Saat `env.EMAIL.send` tersedia dan `EMAIL_FROM` bukan domain `resend.dev`, `sendEmail` otomatis mengirim melalui **Cloudflare Email Service** (`provider: "cloudflare"`).
4. Jika `env.EMAIL.send` gagal dan `RESEND_API_KEY` masih terpasang, aplikasi otomatis melakukan fallback ke Resend.

## 6. Kebijakan Pengiriman Rekap Otomatis

Jadwal Cloudflare Cron Triggers di `wrangler.jsonc`:

- Mingguan: `0 12 * * SUN` (Minggu 19:00 WIB)
- Bulanan: `0 1 1 * *` (tanggal 1 pukul 08:00 WIB)

Pada pengiriman terjadwal (`dispatchScheduledRecaps`), akun dilewati tanpa memanggil API email jika:

- `totalIncome === 0`, `totalExpense === 0`, dan pengeluaran bersama (`coupleSummary.totalSharedExpense`) bernilai `0` atau tidak ada (`code: "SKIPPED_EMPTY"`).
- Alamat email termasuk domain contoh/uji coba (`code: "RESERVED_TEST_DOMAIN"`).

Untuk tombol uji kirim manual di halaman **Pengaturan** (`POST /api/reports/send-recap`), `skipIfEmpty` bernilai `false` sehingga ringkasan tetap dihitung dan ditampilkan walaupun periode belum memiliki transaksi.
