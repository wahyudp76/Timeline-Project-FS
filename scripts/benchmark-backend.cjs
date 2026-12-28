'use strict';
// Compares repeated reads through current Apps Script logic with CacheService on/off.
// Google services are simulated; this is not production/network latency measurement.
const vm=require('node:vm'),fs=require('node:fs'),crypto=require('node:crypto');
const current=fs.readFileSync('apps-script/Code.gs','utf8');
const headers=['NO','ITEM','DESKRIPSI','PIC','RENCANA MULAI','RENCANA SELESAI','REALISASI MULAI','REALISASI SELESAI','STATUS','PRIORITAS','KETERANGAN','PROGRES AKTUAL (%)','KENDALA','TERAKHIR DIUBAH','DIPERBARUI OLEH','TARGET ASET','ASET SELESAI','JENIS ASET'];
const historyHeaders=['WAKTU','BENGKEL','AKTIVITAS NO','KOLOM','NILAI SEBELUM','NILAI SESUDAH','NAMA PELAPOR','SUMBER'];
function makeSource(cacheEnabled){
 const tabs={},formulas={},shopNames=['Central PG2','FM4','OP2'];
 for(const name of shopNames){
  const rows=[headers];for(let i=1;i<=80;i++)rows.push([i,'UNIT','Kegiatan '+i,'PIC',new Date('2027-01-01T00:00:00Z'),new Date('2027-02-01T00:00:00Z'),'','','Berjalan','Sedang','','','','','',100,'','Engine']);
  tabs[name]=rows;formulas[name]=rows.slice(1).map(()=>Array(18).fill(''));
 }
 tabs['Riwayat Bengkel PG2']=[historyHeaders];for(let i=1;i<=100;i++)tabs['Riwayat Bengkel PG2'].push([new Date('2026-12-01T00:00:00Z'),'FM4',i,'status','A','B','Tester','Web']);
 let rangeReads=0,opens=0;const sheetObjects={};
 for(const [name,rows] of Object.entries(tabs))sheetObjects[name]={getSheetId:()=>1,getLastColumn:()=>name.startsWith('Riwayat')?8:18,getLastRow:()=>rows.length,getRange(r,c,n,m){rangeReads++;return {getValues:()=>rows.slice(r-1,r-1+n).map(row=>Array.from({length:m},(_,j)=>row[c-1+j]??'')),getFormulas:()=>Array.from({length:n},()=>Array(m).fill(''))}}};
 const cache=new Map(),spreadsheet={getSheetByName:n=>sheetObjects[n],getSpreadsheetTimeZone:()=> 'Asia/Jakarta'};
 const Sheets={Spreadsheets:{get:(_id,opts)=>({sheets:opts.ranges.map((_,i)=>({properties:{title:shopNames[i]},data:[{startRow:1,rowData:formulas[shopNames[i]].map(row=>({values:row.map(()=>({}))}))}]}))}),batchUpdate(){}}};
 const context=vm.createContext({console:{error(){},warn(){}},Date,JSON,Set,Map,Object,Array,String,Number,Math,isNaN,
  ContentService:{MimeType:{JSON:'json',JAVASCRIPT:'js'},createTextOutput:text=>({text,setMimeType(){return this;}})},
  Utilities:{DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1},computeDigest:(_a,s)=>Array.from(crypto.createHash('sha256').update(s).digest()),formatDate:d=>d.toISOString().slice(0,10)},
  Sheets,PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'benchmark'})},SpreadsheetApp:{openById:()=>{opens++;return spreadsheet}},
  CacheService:{getScriptCache:()=>({get:key=>cacheEnabled?cache.get(key)||null:null,put:(key,val)=>{if(cacheEnabled)cache.set(key,val);},remove:key=>cacheEnabled&&cache.delete(key)})},
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})}});
 return {context,stats:()=>({rangeReads,opens})};
}
function bench(label,cacheEnabled,rounds){
 const env=makeSource(cacheEnabled);vm.runInContext(current,env.context);
 const coldStart=performance.now();env.context.readDashboard_();const coldMs=performance.now()-coldStart;
 const before=env.stats(),start=performance.now();for(let i=0;i<rounds;i++)env.context.readDashboard_();
 const elapsed=performance.now()-start,after=env.stats();
 return {label,rounds,coldReadMs:+coldMs.toFixed(2),repeatTotalMs:+elapsed.toFixed(2),repeatAvgMs:+(elapsed/rounds).toFixed(3),spreadsheetRangeReads:after.rangeReads-before.rangeReads,spreadsheetOpens:after.opens-before.opens};
}
function syncBench(label,cacheEnabled,rounds){
 const env=makeSource(cacheEnabled),ctx=env.context;vm.runInContext(current,ctx);
 let time=0;
 for(let i=0;i<rounds;i++){
  const data=ctx.readDashboard_(),activity=data.activities.find(a=>a.bengkel==='Central PG2'&&a.no===1);
  const payload={id:i.toString(16).padStart(32,'0'),bengkel:'Central PG2',no:1,revision:activity.revision,pelapor:'Benchmark',changes:[{field:'pic',value:'Benchmark'}]};
  const start=performance.now();ctx.doPost({postData:{contents:JSON.stringify(payload)}});ctx.readDashboard_();time+=performance.now()-start;
 }
 const counts=env.stats();return {label,cycles:rounds,postPlusRefreshAvgMs:+(time/rounds).toFixed(3),spreadsheetRangeReads:counts.rangeReads,spreadsheetOpens:counts.opens};
}
const rounds=Number(process.env.ROUNDS||100),syncRounds=Number(process.env.SYNC_ROUNDS||25);
console.log(JSON.stringify({notice:'Simulasi lokal, tanpa jaringan dan Google APIs live.',activitiesPerShop:80,historyRows:100,readResults:[bench('cache dinonaktifkan (mewakili jalur lama)',false,rounds),bench('cache 15 detik aktif',true,rounds)],syncResults:[syncBench('cache dinonaktifkan',false,syncRounds),syncBench('cache 15 detik aktif',true,syncRounds)]},null,2));
