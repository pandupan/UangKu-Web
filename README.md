<div align="center">
  <img src="src/app/icon.svg" alt="Ikon UangKU" width="84" height="84" />
  <h1>UangKU</h1>
  <p>
    <strong>Catat keuangan pribadi dan pasangan semudah ngobrol.</strong><br />
    Cukup rekam suara, foto struk belanja, atau ketik singkat dalam Bahasa Indonesia (termasuk bahasa daerah).<br />
    Semua dalam Rupiah (IDR), tanpa perlu menghubungkan rekening bank.
  </p>

  <p>
    <a href="https://uangku-web.pandu-indietech.workers.dev">
      <strong>Coba Aplikasi Live</strong>
    </a>
    &nbsp;&middot;&nbsp;
    <a href="#tampilan-fitur">Lihat Fitur</a>
    &nbsp;&middot;&nbsp;
    <a href="#pengembangan-lokal">Panduan Developer</a>
  </p>

  <p>
    <img src="docs/screenshots/01-landing.png" alt="Tampilan Utama UangKU" width="100%" />
  </p>
</div>

---

## Kenapa UangKU?

Banyak aplikasi keuangan terasa ribet karena mengharuskan input panjang atau menghubungkan akun bank. **UangKU** dibuat agar mencatat uang harian terasa ringan, cepat, dan aman untuk dipakai sendiri, bareng pasangan, maupun saat berurusan hutang-piutang dengan teman.

- **Tanpa hubungkan rekening bank** (privasi tetap di tangan Anda).
- **100% Rupiah bulat** (tanpa angka desimal yang membingungkan).
- **Cek dulu sebelum tersimpan**: setiap catatan suara maupun foto struk selalu tampil sebagai draf yang bisa Anda ubah dulu.
- **Gratis dipakai di desktop maupun HP.**

---

## Tampilan Fitur

### 1. Beranda: yang Paling Dibutuhkan Lebih Dulu

Dari atas ke bawah: uangmu sekarang dan isi tiap dompet, uang masuk dan keluar bulan ini, siapa belum bayar siapa, sisa anggaran, uang habis ke mana, lalu catatan terakhir. Setiap angka bisa ditekan untuk membuka catatan di baliknya. Grafik harian dan rincian lengkapnya ada di **Ringkasan**.

<p align="center">
  <img
    src="docs/screenshots/02-dashboard.png"
    alt="Beranda UangKU: saldo, arus kas, hutang piutang, dan anggaran"
    width="100%"
  >
</p>

---

### 2. Catat Pakai Suara (Paham Bahasa Daerah & Slang)

Ucapkan transaksi sehari-hari secara santai, misalnya _"Bima nyilih 50rb pakai BCA"_ atau _"wingi tuku sego pecel limolas ewu nggo gopei"_. Anda juga bisa langsung **menambah dompet dan kategori baru lewat suara**, serta otomatis menautkan nama teman yang sudah terhubung untuk hutang-piutang dua arah.

Hasilnya tampil sebagai daftar **Sudah benar?** yang bisa diubah atau dibuang satu per satu sebelum disimpan. Permintaan di luar topik keuangan (seperti meminta resep kue atau tulisan bebas) otomatis ditolak dengan ramah agar tetap fokus pada catatan uang Anda.

<p align="center">
  <img
    src="docs/screenshots/03-voice-note.png"
    alt="Catat Pakai Suara dengan tautan otomatis nama teman"
    width="100%"
  >
</p>

---

### 3. Foto Struk Jadi Draf Otomatis

Cukup foto struk belanja atau pilih dari galeri. Nominal total, nama toko, metode bayar, dan kategorinya langsung terbaca menjadi draf transaksi. **Foto struk tidak disimpan di server** dan hanya dipakai sebentar untuk membaca rincian.

<p align="center">
  <img
    src="docs/screenshots/04-receipt-scan.png"
    alt="Foto Struk otomatis menjadi draf transaksi"
    width="100%"
  >
</p>

---

### 4. Multi-Dompet, Anggaran, Transaksi Berulang & Kategori

Pisahkan uang **Tunai**, rekening **Bank** (`BCA`, `Mandiri`, `BRI`, `BNI`, `BSI`, `Jago`, `SeaBank`, dll.), **E-Wallet** (`GoPay`, `OVO`, `DANA`, `ShopeePay`), akun **Sekuritas** (`Bibit`, `Stockbit`, `Ajaib`), hingga **Dompet Bersama**. Pasang batas anggaran bulanan, jadwalkan tagihan atau gaji lewat **Transaksi rutin**, dan kelola semua kategori (termasuk menghapus kategori bawaan dengan konfirmasi aman).

<p align="center">
  <img
    src="docs/screenshots/05-wallets.png"
    alt="Halaman Dompet dengan jalan ke Anggaran, Kategori, dan Transaksi rutin"
    width="100%"
  >
</p>

---

### 5. Teman, QR Berbagi & Hutang-Piutang 2 Arah

Tambahkan teman lewat **kode 8 karakter** atau **scan QR** langsung dari kamera maupun foto. Saat hutang atau piutang ditandai sudah dibayar oleh satu pihak, pihak lain menerima banner konfirmasi terima sehingga saldo kedua dompet selalu sinkron dan adil.

