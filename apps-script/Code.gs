/**
 * ============================================================================
 *  DASHBOARD TIMELINE PERSIAPAN IRIGASI 2027 — GOOGLE APPS SCRIPT
 *  Untuk spreadsheet: "TIMELINE PROJECT IRRIGATION 2027"
 * ============================================================================
 *
 *  PAKET INI TERDIRI DARI 3 FILE:
 *    1. Code.gs        (file ini — logika skrip)
 *    2. Dashboard.html (dashboard layar penuh / web app)
 *    3. Sidebar.html   (dashboard ringkas di sidebar)
 *
 *  CARA PASANG (±5 menit):
 *    a. Buka spreadsheet "TIMELINE PROJECT IRRIGATION 2027".
 *    b. Menu  Extensions (Ekstensi)  >  Apps Script.
 *    c. Hapus isi Code.gs bawaan, tempel SELURUH isi file Code.gs ini. Simpan.
 *    d. Di panel "Files" (kiri): klik  +  >  HTML.
 *       - Beri nama persis:  Dashboard   → tempel isi file Dashboard.html
 *       - Klik + lagi > HTML.
 *       - Beri nama persis:  Sidebar     → tempel isi file Sidebar.html
 *       (nama file TANPA akhiran .html di editor Apps Script)
 *    e. Kembali ke spreadsheet, muat ulang (F5). Muncul menu "🌾 Irigasi 2027".
 *    f. Menu  🌾 Irigasi 2027  >  🩺 Perbaiki Dashboard (sekali klik)
 *       → memperbaiki sheet otomatis (aman dijalankan ulang).
 *    g. Menu  🌾 Irigasi 2027  >  📊 Buka Dashboard → dashboard di sidebar.
 *    h. Link dashboard layar penuh untuk presentasi:
 *       Deploy > New deployment > type "Web app" > Execute as: Me >
 *       Who has access: Anyone with the link > Deploy > buka URL /exec.
 *
 *  APA YANG DIPERBAIKI OLEH "🩺 Perbaiki Dashboard":
 *    • Menghapus kolom "% RENCANA" dan "DEVIASI".
 *    • Rumus % REALISASI dibetulkan:
 *        Selesai      = 100%
 *        Berjalan     = proporsi waktu sejak REALISASI MULAI s/d hari ini (maks 99%)
 *        Belum mulai  = 0%
 *      (Versi lama selalu 100% karena REALISASI SELESAI terisi =TODAY().)
 *    • Menghapus isian =TODAY() di kolom REALISASI SELESAI.
 *    • KPI otomatis: total, progres (rata-rata & berbobot durasi), jumlah
 *      status, PEKAN BERJALAN KE- dari 32, hari ke-N dalam pekan.
 *    • Grid pekan (R/A/T) disegarkan + conditional formatting warna.
 *    • Ringkasan per kategori & distribusi status ditulis ulang + 2 grafik.
 * ============================================================================
 */

const SPREADSHEET_ID_FALLBACK = '1W3Y6a8tW6GrE3UI5FHiRZCBgqms8qtQlAhxuQw5zGts';
const PROPERTY_FIXED = 'irigasi2027_fixed_v1';

/* ------------------------------------------------------------------ */
/*  UTILITAS DASAR                                                     */
/* ------------------------------------------------------------------ */

function getSS_() {
  let ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { ss = null; }
  if (!ss) ss = SpreadsheetApp.openById(SPREADSHEET_ID_FALLBACK);
  if (!ss) throw new Error('Spreadsheet tidak ditemukan.');
  return ss;
}

function getSheet_() {
  const ss = getSS_();
  const sh = ss.getSheetByName('Timeline 2027') || ss.getSheets()[0];
  if (!sh) throw new Error('Sheet tidak ditemukan di spreadsheet ini.');
  return sh;
}

function tz_() {
  try { return Session.getScriptTimeZone(); } catch (e) { return 'Asia/Jakarta'; }
}

