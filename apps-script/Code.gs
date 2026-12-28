/**
 * Dashboard PG2 – backend baca dan edit TANPA autentikasi. Siapa pun yang dapat mengakses deployment dapat mengirim perubahan. Lihat apps-script/README.md sebelum deploy.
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
    if (p.action === 'dashboard') result = readDashboard_();
    else if (p.action === 'result' && /^[a-f0-9]{32}$/.test(String(p.id || ''))) {
      const saved = CacheService.getScriptCache().get('result:' + p.id);
      result = saved ? JSON.parse(saved) : {ok:false,err:'pending'};
    } else result = {ok:false,pesan:'Aksi tidak dikenal.'};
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
  const props=PropertiesService.getScriptProperties();
  const id = props.getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('SPREADSHEET_ID belum diatur');
  const generation=props.getProperty('PG2_DASHBOARD_GENERATION')||'0';
  const cache=CacheService.getScriptCache(), cacheKey='dashboard:v1:'+digest_(id).slice(0,32)+':'+generation;
  // Cache singkat mengurangi panggilan SpreadsheetApp/API saat banyak pengguna membuka
  // dashboard berdekatan. Batas ukuran dijaga di bawah limit CacheService (100 KB/key).
  try {
    const manifest=cache.get(cacheKey);
    if(manifest){
      const info=JSON.parse(manifest), parts=[];
      for(let i=0;i<info.count;i++){const part=cache.get(cacheKey+':'+info.version+':'+i);if(part===null)throw new Error('Cache tidak lengkap');parts.push(part);}
      const result=JSON.parse(parts.join(''));
      // Pertahankan waktu sumber snapshot; cacheHitAt adalah waktu respons cache.
      result.meta.cacheHitAt=new Date().toISOString();
      result.meta.waktuBackendMs=0;
      result.meta.cache='hit';
      return result;
    }
  } catch (_) { /* Cache rusak/terbuang: baca sumber spreadsheet seperti biasa. */ }
  const startMs=Date.now();
  const ss = SpreadsheetApp.openById(id), zone = ss.getSpreadsheetTimeZone();
  const refs=PG2_SHEETS.map(name=>{const sh=ss.getSheetByName(name);if(!sh)throw new Error('Tab tidak ditemukan: '+name);return {name:name,sh:sh,last:sh.getLastRow()};});
  const batchedFormulas = readFormulasBatch_(id,refs);
  const activities = [];
  refs.forEach(ref => {
    const name=ref.name, sh=ref.sh;
    if (!sh) throw new Error('Tab tidak ditemukan: ' + name);
    if (sh.getLastColumn() < PG2_HEADERS.length) throw new Error('Jumlah kolom tidak sesuai: ' + name);
    const last = ref.last;
    if (last < 1) throw new Error('Header tidak ditemukan: ' + name);
    const rows = sh.getRange(1,1,last,PG2_HEADERS.length).getValues();
    if (PG2_HEADERS.some((h,i) => String(rows[0][i]).trim().toUpperCase() !== h)) throw new Error('Header berubah: ' + name);
    const formulas = last > 1 ? (batchedFormulas ? batchedFormulas[name] : sh.getRange(2,1,last-1,PG2_HEADERS.length).getFormulas()) : [];
    const seen = new Set();
    rows.slice(1).forEach((r,i) => {
      if (r[0] === '' && r[2] === '') return;
      const no = Number(r[0]);
      if (!Number.isInteger(no) || no < 1 || !String(r[2] || '').trim() || seen.has(no)) throw new Error('Nomor/aktivitas tidak valid: ' + name + ' baris ' + (i+2));
      seen.add(no);
      const target = numberOrNull_(r[15]), selesai = numberOrNull_(r[16]);
      const jenis = canonicalAssetType_(r[17]);
      const type = jenis === 'Engine' ? 'engine' : jenis === 'Irrigator' ? 'irrigator' : jenis === 'Pipa manual' ? 'pipa' : 'general';
      let progress = numberOrNull_(r[11]);
      // Rumus Q/P sering menampilkan 0 saat Q kosong; itu bukan laporan.
      if (formulas[i][11] && selesai === null) progress = null;
      else if (progress !== null) progress *= 100;
      let warning = '';
      if (selesai !== null && target === null) warning = 'Realisasi terisi tetapi target kosong';
      else if (target !== null && selesai !== null && selesai > target) warning = 'Realisasi melebihi target';
      activities.push({bengkel:name,no:no,item:String(r[1] || ''),deskripsi:String(r[2]),pic:String(r[3] || ''),
        r_mulai:dateOnly_(r[4],zone),r_selesai:dateOnly_(r[5],zone),a_mulai:dateOnly_(r[6],zone),a_selesai:dateOnly_(r[7],zone),
        status:String(r[8] || ''),prioritas:String(r[9] || ''),keterangan:String(r[10] || ''),progres_aktual:progress,
        kendala:String(r[12] || ''),jenis_aset:jenis,asset:{type:type,target:target,selesai:selesai,warning:warning},
        revision:revision_(r,formulas[i]), editable:Object.keys(EDIT_COLUMNS).filter(f => !formulas[i][EDIT_COLUMNS[f]])});
    });
  });
  const history=history_(ss);
  const result={ok:true,meta:{versiData:1,backend:'pg2-2027-v1',diambil:new Date().toISOString(),editEnabled:true,publicEdit:true,waktuBackendMs:Date.now()-startMs,metodeRumus:batchedFormulas?'batch':'fallback',cache:'miss'},activities:activities,history:history};
  // Publikasikan snapshot di bawah lock dan hanya bila tidak ada write sejak baca dimulai.
  // Ini mencegah GET lama mengisi ulang cache sesudah POST menginvalidasinya.
  const cacheLock=LockService.getScriptLock();
  if(cacheLock.tryLock(2000)){
    try {
      if((props.getProperty('PG2_DASHBOARD_GENERATION')||'0')===generation){
        const serialized=JSON.stringify(result), chunkSize=70000;
        // Pecah payload: setiap value cache tetap di bawah limit 100 KB/key.
        // Total dibatasi agar tidak menghabiskan kuota CacheService; cache selalu opsional.
        if(serialized.length<=700000){
          const version=digest_(serialized).slice(0,16), count=Math.ceil(serialized.length/chunkSize);
          for(let i=0;i<count;i++)cache.put(cacheKey+':'+version+':'+i,serialized.slice(i*chunkSize,(i+1)*chunkSize),15);
          cache.put(cacheKey,JSON.stringify({version:version,count:count}),15);
        }
      }
    } catch (_) { /* Cache bersifat optimasi; sumber utama tetap spreadsheet. */ }
    finally {cacheLock.releaseLock();}
  }
  return result;
}

