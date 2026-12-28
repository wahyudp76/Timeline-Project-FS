'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const src=fs.readFileSync('apps-script/Code.gs','utf8');
const headers=['NO','ITEM','DESKRIPSI','PIC','RENCANA MULAI','RENCANA SELESAI','REALISASI MULAI','REALISASI SELESAI','STATUS','PRIORITAS','KETERANGAN','PROGRES AKTUAL (%)','KENDALA','TERAKHIR DIUBAH','DIPERBARUI OLEH','TARGET ASET','ASET SELESAI','JENIS ASET'];
const hist=['WAKTU','BENGKEL','AKTIVITAS NO','KOLOM','NILAI SEBELUM','NILAI SESUDAH','NAMA PELAPOR','SUMBER'];
function fixture(){
 const d=new Date('2026-12-01T00:00:00Z'), row=(n,done,pct)=>[n,'UNIT','Kegiatan '+n,'Tim',d,d,'','','Berjalan','Tinggi','',pct,'','','',44,done,'Engine'];
 const raw={}, formulas={};for(const name of ['Central PG2','FM4','OP2']){raw[name]=[headers.slice(),row(1,0,0),row(2,'',0),row(3,22,.5)]; formulas[name]=raw[name].map(()=>Array(18).fill(''));for(let i=1;i<4;i++){formulas[name][i][11]='=Q/P';formulas[name][i][15]='=COUNTIFS()';}}
 raw['Riwayat Bengkel PG2']=[hist.slice(),[d,'FM4',1,'status','a','b','Pelapor','Web']]; formulas['Riwayat Bengkel PG2']=raw['Riwayat Bengkel PG2'].map(()=>Array(8).fill(''));
 let seq=0, calls=[], throwBatch=false;const ids={};
 const sheets=Object.fromEntries(Object.entries(raw).map(([name,rows])=>{ids[name]=++seq;return [name,{
 getSheetId:()=>ids[name],getLastColumn:()=>name==='Riwayat Bengkel PG2'?8:18,getLastRow:()=>rows.length,
 getRange(r,c,n,m){const subset=(all)=>all.slice(r-1,r-1+n).map(row=>Array.from({length:m},(_,i)=>row[c-1+i]??''));return {getValues:()=>subset(rows),getFormulas:()=>subset(formulas[name])}}}]}));
 const ss={getSheetByName:n=>sheets[n],getSpreadsheetTimeZone:()=> 'Asia/Jakarta'};
 const store=new Map(), props={SPREADSHEET_ID:'test'};
 const ContentService={MimeType:{JSON:'json',JAVASCRIPT:'js'},createTextOutput:text=>({text,setMimeType(m){this.mime=m;return this;}})};
 const Utilities={DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1},computeDigest:(_a,s)=>Array.from(crypto.createHash('sha256').update(s).digest()),formatDate:(x)=>x.toISOString().slice(0,10),getUuid:()=> 'test-uuid'};
 const Sheets={Spreadsheets:{batchUpdate(body,id){if(throwBatch)throw Error('simulated failure');calls.push({body,id});}}};
 const ctx=vm.createContext({console,Date,Set,ContentService,Utilities,Sheets,PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k],setProperty:(k,v)=>{props[k]=v;}})},SpreadsheetApp:{openById:()=>ss},CacheService:{getScriptCache:()=>({get:k=>store.get(k),put:(k,v)=>store.set(k,v),remove:k=>store.delete(k)})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})}});
 vm.runInContext(src,ctx);return {ctx,raw,formulas,props,calls,failBatch(){throwBatch=true}};
}
function request(f,changes){const a=f.ctx.readDashboard_().activities[0];return {id:'a'.repeat(32),bengkel:'Central PG2',no:1,revision:a.revision,pelapor:'Tim',changes};}
test('membaca bengkel dengan progres kosong dan nol, melindungi formula',()=>{const f=fixture(),d=f.ctx.readDashboard_();assert.equal(d.activities.length,9);assert.equal(d.meta.editEnabled,true);assert.equal(d.meta.publicEdit,true);assert.equal(d.activities[0].progres_aktual,0);assert.equal(d.activities[1].progres_aktual,null);assert.equal(d.activities[2].progres_aktual,50);assert.equal(d.activities[0].editable.includes('target_aset'),false);assert.equal(d.activities[0].editable.includes('progres_aktual'),false);assert.equal(d.history[0].bengkel,'FM4');});
test('jenis aset menormalkan kapitalisasi tidak konsisten pada output web',()=>{
 const f=fixture();f.raw.OP2[2][17]='irrigator';
 const a=f.ctx.readDashboard_().activities.find(x=>x.bengkel==='OP2'&&x.no===2);
 assert.equal(a.jenis_aset,'Irrigator');assert.equal(a.asset.type,'irrigator');
});

