/* table-pad notes: turns the current table into study notes (cards with status, memo, summary) and exports them. Device only. */
(function () {
'use strict';
if (window.__tpNotes) return;
window.__tpNotes = 1;
var KEY = 'tp-notes-v1', ST = ['未', '覚えた', 'あやしい', 'わからない'];
var N = { filter: 'all', q: '', dlg: null };
function tbl() { try { var x = window.__tpFx; return x && typeof x.cur === 'function' ? x.cur() || null : null; } catch (e) { return null; } }
function h(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function load() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } }
function put(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); return true; } catch (e) { alert('ノートを保存できませんでした。端末の保存容量を確認してください。'); return false; } }
function grid(t) {
  var rows = t.d || [], off = t.header ? 1 : 0, head = t.header ? rows[0] || [] : [];
  var out = [];
  for (var r = off; r < rows.length; r++) {
    var row = rows[r].map(function (c) { return String(c == null ? '' : c); });
    var first = row[0].trim();
    if (!first || /^進捗$/.test(first) || first.charAt(0) === '=') continue;
    var hi = (/^[0-9０-９]{1,3}$/.test(first) && row[1] && row[1].trim() && row[1].trim().charAt(0) !== '=') ? 1 : 0;
    var parts = [];
    row.forEach(function (c, i) { if (i === hi || (hi === 1 && i === 0) || !c.trim() || c.trim().charAt(0) === '=') return; parts.push({ k: (head[i] || ('列' + (i + 1))), v: c.trim() }); });
    out.push({ key: (first + '|' + row[hi].trim()).slice(0, 80), title: row[hi].trim(), parts: parts });
  }
  return out;
}
function rec(all, t) { return all[t.id] || (all[t.id] = { rows: {}, sum: '', at: 0 }); }
function stat(r, key) { return (r.rows[key] && r.rows[key].s) || 0; }
function md(t, cards, r) {
  var o = ['# ' + t.title + '（学習ノート）', ''];
  if (r.sum && r.sum.trim()) o.push('## まとめ', '', r.sum.trim(), '');
  o.push('## 項目', '');
  cards.forEach(function (c) {
    var x = r.rows[c.key] || {};
    o.push('### ' + c.title + (x.s ? '　[' + ST[x.s] + ']' : ''));
    c.parts.forEach(function (p) { o.push('- ' + p.k + '：' + p.v.replace(/\n/g, ' ')); });
    if (x.m && x.m.trim()) o.push('- 自分のメモ：' + x.m.trim().replace(/\n/g, ' '));
    o.push('');
  });
  return o.join('\n');
}
function save(name, text, type) {
  var b = new Blob([text], { type: type }), a = document.createElement('a');
  a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function draw() {
  var t = tbl(), d = N.dlg;
  if (!t) { d.querySelector('[data-b]').innerHTML = '<div style="color:var(--dim)">表を開いてから、押してください。</div>'; return; }
  var all = load(), r = rec(all, t), cards = grid(t), cnt = [0, 0, 0, 0];
  cards.forEach(function (c) { cnt[stat(r, c.key)]++; });
  var q = N.q.trim().toLowerCase();
  var shown = cards.filter(function (c) {
    if (N.filter !== 'all' && String(stat(r, c.key)) !== N.filter) return false;
    if (!q) return true;
    return (c.title + c.parts.map(function (p) { return p.k + p.v; }).join('')).toLowerCase().indexOf(q) >= 0;
  });
  var s = '<div style="font-size:13px;color:var(--dim);margin-bottom:6px">「' + h(t.title) + '」 ' + cards.length + ' 項目 ／ 覚えた ' + cnt[1] + '・あやしい ' + cnt[2] + '・わからない ' + cnt[3] + '・未 ' + cnt[0] + '</div>';
  s += '<div style="height:6px;background:var(--p2);border-radius:4px;overflow:hidden;margin-bottom:8px"><div style="height:100%;width:' + (cards.length ? Math.round(cnt[1] / cards.length * 100) : 0) + '%;background:var(--gold)"></div></div>';
  s += '<div class="chips" style="margin:6px 0">' + [['all', 'すべて']].concat(ST.map(function (n, i) { return [String(i), n]; })).map(function (f) { return '<button class="chip' + (N.filter === f[0] ? ' on' : '') + '" data-nf="' + f[0] + '">' + f[1] + '</button>'; }).join('') + '</div>';
  s += '<input type="search" data-nq placeholder="ノートの中を探す" value="' + h(N.q) + '" style="width:100%;margin:4px 0 8px">';
  s += '<details' + (r.sum ? ' open' : '') + ' style="margin-bottom:8px"><summary style="cursor:pointer;font-weight:700">📝 この表のまとめ（自分の言葉で）</summary><textarea data-sum rows="4" style="width:100%;margin-top:6px" placeholder="覚え方、つまずいた点、全体の整理など">' + h(r.sum) + '</textarea></details>';
  if (!shown.length) s += '<div style="color:var(--dim)">' + (cards.length ? '条件に合う項目がありません。' : 'ノートにできる行がありません。') + '</div>';
  shown.forEach(function (c) {
    var x = r.rows[c.key] || {}, st = x.s || 0, col = st === 1 ? '#3fb950' : st === 2 ? '#d29922' : st === 3 ? '#f85149' : 'var(--bd)';
    s += '<div style="border:1px solid var(--bd);border-left:4px solid ' + col + ';border-radius:12px;background:var(--p2);padding:10px 12px;margin:8px 0" data-card="' + h(c.key) + '">';
    s += '<div style="font-weight:700;font-size:16px;word-break:break-word">' + h(c.title) + '</div>';
    c.parts.forEach(function (p) { s += '<div style="font-size:14px;line-height:1.7;word-break:break-word"><span style="color:var(--dim);font-size:12px">' + h(p.k) + '</span>　' + h(p.v).replace(/\n/g, '<br>') + '</div>'; });
    s += '<div class="chips" style="margin:8px 0 4px">' + ST.map(function (n, i) { return '<button class="chip' + (st === i ? ' on' : '') + '" data-ns="' + i + '">' + n + '</button>'; }).join('') + '</div>';
    s += '<textarea data-nm rows="2" style="width:100%" placeholder="自分のメモ">' + h(x.m || '') + '</textarea></div>';
  });
  d.querySelector('[data-b]').innerHTML = s;
}
function build() {
  var d = document.createElement('dialog');
  d.id = 'tpNotes';
  d.innerHTML = '<div style="font-weight:700;margin-bottom:8px">📓 学習ノート（いまの表から）</div><div data-b style="max-height:62vh;overflow:auto;-webkit-overflow-scrolling:touch"></div>' +
    '<div class="chips" style="margin-top:10px"><button class="chip" data-x="md">Markdownで書き出す</button><button class="chip" data-x="qr">quick-ref用JSON</button><button class="chip" data-x="reset">ノートを消す</button><button class="chip pri" data-x="close">閉じる</button></div>';
  document.body.appendChild(d);
  d.addEventListener('click', function (e) {
    var t = tbl(); if (!t) return;
    var b = e.target.closest('button'); if (!b) return;
    var all = load(), r = rec(all, t);
    if (b.dataset.nf != null) { N.filter = b.dataset.nf; draw(); return; }
    if (b.dataset.ns != null) {
      var card = b.closest('[data-card]'), k = card.dataset.card, x = r.rows[k] || (r.rows[k] = {});
      x.s = +b.dataset.ns; r.at = Date.now(); if (put(all)) draw(); return;
    }
    var a = b.dataset.x; if (!a) return;
    if (a === 'close') { d.close(); return; }
    var cards = grid(t), safe = t.title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 30) || 'table';
    if (a === 'md') save('ノート_' + safe + '.md', md(t, cards, r), 'text/markdown');
    if (a === 'qr') {
      var now = Date.now(), text = md(t, cards, r);
      save('quick-ref用_' + safe + '.json', JSON.stringify({ items: [{ id: 'tpnote-' + t.id, title: ('学習ノート：' + t.title).slice(0, 60), tags: ['学習ノート'], url: '', sensitive: false, body: h(text).replace(/\n/g, '<br>'), fields: [], encBody: null, encFields: null, createdAt: now, updatedAt: now }], attachments: [] }, null, 1), 'application/json');
    }
    if (a === 'reset' && confirm('この表のノート（状態・メモ・まとめ）を消します。表のデータは消えません。')) { delete all[t.id]; if (put(all)) draw(); }
  });
  d.addEventListener('input', function (e) {
    var t = tbl(); if (!t) return;
    var all = load(), r = rec(all, t);
    if (e.target.matches('[data-nq]')) { N.q = e.target.value; clearTimeout(N.tq); N.tq = setTimeout(function () { var p = d.querySelector('[data-nq]'); draw(); var n = d.querySelector('[data-nq]'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 250); return; }
    if (e.target.matches('[data-sum]')) { r.sum = e.target.value; r.at = Date.now(); put(all); return; }
    if (e.target.matches('[data-nm]')) { var k = e.target.closest('[data-card]').dataset.card, x = r.rows[k] || (r.rows[k] = {}); x.m = e.target.value; r.at = Date.now(); put(all); }
  });
  return d;
}
function open() {
  if (!tbl()) { alert('先に表を開いてください。'); return; }
  if (!N.dlg) N.dlg = build();
  N.filter = 'all'; N.q = '';
  draw();
  N.dlg.showModal();
}
function start() {
  var anchor = document.getElementById('cdB');
  if (!anchor || document.getElementById('nbB')) return;
  var b = document.createElement('button'); b.id = 'nbB'; b.textContent = '📓 ノート'; b.onclick = open;
  anchor.parentNode.insertBefore(b, anchor.nextSibling);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
