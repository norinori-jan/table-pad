(function () {
  'use strict';
  if (window.__musicPromptResearchUI) return;
  window.__musicPromptResearchUI = true;

  function start() {
    if (!window.MusicPromptResearchModel || !window.MusicPromptResearchStore || !window.MusicPromptResearchValidator) return;
    const Model = window.MusicPromptResearchModel;
    const Store = window.MusicPromptResearchStore.create();
    try {
      Store.read();
    } catch (error) {
      function renderStorageWarning() {
        const pane = document.getElementById('tp-workspace-music');
        if (!pane) return false;
        if (!document.getElementById('mpr-storage-integrity-error')) {
        const warning = document.createElement('section');
        warning.id = 'mpr-storage-integrity-error';
        warning.setAttribute('role', 'alert');
        warning.style.cssText = 'margin:12px;padding:14px;border:2px solid #ff6b6b;border-radius:12px;background:#351b22;color:#fff;line-height:1.6;overflow-wrap:anywhere';
        const heading = document.createElement('h2');
        heading.textContent = '音楽研究データを保護しています';
        const message = document.createElement('p');
        message.textContent = '保存データが破損しているか、現在の形式で読み込めません。自動修復や初期化は行わず、保存・編集を停止しました。ブラウザーの開発者ツール等で元データを退避してから復旧してください。';
        const detail = document.createElement('p');
        detail.textContent = '検出内容: ' + String(error && error.message || 'UNKNOWN').slice(0, 180);
        const raw = document.createElement('textarea');
        raw.readOnly = true;
        raw.rows = 8;
        raw.style.cssText = 'width:100%;background:#10141c;color:#fff;border:1px solid #7f4550;border-radius:8px;padding:8px;font:12px monospace';
        try { raw.value = localStorage.getItem(window.MusicPromptResearchStore.KEY) || ''; } catch (_) {}
        const copy = document.createElement('button');
        copy.type = 'button';
        copy.textContent = '元データをコピー';
        copy.onclick = async () => {
          try { await navigator.clipboard.writeText(raw.value); copy.textContent = 'コピーしました'; }
          catch (_) { raw.focus(); raw.select(); copy.textContent = '選択しました。コピーしてください'; }
        };
        warning.append(heading, message, detail, raw, copy);
        pane.appendChild(warning);
        }
        return true;
      }
      if (!renderStorageWarning()) {
        const observer = new MutationObserver(() => {
          if (renderStorageWarning()) observer.disconnect();
        });
        observer.observe(document.documentElement, { childList: true, subtree: true });
        window.addEventListener('tablepad:workspacechange', () => {
          if (renderStorageWarning()) observer.disconnect();
        }, { once: true });
      }
      return;
    }
    const style = document.createElement('style');
    style.textContent = `
      #mpr-root{position:relative;inset:auto;z-index:auto;width:100%;min-height:70vh;background:#0f1117;color:#eef1f7;display:none;overflow:auto;font:15px -apple-system,BlinkMacSystemFont,\"Hiragino Sans\",sans-serif}
      #mpr-root *{box-sizing:border-box}#mpr-root button,#mpr-root input,#mpr-root textarea,#mpr-root select{font:inherit}
      #mpr-root button{background:#222735;color:#eef1f7;border:1px solid #39445b;border-radius:9px;padding:9px 12px;min-height:40px}
      #mpr-root button.primary{background:#2769ad;border-color:#4A9EFF}#mpr-root button.danger{color:#ff8888}
      #mpr-head{position:sticky;top:0;background:#141923;border-bottom:1px solid #323a4d;padding:10px 12px;display:flex;gap:8px;align-items:center;z-index:2}
      #mpr-head strong{flex:1;font-size:16px}#mpr-body{max-width:1000px;margin:auto;padding:12px}
      #mpr-nav{display:flex;gap:6px;overflow:auto;padding:4px 0 12px}#mpr-nav button{white-space:nowrap;flex:none}
      #mpr-nav button[aria-current=true]{background:#4A9EFF;color:#fff}
      #mpr-root .panel{background:#181b24;border:1px solid #323a4d;border-radius:12px;padding:12px;margin:0 0 12px}
      #mpr-root label{display:block;color:#b9c2d5;font-size:13px;margin:10px 0 5px}
      #mpr-root input,#mpr-root textarea,#mpr-root select{width:100%;background:#10141c;color:#eef1f7;border:1px solid #39445b;border-radius:8px;padding:10px}
      #mpr-root textarea{min-height:150px;resize:vertical;line-height:1.55}
      #mpr-root .actions{display:flex;gap:7px;flex-wrap:wrap;margin-top:10px}
      #mpr-root .muted{color:#9aa3b8;font-size:13px}#mpr-root .item{padding:10px 0;border-top:1px solid #323a4d}
      #mpr-root .item:first-child{border-top:0}#mpr-root .pill{display:inline-block;border:1px solid #52617a;border-radius:20px;padding:2px 8px;font-size:12px;margin-right:5px}
      #mpr-root pre{white-space:pre-wrap;overflow-wrap:anywhere;color:#cbd5e1;font-size:12px}
      @media(min-width:700px){#mpr-root .two{display:grid;grid-template-columns:1fr 1fr;gap:12px}}
    `;
    document.head.appendChild(style);
    const root = document.createElement('section');
    root.id = 'mpr-root';
    root.innerHTML = `
      <div id="mpr-head"><strong>音楽プロンプト研究</strong><span id="mpr-count" class="muted"></span><button id="mpr-close" type="button">戻る</button></div>
      <div id="mpr-body">
        <nav id="mpr-nav" aria-label="音楽研究画面">
          <button data-page="library" aria-current="true">研究ライブラリ</button>
          <button data-page="analysis" aria-current="false">プロンプト登録</button>
          <button data-page="review" aria-current="false">根拠レビュー</button>
          <button data-page="compare" aria-current="false">比較・JSON</button>
        </nav>
        <main id="mpr-content"></main>
      </div>`;
    const musicPane = document.getElementById('tp-workspace-music');
    if (!musicPane) return;
    musicPane.appendChild(root);
    let selectedId = window.__mprSelectedId || null, page = 'library', draft = '';
    const content = root.querySelector('#mpr-content');
    const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    function records(){ return Store.list(); }
    function selected(){ return selectedId ? Store.get(selectedId) : null; }
    function refresh() {
      const all = records();
      root.querySelector('#mpr-count').textContent = all.length + '件';
      root.querySelectorAll('#mpr-nav button').forEach(b => b.setAttribute('aria-current', b.dataset.page === page ? 'true' : 'false'));
      if (page === 'library') renderLibrary();
      else if (page === 'analysis') renderAnalysis();
      else if (page === 'review') renderReview();
      else if (page === 'ai') {
        if (window.MusicPromptResearchAIUI && typeof window.MusicPromptResearchAIUI.render === 'function') window.MusicPromptResearchAIUI.render();
        else renderLibrary();
      }
      else if (page === 'sync') {
        if (window.MusicPromptResearchSyncUI && typeof window.MusicPromptResearchSyncUI.render === 'function') window.MusicPromptResearchSyncUI.render();
        else renderLibrary();
      }
      else renderCompare();
    }
    function renderLibrary() {
      const all = records().sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)));
      content.innerHTML = `
        <div class="panel"><h3>研究レコード</h3><p class="muted">原文を保持し、根拠と設計を分けて記録します。</p><button class="primary" id="mpr-new">＋ 新しい研究</button></div>
        <div class="panel">${all.length ? all.map(r=>`<div class="item"><b>${esc(r.title)}</b><div class="muted">${esc(r.musicType && r.musicType.value || '曲種未判定')} ・ 更新 ${esc(r.updatedAt.slice(0,10))} ・ 根拠 ${r.facts.length}件 ・ 未確定 ${r.unresolved.length}件</div><p class="muted">${esc(r.originalText.slice(0,140))}</p><div class="actions"><button data-open="${esc(r.recordId)}">開く</button><button data-export="${esc(r.recordId)}">JSON出力・共有</button><button class="danger" data-delete="${esc(r.recordId)}">削除</button></div></div>`).join('') : '<p class="muted">研究レコードはまだありません。</p>'}</div>`;
      content.querySelector('#mpr-new').onclick = ()=>{page='analysis';draft='';refresh();};
      content.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>{selectedId=b.dataset.open;window.__mprSelectedId=selectedId;page='review';refresh();});
      content.querySelectorAll('[data-export]').forEach(b=>b.onclick=()=>download(b.dataset.export));
      content.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>{if(confirm('この研究レコードを削除しますか？')){Store.deleteRecord(b.dataset.delete);if(selectedId===b.dataset.delete){selectedId=null;window.__mprSelectedId=null;}refresh();}});
    }
    function renderAnalysis() {
      const r=selected();
      content.innerHTML = `
        <div class="panel"><h3>${r?'原文は変更せず、新しい研究として登録':'新しい研究を登録'}</h3>
          <label>研究タイトル</label><input id="mpr-title" placeholder="例：ハルシオン号の舟唄" value="${esc(r?'': '')}">
          <label>音楽制作プロンプト（原文）</label><textarea id="mpr-text" placeholder="音楽制作プロンプトをそのまま貼り付けてください">${esc(draft)}</textarea>
          <p class="muted">この画面はプロンプト原文を登録します。AIによる自動解析は、接続先・認証設定を確認した後に追加します。</p>
          <div class="actions"><button class="primary" id="mpr-save">原文を保存</button><button id="mpr-clear">クリア</button></div>
        </div>`;
      content.querySelector('#mpr-text').oninput=e=>draft=e.target.value;
      content.querySelector('#mpr-clear').onclick=()=>{draft='';content.querySelector('#mpr-text').value='';};
      content.querySelector('#mpr-save').onclick=()=>{
        const text=content.querySelector('#mpr-text').value;
        if(!text.trim()){alert('原文を入力してください。');return;}
        const record=Model.createRecord({title:content.querySelector('#mpr-title').value.trim()||text.trim().split(/\n/)[0].slice(0,60),originalText:text});
        const result=window.MusicPromptResearchValidator.validateRecord(record);
        if(!result.valid){alert(result.errors.join('\n'));return;}
        Store.saveRecord(record);selectedId=record.recordId;window.__mprSelectedId=selectedId;draft='';page='review';refresh();
      };
    }
    function renderReview() {
      const r=selected();
      if(!r){content.innerHTML='<div class="panel">研究ライブラリからレコードを選択してください。</div>';return;}
      content.innerHTML=`
        <div class="panel"><h3>${esc(r.title)}</h3><p class="muted">原文は読み取り専用です。</p><pre>${esc(r.originalText)}</pre></div>
        <div class="panel"><h3>根拠台帳</h3><p class="muted">明示・解釈・提案・未確定を分けて登録します。原文のsourceSpanが必要な明示根拠は範囲を検証します。</p>
          <label>分類</label><select id="mpr-category"><option value="explicit">explicit（原文に明示）</option><option value="interpretation">interpretation（解釈）</option><option value="suggestion">suggestion（提案）</option><option value="unresolved">unresolved（未確定）</option></select>
          <label>項目名 / field</label><input id="mpr-field" placeholder="例：design.theory.tempoBpm">
          <label>値</label><input id="mpr-value" placeholder="例：68 BPM">
          <label>原文の根拠箇所（明示の場合）</label><input id="mpr-source" placeholder="原文から該当箇所を正確に入力">
          <label>未確定事項の質問（unresolvedの場合）</label><input id="mpr-question" placeholder="例：12小節目だけを繰り返しますか？">
          <label>回答選択肢（任意・1行に1つ）</label><textarea id="mpr-options" rows="2" placeholder="bar-12-only&#10;whole-12-bars"></textarea>
          <div class="actions"><button class="primary" id="mpr-add-fact">根拠を追加</button></div>
        </div>
        <div class="panel">${r.facts.length ? r.facts.map(f=>`<div class="item"><span class="pill">${esc(f.category)}</span><span class="pill">${esc(f.status)}</span><b>${esc(f.field||'項目未設定')}</b><div>${esc(typeof f.value==='string'?f.value:JSON.stringify(f.value))}</div><small class="muted">${esc(f.sourceText||'原文位置なし')}</small>${f.status==='needs_review'&&f.category!=='unresolved'?'<div class="actions"><button data-confirm-fact="'+esc(f.id)+'">内容を確認して確定</button><button class="danger" data-reject-fact="'+esc(f.id)+'">却下</button></div>':''}</div>`).join(''):'<p class="muted">根拠はまだ登録されていません。</p>'}</div>`;
      content.querySelectorAll('[data-confirm-fact]').forEach(button=>button.onclick=()=>{
        try{window.MusicPromptResearchAnalysis.setFactStatus(r,button.dataset.confirmFact,'confirmed','user');Store.saveRecord(r);refresh();}
        catch(error){alert('確定できません：'+error.message);}
      });
      content.querySelectorAll('[data-reject-fact]').forEach(button=>button.onclick=()=>{
        try{window.MusicPromptResearchAnalysis.setFactStatus(r,button.dataset.rejectFact,'rejected','user');Store.saveRecord(r);refresh();}
        catch(error){alert('却下できません：'+error.message);}
      });
      const openQuestions=(r.unresolved||[]).filter(q=>q.status==='needs_review');
      const questionPanel=document.createElement('div');
      questionPanel.className='panel';
      questionPanel.innerHTML='<h3>未確定事項の解決</h3>'+ (openQuestions.length?openQuestions.map(q=>'<div class="item"><b>'+esc(q.question)+'</b><p class="muted">設計への反映先：'+esc(q.targetPath||'未指定')+'</p><label>回答</label>'+(q.options&&q.options.length?'<select data-question-answer="'+esc(q.id)+'"><option value="">選択してください</option>'+q.options.map(o=>'<option value="'+esc(o)+'">'+esc(o)+'</option>').join('')+'</select>':'<input data-question-answer="'+esc(q.id)+'" placeholder="回答を入力">')+'<div class="actions"><button data-resolve-question="'+esc(q.id)+'">回答を確定して設計へ反映</button></div></div>').join(''):'<p class="muted">未解決の質問はありません。</p>');
      content.insertBefore(questionPanel,content.querySelector('#mpr-add-fact').parentElement.parentElement.nextElementSibling);
      questionPanel.querySelectorAll('[data-resolve-question]').forEach(button=>button.onclick=()=>{
        try{
          const input=questionPanel.querySelector('[data-question-answer="'+button.dataset.resolveQuestion+'"]');
          window.MusicPromptResearchAnalysis.resolveUnresolved(r,button.dataset.resolveQuestion,input.value,Model);
          Store.saveRecord(r);refresh();
        }catch(error){alert('回答を反映できません：'+error.message);}
      });
      content.querySelector('#mpr-add-fact').onclick=()=>{
        const category=content.querySelector('#mpr-category').value, field=content.querySelector('#mpr-field').value.trim(), value=content.querySelector('#mpr-value').value.trim(), source=content.querySelector('#mpr-source').value;
        const question=content.querySelector('#mpr-question').value.trim();
        const options=content.querySelector('#mpr-options').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
        if(!field||(!value&&category!=='unresolved')){alert('項目名と値を入力してください。');return;}
        if(category==='unresolved'&&!question){alert('未確定事項の質問文を入力してください。');return;}
        let span=null;
        if(category==='explicit'){
          const utf16Start=r.originalText.indexOf(source);
          if(!source||utf16Start<0){alert('explicitには原文内に存在する根拠箇所が必要です。');return;}
          const prefix=r.originalText.slice(0,utf16Start);
          span={start:Array.from(prefix).length,end:Array.from(prefix).length+Array.from(source).length};
        }
        const fact=Model.createFact({category,origin:category==='explicit'?'user_edit':'user_edit',field,value:value||null,sourceText:category==='explicit'?source:'',sourceSpan:span,status:category==='explicit'?'confirmed':'needs_review'});
        r.facts.push(fact);
        if(category==='unresolved')Model.addUnresolved(r,{factId:fact.id,targetPath:field,question,options});
        r.updatedAt=new Date().toISOString();
        try{Store.saveRecord(r);refresh();}catch(e){alert('保存できませんでした：'+e.message);}
      };
    }
    function renderCompare() {
      const all=records();
      content.innerHTML=`
        <div class="panel"><h3>比較・バックアップ</h3><p class="muted">プロンプト研究と生成後の観察記録を分けて保存します。Suno / Gemini等の結果について、歌詞・メロディ・サビ・コード・リズム・楽器・聴取評価を比較できます。</p>
          <div class="actions"><button class="primary" id="mpr-all-export">全件JSONを書き出す・共有</button><button id="mpr-import">JSONを読み込む</button><input id="mpr-file" type="file" accept="application/json,.json" hidden></div>
          <p class="muted">${all.length}件の研究レコードを保存中。</p>
        </div>
        <div class="panel"><h3>生成結果の観察記録</h3>
          <label>対象研究</label><select id="mpr-ob-record">${all.map(r=>`<option value="${esc(r.recordId)}">${esc(r.title)}</option>`).join('')}</select>
          <label>生成サービス</label><select id="mpr-ob-service"><option>Suno</option><option>Gemini</option><option>その他</option></select>
          <label>生成タイトル</label><input id="mpr-ob-title" placeholder="生成結果のタイトル（任意）">
          <label>実験段階</label><select id="mpr-ob-stage"><option value="baseline">基準生成</option><option value="iteration">追加指示による再生成</option></select>
          <label>比較元の生成記録ID（任意）</label><input id="mpr-ob-parent" placeholder="前の生成結果のID">
          <label>追加指示・変更コマンド</label><input id="mpr-ob-command" placeholder="例：Add more bass / Make it acoustic / Increase the tempo">
          <label>指示の対象</label><select id="mpr-ob-command-target"><option value="">未分類</option><option value="bass">低音・重低音</option><option value="timbre">音色・アコースティック</option><option value="tempo">テンポ・速度</option><option value="development">展開・盛り上がり</option><option value="rhythm">リズム・打楽器</option><option value="other">その他</option></select>
          <label>生成ID</label><input id="mpr-ob-id" placeholder="サービス側の生成ID（任意）">
          <label>生成URL（任意）</label><input id="mpr-ob-url" placeholder="URLから音声取得できるとは限りません">
          <label>歌詞の観察</label><textarea id="mpr-ob-lyrics" rows="2" placeholder="歌詞の傾向・好みとの一致など"></textarea>
          <label>メロディの観察</label><textarea id="mpr-ob-melody" rows="2"></textarea>
          <label>サビの観察</label><textarea id="mpr-ob-chorus" rows="2"></textarea>
          <label>コード・和声の観察</label><textarea id="mpr-ob-chords" rows="2"></textarea>
          <label>リズムの観察</label><textarea id="mpr-ob-rhythm" rows="2"></textarea>
          <label>楽器・音色の観察</label><textarea id="mpr-ob-instruments" rows="2"></textarea>
          <label>聴取評価</label><textarea id="mpr-ob-evaluation" rows="2"></textarea>
          <label>完成曲としての評価</label><textarea id="mpr-ob-finished-evaluation" rows="2" placeholder="曲としての魅力、雰囲気、展開、音質"></textarea>
          <label>素材としての評価</label><textarea id="mpr-ob-source-evaluation" rows="2" placeholder="作曲素材としての使いやすさ、音色、再利用可能性"></textarea>
          <label>追加指示による変化</label><textarea id="mpr-ob-change" rows="2" placeholder="変更前後で何がどう変わったか"></textarea>
          <label>トラック分離の検証</label><select id="mpr-ob-separation"><option value="not_tested">未検証</option><option value="possible">分離できた</option><option value="partial">一部のみ分離</option><option value="failed">分離できなかった</option><option value="not_applicable">対象外</option></select>
          <label>分離したパート・各パートの観察</label><textarea id="mpr-ob-parts" rows="2" placeholder="例：ピアノ、低音、弦、電子音。『その他』に一括せず、内容を個別に記録"></textarea>
          <label>その他のメモ</label><textarea id="mpr-ob-notes" rows="2"></textarea>
          <div class="actions"><button class="primary" id="mpr-ob-save">観察記録を保存</button></div>
        </div>`;
      content.querySelector('#mpr-ob-save').disabled = all.length === 0;
      const compareItems = all.flatMap(r => Store.listObservations(r.recordId).map(o => ({record:r,observation:o})));
      const comparePanel = document.createElement('div');
      comparePanel.className = 'panel';
      const compareServices = Array.from(new Set(['Suno', 'Gemini', 'その他'].concat(compareItems.map(x => x.observation.service).filter(Boolean)))).sort();
      comparePanel.innerHTML = '<h3>生成結果の比較</h3><div class="two"><div><label>研究対象で絞り込み</label><select id="mpr-compare-record"><option value="">すべての研究</option>'+all.map(r=>'<option value="'+esc(r.recordId)+'">'+esc(r.title)+'</option>').join('')+'</select></div><div><label>生成サービスで絞り込み</label><select id="mpr-compare-service"><option value="">すべてのサービス</option>'+compareServices.map(s=>'<option value="'+esc(s)+'">'+esc(s)+'</option>').join('')+'</select></div></div><div id="mpr-compare-results"></div>';
      const renderCompareResults = () => {
        const recordFilter = comparePanel.querySelector('#mpr-compare-record').value;
        const serviceFilter = comparePanel.querySelector('#mpr-compare-service').value;
        const visible = compareItems.filter(({record,observation}) =>
          (!recordFilter || record.recordId === recordFilter) &&
          (!serviceFilter || observation.service === serviceFilter)
        );
        comparePanel.querySelector('#mpr-compare-results').innerHTML = visible.length
          ? '<p class="muted">'+visible.length+'件を比較表示中</p><div class="two">'+visible.map(({record:r,observation:o}) => '<div class="item"><b>'+esc(r.title)+'</b><p><span class="pill">'+esc(o.service)+'</span> '+esc(o.observedAt.slice(0,10))+'</p><dl><dt>生成タイトル</dt><dd>'+esc(o.title||'未記録')+'</dd><dt>生成ID</dt><dd>'+esc(o.generationId||'未記録')+'</dd><dt>生成URL</dt><dd>'+esc(o.generationUrl||'未記録')+'</dd><dt>歌詞</dt><dd>'+esc(o.lyricsObservation||'未記録')+'</dd><dt>メロディ</dt><dd>'+esc(o.melodyObservation||'未記録')+'</dd><dt>サビ</dt><dd>'+esc(o.chorusObservation||'未記録')+'</dd><dt>コード・和声</dt><dd>'+esc(o.chordsObservation||'未記録')+'</dd><dt>リズム</dt><dd>'+esc(o.rhythmObservation||'未記録')+'</dd><dt>楽器・音色</dt><dd>'+esc(o.instrumentObservation||'未記録')+'</dd><dt>聴取評価</dt><dd>'+esc(o.listeningEvaluation||'未記録')+'</dd><dt>実験段階</dt><dd>'+esc(o.experimentStage||'baseline')+'</dd><dt>比較元</dt><dd>'+esc(o.parentObservationId||'未記録')+'</dd><dt>追加指示</dt><dd>'+esc(o.promptCommand||'未記録')+'</dd><dt>指示対象</dt><dd>'+esc(o.commandTarget||'未分類')+'</dd><dt>変化</dt><dd>'+esc(o.changeObservation||'未記録')+'</dd><dt>完成曲評価</dt><dd>'+esc(o.finishedTrackEvaluation||'未記録')+'</dd><dt>素材評価</dt><dd>'+esc(o.sourceMaterialEvaluation||'未記録')+'</dd><dt>分離状態</dt><dd>'+esc(o.separationStatus||'未検証')+'</dd><dt>分離パート</dt><dd>'+esc(o.separatedPartsObservation||'未記録')+'</dd><dt>メモ</dt><dd>'+esc(o.notes||'未記録')+'</dd></dl></div>').join('')+'</div>'
          : '<p class="muted">条件に一致する観察記録はありません。</p>';
      };
      comparePanel.querySelector('#mpr-compare-record').onchange=renderCompareResults;
      comparePanel.querySelector('#mpr-compare-service').onchange=renderCompareResults;
      renderCompareResults();
      content.appendChild(comparePanel);
      content.querySelector('#mpr-all-export').onclick=()=>downloadAll();
      content.querySelector('#mpr-ob-save').onclick=()=>{
        const recordId=content.querySelector('#mpr-ob-record').value;
        if(!recordId){alert('対象研究を先に登録してください。');return;}
        const observation={
          observationSchemaVersion:'music-prompt-observation-v1',observationId:Model.id('observation'),recordId,
          service:content.querySelector('#mpr-ob-service').value,
          title:content.querySelector('#mpr-ob-title').value.trim(),
          experimentStage:content.querySelector('#mpr-ob-stage').value,
          parentObservationId:content.querySelector('#mpr-ob-parent').value.trim(),
          promptCommand:content.querySelector('#mpr-ob-command').value.trim(),
          commandTarget:content.querySelector('#mpr-ob-command-target').value,
          changeObservation:content.querySelector('#mpr-ob-change').value,
          finishedTrackEvaluation:content.querySelector('#mpr-ob-finished-evaluation').value,
          sourceMaterialEvaluation:content.querySelector('#mpr-ob-source-evaluation').value,
          separationStatus:content.querySelector('#mpr-ob-separation').value,
          separatedPartsObservation:content.querySelector('#mpr-ob-parts').value,
          generationId:content.querySelector('#mpr-ob-id').value.trim(),
          generationUrl:content.querySelector('#mpr-ob-url').value.trim()||null,
          lyricsObservation:content.querySelector('#mpr-ob-lyrics').value,
          melodyObservation:content.querySelector('#mpr-ob-melody').value,
          chorusObservation:content.querySelector('#mpr-ob-chorus').value,
          chordsObservation:content.querySelector('#mpr-ob-chords').value,
          rhythmObservation:content.querySelector('#mpr-ob-rhythm').value,
          instrumentObservation:content.querySelector('#mpr-ob-instruments').value,
          listeningEvaluation:content.querySelector('#mpr-ob-evaluation').value,
          notes:content.querySelector('#mpr-ob-notes').value,
          observedAt:new Date().toISOString()
        };
        try{Store.saveObservation(observation);refresh();alert('生成結果の観察記録を保存しました。');}
        catch(e){alert('保存に失敗しました：'+e.message);}
      };
      const file=content.querySelector('#mpr-file');
      content.querySelector('#mpr-import').onclick=()=>file.click();
      file.onchange=async()=>{
        if(!file.files[0])return;
        try{const incoming=Store.validateImport(await file.files[0].text());if(!confirm(incoming.records.length+'件を追加しますか？'))return;Store.restore(JSON.stringify(incoming),'merge');alert('復元しました。');refresh();}
        catch(e){alert('読み込みに失敗しました：'+e.message+(e.details?'\n'+e.details.join('\n'):''));}
      };
    }
    function download(recordId) {
      const record=Store.get(recordId);if(!record)return;
      saveFile(safeFilePart(record.title)+'-'+safeFilePart(record.recordId)+'-'+exportTimestamp()+'.json',JSON.stringify(record,null,2));
    }
    function downloadAll(){saveFile('music-prompt-research-backup-'+exportTimestamp()+'.json',Store.exportJSON());}
    function exportTimestamp(){
      const d=new Date();
      const pad=n=>String(n).padStart(2,'0');
      return d.getFullYear()+pad(d.getMonth()+1)+pad(d.getDate())+'-'+pad(d.getHours())+pad(d.getMinutes())+pad(d.getSeconds())+'-'+String(d.getMilliseconds()).padStart(3,'0');
    }
    function safeFilePart(value){
      return String(value||'research').replace(/[\\/:*?"<>|]/g,'_').replace(/\s+/g,'-').slice(0,60)||'research';
    }
    async function saveFile(name,text){
      const blob=new Blob([text],{type:'application/json;charset=utf-8'});
      try{
        if(typeof File!=='undefined'&&typeof navigator.share==='function'){
          const file=new File([blob],name,{type:'application/json'});
          if(typeof navigator.canShare==='function'&&navigator.canShare({files:[file]})){
            await navigator.share({files:[file],title:'音楽プロンプト研究 JSON'});
            return;
          }
        }
      }catch(error){
        if(error&&error.name==='AbortError')return;
      }
      const url=URL.createObjectURL(blob);
      const a=document.createElement('a');
      a.href=url;a.download=name;a.style.display='none';
      document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
    }
    root.style.display = musicPane.hidden ? 'none' : 'block';
    window.addEventListener('tablepad:workspacechange', event => {
      const active = event.detail && event.detail.workspace === 'music';
      root.style.display = active ? 'block' : 'none';
      if (active) { refresh(); }
    });
    root.querySelector('#mpr-close').onclick=()=>{
      const tableButton=document.querySelector('#tp-workspace-nav [data-workspace="table"]');
      if(tableButton)tableButton.click();
    };
    root.querySelector('#mpr-nav').onclick=e=>{const b=e.target.closest('button[data-page]');if(b){page=b.dataset.page;refresh();}};
    refresh();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();