/* Helper styling — method Range di Apps Script tidak bisa di-chain. */
function style_(rng, o) {
  if (o.bg) rng.setBackground(o.bg);
  if (o.fg) rng.setFontColor(o.fg);
  if (o.bold) rng.setFontWeight('bold');
  if (o.italic) rng.setFontStyle('italic');
  if (o.size) rng.setFontSize(o.size);
  if (o.hAlign) rng.setHorizontalAlignment(o.hAlign);
  if (o.vAlign) rng.setVerticalAlignment(o.vAlign);
  if (o.wrap) rng.setWrap(true);
  if (o.numFmt) rng.setNumberFormat(o.numFmt);
  return rng;
}

/** Normalisasi sel tanggal menjadi "yyyy-MM-dd". */
function toIso_(v) {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) return Utilities.formatDate(v, tz_(), 'yyyy-MM-dd');
  if (typeof v === 'number') {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1] + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[3]).padStart(2, '0');
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);           // dd/mm/yyyy
  if (m) return m[3] + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[1]).padStart(2, '0');
  const d = new Date(s);
  if (!isNaN(d.getTime())) return Utilities.formatDate(d, tz_(), 'yyyy-MM-dd');
  return null;
}

/** Cari baris header (baris yang memuat sel "DESKRIPSI" persis). */
function findHeaderRow_(sh) {
  const cell = sh.createTextFinder('DESKRIPSI').matchEntireCell(true).findNext();
  return cell ? cell.getRow() : 0;
}

/** Peta NAMA HEADER -> nomor kolom (1-based). */
function headerMap_(sh, hr) {
  const lastCol = Math.min(sh.getLastColumn(), 100);
  const vals = sh.getRange(hr, 1, 1, lastCol).getValues()[0];
  const map = {};
  vals.forEach(function (v, i) {
    const k = String(v).trim().toUpperCase().replace(/\s+/g, ' ');
    if (k) map[k] = i + 1;
  });
  return map;
}

/** Baris data terakhir pada kolom DESKRIPSI (berurutan dari header). */
function findLastDataRow_(sh, hr, cDesc) {
  const vals = sh.getRange(hr + 1, cDesc, 400, 1).getValues();
  let last = hr;
  for (let i = 0; i < vals.length; i++) {
    const v = vals[i][0];
    if (v === '' || v === null || v === undefined) break;
    last = hr + 1 + i;
  }
  return last;
}

function colLetter_(sh, n) {
  return sh.getRange(1, n).toA1Notation().replace(/[0-9]+/g, '');
}

/** Baca seluruh aktivitas menjadi array objek (dipakai dashboard). */
function readActivities_(sh) {
  const hr = findHeaderRow_(sh);
  if (!hr) throw new Error('Baris header tidak ditemukan (sel "DESKRIPSI").');
  const hm = headerMap_(sh, hr);
  const wajib = ['ITEM', 'DESKRIPSI', 'PIC', 'RENCANA MULAI', 'RENCANA SELESAI',
                 'REALISASI MULAI', 'STATUS', 'PRIORITAS'];
  wajib.forEach(function (n) {
    if (!hm[n]) throw new Error('Kolom "' + n + '" tidak ditemukan pada baris ' + hr + '.');
  });
  const lastR = findLastDataRow_(sh, hr, hm['DESKRIPSI']);
  if (lastR <= hr) throw new Error('Tidak ada baris aktivitas di bawah header.');
  const cols = wajib.map(function (k) { return hm[k]; });
  if (hm['KETERANGAN']) cols.push(hm['KETERANGAN']);
  if (hm['NO']) cols.push(hm['NO']);
  const width = Math.max.apply(null, cols);
  const vals = sh.getRange(hr + 1, 1, lastR - hr, width).getValues();
  const g = function (row, name) { return hm[name] ? row[hm[name] - 1] : ''; };
  const acts = [];
  vals.forEach(function (row) {
    const desc = g(row, 'DESKRIPSI');
    if (desc === '' || desc === null || desc === undefined) return;
    acts.push({
      no: Number(g(row, 'NO')) || acts.length + 1,
      item: String(g(row, 'ITEM') || '').trim(),
      deskripsi: String(desc).trim(),
      pic: String(g(row, 'PIC') || '').trim(),
      r_mulai: toIso_(g(row, 'RENCANA MULAI')),
      r_selesai: toIso_(g(row, 'RENCANA SELESAI')),
      a_mulai: toIso_(g(row, 'REALISASI MULAI')),
      status: String(g(row, 'STATUS') || 'Direncanakan').trim() || 'Direncanakan',
      prioritas: String(g(row, 'PRIORITAS') || 'Sedang').trim() || 'Sedang',
      keterangan: g(row, 'KETERANGAN') ? String(g(row, 'KETERANGAN')).trim() : ''
    });
  });
  return acts;
}

