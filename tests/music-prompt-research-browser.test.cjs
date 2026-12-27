'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {chromium}=require('playwright');

test('music research workspace, unresolved resolution, design mapping and comparison render in Chromium',async()=>{
 const server=spawn('python3',['-m','http.server','4173','--bind','127.0.0.1'],{stdio:'ignore'});
 let browser;
 try{
  await new Promise((resolve,reject)=>{
   const started=Date.now();
   const poll=async()=>{try{const r=await fetch('http://127.0.0.1:4173/');if(r.ok)return resolve();}catch(_){}
    if(Date.now()-started>15000)return reject(new Error('STATIC_SERVER_START_TIMEOUT'));setTimeout(poll,150);
   };poll();
  });
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:4173/',{waitUntil:'domcontentloaded'});
  await page.evaluate(async()=>{if(!('serviceWorker'in navigator))throw new Error('SERVICE_WORKER_UNAVAILABLE');await navigator.serviceWorker.ready;});
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForSelector('#tp-workspace-nav [data-workspace="music"]');

  // Table-only panels must stay inside the table workspace during every workspace switch.
  await page.click('#views [data-v="r"]');
  assert.equal(await page.locator('#rv').isVisible(),true);
  assert.equal(await page.locator('#rv').evaluate(el=>el.parentElement.id),'tp-workspace-table');
  await page.click('#tp-workspace-nav [data-workspace="music"]');
  assert.equal(await page.locator('#rv').isVisible(),false);
  await page.click('#tp-workspace-nav [data-workspace="table"]');
  assert.equal(await page.locator('#rv').isVisible(),true);

  await page.click('#views [data-v="s"]');
  await page.waitForSelector('#jqa');
  assert.equal(await page.locator('#jqa').evaluate(el=>el.parentElement.id),'sv');
  assert.equal(await page.locator('#jqa').isVisible(),true);
  await page.click('#views [data-v="t"]');
  assert.equal(await page.locator('#jqa').isVisible(),false);
  await page.click('#views [data-v="s"]');
  assert.equal(await page.locator('#jqa').isVisible(),true);

  await page.click('#views [data-v="t"]');
  await page.evaluate(()=>{
   document.querySelector('#tsl').open=true;
   document.querySelector('#slBan').hidden=false;
  });
  for(const id of ['#tsl','#slBan']){
   assert.equal(await page.locator(id).evaluate(el=>el.parentElement.id),'tp-workspace-table');
   assert.equal(await page.locator(id).isVisible(),true);
  }
  await page.click('#tp-workspace-nav [data-workspace="music"]');
  assert.equal(await page.locator('#tsl').isVisible(),false);
  assert.equal(await page.locator('#slBan').isVisible(),false);
  await page.click('#tp-workspace-nav [data-workspace="table"]');
  assert.equal(await page.locator('#tsl').isVisible(),true);
  assert.equal(await page.locator('#slBan').isVisible(),true);
  await page.click('#tp-workspace-nav [data-workspace="music"]');
  await page.waitForSelector('#mpr-root');
  await page.click('#mpr-new');
  await page.fill('#mpr-title','Browser validation blues');
  await page.fill('#mpr-text','Instrumental 12-bar blues. Repeat scope is undecided.');
  await page.click('#mpr-save');
  await page.waitForSelector('#mpr-add-fact');
  await page.selectOption('#mpr-category','unresolved');
  await page.fill('#mpr-field','design.timeline.repeatPolicy');
  await page.fill('#mpr-question','Repeat which scope?');
  await page.fill('#mpr-options','bar-12-only\nwhole-12-bars');
  await page.click('#mpr-add-fact');
  await page.waitForSelector('[data-resolve-question]');
  await page.selectOption('[data-question-answer]', 'whole-12-bars');
  await page.click('[data-resolve-question]');
  await page.waitForFunction(()=>{
   const raw=localStorage.getItem('tp_music_prompt_research_v1');if(!raw)return false;
   const r=JSON.parse(raw).records[0];
   return r.unresolved[0]&&r.unresolved[0].status==='resolved'&&r.design.timeline.repeatPolicy&&r.design.timeline.repeatPolicy.value==='whole-12-bars';
  });
  await page.route('https://worker.example/analyze', route => route.fulfill({
   status:200,contentType:'application/json',
   body:JSON.stringify({summary:'Mock analysis',facts:[{id:'candidate_genre_1',category:'interpretation',field:'design.basic.genre',value:'folk',confidence:'high'}]})
  }));
  await page.click('#mpr-nav [data-page="ai"]');
  await page.waitForSelector('#mpr-ai-run');
  assert.equal(await page.locator('#mpr-nav [data-page="ai"]').getAttribute('aria-current'),'true');
  assert.equal(await page.locator('#mpr-content .panel h3').filter({hasText:'AI解析接続'}).count(),1);
  // This test stubs the generic HTTPS endpoint, not the Cloudflare Worker proxy.
  await page.selectOption('#mpr-ai-transport','generic');
  await page.fill('#mpr-ai-url','https://worker.example/analyze');
  await page.fill('#mpr-ai-token','ephemeral-test-token');
  await page.click('#mpr-ai-run');
  await page.waitForSelector('[data-approve="0"]');
  const candidateBefore=await page.evaluate(()=>JSON.parse(localStorage.getItem('tp_music_prompt_research_v1')));
  assert.equal(candidateBefore.analysisCandidates.length,1);
  assert.equal(candidateBefore.analysisCandidates[0].facts[0].category,'interpretation');
  await page.click('[data-approve="0"]');
  page.once('dialog',dialog=>dialog.accept());
  await page.waitForFunction(()=>{
   const data=JSON.parse(localStorage.getItem('tp_music_prompt_research_v1'));
   const candidate=data.analysisCandidates[0],record=data.records[0];
   return candidate.approvedFacts&&candidate.approvedFacts.length===1&&record.facts.some(f=>f.id===candidate.approvedFacts[0].factId&&f.status==='needs_review');
  });
  const accepted=await page.evaluate(()=>JSON.parse(localStorage.getItem('tp_music_prompt_research_v1')));
  assert.notEqual(accepted.analysisCandidates[0].approvedFacts[0].candidateFactId,accepted.analysisCandidates[0].approvedFacts[0].factId);
  assert.equal(await page.locator('[data-approve="0"]').count(),0);
  await page.click('#tp-workspace-nav [data-workspace="table"]');
  await page.click('#tp-workspace-nav [data-workspace="music"]');
  await page.waitForSelector('#mpr-ai-run');
  await page.click('#mpr-nav [data-page="ai"]');
  assert.equal(await page.locator('#mpr-ai-token').inputValue(),'ephemeral-test-token');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tp_music_prompt_research_ai_connection_v1')).token),'ephemeral-test-token');

  assert.equal(await page.locator('#mpr-nav [data-page="ai"]').getAttribute('aria-current'),'true');
  await page.click('#mpr-nav [data-page="review"]');
  assert.equal(await page.locator('#mpr-nav [data-page="review"]').getAttribute('aria-current'),'true');
  await page.click('#mpr-nav [data-page="compare"]');
  await page.waitForSelector('#mpr-ob-save');
  assert.equal(await page.locator('#mpr-ob-save').isDisabled(),false);
  assert.equal(await page.locator('#mpr-content .panel h3').filter({hasText:'生成結果の比較'}).count(),1);
  await page.fill('#mpr-ob-title','Twelve-bar take');
  await page.fill('#mpr-ob-id','suno-test-001');
  await page.fill('#mpr-ob-lyrics','Story-driven lyric observation');
  await page.fill('#mpr-ob-chorus','Rising unison chorus');
  await page.fill('#mpr-ob-chords','Am7 / D9 / G13');
  await page.fill('#mpr-ob-rhythm','Slow shuffle');
  await page.fill('#mpr-ob-instruments','Upright piano and muted trumpet');
  await page.fill('#mpr-ob-evaluation','Strong lyrical fit');
  await page.click('#mpr-ob-save');
  await page.waitForSelector('#mpr-content .panel h3:has-text("生成結果の比較")');
  assert.equal(await page.locator('#mpr-content .panel h3').filter({hasText:'生成結果の比較'}).count(),1);
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('tp_music_prompt_research_v1')));
  assert.equal(saved.generationObservations.length,1);
  assert.equal(saved.generationObservations[0].observationSchemaVersion,'music-prompt-observation-v1');
  assert.equal(saved.generationObservations[0].chordsObservation,'Am7 / D9 / G13');
  assert.equal(saved.generationObservations[0].chorusObservation,'Rising unison chorus');
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>!!navigator.serviceWorker&&!!navigator.serviceWorker.controller,{timeout:15000});
  await page.setViewportSize({width:390,height:844});
  await page.click('#tp-workspace-nav [data-workspace="music"]');
  await page.waitForSelector('#mpr-root');
  assert.equal(await page.locator('#mpr-count').innerText(),'1件');
  const persisted=await page.evaluate(()=>JSON.parse(localStorage.getItem('tp_music_prompt_research_v1')));
  assert.equal(persisted.records[0].unresolved[0].status,'resolved');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  await page.click('#mpr-nav [data-page="compare"]');
  assert.equal(await page.locator('#mpr-content').getByText('Am7 / D9 / G13').count(),1);
  assert.equal(await page.locator('#mpr-content').getByText('Rising unison chorus').count(),1);
 }finally{
  if(browser)await browser.close();
  server.kill('SIGTERM');
 }
});

