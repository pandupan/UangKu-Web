# Roadmap Pengembangan Fitur Teman UangKU

> **Status dokumen:** Riset produk & analisis teknis `/afk` (tanpa mengubah kode sumber, skema, atau tes).
> **Cakupan:** Fitur **Teman** tanpa API perbankan eksternal, tanpa payment gateway, dan tanpa langganan berbayar.
> **Referensi domain:** [GLOSSARY.md](../../GLOSSARY.md), [ADR 0006](../adr/0006-remove-couple-archive-and-add-friends.md), dan [ADR 0007](../adr/0007-receipt-ocr-recurring-and-friend-settlement.md).

---

## Ringkasan Eksekutif

Fondasi fitur **Teman** di UangKU sudah solid: **Kode Teman** 8 karakter, QR lokal berbasis `uqr` dan `jsqr`, pencerminan dua arah `DEBT` <-> `RECEIVABLE`, **Konfirmasi Pelunasan** dua arah, dan penghitungan saldo bersih otomatis. Namun, alur harian pengguna di `/friends` masih terasa berhenti di daftar kartu statis: belum ada filter riwayat per teman, kartu teman mengunci aksi default ke `RECEIVABLE`, belum ada pengingat tagihan lewat WhatsApp, dan **Catatan Suara** belum menautkan nama teman ke akun `ACCEPTED`.

**3 rekomendasi utama Fase 1 (semuanya Effort `S` dan tanpa migrasi D1):**
1. **Filter Riwayat Transaksi per Teman** (`/transactions?friendId=...` + perbaikan selisih `netBalance` terhadap baris `Ruang Pasangan`).
2. **Aksi Cepat dari Kartu Teman** (`Catat Hutang`, `Catat Piutang`, `Talangin Bareng`, `Riwayat` + perluasan `TransactionModalDefaults`).
3. **Pengingat Tagihan Ramah via WhatsApp Deep Link** (`wa.me/?text=...`, gratis dan selaras dengan kebiasaan chat pengguna Indonesia).

---

## 1. Audit Kondisi Saat Ini

### 1.1 Yang Sudah Berjalan Baik

| Kemampuan | Implementasi Saat Ini | Catatan |
|---|---|---|
| **Kode Teman** 8 karakter unik | `generateFriendCode()` (`src/lib/perf.ts:140-142`) dan `ensureUserFriendCode()` (`src/lib/api-helpers.ts:292-306`) | Dibuat malas (*lazy*) saat `GET /api/friends` pertama kali dipanggil, dengan retry jika terjadi tabrakan kode unik. |
| QR Code bagikan, unduh PNG, & pindai | `QrCodeCard` dan `QrScannerModal` (`src/components/uangku/qr-code.tsx`) | Memakai `uqr` (`package.json:33`) dan `jsqr` (`package.json:27`). Pemindaian kamera maupun unggah tangkapan layar berjalan lokal di perangkat tanpa mengirim gambar ke server. |
| Permintaan & terima otomatis | `POST /api/friends/request` (`src/app/api/friends/request/route.ts:115`) | Mendukung status `PENDING` dan `ACCEPTED`, termasuk auto-accept jika kedua pihak saling mengirim permintaan. |
| Pencerminan 2-arah & **Konfirmasi Pelunasan** | `createDirectFriendDebtOrReceivable` (`src/app/api/transactions/route.ts:530`), `FriendsPendingConfirmationsBanner` (`src/app/friends/page.tsx:90`), `POST /api/transactions/[id]/settle` | Mencatat **Hutang** atau **Piutang** ke **Teman** `ACCEPTED` otomatis membuat baris cermin `DEBT` <-> `RECEIVABLE` tanpa mengubah saldo **Dompet** teman sampai pelunasan dikonfirmasi. |
| Ringkasan saldo & daftar belum lunas | `computeFriendBalances()` (`src/lib/api-helpers.ts:324`) & `FriendsUnsettledDebtsSection` (`src/app/friends/page.tsx:255`) | Menampilkan label `Piutang`, `Hutang`, atau `Impas` serta tombol `Tandai Sudah Bayar` / `Konfirmasi Terima` / `Tandai Lunas`. |
| Hapus teman aman | `RemoveFriendModal` (`src/app/friends/page.tsx:398`) & `DELETE /api/friends/[id]` | Menghapus relasi pertemanan tidak menghapus riwayat **Transaksi**, **Hutang**, atau **Piutang**. |