<p align="center">
  <img
    src="docs/screenshots/06-friends.png"
    alt="Halaman Teman dengan ringkasan hutang piutang dan kode teman"
    width="100%"
  >
</p>

---

### 6. Ruang Pasangan yang Transparan

Menu **Berdua** tersembunyi sampai **Mode Pasangan** dinyalakan di Profil. Begitu terhubung dengan pasangan, Anda dapat melihat total uang bersama, memakai mode **Bayar sendiri-sendiri** (saldo berdua langsung terpotong tanpa hutang), atau **Patungan** 50/50 dan porsi kustom lengkap dengan konfirmasi pelunasan dua arah.

<p align="center">
  <img
    src="docs/screenshots/07-couple.png"
    alt="Ruang Pasangan dengan konfirmasi pelunasan dua arah"
    width="100%"
  >
</p>

---

### 7. Laporan PDF, CSV, JSON & Tampilan Nyaman di HP

Unduh laporan keuangan rapi (**Sebulan**, **Pilih tanggal**, atau **Semua**) untuk data pribadi, pasangan, maupun gabungan. Tersedia juga pengingat rekap mingguan dan bulanan ke email, serta tombol **Batalkan** saat Anda tidak sengaja menghapus transaksi.

<table>
  <tr>
    <td width="54%" valign="top">
      <img
        src="docs/screenshots/08-export.png"
        alt="Unduh laporan PDF, CSV, dan JSON"
        width="100%"
      >
      <p align="center">
        <sub>Ekspor laporan PDF, CSV, dan JSON kapan saja</sub>
      </p>
    </td>
    <td width="23%" valign="top">
      <img
        src="docs/screenshots/09-mobile.png"
        alt="Beranda UangKU di HP"
        width="100%"
      >
      <p align="center"><sub>Beranda di HP</sub></p>
    </td>
    <td width="23%" valign="top">
      <img
        src="docs/screenshots/10-mobile-catat.png"
        alt="Lembar catat dengan papan angka di HP"
        width="100%"
      >
      <p align="center"><sub>Mencatat mulai dari nominal</sub></p>
    </td>
  </tr>
</table>

---

## Ringkasan Keamanan & Kenyamanan

- Login email/kata sandi dan **Google OAuth**, verifikasi email, dan pemulihan kata sandi.
- File unggahan (avatar, bukti pelunasan, ikon dompet kustom) terproteksi per pemilik dan pihak terkait.
- Perlindungan pembatasan permintaan otomatis pada fitur suara, foto struk, email rekap, dan autentikasi.
- Data ekspor CSV terlindung dari injeksi formula spreadsheet, dan seluruh respons finansial memakai header keamanan modern tanpa cache publik.

---

<details id="pengembangan-lokal">
<summary><strong>Panduan Developer & Teknologi (Klik untuk membuka)</strong></summary>

### Tech Stack

| Layer           | Teknologi                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------ |
| Framework       | Next.js App Router di atas **vinext** (`@vinext/cloudflare`, Vite 8)                                   |
| Runtime         | **Bun** + **Cloudflare Workers** (Smart Placement, Cron Triggers, Native Rate Limiting)                |
| Database        | **Cloudflare D1** (`uangku-db`) lewat SQL `batch`; **Prisma v7** untuk skema dan Better Auth           |
| Storage         | **Cloudflare R2** (`uangku-storage`) dengan fallback D1                                                |
| Autentikasi     | **Better Auth** (Email/Password, Google OAuth, `cookieCache`, `rateLimit`)                             |
| Suara & Foto    | **Cloudflare Workers AI** (Whisper) + **Google Gemini** (`gemini-3.1-flash-lite` lebih dulu, ADR 0008) |
| Email & Laporan | **Resend** (`noreply@uangku.pandupangestu.my.id`), **`pdf-lib`**, **`uqr`**, **`jsqr`**                |
| UI & Kualitas   | **Tailwind CSS v4**, **Ultracite (Biome)**, **TypeScript**, **Bun Test**, **Playwright**               |

### Menjalankan Secara Lokal

```bash
bun install
cp .env.example .dev.vars
bun run db:generate
bun run db:migrate:local
bun run dev
```

### Pengujian

```bash
bun test src          # Unit test
bun run typecheck     # TypeScript strict check
bun run lint          # Ultracite / Biome
bun run test:e2e      # Playwright E2E
bun scripts/voice-eval/run.ts   # Ketepatan catat suara, lihat ADR 0008
bun run build         # Production build
```

### Dokumentasi Tambahan

- [DESIGN.md](DESIGN.md) (Sistem desain)
- [GLOSSARY.md](GLOSSARY.md) (Glosarium domain)
- [docs/PRD.md](docs/PRD.md) (Spesifikasi produk)
- [docs/adr/](docs/adr/) (Catatan keputusan arsitektur)
- [docs/email-setup.md](docs/email-setup.md) (Pengaturan email Resend & domain)
- [docs/research/friends-feature-roadmap.md](docs/research/friends-feature-roadmap.md) (Roadmap fitur Teman)

</details>

<p align="center">
  <sub
    >Dibuat dengan hati-hati untuk pengelolaan keuangan harian yang tenang &amp;
    rapi. &middot;
    <a href="https://uangku-web.pandu-indietech.workers.dev"
      >uangku-web.pandu-indietech.workers.dev</a
    ></sub
  >
</p>
