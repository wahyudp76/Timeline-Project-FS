// Uji UI sintetis saja: semua permintaan Apps Script dicegat. Tidak ada akses produksi.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 if(!process.env.CHROMIUM_PATH||!process.env.AUDIT_BASE_URL)throw Error('Set CHROMIUM_PATH dan AUDIT_BASE_URL');
 const browser=await chromium.launch({args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH,headless:true});
 try {
  for(const size of [{width:1440,height:900},{width:390,height:844},{width:320,height:700}]){
   const context=await browser.newContext({viewport:size,serviceWorkers:'block'}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const fs=require('node:fs');
   const source=fs.readFileSync('pg2-redesign.js','utf8').replace(/const API_URL='[^']*';/,"const API_URL='https://script.google.com/test/exec';");
   assert.ok(source.includes("const API_URL='https://script.google.com/test/exec';"),'Uji wajib memakai endpoint tiruan');
   await page.route('**/pg2-redesign.js*',r=>r.fulfill({contentType:'application/javascript',body:source}));
   const editable=['jenis_aset','status','pic','r_mulai','r_selesai','selesai_aset','kendala','prioritas','keterangan'];
   const activities=['Central PG2','FM4','OP2'].map(bengkel=>({bengkel,no:1,item:'UNIT',deskripsi:'Aktivitas uji',pic:'Tim lama',r_mulai:'2026-12-01',r_selesai:'2027-01-01',a_mulai:null,a_selesai:null,status:'Berjalan',prioritas:'Tinggi',jenis_aset:'Engine',asset:{type:'engine',target:44,selesai:1,warning:''},progres_aktual:2.27,kendala:'Menunggu material',keterangan:'',revision:'a'.repeat(64),editable}));
   let writes=[],status='ok',allowEdit=false;
   await page.route('https://script.google.com/**',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(req.method()==='POST'){
      const body=req.postDataJSON();writes.push({url:req.url(),body});
      if(status==='ok'){const a=activities.find(x=>x.bengkel===body.bengkel);for(const c of body.changes){if(c.field==='selesai_aset')a.asset.selesai=c.value;else a[c.field]=c.value;}}
      return route.fulfill({status:200,body:''});
    }
    if(u.searchParams.get('action')==='result' && status==='unknown' || u.searchParams.get('action')==='dashboard' && status==='syncfail')return route.abort();
    const cb=u.searchParams.get('callback');const data=u.searchParams.get('action')==='result'?(['ok','mismatch'].includes(status)?{ok:true}:{ok:false,err:'konflik',pesan:'Data berubah'}):{ok:true,meta:{versiData:1,backend:'pg2-2027-v1',editEnabled:allowEdit,publicEdit:allowEdit,diambil:new Date().toISOString()},activities,history:[{bengkel:'FM4',no:1,kolom:'pic',sebelum:'A',sesudah:'B',pelapor:'uji',waktu:'2026-12-12T18:00:00Z'}]};
    return route.fulfill({contentType:'application/javascript',body:`${cb}(${JSON.stringify(data)});`});
   });
   await page.route('https://fonts.googleapis.com/**',r=>r.abort());
   await page.goto(process.env.AUDIT_BASE_URL,{waitUntil:'domcontentloaded'});await page.waitForSelector('#view-overview:not([hidden])');
   await page.locator('[data-view="activities"]:visible').first().click();assert.equal(await page.locator('.edit-button:visible').first().isDisabled(),true);
   allowEdit=true;await page.locator('#syncButton').click();await page.waitForFunction(()=>!document.querySelector('#toast').hidden && document.querySelector('#toast').textContent.includes('Sinkronisasi selesai'));assert.equal(await page.locator('#syncDialog').evaluate(el=>el.open),false);await page.waitForSelector('#toast',{state:'hidden',timeout:3000});await page.waitForFunction(()=>!document.querySelector('#view-activities .edit-button').disabled);
   status='syncfail';await page.locator('#syncButton').click();await page.waitForSelector('#syncDialog[open]');assert.match(await page.locator('#syncDialogTitle').innerText(),/Sinkronisasi gagal/);await page.locator('#syncDialogClose').click();status='ok';await page.locator('#syncButton').click();await page.waitForSelector('#view-activities:not([hidden])');
   for(const view of ['timeline','activities','insights','history','overview']){await page.locator(`[data-view="${view}"]:visible`).first().click();await page.waitForSelector(`#view-${view}:not([hidden])`);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth),true);}
   await page.locator('#followPic').fill('Tim lama');assert.match(await page.locator('#followupList').innerText(),/3 aktivitas/);await page.locator('#followPic').fill('tidak ada');assert.match(await page.locator('#followupList').innerText(),/Tidak ada aktivitas/);await page.locator('#followPic').clear();
   await page.locator('[data-view="insights"]:visible').first().click();assert.match(await page.locator('#comparisonList').innerText(),/Central PG2/);assert.match(await page.locator('#comparisonList').innerText(),/FM4/);
   await page.locator('[data-view="history"]:visible').first().click();await page.locator('#historyFrom').fill('2026-12-13');await page.locator('#historyTo').fill('2026-12-13');assert.match(await page.locator('#historyList').innerText(),/FM4/);await page.locator('#historySearch').fill('tidak ada');assert.match(await page.locator('#historyList').innerText(),/Tidak ada riwayat sesuai filter/);
   await page.locator('[data-scope="FM4"]:visible').first().click();await page.locator('[data-view="activities"]:visible').first().click();assert.equal(await page.locator('.edit-button:visible').first().getAttribute('data-edit'),'FM4');await page.locator('[data-scope="Global PG2"]:visible').first().click();await page.locator('.edit-button:visible').first().click();
   assert.match(await page.locator('#editGuidance').innerText(),/berisi rumus/);
   await page.locator('#edit-pic').fill('Tim baru');await page.locator('#edit-status').selectOption('Tertunda');await page.locator('#editForm button[type=submit]').click();
   await page.waitForSelector('#editDialog',{state:'hidden'});assert.equal(writes.length,1);assert.equal(writes[0].body.changes.length,2);assert.equal(Object.hasOwn(writes[0].body,'secret'),false);await page.waitForFunction(()=>!document.querySelector('#toast').hidden && document.querySelector('#toast').textContent.includes('berhasil disimpan'));assert.equal(await page.locator('#syncDialog').evaluate(el=>el.open),false);await page.waitForSelector('#toast',{state:'hidden',timeout:3000});
   status='mismatch';await page.locator('.edit-button:visible').first().click();await page.locator('#edit-pic').fill('Tim berbeda');await page.locator('#editForm button[type=submit]').click();await page.waitForSelector('#syncDialog[open]');assert.match(await page.locator('#syncDialogMessage').innerText(),/berbeda dari yang dikirim/);await page.locator('#syncDialogClose').click();
   status='unknown';await page.locator('.edit-button:visible').first().click();await page.locator('#edit-pic').fill('Tim tidak pasti');await page.locator('#editForm button[type=submit]').click();await page.waitForFunction(()=>document.querySelector('#editError').textContent.includes('belum diketahui'));assert.match(await page.locator('#editError').innerText(),/Jangan kirim ulang/);assert.equal(writes.length,3);
   assert.deepEqual(errors,[]);console.log(size.width,'UI dan POST simulasi OK');await context.close();
  }
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
