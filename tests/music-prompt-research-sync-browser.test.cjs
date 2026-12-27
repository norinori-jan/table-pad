'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {chromium}=require('playwright');

test('manual research sync UI uploads and restores the full envelope without auto-sync',async()=>{
 const server=spawn('python3',['-m','http.server','4178','--bind','127.0.0.1'],{stdio:'ignore'});
 let browser;
 let remote={revision:0,data:null};
 const requests=[];
 let forceConflict=false;
 try{
  await new Promise((resolve,reject)=>{
   const started=Date.now();
   const poll=async()=>{try{const r=await fetch('http://127.0.0.1:4178/');if(r.ok)return resolve();}catch(_){}
    if(Date.now()-started>15000)return reject(new Error('STATIC_SERVER_START_TIMEOUT'));setTimeout(poll,150);
   };poll();
  });
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const page=await browser.newPage();
  await page.route('https://worker.example/research-sync',async route=>{
   const request=route.request();
   requests.push({method:request.method(),headers:request.headers()});
   const cors={'Access-Control-Allow-Origin':'http://127.0.0.1:4178','Vary':'Origin'};
   if(request.method()==='OPTIONS'){
    return route.fulfill({status:204,headers:{
     'Access-Control-Allow-Origin':'http://127.0.0.1:4178',
     'Access-Control-Allow-Methods':'GET, PUT, OPTIONS',
     'Access-Control-Allow-Headers':'Authorization, Content-Type'
    }});
   }
   if(request.headers()['authorization']!=='Bearer smoke-test-token'){
    return route.fulfill({status:401,headers:cors,contentType:'application/json',body:JSON.stringify({error:'Unauthorized'})});
   }
   if(request.method()==='GET')return route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify(remote)});
   if(request.method()==='PUT'){
    const body=request.postDataJSON();
    if(forceConflict){forceConflict=false;remote={revision:remote.revision+1,data:remote.data};return route.fulfill({status:409,headers:cors,contentType:'application/json',body:JSON.stringify({error:'REVISION_CONFLICT',revision:remote.revision})});}
    if(body.expectedRevision!==remote.revision)return route.fulfill({status:409,headers:cors,contentType:'application/json',body:JSON.stringify({error:'REVISION_CONFLICT',revision:remote.revision})});
    remote={revision:remote.revision+1,data:body.data,updatedAt:new Date().toISOString()};
    return route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify({saved:true,revision:remote.revision,updatedAt:remote.updatedAt})});
   }
   return route.fulfill({status:405,headers:cors,contentType:'application/json',body:'{"error":"METHOD_NOT_ALLOWED"}'});
  });
  await page.goto('http://127.0.0.1:4178/',{waitUntil:'domcontentloaded'});
  await page.click('#tp-workspace-nav [data-workspace="music"]');
  await page.waitForSelector('#mpr-root');
  await page.click('#mpr-nav [data-page="sync"]');
  await page.waitForSelector('#mpr-sync-endpoint');
  await page.fill('#mpr-sync-endpoint','https://worker.example');
  await page.fill('#mpr-sync-token','smoke-test-token');
  await page.click('#mpr-sync-save');
  await page.evaluate(()=>{
   const model=window.MusicPromptResearchModel;
   const store=window.MusicPromptResearchStore.create();
   store.saveRecord(model.createRecord({title:'Sync smoke record',originalText:'Test prompt for cross-device sync.'}));
  });
  const pageErrors=[]; page.on('pageerror',error=>pageErrors.push(error.message));
  await page.click('#mpr-sync-check');
  await page.waitForTimeout(1000);
  const checkStatus=await page.locator('#mpr-sync-status').textContent();
  assert.match(checkStatus,/クラウド接続成功.*revision 0/,'Cloud check status: '+checkStatus+'; page errors: '+pageErrors.join(' | '));
  await page.click('#mpr-sync-upload');
  page.once('dialog',dialog=>dialog.accept());
  await page.waitForFunction(()=>document.querySelector('#mpr-sync-status').textContent.includes('revision 1'));
  assert.equal(remote.revision,1);
  assert.equal(remote.data.records.length,1);
  assert.equal(remote.data.records[0].title,'Sync smoke record');
  assert.ok(Array.isArray(remote.data.series));
  assert.ok(Array.isArray(remote.data.generationObservations));
  assert.ok(Array.isArray(remote.data.analysisCandidates));
  await page.evaluate(()=>window.MusicPromptResearchStore.create().deleteRecord(JSON.parse(localStorage.getItem('tp_music_prompt_research_v1')).records[0].recordId));
  assert.equal(await page.evaluate(()=>window.MusicPromptResearchStore.create().list().length),0);
  page.once('dialog',dialog=>dialog.accept());
  await page.click('#mpr-sync-download');
  await page.waitForFunction(()=>document.querySelector('#mpr-sync-status').textContent.includes('クラウドから復元しました'));
  assert.equal(await page.evaluate(()=>window.MusicPromptResearchStore.create().list()[0].title),'Sync smoke record');
  assert.equal(await page.evaluate(()=>!!localStorage.getItem('tp_music_prompt_research_pre_sync_backup_v1')),true);
  assert.ok(requests.some(item=>item.method==='PUT'));
  assert.ok(requests.some(item=>item.method==='GET'));
  assert.ok(requests.every(item=>item.headers.authorization==='Bearer smoke-test-token'));
  assert.equal(await page.locator('#mpr-nav [data-page="sync"]').getAttribute('aria-current'),'true');

  // Stale update simulation: server advances after client's GET; client must not overwrite.
  const localBeforeConflict=await page.evaluate(()=>localStorage.getItem('tp_music_prompt_research_v1'));
  forceConflict=true;
  page.once('dialog',dialog=>dialog.accept());
  await page.click('#mpr-sync-upload');
  await page.waitForFunction(()=>document.querySelector('#mpr-sync-status').textContent.includes('競合を検出しました'));
  assert.equal(await page.evaluate(()=>localStorage.getItem('tp_music_prompt_research_v1')),localBeforeConflict);
  assert.equal(remote.data.records[0].title,'Sync smoke record');
 }finally{
  if(browser)await browser.close();
  server.kill('SIGTERM');
 }
});
