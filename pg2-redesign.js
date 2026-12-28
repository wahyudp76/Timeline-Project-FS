/* Dashboard PG2: kontrak Apps Script baru. */
'use strict';
const SHOPS = ['Central PG2', 'FM4', 'OP2'];
const SHOP_META = {
  'Central PG2': { color: '#658cba', className: 'central', initial: 'C' },
  FM4: { color: '#49b9a1', className: 'fm4', initial: 'F' },
  OP2: { color: '#a19ad5', className: 'op2', initial: 'O' }
};
const FIELDS = {
  jenis_aset: ['Jenis aset kegiatan', 'assettype'],
  progres_aktual: ['Progres aktual (%)', 'number'],
  status: ['Status', 'status'],
  pic: ['PIC bengkel', 'text'],
  r_mulai: ['Rencana mulai', 'date'],
  r_selesai: ['Rencana selesai', 'date'],
  selesai_aset: ['Realisasi kegiatan (jumlah)', 'whole'],
  target_aset: ['Target kegiatan (jumlah)', 'whole'],
  kendala: ['Kendala', 'textarea'],
  prioritas: ['Prioritas', 'priority'],
  keterangan: ['Keterangan', 'textarea']
};
const STATUSES = ['Direncanakan', 'Berjalan', 'Selesai', 'Tertunda'];
const COLORS = [
  ['Belum dilaporkan', '#dfe6e0'], ['Direncanakan', '#7297c5'],
  ['Berjalan', '#46b7a6'], ['Selesai', '#88bd7c'],
  ['Tertunda', '#dba07e'], ['Status lain', '#aaabc2']
];
// Web app Apps Script; spreadsheet dikonfigurasi lewat Script properties.
const API_URL='https://script.google.com/macros/s/AKfycbxU87vX24bJ68vYzqLs8LOhFGYFVovM2M7ZH4Ptee5s4iuCJOCix5q0BJEHbw_PVPS5hQ/exec';
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[ch]));
const isReported = v => (typeof v === 'number' || typeof v === 'string' && v.trim() !== '') && Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 100;
let activities = [];
let history = [];
let dataReady = false, syncBusy = false, saveBusy = false, cbSeq = 0, editEnabled = false;
let scope = 'Global PG2';
let view = 'overview';
let tablePage = 0;
let editing = null;
let toastTimer = null;
const PAGE_SIZE = 9;
const PAGES = {
  overview: ['Ringkasan', 'Ringkasan proyek', 'Tiga bengkel, satu pandangan yang lebih jelas.'],
  timeline: ['Jadwal & milestone', 'Jadwal & milestone', 'Ikuti arah rencana, pahami titik pencapaian.'],
  activities: ['Aktivitas', 'Daftar aktivitas', 'Detail pekerjaan per bengkel, tanpa kehilangan konteks.'],
  insights: ['Analisis', 'Analisis proyek', 'Keputusan yang lebih jernih dimulai dari data yang jujur.'],
  history: ['Riwayat', 'Riwayat perubahan', 'Perubahan yang tercatat melalui dashboard bengkel.']
};

