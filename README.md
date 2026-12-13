# Field Support PG2 — Timeline Persiapan Irigasi 2027

Dashboard operasional untuk Central PG2, FM4, dan OP2, disajikan melalui [GitHub Pages](https://wahyudp76.github.io/Timeline-Project-FS/) sebagai Progressive Web App (PWA).

## Fungsi dan interpretasi

- Ringkasan rencana, laporan, pekerjaan yang dimulai, dan hal yang perlu dilengkapi.
- Timeline per aktivitas dan milestone per kategori; beban bulanan dihitung dari irisan tanggal rencana, bukan penyelesaian aktual.
- Daftar aktivitas dengan pencarian, filter, ekspor CSV, dan edit per bengkel menggunakan PIN.
- Indikator dan filter untuk memeriksa tanggal rencana, peringatan aset/realisasi melebihi target, serta status Selesai dengan progres yang dilaporkan di bawah 100%. Ini hanya indikasi, bukan koreksi otomatis; rumus spreadsheet tidak dapat diverifikasi oleh frontend.
- Analisis status dan progres, serta riwayat hingga 100 perubahan yang dikirim backend. Perubahan langsung di spreadsheet tidak tercatat dalam riwayat dashboard; nama pelapor tidak diverifikasi.
- Global PG2 menggabungkan tiga bengkel; aktivitas yang sama di tiga bengkel dihitung sebagai tiga baris.
- Progres kosong bukan 0%. Rata-rata adalah rata-rata sederhana dari nilai progres yang dilaporkan, bukan rata-rata berbobot target atau jumlah aset. Target lewat berarti tanggal rencana telah lewat dan status belum Selesai, bukan kepastian keterlambatan aktual. Rencana awal perlu dikonfirmasi bengkel.

## Struktur

| Berkas | Kegunaan |
| --- | --- |
| `index.html` | Struktur antarmuka dashboard |
| `pg2-redesign.js` | Logika tampilan, perhitungan, sinkronisasi, dan edit |
| `pg2-redesign.css` | Tampilan responsif |
| `manifest.webmanifest`, `sw.js`, `icon-*.png` | PWA dan cache app-shell |
| `apps-script/Code.gs`, `apps-script/Sidebar.html` | **Arsip versi lama**, bukan backend baru |
| `apps-script/pg2-readonly/Code.gs` | Backend baru **tahap baca saja**, petunjuk dan batasan di folder tersebut |

## Backend dan deployment

Endpoint lama telah dihapus menurut informasi pemilik; dashboard belum tersambung sampai URL baru dikonfigurasi. Backend baru tahap baca saja dan panduan pengujian ada di [`apps-script/pg2-readonly/README.md`](apps-script/pg2-readonly/README.md). **Fungsi edit backend baru belum tersedia.**

Frontend menggunakan `API_URL` di `pg2-redesign.js`. Ia mengharapkan respons `pg2data8` dengan `ok`, `meta.versiData` bernilai 8, `activities`, dan `history`, serta memakai `pg2save8` untuk menyimpan perubahan satu kolom per permintaan. Jika beberapa kolom diedit, penyimpanan tidak atomik: sebagian dapat berhasil sebelum kegagalan.

**Jangan menyalin atau men-deploy `apps-script/Code.gs` di repo ini ke proyek aktif.** Kode tersebut menggunakan kontrak lama dan tidak sesuai frontend v8. Ambil dan cocokkan sumber Apps Script aktif serta deployment-nya terlebih dahulu; sumber backend aktif belum tersedia di repo ini. Pembuatan versi/deployment Apps Script adalah proses terpisah dari GitHub Pages.

Frontend statis diperbarui melalui branch dan pull request ke `main`, yang menjadi sumber GitHub Pages. Saat mengubah frontend, perbarui versi berkas terkait pada `index.html`, daftar `ASSETS` dan nama `CACHE` pada `sw.js` agar app-shell lama diperbarui. Jalankan `node --test` sebelum mengirim perubahan.

## Offline dan keamanan

Service worker menyimpan **app-shell**, bukan snapshot data spreadsheet. API lintas origin tidak di-cache oleh service worker; permintaan baca juga memakai parameter unik agar tidak memakai respons cache browser yang sama. Ini tidak menjamin backend tidak memakai cache. Jika sinkronisasi gagal, data disembunyikan dan edit dinonaktifkan sampai sinkronisasi berhasil. Offline bukan mode kerja dengan data terakhir.

Frontend lama memakai JSONP dengan permintaan GET untuk edit; PIN dan nilai dikirim sebagai parameter URL dan dapat muncul pada log layanan/perantara. Gunakan PIN khusus dashboard, bukan kata sandi akun, dan batasi distribusinya. Ini bukan autentikasi pengguna individual. Perbaikan menyeluruh memerlukan perubahan **frontend dan backend aktif** ke mekanisme penulisan terautentikasi yang tidak menaruh rahasia dalam URL; mengubah frontend saja akan memutus kompatibilitas. Jangan simpan PIN, token, atau kredensial di repo.

## Pengujian

`node --test` menjalankan pengujian unit tanpa koneksi dan tanpa dependensi tambahan. Pengujian browser opsional `scripts/audit-browser.cjs` membutuhkan Node.js, `playwright-core`, Chromium, dan server lokal. Contoh dengan Playwright dan Chromium yang sudah tersedia secara lokal:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
# Terminal lain, setelah memasang playwright-core di lingkungan lokal:
AUDIT_BASE_URL=http://127.0.0.1:8000/ CHROMIUM_PATH=/path/ke/chromium node scripts/audit-browser.cjs
```

Skrip browser mencegat permintaan Apps Script dengan data sintetis; ia tidak menguji penyimpanan di backend produksi. Cakupannya: navigasi tiga ukuran layar, cakupan, pencarian/filter/paginasi, unduh CSV, edit satu kolom tanpa mengubah kolom lain, penyimpanan sebagian, filter kualitas, serta kegagalan dan pemulihan sinkronisasi (termasuk pemblokiran permintaan dan respons tanpa callback). Pengujian tersebut tidak menjamin kesesuaian seluruh data spreadsheet atau kompatibilitas semua perangkat/browser.
