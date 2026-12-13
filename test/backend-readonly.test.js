'use strict';
const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const source=fs.readFileSync('apps-script/pg2-readonly/Code.gs','utf8');
const headers=['NO','ITEM','DESKRIPSI','PIC','RENCANA MULAI','RENCANA SELESAI','REALISASI MULAI','REALISASI SELESAI','STATUS','PRIORITAS','KETERANGAN','PROGRES AKTUAL (%)','KENDALA','TERAKHIR DIUBAH','DIPERBARUI OLEH','TARGET ASET','ASET SELESAI','JENIS ASET'];
const hist=['WAKTU','BENGKEL','AKTIVITAS NO','KOLOM','NILAI SEBELUM','NILAI SESUDAH','NAMA PELAPOR','SUMBER'];
function fixture(){
 const d=new Date('2026-12-01T00:00:00Z');
 const row=(n,done,pct)=>[n,'UNIT','Kegiatan '+n,'Tim',d,d,'','','Berjalan','Tinggi','',pct,'','','',44,done,'Engine'];
 const raw={};for(const name of ['Central PG2','FM4','OP2'])raw[name]=[headers.slice(),row(1,0,0),row(2,'',0),row(3,22,0.5)];
 raw['Riwayat Bengkel PG2']=[hist.slice(),[d,'FM4',1,'status','a','b','Pelapor','Web']];
 const sheets=Object.fromEntries(Object.entries(raw).map(([name,rows])=>[name,{
   getLastColumn:()=>name==='Riwayat Bengkel PG2'?8:18,getLastRow:()=>rows.length,
   getRange(r,c,n,m){return {getValues:()=>rows.slice(r-1,r-1+n).map(row=>Array.from({length:m},(_,i)=>row[c-1+i]??'')),getFormulas:()=>Array.from({length:n},()=>['=IFERROR(Q2/P2;"")'])}}}
 ]));
 const ContentService={MimeType:{JSON:'json',JAVASCRIPT:'js'},createTextOutput:text=>({text,setMimeType(mime){this.mime=mime;return this;}})};
 const ctx=vm.createContext({console,ContentService,PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'test'})},SpreadsheetApp:{openById:()=>({getSheetByName:n=>sheets[n],getSpreadsheetTimeZone:()=> 'Asia/Jakarta'})},Utilities:{formatDate:(x)=>x.toISOString().slice(0,10)},Date,Set});
 vm.runInContext(source,ctx);return {ctx,raw};
}
test('baca tiga bengkel, nol berbeda dari kosong, dan riwayat',()=>{
 const {ctx}=fixture(), result=ctx.readDashboard_();
 assert.equal(result.activities.length,9);assert.equal(result.meta.editEnabled,false);
 assert.equal(result.activities[0].progres_aktual,0);assert.equal(result.activities[1].progres_aktual,null);assert.equal(result.activities[2].progres_aktual,50);
 assert.equal(result.activities[0].r_mulai,'2026-12-01');assert.equal(result.history[0].bengkel,'FM4');
});
test('backend gagal tertutup jika header atau nomor salah',()=>{
 const f=fixture();f.raw.FM4[0][2]='LAIN';assert.throws(()=>f.ctx.readDashboard_(),/Header/);
 const g=fixture();g.raw.OP2[2][0]=1;assert.throws(()=>g.ctx.readDashboard_(),/Nomor/);
});
test('JSONP hanya nama callback valid dan semua aksi tulis ditolak',()=>{
 const {ctx}=fixture();const ok=ctx.doGet({parameter:{action:'pg2data8',callback:'__pg2live1'}});assert.equal(ok.mime,'js');assert.match(ok.text,/^__pg2live1\(/);
 const bad=ctx.doGet({parameter:{action:'pg2data8',callback:'x);alert(1)//'}});assert.equal(bad.mime,'json');assert.equal(JSON.parse(bad.text).ok,false);
 const write=ctx.doGet({parameter:{action:'pg2save8',callback:'cb'}});assert.match(write.text,/hanya baca/);
});