### 1.2 Celah & Friksi Nyata di Kode

| # | Celah / Friksi | Lokasi di Kode | Dampak Pengguna & Teknis |
|---|---|---|---|
| 1 | Tombol aksi tunggal di kartu teman mengunci `type: "RECEIVABLE"` | `src/app/friends/page.tsx:905-914` dan `src/app/friends/page.tsx:1391-1397` | Pengguna yang ingin mencatat **Hutang** (dirinya yang meminjam) tetap dibuka ke formulir `Piutang` dan harus mengganti tipe secara manual. Belum ada jalan pintas `Talangin Bareng` atau `Riwayat`. |
| 2 | Tidak ada filter riwayat **Transaksi** per teman | `src/app/api/transactions/route.ts:55`, `src/app/api/transactions/route.ts:168-175`, `src/app/transactions/page.tsx:392-464` | `parseTransactionQueryParams` belum menerima `friendId` atau `counterpartyUserId`. Filter `search` hanya mencocokkan `tx.counterpartyName` (tidak memeriksa `counterpartyUser.name`). Halaman `/transactions` juga belum membaca query string (`useSearchParams`). |
| 3 | Potensi selisih `netBalance` vs daftar `Hutang & Piutang Antar Teman` | `src/app/api/friends/route.ts:169-176` | `computeFriendBalances` menghitung seluruh `userUnsettledRows` sebelum filter `coupleSpaceId === null`, sedangkan `unsettledDebts` memfilter `tx.coupleSpaceId === null`. Jika seseorang berteman dengan pasangannya sendiri di **Ruang Pasangan**, angka saldo di kartu teman ikut menghitung baris **Patungan** yang tidak ditampilkan di daftar bawahnya. |
| 4 | `TransactionModalDefaults` belum mendukung `amount` dan `description` | `src/components/uangku/transaction-modal.tsx:35-42` dan `678-686` | `amountInput` dan `description` selalu diinisialisasi ke `""`. Fitur QR tagihan dinamis belum bisa mengisi draft nominal dan keterangan otomatis tanpa memperluas tipe ini. |
| 5 | Parser QR hanya mengenali parameter `add` atau `join` | `src/components/uangku/qr-code.tsx:19-20` | `BARE_CODE_REGEX` dan `URL_CODE_REGEX` hanya mengekstrak kode 6 sampai 8 alfanumerik dari `?add=` atau `?join=`, belum mendukung payload tagihan bernominal. |
| 6 | **Catatan Suara** memutus tautan akun **Teman** | `src/lib/voice.ts:271-276`, `src/lib/voice.ts:1980`, `src/app/api/voice/categorize/route.ts:63-64`, `src/components/uangku/voice-modal.tsx:239-240` | Prompt Gemini di `voice.ts:1980` sudah mengenali `"Budi pinjem 50rb"` dan `"Budi nyilih seket ewu"`, tetapi `VoiceCategorizationContext` belum punya daftar `friends`, API categorize tidak query `prisma.friendship`, dan `voice-modal.tsx:240` mengunci `counterpartyUserId: null`. Hasilnya selalu menjadi catatan satu arah, bukan auto-mirror dua arah. |
| 7 | Anti-spam, rotasi kode, dan privasi lookup belum lengkap | `prisma/schema.prisma:121`, `src/app/api/friends/[id]/route.ts:67-73`, `src/app/api/friends/request/route.ts:115`, `src/lib/api-helpers.ts:76-82` | `FriendshipStatus` hanya punya `PENDING` dan `ACCEPTED` (tanpa `BLOCKED` atau jeda tolak). `REJECT` langsung menghapus baris sehingga pengirim bisa mengirim ulang permintaan berkali-kali. Tidak ada rate limit harian di `POST /api/friends/request` maupun lookup `GET /api/friends?lookup=...`. `ensureUserFriendCode` belum bisa merotasi kode. Selain itu, `PUBLIC_FRIEND_SELECT` ikut mengambil `email: true` dari D1 walau `toPublicFriendUser` (`src/app/api/friends/route.ts:27-32`) membuangnya dari JSON response. |
| 8 | Tidak ada tanggal jatuh tempo dan catatan konteks terpisah | `prisma/schema.prisma:246-274` | Model `Transaction` hanya memiliki `date` (tanggal kejadian) dan `description` (maks 240 karakter). Tidak ada `dueDate` opsional untuk memantau keterlambatan. |
| 9 | Data transaksi `SETTLED` tidak diambil di `/api/friends` | `src/app/api/friends/route.ts:133-142` | Query hanya mengambil status `UNPAID` dan `PENDING_CONFIRMATION`. Halaman **Teman** tidak bisa menampilkan volume riwayat, jumlah transaksi lunas, atau rata-rata durasi pelunasan. |
| 10 | Ekspor PDF belum mendukung cakupan per teman | `src/lib/pdf-report.ts:5` dan `package.json:29` | `pdf-lib` sudah terpasang, tetapi `PdfDataScope` baru mencakup `"all" | "personal" | "couple"`. Belum ada opsi `"friend"` untuk rekap berdua. |
| 11 | Belum ada struktur grup lebih dari 2 orang | `prisma/schema.prisma:230` | Model `CoupleSpace` dibatasi pasangan 2 anggota dan `Friendship` hanya berpasangan. Kebutuhan patungan nongkrong atau kos belum terakomodasi. |

