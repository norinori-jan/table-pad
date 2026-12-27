(function () {
  'use strict';
  function boot() {
    const root = document.getElementById('mpr-root');
    const nav = root && root.querySelector('#mpr-nav');
    const content = root && root.querySelector('#mpr-content');
    if (!root || !nav || !content || !window.MusicPromptResearchSync || !window.MusicPromptResearchStore) return;
    if (nav.querySelector('[data-page="sync"]')) return;

    const KEY = 'tp_music_prompt_research_sync_connection_v1';
    const BACKUP_KEY = 'tp_music_prompt_research_pre_sync_backup_v1';
    const Store = window.MusicPromptResearchStore;
    let config = { endpoint: 'https://sync-worker.arielfortuneoffice.workers.dev', token: '' };
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (saved && typeof saved === 'object') {
        if (typeof saved.endpoint === 'string') config.endpoint = saved.endpoint;
        if (typeof saved.token === 'string') config.token = saved.token;
      }
    } catch (_) {}

    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.page = 'sync';
    button.textContent = '端末間同期';
    button.setAttribute('aria-current', 'false');
    nav.appendChild(button);

    function esc(value) {
      return String(value == null ? '' : value).replace(/[&<>"']/g, c => ({
        '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
      }[c]));
    }
    function persist() {
      const endpoint = content.querySelector('#mpr-sync-endpoint');
      const token = content.querySelector('#mpr-sync-token');
      if (endpoint) config.endpoint = endpoint.value.trim();
      if (token) config.token = token.value;
      try { localStorage.setItem(KEY, JSON.stringify(config)); } catch (_) {}
    }
    function client() {
      persist();
      return window.MusicPromptResearchSync.create(config);
    }
    function status(message, error) {
      const node = content.querySelector('#mpr-sync-status');
      if (node) {
        node.textContent = message;
        node.style.color = error ? '#ff8888' : '#9aa3b8';
      }
    }
    function render() {
      content.innerHTML = `
        <div class="panel">
          <h3>Windows・iPhone間の研究データ同期</h3>
          <p class="muted">同期先はCloudflare Workerです。URLとトークンはこのブラウザーのlocalStorageだけに保存します。研究データやトークンをGitHubには保存しません。</p>
          <label>WorkerのベースURL</label>
          <input id="mpr-sync-endpoint" type="url" autocomplete="url" value="${esc(config.endpoint)}" placeholder="https://your-worker.example.workers.dev">
          <label>Worker認証トークン（SECRET_TOKEN / AUTH_TOKEN）</label>
          <input id="mpr-sync-token" type="password" autocomplete="off" value="${esc(config.token)}" placeholder="端末内に保存">
          <div class="actions">
            <button id="mpr-sync-save">接続設定を保存</button>
            <button class="primary" id="mpr-sync-check">クラウドを確認</button>
          </div>
          <p id="mpr-sync-status" class="muted" role="status">まだ同期していません。最初にクラウドを確認してください。</p>
        </div>
        <div class="panel">
          <h3>手動同期</h3>
          <p class="muted">自動同期は行いません。取得前には現在の端末データをバックアップします。クラウドと端末のどちらを採用するか、毎回確認してから操作します。</p>
          <div class="actions">
            <button id="mpr-sync-upload">この端末の全データをクラウドへ送信</button>
            <button id="mpr-sync-download">クラウドの全データでこの端末を置き換える</button>
          </div>
        </div>
        <div class="panel">
          <h3>保護ルール</h3>
          <ul>
            <li>通信失敗時は端末内データを変更しません。</li>
            <li>競合（HTTP 409）は自動上書きしません。</li>
            <li>クラウドから復元する前に、端末内の現在データを別キーへ退避します。</li>
            <li>研究レコード・シリーズ・生成観察・解析候補をまとめて扱います。</li>
            <li>既存のJSONバックアップ・復元機能は残します。</li>
          </ul>
        </div>`;
      content.querySelector('#mpr-sync-save').onclick = () => {
        persist();
        status('接続設定をこの端末に保存しました。');
      };
      content.querySelector('#mpr-sync-check').onclick = check;
      content.querySelector('#mpr-sync-upload').onclick = upload;
      content.querySelector('#mpr-sync-download').onclick = download;
    }
    async function check() {
      try {
        const remote = await client().get();
        if (!Number.isSafeInteger(remote.revision) || remote.revision < 0 ||
            (remote.data !== null && (!remote.data || typeof remote.data !== 'object'))) {
          throw new Error('SYNC_INVALID_RESPONSE');
        }
        status(remote.data === null
          ? 'クラウド接続成功。まだデータはありません（revision 0）。'
          : 'クラウド接続成功。revision ' + remote.revision + '、研究レコード ' +
            (Array.isArray(remote.data.records) ? remote.data.records.length : '?') + '件です。');
      } catch (error) {
        status('確認失敗：' + error.message, true);
      }
    }
    async function upload() {
      try {
        const api = client();
        const remote = await api.get();
        const local = Store.create().read();
        if (remote.data !== null && !confirm(
          'クラウドには既にデータがあります（revision ' + remote.revision +
          '）。この端末の全データでクラウドを置き換えます。続けますか？'
        )) return;
        const result = await api.put(remote.revision, local);
        status('クラウドへ保存しました。revision ' + result.revision +
          '。レコード ' + local.records.length + '件。');
      } catch (error) {
        status(error.status === 409
          ? '競合を検出しました。クラウド側の変更を保持しました。先にクラウドを確認してください。'
          : '送信失敗：' + error.message, true);
      }
    }
    async function download() {
      try {
        const remote = await client().get();
        if (remote.data === null) {
          status('クラウドにデータがありません。端末のデータは変更していません。', true);
          return;
        }
        const checked = window.MusicPromptResearchValidator.validateEnvelope(remote.data);
        if (!checked.valid) throw new Error('SYNC_REMOTE_DATA_INVALID');
        if (!confirm(
          'クラウドのデータ（revision ' + remote.revision + '、' +
          remote.data.records.length + '件）で、この端末の研究データを置き換えます。' +
          '現在の端末データは復旧用バックアップに退避します。続けますか？'
        )) return;
        const local = Store.create().exportJSON();
        localStorage.setItem(BACKUP_KEY, local);
        Store.create().restore(JSON.stringify(remote.data), 'replace');
        status('クラウドから復元しました。revision ' + remote.revision +
          '。端末側の復旧用バックアップも保存しました。');
      } catch (error) {
        status('復元失敗：' + error.message + '。端末内データは変更していません。', true);
      }
    }
    nav.addEventListener('click', event => {
      if (!event.target.closest('[data-page="sync"]')) return;
      event.preventDefault();
      nav.querySelectorAll('button').forEach(item =>
        item.setAttribute('aria-current', item === button ? 'true' : 'false'));
      render();
    }, true);
    window.MusicPromptResearchSyncUI = { render };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
