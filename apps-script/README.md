# Pasang backend dashboard baru

**Peringatan: edit tidak memakai autentikasi. Siapa pun yang dapat mengakses endpoint, termasuk program otomatis, dapat mengubah spreadsheet. URL bukan pembatas akses.**

`Code.gs` pada folder ini adalah satu-satunya backend yang perlu disalin. Ia membaca dan menyimpan data dashboard ke spreadsheet yang dikonfigurasi. Proyek ini memerlukan **Advanced Google Sheets service** untuk menyimpan dalam satu batch bersama riwayat. Perubahan repo tidak otomatis memperbarui Apps Script atau mengisi URL dashboard.

## Konfigurasi Apps Script

1. Buat proyek Apps Script baru. Hapus kode contoh, lalu salin seluruh isi [`Code.gs`](Code.gs). Simpan.
2. Di **Services / Layanan**, klik **+**, tambahkan **Google Sheets API** (identifier `Sheets`, versi v4). Jika memakai proyek Google Cloud standar, aktifkan juga Google Sheets API pada proyek Cloud tersebut. Akun pemilik deployment harus dapat mengedit spreadsheet.
3. Di **Project Settings → Script properties**, pastikan `SPREADSHEET_ID` berisi ID spreadsheet dari URL Google Sheets, antara `/d/` dan `/edit`. Backend ini tidak menggunakan PIN atau kunci edit.
4. Pastikan spreadsheet memiliki tab `Central PG2`, `FM4`, `OP2` dan `Riwayat Bengkel PG2`, dengan header A1:R1 dan header riwayat A1:H1 sesuai kode. Pertahankan backup spreadsheet; backend tidak membuat tab/rumus atau memperbaiki layout.
5. **Deploy → New deployment → Web app**. Jalankan sebagai pemilik proyek dan berikan otorisasi. Agar GitHub Pages publik bisa mengakses web app tanpa login Google, pilih akses **Anyone**. Ini membuka **semua data dan riwayat API untuk publik**, bukan hanya pemilik link. Jika data tidak boleh publik, arsitektur ini tidak cocok tanpa sistem autentikasi baca yang terpisah.
6. Salin URL web app yang berakhir `/exec` dan kirim URL itu kepada pengelola dashboard. Isi URL di konstanta `API_URL` dalam `pg2-redesign.js`, lalu commit/deploy Pages. URL kosong berarti dashboard tidak tersambung. Setiap perubahan Apps Script perlu deployment versi baru melalui Manage deployments.

## Cara kerja dan batasan