---

## 2. Sepuluh Peluang Pengembangan Fitur Teman

### 1. Filter Riwayat Transaksi per Teman
- **Pengalaman pengguna:** Menambahkan tombol `Riwayat` pada `FriendCard` yang mengarahkan ke `/transactions?friendId=<userId>` (atau membuka drawer riwayat ringkas langsung di `/friends`). Header halaman `/transactions` menampilkan chip filter aktif *"Teman: Budi"* lengkap dengan tombol hapus filter.
- **Implementasi teknis:** Tambah parameter `friendId` pada `parseTransactionQueryParams` (`src/app/api/transactions/route.ts:55`) yang menyaring `counterpartyUserId` (sudah memiliki `@@index([counterpartyUserId])` di `prisma/schema.prisma:291`). Sekaligus perbaiki filter `search` agar ikut memeriksa `counterpartyUser.name`, tambahkan pembacaan `useSearchParams()` di `src/app/transactions/page.tsx`, dan seragamkan filter `coupleSpaceId === null` pada `computeFriendBalances` (atau beri label eksplisit bila baris pasangan ikut dihitung).
- **Perubahan skema D1:** Tidak ada.
- **Risiko:** Rendah. Pastikan pengguna hanya bisa melihat transaksi miliknya sendiri (`userId === session.user.id`), bukan baris internal milik teman.

