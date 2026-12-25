(() => {
  'use strict';
  if (window.__tablePadWorkspaces) return;
  window.__tablePadWorkspaces = true;

  const GOV_IDS = [
    'tpOfficialInfo', 'tpOfficialData', 'tpGsiObs', 'tpJmaObs',
    'tpEStatObs', 'tpBOJObs', 'tpMOFObs', 'tpFSAObs'
  ];
  const NEWS_IDS = ['tpnl-root', 'tpnc-open', 'tpnc-cover'];
  const TABLE_IDS = [
    'views','tabs','slBan','title','wrap','hint','tsl','bar','cv','fv','dv','lv','sv','xv','zv','rv',
    'jqa','resource-tools','rSearch','rSummary','resource-grid'
  ];

  function init() {
    const header = document.querySelector('body > header');
    if (!header || document.getElementById('tp-workspace-nav')) return;

    const workspaceStyle = document.createElement('style');
    workspaceStyle.id = 'tp-workspace-style';
    workspaceStyle.textContent = `
      #tp-workspace-nav{display:flex;gap:6px;overflow-x:auto;padding:8px 10px;background:var(--p,#181b24);border-bottom:1px solid var(--bd,#39445b);-webkit-overflow-scrolling:touch}
      #tp-workspace-nav button{flex:0 0 auto;min-height:38px;padding:8px 11px;border:1px solid var(--bd,#39445b);border-radius:9px;background:var(--bg,#10141c);color:var(--tx,#eef1f7);font:600 13px -apple-system,BlinkMacSystemFont,"Hiragino Sans",sans-serif}
      #tp-workspace-nav button.on{background:var(--blue,#2769ad);border-color:var(--blue,#2769ad);color:#fff}
      #tp-workspaces{width:100%;min-width:0}
      .tp-workspace{width:100%;min-width:0}
      #tp-workspace-music{padding:0}
    `;
    document.head.appendChild(workspaceStyle);

    const nav = document.createElement('nav');
    nav.id = 'tp-workspace-nav';
    nav.setAttribute('aria-label', '作業画面');
    nav.innerHTML = [
      '<button type="button" data-workspace="table" class="on" aria-pressed="true">▦ 表・分析</button>',
      '<button type="button" data-workspace="official" aria-pressed="false">🏛 公的データ</button>',
      '<button type="button" data-workspace="news" aria-pressed="false">🌐 ニュース</button>',
      '<button type="button" data-workspace="music" aria-pressed="false">♫ 音楽研究</button>'
    ].join('');

    const host = document.createElement('div');
    host.id = 'tp-workspaces';
    const panes = {};
    [['table','tp-workspace-table'],['official','tp-workspace-official'],['news','tp-workspace-news'],['music','tp-workspace-music']].forEach(([key,id]) => {
      const pane = document.createElement('section');
      pane.id = id;
      pane.className = 'tp-workspace';
      pane.dataset.workspace = key;
      pane.hidden = key !== 'table';
      panes[key] = pane;
      host.appendChild(pane);
    });

    header.insertAdjacentElement('afterend', nav);
    nav.insertAdjacentElement('afterend', host);

    function moveKnown(root) {
      if (!root || root === nav || root === host || root === header) return;
      if (root.id && GOV_IDS.includes(root.id)) {
        if (root.parentElement !== panes.official) panes.official.appendChild(root);
        root.classList.add('tp-workspace-item');
        return;
      }
      if (root.id && NEWS_IDS.includes(root.id)) {
        if (root.parentElement !== panes.news) panes.news.appendChild(root);
        root.classList.add('tp-workspace-item');
        return;
      }
      if (root.id && TABLE_IDS.includes(root.id)) {
        if (root.parentElement !== panes.table) panes.table.appendChild(root);
        return;
      }
      if (root.nodeType === 1 && root.matches('main, #app')) {
        Array.from(root.children).forEach(moveKnown);
      }
    }

    Array.from(document.body.children).forEach(moveKnown);

    function collectLate(node) {
      if (!node || node.nodeType !== 1) return;
      if (GOV_IDS.includes(node.id) || NEWS_IDS.includes(node.id) || TABLE_IDS.includes(node.id)) {
        moveKnown(node);
        return;
      }
      if (node.children) Array.from(node.children).forEach(collectLate);
    }

    const observer = new MutationObserver(records => {
      records.forEach(record => record.addedNodes.forEach(collectLate));
    });
    observer.observe(document.body, { childList: true, subtree: true });

    function activate(key) {
      if (!panes[key]) return;
      Object.keys(panes).forEach(name => {
        panes[name].hidden = name !== key;
        const button = nav.querySelector('[data-workspace="' + name + '"]');
        button.classList.toggle('on', name === key);
        button.setAttribute('aria-pressed', name === key ? 'true' : 'false');
      });
      try { sessionStorage.setItem('tp_active_workspace_v1', key); } catch (_) {}
      window.dispatchEvent(new CustomEvent('tablepad:workspacechange', { detail: { workspace: key } }));
    }

    nav.addEventListener('click', event => {
      const button = event.target.closest('button[data-workspace]');
      if (button) activate(button.dataset.workspace);
    });

    let initial = 'table';
    try {
      const saved = sessionStorage.getItem('tp_active_workspace_v1');
      if (saved && panes[saved]) initial = saved;
    } catch (_) {}
    activate(initial);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();