test('corrupt tp_tables_v1 is preserved and all table writes are blocked',async()=>{
 const server=spawn('python3',['-m','http.server','4174','--bind','127.0.0.1'],{stdio:'ignore'});
 let browser;
 const raw='{"broken":';
 try{
  await new Promise((resolve,reject)=>{
   const started=Date.now();
   const poll=async()=>{try{const r=await fetch('http://127.0.0.1:4174/');if(r.ok)return resolve();}catch(_){}
    if(Date.now()-started>15000)return reject(new Error('STATIC_SERVER_START_TIMEOUT'));setTimeout(poll,150);
   };poll();
  });
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:4174/',{waitUntil:'domcontentloaded'});
  await page.evaluate(value=>localStorage.setItem('tp_tables_v1',value),raw);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForSelector('#tp-storage-integrity-warning');
  assert.equal(await page.locator('#tp-storage-integrity-warning').getAttribute('role'),'alert');
  await page.click('#bNew');
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(()=>localStorage.getItem('tp_tables_v1')),raw);
  assert.equal(await page.locator('#tp-storage-integrity-warning').isVisible(),true);
 }finally{
  if(browser)await browser.close();
  server.kill('SIGTERM');
 }
});

test('table backup import rejects invalid shapes and preserves existing rows on storage failure',async()=>{
 const server=spawn('python3',['-m','http.server','4177','--bind','127.0.0.1'],{stdio:'ignore'});
 let browser;
 try{
  await new Promise((resolve,reject)=>{
   const started=Date.now();
   const poll=async()=>{try{const r=await fetch('http://127.0.0.1:4177/');if(r.ok)return resolve();}catch(_){}
    if(Date.now()-started>15000)return reject(new Error('STATIC_SERVER_START_TIMEOUT'));setTimeout(poll,150);
   };poll();
  });
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:4177/',{waitUntil:'domcontentloaded'});
  await page.click('#bNew');
  await page.locator('#tb input[data-r="0"][data-c="0"]').fill('preserve-me');
  const before=await page.evaluate(()=>localStorage.getItem('tp_tables_v1'));
  await page.click('#bIO');
  await page.locator('#dta').fill(JSON.stringify([{id:'bad',title:'bad',d:[['ok'],null]}]));
  await page.click('#dok');
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(()=>localStorage.getItem('tp_tables_v1')),before);
  await page.click('#bIO');
  await page.locator('#dta').fill(JSON.stringify([{id:'valid',title:'valid',d:[['ok']]}]));
  await page.evaluate(()=>{
   const original=Storage.prototype.setItem;
   Storage.prototype.setItem=function(key,value){
    if(key==='tp_tables_v1')throw new DOMException('quota','QuotaExceededError');
    return original.call(this,key,value);
   };
  });
  await page.click('#dok');
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(()=>localStorage.getItem('tp_tables_v1')),before);
  assert.equal(await page.locator('#tb input[data-r="0"][data-c="0"]').inputValue(),'preserve-me');
 }finally{
  if(browser)await browser.close();
  server.kill('SIGTERM');
 }
});

