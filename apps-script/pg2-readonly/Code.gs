/**
 * Dashboard PG2 – backend BARU tahap baca saja (bukan Code.gs arsip).
 * Lihat README.md di direktori ini sebelum deploy. Tidak ada fungsi tulis.
 */
const PG2_SHEETS = ['Central PG2', 'FM4', 'OP2'];
const PG2_HEADERS = ['NO','ITEM','DESKRIPSI','PIC','RENCANA MULAI','RENCANA SELESAI','REALISASI MULAI','REALISASI SELESAI','STATUS','PRIORITAS','KETERANGAN','PROGRES AKTUAL (%)','KENDALA','TERAKHIR DIUBAH','DIPERBARUI OLEH','TARGET ASET','ASET SELESAI','JENIS ASET'];

function doGet(e) {
  const p = (e && e.parameter) || {};
  const cb = String(p.callback || '');
  // Nama callback saja, bukan ekspresi JS; tanpa callback kembalikan JSON biasa.
  if (cb && !/^[A-Za-z_$][A-Za-z0-9_$]{0,99}$/.test(cb)) return output_({ok:false,pesan:'Callback tidak valid.'}, '');
  let result;
  try {
    if (p.action === 'pg2data8') result = readDashboard_();
    else result = {ok:false,err:'readonly',pesan:'Backend ini hanya baca; penyimpanan belum tersedia.'};
  } catch (err) {
    // Jangan bocorkan konfigurasi, ID spreadsheet atau rincian exception ke publik.
    console.error('Pembacaan dashboard gagal: ' + String(err));
    result = {ok:false,pesan:'Data belum dapat dibaca. Minta pengelola memeriksa konfigurasi dan log Apps Script.'};
  }
  return output_(result, cb);
}
function output_(result, cb) {
  const json = JSON.stringify(result).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return ContentService.createTextOutput(cb ? cb + '(' + json + ');' : json)
    .setMimeType(cb ? ContentService.MimeType.JAVASCRIPT : ContentService.MimeType.JSON);
}
function readDashboard_() {
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('SPREADSHEET_ID belum diatur');
  const ss = SpreadsheetApp.openById(id), zone = ss.getSpreadsheetTimeZone();
  const activities = [];
  PG2_SHEETS.forEach(name => {
    const sh = ss.getSheetByName(name);
    if (!sh) throw new Error('Tab tidak ditemukan: ' + name);
    if (sh.getLastColumn() < PG2_HEADERS.length) throw new Error('Jumlah kolom tidak sesuai: ' + name);
    const last = sh.getLastRow();
    if (last < 1) throw new Error('Header tidak ditemukan: ' + name);
    const rows = sh.getRange(1,1,last,PG2_HEADERS.length).getValues();
    if (PG2_HEADERS.some((h,i) => String(rows[0][i]).trim().toUpperCase() !== h)) throw new Error('Header berubah: ' + name);
    const formulas = last > 1 ? sh.getRange(2,12,last-1,1).getFormulas() : [];
    const seen = new Set();
    rows.slice(1).forEach((r,i) => {
      if (r[0] === '' && r[2] === '') return;
      const no = Number(r[0]);
      if (!Number.isInteger(no) || no < 1 || !String(r[2] || '').trim() || seen.has(no)) throw new Error('Nomor/aktivitas tidak valid: ' + name + ' baris ' + (i+2));
      seen.add(no);
      const target = numberOrNull_(r[15]), selesai = numberOrNull_(r[16]);
      const jenis = String(r[17] || '').trim() || 'Belum dipilih';
      const type = jenis === 'Engine' ? 'engine' : jenis === 'Irrigator' ? 'irrigator' : jenis === 'Pipa manual' ? 'pipa' : 'general';
      let progress = numberOrNull_(r[11]);
      // Rumus Q/P sering menampilkan 0 saat Q kosong; itu bukan laporan.
      if (formulas[i][0] && selesai === null) progress = null;
      else if (progress !== null) progress *= 100;
      let warning = '';
      if (selesai !== null && target === null) warning = 'Realisasi terisi tetapi target kosong';
      else if (target !== null && selesai !== null && selesai > target) warning = 'Realisasi melebihi target';
      activities.push({bengkel:name,no:no,item:String(r[1] || ''),deskripsi:String(r[2]),pic:String(r[3] || ''),
        r_mulai:dateOnly_(r[4],zone),r_selesai:dateOnly_(r[5],zone),a_mulai:dateOnly_(r[6],zone),a_selesai:dateOnly_(r[7],zone),
        status:String(r[8] || ''),prioritas:String(r[9] || ''),keterangan:String(r[10] || ''),progres_aktual:progress,
        kendala:String(r[12] || ''),jenis_aset:jenis,asset:{type:type,target:target,selesai:selesai,warning:warning}});
    });
  });
  return {ok:true,meta:{versiData:8,diambil:new Date().toISOString(),editEnabled:false},activities:activities,history:history_(ss)};
}
function numberOrNull_(v) { return typeof v === 'number' && Number.isFinite(v) ? v : null; }
function dateOnly_(value, zone) {
  if (Object.prototype.toString.call(value) === '[object Date]' && !isNaN(value.getTime())) return Utilities.formatDate(value,zone,'yyyy-MM-dd');
  // Teks tanggal bukan tanggal terverifikasi; jangan menebak format lokal.
  return null;
}
function history_(ss) {
  const sh = ss.getSheetByName('Riwayat Bengkel PG2');
  if (!sh) throw new Error('Tab riwayat tidak ditemukan');
  const last = sh.getLastRow();
  if (last < 1) throw new Error('Header riwayat tidak ditemukan');
  const expected = ['WAKTU','BENGKEL','AKTIVITAS NO','KOLOM','NILAI SEBELUM','NILAI SESUDAH','NAMA PELAPOR','SUMBER'];
  const header = sh.getRange(1,1,1,8).getValues()[0];
  if (expected.some((h,i) => String(header[i]).trim().toUpperCase() !== h)) throw new Error('Header riwayat berubah');
  if (last < 2) return [];
  const start = Math.max(2,last-99);
  return sh.getRange(start,1,last-start+1,8).getValues().reverse().filter(r=>r[0] !== '').map(r=>({
    waktu:Object.prototype.toString.call(r[0])==='[object Date]' && !isNaN(r[0].getTime()) ? r[0].toISOString() : String(r[0]),
    bengkel:String(r[1] || ''),no:Number(r[2]),kolom:String(r[3] || ''),sebelum:r[4] == null ? '' : String(r[4]),
    sesudah:r[5] == null ? '' : String(r[5]),pelapor:String(r[6] || '')
  }));
}
