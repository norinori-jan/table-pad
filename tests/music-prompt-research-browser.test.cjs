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
  await page.click('#mpr-nav [data-page="compare"]');
  await page.waitForSelector('#mpr-ob-save');
  assert.equal(await page.locator('#mpr-ob-save').isDisabled(),false);
  assert.equal(await page.locator('#mpr-content .panel h3').filter({hasText:'サービス別比較'}).count(),1);
  await page.fill('#mpr-ob-title','Twelve-bar take');
  await page.fill('#mpr-ob-id','suno-test-001');
  await page.fill('#mpr-ob-lyrics','Story-driven lyric observation');
  await page.fill('#mpr-ob-chorus','Rising unison chorus');
  await page.fill('#mpr-ob-chords','Am7 / D9 / G13');
  await page.fill('#mpr-ob-rhythm','Slow shuffle');
  await page.fill('#mpr-ob-instruments','Upright piano and muted trumpet');
  await page.fill('#mpr-ob-evaluation','Strong lyrical fit');
  await page.click('#mpr-ob-save');
  await page.waitForSelector('#mpr-content .panel h3:has-text("サービス別比較")');
  assert.equal(await page.locator('#mpr-content .panel h3').filter({hasText:'サービス別比較'}).count(),1);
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