test('corrupt music research storage shows recovery warning and preserves original JSON',async()=>{
 const server=spawn('python3',['-m','http.server','4175','--bind','127.0.0.1'],{stdio:'ignore'});
 let browser;
 const raw='{"storageVersion":1,"records":';
 try{
  await new Promise((resolve,reject)=>{
   const started=Date.now();
   const poll=async()=>{try{const r=await fetch('http://127.0.0.1:4175/');if(r.ok)return resolve();}catch(_){}
    if(Date.now()-started>15000)return reject(new Error('STATIC_SERVER_START_TIMEOUT'));setTimeout(poll,150);
   };poll();
  });
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:4175/',{waitUntil:'domcontentloaded'});
  await page.evaluate(async()=>{
   if(!('serviceWorker'in navigator))throw new Error('SERVICE_WORKER_UNAVAILABLE');
   const registration=await navigator.serviceWorker.ready;
   if(!registration.active)throw new Error('SERVICE_WORKER_NOT_ACTIVE');
  });
  await page.evaluate(value=>localStorage.setItem('tp_music_prompt_research_v1',value),raw);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForSelector('#tp-workspace-nav [data-workspace="music"]',{state:'attached',timeout:10000});
  await page.click('#tp-workspace-nav [data-workspace="music"]');
  await page.waitForSelector('#mpr-storage-integrity-error',{timeout:10000});
  assert.equal(await page.locator('#mpr-storage-integrity-error').getAttribute('role'),'alert');
  assert.equal(await page.locator('#mpr-storage-integrity-error textarea').inputValue(),raw);
  assert.equal(await page.evaluate(()=>localStorage.getItem('tp_music_prompt_research_v1')),raw);
 }finally{
  if(browser)await browser.close();
  server.kill('SIGTERM');
 }
});

