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

Backend baru membaca kolom yang digunakan dari tiga tab bengkel serta sampai 100 baris terakhir tab `Riwayat Bengkel PG2`, tanpa cache data server. Progres dari rumus tidak dianggap laporan jika jumlah selesai kosong. Nomor duplikat atau header yang berubah menyebabkan pembacaan gagal agar data tidak ditampilkan secara keliru. Riwayat hanya mencakup perubahan yang dicatat backend, bukan edit langsung di spreadsheet; nama pelapor tidak diverifikasi.

Penyimpanan mengirim semua perubahan melalui satu POST dan satu batch Google Sheets API bersama riwayat. Backend menolak sel yang berisi rumus, memvalidasi nilai dan membandingkan revisi baris. **Edit tidak memakai autentikasi**: siapa pun yang dapat mengakses endpoint dapat menulis perubahan ke spreadsheet. Hasil yang tidak diketahui harus diperiksa lewat sinkronisasi, bukan dikirim ulang otomatis. Lihat batasan konflik dan keamanan di panduan backend; penguncian tidak menghentikan edit langsung melalui spreadsheet.

Service worker menyimpan app-shell, bukan data spreadsheet. Jika sinkronisasi gagal, data disembunyikan dan edit dinonaktifkan. Perubahan frontend memerlukan peningkatan versi aset di `index.html` dan `sw.js`.

## Pengujian

`node --test` menjalankan tes unit dengan layanan Sheets simulasi. Tes browser opsional `scripts/audit-browser.cjs` membutuhkan Node, Playwright Core, Chromium, dan server lokal; seluruh panggilan Apps Script dicegat dan menggunakan data sintetis. Contoh:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
# terminal lain setelah menyiapkan Playwright dan Chromium:
AUDIT_BASE_URL=http://127.0.0.1:8000/ CHROMIUM_PATH=/path/ke/chromium node scripts/audit-browser.cjs
```

Tes ini tidak memverifikasi deployment Apps Script nyata, performa aktual, seluruh data spreadsheet atau seluruh perangkat.