function jsonp(params,timeout=65000) {
  return new Promise((resolve,reject)=>{
    if(!API_URL){reject(new Error('URL backend baru belum dikonfigurasi.'));return;}
    const name='__pg2live'+(++cbSeq), tag=document.createElement('script'), q=new URLSearchParams({...params,callback:name});
    // Bypass cache browser hanya untuk pembacaan. Jangan otomatis mengulang penulisan.
    if(params.action==='dashboard')q.set('_',Date.now()+'-'+Math.random().toString(36).slice(2));
    let finished=false;const timer=setTimeout(()=>finish(null,'Waktu menunggu layanan habis. Periksa koneksi, lalu coba sinkron lagi.'),timeout);
    function finish(v,error){if(finished)return;finished=true;clearTimeout(timer);tag.remove();delete window[name];v?resolve(v):reject(new Error(error||'Respons layanan kosong.'));}
    window[name]=v=>finish(v);tag.onerror=()=>finish(null,'Layanan tidak dapat dimuat. Periksa koneksi atau pemblokiran browser/ekstensi.');
    tag.onload=()=>{if(!finished)finish(null,'Layanan dimuat tanpa respons data yang diharapkan.');};
    tag.referrerPolicy='no-referrer';tag.src=API_URL+'?'+q.toString();document.head.appendChild(tag);
  });
}
function connection(text,ok) {putText('#connectionMessage',text);$('#connectionPill').innerHTML='<i></i> '+(ok?'Tersinkron':'Perlu sinkron');}
function validateResponse(d){
  if(!d || !d.ok || d.meta?.versiData!==1 || d.meta?.backend!=='pg2-2027-v1' || !Array.isArray(d.activities) || !Array.isArray(d.history)) throw new Error(d?.pesan||'Data backend tidak sesuai.');
  const seen=new Set(), editableFields=new Set(Object.keys(FIELDS));
  d.activities.forEach(a=>{
    const key=a?.bengkel+':'+a?.no;
    if(!a || !SHOPS.includes(a.bengkel) || !Number.isInteger(a.no) || a.no<1 || seen.has(key) ||
       !['item','deskripsi','pic','status','prioritas','keterangan','kendala','jenis_aset'].every(k=>typeof a[k]==='string') ||
       !['r_mulai','r_selesai','a_mulai','a_selesai'].every(k=>a[k]===null || isoDate(a[k])!==null) ||
       !(a.progres_aktual===null || isReported(a.progres_aktual)) || !/^[a-f0-9]{64}$/.test(a.revision||'') ||
       !Array.isArray(a.editable) || a.editable.some(f=>!editableFields.has(f)) ||
       !a.asset || !['engine','irrigator','pipa','general'].includes(a.asset.type) ||
       !(a.asset.target===null || Number.isFinite(a.asset.target)&&a.asset.target>=0) ||
       !(a.asset.selesai===null || Number.isFinite(a.asset.selesai)&&a.asset.selesai>=0) || typeof a.asset.warning!=='string')
      throw new Error('Data aktivitas tidak valid atau nomor duplikat; data tidak ditampilkan.');
    seen.add(key);
  });
  d.history.forEach(h=>{
    if(!h || !SHOPS.includes(h.bengkel) || !Number.isInteger(h.no) || h.no<1 ||
       !['kolom','sebelum','sesudah','pelapor','waktu'].every(k=>typeof h[k]==='string'))
      throw new Error('Data riwayat tidak valid; data tidak ditampilkan.');
  });
  const dates=d.activities.flatMap(a=>[isoDate(a.r_mulai),isoDate(a.r_selesai)]).filter(x=>x!==null);
  if(dates.length && Math.max(...dates)-Math.min(...dates)>200*366*86400000) throw new Error('Rentang tanggal rencana melebihi 200 tahun; periksa tanggal di spreadsheet.');
}
// Jangan kirim POST tanpa kredensial ke backend lama yang masih membutuhkan kunci.
function canEditFromMeta(meta){return meta?.editEnabled === true && meta?.publicEdit === true;}
function lockData(message){
  dataReady=false;editEnabled=false;activities=[];history=[];$$('.view').forEach(p=>p.hidden=true);putText('#scopeCount','—');connection(message,false);
}
async function syncData(){
  if(syncBusy||saveBusy)return false;
  if($('#editDialog').open){toast('Tutup dialog edit sebelum sinkronisasi.');return false;}
  const syncStart=Date.now();
  syncBusy=true;connection('Sedang memuat data terbaru. Tunggu hingga sinkronisasi selesai.',false);$('#syncButton').disabled=true;$('#syncButton').classList.add('is-syncing');$('#syncButton').setAttribute('aria-busy','true');$('#syncButton').setAttribute('aria-label','Sedang menyinkronkan data');
  try{
    const d=await jsonp({action:'dashboard'});validateResponse(d);
    editEnabled=canEditFromMeta(d.meta);activities=d.activities;history=d.history.map(h=>({shop:h.bengkel,no:h.no,field:h.kolom,before:h.sebelum==null||h.sebelum===''?'—':h.sebelum,after:h.sesudah==null||h.sesudah===''?'—':h.sesudah,reporter:h.pelapor,time:h.waktu}));
    dataReady=true;const stamp=new Date(d.meta.diambil),cacheAgeMs=d.meta.cache==='hit'&&d.meta.cacheHitAt?Date.parse(d.meta.cacheHitAt)-stamp.getTime():null;connection('Tersinkron '+(isNaN(stamp.getTime())?'waktu tidak tersedia':stamp.toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB')+(Number.isFinite(cacheAgeMs)&&cacheAgeMs>=0?' · snapshot cache '+Math.round(cacheAgeMs/1000)+' dtk':'')+' · waktu baca '+((Date.now()-syncStart)/1000).toFixed(1)+' dtk (sekali, termasuk jaringan'+(typeof d.meta.waktuBackendMs==='number'?', proses backend '+(d.meta.waktuBackendMs/1000).toFixed(1)+' dtk':'')+'). '+(editEnabled?'':'Mode hanya baca; edit sementara tidak tersedia. ')+'Rencana awal perlu konfirmasi masing-masing bengkel.',true);
    render();$$('.view').forEach(p=>p.hidden=p.id!=='view-'+view);return true;
  }catch(e){lockData('Sinkronisasi gagal: '+e.message+' Data tidak ditampilkan dan edit dinonaktifkan. Coba tombol sinkron.');return false}
  finally{syncBusy=false;$('#syncButton').disabled=false;$('#syncButton').classList.remove('is-syncing');$('#syncButton').removeAttribute('aria-busy');$('#syncButton').setAttribute('aria-label','Sinkronkan data');}
}
function subset() { return activities.filter(a => scope === 'Global PG2' || a.bengkel === scope); }
function avg(items) { const report = items.filter(a => isReported(a.progres_aktual)); return report.length ? report.reduce((sum,a) => sum + Number(a.progres_aktual), 0) / report.length : null; }
function percent(v) { return v === null ? 'Belum dilaporkan' : Number(v).toLocaleString('id-ID', {maximumFractionDigits:1}) + '%'; }
function isoDate(s) { if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return null; const n = Date.parse(s + 'T00:00:00Z'); return Number.isFinite(n) && new Date(n).toISOString().slice(0,10) === s ? n : null; }
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
function dateShort(s) { const d = isoDate(s); if (d === null) return '—'; const a = new Date(d); return a.getUTCDate() + ' ' + SHORT_MONTHS[a.getUTCMonth()] + ' ' + String(a.getUTCFullYear()).slice(-2); }
function dateLong(s) { return isoDate(s) === null ? '—' : new Intl.DateTimeFormat('id-ID', {day:'numeric',month:'long',year:'numeric', timeZone:'UTC'}).format(new Date(isoDate(s))); }
function shopClass(shop) { return SHOP_META[shop]?.className || 'central'; }
function statusName(a) { return a.status || 'Belum dilaporkan'; }
function statusKind(status) { return ({'Belum dilaporkan':'unknown','Direncanakan':'planned','Berjalan':'running','Selesai':'completed','Tertunda':'delayed'})[status] || 'unknown'; }
function toast(msg, duration=4200) { const el = $('#toast'); el.textContent = msg; el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => {el.hidden = true}, duration); }
function putText(sel, value) { $(sel).textContent = value; }
function countStatus(items, name) { return items.filter(a => name === 'Status lain' ? a.status && !STATUSES.includes(a.status) : statusName(a) === name).length; }

function navigate(to) {
  if (!PAGES[to]) return;
  view = to;
  if(dataReady)render();
  $$('.view').forEach(panel => panel.hidden = !dataReady || panel.id !== 'view-' + to);
  $$('[data-view]').forEach(btn => { const active = btn.dataset.view === to; btn.classList.toggle('active', active); if (active) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current'); });
  putText('#breadcrumb', PAGES[to][0]); putText('#pageTitle', PAGES[to][1]); putText('#pageSubtitle', PAGES[to][2]);
  window.scrollTo({top:0,behavior:'smooth'});
}
function render() {
  const items = subset();
  putText('#scopeCount', items.length + ' aktivitas');
  // Bangun hanya panel yang terlihat; panel lain dirender saat dibuka.
  if(view==='overview'){renderOverview(items);renderOperationalHighlights(items);renderFollowup(items);renderStarted(items);}
  else if(view==='timeline')renderTimeline(items);
  else if(view==='activities')renderActivities(items);
  else if(view==='insights'){renderComparison();renderInsights(items);}
  else if(view==='history')renderHistory();
}
function renderOverview(items) {
  const reported = items.filter(a => isReported(a.progres_aktual)).length;
  const done = items.filter(a => a.status === 'Selesai').length;
  const mean = avg(items);
  $('#heroTitle').innerHTML = scope === 'Global PG2' ? 'Satu pandangan untuk<br><em>tiga bengkel.</em>' : 'Fokus pada<br><em>' + esc(scope) + '.</em>';
  putText('#heroDescription', scope === 'Global PG2' ? 'Rencana kerja, laporan lapangan, dan milestone dalam satu ruang. Yang belum dilaporkan tetap ditampilkan apa adanya.' : 'Pantau rencana dan laporan ' + scope + ' secara terpisah, tanpa mengasumsikan progres yang belum disampaikan.');
  $('#heroRail').innerHTML = SHOPS.map(shop => {
    const n = activities.filter(a => a.bengkel === shop).length;
    return '<div class="hero-rail-row '+(scope === shop ? 'is-active' : '')+'"><i class="hero-rail-node"></i><span class="hero-rail-name">'+esc(shop)+'</span><span class="hero-rail-count"><b>'+n+'</b> aktivitas</span></div>';
  }).join('');
  const metrics = [
    ['Aktivitas terencana', String(items.length), 'Baris aktivitas dalam cakupan', 'i-list'],
    ['Sudah melapor', reported + ' / ' + items.length, 'Angka progres aktual yang terisi', 'i-chart'],
    ['Status selesai', String(done), 'Sesuai status yang dilaporkan', 'i-check'],
    ['Rata-rata aktual', mean === null ? '—' : percent(mean), mean === null ? 'Belum ada laporan aktual' : 'Hanya dari ' + reported + ' aktivitas melapor', 'i-bolt']
  ];
  $('#metrics').innerHTML = metrics.map(([label, number, caption, icon], i) => '<article class="metric-card"><div class="metric-head"><span>'+esc(label)+'</span><span class="metric-icon"><svg class="icon"><use href="#'+icon+'"/></svg></span></div><div class="metric-value '+(i === 3 && mean === null ? 'is-empty' : '')+'">'+esc(number)+'</div><div class="metric-caption">'+esc(caption)+'</div></article>').join('');
  $('#overviewPlan').innerHTML = monthlyChart(items);
  $('#overviewStatus').innerHTML = statusChart(items);
  $('#shopSummary').innerHTML = SHOPS.map(shop => {
    const list = activities.filter(a => a.bengkel === shop), n = list.filter(a => isReported(a.progres_aktual)).length;
    return '<div class="shop-summary-row"><span class="shop-avatar '+shopClass(shop)+'">'+SHOP_META[shop].initial+'</span><div class="shop-info"><b>'+esc(shop)+'</b><small>'+list.length+' aktivitas dalam rencana</small></div><div class="mini-track" aria-label="'+n+' dari '+list.length+' melapor"><i style="width:'+(list.length ? 100*n/list.length : 0)+'%"></i></div><div class="shop-result"><strong>'+n+' / '+list.length+'</strong><small>melapor</small></div></div>';
  }).join('');
  const needs = [
    ['Status belum dilaporkan', items.filter(a => !a.status).length, 'Belum ada status dari bengkel', 'i-info'],
    ['PIC belum tercantum', items.filter(a => !a.pic).length, 'Penanggung jawab belum diisi', 'i-list'],
    ['Progres aktual belum diisi', items.length - reported, 'Tidak dianggap 0% secara otomatis', 'i-chart'],
    ['Tanggal rencana perlu diperiksa', items.filter(a=>qualityFlags(a).includes('plan')).length, 'Tanggal kosong, tidak valid, atau terbalik', 'i-info'],
    ['Data aset perlu diperiksa', items.filter(a=>qualityFlags(a).includes('asset')).length, 'Jenis aset belum dipilih, peringatan backend, atau realisasi melebihi target', 'i-info'],
    ['Status dan progres perlu diperiksa', items.filter(a=>qualityFlags(a).includes('status')).length, 'Selesai dengan progres dilaporkan di bawah 100%', 'i-info']
  ];
  $('#needsSummary').innerHTML = needs.map(([label,n,desc,icon]) => '<div class="attention-item"><div class="attention-glyph"><svg class="icon"><use href="#'+icon+'"/></svg></div><div class="attention-text"><b>'+esc(label)+'</b><small>'+esc(desc)+'</small></div><strong class="attention-count">'+n+'</strong></div>').join('');
}

// Indikasi untuk ditinjau, bukan keputusan otomatis atau pengganti pemeriksaan spreadsheet.
function qualityFlags(a){
  const flags=[], start=isoDate(a.r_mulai), end=isoDate(a.r_selesai), asset=a.asset;
  if(start===null||end===null||start>end)flags.push('plan');
  if(asset && ((a.jenis_aset==='Belum dipilih' && (asset.target!==null && asset.target!==undefined || asset.selesai!==null && asset.selesai!==undefined)) || asset.warning || (typeof asset.target==='number' && typeof asset.selesai==='number' && Number.isFinite(asset.target) && Number.isFinite(asset.selesai) && asset.selesai>asset.target)))flags.push('asset');
  if(a.status==='Selesai' && isReported(a.progres_aktual) && Number(a.progres_aktual)<100)flags.push('status');
  return flags;
}

function jakartaToday() {
  const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));
  return Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day));
}
function overdueItems(items){const today=jakartaToday();return items.filter(a=>isoDate(a.r_selesai)!==null&&isoDate(a.r_selesai)<today&&a.status!=='Selesai').sort((a,b)=>isoDate(a.r_selesai)-isoDate(b.r_selesai));}
// Indikator adalah alasan konfirmasi, bukan keputusan otomatis.
function followupReasons(a,today=jakartaToday()) {
  const reasons=[], end=isoDate(a.r_selesai);
  if(a.status!=='Selesai' && end!==null && end<today) reasons.push(['lewat','Target rencana lewat']);
  if(a.status!=='Selesai' && end!==null && end>=today && end<=today+7*86400000) reasons.push(['dekat','Target rencana ≤ 7 hari']);
  if(a.status==='Berjalan' && !isReported(a.progres_aktual)) reasons.push(['laporan','Berjalan, progres belum dilaporkan']);
  if(a.status==='Tertunda') reasons.push(['tertunda','Status tertunda']);
  if(String(a.kendala||'').trim()) reasons.push(['kendala','Ada kendala']);
  if(a.asset && a.jenis_aset==='Belum dipilih' && (a.asset.target!=null || a.asset.selesai!=null)) reasons.push(['aset','Jenis aset belum dipilih']);
  return reasons;
}
function renderFollowup(items){
  const shop=$('#followShop').value, pic=$('#followPic').value.trim().toLocaleLowerCase('id-ID'), reason=$('#followReason').value;
  const list=items.map(a=>({a,reasons:followupReasons(a)})).filter(x=>x.reasons.length && (!shop||x.a.bengkel===shop) && (!pic||String(x.a.pic||'').toLocaleLowerCase('id-ID').includes(pic)) && (!reason||x.reasons.some(r=>r[0]===reason)));
  $('#followupList').innerHTML='<p class="analysis-method">'+list.length+' aktivitas sesuai filter. Waktu pembaruan tidak dinilai karena belum tersedia pada API.</p>'+(list.length?list.map(({a,reasons})=>'<div class="followup-row"><div><b>'+esc(a.deskripsi)+'</b><small>'+esc(a.bengkel)+' · PIC: '+esc(a.pic||'belum diisi')+' · Target: '+dateShort(a.r_selesai)+'</small><small>'+esc(reasons.map(r=>r[1]).join(' · '))+(a.kendala?' · Kendala: '+esc(a.kendala):'')+'</small></div><button type="button" class="edit-button" data-edit="'+esc(a.bengkel)+'" data-no="'+a.no+'" '+(!editEnabled?'disabled':'')+'>Edit</button></div>').join(''):'<p class="analysis-method">Tidak ada aktivitas sesuai filter.</p>');
}
function comparisonGroups(items){
  const map=new Map();
  items.forEach(a=>{const key=JSON.stringify([String(a.item||'').trim().toLocaleLowerCase('id-ID'),String(a.deskripsi||'').trim().toLocaleLowerCase('id-ID')]);if(!map.has(key))map.set(key,[]);map.get(key).push(a);});
  return [...map.values()];
}
function renderComparison(){
  const groups=comparisonGroups(activities);
  $('#comparisonList').innerHTML=groups.map(group=>{
    const first=group[0];
    return '<div class="comparison-row"><h4>'+esc(first.deskripsi)+' <small>· '+esc(first.item||'Tanpa kategori')+'</small></h4><div class="comparison-shops">'+SHOPS.map(shop=>{
      const matches=group.filter(a=>a.bengkel===shop);
      if(matches.length>1)return '<div><b>'+esc(shop)+'</b><small>Nama duplikat; periksa daftar aktivitas.</small></div>';
      if(!matches.length)return '<div><b>'+esc(shop)+'</b><small>Tidak ditemukan</small></div>';
      const a=matches[0];return '<div><b>'+esc(shop)+'</b><small>'+esc(statusName(a))+' · '+esc(actualText(a))+'</small><small>Target rencana: '+dateShort(a.r_selesai)+'</small><small>Kendala: '+esc(a.kendala||'tidak dilaporkan')+'</small></div>';
    }).join('')+'</div></div>';
  }).join('')||'<p class="analysis-method">Tidak ada aktivitas untuk dibandingkan.</p>';
}
function renderOperationalHighlights(items){
  const running=countStatus(items,'Berjalan'),delayed=countStatus(items,'Tertunda'),overdue=overdueItems(items).length,reported=items.filter(a=>isReported(a.progres_aktual)).length;
  const stats=[['Berjalan',running,'Status dilaporkan','positive'],['Tertunda',delayed,'Status dilaporkan','warning'],['Lewat target rencana',overdue,'Belum berstatus Selesai','danger'],['Belum ada progres',items.length-reported,'Dari '+items.length+' aktivitas','muted']];
  $('#overviewHighlights').innerHTML=stats.map(([label,value,desc,kind])=>'<div class="analysis-highlight '+kind+'"><span>'+esc(label)+'</span><strong>'+value+'</strong><small>'+esc(desc)+'</small></div>').join('');
}
function renderDeeperInsights(items){
  const reported=items.filter(a=>isReported(a.progres_aktual)).length,started=items.filter(a=>['Berjalan','Selesai'].includes(a.status)||isoDate(a.a_mulai)!==null).length,late=overdueItems(items),rate=items.length?100*reported/items.length:null;
  const kpis=[['Cakupan laporan',rate===null?'—':percent(rate),reported+' dari '+items.length+' aktivitas'],['Sudah dimulai',String(started),'Status Berjalan / Selesai atau mulai aktual'],['Lewat target rencana',String(late.length),'Belum berstatus Selesai'],['Status tertunda',String(countStatus(items,'Tertunda')),'Sesuai laporan status']];
  $('#insightKpis').innerHTML=kpis.map(([l,v,n])=>'<div class="analysis-kpi"><span>'+esc(l)+'</span><strong>'+esc(v)+'</strong><small>'+esc(n)+'</small></div>').join('');
  const shops=scope==='Global PG2'?SHOPS:[scope];
  const statuses=[['Berjalan','#39a88a'],['Selesai','#80b975'],['Tertunda','#d9926e'],['Direncanakan','#7297c5'],['Belum dilaporkan','#b9c6bf'],['Status lain','#a6a9bf']];
  $('#insightBreakdown').innerHTML=shops.map(shop=>{
    const list=items.filter(a=>a.bengkel===shop),counts=statuses.map(([label,color])=>({label,color,n:countStatus(list,label)}));
    const bars=counts.filter(x=>x.n).map(x=>'<span style="width:'+(100*x.n/list.length)+'%;background:'+x.color+'" title="'+esc(x.label)+': '+x.n+'" aria-label="'+esc(x.label)+': '+x.n+'"></span>').join('');
    const labels=counts.filter(x=>x.n||x.label!=='Status lain').map(x=>'<span><i style="background:'+x.color+'"></i>'+esc(x.label)+' <b>'+x.n+'</b></span>').join('');
    return '<div class="breakdown-row"><div class="breakdown-head"><b>'+esc(shop)+'</b><span>'+list.length+' aktivitas</span></div><div class="breakdown-track" role="img" aria-label="Distribusi status '+esc(shop)+'">'+bars+'</div><div class="breakdown-labels">'+labels+'</div></div>';
  }).join('');
  $('#insightOverdue').innerHTML=late.length?late.slice(0,8).map(a=>'<div class="overdue-row"><div><b>'+esc(a.deskripsi)+'</b><small>'+esc(a.bengkel)+' · '+esc(statusName(a))+'</small></div><div class="overdue-date"><b>'+dateShort(a.r_selesai)+'</b><small>target rencana</small></div></div>').join('')+(late.length>8?'<div class="overdue-more">Menampilkan 8 dari '+late.length+' aktivitas. Lihat tab Aktivitas untuk daftar lengkap.</div>':''):'<div class="analysis-empty">Tidak ada target rencana yang telah lewat dengan status belum Selesai.</div>';
}