test('table storage rejects malformed rows and duplicate IDs without overwriting source',async()=>{
 const server=spawn('python3',['-m','http.server','4176','--bind','127.0.0.1'],{stdio:'ignore'});
 let browser;
 const raw=JSON.stringify([{id:'same',title:'bad',d:[['ok'],null]},{id:'same',title:'duplicate',d:[['x']]}]);
 try{
  await new Promise((resolve,reject)=>{
   const started=Date.now();
   const poll=async()=>{try{const r=await fetch('http://127.0.0.1:4176/');if(r.ok)return resolve();}catch(_){}
    if(Date.now()-started>15000)return reject(new Error('STATIC_SERVER_START_TIMEOUT'));setTimeout(poll,150);
   };poll();
  });
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:4176/',{waitUntil:'domcontentloaded'});
  await page.evaluate(value=>localStorage.setItem('tp_tables_v1',value),raw);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForSelector('#tp-storage-integrity-warning');
  await page.click('#bNew');
  assert.equal(await page.evaluate(()=>localStorage.getItem('tp_tables_v1')),raw);
 }finally{
  if(browser)await browser.close();
  server.kill('SIGTERM');
 }
});


test('music research JSON export/import round-trips records and generation observations in Chromium',async()=>{
 const server=spawn('python3',['-m','http.server','4178','--bind','127.0.0.1'],{stdio:'ignore'});
 let browser;
 try{
  await new Promise((resolve,reject)=>{
   const started=Date.now();
   const poll=async()=>{try{const r=await fetch('http://127.0.0.1:4178/');if(r.ok)return resolve();}catch(_){}
    if(Date.now()-started>15000)return reject(new Error('STATIC_SERVER_START_TIMEOUT'));setTimeout(poll,150);
   };poll();
  });
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.goto('http://127.0.0.1:4178/',{waitUntil:'domcontentloaded'});
  await page.evaluate(async()=>{
   if(!('serviceWorker'in navigator))throw new Error('SERVICE_WORKER_UNAVAILABLE');
   await navigator.serviceWorker.ready;
  });
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForSelector('#tp-workspace-nav [data-workspace="music"]',{timeout:15000});
  await page.click('#tp-workspace-nav [data-workspace="music"]');
  await page.locator('#mpr-root').waitFor({state:'visible'});
  await page.click('#mpr-new');
  await page.fill('#mpr-title','JSON roundtrip blues');
  await page.fill('#mpr-text','A slow instrumental blues.');
  await page.click('#mpr-save');
  await page.click('#mpr-nav [data-page="compare"]');
  await page.fill('#mpr-ob-title','Roundtrip take');
  await page.fill('#mpr-ob-id','roundtrip-001');
  await page.fill('#mpr-ob-lyrics','No lyrics; instrumental.');
  await page.fill('#mpr-ob-chords','Am7 / D9');
  await page.click('#mpr-ob-save');
  const exported=await page.evaluate(()=>window.MusicPromptResearchStore.create().exportJSON());
  const snapshot=JSON.parse(exported);
  assert.equal(snapshot.records.length,1);
  assert.equal(snapshot.generationObservations.length,1);
  await page.evaluate(()=>localStorage.removeItem('tp_music_prompt_research_v1'));
  page.once('dialog',dialog=>dialog.accept());
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.click('#mpr-import')]);
  await chooser.setFiles({name:'music-research-backup.json',mimeType:'application/json',buffer:Buffer.from(exported,'utf8')});
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('tp_music_prompt_research_v1')||'{}').generationObservations?.length===1);
  await page.waitForSelector('#mpr-compare-results');
  assert.equal(await page.locator('#mpr-count').innerText(),'1件');
  assert.equal(await page.locator('#mpr-compare-results').getByText('Roundtrip take').count(),1);
  assert.equal(await page.locator('#mpr-compare-results').getByText('Am7 / D9').count(),1);
  const restored=await page.evaluate(()=>window.MusicPromptResearchStore.create().exportJSON());
  const restoredSnapshot=JSON.parse(restored);
  assert.deepEqual(restoredSnapshot.records,snapshot.records);
  assert.deepEqual(restoredSnapshot.generationObservations,snapshot.generationObservations);
  await page.selectOption('#mpr-compare-service','Suno');
  assert.equal(await page.locator('#mpr-compare-results').getByText('Roundtrip take').count(),1);
  await page.selectOption('#mpr-compare-service','Gemini');
  assert.equal(await page.locator('#mpr-compare-results').getByText('条件に一致する観察記録はありません。').count(),1);
 }finally{
  if(browser)await browser.close();
  server.kill('SIGTERM');
 }
});