/* ------------------------------------------------------------------ */
/*  MENU & TAMPILAN                                                    */
/* ------------------------------------------------------------------ */

function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('🌾 Irigasi 2027')
      .addItem('🩺 Perbaiki Dashboard (sekali klik)', 'perbaikiDashboard')
      .addSeparator()
      .addItem('📊 Buka Dashboard (sidebar)', 'tampilkanDashboard')
      .addItem('📄 Panduan pemasangan & web app', 'tampilkanPanduan')
      .addToUi();
  } catch (e) {
    // di luar konteks spreadsheet menu tidak tersedia
  }
}

function tampilkanDashboard() {
  const html = HtmlService.createHtmlOutputFromFile('Sidebar')
    .setTitle('Dashboard Irigasi 2027')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  SpreadsheetApp.getUi().showSidebar(html);
}

function tampilkanPanduan() {
  const html = [
    '<div style="font-family:sans-serif;font-size:13px;line-height:1.6;padding:4px 6px;color:#22303f">',
    '<h2 style="margin:0 0 8px;color:#1f3a5f">🌾 Dashboard Irigasi 2027 — Panduan</h2>',
    '<p style="margin:0 0 10px"><b>Menu ini:</b></p>',
    '<ol style="margin:0 0 12px 18px;padding:0">',
    '  <li style="margin-bottom:6px"><b>🩺 Perbaiki Dashboard</b> — jalankan SEKALI per sheet. Menghapus kolom % Rencana &amp; Deviasi, memperbaiki rumus % Realisasi (tidak lagi 100% saat berjalan), menambahkan KPI <b>Pekan Berjalan</b>, warna otomatis, dan grafik baru.</li>',
    '  <li style="margin-bottom:6px"><b>📊 Buka Dashboard</b> — dashboard interaktif di sidebar: pekan berjalan ke-N dari 32, progres per aktivitas, status, 30 hari ke depan, dsb. Data selalu live dari sheet.</li>',
    '</ol>',
    '<p style="margin:0 0 6px"><b>Link dashboard layar penuh (untuk presentasi):</b></p>',
    '<ol style="margin:0 0 12px 18px;padding:0">',
    '  <li>Deploy &gt; <b>New deployment</b></li>',
    '  <li>Pilih type: <b>Web app</b></li>',
    '  <li>Execute as: <b>Me</b> — Who has access: <b>Anyone with the link</b> (atau sesuai kebutuhan)</li>',
    '  <li>Klik <b>Deploy</b>, salin URL yang berakhiran <b>/exec</b>, buka di browser. Dashboard membaca data terbaru setiap kali dibuka.</li>',
    '</ol>',
    '<p style="margin:0;color:#5d708c;font-size:11.5px">Catatan: file HTML harus bernama persis <b>Dashboard</b> dan <b>Sidebar</b> di editor Apps Script. Bila data belum muncul, muat ulang halaman.</p>',
    '</div>'
  ].join('');
  SpreadsheetApp.getUi().showModalDialog(
    HtmlService.createHtmlOutput(html).setTitle('Panduan — Irigasi 2027'), 560, 600
  );
}

/**
 * Menyajikan dashboard penuh sebagai Web App.
 * Mode API: bila dibuka dengan parameter ?callback=namaFungsi, doGet membalas
 * data dashboard sebagai JSONP (untuk PWA/hosting eksternal yang butuh data
 * live lintas domain — melewati batas CORS dengan cara aman via <script>).
 */