- Baca menggunakan JSONP lintas origin tanpa autentikasi; situs lain juga dapat membacanya. Kode web app tepercaya sepenuhnya oleh browser yang memuatnya. Jangan isi URL selain deployment tepercaya.
- Edit tanpa autentikasi menggunakan POST HTTPS dan respons sementara dengan ID acak. **Siapa pun yang dapat mengakses endpoint dapat mengedit semua bengkel**; ID acak polling bukan autentikasi, dan tidak ada rate limiting, identitas individu, atau izin per bengkel. Nama pelapor hanyalah label bebas. Hindari memasukkan data yang tidak boleh diakses publik dan simpan cadangan secara rutin.
- Backend memvalidasi kolom dan nilai, menolak perubahan sel yang memiliki rumus, membandingkan revisi aktivitas, lalu mengirim perubahan, metadata, dan riwayat sebagai satu `Sheets.Spreadsheets.batchUpdate`. Jika validasi batch gagal, Sheets menolak batch tersebut; tidak ada jaminan respons selalu diterima browser. Jika hasil tidak diketahui, sinkronkan dan periksa spreadsheet/riwayat sebelum mencoba lagi. Hasil polling disimpan sementara di CacheService dan bisa kedaluwarsa atau terbuang.
- Script lock menyerialkan request dari proyek Apps Script ini saja. Edit langsung spreadsheet, proyek lain, atau perhitungan formula dapat terjadi di antara pemeriksaan revisi dan penulisan; ini **bukan compare-and-swap atomik terhadap editor spreadsheet lain**. Riwayat tidak merekam edit langsung spreadsheet dan bukan audit identitas tepercaya.
- Perubahan jenis aset tidak mengubah rumus target; periksa rumus target setelah mengubah jenis aset. Sel berisi rumus tidak dapat diedit lewat dashboard. Realisasi dan target hanya diterima sebagai bilangan bulat nonnegatif, target lebih dari nol, realisasi tidak melebihi target. Progres manual hanya untuk baris tanpa jumlah dan tanpa formula progres.
- Backend membaca nilai per tab dan mencoba mengambil rumus ketiga tab dalam satu panggilan Sheets API, dengan fallback ke pembacaan biasa jika gagal. Hasil dashboard dicache di CacheService selama 15 detik untuk mempercepat pembukaan berulang. `meta.diambil` adalah waktu snapshot sumber dan tetap stabil saat cache-hit; `meta.cacheHitAt` menunjukkan waktu respons cache. Setiap save memajukan generasi cache sebelum batch tulis, sehingga pembacaan lama yang masih berjalan tidak dapat mempublikasikan ulang cache setelah save. Edit spreadsheet langsung tetap dapat tertunda terlihat sampai TTL habis. Payload lebih besar dari batas aman tidak dicache. Riwayat dibatasi pada 100 baris terakhir. `meta.waktuBackendMs` adalah waktu fungsi baca backend per permintaan, bukan termasuk jaringan browser atau waktu startup; `meta.metodeRumus` menunjukkan `batch` atau `fallback`. Tidak ada klaim peningkatan kecepatan sampai diukur pada deployment nyata. Akses Apps Script dan Sheets dibatasi oleh kuota layanan Google.

Tes otomatis di repo menggunakan layanan tiruan; belum memverifikasi deployment nyata atau kompatibilitas seluruh data dan perangkat. Pengujian nyata sebaiknya dilakukan pada salinan sebelum memakai data operasional.

## Memperbarui deployment yang sudah ada

Salin ulang seluruh `Code.gs`, simpan, lalu pilih **Deploy → Manage deployments → Edit** (ikon pensil), pilih **New version**, kemudian **Deploy**. Pertahankan deployment yang sama agar URL `/exec` tidak berubah. Mengganti Script properties saja tidak mengubah kode deployment. Dashboard versi baru akan tetap baca saja sampai backend yang diperbarui secara eksplisit melaporkan `publicEdit: true`. Setelah deploy, beri tahu pengelola agar respons dan integrasi dapat diperiksa. Jangan melakukan uji perubahan terhadap data operasional yang tidak ingin diubah.

## Jika muncul “Hasil simpan belum diketahui”

Pesan ini dapat berarti terjadi exception saat pemrosesan atau panggilan batch; ia bukan bukti bahwa simpan pasti berhasil atau gagal. Jangan kirim ulang otomatis. Sinkronkan dan periksa sel yang diedit serta tab riwayat. Nama spreadsheet tujuan harus dipastikan melalui Script properties, bukan hanya kemiripan data.

Kode terbaru mencatat rincian exception pada **Apps Script → Executions / Eksekusi**, bukan dalam respons publik. Buka eksekusi `doPost` yang waktunya sesuai dan periksa log “Penyimpanan gagal”. Jangan membagikan ID spreadsheet, email, atau data sensitif yang mungkin tercantum di log. Jika layanan `Sheets` belum ditambahkan, backend mendeteksinya sebelum mengirim batch dan menampilkan petunjuk. Pastikan Google Sheets API ditambahkan pada Services dengan identifier `Sheets`, telah diotorisasi, dan deployment memakai versi terbaru. Jika memakai proyek Cloud standar, pastikan API diaktifkan juga di proyek tersebut. Penyebab lain masih mungkin dan perlu diperiksa dari log; pembacaan dashboard yang berhasil tidak membuktikan bahwa layanan penulisan sudah siap.
