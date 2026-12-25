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
 function selected(){const id=window.__mprSelectedId;return id?window.MusicPromptResearchStore.create().get(id):null;}
 function store(){return window.MusicPromptResearchStore.create();}
 function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
 function render(){
  const r=selected();
  if(r)candidates=store().listCandidates(r.recordId).filter(c=>c.status!=='rejected').concat(candidates.filter(c=>c.recordId===r.recordId&&!store().listCandidates(r.recordId).some(x=>x.candidateId===c.candidateId)));
  if(!r){content.innerHTML='<div class="panel">研究レコードを選択してからAI解析を実行してください。</div>';return;}
  content.innerHTML='<div class="panel"><h3>AI解析接続</h3><p class="muted">APIキーはこの画面でのみ使用し、保存しません。接続先は利用するAI用Worker/APIのHTTPSエンドポイントを指定してください。ブラウザから直接ベンダーAPIへ秘密鍵を送らないでください。</p><label>解析API / Worker URL</label><input id="mpr-ai-url" type="url" placeholder="https://your-worker.example/analyze"><label>Bearer token（必要な場合のみ）</label><input id="mpr-ai-token" type="password" autocomplete="off" placeholder="この画面を閉じると破棄"><div class="actions"><button class="primary" id="mpr-ai-run">この原文を解析</button></div><p id="mpr-ai-status" class="muted"></p></div><div class="panel"><h3>解析候補レビュー</h3><div id="mpr-ai-candidates">'+(candidates.length?candidates.map((c,i)=>'<div class="item"><b>解析候補 '+(i+1)+'</b><span class="pill">'+esc(c.status)+'</span><p>'+esc(c.summary||'要約なし')+'</p>'+c.facts.map(f=>'<div class="item"><span class="pill">'+esc(f.category)+'</span><span class="pill">'+(c.approvedFactIds&&c.approvedFactIds.includes(f.id)?'追加済み':'未追加')+'</span><b>'+esc(f.field)+'</b><div>'+esc(typeof f.value==='string'?f.value:JSON.stringify(f.value))+'</div><small class="muted">'+esc(f.sourceText||'')+'</small><div class="actions">'+(c.approvedFactIds&&c.approvedFactIds.includes(f.id)?'':'<button data-approve="'+i+'" data-fact="'+esc(f.id)+'">この根拠を追加</button>')+'</div></div>').join('')+'</div>').join(''):'<p class="muted">解析候補はありません。</p>')+'</div></div>';
  content.querySelector('#mpr-ai-run').onclick=run;
  content.querySelectorAll('[data-approve]').forEach(btn=>btn.onclick=()=>approve(Number(btn.dataset.approve),btn.dataset.fact));
 }
 async function run(){
  const r=selected();if(!r)return;
  const endpoint=content.querySelector('#mpr-ai-url').value.trim(),token=content.querySelector('#mpr-ai-token').value;
  const status=content.querySelector('#mpr-ai-status');if(!endpoint){status.textContent='API URLを入力してください。';return;}
  status.textContent='解析中…';content.querySelector('#mpr-ai-run').disabled=true;
  try{
   const adapter=window.MusicPromptResearchAI.create({endpoint,getHeaders:()=>token?{Authorization:'Bearer '+token}:{}});
   const result=await adapter.analyze(r.originalText,{recordId:r.recordId});
   const run={analysisRunId:Model.id('analysis'),provider:'configured_endpoint',startedAt:result.startedAt,finishedAt:result.finishedAt,status:'received',model:null,requestHash:r.originalTextHash};
   r.analysisRuns.push(run);
   const candidate=Analysis.createCandidate(result.payload,run,r);
   candidates.unshift(candidate);store().saveRecord(r);store().saveCandidate(candidate);
   render();const s=content.querySelector('#mpr-ai-status');if(s)s.textContent='候補を受信しました。採用する項目だけ個別に承認してください。';
  }catch(e){status.textContent='解析失敗：'+e.message+(e.details?' / '+e.details.join('; '):'');}
  finally{const button=content.querySelector('#mpr-ai-run');if(button)button.disabled=false;}
 }
 function approve(index,factId){
  const r=selected(),c=candidates[index];if(!r||!c)return;
  try{Analysis.approveFact(r,c,factId,Model);store().saveRecord(r);store().saveCandidate(c);const fact=c.facts.find(f=>f.id===factId);fact._approved=true;render();alert('候補を根拠台帳へ追加しました。状態は needs_review です。内容を確認してから確定してください。');}
  catch(e){alert('承認できません：'+e.message);}
 }
 nav.addEventListener('click',e=>{
  if(!e.target.closest('[data-page="ai"]'))return;
  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation();
  nav.querySelectorAll('button').forEach(x=>x.setAttribute('aria-current',x===b?'true':'false'));
  render();
 },true);
 window.__mprSelectedId=window.__mprSelectedId||null;
 const originalClick=nav.onclick;
 const observer=new MutationObserver(()=>{const selectedText=root.querySelector('#mpr-count');if(root.style.display!=='none'&&b.getAttribute('aria-current')==='true')render();});
 observer.observe(root,{attributes:true,attributeFilter:['style']});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();