test('iterative generation commands, separate track/source evaluations, URL and JSON round-trip persist and compare',async()=>{
 const server=spawn('python3',['-m','http.server','4179','--bind','127.0.0.1'],{stdio:'ignore'});
 let browser;
 try{
  await new Promise((resolve,reject)=>{
   const started=Date.now();
   const poll=async()=>{try{const r=await fetch('http://127.0.0.1:4179/');if(r.ok)return resolve();}catch(_){}
    if(Date.now()-started>15000)return reject(new Error('STATIC_SERVER_START_TIMEOUT'));setTimeout(poll,150);
   };poll();
  });
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const pageErrors=[];page.on('pageerror',e=>pageErrors.push(e.message));
  await page.goto('http://127.0.0.1:4179/',{waitUntil:'domcontentloaded'});
  await page.evaluate(async()=>{if(!('serviceWorker'in navigator))throw new Error('SERVICE_WORKER_UNAVAILABLE');await navigator.serviceWorker.ready;});
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForSelector('#tp-workspace-nav [data-workspace="music"]',{timeout:15000});
  await page.click('#tp-workspace-nav [data-workspace="music"]');
  await page.waitForSelector('#mpr-root');
  await page.click('#mpr-new');
  await page.fill('#mpr-title','Three Notifications iterative test');
  await page.fill('#mpr-text','Felt piano, four-note motif, subtle ambient pulse.');
  await page.click('#mpr-save');
  await page.click('#mpr-nav [data-page="compare"]');

  await page.selectOption('#mpr-ob-service','Suno');
  await page.fill('#mpr-ob-title','Three notifications baseline');
  await page.fill('#mpr-ob-url','https://suno.com/s/aUuq5dKBNhvSlMAi');
  await page.selectOption('#mpr-ob-stage','baseline');
  await page.fill('#mpr-ob-finished-evaluation','静かな導入から自然に盛り上がる。');
  await page.fill('#mpr-ob-source-evaluation','ピアノ主題の素材として利用を検討。');
  await page.click('#mpr-ob-save');
  let data=await page.evaluate(()=>JSON.parse(localStorage.getItem('tp_music_prompt_research_v1')));
  assert.equal(data.generationObservations.length,1);
  const baselineId=data.generationObservations[0].observationId;

  await page.selectOption('#mpr-ob-service','Suno');
  await page.fill('#mpr-ob-title','Three notifications with more bass');
  await page.fill('#mpr-ob-url','https://suno.com/s/aUuq5dKBNhvSlMAi');
  await page.selectOption('#mpr-ob-stage','iteration');
  await page.fill('#mpr-ob-parent',baselineId);
  await page.fill('#mpr-ob-command','Add more bass');
  await page.selectOption('#mpr-ob-command-target','bass');
  await page.fill('#mpr-ob-change','低音が増し、全体の重厚感が上がった。');
  await page.fill('#mpr-ob-finished-evaluation','完成曲としては基準版より緊張感が強い。');
  await page.fill('#mpr-ob-source-evaluation','低音パートを素材として再利用できるか確認したい。');
  await page.selectOption('#mpr-ob-separation','partial');
  await page.fill('#mpr-ob-parts','ピアノと低音は識別できた。弦は未確認。');
  await page.click('#mpr-ob-save');

  data=await page.evaluate(()=>JSON.parse(localStorage.getItem('tp_music_prompt_research_v1')));
  assert.equal(data.generationObservations.length,2);
  const iteration=data.generationObservations.find(x=>x.experimentStage==='iteration');
  assert.ok(iteration);
  assert.equal(iteration.parentObservationId,baselineId);
  assert.equal(iteration.promptCommand,'Add more bass');
  assert.equal(iteration.commandTarget,'bass');
  assert.equal(iteration.generationUrl,'https://suno.com/s/aUuq5dKBNhvSlMAi');
  assert.equal(iteration.finishedTrackEvaluation,'完成曲としては基準版より緊張感が強い。');
  assert.equal(iteration.sourceMaterialEvaluation,'低音パートを素材として再利用できるか確認したい。');
  assert.equal(iteration.separationStatus,'partial');
  assert.equal(iteration.separatedPartsObservation,'ピアノと低音は識別できた。弦は未確認。');

  await page.locator('#mpr-compare-results').getByText('Add more bass').waitFor();
  await page.locator('#mpr-compare-results').getByText('完成曲としては基準版より緊張感が強い。').waitFor();
  await page.locator('#mpr-compare-results').getByText('低音パートを素材として再利用できるか確認したい。').waitFor();
  await page.locator('#mpr-compare-results').getByText('ピアノと低音は識別できた。弦は未確認。').waitFor();

  const exported=await page.evaluate(()=>window.MusicPromptResearchStore.create().exportJSON());
  const backup=JSON.parse(exported);
  assert.equal(backup.generationObservations.length,2);
  await page.evaluate(()=>localStorage.removeItem('tp_music_prompt_research_v1'));
  page.once('dialog',dialog=>dialog.accept());
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.click('#mpr-import')]);
  await chooser.setFiles({name:'iterative-music-research.json',mimeType:'application/json',buffer:Buffer.from(exported,'utf8')});
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('tp_music_prompt_research_v1')||'{}').generationObservations?.length===2);
  const restored=await page.evaluate(()=>window.MusicPromptResearchStore.create().exportJSON());
  assert.deepEqual(JSON.parse(restored).generationObservations,backup.generationObservations);
  await page.locator('#mpr-compare-results').getByText('Add more bass').waitFor();
  await page.reload({waitUntil:'domcontentloaded'});
  await page.evaluate(async()=>{if(navigator.serviceWorker)await navigator.serviceWorker.ready;});
  await page.waitForSelector('#tp-workspace-nav [data-workspace="music"]',{timeout:15000});
  await page.click('#tp-workspace-nav [data-workspace="music"]');
  await page.waitForSelector('#mpr-root');
  await page.click('#mpr-nav [data-page="compare"]');
  await page.locator('#mpr-compare-results').getByText('Add more bass').waitFor();
  const afterReload=await page.evaluate(()=>JSON.parse(localStorage.getItem('tp_music_prompt_research_v1')));
  assert.equal(afterReload.generationObservations.length,2);
  assert.deepEqual(pageErrors,[]);
 }finally{
  if(browser)await browser.close();
  server.kill('SIGTERM');
 }
});