// Ambil rumus tiga bengkel dalam satu request; nilai tetap dibaca SpreadsheetApp
// agar tipe tanggal, 0/kosong dan hash revisi tetap sama. Fallback ke getFormulas.
function readFormulasBatch_(id,refs) {
  if(typeof Sheets==='undefined' || !Sheets.Spreadsheets || typeof Sheets.Spreadsheets.get!=='function')return null;
  const active=refs.filter(r=>r.last>1);
  const result=Object.fromEntries(refs.map(r=>[r.name,Array.from({length:Math.max(0,r.last-1)},()=>Array(PG2_HEADERS.length).fill(''))]));
  if(!active.length)return result;
  try {
    const ranges=active.map(r=>"'"+r.name.replace(/'/g,"''")+"'!A2:R"+r.last);
    const response=Sheets.Spreadsheets.get(id,{ranges:ranges,includeGridData:true,fields:'sheets(properties(title),data(startRow,startColumn,rowData(values(userEnteredValue(formulaValue)))))'});
    const seen=new Set();
    (response.sheets||[]).forEach(sheet=>{
      const name=sheet.properties && sheet.properties.title, ref=active.find(r=>r.name===name);
      if(!ref || seen.has(name))throw new Error('Respons rumus tidak sesuai');
      if(!Array.isArray(sheet.data) || sheet.data.length!==1 || (sheet.data[0].startRow||0)!==1 || (sheet.data[0].startColumn||0)!==0)throw new Error('Rentang rumus tidak sesuai');
      seen.add(name);
      sheet.data.forEach(grid=>{
        const rowOffset=(grid.startRow||0)-1, colOffset=grid.startColumn||0;
        (grid.rowData||[]).forEach((row,i)=>(row.values||[]).forEach((cell,j)=>{
          const ri=rowOffset+i, ci=colOffset+j, formula=cell.userEnteredValue && cell.userEnteredValue.formulaValue;
          if(ri>=0 && ri<result[name].length && ci>=0 && ci<PG2_HEADERS.length && typeof formula==='string')result[name][ri][ci]=formula;
        }));
      });
    });
    if(active.some(r=>!seen.has(r.name)))throw new Error('Respons rumus tidak lengkap');
    return result;
  } catch(err) {
    console.warn('Pembacaan rumus berkelompok gagal; gunakan pembacaan biasa.');
    return null;
  }
}
function canonicalAssetType_(value) {
  const text=String(value||'').trim();
  const known=['Engine','Irrigator','Pipa manual','Bukan aset','Belum dipilih'];
  return known.find(label=>label.toLowerCase()===text.toLowerCase()) || text || 'Belum dipilih';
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

// Index kolom nol-based. Kolom identitas, formula, dan metadata tidak menerima input arbitrer.
const EDIT_COLUMNS = {jenis_aset:17,progres_aktual:11,status:8,pic:3,r_mulai:4,r_selesai:5,selesai_aset:16,target_aset:15,kendala:12,prioritas:9,keterangan:10};
function digest_(s) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,s,Utilities.Charset.UTF_8).map(b => ('0'+(b & 255).toString(16)).slice(-2)).join(''); }
function revision_(row,formulas) { return digest_(JSON.stringify([row,formulas])); }
function failure_(code,message) { return {ok:false,err:code,pesan:message}; }
function doPost(e) {
  let p;
  try { p=JSON.parse(e.postData.contents); } catch (_) { return output_(failure_('input','Permintaan tidak valid.'),''); }
  if (!p || !/^[a-f0-9]{32}$/.test(String(p.id || ''))) return output_(failure_('input','Permintaan tidak valid.'),'');
  const lock=LockService.getScriptLock();
  if (!lock.tryLock(20000)) return output_(failure_('busy','Server sibuk.'),'');
  try {
    const cache=CacheService.getScriptCache(), key='result:'+p.id;
    const previous=cache.get(key);
    if (previous) return output_(JSON.parse(previous),'');
    let result;
    try { result=save_(p); }
    catch (err) { console.error('Penyimpanan gagal (rincian hanya di log Apps Script): ' + String(err && err.stack || err)); result=failure_('unknown','Hasil simpan belum diketahui. Sinkronkan dan periksa sebelum mencoba lagi.'); }
    cache.put(key,JSON.stringify(result),300);
    return output_(result,'');
  } finally { lock.releaseLock(); }
}
function dateSerial_(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const t=Date.parse(s+'T00:00:00Z');
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0,10)!==s) return null;
  return t/86400000+25569;
}
function encodedValue_(field,value) {
  if (value === '' || value === null) return {};
  if (field === 'r_mulai' || field === 'r_selesai') return {numberValue:dateSerial_(value)};
  if (field === 'progres_aktual') return {numberValue:value/100};
  if (field === 'target_aset' || field === 'selesai_aset') return {numberValue:value};
  return {stringValue:value};
}
function isValidEdit_(field,value) {
  if (value === '' || value === null) return field !== 'jenis_aset';
  if (field === 'r_mulai' || field === 'r_selesai') return typeof value === 'string' && dateSerial_(value)!==null;
  if (field === 'target_aset' || field === 'selesai_aset') return Number.isSafeInteger(value) && value >= (field === 'target_aset' ? 1 : 0);
  if (field === 'progres_aktual') return typeof value === 'number' && Number.isFinite(value) && value>=0 && value<=100;
  if (typeof value !== 'string') return false;
  if (field === 'jenis_aset') return ['Engine','Irrigator','Pipa manual','Bukan aset'].includes(value);
  if (field === 'status') return ['Direncanakan','Berjalan','Selesai','Tertunda'].includes(value);
  if (field === 'prioritas') return ['Tinggi','Sedang','Rendah'].includes(value);
  return value.length <= (field === 'pic' ? 100 : 300);
}
function cellRequest_(sheetId,rowIndex,columnIndex,value) {
  const cell=Object.keys(value).length ? {userEnteredValue:value} : {};
  return {updateCells:{start:{sheetId:sheetId,rowIndex:rowIndex,columnIndex:columnIndex},rows:[{values:[cell]}],fields:'userEnteredValue'}};
}
function save_(p) {
  const props=PropertiesService.getScriptProperties();
  if (!PG2_SHEETS.includes(p.bengkel) || !Number.isInteger(p.no) || p.no<1 || !/^[a-f0-9]{64}$/.test(String(p.revision || '')) || !Array.isArray(p.changes) || !p.changes.length || p.changes.length>Object.keys(EDIT_COLUMNS).length || typeof p.pelapor !== 'string' || p.pelapor.length>80) return failure_('input','Permintaan tidak valid.');
  const id=props.getProperty('SPREADSHEET_ID'); if (!id) return failure_('config','Spreadsheet belum dikonfigurasi.');
  const ss=SpreadsheetApp.openById(id), sh=ss.getSheetByName(p.bengkel), hist=ss.getSheetByName('Riwayat Bengkel PG2');
  if (!sh || !hist || sh.getLastColumn()<18 || sh.getLastRow()<2) return failure_('config','Tab spreadsheet tidak sesuai.');
  const rows=sh.getRange(1,1,sh.getLastRow(),18).getValues();
  if (PG2_HEADERS.some((h,i)=>String(rows[0][i]).trim().toUpperCase()!==h)) return failure_('config','Header spreadsheet berubah.');
  const historyHeader=['WAKTU','BENGKEL','AKTIVITAS NO','KOLOM','NILAI SEBELUM','NILAI SESUDAH','NAMA PELAPOR','SUMBER'];
  const hh=hist.getRange(1,1,1,8).getValues()[0];
  if (historyHeader.some((h,i)=>String(hh[i]).trim().toUpperCase()!==h)) return failure_('config','Header riwayat berubah.');
  const matching=[]; rows.slice(1).forEach((r,i)=>{if (Number(r[0])===p.no) matching.push(i+1);});
  if (matching.length!==1) return failure_('konflik','Nomor aktivitas tidak unik atau tidak ditemukan. Sinkronkan.');
  const idx=matching[0], row=rows[idx], formulas=sh.getRange(idx+1,1,1,18).getFormulas()[0];
  if (formulas[13] || formulas[14]) return failure_('formula','Kolom metadata berisi rumus.');
  if (revision_(row,formulas)!==p.revision) return failure_('konflik','Data telah berubah. Sinkronkan sebelum mengedit kembali.');
  const fields=new Set();
  for (const c of p.changes) {
    if (!c || !Object.prototype.hasOwnProperty.call(EDIT_COLUMNS,c.field) || fields.has(c.field) || !isValidEdit_(c.field,c.value)) return failure_('input','Nilai atau kolom tidak valid.');
    if (formulas[EDIT_COLUMNS[c.field]]) return failure_('formula','Kolom berisi rumus dan tidak dapat ditimpa.');
    fields.add(c.field);
  }
  if (fields.has('jenis_aset') && ['target_aset','selesai_aset','progres_aktual'].some(f=>fields.has(f))) return failure_('input','Simpan jenis aset terpisah dari jumlah dan progres.');
  if (fields.has('progres_aktual') && (fields.has('target_aset') || fields.has('selesai_aset') || numberOrNull_(row[15])!==null || numberOrNull_(row[16])!==null)) return failure_('input','Progres manual hanya untuk kegiatan tanpa jumlah.');
  const changes=Object.fromEntries(p.changes.map(c=>[c.field,c.value]));
  const next=(field,old)=>Object.prototype.hasOwnProperty.call(changes,field)?changes[field]:old;
  const zone=ss.getSpreadsheetTimeZone();
  const start=next('r_mulai',dateOnly_(row[4],zone)),end=next('r_selesai',dateOnly_(row[5],zone));
  if ((fields.has('r_mulai')||fields.has('r_selesai')) && start && end && start>end) return failure_('input','Tanggal rencana selesai sebelum mulai.');
  const target=next('target_aset',numberOrNull_(row[15])),done=next('selesai_aset',numberOrNull_(row[16]));
  if ((fields.has('target_aset')||fields.has('selesai_aset')) && done!=='' && done!==null && (target==='' || target===null || done>target)) return failure_('input','Realisasi membutuhkan target dan tidak boleh melebihi target.');
  const requests=[], audit=[], now=new Date();
  const shown=(f)=>{const v=row[EDIT_COLUMNS[f]]; if (f==='r_mulai'||f==='r_selesai') return dateOnly_(v,zone)||''; if (f==='progres_aktual') return typeof v==='number'?v*100:''; return v==null?'':String(v);};
  p.changes.forEach(c=>{
    requests.push(cellRequest_(sh.getSheetId(),idx,EDIT_COLUMNS[c.field],encodedValue_(c.field,c.value)));
    const vals=[now.toISOString(),p.bengkel,String(p.no),c.field,String(shown(c.field)),String(c.value==null?'':c.value),p.pelapor,'Web'];
    audit.push({values:vals.map(v=>({userEnteredValue:{stringValue:v}}))});
  });
  const today=Utilities.formatDate(now,zone,'yyyy-MM-dd');
  requests.push(cellRequest_(sh.getSheetId(),idx,13,{numberValue:dateSerial_(today)}));
  requests.push(cellRequest_(sh.getSheetId(),idx,14,{stringValue:p.pelapor||'Tidak diketahui'}));
  requests.push({appendCells:{sheetId:hist.getSheetId(),rows:audit,fields:'userEnteredValue'}});
  // Kesalahan konfigurasi ini terdeteksi sebelum batch dikirim sehingga tidak ada penulisan.
  if (typeof Sheets === 'undefined' || !Sheets.Spreadsheets || typeof Sheets.Spreadsheets.batchUpdate !== 'function') {
    console.error('Google Sheets advanced service tidak tersedia; batch belum dikirim.');
    return failure_('config','Google Sheets API belum tersedia di Apps Script. Tambahkan layanan Google Sheets API (identifier Sheets), beri otorisasi dan deploy versi baru. Belum ada perubahan yang dikirim.');
  }
  // Majukan generasi di dalam write-lock sebelum batch. Jika batch gagal, hanya terjadi cache miss.
  // GET yang sedang membaca generasi lama tidak boleh mempublikasikan snapshot setelah write ini.
  try { props.setProperty('PG2_DASHBOARD_GENERATION',String(Date.now())+'-'+Utilities.getUuid()); }
  catch (_) { return failure_('config','Cache dashboard tidak dapat disinkronkan. Belum ada perubahan yang dikirim.'); }
  // Satu batchUpdate Sheets API: semua sel dan riwayat diterapkan bersama atau ditolak.
  // Exception selama panggilan tetap dianggap tidak pasti: jangan mengirim ulang otomatis.
  Sheets.Spreadsheets.batchUpdate({requests:requests},id);
  return {ok:true};
}