### 2. Pengingat Tagihan Ramah via WhatsApp Deep Link
- **Pengalaman pengguna:** Pada setiap baris **Piutang** yang berstatus `UNPAID` atau pada kartu teman dengan `netBalance > 0`, tampilkan tombol `Ingatkan via WA`. Mengetuk tombol membuka `https://wa.me/?text=...` (atau dengan nomor opsional bila nanti pengguna memilih menyimpannya secara lokal, tanpa wajib menyimpan nomor HP di server) berisi pesan sopan berbahasa Indonesia yang mudah diedit sebelum dikirim, misalnya: *"Halo Andi, sekadar mengingatkan ya soal patungan makan siang sebesar Rp 35.000 (12 Des 2026). Jika sudah transfer, boleh tandai Sudah Bayar di UangKU. Terima kasih!"*
- **Konteks Indonesia & biaya:** Nol biaya API, tanpa WhatsApp Business verification, dan mengikuti kebiasaan komunikasi tagihan sehari-hari di Indonesia yang mengutamakan nada santun dan tidak terasa menagih keras.
- **Opsi variasi nada:** Sediakan pilihan singkat `Santai` / `Formal` langsung pada popover kirim pengingat agar pengguna nyaman menagih teman dekat maupun rekan kerja.
- **Perubahan skema D1:** Tidak ada (pengingat dibuka sisi klien lewat `encodeURIComponent`).
- **Risiko:** Rendah. Jaga privasi dengan tidak memaksa penyimpanan nomor telepon teman di database.