test('JSON export uses unique timestamped filenames and offers iOS file sharing when supported',async()=>{
 const server=spawn('python3',['-m','http.server','4180','--bind','127.0.0.1'],{stdio:'ignore'});
 let browser;
 try{
  await new Promise((resolve,reject)=>{
   const started=Date.now();
   const poll=async()=>{try{const r=await fetch('http://127.0.0.1:4180/');if(r.ok)return resolve();}catch(_){} 
    if(Date.now()-started>15000)return reject(new Error('STATIC_SERVER_START_TIMEOUT'));setTimeout(poll,150);
   };poll();
  });
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.goto('http://127.0.0.1:4180/',{waitUntil:'domcontentloaded'});
  await page.evaluate(async()=>{if(navigator.serviceWorker)await navigator.serviceWorker.ready;});
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForSelector('#tp-workspace-nav [data-workspace="music"]',{timeout:15000});
  await page.click('#tp-workspace-nav [data-workspace="music"]');
  await page.waitForSelector('#mpr-root');
  await page.click('#mpr-new');
  await page.fill('#mpr-title','Export filename test');
  await page.fill('#mpr-text','A test prompt for JSON export.');
  await page.click('#mpr-save');

  await page.evaluate(()=>{
   window.__sharedFiles=[];
   Object.defineProperty(navigator,'canShare',{configurable:true,value:({files})=>Array.isArray(files)&&files.length===1});
   Object.defineProperty(navigator,'share',{configurable:true,value:async({files})=>{
    window.__sharedFiles.push({name:files[0].name,type:files[0].type,contentPromise:files[0].text()});
   }});
  });
  await page.click('#mpr-nav [data-page="compare"]');
  await page.click('#mpr-all-export');
  await page.waitForFunction(()=>window.__sharedFiles.length===1);
  const full=await page.evaluate(async()=>({...window.__sharedFiles[0],content:await window.__sharedFiles[0].contentPromise}));
  assert.match(full.name,/^music-prompt-research-backup-\d{8}-\d{6}-\d{3}\.json$/);
  assert.equal(full.type,'application/json');
  assert.equal(JSON.parse(full.content).records.length,1);

  await page.click('#mpr-nav [data-page="library"]');
  await page.waitForSelector('[data-export]');
  await page.evaluate(()=>{
   Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>false});
   Object.defineProperty(navigator,'share',{configurable:true,value:undefined});
  });
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('[data-export]').first().click()]);
  assert.match(download.suggestedFilename(),/^Export-filename-test-.*-\d{8}-\d{6}-\d{3}\.json$/);
 }finally{
  if(browser)await browser.close();
  server.kill('SIGTERM');
 }
});