function renderStarted(items) {
  const started = items.filter(a => ['Berjalan','Selesai'].includes(a.status) || isoDate(a.a_mulai) !== null);
  const running = started.filter(a => a.status === 'Berjalan').length;
  const finished = started.filter(a => a.status === 'Selesai').length;
  const check = started.filter(a => isoDate(a.a_mulai) !== null && !['Berjalan','Selesai'].includes(a.status)).length;
  $('#startedSummary').innerHTML = '<span><b>'+started.length+'</b> sudah dimulai</span><span><b>'+running+'</b> berstatus berjalan</span><span><b>'+finished+'</b> berstatus selesai</span>'+(check?'<span class="started-warning"><b>'+check+'</b> status perlu diperiksa</span>':'');
  const reportedStarted=started.filter(a=>isReported(a.progres_aktual));
  const startedAvg=avg(started);
  $('#startedSummary').innerHTML += '<span class="started-average"><b>'+esc(startedAvg===null?'—':percent(startedAvg))+'</b> rata-rata progres · '+reportedStarted.length+'/'+started.length+' aktivitas dimulai melapor</span>';
  if(scope==='Global PG2'){
    const groups=new Map();
    started.forEach(a=>{const key=JSON.stringify([a.item||'',a.deskripsi.trim().toLocaleLowerCase('id-ID')]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(a);});
    $('#startedList').innerHTML=[...groups.values()].map(list=>{
      const known=list.filter(a=>isReported(a.progres_aktual)),mean=avg(list);
      const track=mean===null?'<div class="started-unreported">Progres aktual belum dilaporkan</div>':'<div class="started-progress"><div><span>Rata-rata aktivitas yang melapor</span><b>'+esc(percent(mean))+'</b></div><div class="started-track" role="progressbar" aria-label="Rata-rata progres '+esc(list[0].deskripsi)+'" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+mean+'"><i style="width:'+mean+'%"></i></div></div>';
      const rows=list.map(a=>'<div class="global-shop-row"><span>'+esc(a.bengkel)+'</span><span>'+esc(statusName(a))+'</span><strong>'+esc(isReported(a.progres_aktual)?percent(a.progres_aktual):'Belum dilaporkan')+'</strong></div>').join('');
      return '<div class="started-card global-card"><div class="started-card-head"><span class="shop-chip central"><i></i>Global PG2</span><span class="global-coverage">'+list.length+' bengkel dimulai</span></div><h4>'+esc(list[0].deskripsi)+'</h4><p>'+esc(list[0].item||'Tanpa kategori')+' · '+known.length+'/'+list.length+' bengkel dimulai melapor</p>'+track+'<div class="global-shop-list">'+rows+'</div></div>';
    }).join('')||'<div class="empty-table">Belum ada aktivitas yang tercatat sudah dimulai dalam cakupan ini.</div>';
    return;
  }
  $('#startedList').innerHTML = started.map(a => {
    const conflict = isoDate(a.a_mulai) !== null && !['Berjalan','Selesai'].includes(a.status);
    const progress = isReported(a.progres_aktual) ? Number(a.progres_aktual) : null;
    const track = progress === null ? '<div class="started-unreported">Persentase aktual belum dilaporkan</div>' : '<div class="started-progress"><div><span>Progres aktual dilaporkan</span><b>'+esc(percent(progress))+'</b></div><div class="started-track" role="progressbar" aria-label="Progres aktual '+esc(a.deskripsi)+'" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+progress+'"><i style="width:'+progress+'%"></i></div></div>';
    return '<div class="started-card"><div class="started-card-head"><span class="shop-chip '+shopClass(a.bengkel)+'"><i></i>'+esc(a.bengkel)+'</span><span class="status-pill '+statusKind(statusName(a))+'">'+esc(statusName(a))+'</span></div><h4>'+esc(a.deskripsi)+'</h4><p>PIC: '+esc(a.pic||'belum diisi')+'</p><div class="started-dates"><span>Mulai aktual <b>'+dateShort(a.a_mulai)+'</b></span><span>Target rencana <b>'+dateShort(a.r_selesai)+'</b></span></div>'+track+(a.asset?'<div class="started-asset">Aset: '+esc(actualText(a))+'</div>':'')+(a.kendala?'<div class="started-warning">Kendala: '+esc(a.kendala)+'</div>':'')+(conflict?'<div class="started-warning">Tanggal mulai aktual terisi, tetapi status bukan Berjalan / Selesai.</div>':'')+'</div>';
  }).join('') || '<div class="empty-table">Belum ada aktivitas yang tercatat sudah dimulai dalam cakupan ini.</div>';
}

function monthsFor(items) {
  const dates = items.flatMap(a => [isoDate(a.r_mulai),isoDate(a.r_selesai)]).filter(x => x !== null);
  if (!dates.length) return [];
  let min = new Date(Math.min(...dates)), max = new Date(Math.max(...dates));
  let year = min.getUTCFullYear(), month = min.getUTCMonth(), lastYear = max.getUTCFullYear(), lastMonth = max.getUTCMonth();
  const months = [];
  while (year < lastYear || year === lastYear && month <= lastMonth) {months.push({year,month}); month++; if (month===12) {month=0;year++;}}
  return months;
}
function monthlyCounts(items) {
  const months = monthsFor(items);
  return months.map(m => {
    const begin = Date.UTC(m.year,m.month,1), end = Date.UTC(m.year,m.month+1,1)-1;
    const shops = Object.fromEntries(SHOPS.map(s => [s,items.filter(a => a.bengkel === s && isoDate(a.r_mulai) !== null && isoDate(a.r_selesai) !== null && isoDate(a.r_mulai) <= end && isoDate(a.r_selesai) >= begin).length]));
    return {...m, shops, total:SHOPS.reduce((sum,s) => sum + shops[s],0)};
  });
}
function monthlyChart(items, tiny=false) {
  const months = monthlyCounts(items), max = Math.max(1, ...months.map(x=>x.total));
  if(!months.length)return '<div class="gantt-empty">Tanggal rencana belum tersedia.</div>';
  if (tiny) return '<div class="insight-mini-plan">'+months.map(m => '<div class="insight-mini-month" title="'+esc(SHORT_MONTHS[m.month])+' '+m.year+': '+m.total+' aktivitas"><b>'+m.total+'</b><span class="insight-mini-bar" style="height:'+(m.total/max*105)+'px"></span></div>').join('')+'</div><div class="insight-mini-labels">'+months.map(m=>'<span>'+SHORT_MONTHS[m.month]+'<br>'+String(m.year).slice(-2)+'</span>').join('')+'</div><div class="chart-footline">Berdasarkan irisan tanggal rencana, bukan pekerjaan yang selesai.</div>';
  const maxHeight = 145;
  const grid = [1,.5,0].map(x => '<div class="plot-gridline" style="bottom:'+(x*maxHeight)+'px"><span>'+Math.round(max*x)+'</span></div>').join('');
  const columns = months.map(m => {
    const height = m.total/max*maxHeight;
    const segments = SHOPS.filter(s=>scope==='Global PG2'||s===scope).map(s=>'<span class="month-segment" style="height:'+(m.shops[s]/max*maxHeight)+'px;background:'+SHOP_META[s].color+'"></span>').join('');
    return '<div class="month-col" tabindex="0" aria-label="'+SHORT_MONTHS[m.month]+' '+m.year+': '+m.total+' aktivitas rencana" title="'+SHORT_MONTHS[m.month]+' '+m.year+': '+m.total+' aktivitas rencana"><div class="month-stack">'+segments+'</div>'+'<span class="month-value" style="bottom:'+(height+7)+'px">'+m.total+'</span>'+'</div>';
  }).join('');
  const legend = SHOPS.filter(s => scope==='Global PG2'||s===scope).map(s=>'<span class="legend-item"><i class="legend-dot" style="background:'+SHOP_META[s].color+'"></i>'+esc(s)+'</span>').join('');
  const peak = months.reduce((best,m)=>m.total>best.total?m:best,{total:-1});
  return '<div class="plan-chart" role="img" aria-label="Grafik beban rencana per bulan"><div class="plan-plot">'+grid+columns+'</div><div class="plan-months">'+months.map(m=>'<span>'+SHORT_MONTHS[m.month]+' ’'+String(m.year).slice(-2)+'</span>').join('')+'</div><div class="chart-legend">'+legend+'</div><div class="chart-footline"><svg class="icon"><use href="#i-info"/></svg>Puncak rencana: '+peak.total+' aktivitas pada '+SHORT_MONTHS[peak.month]+' '+peak.year+'. Belum berarti selesai.</div></div>';
}
function statusChart(items) {
  const counts = COLORS.map(([label,color]) => ({label,color,n:countStatus(items,label)}));
  const total = items.length;
  const named = items.filter(a => !!a.status).length;
  let cursor = 0;
  const stops = counts.filter(x=>x.n>0).map(x=>{let start=cursor;cursor+=x.n/total*100;return x.color+' '+start+'% '+cursor+'%'});
  const gradient = stops.length ? 'conic-gradient('+stops.join(', ')+')' : '#e7edeb';
  return '<div class="donut-layout"><div class="donut" role="img" aria-label="'+named+' dari '+total+' aktivitas memiliki status" style="background:'+gradient+'"><div class="donut-inner"><strong>'+named+' / '+total+'</strong><small>STATUS<br>TERISI</small></div></div><div class="donut-legend">'+counts.slice(0,5).map(x=>'<div class="donut-legend-row"><i class="legend-dot" style="background:'+x.color+'"></i><span>'+esc(x.label)+'</span><strong>'+x.n+' <small>('+(total?Math.round(x.n/total*100):0)+'%)</small></strong></div>').join('')+(counts[5].n?'<div class="donut-legend-row"><i class="legend-dot" style="background:'+counts[5].color+'"></i><span>Status lain</span><strong>'+counts[5].n+' <small>('+(total?Math.round(counts[5].n/total*100):0)+'%)</small></strong></div>':'')+'</div></div><div class="donut-note">'+(named ? named+' aktivitas memiliki status; '+(total-named)+' masih belum dilaporkan.' : 'Belum ada status yang dilaporkan. Irisan abu-abu bukan status “Direncanakan”.')+'</div>';
}
function milestoneGroups(items) {
  const cats = [...new Set(items.map(a=>a.item || 'Tanpa kategori'))];
  return cats.map(name => {
    const group=items.filter(a=>(a.item||'Tanpa kategori')===name);
    const target=group.every(a=>isoDate(a.r_selesai)!==null) ? group.map(a=>a.r_selesai).sort().at(-1) : '';
    const completed=group.filter(a=>a.status==='Selesai').length;
    const achieved=group.length>0 && completed===group.length;
    return {name,group,target,completed,achieved};
  });
}
function renderTimeline(items) {
  const groups = milestoneGroups(items), achieved=groups.filter(g=>g.achieved).length;
  const dates=groups.filter(g=>!!g.target).map(g=>g.target).sort();
  $('#milestoneStats').innerHTML = [
    ['◇',groups.length,'Kategori milestone'],
    ['✓',achieved,'Selesai sesuai status'],
    ['↗',dates.length ? dateShort(dates.at(-1)) : '—','Target rencana terakhir']
  ].map(([icon,num,label])=>'<div class="milestone-stat"><span class="milestone-stat-icon">'+icon+'</span><div><strong>'+esc(num)+'</strong><small>'+esc(label)+'</small></div></div>').join('');
  $('#milestoneGrid').innerHTML=groups.length?groups.map((g,i)=>'<article class="milestone-card"><div class="milestone-top"><i class="mini-shape"></i>MILESTONE '+String(i+1).padStart(2,'0')+'</div><h4>'+esc(g.name)+'</h4><div class="milestone-bottom"><div><span>TARGET RENCANA</span><b>'+dateShort(g.target)+'</b></div><div class="milestone-progress"><strong>'+g.completed+' / '+g.group.length+'</strong><small>'+(g.achieved?'Selesai sesuai status':'Belum seluruhnya Selesai')+'</small></div></div></article>').join(''):'<div class="gantt-empty">Tidak ada kategori dalam cakupan ini.</div>';
  const filter=$('#timelineCategory'), current=filter.value;
  filter.innerHTML='<option value="">Semua kategori</option>'+groups.map(g=>'<option value="'+esc(g.name)+'">'+esc(g.name)+'</option>').join('');
  filter.value=groups.some(g=>g.name===current) ? current : '';
  renderGantt(items);
}
function planWeek(iso){
 const n=isoDate(iso);if(n===null)return 'Belum ada target';
 const d=new Date(n);return 'W'+Math.ceil(d.getUTCDate()/7)+' · '+dateShort(iso);
}
function renderGantt(items) {
  // Sumbu jadwal mengikuti rencana; tanggal aktual tetap ditampilkan sebagai teks.
  const months=monthsFor(items);if(!months.length){$('#gantt').innerHTML='<div class="gantt-empty">Tanggal rencana belum tersedia.</div>';return;}
  const first=months[0], begin=Date.UTC(first.year,first.month,1), last=months.at(-1), end=Date.UTC(last.year,last.month+1,1), days=end-begin;
  const today=Date.now(), todayPos=today>=begin && today<end ? ((today-begin)/days*100)+'%' : '-100%';
  const filtered=items.filter(a=>!$('#timelineCategory').value||(a.item||'Tanpa kategori')===$('#timelineCategory').value);
  const boundaries=months.flatMap(m=>[1,8,15,22,29].map(d=>Date.UTC(m.year,m.month,d)).filter(t=>t>begin&&t<end&&new Date(t).getUTCMonth()===m.month).map(t=>(t-begin)/days*100));
  const grid=boundaries.map(x=>'linear-gradient(to right,transparent calc('+x+'% - 0.5px),#dfe9e1 '+x+'%,transparent calc('+x+'% + 0.5px))').join(',')||'none';
  const monthHeader=months.map(m=>{
    const monthStart=Date.UTC(m.year,m.month,1),next=Date.UTC(m.year,m.month+1,1),ndays=(next-monthStart)/86400000;
    const cells=[1,8,15,22,29].filter(d=>d<=ndays).map((d,i)=>{const last=Math.min(d+6,ndays);return '<div class="week-cell" style="flex:'+(last-d+1)+' 0 0" title="Tanggal '+d+'–'+last+' '+SHORT_MONTHS[m.month]+' '+m.year+'">W'+(i+1)+'</div>'}).join('');
    return '<div class="week-month" style="flex:0 0 '+((next-monthStart)/days*100)+'%"><div class="week-month-name">'+SHORT_MONTHS[m.month]+' ’'+String(m.year).slice(-2)+'</div><div class="week-cells">'+cells+'</div></div>';
  }).join('');
  const header='<div class="gantt-head weekly-head"><div>AKTIVITAS / BENGKEL</div><div class="gantt-months weekly-months">'+monthHeader+'</div></div>';
  const innerWidth=265+months.length*205;
  if(scope==='Global PG2'){
    const groups=new Map();
    filtered.forEach(a=>{const key=JSON.stringify([a.item||'',a.deskripsi.trim().toLocaleLowerCase('id-ID')]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(a);});
    const position=t=>Math.max(0,Math.min(100,(t-begin)/days*100));
    const globalRows=[...groups.values()].map(list=>{
      const lanes=SHOPS.map(shop=>{
        const matches=list.filter(a=>a.bengkel===shop);
        if(!matches.length)return '<div class="stack-lane is-missing"><div class="stack-shop"><b>'+esc(shop)+'</b><small>Tidak ada aktivitas</small></div><div class="stack-track" style="--today-x:'+todayPos+';background-image:'+grid+'"></div></div>';
        return matches.map(a=>{
          const start=isoDate(a.r_mulai),endDate=isoDate(a.r_selesai);
          const planLeft=start===null?0:position(start),planRight=endDate===null?0:position(endDate+86400000);
          const plan=start!==null&&endDate!==null&&endDate>=start&&planRight>planLeft?'<span class="stack-plan" style="left:'+planLeft+'%;width:'+(planRight-planLeft)+'%;--shop-color:'+SHOP_META[shop].color+'" title="Rencana '+dateLong(a.r_mulai)+' – '+dateLong(a.r_selesai)+'"></span>':'';
          const progressValue=isReported(a.progres_aktual)?Number(a.progres_aktual):null;
          const hasPlan=start!==null&&endDate!==null&&endDate>=start&&planRight>planLeft;
          const actual=hasPlan&&progressValue!==null&&progressValue>0?'<span class="stack-actual" style="left:'+planLeft+'%;width:'+((planRight-planLeft)*progressValue/100)+'%;--shop-color:'+SHOP_META[shop].color+'" title="Progres dilaporkan '+esc(percent(progressValue))+' dari panjang rencana; bukan tanggal aktual"></span>':'';
          const progress=isReported(a.progres_aktual)?percent(a.progres_aktual):'—';
          const detail=actualText(a);
          return '<div class="stack-lane"><div class="stack-shop"><b><i style="background:'+SHOP_META[shop].color+'"></i>'+esc(shop)+'</b><div class="stack-meta"><small title="'+esc(statusName(a)+' · '+detail)+'">'+esc(statusName(a))+' · <strong>'+esc(progress)+'</strong></small><small class="stack-end">Target '+esc(planWeek(a.r_selesai))+'</small></div></div><div class="stack-track" style="--today-x:'+todayPos+';background-image:'+grid+'">'+plan+actual+'</div></div>';
        }).join('');
      }).join('');
      return '<section class="stack-group"><h4>'+esc(list[0].deskripsi)+' <small>'+esc(list[0].item||'Tanpa kategori')+'</small></h4>'+lanes+'</section>';
    }).join('');
    $('#gantt').innerHTML='<div class="gantt-scroll gantt-global-scroll"><div class="gantt-inner weekly-inner" style="min-width:'+innerWidth+'px">'+header+(globalRows||'<div class="gantt-empty">Tidak ada aktivitas untuk kategori ini.</div>')+'</div></div><div class="timeline-foot"><span class="legend-item"><i class="plan-key"></i> Rencana (warna muda)</span><span class="legend-item"><i class="real-key"></i> Progres aktual (warna tegas)</span><span class="legend-item"><i class="today-key"></i> Hari ini</span>'+SHOPS.map(s=>'<span class="legend-item"><i class="legend-dot" style="background:'+SHOP_META[s].color+'"></i>'+esc(s)+'</span>').join('')+'</div><p class="stack-note">W1: 1–7, W2: 8–14, W3: 15–21, W4: 22–28, W5: 29–akhir bulan. Warna tegas menunjukkan persentase progres terbaru dibandingkan panjang rencana, bukan posisi tanggal realisasi. Tanda — berarti belum dilaporkan; 0% berarti sudah dilaporkan tetapi belum ada capaian. Tanpa rentang rencana yang valid, batang tidak dapat digambar.</p>';
    return;
  }
  const rows=SHOPS.filter(s=>scope==='Global PG2'||s===scope).map(shop=>{
    const list=filtered.filter(a=>a.bengkel===shop);
    if (!list.length) return '';
    return '<div class="gantt-group"><span>'+esc(shop)+'</span><span>'+list.length+' aktivitas</span></div>'+list.map(a=>{
      const s=isoDate(a.r_mulai), e=isoDate(a.r_selesai);
      const left=s!==null?Math.max(0,Math.min(100,(s-begin)/days*100)):0;
      const right=e!==null?Math.max(0,Math.min(100,(e+86400000-begin)/days*100)):0;
      const bar=s!==null && e!==null && e>=s && right>left?'<span class="gantt-bar '+shopClass(shop)+'" style="left:'+left+'%;width:'+(right-left)+'%" title="Rencana '+dateLong(a.r_mulai)+' – '+dateLong(a.r_selesai)+'"></span>':'';
      const start=isoDate(a.a_mulai), finish=isoDate(a.a_selesai);
      const progressValue=isReported(a.progres_aktual)?Number(a.progres_aktual):null;
      const hasPlan=s!==null&&e!==null&&e>=s&&right>left;
      const actualBar=hasPlan&&progressValue!==null&&progressValue>0?'<span class="gantt-real '+shopClass(shop)+'" style="left:'+left+'%;width:'+((right-left)*progressValue/100)+'%;background:'+SHOP_META[shop].color+'" title="Progres dilaporkan '+esc(percent(progressValue))+' dari panjang rencana; bukan tanggal aktual"></span>':'';
      const pct=isReported(a.progres_aktual)?percent(a.progres_aktual):'Belum dilaporkan';
      const info=a.asset?actualText(a):pct;
      return '<div class="gantt-row gantt-row-dual"><div class="gantt-name"><span class="gantt-no">#'+a.no+'</span><span class="gantt-details"><span class="gantt-label" title="'+esc(a.deskripsi)+'">'+esc(a.deskripsi)+'</span><small>'+esc(statusName(a))+' · '+esc(info)+'</small><small>Target rencana: '+esc(planWeek(a.r_selesai))+'</small><small>Aktual: '+dateShort(a.a_mulai)+' – '+(finish!==null?dateShort(a.a_selesai):'belum selesai dilaporkan')+'</small></span></div><div class="gantt-track" style="--today-x:'+todayPos+';background-image:'+grid+'">'+bar+actualBar+'</div></div>';
    }).join('');
  }).join('');
  $('#gantt').innerHTML='<div class="gantt-scroll"><div class="gantt-inner weekly-inner" style="min-width:'+innerWidth+'px">'+header+(rows||'<div class="gantt-empty">Tidak ada aktivitas untuk kategori ini.</div>')+'</div></div><div class="timeline-foot"><span class="legend-item"><i class="plan-key"></i> Rencana</span><span class="legend-item"><i class="real-key"></i> Progres aktual (proporsi dari batang rencana)</span><span class="legend-item"><i class="today-key"></i>Hari ini (jika dalam rentang)</span>'+SHOPS.filter(s=>scope==='Global PG2'||s===scope).map(s=>'<span class="legend-item"><i class="legend-dot" style="background:'+SHOP_META[s].color+'"></i>'+esc(s)+'</span>').join('')+'</div><p class="stack-note">W1: 1–7, W2: 8–14, W3: 15–21, W4: 22–28, W5: 29–akhir bulan. Warna tegas menunjukkan persentase progres terbaru dibandingkan panjang rencana, bukan tanggal realisasi.</p>';
}
function filterActivities(items) {
  const q=$('#activitySearch').value.trim().toLocaleLowerCase('id-ID'), c=$('#categoryFilter').value, st=$('#statusFilter').value, at=$('#assetFilter').value, quality=$('#qualityFilter').value;
  return items.filter(a=>(!c||(a.item||'Tanpa kategori')===c)&&(!st||statusName(a)===st)&&(!at||a.jenis_aset===at)&&(!quality||(quality==='any'?qualityFlags(a).length>0:qualityFlags(a).includes(quality)))&&(!q||[String(a.no),a.deskripsi,a.item,a.bengkel,a.pic,a.kendala].join(' ').toLocaleLowerCase('id-ID').includes(q)));
}
function actualText(a) {
 if(!a.asset)return isReported(a.progres_aktual)?percent(a.progres_aktual):'Belum dilaporkan';
 const x=a.asset;
 if(x.warning)return 'Periksa data aset: '+x.warning;
 if(x.type==='general'&&x.target===null&&x.selesai===null&&isReported(a.progres_aktual))return percent(a.progres_aktual)+' · progres manual';
 const total=x.target===null?'target belum diisi':x.target+' target';
 return (x.selesai===null?'Belum dilaporkan':x.selesai+' selesai')+' / '+total+(isReported(a.progres_aktual)?' · '+percent(a.progres_aktual):'');
}
function renderActivities(items) {
  const categories=[...new Set(items.map(a=>a.item||'Tanpa kategori'))], dropdown=$('#categoryFilter'), current=dropdown.value;
  dropdown.innerHTML='<option value="">Semua kategori</option>'+categories.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('');
  dropdown.value=categories.includes(current)?current:'';
  renderActivityList(items);
}
function renderActivityList(items=subset()) {
  const filtered=filterActivities(items), pages=Math.max(1,Math.ceil(filtered.length/PAGE_SIZE)); tablePage=Math.min(tablePage,pages-1);
  const visible=filtered.slice(tablePage*PAGE_SIZE,(tablePage+1)*PAGE_SIZE);
  $('#activityRows').innerHTML=visible.map(a=>'<tr><td><div class="activity-name"><span class="activity-number">'+a.no+'</span><div><b>'+esc(a.deskripsi)+'</b><small>'+esc(a.item)+' · '+esc(a.jenis_aset)+'</small><small>PIC: '+esc(a.pic||'belum diisi')+'</small>'+(a.kendala?'<small>Kendala: '+esc(a.kendala)+'</small>':'')+'</div></div></td><td><span class="shop-chip '+shopClass(a.bengkel)+'"><i></i>'+esc(a.bengkel)+'</span></td><td><span class="plan-range">'+dateShort(a.r_mulai)+' — '+dateShort(a.r_selesai)+'</span></td><td><span class="status-pill '+statusKind(statusName(a))+'">'+esc(statusName(a))+'</span></td><td><span class="actual-value '+(isReported(a.progres_aktual)?'':'empty')+'">'+esc(actualText(a))+'</span></td><td><button type="button" class="edit-button" '+(!editEnabled?'disabled title="Mode hanya baca"':'')+' data-edit="'+esc(a.bengkel)+'" data-no="'+a.no+'"><svg class="icon"><use href="#i-edit"/></svg> Edit</button></td></tr>').join('')||'<tr><td colspan="6" class="empty-table">Tidak ada aktivitas yang sesuai filter.</td></tr>';
  $('#activityCards').innerHTML=visible.map(a=>'<article class="activity-card"><div class="activity-card-top"><span class="activity-number">'+a.no+'</span><span class="status-pill '+statusKind(statusName(a))+'">'+esc(statusName(a))+'</span></div><h4>'+esc(a.deskripsi)+'</h4><span class="activity-card-category">'+esc(a.item)+' · '+esc(a.jenis_aset)+' · PIC: '+esc(a.pic||'belum diisi')+'</span>'+(a.kendala?'<p class="activity-card-category">Kendala: '+esc(a.kendala)+'</p>':'')+'<div class="activity-card-info"><span class="shop-chip '+shopClass(a.bengkel)+'"><i></i>'+esc(a.bengkel)+'</span><span class="plan-range">'+dateShort(a.r_mulai)+' — '+dateShort(a.r_selesai)+'</span></div><div class="activity-card-bottom"><span class="actual-value '+(isReported(a.progres_aktual)?'':'empty')+'">Aktual: '+esc(actualText(a))+'</span><button type="button" class="edit-button" '+(!editEnabled?'disabled title="Mode hanya baca"':'')+' data-edit="'+esc(a.bengkel)+'" data-no="'+a.no+'"><svg class="icon"><use href="#i-edit"/></svg> Edit</button></div></article>').join('')||'<div class="empty-table">Tidak ada aktivitas yang sesuai filter.</div>';
  putText('#tableCaption',filtered.length ? 'Menampilkan '+(tablePage*PAGE_SIZE+1)+'–'+Math.min((tablePage+1)*PAGE_SIZE,filtered.length)+' dari '+filtered.length+' aktivitas' : '0 aktivitas ditemukan');
  putText('#pageIndicator',(tablePage+1)+' / '+pages);
  $('#prevPage').disabled=tablePage<=0;$('#nextPage').disabled=tablePage>=pages-1;
}
function renderInsights(items) {
  renderDeeperInsights(items);
  $('#insightStatus').innerHTML=statusChart(items);
  const shops=scope==='Global PG2'?SHOPS:[scope];
  $('#insightShops').innerHTML=shops.map(shop=>{const list=activities.filter(a=>a.bengkel===shop), n=list.filter(a=>isReported(a.progres_aktual)).length, mean=avg(list);return '<div class="insight-shop-row"><div class="insight-shop-top"><b>'+esc(shop)+'</b><span>'+esc(percent(mean))+'</span></div><div class="insight-shop-sub"><span>'+n+' / '+list.length+' aktivitas melapor</span><span>'+list.filter(a=>a.status==='Selesai').length+' status Selesai</span></div><div class="insight-track"><i style="width:'+(mean??0)+'%;background:'+SHOP_META[shop].color+'"></i></div></div>'}).join('');
  const groups=milestoneGroups(items);
  $('#insightCategories').innerHTML=groups.map(g=>{const n=g.group.filter(a=>isReported(a.progres_aktual)).length, mean=avg(g.group);return '<div class="category-row"><div class="category-top"><b>'+esc(g.name)+'</b><span>'+esc(percent(mean))+'</span></div><div class="insight-track"><i style="width:'+(mean??0)+'%"></i></div><div class="category-bottom"><span>'+g.group.length+' aktivitas</span><span>'+n+' / '+g.group.length+' melapor</span></div></div>'}).join('');
  $('#insightPlan').innerHTML=monthlyChart(items,true);
}
function renderHistory() {
  const search=$('#historySearch').value.trim().toLocaleLowerCase('id-ID'), from=$('#historyFrom').value, to=$('#historyTo').value;
  const entries=history.filter(h=>{const desc=activities.find(a=>a.bengkel===h.shop&&a.no===h.no)?.deskripsi||'';const day=historyDay(h.time);return (scope==='Global PG2'||h.shop===scope)&&(!search||[String(h.no),desc].join(' ').toLocaleLowerCase('id-ID').includes(search))&&(!from||day&&day>=from)&&(!to||day&&day<=to)}).slice(0,100);
  $('#historyList').innerHTML=entries.length?entries.map(h=>'<div class="history-row"><div class="history-icon"><svg class="icon"><use href="#i-edit"/></svg></div><div><b>'+esc(h.shop)+' · #'+esc(h.no)+' '+esc(h.desc || activities.find(a=>a.bengkel===h.shop&&a.no===h.no)?.deskripsi || '')+' · '+esc(FIELDS[h.field]?.[0]||h.field)+'</b><p>'+esc(h.before ?? '—')+' → '+esc(h.after ?? '—')+' · Pelapor: '+esc(h.reporter||'Tidak diisi')+'</p></div><time>'+esc(formatTime(h.time))+'</time></div>').join(''):'<div class="history-empty"><div class="history-empty-icon"><svg class="icon"><use href="#i-history"/></svg></div><h4>Tidak ada riwayat sesuai filter</h4><p>Hanya 100 perubahan terakhir melalui dashboard yang tersedia.</p></div>';
}
function historyDay(v){const d=new Date(v);if(!v||!Number.isFinite(d.getTime()))return '';const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d).map(x=>[x.type,x.value]));return parts.year+'-'+parts.month+'-'+parts.day;}
function formatTime(v) {if(v == null || v === '')return '—';const d=new Date(v);return Number.isFinite(d.getTime())?new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'}).format(d):'—';}
function editValue(a,field) {
  return (field==='selesai_aset'?a.asset?.selesai:field==='target_aset'?a.asset?.target:a[field])??'';
}
function editActivity(shop,no) {
  if(!dataReady || syncBusy || saveBusy) return;
  if(!editEnabled){toast('Mode hanya baca: edit sementara tidak tersedia.');return;}
  editing=activities.find(a=>a.bengkel===shop && a.no===no);
  if (!editing) return;
  putText('#editTitle',editing.deskripsi);putText('#editSubtitle',editing.bengkel+' · #'+editing.no+' · '+editing.item);
  const fields=Object.entries(FIELDS).filter(([f])=>{if(!Array.isArray(editing.editable)||!editing.editable.includes(f))return false;if(!editing.asset)return f!=='selesai_aset'&&f!=='target_aset';const manual=editing.asset.type==='general';if(f==='progres_aktual')return manual&&editing.asset.target===null&&editing.asset.selesai===null;if(f==='target_aset')return manual||editing.asset.type==='pipa';return true;});
  const available=new Set(fields.map(([f])=>f));
  const formulaFields=['progres_aktual','target_aset','selesai_aset'].filter(f=>Array.isArray(editing.editable)&&!editing.editable.includes(f));
  putText('#editGuidance',(editing.asset?.target!=null||editing.asset?.selesai!=null?'Kegiatan ini memakai jumlah target dan realisasi. Satuan belum dikonfirmasi; periksa spreadsheet. ':'Kegiatan tanpa jumlah dapat memakai progres manual jika kolom tersedia dan bukan rumus. ')+(formulaFields.length?'Kolom '+formulaFields.map(f=>FIELDS[f][0]).join(', ')+' berisi rumus dan tidak dapat diedit di sini. ':'')+(!available.has('progres_aktual')&&!formulaFields.includes('progres_aktual')?'Progres manual hanya tersedia untuk kegiatan umum tanpa jumlah.':''));
  $('#editFields').innerHTML=fields.map(([field,[label,type]])=>{
    const id='edit-'+field, opts=type==='status'?STATUSES:type==='assettype'?['Engine','Irrigator','Pipa manual','Bukan aset']:['Tinggi','Sedang','Rendah'];
    let control;
    if(['status','priority','assettype'].includes(type)) control='<select id="'+id+'" data-field="'+field+'" class="form-input"><option value="">— Belum diisi —</option>'+opts.map(o=>'<option value="'+esc(o)+'">'+esc(o)+'</option>').join('')+'</select>';
    else if(type==='textarea')control='<textarea id="'+id+'" data-field="'+field+'" class="form-input" rows="3" maxlength="300"></textarea>';
    else control='<input id="'+id+'" data-field="'+field+'" class="form-input" type="'+(type==='whole'?'number':type)+'" '+(type==='number'?'min="0" max="100" step="any" inputmode="decimal"':type==='whole'?'min="0" step="1" inputmode="numeric"':type==='text'?'maxlength="100"':'')+'>';
    return '<div class="'+(type==='textarea'?'edit-wide':'')+'"><label class="field-label" for="'+id+'">'+esc(label)+'</label>'+control+'</div>';
  }).join('');
  $$('#editFields [data-field]').forEach(el=>{const v=String(editValue(editing,el.dataset.field));if(el.tagName==='SELECT'&&v&&!Array.from(el.options).some(o=>o.value===v)){const option=document.createElement('option');option.value=v;option.textContent=v+' (nilai saat ini)';el.append(option);}el.value=v;el.dataset.initialValue=el.value;});
  $('#reporter').value='';putText('#editError','');$('#editDialog').showModal();$('#editFields [data-field]')?.focus();
}
async function saveEdit(event) {
  event.preventDefault();
  if(!editing || !dataReady || !editEnabled || syncBusy || saveBusy)return;
  const snapshot={...editing,asset:editing.asset?{...editing.asset}:null}, changes=[];
  for(const el of $$('#editFields [data-field]')){
    // Jangan mengubah kolom lain yang tidak disentuh, termasuk nilai lama dengan spasi.
    if(el.value===el.dataset.initialValue)continue;
    const field=el.dataset.field,type=FIELDS[field][1],raw=el.value.trim(),old=editValue(snapshot,field);let next=raw;
    if(type==='number') {if(raw!==''&&!isReported(raw)){putText('#editError',FIELDS[field][0]+': masukkan angka 0–100.');el.focus();return;}next=raw===''?null:Number(raw);}
    if(type==='whole'&&raw!==''&&(!/^\d+$/.test(raw)||!Number.isSafeInteger(Number(raw)))){putText('#editError',FIELDS[field][0]+': masukkan bilangan bulat tidak negatif.');el.focus();return;}
    if(field==='target_aset'&&raw!==''&&Number(raw)===0){putText('#editError','Target harus lebih besar dari 0.');return;}
    if(type==='date'&&raw!==''&&isoDate(raw)===null){putText('#editError','Tanggal tidak valid.');return;}
    if(type==='assettype'&&raw!==String(old)&&!['Engine','Irrigator','Pipa manual','Bukan aset'].includes(raw)){putText('#editError','Pilih jenis aset.');return;}
    if(type==='status'&&raw!==String(old)&&raw&&!STATUSES.includes(raw)||type==='priority'&&raw!==String(old)&&raw&&!['Tinggi','Sedang','Rendah'].includes(raw)){putText('#editError','Pilihan tidak valid.');return;}
    if(type==='whole'&&raw!=='')next=Number(raw);
    if(String(next??'')!==String(old??''))changes.push({field,old,next});
  }
  if(!changes.length){putText('#editError','Tidak ada perubahan untuk disimpan.');return;}
  const byField=f=>changes.find(c=>c.field===f), value=f=>byField(f)?.next??(byField(f)?'':editValue(snapshot,f));
  if(value('r_mulai')&&value('r_selesai')&&value('r_mulai')>value('r_selesai')){putText('#editError','Rencana selesai harus pada atau setelah rencana mulai.');return;}
  if(byField('progres_aktual')&&['target_aset','selesai_aset'].some(byField)){putText('#editError','Progres manual tidak dapat disimpan bersama target atau realisasi kuantitas.');return;}
  if(byField('jenis_aset')&&['target_aset','selesai_aset','progres_aktual'].some(byField)){putText('#editError','Simpan perubahan jenis aset terlebih dahulu, lalu buka edit lagi untuk mengubah target, realisasi, atau progres.');return;}
  if(byField('target_aset')||byField('selesai_aset')){
    const target=value('target_aset')===''?null:Number(value('target_aset')),done=value('selesai_aset')===''?null:Number(value('selesai_aset'));
    if(done!==null&&(target===null||done>target)){putText('#editError','Realisasi tidak boleh melebihi target dan target harus diisi.');return;}
  }
  const reporter=$('#reporter').value.trim().slice(0,80), controls=$$('#editForm input, #editForm select, #editForm textarea, #editForm button');
  const saveStart=Date.now();saveBusy=true;controls.forEach(x=>x.disabled=true);
  try {
    putText('#editError','Menyimpan perubahan…');
    const result=await postEdit({bengkel:snapshot.bengkel,no:snapshot.no,revision:snapshot.revision,changes:changes.map(c=>({field:c.field,value:c.next})),pelapor:reporter});
    if(!result.ok){
      if(result.err==='konflik'||result.err==='unknown')lockData('Simpan terhenti. Tutup dialog dan sinkronkan sebelum melanjutkan.');
      putText('#editError',result.pesan||'Penyimpanan gagal.');return;
    }
    $('#editDialog').close();saveBusy=false;const loaded=await syncData();
    const current=loaded?activities.find(a=>a.bengkel===snapshot.bengkel&&a.no===snapshot.no):null;
    const checks=changes.map(c=>({label:FIELDS[c.field][0],expected:c.next,actual:current?editValue(current,c.field):null}));
    const matching=!!current&&checks.every(c=>valuesMatch(c.expected,c.actual));
    if(matching){
      toast('Perubahan berhasil disimpan dan diperbarui.',2000);
    }else{
      putText('#syncDialogTitle','Simpan diakui; perlu diperiksa');
      putText('#syncDialogMessage',!loaded?'Backend mengakui penyimpanan, tetapi pembacaan ulang gagal. Sinkronkan dan periksa spreadsheet serta riwayat sebelum mengulang.':!current?'Aktivitas tidak ditemukan setelah pembacaan ulang. Periksa spreadsheet dan riwayat.':'Nilai saat pembacaan ulang berbeda dari yang dikirim; mungkin telah berubah lagi. Periksa spreadsheet dan riwayat: '+checks.map(c=>c.label+' = '+displayCheck(c.actual)+' (dikirim '+displayCheck(c.expected)+')').join('; ')+'. Pembacaan ulang bukan jaminan data tidak berubah kemudian. Waktu simpan dan baca ulang: '+((Date.now()-saveStart)/1000).toFixed(1)+' dtk (sekali, termasuk jaringan).');
      $('#syncDialogMark').classList.add('is-error');$('#syncDialogMark').innerHTML='<svg class="icon"><use href="#i-close"/></svg>';$('#syncDialog').showModal();
    }
  }catch(e){
    lockData('Hasil penyimpanan belum diketahui. Tutup dialog dan sinkronkan sebelum mencoba kembali.');
    putText('#editError','Hasil penyimpanan belum diketahui. Jangan kirim ulang. Tutup dialog, sinkronkan, lalu periksa nilai aktivitas dan riwayat atau spreadsheet sebelum memutuskan mengulang.');
  }finally{saveBusy=false;controls.forEach(x=>x.disabled=false);}
}
function valuesMatch(a,b){if(typeof a==='number' && typeof b==='number')return Math.abs(a-b)<1e-9;return String(a??'')===String(b??'');}
function displayCheck(v){return v===null||v===undefined||v===''?'kosong':String(v);}
async function postEdit(payload){
  if(!API_URL || !globalThis.crypto?.getRandomValues) throw new Error('Konfigurasi atau sumber acak tidak tersedia.');
  const bytes=new Uint8Array(16);crypto.getRandomValues(bytes);
  const id=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),30000);
  try {
    // Apps Script lintas origin mengembalikan opaque; jangan pernah mengulang POST secara otomatis.
    await fetch(API_URL,{method:'POST',mode:'no-cors',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({...payload,id}),signal:controller.signal,referrerPolicy:'no-referrer'});
  } catch (_) { /* POST mungkin sudah diproses; periksa hasil dengan ID acak. */ }
  finally {clearTimeout(timer);}
  const deadline=Date.now()+60000;
  while(Date.now()<deadline){
    const response=await jsonp({action:'result',id},10000);
    if(response.err!=='pending')return response;
    await new Promise(resolve=>setTimeout(resolve,1200));
  }
  throw new Error('Hasil tidak tersedia');

}
function csvExport() {
  const list=filterActivities(subset()), headers=['Bengkel','No','Kategori','Aktivitas','Jenis aset','Rencana mulai','Rencana selesai','Target aset','Aset selesai','Status','PIC','Progres aktual (%)','Kendala','Prioritas','Keterangan'];
  const cols=a=>[a.bengkel,a.no,a.item,a.deskripsi,a.jenis_aset,a.r_mulai,a.r_selesai,a.asset?.target??'',a.asset?.selesai??'',statusName(a),a.pic,isReported(a.progres_aktual)?a.progres_aktual:'',a.kendala,a.prioritas,a.keterangan];
  const cell=value=>{const text=String(value??'');return '"'+(/^[\s\u0000-\u001f]*[=+@\-\t\r]/.test(text)?"'":'')+text.replace(/"/g,'""')+'"'};
  const csv='\ufeff'+[headers,...list.map(cols)].map(row=>row.map(cell).join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='field-support-pg2-'+scope.toLowerCase().replace(/\s+/g,'-')+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  toast('CSV diunduh: '+list.length+' aktivitas.');
}
function wireEvents() {
  document.addEventListener('click',e=>{
    const nav=e.target.closest('[data-view],[data-goto]');if (nav) {navigate(nav.dataset.view||nav.dataset.goto);return;}
    const choose=e.target.closest('[data-scope]');if (choose) {
      scope=choose.dataset.scope;
      $$('.scope-btn').forEach(x=>{x.classList.toggle('active',x===choose);x.setAttribute('aria-pressed',x===choose?'true':'false')});
      tablePage=0;$('#timelineCategory').value='';if(dataReady)render();return;
    }
    const edit=e.target.closest('[data-edit]');if (edit) editActivity(edit.dataset.edit,Number(edit.dataset.no));
  });
  ['followShop','followPic','followReason'].forEach(id=>$('#'+id).addEventListener(id==='followPic'?'input':'change',()=>renderFollowup(subset())));
  ['historySearch','historyFrom','historyTo'].forEach(id=>$('#'+id).addEventListener(id==='historySearch'?'input':'change',renderHistory));
  $('#activitySearch').addEventListener('input',()=>{tablePage=0;renderActivityList()});
  $('#categoryFilter').addEventListener('change',()=>{tablePage=0;renderActivityList()});
  $('#assetFilter').addEventListener('change',()=>{tablePage=0;renderActivityList()});
  $('#statusFilter').addEventListener('change',()=>{tablePage=0;renderActivityList()});
  $('#qualityFilter').addEventListener('change',()=>{tablePage=0;renderActivityList()});
  $('#timelineCategory').addEventListener('change',()=>renderGantt(subset()));
  $('#prevPage').addEventListener('click',()=>{if (tablePage>0){tablePage--;renderActivityList();}});
  $('#nextPage').addEventListener('click',()=>{tablePage++;renderActivityList()});
  $('#exportButton').addEventListener('click',csvExport);
  $('#syncButton').addEventListener('click',async()=>{
    if(syncBusy||saveBusy||$('#editDialog').open)return;
    const ok=await syncData();
    if(ok){toast('Sinkronisasi selesai.',2000);return;}
    putText('#syncDialogTitle','Sinkronisasi gagal');
    putText('#syncDialogMessage',$('#connectionMessage').textContent);
    $('#syncDialogMark').classList.add('is-error');
    $('#syncDialogMark').innerHTML='<svg class="icon"><use href="#i-close"/></svg>';
    if(!$('#syncDialog').open)$('#syncDialog').showModal();
  });
  $('#syncDialogClose').addEventListener('click',()=>$('#syncDialog').close());
  const updateBackTop=()=>{$('#backTop').hidden=window.scrollY<320;};
  window.addEventListener('scroll',updateBackTop,{passive:true});updateBackTop();
  $('#backTop').addEventListener('click',()=>window.scrollTo({top:0,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'}));
  $('#closeEditor').addEventListener('click',()=>{if(!saveBusy)$('#editDialog').close()});
  $('#cancelEditor').addEventListener('click',()=>{if(!saveBusy)$('#editDialog').close()});
  $('#editDialog').addEventListener('close',()=>{editing=null});
  $('#editDialog').addEventListener('cancel',e=>{if(saveBusy)e.preventDefault()});
  $('#editForm').addEventListener('submit',saveEdit);
}
function init() {
  putText('#todayDate',new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',day:'numeric',month:'long',year:'numeric'}).format(new Date()));
  wireEvents();navigate('overview');syncData();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(()=>{});
}
init();
