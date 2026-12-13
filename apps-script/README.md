# Pasang backend dashboard baru

`Code.gs` pada folder ini adalah satu-satunya backend yang perlu disalin. Ia membaca dan menyimpan data dashboard ke spreadsheet yang dikonfigurasi. Proyek ini memerlukan **Advanced Google Sheets service** untuk menyimpan dalam satu batch bersama riwayat. Perubahan repo tidak otomatis memperbarui Apps Script atau mengisi URL dashboard.

## Konfigurasi Apps Script

1. Buat proyek Apps Script baru. Hapus kode contoh, lalu salin seluruh isi [`Code.gs`](Code.gs). Simpan.
2. Di **Services / Layanan**, klik **+**, tambahkan **Google Sheets API** (identifier `Sheets`, versi v4). Jika memakai proyek Google Cloud standar, aktifkan juga Google Sheets API pada proyek Cloud tersebut. Akun pemilik deployment harus dapat mengedit spreadsheet.
3. Di **Project Settings → Script properties**, tambahkan:
   - `SPREADSHEET_ID`: ID spreadsheet dari URL Google Sheets, antara `/d/` dan `/edit`.
   - `EDIT_SECRET`: kunci khusus dashboard, **acak minimal 24 karakter**, sebaiknya 32 karakter atau lebih dari pembuat kata sandi. Jangan gunakan PIN lama atau kata sandi Google. Jangan kirim kunci ini melalui chat dan jangan simpan di repo. Jika properti kosong atau terlalu pendek, edit dinonaktifkan.
4. Pastikan spreadsheet memiliki tab `Central PG2`, `FM4`, `OP2` dan `Riwayat Bengkel PG2`, dengan header A1:R1 dan header riwayat A1:H1 sesuai kode. Pertahankan backup spreadsheet; backend tidak membuat tab/rumus atau memperbaiki layout.
5. **Deploy → New deployment → Web app**. Jalankan sebagai pemilik proyek dan berikan otorisasi. Agar GitHub Pages publik bisa mengakses web app tanpa login Google, pilih akses **Anyone**. Ini membuka **semua data dan riwayat API untuk publik**, bukan hanya pemilik link. Jika data tidak boleh publik, arsitektur ini tidak cocok tanpa sistem autentikasi baca yang terpisah.
6. Salin URL web app yang berakhir `/exec` dan kirim URL itu kepada pengelola dashboard, **bukan kunci edit**. Isi URL di konstanta `API_URL` dalam `pg2-redesign.js`, lalu commit/deploy Pages. URL kosong berarti dashboard tidak tersambung. Setiap perubahan Apps Script perlu deployment versi baru melalui Manage deployments.

## Cara kerja dan batasan

- Baca menggunakan JSONP lintas origin tanpa autentikasi; situs lain juga dapat membacanya. Kode web app tepercaya sepenuhnya oleh browser yang memuatnya. Jangan isi URL selain deployment tepercaya.
- Edit menggunakan kunci bersama dalam body POST HTTPS, bukan URL. Browser membaca hasil menggunakan ID acak sementara dan polling; kunci tidak termasuk ID tersebut. Ini **bukan identitas individual, hak akses per bengkel, rate limiting, atau perlindungan memadai bila kuncinya mudah ditebak**. Pemegang kunci dapat mengedit semua bengkel. Batasi penyebaran, gunakan kunci acak kuat, rotasi lewat Script properties jika bocor, dan batasi siapa yang dapat mengedit proyek/properties. Pelapor hanyalah label bebas.
- Backend memvalidasi kolom dan nilai, menolak perubahan sel yang memiliki rumus, membandingkan revisi aktivitas, lalu mengirim perubahan, metadata, dan riwayat sebagai satu `Sheets.Spreadsheets.batchUpdate`. Jika validasi batch gagal, Sheets menolak batch tersebut; tidak ada jaminan respons selalu diterima browser. Jika hasil tidak diketahui, sinkronkan dan periksa spreadsheet/riwayat sebelum mencoba lagi. Hasil polling disimpan sementara di CacheService dan bisa kedaluwarsa atau terbuang.
- Script lock menyerialkan request dari proyek Apps Script ini saja. Edit langsung spreadsheet, proyek lain, atau perhitungan formula dapat terjadi di antara pemeriksaan revisi dan penulisan; ini **bukan compare-and-swap atomik terhadap editor spreadsheet lain**. Riwayat tidak merekam edit langsung spreadsheet dan bukan audit identitas tepercaya.
- Perubahan jenis aset tidak mengubah rumus target; periksa rumus target setelah mengubah jenis aset. Sel berisi rumus tidak dapat diedit lewat dashboard. Realisasi dan target hanya diterima sebagai bilangan bulat nonnegatif, target lebih dari nol, realisasi tidak melebihi target. Progres manual hanya untuk baris tanpa jumlah dan tanpa formula progres.
- Backend melakukan pembacaan berkelompok per tab dan membatasi riwayat pada 100 baris terakhir, tanpa cache data server. Tidak ada klaim peningkatan kecepatan sampai diukur pada deployment nyata. Akses Apps Script dan Sheets dibatasi oleh kuota layanan Google.

Tes otomatis di repo menggunakan layanan tiruan; belum memverifikasi deployment nyata atau kompatibilitas seluruh data dan perangkat. Pengujian nyata sebaiknya dilakukan pada salinan sebelum memakai data operasional.
