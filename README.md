# Field Support PG2 — Timeline Persiapan Irigasi 2027

Dashboard untuk Central PG2, FM4 dan OP2, disajikan melalui [GitHub Pages](https://wahyudp76.github.io/Timeline-Project-FS/) sebagai PWA. Satu aktivitas di tiga bengkel dihitung sebagai tiga baris global. Progres kosong berbeda dari 0%; rata-rata adalah rata-rata sederhana dari progres yang dilaporkan. Tanggal rencana lewat bukan kepastian keterlambatan.

## Struktur dan pengaturan

| Berkas | Fungsi |
| --- | --- |
| `index.html`, `pg2-redesign.css`, `pg2-redesign.js` | Tampilan dashboard dan klien API |
| `apps-script/Code.gs` | **Satu-satunya kode backend Apps Script** untuk disalin ke proyek baru |
| `apps-script/README.md` | Konfigurasi, deployment, keamanan, dan keterbatasan backend |
| `manifest.webmanifest`, `sw.js`, `icon-*.png` | PWA dan app-shell |
| `test/`, `scripts/audit-browser.cjs` | Tes sintetis tanpa penulisan produksi |

`API_URL` di `pg2-redesign.js` menunjuk web app Apps Script yang diberikan pemilik; spreadsheet tujuan diatur pada Script properties `SPREADSHEET_ID` di proyek Apps Script. Pastikan nilai lengkapnya sesuai dengan Timeline FS. Mengubah GitHub Pages **tidak** membuat atau memperbarui deployment Apps Script. Ikuti panduan backend untuk mengonfigurasi Script properties dan layanan Google Sheets API.

Backend membaca kolom yang digunakan dari tiga tab bengkel serta sampai 100 baris terakhir tab `Riwayat Bengkel PG2`. Hasil baca dashboard dicache singkat selama 15 detik untuk mengurangi pembacaan spreadsheet berulang; cache dibatalkan setelah simpan melalui dashboard. Edit langsung di spreadsheet dapat terlihat terlambat hingga TTL habis. Cache dilewati otomatis bila payload terlalu besar atau cache gagal. Rumus ketiga bengkel dicoba melalui satu permintaan Sheets API; bila tidak tersedia kembali ke pembacaan biasa. Panel dashboard lain dibuat saat dibuka, bukan seluruhnya sekaligus. Progres dari rumus tidak dianggap laporan jika jumlah selesai kosong. Nomor duplikat atau header yang berubah menyebabkan pembacaan gagal agar data tidak ditampilkan secara keliru. Riwayat hanya mencakup perubahan yang dicatat backend, bukan edit langsung di spreadsheet; nama pelapor tidak diverifikasi.

Penyimpanan mengirim semua perubahan melalui satu POST dan satu batch Google Sheets API bersama riwayat. Backend menolak sel yang berisi rumus, memvalidasi nilai dan membandingkan revisi baris. **Edit tidak memakai autentikasi**: siapa pun yang dapat mengakses endpoint dapat menulis perubahan ke spreadsheet. Hasil yang tidak diketahui harus diperiksa lewat sinkronisasi, bukan dikirim ulang otomatis. Lihat batasan konflik dan keamanan di panduan backend; penguncian tidak menghentikan edit langsung melalui spreadsheet.

Service worker menyimpan app-shell, bukan data spreadsheet. Jika sinkronisasi gagal, data disembunyikan dan edit dinonaktifkan. Perubahan frontend memerlukan peningkatan versi aset di `index.html` dan `sw.js`.

## Fitur operasional dan keterbatasan

- **Perlu dikonfirmasi** mengikuti cakupan bengkel dan dapat disaring menurut bengkel, PIC, dan alasan: target rencana lewat atau dalam 7 hari (termasuk hari ini, WIB), Berjalan tanpa progres, Tertunda, kendala, atau jumlah terisi tanpa jenis aset. Kondisi tersebut adalah petunjuk, bukan bukti kesalahan/keterlambatan. Belum ada indikator lama tidak diperbarui karena API tidak menyediakan waktu pembaruan yang dapat diverifikasi.
- **Perbandingan aktivitas** selalu menampilkan ketiga bengkel dan mencocokkan nama aktivitas serta kategori setelah trim dan penyamaan huruf besar/kecil. Nama yang sama tidak menjamin pekerjaan identik; data duplikat dalam satu bengkel ditandai untuk diperiksa. Angka dan satuan perlu dikonfirmasi di spreadsheet, tidak ditebak.
- Editor menjelaskan kolom jumlah/progres yang dikunci rumus dan membacakan ulang nilai yang dikirim setelah backend mengakui simpan. Hasil berbeda dapat berarti data berubah lagi; membaca ulang tidak menjamin nilai tetap. Hasil tidak diketahui: **jangan kirim ulang otomatis**, tutup dialog, sinkronkan, lalu periksa nilai dan riwayat/spreadsheet. Edit langsung di spreadsheet tidak terekam oleh dashboard.
- Progres manual hanya dapat digunakan untuk kegiatan umum tanpa jumlah dan bila sel progres bukan rumus. Tentukan bersama pemilik spreadsheet cara mengisi kegiatan umum yang selnya masih berupa rumus; jangan menimpa rumus atau menganggap kosong sebagai nol.
- Filter riwayat berdasarkan cakupan, pencarian aktivitas/nomor dan tanggal WIB bekerja hanya pada maksimal 100 entri terakhir. Identitas pelapor tidak diverifikasi.
- Waktu baca dan waktu simpan plus baca ulang yang tampil adalah pengukuran **satu operasi** dari browser, termasuk jaringan. Backend terbaru juga menampilkan waktu pemrosesan server; hasil tidak dapat dibandingkan dengan pengukuran frontend jika bukan sampel dan kondisi yang sebanding. Catat beberapa sampel di perangkat dan jaringan lapangan, termasuk kegagalan; itu belum merupakan benchmark atau bukti peningkatan kecepatan. Tidak ada data performa yang dikirim ke server untuk analitik.

## Cadangan dan verifikasi aman

1. Pemilik membuat salinan spreadsheet melalui **File → Make a copy / Buat salinan** secara berkala dan sebelum perubahan besar, menyimpan salinan dengan akses terbatas, tanggal dan nama yang jelas. Periksa tab, rumus, izin, dan pemulihan salinan. Repo/dashboard tidak melakukan backup otomatis.
2. Untuk menguji penulisan tanpa menyentuh data operasional, buat **proyek dan deployment Apps Script terpisah**, atur `SPREADSHEET_ID` hanya ke spreadsheet salinan, dan gunakan frontend uji terpisah yang menunjuk ke deployment uji. Jangan ubah Script properties deployment produksi untuk tes. Keduanya tetap terbuka untuk edit publik sesuai konfigurasi; batasi masa penggunaan dan hapus deployment uji setelah selesai.
3. Pada salinan, catat nilai awal dan rumus; uji ubah beberapa kolom, nol dan kosong, konflik dua editor serta kolom rumus. Periksa nilai hasil, metadata dan riwayat, lalu uji pemulihan. Ini membutuhkan otorisasi dan setup pemilik; tes otomatis di repo tidak membuktikan write deployment nyata.

## Pengujian

`node --test` menjalankan tes unit dengan layanan Sheets simulasi. Tes browser opsional `scripts/audit-browser.cjs` membutuhkan Node, Playwright Core, Chromium, dan server lokal; seluruh panggilan Apps Script dicegat dan menggunakan data sintetis. Contoh:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
# terminal lain setelah menyiapkan Playwright dan Chromium:
AUDIT_BASE_URL=http://127.0.0.1:8000/ CHROMIUM_PATH=/path/ke/chromium node scripts/audit-browser.cjs
```

Tes ini tidak memverifikasi deployment Apps Script nyata, performa aktual, seluruh data spreadsheet atau seluruh perangkat.