### 3. Grup Patungan / Nongkrong / Kos (>2 Orang + *Debt Simplification*)
- **Pengalaman pengguna:** Pengguna membuat grup kecil seperti *"Kontrakan Jl. Melati"*, *"Bukber Kantor"*, atau *"Liburan Jogja"*, menambahkan anggota dari daftar **Teman** `ACCEPTED` (atau kode undangan grup), mencatat pengeluaran yang ditalangi satu orang dengan bagi rata atau porsi kustom per anggota, lalu melihat ringkasan *"Siapa transfer ke siapa"* yang sudah diminimalkan jumlah transfernya.
- **Algoritma *debt simplification* (murni TypeScript):** Hitung saldo bersih tiap anggota (`total dibayar - total porsi`). Pisahkan ke dua daftar: kreditor (`saldo > 0`) dan debitor (`saldo < 0`). Lakukan pencocokan *greedy* terbesar ke terbesar (atau solver subset kecil untuk grup kecil agar transfer benar-benar minimal) sehingga rantai A -> B -> C cukup diselesaikan lewat satu transfer A -> C.
- **Keterkaitan dengan akuntansi UangKU:** Saat pengguna menekan `Bayar Tagihan Grup`, sistem cukup membentuk transaksi **Hutang**/**Piutang** tertaut dua arah ke anggota terkait agar mekanisme **Konfirmasi Pelunasan** yang sudah ada tetap dipakai ulang tanpa menduplikasi aturan saldo **Dompet**.
- **Perubahan skema D1:** Besar. Perlu tabel baru `FriendGroup`, `FriendGroupMember`, `GroupExpense`, dan `GroupExpenseShare` (serta kolom opsional `groupExpenseId` di `Transaction`).
- **Risiko:** Tinggi. Konflik edit anggota yang sudah punya hutang terbuka, pembulatan sisa Rp 1 sampai Rp 2 saat membagi nominal IDR integer ganjil (selalu alokasikan sisa pembulatan ke pembayar atau urutan pertama secara deterministik), dan sinkronisasi saat satu anggota keluar dari grup.

### 4. Jatuh Tempo & Catatan Konteks Hutang
- **Pengalaman pengguna:** Saat mencatat **Hutang** atau **Piutang**, pengguna dapat mengisi `Jatuh Tempo` opsional (misalnya akhir bulan atau tanggal gajian) dan catatan konteks singkat (misalnya *"titip beli obat, bayar pas gajian"*). Di `/friends` dan `/transactions`, tampilkan badge status bernada ramah seperti *"Jatuh tempo 3 hari lagi"* atau *"Lewat 2 hari"* (bukan warna merah agresif berlebihan).
- **Pengingat otomatis tanpa biaya eksternal:** Manfaatkan cron worker yang sudah ada (`worker/index.ts`) dan fitur email rekap UangKU untuk menyisipkan daftar ringkas tagihan mendekati atau melewati jatuh tempo pada rekap mingguan/in-app banner.
- **Perubahan skema D1:** Ada. Tambah kolom nullable `dueDate` (format `YYYY-MM-DD` WIB atau `DateTime`) dan opsional `note` pada `Transaction` (`prisma/schema.prisma:246`), plus indeks `(userId, debtStatus, dueDate)`.
- **Risiko:** Sedang. Harus menjaga konsistensi zona waktu `Asia/Jakarta` (WIB) agar badge telat tidak meleset 1 hari, dan memastikan cermin transaksi dua arah ikut mewarisi `dueDate` yang sama (atau hanya dapat diubah oleh kedua pihak dengan logika jelas).

### 5. QR Tagihan Dinamis
- **Pengalaman pengguna:** Pengguna membuat QR tagihan sementara langsung dari halaman **Teman** dengan mengisi nominal dan deskripsi singkat, misalnya *"Bayar Rp 35.000 ke Andi (Kopi Susu)"*. Teman yang memindai QR memakai `QrScannerModal` yang sudah ada langsung dibawa ke formulir transaksi baru dengan tipe `DEBT` (atau `RECEIVABLE` sesuai arah QR), penerima `Andi`, nominal `35000`, dan deskripsi `Kopi Susu` terisi otomatis. Pengguna tetap wajib meninjau dan menekan **Simpan** (tidak pernah auto-debit atau auto-save).
- **Implementasi teknis:**
  - Perluas `TransactionModalDefaults` (`src/components/uangku/transaction-modal.tsx:35-42`) untuk menerima `amount?: number` dan `description?: string`.
  - Buat format tautan internal aman misalnya `/friends?bill=1&to=<FRIEND_CODE>&amount=35000&desc=Kopi%20Susu` (dibatasi panjang dan divalidasi nominal integer positif).
  - Perluas parser di `src/components/uangku/qr-code.tsx:19-20` dengan helper terpisah `extractFriendBillFromScan(raw)` agar kompatibilitas `extractInviteCodeFromScan` tidak pecah.
- **Perubahan skema D1:** Tidak ada (payload bersifat stateless di dalam URL QR, bukan tagihan server atau payment gateway).
- **Risiko:** Sedang. Validasi ketat saat menerima payload QR: wajib verifikasi `to` mengarah ke **Teman** `ACCEPTED` (jika belum berteman, arahkan dulu ke preview tambah teman), batasi panjang `desc`, sanitasi karakter, dan jangan pernah langsung membuat transaksi tanpa konfirmasi manual.

### 6. Aksi Cepat dari Kartu Teman
- **Pengalaman pengguna:** Ganti tombol tunggal `Catat Hutang/Piutang` di `FriendCard` (`src/app/friends/page.tsx:905-914`) dengan bar aksi ringkas yang jelas:
  - `Catat Piutang` (membuka modal `type: "RECEIVABLE"`, saya menalangi/meminjamkan).
  - `Catat Hutang` (membuka modal `type: "DEBT"`, saya meminjam).
  - `Talangin Bareng` (membuka modal `type: "RECEIVABLE"` dengan input bantu hitung cepat 50/50 dari total bon, lalu otomatis mengisi porsi teman ke nominal piutang tanpa mengubah saldo **Dompet** secara ganda).
  - `Riwayat` (menavigasi ke `/transactions?friendId=<id>`).
- **Implementasi teknis:** Ubah prop `onRecordDebt` (`src/app/friends/page.tsx:1391`) agar menerima `type` dan opsi bantu split, lalu perluas `TransactionModalDefaults` (`src/components/uangku/transaction-modal.tsx:35-42`). Pertahankan ukuran tombol minimal `40px` (`min-h-10`) agar nyaman disentuh di layar ponsel.
- **Perubahan skema D1:** Tidak ada.
- **Risiko:** Rendah. Jaga agar jumlah tombol di kartu mobile tidak penuh sesak: tampilkan 2 tombol utama (`Piutang`, `Hutang`) dan 2 tombol sekunder/ikon (`Talangin`, `Riwayat` atau menu `Lainnya`).

### 7. Statistik Ringkas per Teman
- **Pengalaman pengguna:** Saat membuka detail teman (drawer atau kartu terlipat di `/friends`), tampilkan ringkasan faktual tanpa menghakimi:
  - Total volume **Hutang** dan **Piutang** sepanjang waktu.
  - Jumlah transaksi **Lunas** vs belum lunas.
  - Rata-rata waktu pelunasan (selisih hari antara `createdAt` dan `settledAt`, dihitung hanya dari transaksi berstatus `SETTLED` yang memiliki `settledAt`).
- **Implementasi teknis:** Tambah endpoint ringan `GET /api/friends/[id]/summary` (atau query opsional saat drawer dibuka, supaya payload awal `GET /api/friends` tetap cepat) yang mengagregasi transaksi milik `user.id` dengan `counterpartyUserId === friendId`. Hindari label skor kredit atau bahasa menghakimi seperti *"buruk bayar"*; cukup angka netral dan informatif.
- **Perubahan skema D1:** Tidak ada (kolom `createdAt`, `settledAt`, `amount`, `debtStatus`, dan indeks `counterpartyUserId` sudah tersedia di `prisma/schema.prisma`).
- **Risiko:** Rendah. Jika belum ada transaksi lunas, tampilkan `"-"` alih-alih `0 hari`. Transaksi `SETTLED` lama yang `settledAt`-nya kosong harus dikecualikan dari rata-rata durasi.

### 8. Privasi & Anti-Spam Teman
- **Pengalaman pengguna:** Tambahkan bagian `Privasi Pertemanan` ringkas di `/friends` (atau halaman pengaturan profil):
  - **Rotasi Kode Teman:** Membuat **Kode Teman** baru agar kode lama atau tangkapan layar QR yang sempat tersebar ke grup umum tidak bisa dipakai lagi.
  - **Kontrol Tampil di Pencarian:** Toggle *"Izinkan ditemukan lewat Kode Teman"* untuk pengguna yang sudah selesai menambahkan semua temannya.
  - **Blokir / Tolak Permanen:** Ubah aksi tolak agar opsional memilih `Blokir` sehingga pengguna yang sama tidak dapat mengirim ulang permintaan.
  - **Batas Permintaan per Hari:** Batasi jumlah permintaan keluar (misalnya maks 15 sampai 20 permintaan per hari per pengguna) dan batasi pencarian lookup per menit.
- **Perbaikan cepat tanpa migrasi:** Hapus `email: true` dari `PUBLIC_FRIEND_SELECT` (`src/lib/api-helpers.ts:76-82`) karena email tidak diperlukan pada fitur **Teman** dan sudah dibuang saat serialisasi (`src/app/api/friends/route.ts:27-32`).
- **Perubahan skema D1:** Ada. Tambah nilai `BLOCKED` (dan opsional `REJECTED` untuk cooldown) pada enum `FriendshipStatus` (`prisma/schema.prisma:121`), serta kolom boolean `allowFriendLookup` (default `true`) pada model `User` dan pencatatan timestamp penolakan / kuota harian.
- **Risiko:** Sedang. Rotasi kode harus menangani `UPDATE` unik dengan retry sama seperti `assignFriendCodeWithRetry` dan tetap memberi tahu pengguna bahwa QR lama langsung tidak berlaku. Saat pengguna `A` diblokir oleh `B`, endpoint lookup harus mengembalikan pesan generik `404` (bukan *"Kamu diblokir"*) agar tidak membocorkan status blokir.

### 9. Catat Hutang/Piutang via Catatan Suara Menyebut Nama Teman
- **Pengalaman pengguna:** Ketika pengguna mengucapkan *"Budi nyilih 50rb"* atau *"tadi aku ngutang Rina 30rb buat kopi"*, **Draft Transaksi AI** mengenali `"Budi"` atau `"Rina"` sebagai **Teman** `ACCEPTED`, menampilkan lencana kecil *"Terhubung ke Budi (KODE)"*, dan setelah pengguna menekan **Simpan**, transaksi langsung membuat auto-mirror dua arah dengan **Konfirmasi Pelunasan**.
- **Implementasi teknis:**
  - Tambah `friends?: readonly VoiceFriendContext[]` (`{ id, name, friendCode }`) ke `VoiceCategorizationContext` (`src/lib/voice.ts:271-276`).
  - Muat daftar teman `ACCEPTED` pada `POST /api/voice/categorize` (`src/app/api/voice/categorize/route.ts:63-64`) melalui `prisma.friendship.findMany`.
  - Resolusi nama dilakukan secara deterministik di sisi server setelah output Gemini/fallback lokal: cocokkan `counterpartyName` (case-insensitive, trim gelar umum seperti *Mas/Mbak/Bang/Kak* hanya bila unik). **Jangan menebak otomatis jika ada lebih dari 1 teman bernama mirip** (misalnya `"Budi Santoso"` dan `"Budi Setiawan"`); kembalikan `counterpartyUserId: null` beserta daftar kandidat agar pengguna memilih di **Draft Transaksi AI** (`voice-draft-card.tsx`).
  - Perbarui `voice-modal.tsx:239-240` agar meneruskan `draft.counterpartyUserId` (selama bukan `null`) alih-alih selalu mengunci `null`.
- **Perubahan skema D1:** Tidak ada.
- **Risiko:** Sedang. Risiko utama adalah salah tautan orang (misalnya pengguna berniat mencatat *"kasbon Budi"* ke tukang sayur lokal, bukan teman bernama Budi). Mitigasi: tampilkan toggle/indikator jelas *"Tautkan ke akun teman"* di kartu draft sebelum disimpan, sesuai prinsip *human-in-the-loop* pada ADR 0001 dan ADR 0007.

### 10. Rekap PDF per Teman
- **Pengalaman pengguna:** Satu klik tombol `Ekspor Rekap PDF` dari halaman detail teman atau baris menu kartu teman menghasilkan dokumen A4 rapi berisi identitas kedua pihak (nama + **Kode Teman**), periode terpilih (atau semua waktu), ringkasan **Piutang**, **Hutang**, dan saldo bersih akhir, serta tabel kronologis transaksi lengkap dengan status (`UNPAID`, `PENDING_CONFIRMATION`, `SETTLED`) dan tanggal lunas. Berguna sebagai bukti tertulis sopan untuk urusan patungan kantor, kos, atau keluarga.
- **Implementasi teknis:** Manfaatkan dependensi `pdf-lib` yang sudah terpasang (`package.json:29`) dan gaya visual Pelesir terang di `src/lib/pdf-report.ts`. Tambah opsi `"friend"` pada `PdfDataScope` (`src/lib/pdf-report.ts:5`) serta filter opsional `friendId` pada endpoint `GET /api/export` (`src/app/api/export/route.ts`). Tidak perlu layanan konversi PDF eksternal.
- **Perubahan skema D1:** Tidak ada.
- **Risiko:** Rendah. Pastikan query PDF tetap berbatas waktu/jumlah baris (misalnya maks 500 baris atau per rentang bulan) agar pemakaian memori Worker tetap aman saat membentuk dokumen.

---

## 3. Matriks Prioritas & Urutan Rekomendasi

| # | Fitur | Impact | Effort | Perubahan Skema D1 | Risiko | Fase |
|---|---|---|---|---|---|---|
| 1 | Filter Riwayat Transaksi per Teman (+ perbaikan selisih `netBalance`) | Tinggi | `S` | Tidak | Rendah | **Fase 1** |
| 6 | Aksi Cepat dari Kartu Teman (+ perluas `TransactionModalDefaults`) | Tinggi | `S` | Tidak | Rendah | **Fase 1** |
| 2 | Pengingat Tagihan Ramah via WhatsApp Deep Link (`wa.me/?text=...`) | Tinggi | `S` | Tidak | Rendah | **Fase 1** |
| 9 | Catat Hutang/Piutang via **Catatan Suara** menyebut Nama Teman | Tinggi | `M` | Tidak | Sedang | **Fase 2** |
| 5 | QR Tagihan Dinamis | Sedang | `S` | Tidak | Sedang | **Fase 2** |
| 10 | Rekap PDF per Teman (memakai `pdf-lib`) | Sedang | `S` | Tidak | Rendah | **Fase 2** |
| 8 | Privasi & Anti-Spam Teman (rotasi kode, blokir, batas harian, lookup) | Tinggi | `M` | Ya (`FriendshipStatus.BLOCKED`, `User.allowFriendLookup`) | Sedang | **Fase 2** |
| 7 | Statistik Ringkas per Teman | Sedang | `S` | Tidak | Rendah | **Fase 2** |
| 4 | Jatuh Tempo & Catatan Konteks Hutang | Sedang | `M` | Ya (`Transaction.dueDate`, `Transaction.note`, indeks) | Sedang | **Fase 3** |
| 3 | Grup Patungan / Nongkrong / Kos (>2 orang + *debt simplification*) | Tinggi | `L` | Ya (4 tabel grup baru + relasi opsional) | Tinggi | **Fase 3** |

---

## 4. Peta Ketergantungan Antar Fase

```mermaid
flowchart LR
    F1A["Fase 1: Filter Riwayat\nper Teman + Fix netBalance"]
    F1B["Fase 1: Aksi Cepat Kartu\n+ Modal Defaults"]
    F1C["Fase 1: Pengingat WA\n(wa.me/?text=...)"]

    F2A["Fase 2: Suara -> Match\nTeman ACCEPTED"]
    F2B["Fase 2: QR Tagihan\nDinamis"]
    F2C["Fase 2: Rekap PDF\nper Teman (pdf-lib)"]
    F2D["Fase 2: Statistik\nRingkas per Teman"]
    F2E["Fase 2: Privasi &\nAnti-Spam Teman"]

    F3A["Fase 3: Jatuh Tempo &\nCatatan Konteks"]
    F3B["Fase 3: Grup Patungan\n+ Debt Simplification"]

    F1A --> F2C
    F1A --> F2D
    F1B --> F2B
    F2A --> F3B
    F2D --> F3A
    F1C --> F3A
```

### Mengapa Urutan Ini Dipilih
- **Fase 1** menghilangkan friksi paling nyata di `/friends` dengan **nol migrasi D1** dan **risiko rendah**. Memperluas `TransactionModalDefaults` dan menambah filter `friendId` sekaligus menjadi fondasi langsung bagi fitur Fase 2 (`QR Tagihan Dinamis`, `Rekap PDF`, dan `Statistik`).
- **Fase 2** mengoptimalkan aset yang sudah ada (`voice.ts`, `qr-code.tsx`, `pdf-lib`) sekaligus menutup celah anti-spam dan privasi sebelum basis pengguna jaringan **Teman** membesar. Catatan kecil tanpa migrasi (menghapus `email: true` dari `PUBLIC_FRIEND_SELECT`) dapat diselipkan segera.
- **Fase 3** menunda perubahan skema besar (`FriendGroup*`, `dueDate`) hingga alur 1-ke-1 benar-benar mulus, sehingga kompleksitas pembulatan multi-anggota dan pengingat jatuh tempo tidak membebani pengembangan lebih awal.
