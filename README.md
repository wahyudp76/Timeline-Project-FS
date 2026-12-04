# Timeline Project Irigasi 2027 — Dashboard (PWA)

Dashboard interaktif **Timeline Persiapan Irigasi 2027** (periode November 2026 – Juni 2027),
disajikan sebagai **Progressive Web App** lewat GitHub Pages.

🔗 **Live:** https://wahyudp76.github.io/Timeline-Project-FS/

## Fitur
- Gantt rencana vs realisasi + garis "hari ini" + pita pekan berjalan
- KPI otomatis: **pekan berjalan ke-N dari 32**, progres realisasi (rata-rata & berbobot durasi), jumlah status
- Progres per kategori, distribusi status, beban kerja per pekan
- Filter/pencarian, sort tabel, catatan kualitas data, agenda 30 hari ke depan
- Mode presentasi (layar penuh), tema gelap/terang, cetak/PDF
- **Data live** dari Google Spreadsheet via web app Apps Script (mode JSONP);
  fallback otomatis ke snapshot bila spreadsheet tidak terjangkau / offline
- Ikon & manifest PWA → *Add to Home Screen* memakai logo kustom; service worker = cache offline

## Struktur repo
```
index.html              dashboard PWA (root situs GitHub Pages)
manifest.webmanifest    metadata PWA (nama, ikon, warna tema)
sw.js                   service worker (app-shell offline)
icon-180/192/512.png    ikon PWA
apps-script/Code.gs     skrip Apps Script — API data (JSONP) + alat sheet; /exec di browser dialihkan ke GitHub Pages
apps-script/Sidebar.html    dashboard ringkas versi sidebar Google Sheets
```

## Mengubah data / kode
1. **Data aktivitas** diedit langsung di Google Spreadsheet sumber (menu 🌾 Irigasi 2027 → 🩺 Perbaiki Dashboard sekali saat pemasangan pertama).
2. **Kode dashboard**: edit `index.html` di repo ini → commit → GitHub Pages rebuild otomatis (±1 menit).
3. **Endpoint data**: konstanta `API_URL` di dalam `index.html` menunjuk ke web app Apps Script (`/exec`).
   Bila URL deployment berubah, perbarui satu baris itu.
4. **Skrip Apps Script** (bila diubah): salin ulang `apps-script/Code.gs` ke editor Apps Script,
   lalu **Deploy → Manage deployments → Version: New version** agar `/exec` memakai versi baru.
   Apps Script **tidak lagi menyajikan UI** — hanya API data + sidebar spreadsheet.
   UI dashboard tunggal = GitHub Pages (repo ini); tidak ada file `Dashboard.html` untuk ditempel ulang.

## Catatan keamanan
Jangan menaruh token/API key di dalam repo. Dashboard ini hanya memanggil endpoint publik
web app Apps Script (read-only, tanpa kredensial di sisi klien).