function doGet(e) {
  if (e && e.parameter && e.parameter.callback) {
    const cb = String(e.parameter.callback).replace(/[^A-Za-z0-9_.]/g, '').slice(0, 60) || 'callback';
    const data = getDashboardData();
    return ContentService
      .createTextOutput(cb + '(' + JSON.stringify(data) + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return HtmlService.createHtmlOutputFromFile('Dashboard')
    .setTitle('Timeline Persiapan Irigasi 2027 — Dashboard')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Dipanggil Dashboard.html & Sidebar.html melalui google.script.run. */
function getDashboardData() {
  const sh = getSheet_();
  return {
    meta: { sumber: sh.getName(), diambil: new Date().toISOString() },
    activities: readActivities_(sh)
  };
}

/* ------------------------------------------------------------------ */
/*  PERBAIKAN DASHBOARD (sekali klik)                                  */
/* ------------------------------------------------------------------ */

function perbaikiDashboard() {
  const ui = SpreadsheetApp.getUi();
  const ss = getSS_();
  const sh = getSheet_();
  try {
    const props = ss.getProperties();
    const sudah = props.getProperty(PROPERTY_FIXED);

    /* --- deteksi layout awal --- */
    const hr0 = findHeaderRow_(sh);
    if (!hr0) throw new Error('Baris header (sel "DESKRIPSI") tidak ditemukan.');
    const hm0 = headerMap_(sh, hr0);
    const adaPctRencana = !!hm0['% RENCANA'];
    const adaDeviasi = !!hm0['DEVIASI'];

    const res = ui.prompt(
      '🩺 Perbaiki Dashboard Irigasi 2027',
      'Skrip akan:\n' +
      (adaPctRencana ? '• Menghapus kolom "% RENCANA"\n' : '• Kolom % Rencana sudah tidak ada — dilewati\n') +
      (adaDeviasi ? '• Menghapus kolom "DEVIASI"\n' : '• Kolom Deviasi sudah tidak ada — dilewati\n') +
      '• Memperbaiki rumus % REALISASI (Berjalan tidak lagi 100%)\n' +
      '• Menghapus isian =TODAY() di kolom REALISASI SELESAI\n' +
      '• Menambah KPI otomatis: tanggal hari ini & PEKAN BERJALAN\n' +
      '• Menyegarkan ringkasan, warna pekan/status, dan grafik\n\n' +
      (sudah ? '(Sheet pernah diperbaiki pada ' + sudah + ' — penghapusan kolom dilewati.)\n\n' : '') +
      'Disarankan: duplicate tab sheet dulu sebagai cadangan.\nLanjutkan?',
      ui.ButtonSet.YES_NO
    );
    if (res.getSelectedButton() !== ui.Button.YES) return;

    /* ============ 1) HAPUS KOLOM (dari kanan ke kiri) ============ */
    if (adaDeviasi) sh.deleteColumn(hm0['DEVIASI']);
    if (adaPctRencana) sh.deleteColumn(hm0['% RENCANA']);

    /* ============ 2) DETECT LAYOUT SESUDAH PERBAIKAN ============ */
    const hr = findHeaderRow_(sh);
    const hm = headerMap_(sh, hr);
    function col(nama) {
      if (!hm[nama]) throw new Error('Kolom "' + nama + '" tidak ditemukan setelah perbaikan layout.');
      return hm[nama];
    }
    const cNo = col('NO'), cItem = col('ITEM'), cDesc = col('DESKRIPSI');
    const cRM = col('RENCANA MULAI'), cRS = col('RENCANA SELESAI');
    const cDur = hm['DURASI (HARI)'] || hm['DURASI'];
    if (!cDur) throw new Error('Kolom durasi tidak ditemukan.');
    const cAM = col('REALISASI MULAI'), cAS = col('REALISASI SELESAI');
    const cPct = col('% REALISASI'), cSt = col('STATUS'), cKet = col('KETERANGAN');

    const lastR = findLastDataRow_(sh, hr, cDesc);
    const nRows = lastR - hr;
    const r1 = hr + 1;
    const L = function (n) { return colLetter_(sh, n); };
    const E = L(cRM), F = L(cRS), H = L(cAM), I = L(cAS), ST = L(cSt), P = L(cPct), DU = L(cDur), IT = L(cItem);

    /* kolom pekan: header W1..W4 setelah KETERANGAN */
    const weekCols = [];
    const maxCol = Math.min(sh.getLastColumn(), 120);
    if (maxCol > cKet) {
      const hdr = sh.getRange(hr, cKet + 1, 1, maxCol - cKet).getValues()[0];
      for (let i = 0; i < hdr.length; i++) {
        if (/^W[1-4]$/i.test(String(hdr[i]).trim())) weekCols.push(cKet + 1 + i);
        else if (weekCols.length) break;
      }
    }
    if (weekCols.length !== 32) {
      throw new Error('Kolom pekan W1–W4 (32 kolom) tidak utuh setelah KETERANGAN (ditemukan ' + weekCols.length + ').');
    }
    /* definisi tanggal 32 pekan (grid: 1–7, 8–14, 15–21, 22–akhir bulan) */
    const WEEKDEF = [];
    [[2026, 11], [2026, 12], [2027, 1], [2027, 2], [2027, 3], [2027, 4], [2027, 5], [2027, 6]].forEach(function (ym) {
      const dim = new Date(ym[0], ym[1], 0).getDate();
      [[1, 7], [8, 14], [15, 21], [22, dim]].forEach(function (rg) {
        WEEKDEF.push({ y: ym[0], m: ym[1], s: rg[0], e: rg[1] });
      });
    });

    /* ============ 3) BERSIHKAN =TODAY() DI REALISASI SELESAI ============ */
    const fAS = sh.getRange(r1, cAS, nRows, 1).getFormulas();
    const addrs = [];
    fAS.forEach(function (row, i) {
      const f = String(row[0]).toUpperCase().replace(/\s+/g, '');
      if (f === '=TODAY()' || f === '=NOW()') addrs.push(L(cAS) + (r1 + i));
    });
    if (addrs.length) sh.getRangeList(addrs).clearContent();

    /* ============ 4) TULIS ULANG RUMUS ============ */
    /* DURASI */
    const rDur = sh.getRange(r1, cDur, nRows, 1);
    rDur.setFormula('=IF(OR($' + E + r1 + '="",$' + F + r1 + '=""),"",$' + F + r1 + '-$' + E + r1 + '+1)');
    rDur.setNumberFormat('0');
    /* % REALISASI (diperbaiki) */
    const rPct = sh.getRange(r1, cPct, nRows, 1);
    rPct.setFormula('=IF(OR($' + E + r1 + '="",$' + F + r1 + '=""),"",IF($' + ST + r1 + '="Selesai",1,' +
      'IF($' + H + r1 + '="",0,MIN(0.99,MAX(0,(TODAY()-$' + H + r1 + '+1)/($' + F + r1 + '-$' + E + r1 + '+1))))))');
    rPct.setNumberFormat('0.0%');
    /* format tanggal */
    [cRM, cRS, cAM, cAS].forEach(function (cn) {
      sh.getRange(r1, cn, nRows, 1).setNumberFormat('dd/mm/yyyy');
    });
    /* GRID PEKAN (R / A / T) — "A" memanjang s/d hari ini bila I kosong */
    weekCols.forEach(function (cn, wi) {
      const w = WEEKDEF[wi];
      const f =
        '=IF(OR($' + E + r1 + '="",$' + F + r1 + '=""),"",' +
        'IF(AND(DATE(' + w.y + ',' + w.m + ',' + w.s + ')<=$' + F + r1 + ',DATE(' + w.y + ',' + w.m + ',' + w.e + ')>=$' + E + r1 + '),' +
        'IF(AND($' + H + r1 + '<>"",DATE(' + w.y + ',' + w.m + ',' + w.s + ')<=IF($' + I + r1 + '="",TODAY(),$' + I + r1 + '),DATE(' + w.y + ',' + w.m + ',' + w.e + ')>=$' + H + r1 + ')),"A",' +
        'IF($' + ST + r1 + '="Tertunda","T","R")),""))';
      sh.getRange(r1, cn, nRows, 1).setFormula(f);
    });

    /* ============ 5) KPI OTOMATIS (baris 3–6) ============ */
    sh.getRange(3, 1, 1, Math.max(30, weekCols[0] + 2)).clear();
    sh.getRange(4, 1, 3, Math.max(20, weekCols[0])).clear();

    const rA3 = sh.getRange('A3');
    rA3.setValue('Tanggal hari ini (otomatis):');
    style_(rA3, { bold: true, size: 10 });
    const rB3 = sh.getRange('B3');
    rB3.setFormula('=TODAY()');
    style_(rB3, { bold: true, fg: '#0F766E', numFmt: 'dddd, dd mmmm yyyy' });
    const rC3 = sh.getRange('C3');
    rC3.setValue('Isi sel kuning sesuai kondisi lapangan. REALISASI SELESAI hanya diisi saat pekerjaan benar-benar selesai.');
    style_(rC3, { italic: true, size: 9, fg: '#5D7088' });
    const rLeg = sh.getRange(3, weekCols[0]);
    rLeg.setValue('Legenda pekan:   R = Rencana   •   A = Realisasi (s/d hari ini)   •   T = Tertunda');
    style_(rLeg, { italic: true, size: 9, fg: '#5D7088' });

    const kpiLabels = ['TOTAL AKTIVITAS', 'PROGRES REALISASI', 'PROGRES BERBOBOT DURASI', 'SEDANG BERJALAN',
                       'DIRENCANAKAN', 'SELESAI', 'TERTUNDA', 'PEKAN BERJALAN KE-', 'DARI (PEKAN)', 'HARI KE- DM PEKAN'];
    const kpiValues = [
      '=COUNTA($' + L(cDesc) + '$' + r1 + ':$' + L(cDesc) + '$' + lastR + ')',
      '=IFERROR(AVERAGE($' + P + '$' + r1 + ':$' + P + '$' + lastR + '),0)',
      '=IFERROR(SUMPRODUCT($' + DU + '$' + r1 + ':$' + DU + '$' + lastR + ',$' + P + '$' + r1 + ':$' + P + '$' + lastR + ')/SUM($' + DU + '$' + r1 + ':$' + DU + '$' + lastR + '),0)',
      '=COUNTIF($' + ST + '$' + r1 + ':$' + ST + '$' + lastR + ',"Berjalan")+SUMPRODUCT(($' + H + '$' + r1 + ':$' + H + '$' + lastR + '<>"")*($' + ST + '$' + r1 + ':$' + ST + '$' + lastR + '="Direncanakan"))',
      '=SUMPRODUCT(($' + H + '$' + r1 + ':$' + H + '$' + lastR + '="")*($' + ST + '$' + r1 + ':$' + ST + '$' + lastR + '="Direncanakan"))',
      '=COUNTIF($' + ST + '$' + r1 + ':$' + ST + '$' + lastR + ',"Selesai")',
      '=COUNTIF($' + ST + '$' + r1 + ':$' + ST + '$' + lastR + ',"Tertunda")',
      '=(MOD(MONTH(TODAY())-11,12))*4+MIN(4,INT((DAY(TODAY())-1)/7)+1)',
      32,
      '=DAY(TODAY())-7*INT((DAY(TODAY())-1)/7)'
    ];
    sh.getRange(4, 1, 1, kpiLabels.length).setValues([kpiLabels]);
    sh.getRange(5, 1, 1, kpiValues.length).setValues([kpiValues]);
    style_(sh.getRange(4, 1, 1, kpiLabels.length),
      { bg: '#1F3A5F', fg: '#FFFFFF', bold: true, size: 8, hAlign: 'center', vAlign: 'center', wrap: true });
    style_(sh.getRange(5, 1, 1, kpiValues.length),
      { bg: '#EAF1FA', fg: '#1F3A5F', bold: true, size: 13, hAlign: 'center', vAlign: 'center' });
    sh.getRange(5, 2, 1, 2).setNumberFormat('0.0%');
    sh.setRowHeight(4, 26);
    sh.setRowHeight(5, 26);

    const rNote = sh.getRange(6, 1, 1, 20);
    rNote.merge();
    rNote.setValue('✅ DIPERBAIKI OTOMATIS oleh Apps Script — kolom % Rencana & Deviasi dihapus; % Realisasi: Selesai = 100%, Berjalan = proporsi waktu sejak realisasi mulai (maks 99% sampai ditandai Selesai), belum mulai = 0%; KPI pekan berjalan mengikuti tanggal hari ini.');
    style_(rNote, { italic: true, size: 9, fg: '#14532D', bg: '#E9F9F1', wrap: true, vAlign: 'middle' });
    sh.setRowHeight(6, 30);

    sh.getRange('A1').setValue('TIMELINE PERSIAPAN IRIGASI 2027');
    sh.getRange('A2').setValue('Periode November 2026 – Juni 2027  •  Progres realisasi otomatis  •  Pekan berjalan mengikuti tanggal hari ini  •  Dashboard interaktif: menu 🌾 Irigasi 2027');

    /* ============ 6) RINGKASAN & DISTRIBUSI STATUS ============ */
    const rsCell = sh.createTextFinder('RINGKASAN PER KATEGORI').matchEntireCell(true).findNext();
    const dsCell = sh.createTextFinder('DISTRIBUSI STATUS').matchEntireCell(true).findNext();
    if (!rsCell || !dsCell) throw new Error('Blok ringkasan (RINGKASAN PER KATEGORI / DISTRIBUSI STATUS) tidak ditemukan.');
    const rs = rsCell.getRow(), rds = dsCell.getRow(), dsC = dsCell.getColumn();

    sh.getRange(rs + 1, 1, 13, 5).clear();
    sh.getRange(rds + 1, dsC, 13, 2).clear();

    /* kategori unik (urutan kemunculan) */
    const itemVals = sh.getRange(r1, cItem, nRows, 1).getValues();
    const cats = [];
    itemVals.forEach(function (row) {
      const v = String(row[0]).trim();
      if (v && cats.indexOf(v) < 0) cats.push(v);
    });

    const hdrStyle = { bg: '#2C4F7C', fg: '#FFFFFF', bold: true, size: 9, hAlign: 'center', wrap: true };
    const rSumHdr = sh.getRange(rs + 1, 1, 1, 4);
    rSumHdr.setValues([['KATEGORI', 'JUMLAH', '% RATA-RATA', '% BERBOBOT DURASI']]);
    style_(rSumHdr, hdrStyle);
    cats.forEach(function (cat, i) {
      const r = rs + 2 + i;
      const cA = sh.getRange(r, 1); cA.setValue(cat); cA.setFontWeight('bold'); cA.setFontSize(10);
      const cB = sh.getRange(r, 2);
      cB.setFormula('=COUNTIF($' + IT + '$' + r1 + ':$' + IT + '$' + lastR + ',$A' + r + ')');
      cB.setHorizontalAlignment('center');
      const cC = sh.getRange(r, 3);
      cC.setFormula('=IFERROR(AVERAGEIF($' + IT + '$' + r1 + ':$' + IT + '$' + lastR + ',$A' + r + ',$' + P + '$' + r1 + ':$' + P + '$' + lastR + '),0)');
      cC.setNumberFormat('0.0%'); cC.setHorizontalAlignment('center');
      const cD = sh.getRange(r, 4);
      cD.setFormula('=IFERROR(SUMPRODUCT(($' + IT + '$' + r1 + ':$' + IT + '$' + lastR + '=$A' + r + ')*$' + DU + '$' + r1 + ':$' + DU + '$' + lastR + '*$' + P + '$' + r1 + ':$' + P + '$' + lastR + ')/SUMIF($' + IT + '$' + r1 + ':$' + IT + '$' + lastR + ',$A' + r + ',$' + DU + '$' + r1 + ':$' + DU + '$' + lastR + '),0)');
      cD.setNumberFormat('0.0%'); cD.setHorizontalAlignment('center'); cD.setFontWeight('bold');
    });

    const dsCt = colLetter_(sh, dsC);
    const rDsHdr = sh.getRange(rds + 1, dsC, 1, 2);
    rDsHdr.setValues([['STATUS', 'JUMLAH']]);
    style_(rDsHdr, hdrStyle);
    ['Direncanakan', 'Berjalan', 'Selesai', 'Tertunda'].forEach(function (s, i) {
      const r = rds + 2 + i;
      const cA = sh.getRange(r, dsC); cA.setValue(s); cA.setFontSize(10);
      const cB = sh.getRange(r, dsC + 1);
      cB.setFormula('=COUNTIF($' + ST + '$' + r1 + ':$' + ST + '$' + lastR + ',$' + dsCt + r + ')');
      cB.setHorizontalAlignment('center'); cB.setFontWeight('bold'); cB.setFontSize(10);
    });

    /* ============ 7) CONDITIONAL FORMATTING ============ */
    const rules = [];
    const wkR = sh.getRange(r1, weekCols[0], nRows, weekCols.length);
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('R')
      .setBackground('#D6E4F7').setFontColor('#1F4E79').setRanges([wkR]).build());
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('A')
      .setBackground('#99E5D6').setFontColor('#0F5D4E').setRanges([wkR]).build());
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('T')
      .setBackground('#F5B8C0').setFontColor('#9C0006').setRanges([wkR]).build());
    const stR = sh.getRange(r1, cSt, nRows, 1);
    [['Selesai', '#C6EFCE', '#006100'], ['Berjalan', '#D1FAF5', '#0F766E'],
     ['Direncanakan', '#DDEBF7', '#1F4E79'], ['Tertunda', '#FFC7CE', '#9C0006']].forEach(function (s) {
      rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(s[0])
        .setBackground(s[1]).setFontColor(s[2]).setRanges([stR]).build());
    });
    const pctR = sh.getRange(r1, cPct, nRows, 1);
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenNumberGreaterThanOrEqualTo(0.999)
      .setBackground('#C6EFCE').setFontColor('#006100').setRanges([pctR]).build());
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenNumberGreaterThan(0)
      .setBackground('#E4F7F2').setFontColor('#0F766E').setRanges([pctR]).build());
    sh.setConditionalFormatRules(rules);

    /* ============ 8) GRAFIK NATIVE ============ */
    if (sudah) {
      /* sheet sudah pernah diperbaiki — grafik mungkin sudah ada, lewati agar tidak dobel */
    } else {
    try { sh.getCharts().forEach(function (ch) { sh.removeChart(ch.getId()); }); } catch (e) { /* pertahankan */ }

    /* area data pendukung grafik (kanan bawah, di luar area kerja) */
    const hRow = 50, hCol = 28; // AB50
    const rHelper = sh.getRange(hRow - 1, hCol);
    rHelper.setValue('Area data grafik (otomatis — jangan diubah)');
    rHelper.setFontColor('#8899AA'); rHelper.setFontSize(9);
    sh.getRange(hRow, hCol, 1, 2).setValues([['Kategori', '%']]);
    sh.getRange(hRow + 1, hCol, cats.length, 2)
      .setValues(cats.map(function (ct, i) { return [ct, '=D' + (rs + 2 + i)]; }));

    const colChart = sh.newChart()
      .setChartType(Charts.ChartType.COLUMN)
      .addRange(sh.getRange(hRow, hCol, cats.length + 1, 2))
      .setOption('title', 'Progres Realisasi per Kategori (% berbobot durasi)')
      .setOption('legend', { position: 'none' })
      .setOption('colors', ['#14B8A6'])
      .setOption('vAxis', { format: 'percent', minValue: 0, maxValue: 1 })
      .setOption('hAxis', { slantedText: true, slantedTextAngle: 45 })
      .setOption('chartArea', { left: 45, top: 35, width: '68%', height: '68%' })
      .setPosition(43, 0, 0, 0)
      .build();
    sh.insertChart(colChart);

    const pieChart = sh.newChart()
      .setChartType(Charts.ChartType.PIE)
      .addRange(sh.getRange(rds + 1, dsC, 5, 2))
      .setOption('title', 'Distribusi Status')
      .setOption('is3D', false)
      .setOption('pieSliceText', 'value')
      .setOption('legend', { position: 'right' })
      .setOption('colors', ['#60A5FA', '#2DD4BF', '#34D399', '#F87171'])
      .setPosition(43, 7, 0, 0)
      .build();
    sh.insertChart(pieChart);
    }

    /* ============ 9) SELESAI ============ */
    props.setProperty(PROPERTY_FIXED, Utilities.formatDate(new Date(), tz_(), 'dd MMM yyyy HH:mm'));
    SpreadsheetApp.flush();
    ui.alert('✅ Dashboard berhasil diperbaiki',
      'Kolom % Rencana & Deviasi dihapus, rumus % Realisasi dibetulkan, KPI "Pekan Berjalan" ditambahkan, ringkasan + grafik disegarkan.\n\n' +
      '• Sidebar: menu 🌾 Irigasi 2027 > 📊 Buka Dashboard\n' +
      '• Link layar penuh: Deploy > New deployment > Web app (lihat menu 📄 Panduan)',
      ui.ButtonSet.OK);
  } catch (err) {
    ui.alert('⛔ Gagal memperbaiki dashboard',
      String((err && err.message) || err) +
      '\n\nBila pesan di atas kurang jelas, kirim tangkapan layar pesan ini.',
      ui.ButtonSet.OK);
  }
}