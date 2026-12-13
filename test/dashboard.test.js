'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Jalankan fungsi dashboard sebenarnya dengan DOM minimal, tanpa inisialisasi jaringan.
function dashboard() {
  const elements = new Map();
  const document = {querySelector(selector) {
    if (!elements.has(selector)) elements.set(selector, {innerHTML: '', textContent: ''});
    return elements.get(selector);
  }};
  const source = fs.readFileSync('pg2-redesign.js', 'utf8').replace(/\ninit\(\);\s*$/, '\n');
  const context = vm.createContext({document, console, URLSearchParams, Intl, Date, setTimeout, clearTimeout});
  vm.runInContext(source, context);
  return {run: code => vm.runInContext(code, context), elements};
}

test('progres kosong tidak dianggap nol dan nol tetap laporan', () => {
  const {run} = dashboard();
  assert.equal(run('isReported(null)'), false);
  assert.equal(run("isReported('')"), false);
  assert.equal(run('isReported(0)'), true);
  assert.equal(run('isReported(101)'), false);
  assert.equal(run("isReported('   ')"), false);
  assert.equal(run('isReported(false)'), false);
  assert.equal(run("isReported(' 0 ')"), true);
  assert.equal(run('avg([{progres_aktual: null}, {progres_aktual: 0}, {progres_aktual: 80}])'), 40);
  assert.equal(run('avg([{progres_aktual: null}])'), null);
});

test('milestone mensyaratkan seluruh tanggal dan status selesai', () => {
  const {run} = dashboard();
  assert.equal(run(`milestoneGroups([
    {item:'A',r_selesai:'2027-01-01',status:'Selesai'},
    {item:'A',r_selesai:'2027-02-01',status:'Berjalan'}
  ])[0].target`), '2027-02-01');
  assert.equal(run(`milestoneGroups([{item:'A',r_selesai:'2027-01-01',status:'Selesai'}, {item:'A',r_selesai:null,status:'Selesai'}])[0].target`), '');
  assert.equal(run(`milestoneGroups([{item:'A',status:'Selesai'}, {item:'A',status:'Berjalan'}])[0].achieved`), false);
});

test('riwayat menampilkan hingga 100 entri sesuai cakupan', () => {
  const {run, elements} = dashboard();
  run(`history = Array.from({length: 120}, (_, i) => ({shop: i % 2 ? 'FM4' : 'OP2', no:i+1, field:'status', before:'a', after:'b', time:''})); renderHistory();`);
  assert.equal((elements.get('#historyList').innerHTML.match(/class="history-row"/g) || []).length, 100);
  run("scope = 'FM4'; renderHistory();");
  assert.equal((elements.get('#historyList').innerHTML.match(/class="history-row"/g) || []).length, 60);
});

test('validasi kontrak backend dan duplikasi bengkel/nomor', () => {
  const {run} = dashboard();
  assert.doesNotThrow(() => run(`validateResponse({ok:true,meta:{versiData:1,backend:'pg2-2027-v1'},activities:[{bengkel:'FM4',no:1,deskripsi:'A'}],history:[]})`));
  assert.throws(() => run(`validateResponse({ok:true,meta:{versiData:7},activities:[],history:[]})`));
  assert.throws(() => run(`validateResponse({ok:true,meta:{versiData:1,backend:'pg2-2027-v1'},activities:[{bengkel:'FM4',no:1,deskripsi:'A'},{bengkel:'FM4',no:1,deskripsi:'B'}],history:[]})`));
});

test('versi app-shell konsisten dengan index', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const sw = fs.readFileSync('sw.js', 'utf8');
  const js = html.match(/pg2-redesign\.js\?v=\d+/)[0];
  const css = html.match(/pg2-redesign\.css\?v=\d+/)[0];
  assert.ok(sw.includes(js));
  assert.ok(sw.includes(css));
});

test('waktu riwayat kosong tidak berubah menjadi tanggal epoch', () => {
  const {run} = dashboard();
  assert.equal(run('formatTime(null)'), '—');
  assert.equal(run("formatTime('')"), '—');
  assert.notEqual(run("formatTime('2026-12-13T00:00:00Z')"), '—');
});

