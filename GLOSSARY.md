# UangKU

Aplikasi pencatatan keuangan pribadi dan pasangan berbasis input manual dan catatan suara, mencakup pengelolaan arus kas multi-dompet, hutang-piutang, serta transparansi keuangan bersama tanpa integrasi perbankan otomatis.

## Keuangan Inti

**Dompet**:
Wadah penyimpanan dana milik pengguna (seperti tunai, rekening bank, atau e-wallet) yang memiliki saldo berjalan.
_Avoid_: Akun, rekening, kantong, wallet

**Kategori**:
Label klasifikasi untuk mengelompokkan **Transaksi** berdasarkan tujuan pemasukan atau pengeluarannya (misalnya Makan & Minum, Transportasi, Gaji).
_Avoid_: Tag, grup, pos

**Transaksi**:
Catatan perpindahan nilai uang berupa pemasukan atau pengeluaran yang tercatat pada satu **Dompet** dan satu **Kategori**.
_Avoid_: Entri, mutasi, log

**Transfer**:
Pemindahan dana dari satu **Dompet** ke **Dompet** lain milik pengguna tanpa dihitung sebagai pemasukan ataupun pengeluaran dalam laporan arus kas.
_Avoid_: Pindah buku, transaksi internal

**Anggaran**:
Batas rencana pengeluaran bulanan yang ditetapkan secara opsional pada satu **Kategori** tertentu.
_Avoid_: Limit, kuota, budget

**Transaksi Berulang**:
Aturan jadwal otomatis (harian, mingguan, atau bulanan) yang membentuk **Transaksi** atau **Transfer** nyata serta memperbarui saldo **Dompet** tepat waktu secara idempoten saat tanggal jatuh tempo WIB tercapai. Di layar ditulis **Transaksi rutin**.
_Avoid_: Auto-debit, langganan bank, template manual

## Keuangan Pasangan

**Ruang Pasangan**:
Ruang kolaborasi yang menghubungkan tepat dua pengguna melalui kode undangan untuk memantau total keuangan dan pengeluaran bersama. Ketika salah satu pengguna keluar, **Ruang Pasangan** langsung dilepas tanpa menyimpan arsip: **Dompet Bersama** diubah menjadi **Dompet** pribadi dengan saldo utuh, sementara sisa **Hutang** dan **Piutang** tetap tersimpan sebagai catatan manual dengan nama pihak terkait.
_Avoid_: Grup couple, tim, workspace pasangan, arsip ruang pasangan, hapus saldo

**Dompet Bersama**:
**Dompet** yang dimiliki bersama di dalam **Ruang Pasangan** sehingga saldo dan setiap **Transaksi**-nya dapat dilihat serta dicatat oleh kedua pasangan.
_Avoid_: Rekening bersama, kantong couple

**Patungan**:
**Transaksi** pengeluaran bersama di dalam **Ruang Pasangan** yang dibayar terlebih dahulu oleh satu pasangan dan dibagi porsinya (bawaan 50/50 atau porsi kustom), sehingga otomatis membentuk **Piutang** bagi pembayar dan **Hutang** bagi pasangan lainnya tanpa menggandakan total pengeluaran maupun total saldo gabungan di **Ruang Pasangan**.
_Avoid_: Split bill, talangan, bagi rata

## Pertemanan

**Teman**:
Hubungan saling terhubung antar dua pengguna UangKU di luar **Ruang Pasangan** untuk melihat ringkasan saldo **Hutang** dan **Piutang** bersih serta mempercepat pencatatan transaksi bersama.
_Avoid_: Kontak eksternal, follower, anggota grup

**Kode Teman**:
Kode unik 8 karakter huruf besar dan angka yang dapat dibagikan sebagai teks atau kode QR agar pengguna lain dapat mengirim permintaan **Teman** secara langsung.
_Avoid_: ID publik, link rahasia, token teman

## Hutang & Piutang

**Piutang**:
Catatan uang yang dipinjamkan kepada pihak luar atau porsi **Patungan** yang ditalangi untuk pasangan; saat dicatat langsung mengurangi saldo **Dompet** pemberi, dan saat berstatus **Lunas** akan menambah kembali saldo **Dompet** tujuan.
_Avoid_: Pinjaman keluar, tagihan, receivable

**Hutang**:
Catatan kewajiban pembayaran kepada pihak luar atau kepada pasangan (termasuk porsi **Patungan** yang belum dibayar) yang tidak menambah saldo **Dompet** saat dicatat, dan baru mengurangi saldo **Dompet** ketika dilunasi.
_Avoid_: Pinjaman masuk, tanggungan, debt, paylater

**Konfirmasi Pelunasan**:
Mekanisme persetujuan dua arah untuk **Hutang** dan **Piutang** yang saling tertaut, baik antar pasangan di **Ruang Pasangan** maupun antar **Teman** yang sudah terhubung, di mana pihak pembayar menandai sudah membayar lalu pihak penerima mengonfirmasi penerimaan dana agar saldo **Dompet** keduanya diperbarui dan status berubah menjadi Lunas.
_Avoid_: Settle up, approve bayar

## Pencatatan Berbasis Suara

**Catatan Suara**:
Rekaman audio berbahasa Indonesia dari pengguna yang ditranskripsikan menjadi teks lalu diekstrak menjadi satu atau lebih **Draft Transaksi AI**.
_Avoid_: Voice command, rekaman TTS

**Draft Transaksi AI**:
Usulan **Transaksi**, **Transfer**, **Patungan**, **Hutang**, atau **Piutang** hasil ekstraksi dari **Catatan Suara** atau **Pindai Struk** yang wajib ditinjau dan dikonfirmasi pengguna sebelum mengubah saldo **Dompet**.
_Avoid_: Auto-entry, preview suara

**Pindai Struk**:
Pemrosesan gambar struk belanja, nota warung, atau bukti transfer/QRIS secara sementara di memori untuk diekstrak menjadi **Draft Transaksi AI** tanpa menyimpan foto tersebut secara permanen di server.
_Avoid_: Arsip struk otomatis, upload wajib

**Lampiran Bukti**:
Berkas gambar opsional (seperti foto struk belanja atau bukti transfer pelunasan) yang dapat dilampirkan pada sebuah **Transaksi** atau **Konfirmasi Pelunasan**.
_Avoid_: Dokumen, file wajib




