(function(){
'use strict';
function boot(){
 if(!window.MusicPromptResearchAnalysis||!window.MusicPromptResearchAI||!window.MusicPromptResearchStore)return;
 const root=document.getElementById('mpr-root');if(!root)return;
 const nav=root.querySelector('#mpr-nav');if(!nav||nav.querySelector('[data-page="ai"]'))return;
 const b=document.createElement('button');b.type='button';b.dataset.page='ai';b.textContent='AI解析';b.setAttribute('aria-current','false');nav.appendChild(b);
 const content=root.querySelector('#mpr-content');
 const Model=window.MusicPromptResearchModel, Analysis=window.MusicPromptResearchAnalysis;
 let candidates=[];
 const CONNECTION_KEY='tp_music_prompt_research_ai_connection_v1';
 const DEFAULT_WORKER_ENDPOINT='https://speak-native.arielfortuneoffice.workers.dev';
 let connection={transport:'cloudflare-worker',provider:'gemini',endpoint:DEFAULT_WORKER_ENDPOINT,token:''};
 try{const saved=JSON.parse(localStorage.getItem(CONNECTION_KEY)||'null');if(saved&&typeof saved==='object'){connection.transport=saved.transport==='cloudflare-worker'?'cloudflare-worker':'generic';connection.provider=['gemini','claude','openai'].includes(saved.provider)?saved.provider:'gemini';connection.endpoint=typeof saved.endpoint==='string'&&saved.endpoint.trim()?saved.endpoint:DEFAULT_WORKER_ENDPOINT;connection.token=typeof saved.token==='string'?saved.token:'';if(!saved.endpoint||!String(saved.endpoint).trim())connection.transport='cloudflare-worker';}}catch(_){}
 function persistConnection(){try{localStorage.setItem(CONNECTION_KEY,JSON.stringify(connection));}catch(_){}}
 function selected(){const id=window.__mprSelectedId;return id?window.MusicPromptResearchStore.create().get(id):null;}
 function store(){return window.MusicPromptResearchStore.create();}
 function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
 function rememberInputs(){
  const mode=content.querySelector('#mpr-ai-transport'),provider=content.querySelector('#mpr-ai-provider'),url=content.querySelector('#mpr-ai-url'),token=content.querySelector('#mpr-ai-token');
  if(mode)connection.transport=mode.value;
  if(provider)connection.provider=provider.value;
  if(url)connection.endpoint=url.value;
  if(token)connection.token=token.value;
  persistConnection();
 }
 function render(){
  const r=selected();
  if(r)candidates=store().listCandidates(r.recordId).filter(c=>c.status!=='rejected').concat(candidates.filter(c=>c.recordId===r.recordId&&!store().listCandidates(r.recordId).some(x=>x.candidateId===c.candidateId)));
  if(!r){content.innerHTML='<div class="panel">研究レコードを選択してからAI解析を実行してください。</div>';return;}
  content.innerHTML='<div class="panel"><h3>AI解析接続</h3><p class="muted">接続方式・エンドポイント・APP_TOKENはこの端末のブラウザー内（localStorage）に保存し、再読み込み後も保持します。共有端末では保存しないでください。GitHubや研究データには含めません。Cloudflare Workerを使う場合は speak-native のWorker URLを指定します。Worker URLは初期設定済みです。初回だけWorkerのAPP_TOKENを入力すると、このブラウザーに保存され次回から再入力は不要です。Workerのデプロイは確認済みですが、AI APIキーを含む実解析の疎通は別途確認が必要です。</p><label>接続方式</label><select id="mpr-ai-transport"><option value="generic">汎用HTTPS API（既存方式）</option><option value="cloudflare-worker">speak-native Cloudflare Worker</option></select><label>AIプロバイダー（Worker接続時）</label><select id="mpr-ai-provider"><option value="gemini">Gemini</option><option value="claude">Claude</option><option value="openai">OpenAI</option></select><label>API / WorkerのベースURL</label><input id="mpr-ai-url" type="url" placeholder="https://speak-native.arielfortuneoffice.workers.dev"><label id="mpr-ai-token-label">Bearer token（必要な場合のみ）</label><input id="mpr-ai-token" type="password" autocomplete="off" placeholder="端末内に保存"><div class="actions"><button class="primary" id="mpr-ai-run">この原文を解析</button></div><p id="mpr-ai-status" class="muted"></p></div><div class="panel"><h3>解析候補レビュー</h3><div id="mpr-ai-candidates">'+(candidates.length?candidates.map((c,i)=>'<div class="item"><b>解析候補 '+(i+1)+'</b><span class="pill">'+esc(c.status)+'</span><p>'+esc(c.summary||'要約なし')+'</p>'+c.facts.map(f=>'<div class="item"><span class="pill">'+esc(f.category)+'</span><span class="pill">'+(c.approvedFacts&&c.approvedFacts.some(x=>x.candidateFactId===f.id)?'追加済み':'未追加')+'</span><b>'+esc(f.field)+'</b><div>'+esc(typeof f.value==='string'?f.value:JSON.stringify(f.value))+'</div><small class="muted">'+esc(f.sourceText||'')+'</small><div class="actions">'+(c.approvedFacts&&c.approvedFacts.some(x=>x.candidateFactId===f.id)?'':'<button data-approve="'+i+'" data-fact="'+esc(f.id)+'">この根拠を追加</button>')+'</div></div>').join('')+'</div>').join(''):'<p class="muted">解析候補はありません。</p>')+'</div></div>';
  content.querySelector('#mpr-ai-transport').value=connection.transport;
  content.querySelector('#mpr-ai-provider').value=connection.provider;
  content.querySelector('#mpr-ai-url').value=connection.endpoint;
  content.querySelector('#mpr-ai-token').value=connection.token;
  updateTokenLabel();
  content.querySelectorAll('#mpr-ai-transport,#mpr-ai-provider,#mpr-ai-url,#mpr-ai-token').forEach(el=>{el.addEventListener('input',rememberInputs);el.addEventListener('change',rememberInputs);});
  content.querySelector('#mpr-ai-transport').addEventListener('change',()=>{rememberInputs();updateTokenLabel();});
  content.querySelector('#mpr-ai-run').onclick=run;
  content.querySelectorAll('[data-approve]').forEach(btn=>btn.onclick=()=>approve(Number(btn.dataset.approve),btn.dataset.fact));
 }
 function updateTokenLabel(){
  const label=content.querySelector('#mpr-ai-token-label');
  if(label)label.textContent=connection.transport==='cloudflare-worker'?'X-App-Token（WorkerのAPP_TOKEN）':'Bearer token（必要な場合のみ）';
 }
 async function run(){
  const r=selected();if(!r)return;
  rememberInputs();
  const status=content.querySelector('#mpr-ai-status');if(!connection.endpoint.trim()){status.textContent='API / WorkerのベースURLを入力してください。';return;}
  status.textContent='解析中…';content.querySelector('#mpr-ai-run').disabled=true;
  try{
   const headers=connection.transport==='cloudflare-worker'?(connection.token?{'X-App-Token':connection.token}:{ }):(connection.token?{Authorization:'Bearer '+connection.token}:{});
   const run={runSchemaVersion:'music-prompt-analysis-run-v1',analysisRunId:Model.id('analysis'),provider:connection.transport==='cloudflare-worker'?connection.provider:'configured_endpoint',adapterId:'music-prompt-ai-adapter',adapterVersion:'1.0.0',promptTemplateVersion:connection.transport==='cloudflare-worker'?'music-analysis-prompt-v1':null,analysisSchemaVersion:'music-prompt-research-v2',startedAt:new Date().toISOString(),finishedAt:null,status:'running',modelId:null,inputHash:Model.hashText(r.originalText),outputHash:null,extensions:{}};
   r.analysisRuns.push(run);
   const adapter=window.MusicPromptResearchAI.create({endpoint:connection.endpoint.trim(),transport:connection.transport,provider:connection.provider,getHeaders:()=>headers});
   const result=await adapter.analyze(r.originalText,{recordId:r.recordId});
   run.provider=result.provider||run.provider;run.adapterId=result.adapterId||run.adapterId;run.adapterVersion=result.adapterVersion||run.adapterVersion;run.promptTemplateVersion=result.promptTemplateVersion||null;run.analysisSchemaVersion=result.analysisSchemaVersion||run.analysisSchemaVersion;run.modelId=result.modelId||null;run.startedAt=result.startedAt||run.startedAt;run.finishedAt=result.finishedAt||new Date().toISOString();run.status='received';run.outputHash=Model.hashText(JSON.stringify(result.payload));
   const candidate=Analysis.createCandidate(result.payload,run,r,Model);
   store().saveAnalysisResult(r,candidate);candidates.unshift(candidate);
   render();const s=content.querySelector('#mpr-ai-status');if(s)s.textContent='候補を受信しました。採用する項目だけ個別に承認してください。';
  }catch(e){const activeRun=r.analysisRuns[r.analysisRuns.length-1];if(activeRun&&activeRun.status==='running'){activeRun.finishedAt=new Date().toISOString();activeRun.status=e&&e.message==='AI_TIMEOUT'?'timed_out':'failed';activeRun.errorCode=String(e&&e.message||'AI_ANALYSIS_FAILED').slice(0,120);try{store().saveRecord(r);}catch(saveError){e.saveError=saveError;}}const s=content.querySelector('#mpr-ai-status');if(s)s.textContent='解析失敗：'+e.message+(e.details?' / '+e.details.join('; '):'')+(e.saveError?' / 履歴保存失敗：'+e.saveError.message:'');}
  finally{const button=content.querySelector('#mpr-ai-run');if(button)button.disabled=false;}
 }
 function approve(index,factId){
  const r=selected(),c=candidates[index];if(!r||!c)return;
  try{const nextCandidate=JSON.parse(JSON.stringify(c));Analysis.approveFact(r,nextCandidate,factId,Model);store().saveAnalysisResult(r,nextCandidate);candidates[index]=nextCandidate;render();alert('候補を根拠台帳へ追加しました。状態は needs_review です。内容を確認してから確定してください。');}
  catch(e){alert('承認できません：'+e.message);}
 }
 nav.addEventListener('click',e=>{
  if(!e.target.closest('[data-page="ai"]'))return;
  e.preventDefault();
  nav.querySelectorAll('button').forEach(x=>x.setAttribute('aria-current',x===b?'true':'false'));
  render();
 },true);
 window.MusicPromptResearchAIUI={render};
 window.__mprSelectedId=window.__mprSelectedId||null;
 const observer=new MutationObserver(()=>{if(root.style.display!=='none'&&b.getAttribute('aria-current')==='true')render();});
 observer.observe(root,{attributes:true,attributeFilter:['style']});
 window.addEventListener('tablepad:workspacechange',event=>{
  if(event.detail&&event.detail.workspace!=='music'){rememberInputs();}
 });

}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
