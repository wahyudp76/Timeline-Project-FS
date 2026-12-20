'use strict';
// Microbenchmark baseline (HEAD) vs working tree. Google services are simulated:
// results measure cache effect in-process, not Apps Script or production latency.
const vm=require('node:vm'),fs=require('node:fs'),cp=require('node:child_process'),crypto=require('node:crypto');
// Base commit of this work branch, before cache changes.
const baseline=cp.execFileSync('git',['show','f5dfcf2f269043e6ce3c2b1c6b5ddcce4a9d5740:apps-script/Code.gs'],{encoding:'utf8'});
const current=fs.readFileSync('apps-script/Code.gs','utf8');
const headers=['NO','ITEM','DESKRIPSI','PIC','RENCANA MULAI','RENCANA SELESAI','REALISASI MULAI','REALISASI SELESAI','STATUS','PRIORITAS','KETERANGAN','PROGRES AKTUAL (%)','KENDALA','TERAKHIR DIUBAH','DIPERBARUI OLEH','TARGET ASET','ASET SELESAI','JENIS ASET'];
const historyHeaders=['WAKTU','BENGKEL','AKTIVITAS NO','KOLOM','NILAI SEBELUM','NILAI SESUDAH','NAMA PELAPOR','SUMBER'];
function makeSource(){
 const tabs={},formulas={},shopNames=['Central PG2','FM4','OP2'];
 for(const name of shopNames){
  const rows=[headers];for(let i=1;i<=80;i++)rows.push([i,'UNIT','Kegiatan '+i,'PIC',new Date('2027-01-01T00:00:00Z'),new Date('2027-02-01T00:00:00Z'),'','','Berjalan','Sedang','','','','','',100,'','Engine']);
  tabs[name]=rows;formulas[name]=rows.slice(1).map(()=>Array(18).fill(''));
 }
 tabs['Riwayat Bengkel PG2']=[historyHeaders];for(let i=1;i<=100;i++)tabs['Riwayat Bengkel PG2'].push([new Date('2026-12-01T00:00:00Z'),'FM4',i,'status','A','B','Tester','Web']);
 let rangeReads=0,opens=0;const sheetObjects={};
 for(const [name,rows] of Object.entries(tabs))sheetObjects[name]={
  getSheetId:()=>1,getLastColumn:()=>name.startsWith('Riwayat')?8:18,getLastRow:()=>rows.length,
  getRange(r,c,n,m){rangeReads++;return {
   getValues:()=>rows.slice(r-1,r-1+n).map(row=>Array.from({length:m},(_,j)=>row[c-1+j]??'')),
   getFormulas:()=>Array.from({length:n},()=>Array(m).fill(''))
  }}
 };
 const cache=new Map(),spreadsheet={getSheetByName:n=>sheetObjects[n],getSpreadsheetTimeZone:()=> 'Asia/Jakarta'};
 const Sheets={Spreadsheets:{get:(_id,opts)=>({sheets:opts.ranges.map((_,i)=>({
  properties:{title:shopNames[i]},data:[{startRow:1,rowData:formulas[shopNames[i]].map(row=>({values:row.map(()=>({}))}))}]
 }))})}};
 const context=vm.createContext({
  console:{error(){},warn(){}},Date,JSON,Set,Map,Object,Array,String,Number,Math,isNaN,
  ContentService:{MimeType:{JSON:'json',JAVASCRIPT:'js'},createTextOutput:text=>({text,setMimeType(){return this;}})},
  Utilities:{DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1},computeDigest:(_a,s)=>Array.from(crypto.createHash('sha256').update(s).digest()),formatDate:d=>d.toISOString().slice(0,10)},
  Sheets,PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'benchmark'})},
  SpreadsheetApp:{openById:()=>{opens++;return spreadsheet}},
  CacheService:{getScriptCache:()=>({get:key=>cache.get(key)||null,put:(key,val)=>cache.set(key,val),remove:key=>cache.delete(key)})},
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})}
 });
 return {context,stats:()=>({rangeReads,opens})};
}
function bench(label,source,rounds){
 const env=makeSource();vm.runInContext(source,env.context);env.context.readDashboard_();
 const before=env.stats(),start=performance.now();for(let i=0;i<rounds;i++)env.context.readDashboard_();
 const elapsed=performance.now()-start,after=env.stats();
 return {label,rounds,elapsedMs:+elapsed.toFixed(2),avgMs:+(elapsed/rounds).toFixed(3),spreadsheetRangeReads:after.rangeReads-before.rangeReads,spreadsheetOpens:after.opens-before.opens};
}
const rounds=Number(process.env.ROUNDS||100);
console.log(JSON.stringify({notice:'Simulasi lokal; bukan pengukuran Apps Script / produksi.',activitiesPerShop:80,historyRows:100,results:[bench('baseline (tanpa cache)',baseline,rounds),bench('versi cache 15 detik',current,rounds)]},null,2));