test('batch atomik berisi semua perubahan dan riwayat, teks bukan formula',()=>{const f=fixture(),p=request(f,[{field:'pic',value:'=1+1'},{field:'selesai_aset',value:5}]);assert.equal(f.ctx.save_(p).ok,true);assert.equal(f.calls.length,1);const r=f.calls[0].body.requests;assert.equal(r.length,5);assert.equal(r[0].updateCells.rows[0].values[0].userEnteredValue.stringValue,'=1+1');assert.equal(r[1].updateCells.rows[0].values[0].userEnteredValue.numberValue,5);assert.equal(r[4].appendCells.rows.length,2);});
test('tolak kolom rumus, input tidak valid, dan data berubah tanpa menulis',()=>{const f=fixture();let p=request(f,[{field:'target_aset',value:10}]);assert.equal(f.ctx.save_(p).err,'formula');p=request(f,[{field:'selesai_aset',value:100}]);assert.equal(f.ctx.save_(p).err,'input');p=request(f,[{field:'pic',value:'Baru'}]);f.raw['Central PG2'][1][3]='Diubah orang lain';assert.equal(f.ctx.save_(p).err,'konflik');assert.equal(f.calls.length,0);});
test('tanggal tidak valid dan perubahan ganda ditolak',()=>{const f=fixture();assert.equal(f.ctx.save_(request(f,[{field:'r_mulai',value:'2027-02-30'}])).err,'input');assert.equal(f.ctx.save_(request(f,[{field:'pic',value:'A'},{field:'pic',value:'B'}])).err,'input');assert.equal(f.calls.length,0);});
test('hasil POST dapat dibaca sekali lagi tanpa mengulangi batch; kesalahan dianggap tidak diketahui',()=>{const f=fixture(),p=request(f,[{field:'pic',value:'A'}]);f.ctx.doPost({postData:{contents:JSON.stringify(p)}});f.ctx.doPost({postData:{contents:JSON.stringify(p)}});assert.equal(f.calls.length,1);const output=f.ctx.doGet({parameter:{action:'result',id:p.id,callback:'cb'}});assert.match(output.text,/"ok":true/);const g=fixture();g.failBatch();const q=request(g,[{field:'pic',value:'B'}]);g.ctx.doPost({postData:{contents:JSON.stringify(q)}});assert.match(g.ctx.doGet({parameter:{action:'result',id:q.id}}).text,/unknown/);});
test('header berubah dan callback berbahaya ditolak',()=>{const f=fixture();f.raw.FM4[0][2]='LAIN';assert.throws(()=>f.ctx.readDashboard_(),/Header/);const out=f.ctx.doGet({parameter:{action:'dashboard',callback:'x);alert(1)//'}});assert.equal(out.mime,'json');assert.equal(JSON.parse(out.text).ok,false);});
test('mengosongkan nilai menggunakan field mask, dan menolak rumus metadata',()=>{const f=fixture(),p=request(f,[{field:'pic',value:''}]);assert.equal(f.ctx.save_(p).ok,true);const cell=f.calls[0].body.requests[0].updateCells.rows[0].values[0];assert.equal(Object.keys(cell).length,0);const g=fixture();g.formulas['Central PG2'][1][13]='=TODAY()';const q=request(g,[{field:'pic',value:'Baru'}]);assert.equal(g.ctx.save_(q).err,'formula');assert.equal(g.calls.length,0);});

test('layanan Sheets tidak tersedia dideteksi sebelum menulis',()=>{const f=fixture(),p=request(f,[{field:'pic',value:'Baru'}]);vm.runInContext('Sheets=undefined',f.ctx);const result=f.ctx.save_(p);assert.equal(result.err,'config');assert.match(result.pesan,/Belum ada perubahan yang dikirim/);assert.equal(f.calls.length,0);});


test('pembacaan rumus berkelompok identik dengan getFormulas, revisi dan validasi edit',()=>{
 const f=fixture();
 f.raw['Central PG2'][1][3]='=teks biasa';
 const original=f.ctx.readDashboard_();
 f.ctx.CacheService.getScriptCache().remove('dashboard:v1:'+f.ctx.digest_('test').slice(0,32)+':0');
 let calls=0;
 f.ctx.Sheets.Spreadsheets.get=(id,opts)=>{calls++;assert.equal(id,'test');assert.equal(opts.includeGridData,true);assert.equal(opts.ranges.length,3);return {sheets:['Central PG2','FM4','OP2'].map(name=>({properties:{title:name},data:[{startRow:1,rowData:f.formulas[name].slice(1).map(row=>({values:row.map(formula=>formula?{userEnteredValue:{formulaValue:formula}}:{})}))}]}))};};
 const batched=f.ctx.readDashboard_();assert.equal(calls,1);assert.equal(batched.meta.metodeRumus,'batch');assert.equal(original.meta.metodeRumus,'fallback');
 assert.equal(JSON.stringify(batched.activities),JSON.stringify(original.activities));assert.equal(JSON.stringify(batched.history),JSON.stringify(original.history));
 assert.equal(batched.activities[0].editable.includes('pic'),true);
 const p={id:'a'.repeat(32),bengkel:'Central PG2',no:1,revision:batched.activities[0].revision,pelapor:'Tim',changes:[{field:'pic',value:'Baru'}]};assert.equal(f.ctx.save_(p).ok,true);
});

test('cache dashboard mempercepat pembacaan berulang dan diinvalidasi setelah simpan',()=>{
 const f=fixture();
 const first=f.ctx.readDashboard_();assert.equal(first.meta.cache,'miss');
 const second=f.ctx.readDashboard_();assert.equal(second.meta.cache,'hit');assert.equal(second.meta.waktuBackendMs,0);assert.equal(second.meta.diambil,first.meta.diambil);assert.ok(second.meta.cacheHitAt);
 const p=request(f,[{field:'pic',value:'Baru'}]);assert.equal(f.ctx.save_(p).ok,true);
 const after=f.ctx.readDashboard_();assert.equal(after.meta.cache,'miss');
});

test('pembacaan rumus kembali ke cara lama jika API gagal atau data tidak lengkap',()=>{
 const f=fixture(), original=f.ctx.readDashboard_();
 f.ctx.Sheets.Spreadsheets.get=()=>{throw Error('simulated API unavailable')};
 assert.equal(JSON.stringify(f.ctx.readDashboard_().activities),JSON.stringify(original.activities));
 f.ctx.Sheets.Spreadsheets.get=()=>({sheets:[{properties:{title:'Central PG2'}}]});
 assert.equal(JSON.stringify(f.ctx.readDashboard_().activities),JSON.stringify(original.activities));
});