test('indikator kualitas hanya menandai kondisi yang dapat diperiksa', () => {
  const {run} = dashboard();
  assert.equal(run("qualityFlags({r_mulai:'2027-02-01',r_selesai:'2027-01-01'}).includes('plan')"), true);
  assert.equal(run("qualityFlags({r_mulai:'2027-02-01',r_selesai:null}).includes('plan')"), true);
  assert.equal(run("qualityFlags({r_mulai:'2027-01-01',r_selesai:'2027-02-01'}).includes('plan')"), false);
  assert.equal(run("qualityFlags({asset:{target:10,selesai:11}}).includes('asset')"), true);
  assert.equal(run("qualityFlags({asset:{target:10,selesai:0}}).includes('asset')"), false);
  assert.equal(run("qualityFlags({status:'Selesai',progres_aktual:50}).includes('status')"), true);
  assert.equal(run("qualityFlags({status:'Selesai',progres_aktual:null}).includes('status')"), false);
  assert.equal(run("qualityFlags({status:'Selesai',progres_aktual:100}).includes('status')"), false);
});

test('JSONP membedakan kesalahan, membersihkan callback dan tidak mengulang tulis', async () => {
  let tag; const win={};
  const doc={createElement(){return {remove(){this.removed=true;}}},head:{appendChild(t){tag=t;}}};
  const source=fs.readFileSync('pg2-redesign.js','utf8').replace(/const API_URL='[^']*';/,"const API_URL='https://script.google.com/example/exec';").replace(/\ninit\(\);\s*$/, '\n');
  const ctx=vm.createContext({document:doc,window:win,URLSearchParams,Date,Math,Intl,setTimeout,clearTimeout});
  vm.runInContext(source,ctx);
  let pending=vm.runInContext("jsonp({action:'dashboard'},100)",ctx);
  const first=new URL(tag.src); assert.ok(first.searchParams.has('_'));
  const callback=first.searchParams.get('callback');win[callback]({ok:true});
  assert.equal((await pending).ok,true);assert.equal(win[callback],undefined);assert.equal(tag.removed,true);
  pending=vm.runInContext("jsonp({action:'dashboard'},100)",ctx);tag.onerror();
  await assert.rejects(pending,/tidak dapat dimuat/);assert.equal(tag.removed,true);
  pending=vm.runInContext("jsonp({action:'dashboard'},100)",ctx);tag.onload();
  await assert.rejects(pending,/tanpa respons/);
  pending=vm.runInContext("jsonp({action:'result'},5)",ctx);
  assert.equal(new URL(tag.src).searchParams.has('_'),false);
  await assert.rejects(pending,/Waktu menunggu/);assert.equal(tag.removed,true);
});

test('backend baca saja tidak membuka editor', () => {
  const {run,elements}=dashboard();
  run("dataReady=true; editEnabled=false; activities=[{bengkel:'FM4',no:1}]; editActivity('FM4',1)");
  assert.equal(run('editing'),null);
  assert.match(elements.get('#toast').textContent,/hanya baca/i);
});

test('perubahan dikirim sekali tanpa kunci', async () => {
  const win={}, calls=[];
  const doc={createElement(){return {remove(){}}},head:{appendChild(){}}};
  const source=fs.readFileSync('pg2-redesign.js','utf8').replace(/const API_URL='[^']*';/,"const API_URL='https://script.google.com/example/exec';").replace(/\ninit\(\);\s*$/, '\n');
  const ctx=vm.createContext({document:doc,window:win,URLSearchParams,Date,Math,Intl,setTimeout,clearTimeout,AbortController,Uint8Array,crypto:{getRandomValues:a=>a.fill(42)},fetch:async(url,opts)=>{calls.push({url,opts});return {};}});
  vm.runInContext(source,ctx);
  vm.runInContext("jsonp=async (p)=>({ok:true,received:p})",ctx);
  const result=await vm.runInContext("postEdit({changes:[]})",ctx);
  assert.equal(result.ok,true);assert.equal(calls.length,1);assert.equal(calls[0].opts.method,'POST');assert.equal(Object.hasOwn(JSON.parse(calls[0].opts.body),'secret'),false);
});

test('edit tanpa kunci hanya aktif jika backend secara eksplisit mendukungnya',()=>{
  const {run}=dashboard();
  assert.equal(run("canEditFromMeta({editEnabled:true})"),false);
  assert.equal(run("canEditFromMeta({editEnabled:false,publicEdit:true})"),false);
  assert.equal(run("canEditFromMeta({editEnabled:true,publicEdit:true})"),true);
});
