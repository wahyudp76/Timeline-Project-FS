# Backend PG2 baru — tahap 1: hanya baca

**Belum menggantikan seluruh backend lama.** Sumber `Code.gs` pada folder ini menghasilkan data untuk dashboard dan membaca 100 baris riwayat terakhir. Tidak ada fungsi tulis atau pengaturan PIN. Frontend versi 38 menonaktifkan tombol edit ketika menerima `meta.editEnabled: false`. Backend menolak `pg2save8`. Edit langsung melalui spreadsheet tetap mungkin sesuai izin Google Sheets dan tidak dicatat sebagai riwayat dashboard.

## Sebelum mencoba

1. Buat **salinan** spreadsheet beserta ketiga tab bengkel dan `Riwayat Bengkel PG2`. Pastikan rumus referensi tetap bekerja pada salinan. Jangan gunakan data rahasia untuk tes publik.
2. Buat proyek Apps Script kosong dan salin **hanya** `apps-script/pg2-readonly/Code.gs` ke file `Code.gs` proyek baru. Jangan salin `apps-script/Code.gs` yang merupakan arsip lama.
3. Pada **Project Settings → Script properties**, tambahkan `SPREADSHEET_ID` dengan ID spreadsheet **salinan** dari URL (di antara `/d/` dan `/edit`). Jangan taruh PIN, token, atau ID spreadsheet ke dalam kode publik.
4. Deploy sebagai web app: jalankan sebagai pemilik proyek, akses **Anyone** bila dashboard GitHub Pages diakses tanpa login. Ini berarti **siapa pun yang memiliki URL dapat membaca semua data dan riwayat yang dikirim API**, bukan hanya pengunjung dashboard. Jangan deploy demikian bila datanya tidak boleh dibaca publik. JSONP juga memungkinkan situs lain membaca data. Menggunakan URL yang sulit ditebak bukan kontrol akses.
5. Beri otorisasi akses spreadsheet ketika diminta. Buka URL `/exec?action=pg2data8` untuk memeriksa `ok`, tiga bengkel, data dan `editEnabled: false`. Jangan membagikan URL yang mengandung rahasia.
6. Kirim URL `/exec` baru ke pengelola dashboard. URL saat ini di frontend masih menunjuk endpoint lama; perlu diubah dan diuji terpisah sebelum situs bisa tersambung. Uji seluruh data dibandingkan salinan, termasuk tanggal, rumus target, realisasi, 0 vs kosong, dan riwayat sebelum mempertimbangkan penggunaan produksi. Deployment Apps Script tidak otomatis diperbarui oleh commit repo: setelah perubahan kode, buat versi deployment baru.

Struktur yang dibaca: header A1:R1 harus cocok persis seperti spreadsheet saat audit; semua tab harus tersedia. Untuk mencegah data salah tampil, perubahan header, nomor duplikat, atau tab hilang menyebabkan gagal tertutup. Riwayat dibaca dari `Riwayat Bengkel PG2`, urutan baris terbaru dianggap paling baru. Nilai formula progres tidak dianggap laporan jika realisasi jumlah kosong. Tidak ada cache server sehingga perubahan spreadsheet bisa terbaca pada sinkronisasi berikutnya; pembacaan dibatasi pada kolom yang diperlukan dan 100 baris riwayat terakhir. Ini bukan bukti bahwa performa sudah lebih cepat: perlu ukur pada deployment nyata.

## Tahap berikutnya

Penyimpanan aman belum dibuat: hindari menghidupkan JSONP GET yang mengirim PIN di URL. Desain baru harus diuji terhadap formula, penanganan konflik, pencatatan riwayat, kegagalan parsial dan otorisasi sebelum memungkinkan edit produksi. Perubahan langsung di spreadsheet dapat bersamaan dengan penulisan backend, sehingga kunci Apps Script saja tidak dapat menjamin tidak ada konflik.
