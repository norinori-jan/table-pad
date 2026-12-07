/* table-pad: 構文ブロック（当てはめるだけでコマンドができる画面）
   PowerShell / SQL / 表の数式 / Git / Linux / 正規表現。
   単独で動く1ファイル。外部へ通信しません。画面でコマンドは実行しません。 */
(function () {
  'use strict';
  if (window.__tpSyntaxBlocks) return;
  window.__tpSyntaxBlocks = true;

  /* ---------- 入力の検査（危険な文字を通さない） ---------- */
  var ID_RE = /^[\p{L}\p{N}_.\-*]+$/u;
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function shq(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }          // sh用
  function sq(s) { return String(s).replace(/'/g, "''"); }                          // PowerShell / SQL 用
  function lit(v) { return /^-?\d+(\.\d+)?$/.test(v) ? v : "'" + sq(v) + "'"; }     // 数字ならそのまま、文字なら引用
  function P(k, label, type, def, o) { var p = { k: k, label: label, type: type, def: def }; if (o) for (var i in o) p[i] = o[i]; return p; }

  // 1つの値を、型に応じて検査し、{ok, v, err} を返す
  function check(p, raw) {
    var v = raw == null ? '' : String(raw), r = { ok: true, v: v, err: '' };
    if (/[\r\n\u0000]/.test(v)) { r.ok = false; r.err = p.label + 'に改行は使えません'; r.v = String(p.def); return r; }
    if (p.type === 'num') {
      var n = Number(v);
      if (v === '' || !isFinite(n) || Math.floor(n) !== n || n < p.min || n > p.max) { r.ok = false; r.err = p.label + 'は' + p.min + '〜' + p.max + 'の整数にしてください'; r.v = String(p.def); }
    } else if (p.type === 'url') {
      if (!/^https?:\/\/[^\s'"`$\\]+$/.test(v)) { r.ok = false; r.err = p.label + 'は http:// か https:// で始まる、空白のない文字列にしてください'; r.v = String(p.def); }
    } else if (p.type === 'var') {
      if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(v)) { r.ok = false; r.err = p.label + 'は英数字と _ だけ（先頭は英字）にしてください'; r.v = String(p.def); }
    } else if (p.type === 'urls') {
      if (!/^https?:\/\/[^\s"'`\\]+$/.test(v)) { r.ok = false; r.err = p.label + 'は http:// か https:// で始まる、空白のない文字列にしてください'; r.v = String(p.def); }
    } else if (p.type === 'id') {
      if (!ID_RE.test(v)) { r.ok = false; r.err = p.label + 'は文字・数字・_ . - * だけにしてください'; r.v = String(p.def); }
    } else if (p.type === 'sel') {
      var okv = (p.opts || []).some(function (o) { return (Array.isArray(o) ? o[0] : o) === v; });
      if (!okv) { r.ok = false; r.err = p.label + 'が選択肢にありません'; r.v = String(p.def); }
    } else if (p.type === 'text' || p.type === 'sh' || p.type === 'raw' || p.type === 'str') {
      if (v === '' && !p.empty) { r.ok = false; r.err = p.label + 'が空です'; r.v = String(p.def); }
      if (v.length > 300) { r.ok = false; r.err = p.label + 'は300文字までです'; r.v = String(p.def); }
    }
    return r;
  }
  function conv(p, v) {
    if (p.type === 'sh' || p.type === 'url') return v === '' ? '' : /^[A-Za-z0-9_.\/~=:@%+,-]+$/.test(v) ? v : shq(v);
    if (p.type === 'str' || p.type === 'urls') return JSON.stringify(v);
    if (p.type === 'text') return sq(v);
    return v;
  }
  function fill(tpl, params, vals, errs) {
    var map = {};
    params.forEach(function (p) {
      var c = check(p, vals[p.k] == null ? p.def : vals[p.k]);
      if (!c.ok) errs.push(c.err);
      map[p.k] = conv(p, c.v);
      map[p.k + '#raw'] = c.v;
    });
    return tpl.replace(/\{([A-Za-z0-9_#]+)\}/g, function (_, k) { return map[k] != null ? map[k] : ''; });
  }
  function plist(d, vals) { return typeof d.params === 'function' ? d.params(vals || {}) : (d.params || []); }

  /* ---------- 言語ごとの定義 ---------- */
  var OPS_PS = [['-eq', '-eq（等しい）'], ['-ne', '-ne（等しくない）'], ['-gt', '-gt（より大きい）'], ['-lt', '-lt（より小さい）'], ['-ge', '-ge（以上）'], ['-le', '-le（以下）'], ['-like', '-like（含む：*で指定）'], ['-match', '-match（正規表現）']];
  var OPS_SQL = [['=', '='], ['<>', '<>（等しくない）'], ['>', '>'], ['<', '<'], ['>=', '>='], ['<=', '<='], ['LIKE', 'LIKE（部分一致：%で指定）']];

  var PS = {
    id: 'ps', name: 'PowerShell', join: ' | ', note: 'この画面では実行しません。コピーして PowerShell に貼ります。ここの部品は読み取り中心です。ファイルを書き出す部品は、行き先を確認してから使ってください。',
    tpls: [
      { id: 'ps1', t: 'フォルダーのファイルを新しい順に', params: [P('path', 'フォルダー', 'text', 'C:\\Users'), P('n', '件数', 'num', 20, { min: 1, max: 1000 })], out: "Get-ChildItem -Path '{path}' -File -Recurse -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First {n} FullName, Length, LastWriteTime" },
      { id: 'ps2', t: '大きいファイルの上位', params: [P('path', 'フォルダー', 'text', 'C:\\Users'), P('n', '件数', 'num', 20, { min: 1, max: 1000 })], out: "Get-ChildItem -Path '{path}' -File -Recurse -ErrorAction SilentlyContinue | Sort-Object Length -Descending | Select-Object -First {n} FullName, Length" },
      { id: 'ps3', t: 'CPUを使っているプロセス', params: [P('n', '件数', 'num', 10, { min: 1, max: 200 })], out: 'Get-Process | Sort-Object CPU -Descending | Select-Object -First {n} Name, Id, CPU' },
      { id: 'ps4', t: '止まっているサービス', params: [P('st', '状態', 'sel', 'Stopped', { opts: ['Stopped', 'Running'] })], out: "Get-Service | Where-Object { $_.Status -eq '{st}' } | Select-Object Name, DisplayName, Status" },
      { id: 'ps5', t: 'CSVを読み、列の値で絞る', params: [P('path', 'CSVのパス', 'text', 'C:\\data\\list.csv'), P('col', '列名', 'id', 'Name'), P('op', '比べ方', 'sel', '-eq', { opts: OPS_PS }), P('val', '値', 'text', 'abc')], out: "Import-Csv -Path '{path}' | Where-Object { $_.{col} {op} '{val}' }" },
      { id: 'ps6', t: 'テキストの中から文字列を探す', params: [P('path', 'ファイルまたはフォルダー\\*', 'text', 'C:\\logs\\*.log'), P('pat', '探す文字', 'text', 'error')], out: "Select-String -Path '{path}' -Pattern '{pat}' -SimpleMatch | Select-Object -First 100 Path, LineNumber, Line" },
      { id: 'ps7', t: 'ファイルのハッシュを調べる', params: [P('path', 'ファイル', 'text', 'C:\\data\\file.zip')], out: "Get-FileHash -Path '{path}' -Algorithm SHA256" },
      { id: 'ps8', t: '直近のイベントログ（番号指定）', params: [P('log', 'ログ', 'sel', 'Security', { opts: ['Security', 'System', 'Application'] }), P('id', 'イベントID', 'num', 4625, { min: 1, max: 99999 }), P('h', '何時間さかのぼる', 'num', 24, { min: 1, max: 720 })], out: "Get-WinEvent -FilterHashtable @{LogName='{log}'; Id={id}; StartTime=(Get-Date).AddHours(-{h})} | Select-Object -First 50 TimeCreated, Id, Message" },
      { id: 'ps9', t: '列ごとの件数を数える', params: [P('path', 'CSVのパス', 'text', 'C:\\data\\list.csv'), P('col', '列名', 'id', 'Dept')], out: "Import-Csv -Path '{path}' | Group-Object {col} | Sort-Object Count -Descending | Select-Object Name, Count" }
    ],
    blocks: [
      { id: 'src_gci', kind: 'src', t: 'ファイルを列挙', params: [P('path', 'フォルダー', 'text', 'C:\\Users'), P('rec', '下のフォルダーも', 'sel', '-Recurse', { opts: [['-Recurse', 'はい'], ['', 'いいえ']], empty: true })], out: "Get-ChildItem -Path '{path}' -File {rec} -ErrorAction SilentlyContinue" },
      { id: 'src_proc', kind: 'src', t: 'プロセスの一覧', params: [], out: 'Get-Process' },
      { id: 'src_svc', kind: 'src', t: 'サービスの一覧', params: [], out: 'Get-Service' },
      { id: 'src_csv', kind: 'src', t: 'CSVを読む', params: [P('path', 'CSVのパス', 'text', 'C:\\data\\list.csv')], out: "Import-Csv -Path '{path}'" },
      { id: 'src_txt', kind: 'src', t: 'テキストを読む', params: [P('path', 'ファイル', 'text', 'C:\\logs\\app.log')], out: "Get-Content -Path '{path}'" },
      { id: 'src_evt', kind: 'src', t: 'イベントログを読む', params: [P('log', 'ログ', 'sel', 'Security', { opts: ['Security', 'System', 'Application'] }), P('id', 'イベントID', 'num', 4625, { min: 1, max: 99999 }), P('h', '何時間さかのぼる', 'num', 24, { min: 1, max: 720 })], out: "Get-WinEvent -FilterHashtable @{LogName='{log}'; Id={id}; StartTime=(Get-Date).AddHours(-{h})}" },
      { id: 'st_where', kind: 'stage', t: '絞り込む', params: [P('prop', '項目名', 'id', 'Name'), P('op', '比べ方', 'sel', '-like', { opts: OPS_PS }), P('val', '値', 'text', '*abc*')], build: function (m) { var v = m['val#raw']; var isn = /^-?\d+(\.\d+)?$/.test(v); return 'Where-Object { $_.' + m.prop + ' ' + m.op + ' ' + (isn ? v : "'" + sq(v) + "'") + ' }'; } },
      { id: 'st_sel', kind: 'stage', t: '項目を選ぶ', params: [P('props', '項目名（カンマ区切り）', 'text', 'Name, Length')], build: function (m) { var parts = m['props#raw'].split(',').map(function (x) { return x.trim(); }).filter(Boolean); return 'Select-Object ' + parts.join(', '); }, vet: function (m, errs) { m['props#raw'].split(',').forEach(function (x) { if (x.trim() && !ID_RE.test(x.trim())) errs.push('項目名は文字・数字・_ . - * だけにしてください'); }); } },
      { id: 'st_sort', kind: 'stage', t: '並べ替える', params: [P('prop', '項目名', 'id', 'Length'), P('d', '順序', 'sel', '-Descending', { opts: [['-Descending', '大きい順'], ['', '小さい順']], empty: true })], out: 'Sort-Object {prop} {d}' },
      { id: 'st_grp', kind: 'stage', t: 'グループ分けして数える', params: [P('prop', '項目名', 'id', 'Name')], out: 'Group-Object {prop} | Select-Object Name, Count' },
      { id: 'st_first', kind: 'stage', t: '先頭のN件', params: [P('n', '件数', 'num', 20, { min: 1, max: 100000 })], out: 'Select-Object -First {n}' },
      { id: 'st_meas', kind: 'stage', t: '件数・合計を出す', params: [P('prop', '合計する項目', 'id', 'Length')], out: 'Measure-Object -Property {prop} -Sum -Average -Maximum' },
      { id: 'st_fmt', kind: 'stage', t: '表で見やすく', params: [], out: 'Format-Table -AutoSize' },
      { id: 'st_exp', kind: 'stage', t: 'CSVに書き出す（新しいファイルを作る）', params: [P('path', '書き出し先', 'text', 'C:\\data\\out.csv')], out: "Export-Csv -Path '{path}' -NoTypeInformation -Encoding UTF8", warn: true }
    ]
  };

  var SQL = {
    id: 'sql', name: 'SQL', note: 'この画面では実行しません。まず SELECT で件数を確かめてから、変更の文に進みます。UPDATE・DELETE は必ず WHERE をつけます。アプリのコードに値を直接つなげず、プレースホルダー（?）を使います。',
    tpls: [
      { id: 'q1', t: '上位N件を見る', params: [P('tbl', 'テーブル', 'id', 'users'), P('n', '件数', 'num', 20, { min: 1, max: 100000 })], out: 'SELECT *\nFROM {tbl}\nLIMIT {n};' },
      { id: 'q2', t: '条件で絞る', params: [P('tbl', 'テーブル', 'id', 'users'), P('col', '列', 'id', 'status'), P('op', '比べ方', 'sel', '=', { opts: OPS_SQL }), P('val', '値', 'text', 'active')], build: function (m) { return 'SELECT *\nFROM ' + m.tbl + '\nWHERE ' + m.col + ' ' + m.op + ' ' + lit(m['val#raw']) + ';'; } },
      { id: 'q3', t: '件数を数える', params: [P('tbl', 'テーブル', 'id', 'users')], out: 'SELECT COUNT(*) AS cnt\nFROM {tbl};' },
      { id: 'q4', t: 'グループごとに集計', params: [P('tbl', 'テーブル', 'id', 'orders'), P('g', 'グループの列', 'id', 'customer_id'), P('f', '集計', 'sel', 'SUM', { opts: ['SUM', 'AVG', 'MAX', 'MIN'] }), P('col', '集計する列', 'id', 'amount')], out: 'SELECT {g}, {f}({col}) AS total\nFROM {tbl}\nGROUP BY {g}\nORDER BY total DESC;' },
      { id: 'q5', t: '重複を見つける', params: [P('tbl', 'テーブル', 'id', 'users'), P('col', '列', 'id', 'email')], out: 'SELECT {col}, COUNT(*) AS cnt\nFROM {tbl}\nGROUP BY {col}\nHAVING COUNT(*) > 1\nORDER BY cnt DESC;' },
      { id: 'q6', t: '2つの表を結合', params: [P('a', '左のテーブル', 'id', 'orders'), P('b', '右のテーブル', 'id', 'customers'), P('ak', '左の結合列', 'id', 'customer_id'), P('bk', '右の結合列', 'id', 'id')], out: 'SELECT a.*, b.*\nFROM {a} AS a\nINNER JOIN {b} AS b ON a.{ak} = b.{bk}\nLIMIT 100;' },
      { id: 'q7', t: '期間で絞る', params: [P('tbl', 'テーブル', 'id', 'logs'), P('col', '日時の列', 'id', 'created_at'), P('from', '開始（YYYY-MM-DD）', 'text', '2026-12-01'), P('to', '終了（YYYY-MM-DD）', 'text', '2026-12-07')], out: "SELECT *\nFROM {tbl}\nWHERE {col} BETWEEN '{from}' AND '{to}'\nORDER BY {col};" },
      { id: 'q8', t: '空（NULL）の行を探す', params: [P('tbl', 'テーブル', 'id', 'users'), P('col', '列', 'id', 'email')], out: 'SELECT *\nFROM {tbl}\nWHERE {col} IS NULL;' },
      { id: 'q9', t: '変更する（UPDATE：WHERE必須）', warn: true, params: [P('tbl', 'テーブル', 'id', 'users'), P('col', '変える列', 'id', 'status'), P('val', '新しい値', 'text', 'inactive'), P('wc', '絞る列', 'id', 'id'), P('wv', '絞る値', 'text', '1')], build: function (m) { return 'UPDATE ' + m.tbl + '\nSET ' + m.col + ' = ' + lit(m['val#raw']) + '\nWHERE ' + m.wc + ' = ' + lit(m['wv#raw']) + ';'; } },
      { id: 'q10', t: '削除する（DELETE：WHERE必須）', warn: true, params: [P('tbl', 'テーブル', 'id', 'sessions'), P('wc', '絞る列', 'id', 'id'), P('wv', '絞る値', 'text', '1')], build: function (m) { return 'DELETE FROM ' + m.tbl + '\nWHERE ' + m.wc + ' = ' + lit(m['wv#raw']) + ';'; } }
    ],
    blocks: [
      { id: 'b_sel', kind: 'SELECT', t: 'SELECT（取り出す列）', params: [P('cols', '列（カンマ区切り、全部は *）', 'text', '*')], vet: function (m, e) { m['cols#raw'].split(',').forEach(function (x) { x = x.trim(); if (x !== '*' && !/^[\p{L}\p{N}_.*()]+( AS [\p{L}\p{N}_]+)?$/u.test(x)) e.push('列は名前・COUNT(*)・SUM(列) の形にしてください'); }); }, build: function (m) { return m['cols#raw'].split(',').map(function (x) { return x.trim(); }).join(', '); } },
      { id: 'b_from', kind: 'FROM', t: 'FROM（どの表から）', params: [P('tbl', 'テーブル', 'id', 'users')], out: '{tbl}' },
      { id: 'b_join', kind: 'JOIN', t: 'JOIN（別の表をつなぐ）', params: [P('jt', '種類', 'sel', 'INNER JOIN', { opts: ['INNER JOIN', 'LEFT JOIN'] }), P('tbl', 'テーブル', 'id', 'customers'), P('l', '左の列（表名.列）', 'id', 'users.id'), P('r', '右の列（表名.列）', 'id', 'customers.user_id')], out: '{jt} {tbl} ON {l} = {r}' },
      { id: 'b_where', kind: 'WHERE', t: 'WHERE（絞る条件）', params: [P('conj', '前の条件と', 'sel', 'AND', { opts: ['AND', 'OR'] }), P('col', '列', 'id', 'status'), P('op', '比べ方', 'sel', '=', { opts: OPS_SQL }), P('val', '値', 'text', 'active')], build: function (m) { return m.col + ' ' + m.op + ' ' + lit(m['val#raw']); } },
      { id: 'b_grp', kind: 'GROUP BY', t: 'GROUP BY（グループ分け）', params: [P('cols', '列', 'id', 'status')], out: '{cols}' },
      { id: 'b_having', kind: 'HAVING', t: 'HAVING（集計の結果で絞る）', params: [P('f', '集計', 'sel', 'COUNT', { opts: ['COUNT', 'SUM', 'AVG', 'MAX', 'MIN'] }), P('col', '列（COUNTは * 可）', 'id', '*'), P('op', '比べ方', 'sel', '>', { opts: OPS_SQL.slice(0, 6) }), P('n', '数', 'num', 1, { min: -999999999, max: 999999999 })], out: '{f}({col}) {op} {n}' },
      { id: 'b_order', kind: 'ORDER BY', t: 'ORDER BY（並べ替え）', params: [P('col', '列', 'id', 'created_at'), P('d', '順序', 'sel', 'DESC', { opts: [['DESC', '大きい・新しい順'], ['ASC', '小さい・古い順']] })], out: '{col} {d}' },
      { id: 'b_limit', kind: 'LIMIT', t: 'LIMIT（先頭のN件）', params: [P('n', '件数', 'num', 100, { min: 1, max: 1000000 })], out: '{n}' }
    ]
  };

  var FXFALLBACK = [['SUM', '集計', 'SUM(範囲)', '合計', '=SUM(B2:B9)'], ['AVERAGE', '集計', 'AVERAGE(範囲)', '平均', '=AVERAGE(B2:B9)'], ['COUNT', '集計', 'COUNT(範囲)', '数字のセルの個数', '=COUNT(B2:B9)'], ['IF', '条件', 'IF(条件, 真の値, 偽の値)', '条件で分ける', '=IF(B2>100,"高","低")'], ['SUMIF', '条件', 'SUMIF(条件の範囲, 条件, 合計の範囲)', '条件に合う合計', '=SUMIF(A2:A9,"営業",B2:B9)']];
  function fxList() { try { var x = window.__tpFx; if (x && x.FXH && x.FXH.length) return x.FXH; } catch (e) { } return FXFALLBACK; }
  function fxArgs(syntax) { var m = /\(([^)]*)\)/.exec(syntax || ''); if (!m || !m[1].trim()) return []; return m[1].split(',').map(function (x) { return x.trim().replace(/…|\.\.\./g, '').trim() || '値'; }); }
  function fxSyn(name) { var l = fxList(); for (var i = 0; i < l.length; i++) if (l[i][0] === name) return l[i]; return null; }
  function fxNames() { return fxList().map(function (x) { return x[0]; }); }
  function fxDefaults(ex, n) { var m = /\(([\s\S]*)\)\s*$/.exec(ex || ''); if (!m) return []; var out = [], depth = 0, cur = '', q = false; for (var i = 0; i < m[1].length; i++) { var c = m[1][i]; if (c === '"') q = !q; if (!q && c === '(') depth++; if (!q && c === ')') depth--; if (!q && depth === 0 && c === ',') { out.push(cur.trim()); cur = ''; } else cur += c; } out.push(cur.trim()); return out.slice(0, n); }
  function fxParams(vals, key) {
    var name = vals[key || 'fn'] || 'SUM'; var row = fxSyn(name) || fxSyn('SUM') || FXFALLBACK[0];
    var args = fxArgs(row[2]); var defs = fxDefaults(row[4], args.length);
    var ps = [P(key || 'fn', '関数', 'sel', 'SUM', { opts: fxNames(), search: true })];
    args.forEach(function (a, i) { ps.push(P('a' + i, a, 'raw', defs[i] || '', { empty: true, hint: true })); });
    return ps;
  }
  function fxBuild(m, vals, key) {
    var name = m[key || 'fn'] || (vals && vals[key || 'fn']) || 'SUM'; var row = fxSyn(name); var args = fxArgs(row ? row[2] : '');
    var defs = fxDefaults(row ? row[4] : '', args.length);
    var parts = args.map(function (_, i) { return (vals && vals['a' + i] != null ? vals['a' + i] : (defs[i] || '')).toString().trim(); });
    while (parts.length && parts[parts.length - 1] === '') parts.pop();
    return name + '(' + parts.join(', ') + ')';
  }
  var FX = {
    id: 'fx', name: '表の数式', note: 'table-pad のセルに入れる数式です。範囲は B2:B9 のように、または列の見出し名（金額 など）で書けます。「セルに入れる」で、選んでいるセルに入ります。',
    dynamic: true,
    tpls: [], blocks: [
      { id: 'f_fn', kind: 'base', t: '関数', params: function (v) { return fxParams(v, 'fn'); }, dyn: function (m, v) { return fxBuild(m, v, 'fn'); } },
      { id: 'f_round', kind: 'wrap', t: '丸める（ROUND）', params: [P('n', '小数点以下の桁', 'num', 0, { min: 0, max: 15 })], wrap: function (x, m) { return 'ROUND(' + x + ', ' + m.n + ')'; } },
      { id: 'f_err', kind: 'wrap', t: 'エラーのとき別の値（IFERROR）', params: [P('v', 'エラー時の値', 'raw', '""', { empty: false })], wrap: function (x, m) { return 'IFERROR(' + x + ', ' + m.v + ')'; } },
      { id: 'f_abs', kind: 'wrap', t: '絶対値（ABS）', params: [], wrap: function (x) { return 'ABS(' + x + ')'; } },
      { id: 'f_op', kind: 'wrap', t: '計算を足す（＋−×÷）', params: [P('op', '演算', 'sel', '*', { opts: [['+', '＋'], ['-', '−'], ['*', '×'], ['/', '÷']] }), P('v', '数または参照', 'raw', '1.1', { empty: false })], wrap: function (x, m) { return '(' + x + ') ' + m.op + ' ' + m.v; } }
    ]
  };


  var R = function (id, t, params, out) { return { id: id, t: t, params: params, out: out }; };
  var RW = function (k, label, def) { return P(k, label, 'raw', def, { empty: false }); };
  FX.tpls = [
    R('x1', '条件に合う合計（SUMIF）', [RW('r', '条件の範囲', 'A2:A9'), RW('c', '条件', '"営業"'), RW('s', '合計する範囲', 'B2:B9')], 'SUMIF({r}, {c}, {s})'),
    R('x2', '2つの条件に合う合計（SUMIFS）', [RW('s', '合計する範囲', 'C2:C9'), RW('r1', '条件の範囲1', 'A2:A9'), RW('c1', '条件1', '"営業"'), RW('r2', '条件の範囲2', 'B2:B9'), RW('c2', '条件2', '">=100"')], 'SUMIFS({s}, {r1}, {c1}, {r2}, {c2})'),
    R('x3', '条件に合う件数（COUNTIF）', [RW('r', '範囲', 'A2:A9'), RW('c', '条件', '"営業"')], 'COUNTIF({r}, {c})'),
    R('x4', '重複の目印', [RW('r', '範囲', 'A$2:A$9'), RW('c', 'このセル', 'A2')], 'IF(COUNTIF({r}, {c}) > 1, "重複", "")'),
    R('x5', '順位をつける', [RW('v', '値のセル', 'B2'), RW('r', '範囲', 'B$2:B$9')], 'RANK({v}, {r}, 0)'),
    R('x6', '見つからないとき空にする検索（VLOOKUP）', [RW('k', '探す値', 'A2'), RW('r', '表の範囲', 'E$2:G$20'), RW('n', '返す列の番号', '2')], 'IFERROR(VLOOKUP({k}, {r}, {n}, FALSE), "")'),
    R('x7', '検索して返す（XLOOKUP）', [RW('k', '探す値', 'A2'), RW('f', '探す範囲', 'E$2:E$20'), RW('r', '返す範囲', 'F$2:F$20')], 'XLOOKUP({k}, {f}, {r}, "なし")'),
    R('x8', '税込み金額', [RW('v', '税抜きのセル', 'B2'), RW('t', '税率', '0.1')], 'ROUND({v} * (1 + {t}), 0)'),
    R('x9', '達成率（0で割らない）', [RW('a', '実績', 'B2'), RW('b', '目標', 'C2')], 'IFERROR({a} / {b}, 0)'),
    R('x10', '前月比の増減率', [RW('n', '今月', 'C2'), RW('p', '前月', 'B2')], 'IFERROR(({n} - {p}) / {p}, 0)'),
    R('x11', '年齢・経過年', [RW('d', '開始日のセル', 'B2')], 'DATEDIF({d}, TODAY(), "Y")'),
    R('x12', '月末の日付', [RW('d', '日付のセル', 'B2')], 'EOMONTH({d}, 0)'),
    R('x13', '平均との差', [RW('v', '値のセル', 'B2'), RW('r', '範囲', 'B$2:B$9')], '{v} - AVERAGE({r})'),
    R('x14', '空のとき別の値', [RW('c', 'セル', 'B2'), RW('a', '空のときの値', '0')], 'IF(ISBLANK({c}), {a}, {c})')
  ];

  var GIT = {
    id: 'git', name: 'Git', join: ' && ', note: 'push・reset・clean など、戻しにくい操作には ⚠ をつけています。実行の前に、git status で今の状態を確かめます。',
    tpls: [
      { id: 'g1', t: '今の状態を見る', params: [], out: 'git status -sb' },
      { id: 'g2', t: 'ログを短く見る', params: [P('n', '件数', 'num', 10, { min: 1, max: 1000 })], out: 'git log --oneline --decorate -n {n}' },
      { id: 'g3', t: '変更の中身を見る', params: [P('f', 'ファイル（空なら全体）', 'sh', 'index.html', { empty: true })], out: 'git diff -- {f}' },
      { id: 'g4', t: '追加して記録する', params: [P('f', 'ファイル', 'sh', 'index.html'), P('m', 'メッセージ', 'sh', 'fix: update')], out: 'git add -- {f} && git commit -m {m}' },
      { id: 'g5', t: '新しいブランチで作業', params: [P('b', 'ブランチ名', 'sh', 'feature/new')], out: 'git switch -c {b}' },
      { id: 'g6', t: '直前の記録のメッセージを直す（未pushのみ）', warn: true, params: [P('m', '新しいメッセージ', 'sh', 'fix: update')], out: 'git commit --amend -m {m}' },
      { id: 'g7', t: 'ファイルの変更を元に戻す', warn: true, params: [P('f', 'ファイル', 'sh', 'index.html')], out: 'git restore -- {f}' },
      { id: 'g8', t: '誰がいつ変えたか（行ごと）', params: [P('f', 'ファイル', 'sh', 'index.html')], out: 'git blame -- {f}' },
      { id: 'g9', t: '変更を一時退避', params: [P('m', '名前', 'sh', 'wip')], out: 'git stash push -m {m}' },
      { id: 'g10', t: '最新を取り込む（早送りのみ）', params: [P('b', 'ブランチ', 'sh', 'main')], out: 'git pull --ff-only origin {b}' },
      { id: 'g11', t: '送る（push）', warn: true, params: [P('b', 'ブランチ', 'sh', 'main')], out: 'git push origin {b}' },
      { id: 'g12', t: '特定の記録を打ち消す（revert）', warn: true, params: [P('h', '記録のID', 'sh', 'abc1234')], out: 'git revert {h}' }
    ],
    blocks: [
      { id: 'gb_status', kind: 'stage', t: 'status（状態を見る）', params: [], out: 'git status -sb' },
      { id: 'gb_pull', kind: 'stage', t: 'pull（早送りのみ）', params: [P('b', 'ブランチ', 'sh', 'main')], out: 'git pull --ff-only origin {b}' },
      { id: 'gb_add', kind: 'stage', t: 'add（記録に加える）', params: [P('f', 'ファイル', 'sh', 'index.html')], out: 'git add -- {f}' },
      { id: 'gb_commit', kind: 'stage', t: 'commit（記録する）', params: [P('m', 'メッセージ', 'sh', 'fix: update')], out: 'git commit -m {m}' },
      { id: 'gb_push', kind: 'stage', t: 'push（送る）⚠', params: [P('b', 'ブランチ', 'sh', 'main')], out: 'git push origin {b}', warn: true },
      { id: 'gb_sw', kind: 'stage', t: 'switch -c（ブランチを作る）', params: [P('b', 'ブランチ名', 'sh', 'feature/new')], out: 'git switch -c {b}' }
    ]
  };

  var LIN = {
    id: 'lin', name: 'Linux', join: ' | ', note: 'この画面では実行しません。rm・chmod -R・chown -R のような、広く変える命令は入れていません。',
    tpls: [
      { id: 'l1', t: '文字列を含む行を探す', params: [P('pat', '探す文字', 'sh', 'error'), P('p', '場所', 'sh', '/var/log')], out: 'grep -rniF {pat} {p}' },
      { id: 'l2', t: 'ファイルを名前で探す', params: [P('p', '場所', 'sh', '/var/www'), P('n', '名前（*可）', 'sh', '*.log')], out: 'find {p} -type f -name {n}' },
      { id: 'l3', t: '最近変えたファイル', params: [P('p', '場所', 'sh', '/etc'), P('d', '何日以内', 'num', 1, { min: 1, max: 3650 })], out: 'find {p} -type f -mtime -{d}' },
      { id: 'l4', t: 'ログの末尾を見る', params: [P('f', 'ファイル', 'sh', '/var/log/syslog'), P('n', '行数', 'num', 50, { min: 1, max: 100000 })], out: 'tail -n {n} {f}' },
      { id: 'l5', t: '容量の大きいフォルダー', params: [P('p', '場所', 'sh', '/var'), P('n', '件数', 'num', 10, { min: 1, max: 100 })], out: 'du -xh --max-depth=1 {p} 2>/dev/null | sort -rh | head -n {n}' },
      { id: 'l6', t: 'ポートを待ち受けているもの', params: [], out: 'ss -tulnp' },
      { id: 'l7', t: 'サービスのログ（systemd）', params: [P('u', 'サービス名', 'sh', 'nginx'), P('s', 'いつから', 'sh', '1 hour ago')], out: 'journalctl -u {u} --since {s} --no-pager | tail -n 100' },
      { id: 'l8', t: '列の値ごとの件数', params: [P('f', 'ファイル', 'sh', 'access.log'), P('c', '何列目', 'num', 1, { min: 1, max: 99 })], out: "awk '{print ${c}}' {f} | sort | uniq -c | sort -rn | head -n 20" },
      { id: 'l9', t: '行数を数える', params: [P('f', 'ファイル', 'sh', 'access.log')], out: 'wc -l {f}' },
      { id: 'l10', t: 'ファイルのハッシュ', params: [P('f', 'ファイル', 'sh', 'file.zip')], out: 'sha256sum {f}' }
    ],
    blocks: [
      { id: 'lb_cat', kind: 'src', t: 'ファイルを読む', params: [P('f', 'ファイル', 'sh', '/var/log/auth.log')], out: 'cat {f}' },
      { id: 'lb_ps', kind: 'src', t: 'プロセス一覧', params: [], out: 'ps aux' },
      { id: 'lb_ss', kind: 'src', t: '待ち受けポート', params: [], out: 'ss -tuln' },
      { id: 'lb_jc', kind: 'src', t: 'サービスのログ', params: [P('u', 'サービス名', 'sh', 'sshd')], out: 'journalctl -u {u} --no-pager' },
      { id: 'lb_grep', kind: 'stage', t: '含む行だけ（grep）', params: [P('pat', '探す文字', 'sh', 'Failed'), P('i', '大文字小文字', 'sel', '-i', { opts: [['-i', '区別しない'], ['', '区別する']], empty: true })], out: 'grep {i} -F {pat}' },
      { id: 'lb_v', kind: 'stage', t: '含まない行だけ（grep -v）', params: [P('pat', '除く文字', 'sh', 'debug')], out: 'grep -vF {pat}' },
      { id: 'lb_awk', kind: 'stage', t: 'N列目だけ取り出す', params: [P('c', '何列目', 'num', 1, { min: 1, max: 99 })], out: "awk '{print ${c}}'" },
      { id: 'lb_sort', kind: 'stage', t: '並べ替える', params: [], out: 'sort' },
      { id: 'lb_uniq', kind: 'stage', t: '同じ行を数える', params: [], out: 'uniq -c' },
      { id: 'lb_rn', kind: 'stage', t: '数の大きい順', params: [], out: 'sort -rn' },
      { id: 'lb_head', kind: 'stage', t: '先頭のN行', params: [P('n', '行数', 'num', 20, { min: 1, max: 100000 })], out: 'head -n {n}' },
      { id: 'lb_tail', kind: 'stage', t: '末尾のN行', params: [P('n', '行数', 'num', 20, { min: 1, max: 100000 })], out: 'tail -n {n}' },
      { id: 'lb_wc', kind: 'stage', t: '行数を数える', params: [], out: 'wc -l' }
    ]
  };


  var DK = {
    id: 'dk', name: 'Docker', note: 'この画面では実行しません。rm・prune・down のように消す操作には ⚠ をつけています。ポートは、自分のPCだけに開く（127.0.0.1）のが既定です。鍵やパスワードは入力しないでください。',
    tpls: [
      { id: 'd1', t: '動いているコンテナ', params: [P('a', '範囲', 'sel', '', { opts: [['', '動いているものだけ'], ['-a', 'すべて']], empty: true })], out: 'docker ps {a}' },
      { id: 'd2', t: 'ログの末尾を見る', params: [P('c', 'コンテナ名', 'sh', 'web'), P('n', '行数', 'num', 100, { min: 1, max: 100000 })], out: 'docker logs --tail {n} {c}' },
      { id: 'd3', t: '中に入る（シェル）', params: [P('c', 'コンテナ名', 'sh', 'web'), P('sh', 'シェル', 'sel', 'sh', { opts: ['sh', 'bash'] })], out: 'docker exec -it {c} {sh}' },
      { id: 'd4', t: 'イメージの一覧', params: [], out: 'docker images' },
      { id: 'd5', t: 'リソースの使用状況', params: [], out: 'docker stats --no-stream' },
      { id: 'd6', t: 'ディスクの使用量', params: [], out: 'docker system df' },
      { id: 'd7', t: '詳細を見る（inspect）', params: [P('c', 'コンテナまたはイメージ', 'sh', 'web')], out: 'docker inspect {c}' },
      { id: 'd8', t: 'イメージを作る（build）', params: [P('t', 'タグ名', 'sh', 'myapp:1.0'), P('p', 'フォルダー', 'sh', '.')], out: 'docker build -t {t} {p}' },
      { id: 'd9', t: 'compose で起動', params: [], out: 'docker compose up -d' },
      { id: 'd10', t: 'compose のログ', params: [P('n', '行数', 'num', 100, { min: 1, max: 100000 })], out: 'docker compose logs --tail {n}' },
      { id: 'd11', t: '止める（stop）', params: [P('c', 'コンテナ名', 'sh', 'web')], out: 'docker stop {c}' },
      { id: 'd12', t: 'コンテナを消す（rm）', warn: true, params: [P('c', 'コンテナ名', 'sh', 'web')], out: 'docker rm {c}' },
      { id: 'd13', t: 'compose を止めて消す（down）', warn: true, params: [], out: 'docker compose down' },
      { id: 'd14', t: '使っていないものを消す（prune）', warn: true, params: [], out: 'docker system prune' }
    ],
    blocks: [
      { id: 'k_flag', kind: 'opt', t: '実行の形（-d / --rm / -it）', params: [P('f', '形', 'sel', '-d', { opts: [['-d', '-d（裏で動かす）'], ['--rm', '--rm（終わったら消す）'], ['-it', '-it（対話）']] })], out: '{f}' },
      { id: 'k_name', kind: 'opt', t: '名前をつける（--name）', params: [P('n', '名前', 'id', 'web')], out: '--name {n}' },
      { id: 'k_port', kind: 'opt', t: 'ポートをつなぐ（-p）', params: [P('b', '公開の範囲', 'sel', '127.0.0.1:', { opts: [['127.0.0.1:', '自分のPCだけ'], ['', '外からも見える']], empty: true }), P('h', 'PC側のポート', 'num', 8080, { min: 1, max: 65535 }), P('c', 'コンテナ側のポート', 'num', 80, { min: 1, max: 65535 })], out: '-p {b}{h}:{c}' },
      { id: 'k_vol', kind: 'opt', t: 'フォルダーをつなぐ（-v）', params: [P('h', 'PC側のフォルダー', 'sh', './data'), P('c', 'コンテナ側のフォルダー', 'sh', '/data'), P('m', '書き込み', 'sel', '', { opts: [['', '書ける'], [':ro', '読むだけ']], empty: true })], build: function (m) { return '-v ' + shq(m['h#raw'] + ':' + m['c#raw'] + m.m); } },
      { id: 'k_env', kind: 'opt', t: '環境変数（-e）※鍵は入れない', params: [P('k', '名前', 'id', 'TZ'), P('v', '値', 'sh', 'Asia/Tokyo')], build: function (m) { return '-e ' + shq(m['k#raw'] + '=' + m['v#raw']); } },
      { id: 'k_rs', kind: 'opt', t: '再起動の方針（--restart）', params: [P('r', '方針', 'sel', 'unless-stopped', { opts: ['no', 'on-failure', 'unless-stopped', 'always'] })], out: '--restart {r}' },
      { id: 'k_img', kind: 'image', t: 'イメージ（必須）', params: [P('i', 'イメージ名', 'sh', 'nginx:latest')], out: '{i}' },
      { id: 'k_cmd', kind: 'cmd', t: '起動時のコマンド（1語）', params: [P('c', 'コマンド', 'sh', 'sh')], out: '{c}' }
    ]
  };
  var CURL = {
    id: 'curl', name: 'curl', note: 'この画面では実行しません。鍵・トークン・パスワードは、ここに入力しないでください。自分の管理していない相手には、むやみに送りません。',
    tpls: [
      { id: 'u1', t: '中身を取得する（GET）', params: [P('u', 'URL', 'url', 'https://example.com')], out: 'curl -sS {u}' },
      { id: 'u2', t: 'ヘッダーだけ見る', params: [P('u', 'URL', 'url', 'https://example.com')], out: 'curl -sSI {u}' },
      { id: 'u3', t: 'ステータスコードだけ見る', params: [P('u', 'URL', 'url', 'https://example.com')], out: "curl -sS -o /dev/null -w '%{http_code}\\n' {u}" },
      { id: 'u4', t: '転送先をたどって、かかった時間を見る', params: [P('u', 'URL', 'url', 'https://example.com')], out: "curl -sS -L -o /dev/null -w '%{url_effective} %{time_total}s\\n' {u}" },
      { id: 'u5', t: 'ファイルをダウンロード', params: [P('u', 'URL', 'url', 'https://example.com/file.zip'), P('f', '保存名', 'sh', 'file.zip')], out: 'curl -fL -o {f} {u}' },
      { id: 'u6', t: 'JSON を送る（POST）', params: [P('u', 'URL', 'url', 'https://example.com/api'), P('b', 'JSON', 'sh', '{"name":"test"}')], out: "curl -sS -X POST {u} -H 'Content-Type: application/json' -d {b}" },
      { id: 'u7', t: '応答を見やすく整える（jq）', params: [P('u', 'URL', 'url', 'https://example.com/api')], out: 'curl -sS {u} | jq .' },
      { id: 'u8', t: '証明書の情報を見る', params: [P('u', 'URL', 'url', 'https://example.com')], out: 'curl -svI {u} 2>&1 | grep -iE "subject|expire|issuer"' }
    ],
    blocks: []
  };


  var PY = {
    id: 'py', name: 'Python', note: 'この画面では実行しません。コピーして .py ファイルに貼り、python3 で動かします。標準ライブラリだけで動く形にしています。鍵やパスワードはコードに書かず、環境変数から読みます。',
    tpls: [
      { id: 'p1', t: 'ファイルを1行ずつ読む', params: [P('f', 'ファイル', 'str', 'app.log')], out: 'with open({f}, encoding="utf-8") as fp:\n    for i, line in enumerate(fp, 1):\n        line = line.rstrip("\\n")\n        print(i, line)' },
      { id: 'p2', t: '条件に合う行だけ数える', params: [P('f', 'ファイル', 'str', 'app.log'), P('w', '探す文字', 'str', 'ERROR')], out: 'count = 0\nwith open({f}, encoding="utf-8") as fp:\n    for line in fp:\n        if {w} in line:\n            count += 1\nprint(count)' },
      { id: 'p3', t: 'CSVを読んで列ごとに使う', params: [P('f', 'CSVファイル', 'str', 'list.csv'), P('c', '列名', 'str', 'Name')], out: 'import csv\n\nwith open({f}, encoding="utf-8-sig", newline="") as fp:\n    for row in csv.DictReader(fp):\n        print(row[{c}])' },
      { id: 'p4', t: 'JSONを読む', params: [P('f', 'JSONファイル', 'str', 'data.json')], out: 'import json\n\nwith open({f}, encoding="utf-8") as fp:\n    data = json.load(fp)\nprint(type(data), len(data))' },
      { id: 'p5', t: 'N回くり返す', params: [P('n', '回数', 'num', 5, { min: 1, max: 100000 })], out: 'for i in range({n}):\n    print(i + 1)' },
      { id: 'p6', t: '値ごとの件数を数える', params: [P('f', 'ファイル', 'str', 'access.log'), P('n', '何列目（1から）', 'num', 1, { min: 1, max: 99 })], out: 'from collections import Counter\n\ncounter = Counter()\nwith open({f}, encoding="utf-8") as fp:\n    for line in fp:\n        parts = line.split()\n        if len(parts) >= {n}:\n            counter[parts[{n} - 1]] += 1\nfor key, cnt in counter.most_common(10):\n    print(cnt, key)' },
      { id: 'p7', t: 'APIを呼んでJSONを受け取る', params: [P('u', 'URL', 'urls', 'https://example.com/api'), P('t', '待つ秒数', 'num', 10, { min: 1, max: 120 })], out: 'import json\nimport urllib.request\n\nreq = urllib.request.Request({u}, headers={"Accept": "application/json"})\nwith urllib.request.urlopen(req, timeout={t}) as res:\n    data = json.loads(res.read().decode("utf-8"))\nprint(data)' },
      { id: 'p8', t: 'ファイルに書き出す', params: [P('f', 'ファイル', 'str', 'out.txt'), P('m', '書き込み方', 'sel', 'w', { opts: [['w', '新しく作る（同名は上書き）'], ['a', '末尾に足す']] })], out: 'lines = ["one", "two"]\nwith open({f}, "{m}", encoding="utf-8") as fp:\n    for line in lines:\n        fp.write(line + "\\n")' },
      { id: 'p9', t: 'エラーを受けて続ける（try）', params: [P('f', 'ファイル', 'str', 'maybe.txt')], out: 'try:\n    with open({f}, encoding="utf-8") as fp:\n        text = fp.read()\nexcept FileNotFoundError:\n    print("ファイルがありません")\nelse:\n    print(len(text))' },
      { id: 'p10', t: '日付の差（日数）', params: [P('a', '開始 YYYY-MM-DD', 'str', '2026-12-01'), P('b', '終了 YYYY-MM-DD', 'str', '2026-12-07')], out: 'from datetime import date\n\na = date.fromisoformat({a})\nb = date.fromisoformat({b})\nprint((b - a).days)' },
      { id: 'p11', t: '環境変数から値を読む（鍵は書かない）', params: [P('k', '変数名', 'var', 'API_KEY')], out: 'import os\n\nvalue = os.environ.get("{k}")\nif not value:\n    raise SystemExit("{k} が設定されていません")' }
    ], blocks: []
  };
  var JS = {
    id: 'js', name: 'JavaScript', note: 'この画面では実行しません。ブラウザーの開発者ツールの Console か、Node.js で動かします。鍵やパスワードはコードに書きません。',
    tpls: [
      { id: 'j1', t: 'N回くり返す', params: [P('n', '回数', 'num', 5, { min: 1, max: 100000 })], out: 'for (let i = 0; i < {n}; i++) {\n  console.log(i + 1);\n}' },
      { id: 'j2', t: '配列を加工する（絞る→変える）', params: [P('a', '配列の名前', 'var', 'items'), P('c', '条件', 'raw', 'x > 10'), P('e', '変え方', 'raw', 'x * 2')], out: 'const result = {a}\n  .filter((x) => {c})\n  .map((x) => {e});\nconsole.log(result);' },
      { id: 'j3', t: '合計を出す', params: [P('a', '配列の名前', 'var', 'numbers')], out: 'const total = {a}.reduce((sum, x) => sum + x, 0);\nconsole.log(total);' },
      { id: 'j4', t: 'APIを呼んでJSONを受け取る（fetch）', params: [P('u', 'URL', 'urls', 'https://example.com/api')], out: 'async function load() {\n  const res = await fetch({u});\n  if (!res.ok) throw new Error("HTTP " + res.status);\n  return await res.json();\n}\nload().then(console.log).catch(console.error);' },
      { id: 'j5', t: 'ファイルを読む（Node.js）', params: [P('f', 'ファイル', 'str', 'app.log')], out: 'const fs = require("fs");\n\nconst text = fs.readFileSync({f}, "utf8");\nfor (const line of text.split(/\\r?\\n/)) {\n  console.log(line);\n}' },
      { id: 'j6', t: 'localStorage に保存して読む', params: [P('k', '保存名', 'str', 'my-key')], out: 'const KEY = {k};\ntry {\n  localStorage.setItem(KEY, JSON.stringify({ n: 1 }));\n  const data = JSON.parse(localStorage.getItem(KEY) || "null");\n  console.log(data);\n} catch (e) {\n  console.error(e);\n}' },
      { id: 'j7', t: 'ボタンを押したら動かす', params: [P('i', 'ボタンのid', 'str', 'btn')], out: 'const btn = document.getElementById({i});\nbtn.addEventListener("click", () => {\n  console.log("clicked");\n});' },
      { id: 'j8', t: '日付を整える', params: [], out: 'const d = new Date();\nconst pad = (n) => String(n).padStart(2, "0");\nconst text = d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());\nconsole.log(text);' },
      { id: 'j9', t: 'エラーを受けて続ける（try / catch）', params: [], out: 'const text = \'{"a":1}\';\ntry {\n  const data = JSON.parse(text);\n  console.log(data);\n} catch (e) {\n  console.error("JSONとして読めません:", e.message);\n}' },
      { id: 'j10', t: '値ごとの件数を数える', params: [P('a', '配列の名前', 'var', 'items')], out: 'const counts = {};\nfor (const x of {a}) {\n  counts[x] = (counts[x] || 0) + 1;\n}\nconsole.log(counts);' }
    ], blocks: []
  };

  var RXC = [['\\d', '数字'], ['[A-Za-z]', '英字'], ['[A-Za-z0-9]', '英数字'], ['[ぁ-ん]', 'ひらがな'], ['[ァ-ヶー]', 'カタカナ'], ['[一-龠]', '漢字'], ['\\s', '空白'], ['.', '任意の1文字']];
  var RXQ = [['', '1回'], ['?', '0回か1回'], ['*', '0回以上'], ['+', '1回以上'], ['N', 'ちょうどN回'], ['NM', 'N回〜M回']];
  function rxEsc(s) { return String(s).replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&'); }
  function rxQ(m) { var q = m.q; if (q === 'N') return '{' + m.n + '}'; if (q === 'NM') return '{' + m.n + ',' + m.m + '}'; return q; }
  var QP = [P('q', '回数', 'sel', '', { opts: RXQ, empty: true }), P('n', 'N', 'num', 3, { min: 0, max: 999 }), P('m', 'M', 'num', 5, { min: 0, max: 999 })];
  var RX = {
    id: 'rx', name: '正規表現', join: '', note: 'JavaScript の正規表現です。下の「試す文章」で、その場で当たりを確かめられます。',
    rx: true,
    tpls: [
      { id: 'r1', t: '郵便番号（123-4567）', fixed: '\\d{3}-\\d{4}', params: [] },
      { id: 'r2', t: '電話番号（03-1234-5678）', fixed: '0\\d{1,4}-\\d{1,4}-\\d{4}', params: [] },
      { id: 'r3', t: 'メールアドレス', fixed: '[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+', params: [] },
      { id: 'r4', t: 'URL（http / https）', fixed: 'https?:\\/\\/[^\\s"\'<>]+', params: [] },
      { id: 'r5', t: '日付（2026-12-07）', fixed: '\\d{4}-\\d{2}-\\d{2}', params: [] },
      { id: 'r6', t: 'IPv4アドレス', fixed: '\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b', params: [] },
      { id: 'r7', t: '数字だけの行', fixed: '^\\d+$', params: [] },
      { id: 'r8', t: '行頭と行末の空白', fixed: '^\\s+|\\s+$', params: [] },
      { id: 'r9', t: 'N桁の数字', params: [P('n', '桁数', 'num', 6, { min: 1, max: 99 })], out: '\\b\\d{{n}}\\b' },
      { id: 'r10', t: '指定の文字で始まる行', params: [P('s', '始まりの文字', 'text', 'ERROR')], build: function (m) { return '^' + rxEsc(m['s#raw']); } }
    ],
    blocks: [
      { id: 'x_start', kind: 'p', t: '行の先頭（^）', params: [], out: '^' },
      { id: 'x_cls', kind: 'p', t: '文字の種類', params: [P('c', '種類', 'sel', '\\d', { opts: RXC })].concat(QP), build: function (m) { return m.c + rxQ(m); } },
      { id: 'x_lit', kind: 'p', t: '決まった文字', params: [P('s', '文字', 'text', 'abc')].concat(QP), build: function (m) { var s = rxEsc(m['s#raw']); return (m['s#raw'].length > 1 && m.q ? '(?:' + s + ')' : s) + rxQ(m); } },
      { id: 'x_set', kind: 'p', t: 'この中のどれか1文字', params: [P('s', '文字（並べて書く）', 'text', 'abc'), P('neg', '意味', 'sel', '', { opts: [['', 'この中のどれか'], ['^', 'これ以外']], empty: true })].concat(QP), build: function (m) { return '[' + m.neg + m['s#raw'].replace(/[\]\\^-]/g, '\\$&') + ']' + rxQ(m); } },
      { id: 'x_open', kind: 'p', t: 'グループの始まり（）', params: [P('cap', '種類', 'sel', '(', { opts: [['(', '取り出す（キャプチャ）'], ['(?:', '取り出さない']] })], out: '{cap}' },
      { id: 'x_close', kind: 'p', t: 'グループの終わり', params: QP, build: function (m) { return ')' + rxQ(m); } },
      { id: 'x_or', kind: 'p', t: 'または（|）', params: [], out: '|' },
      { id: 'x_end', kind: 'p', t: '行の末尾（$）', params: [], out: '$' }
    ]
  };

  var LANGS = [PS, SQL, FX, GIT, LIN, DK, CURL, PY, JS, RX];

  /* ---------- 組み立て ---------- */
  function mapOf(params, vals, errs) {
    var m = {};
    params.forEach(function (p) {
      var c = check(p, vals[p.k] == null ? p.def : vals[p.k]);
      if (!c.ok) errs.push(c.err);
      m[p.k] = conv(p, c.v); m[p.k + '#raw'] = c.v;
    });
    return m;
  }
  function partText(d, vals, errs) {
    var ps = plist(d, vals), m = mapOf(ps, vals, errs);
    if (d.vet) d.vet(m, errs);
    if (d.dyn) return d.dyn(m, vals);
    if (d.build) return d.build(m);
    if (d.fixed != null) return d.fixed;
    var raw = (d.out || '').replace(/\{([A-Za-z0-9_#]+)\}/g, function (w, k) { return m[k] != null ? m[k] : w; });
    return /\n/.test(raw) ? raw : raw.replace(/ {2,}/g, ' ').replace(/ +$/, '');
  }
  function buildTpl(L, d, vals) { var errs = []; var t = partText(d, vals, errs); return { text: t, errs: errs }; }

  function buildChain(L, chain) {
    var errs = [], warn = false;
    if (!chain.length) return { text: '', errs: ['ブロックを足してください'], warn: false };
    if (L.id === 'sql') {
      var o = { SELECT: [], FROM: [], JOIN: [], WHERE: [], 'GROUP BY': [], HAVING: [], 'ORDER BY': [], LIMIT: [] };
      chain.forEach(function (c) { var d = c.d; var e = []; var t = partText(d, c.vals, e); errs = errs.concat(e); var m = mapOf(plist(d, c.vals), c.vals, []); o[d.kind].push({ t: t, conj: m.conj }); });
      if (!o.SELECT.length || !o.FROM.length) errs.push('SELECT と FROM のブロックが必要です');
      if (o.FROM.length > 1) errs.push('FROM は1つだけにしてください');
      var lines = [];
      if (o.SELECT.length) lines.push('SELECT ' + o.SELECT.map(function (x) { return x.t; }).join(', '));
      if (o.FROM.length) lines.push('FROM ' + o.FROM[0].t);
      o.JOIN.forEach(function (x) { lines.push(x.t); });
      if (o.WHERE.length) lines.push('WHERE ' + o.WHERE.map(function (x, i) { return (i ? x.conj + ' ' : '') + x.t; }).join('\n  '));
      if (o['GROUP BY'].length) lines.push('GROUP BY ' + o['GROUP BY'].map(function (x) { return x.t; }).join(', '));
      if (o.HAVING.length) lines.push('HAVING ' + o.HAVING.map(function (x) { return x.t; }).join(' AND '));
      if (o['ORDER BY'].length) lines.push('ORDER BY ' + o['ORDER BY'].map(function (x) { return x.t; }).join(', '));
      if (o.LIMIT.length) lines.push('LIMIT ' + o.LIMIT[o.LIMIT.length - 1].t);
      return { text: lines.length ? lines.join('\n') + ';' : '', errs: errs, warn: false };
    }
    if (L.id === 'fx') {
      var x = '';
      chain.forEach(function (c, i) {
        var d = c.d, e = [];
        if (d.kind === 'base') { if (i !== 0) errs.push('「関数」は最初に置いてください'); x = partText(d, c.vals, e); }
        else { if (i === 0) { errs.push('最初は「関数」にしてください'); return; } var m = mapOf(plist(d, c.vals), c.vals, e); x = d.wrap(x, m); }
        errs = errs.concat(e);
      });
      return { text: x ? '=' + x : '', errs: errs, warn: false };
    }
    if (L.id === 'dk') {
      var o2 = { opt: [], image: [], cmd: [] };
      chain.forEach(function (c) { var e = []; o2[c.d.kind].push(partText(c.d, c.vals, e)); errs = errs.concat(e); });
      if (!o2.image.length) errs.push('イメージのブロックが必要です');
      if (o2.image.length > 1) errs.push('イメージは1つだけにしてください');
      return { text: ['docker run'].concat(o2.opt, o2.image.slice(0, 1), o2.cmd.slice(0, 1)).join(' '), errs: errs, warn: false };
    }
    var parts = [];
    chain.forEach(function (c, i) {
      var d = c.d, e = [];
      if (L.id === 'ps' || L.id === 'lin') { if (i === 0 && d.kind !== 'src') errs.push('最初は「読み込み」のブロックにしてください'); if (i > 0 && d.kind === 'src') errs.push('読み込みのブロックは最初の1つだけです'); }
      parts.push(partText(d, c.vals, e)); errs = errs.concat(e); if (d.warn) warn = true;
    });
    return { text: parts.join(L.join), errs: errs, warn: warn };
  }

  /* ---------- 画面 ---------- */
  var S = { lang: 'ps', mode: 'tpl', tpl: {}, vals: {}, chain: {} };
  try { var sv = localStorage.getItem('tp-sbk-lang'); if (sv && LANGS.some(function (l) { return l.id === sv; })) S.lang = sv; } catch (e) { }
  function curL() { return LANGS.filter(function (l) { return l.id === S.lang; })[0]; }
  function defVals(d) { var v = {}; plist(d, {}).forEach(function (p) { v[p.k] = p.def; }); return v; }

  var CSS = '#sbkDlg{max-width:760px;width:calc(100% - 20px);max-height:92vh;padding:0;border:1px solid var(--bd,#323a4d);border-radius:14px;background:var(--bg,#0f1117);color:var(--tx,#eef1f7)}#sbkDlg::backdrop{background:rgba(0,0,0,.6)}' +
    '#sbkDlg .sbk{padding:12px;display:flex;flex-direction:column;gap:8px;font:14px/1.6 -apple-system,"Hiragino Sans","Noto Sans JP",sans-serif}' +
    '#sbkDlg .sbk-h{display:flex;justify-content:space-between;align-items:center;gap:8px}#sbkDlg .sbk-h b{font-size:16px}' +
    '#sbkDlg .sbk-tabs{display:flex;gap:6px;flex-wrap:wrap}' +
    '#sbkDlg button,#sbkDlg select,#sbkDlg input{font:inherit;font-size:14px;color:var(--tx,#eef1f7);background:var(--p,#181b24);border:1px solid var(--bd,#323a4d);border-radius:9px;padding:7px 10px;box-sizing:border-box}' +
    '#sbkDlg button{cursor:pointer}#sbkDlg button.on{background:var(--blue,#4A9EFF);border-color:var(--blue,#4A9EFF);color:#06101f;font-weight:700}' +
    '#sbkDlg .sbk-note{font-size:12.5px;color:var(--dim,#9aa3b8)}' +
    '#sbkDlg .sbk-f{display:grid;grid-template-columns:1fr;gap:6px}#sbkDlg .sbk-f label{font-size:12.5px;color:var(--dim,#9aa3b8);display:block}#sbkDlg .sbk-f input,#sbkDlg .sbk-f select{width:100%}' +
    '#sbkDlg .sbk-card{background:var(--p,#181b24);border:1px solid var(--bd,#323a4d);border-radius:10px;padding:10px}' +
    '#sbkDlg .sbk-step{position:relative}#sbkDlg .sbk-arrow{text-align:center;color:var(--dim,#9aa3b8);line-height:1;margin:2px 0}' +
    '#sbkDlg .sbk-sh{display:flex;gap:6px;align-items:center;margin-bottom:6px}#sbkDlg .sbk-sh b{flex:1}#sbkDlg .sbk-sh button{padding:3px 9px}' +
    '#sbkDlg .sbk-pal{display:flex;gap:6px;flex-wrap:wrap}#sbkDlg .sbk-pal button{padding:5px 9px;font-size:13px;width:auto;min-width:0;flex:0 0 auto;margin:0}#sbkDlg .sbk-tabs button,#sbkDlg .sbk-row button{width:auto;min-width:0;flex:0 0 auto;margin:0}#sbkDlg{overflow:auto}#sbkDlg #sbkResult{position:sticky;bottom:0;background:var(--bg,#0f1117);padding:8px 0 4px;border-top:1px solid var(--bd,#323a4d);z-index:1}#sbkDlg #sbkResult pre.sbk-out{max-height:34vh;overflow:auto}' +
    '#sbkDlg pre.sbk-out{margin:0;padding:12px;background:#0b1220;color:#f3f6fc;border:1px solid #3a4660;border-radius:10px;white-space:pre-wrap;overflow-wrap:anywhere;font:13.5px/1.7 ui-monospace,Menlo,Consolas,monospace}' +
    '#sbkDlg .sbk-err{color:#ff9a9a;font-size:13px}#sbkDlg .sbk-warn{color:#ffd37a;font-size:13px}#sbkDlg .sbk-hit{background:#ffd37a;color:#222;border-radius:3px}' +
    '#sbkDlg .sbk-row{display:flex;gap:6px;flex-wrap:wrap;align-items:center}#sbkDlg textarea{width:100%;min-height:64px;box-sizing:border-box;background:var(--p,#181b24);color:var(--tx,#eef1f7);border:1px solid var(--bd,#323a4d);border-radius:9px;padding:8px;font:13px ui-monospace,Menlo,Consolas,monospace}' +
    '#sbkDlg .sbk-chart{display:flex;gap:4px;flex-wrap:wrap;align-items:center;font-size:12.5px;color:var(--dim,#9aa3b8)}#sbkDlg .sbk-chart span{padding:2px 8px;border:1px solid var(--bd,#323a4d);border-radius:99px}';

  function fieldHtml(p, v, attr, idx) {
    var id = 'sbk_' + attr + '_' + p.k + '_' + idx; var h = '<div><label for="' + id + '">' + esc(p.label) + '</label>';
    if (p.type === 'sel') {
      var searchable = p.search ? ' data-search="1"' : '';
      h += '<select id="' + id + '" data-' + attr + '="' + esc(p.k) + '" data-i="' + idx + '"' + searchable + '>' + p.opts.map(function (o) { var ov = Array.isArray(o) ? o[0] : o, ol = Array.isArray(o) ? o[1] : o; return '<option value="' + esc(ov) + '"' + (String(v) === ov ? ' selected' : '') + '>' + esc(ol) + '</option>'; }).join('') + '</select>';
    } else h += '<input id="' + id + '" type="' + (p.type === 'num' ? 'number' : 'text') + '" data-' + attr + '="' + esc(p.k) + '" data-i="' + idx + '" value="' + esc(v) + '" autocomplete="off" autocapitalize="off" spellcheck="false"' + (p.type === 'num' ? ' inputmode="numeric" min="' + p.min + '" max="' + p.max + '"' : '') + '>';
    return h + '</div>';
  }

  var dlg, body;
  function ensure() {
    if (dlg) return;
    var st = document.createElement('style'); st.id = 'sbk-css'; st.textContent = CSS; document.head.appendChild(st);
    dlg = document.createElement('dialog'); dlg.id = 'sbkDlg'; dlg.setAttribute('aria-label', '構文ブロック');
    dlg.innerHTML = '<div class="sbk" id="sbkBody"></div>'; document.body.appendChild(dlg); body = dlg.querySelector('#sbkBody');
    dlg.addEventListener('click', onClick); dlg.addEventListener('input', onInput); dlg.addEventListener('change', onChange);
  }

  function render() {
    var L = curL(); var h = '<div class="sbk-h"><b>🧱 構文ブロック</b><button type="button" data-act="close">閉じる</button></div>';
    h += '<div class="sbk-tabs" role="tablist">' + LANGS.map(function (l) { return '<button type="button" data-act="lang" data-v="' + l.id + '" class="' + (l.id === S.lang ? 'on' : '') + '">' + esc(l.name) + '</button>'; }).join('') + '</div>';
    var hasTpl = L.tpls.length > 0 || L.dynamic;
    if (L.dynamic) S.mode = S.mode === 'tpl' ? 'tpl' : 'blk';
    if (!L.blocks.length) S.mode = 'tpl';
    if (L.blocks.length) h += '<div class="sbk-tabs"><button type="button" data-act="mode" data-v="tpl" class="' + (S.mode === 'tpl' ? 'on' : '') + '">型に当てはめる</button><button type="button" data-act="mode" data-v="blk" class="' + (S.mode === 'blk' ? 'on' : '') + '">ブロックを積む</button></div>';
    h += '<div class="sbk-note">' + esc(L.note) + '</div>';
    if (S.mode === 'tpl') h += tplHtml(L); else h += blkHtml(L);
    h += '<div id="sbkResult"></div>';
    body.innerHTML = h; result();
  }

  function tplList(L) {
    if (L.dynamic) return null;
    return L.tpls;
  }
  function fxPick(L, idx) {
    return '<div class="sbk-card"><label class="sbk-note" for="sbkTplSel">作りかた</label><select id="sbkTplSel" style="width:100%"><option value="0"' + (idx === 0 ? ' selected' : '') + '>関数を自分で選ぶ</option>' + L.tpls.map(function (t, i) { return '<option value="' + (i + 1) + '"' + (i + 1 === idx ? ' selected' : '') + '>よくある形：' + esc(t.t) + '</option>'; }).join('') + '</select></div>';
  }
  function tplHtml(L) {
    var h = '';
    if (L.dynamic && !(S.tpl.fx > 0)) {
      var key = 'fx_tpl'; if (!S.vals[key]) S.vals[key] = { fn: 'SUM' };
      var d = L.blocks[0], vals = S.vals[key];
      h += fxPick(L, 0);
      h += '<div class="sbk-card"><div class="sbk-f" data-scope="fxt">' + plist(d, vals).map(function (p) { return fieldHtml(p, vals[p.k] != null ? vals[p.k] : p.def, 'tv', 0); }).join('') + '</div></div>';
      var row = fxSyn(vals.fn); if (row) h += '<div class="sbk-note">' + esc(row[2]) + '：' + esc(row[3]) + '　例 ' + esc(row[4]) + '</div>';
      return h;
    }
    var idx = S.tpl[L.id] || 0; if (L.dynamic) idx = Math.max(0, idx - 1);
    if (idx >= L.tpls.length) idx = 0;
    if (L.dynamic) h += fxPick(L, idx + 1); else h += '<div class="sbk-card"><label class="sbk-note" for="sbkTplSel">型を選ぶ</label><select id="sbkTplSel" style="width:100%">' + L.tpls.map(function (t, i) { return '<option value="' + i + '"' + (i === idx ? ' selected' : '') + '>' + esc((t.warn ? '⚠ ' : '') + t.t) + '</option>'; }).join('') + '</select></div>';
    var d = L.tpls[idx]; var key = L.id + ':' + d.id; if (!S.vals[key]) S.vals[key] = defVals(d);
    if (plist(d).length) h += '<div class="sbk-card"><div class="sbk-f">' + plist(d).map(function (p) { return fieldHtml(p, S.vals[key][p.k] != null ? S.vals[key][p.k] : p.def, 'tv', 0); }).join('') + '</div></div>';
    return h;
  }
  function chainOf(L) { return S.chain[L.id] || (S.chain[L.id] = []); }
  function blkHtml(L) {
    var ch = chainOf(L), h = '<div class="sbk-note">ブロックを足して、上から順に組み立てます。</div><div class="sbk-pal">' +
      L.blocks.map(function (b) { return '<button type="button" data-act="add" data-v="' + b.id + '">＋ ' + esc((b.warn ? '⚠ ' : '') + b.t) + '</button>'; }).join('') + '</div>';
    if (ch.length) h += '<div class="sbk-chart">' + ch.map(function (c, i) { return (i ? '→ ' : '') + '<span>' + esc(c.d.t) + '</span>'; }).join(' ') + '</div>';
    ch.forEach(function (c, i) {
      var ps = plist(c.d, c.vals);
      h += (i ? '<div class="sbk-arrow">▼</div>' : '') + '<div class="sbk-card sbk-step"><div class="sbk-sh"><b>' + (i + 1) + '. ' + esc(c.d.t) + '</b><button type="button" data-act="up" data-i="' + i + '" aria-label="上へ">↑</button><button type="button" data-act="dn" data-i="' + i + '" aria-label="下へ">↓</button><button type="button" data-act="del" data-i="' + i + '" aria-label="削除">✕</button></div>' +
        (ps.length ? '<div class="sbk-f">' + ps.map(function (p) { return fieldHtml(p, c.vals[p.k] != null ? c.vals[p.k] : p.def, 'bv', i); }).join('') + '</div>' : '<div class="sbk-note">入力はありません。</div>') + '</div>';
    });
    if (!ch.length) h += '<div class="sbk-note">まだブロックがありません。上のボタンから足します。</div><div class="sbk-row"><button type="button" data-act="example">例を入れる</button></div>';
    return h;
  }

  function rxHighlight(re, text) {
    var out = '', last = 0, m, cnt = 0, g = new RegExp(re.source, re.flags.indexOf('g') >= 0 ? re.flags : re.flags + 'g');
    while ((m = g.exec(text)) && cnt < 200) { if (m[0] === '') { g.lastIndex++; continue; } out += esc(text.slice(last, m.index)) + '<span class="sbk-hit">' + esc(m[0]) + '</span>'; last = m.index + m[0].length; cnt++; }
    return { html: out + esc(text.slice(last)), n: cnt };
  }
  var RXTEST = '〒150-0001 東京\nmail: abc@example.com\nhttps://example.com/path\n2026-12-07 / 03-1234-5678';

  function current(L) {
    if (S.mode === 'tpl') {
      if (L.dynamic && S.tpl.fx > 0) { var rd = L.tpls[S.tpl.fx - 1]; var rr = buildTpl(L, rd, S.vals['fx:' + rd.id] || defVals(rd)); return { text: rr.text ? '=' + rr.text : '', errs: rr.errs, warn: false, title: rd.t }; }
      if (L.dynamic) { var v = S.vals.fx_tpl || { fn: 'SUM' }; var e = []; var t = partText(L.blocks[0], v, e); return { text: t ? '=' + t : '', errs: e, warn: false, title: '関数 ' + (v.fn || 'SUM') }; }
      var idx = S.tpl[L.id] || 0; var d = L.tpls[idx] || L.tpls[0]; var r = buildTpl(L, d, S.vals[L.id + ':' + d.id] || defVals(d)); r.warn = !!d.warn; r.title = d.t; return r;
    }
    var rc = buildChain(L, chainOf(L)); rc.title = 'ブロック組み立て（' + chainOf(L).length + '個）'; return rc;
  }
  function result() {
    var L = curL(), r = current(L), el = body.querySelector('#sbkResult');
    var h = '<pre class="sbk-out" id="sbkOut">' + esc(r.text || '（まだありません）') + '</pre>';
    if (r.errs.length) h += '<div class="sbk-err">' + r.errs.filter(function (x, i, a) { return a.indexOf(x) === i; }).map(esc).join('<br>') + '</div>';
    if (r.warn) h += '<div class="sbk-warn">⚠ 戻しにくい操作を含みます。対象と範囲を確かめてから使います。</div>';
    h += '<div class="sbk-row"><button type="button" class="on" data-act="copy"' + (r.text ? '' : ' disabled') + '>コピー</button>';
    if (L.id === 'fx' && r.text) h += '<button type="button" data-act="put">セルに入れる</button>';
    h += '<button type="button" data-act="hist"' + (r.text ? '' : ' disabled') + '>表に保存</button><button type="button" data-act="openhist">履歴の表を開く</button>';
    h += '<span class="sbk-note" id="sbkMsg"></span></div>';
    if (L.rx) {
      h += '<div class="sbk-card"><label class="sbk-note" for="sbkRxT">試す文章</label><textarea id="sbkRxT" spellcheck="false">' + esc(S.rxText != null ? S.rxText : RXTEST) + '</textarea><div class="sbk-row"><label class="sbk-note"><input type="checkbox" id="sbkRxI"' + (S.rxI ? ' checked' : '') + '> 大文字小文字を区別しない</label></div><div id="sbkRxR" style="white-space:pre-wrap;overflow-wrap:anywhere;margin-top:6px"></div></div>';
    }
    el.innerHTML = h; el.dataset.text = r.text || '';
    if (L.rx) rxRun(r.text);
  }
  function rxRun(src) {
    var out = body.querySelector('#sbkRxR'); if (!out) return;
    var tx = body.querySelector('#sbkRxT').value; S.rxText = tx; S.rxI = body.querySelector('#sbkRxI').checked;
    if (!src) { out.textContent = ''; return; }
    try { var re = new RegExp(src, S.rxI ? 'gim' : 'gm'); var r = rxHighlight(re, tx); out.innerHTML = '<div class="sbk-note">当たり ' + r.n + ' 件</div>' + r.html; }
    catch (e) { out.innerHTML = '<span class="sbk-err">この正規表現は無効です：' + esc(e.message) + '</span>'; }
  }

  function flash(msg) { var m = body.querySelector('#sbkMsg'); if (m) { m.textContent = msg; setTimeout(function () { var mm = body.querySelector('#sbkMsg'); if (mm) mm.textContent = ''; }, 2500); } }
  function copy(text) {
    var done = function () { flash('コピーしました'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fb); else fb();
    function fb() { var a = document.createElement('textarea'); a.value = text; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); done(); } catch (e) { flash('選択して手動でコピーしてください'); } document.body.removeChild(a); }
  }
  function exampleChain(L) {
    var by = function (id) { return L.blocks.filter(function (b) { return b.id === id; })[0]; };
    var mk = function (id, over) { var d = by(id); var v = defVals(d); if (over) for (var k in over) v[k] = over[k]; return { d: d, vals: v }; };
    if (L.id === 'ps') return [mk('src_gci'), mk('st_sort', { prop: 'LastWriteTime' }), mk('st_first'), mk('st_sel', { props: 'FullName, Length, LastWriteTime' })];
    if (L.id === 'sql') return [mk('b_sel'), mk('b_from'), mk('b_where'), mk('b_order'), mk('b_limit')];
    if (L.id === 'fx') return [mk('f_fn', { fn: 'AVERAGE' }), mk('f_round', { n: 1 }), mk('f_err')];
    if (L.id === 'dk') return [mk('k_flag'), mk('k_name'), mk('k_port'), mk('k_rs'), mk('k_img')];
    if (L.id === 'git') return [mk('gb_status'), mk('gb_add'), mk('gb_commit')];
    if (L.id === 'lin') return [mk('lb_cat'), mk('lb_grep'), mk('lb_awk', { c: 11 }), mk('lb_sort'), mk('lb_uniq'), mk('lb_rn'), mk('lb_head', { n: 10 })];
    return [mk('x_start'), mk('x_cls', { c: '\\d', q: 'N', n: 3 }), mk('x_lit', { s: '-' }), mk('x_cls', { c: '\\d', q: 'N', n: 4 }), mk('x_end')];
  }
  function byId(L, id) { return L.blocks.filter(function (b) { return b.id === id; })[0]; }

  function onClick(e) {
    var b = e.target.closest('[data-act]'); if (!b) return; var a = b.getAttribute('data-act'), v = b.getAttribute('data-v'), L = curL();
    if (a === 'close') { dlg.close(); return; }
    if (a === 'lang') { S.lang = v; try { localStorage.setItem('tp-sbk-lang', v); } catch (_) { } S.mode = 'tpl'; if (curL().id === 'fx') S.mode = 'tpl'; render(); return; }
    if (a === 'mode') { S.mode = v; render(); return; }
    if (a === 'add') { var d = byId(L, v); chainOf(L).push({ d: d, vals: defVals(d) }); render(); return; }
    if (a === 'example') { S.chain[L.id] = exampleChain(L); render(); return; }
    var i = Number(b.getAttribute('data-i')), ch = chainOf(L);
    if (a === 'del') { ch.splice(i, 1); render(); return; }
    if (a === 'up' && i > 0) { var t = ch[i]; ch[i] = ch[i - 1]; ch[i - 1] = t; render(); return; }
    if (a === 'dn' && i < ch.length - 1) { var t2 = ch[i]; ch[i] = ch[i + 1]; ch[i + 1] = t2; render(); return; }
    if (a === 'copy') { var tx = body.querySelector('#sbkResult').dataset.text; if (tx) copy(tx); return; }
    if (a === 'hist') { var rs = current(L); var d0 = new Date(), p2 = function (n) { return ('0' + n).slice(-2); }; var ts = d0.getFullYear() + '-' + p2(d0.getMonth() + 1) + '-' + p2(d0.getDate()) + ' ' + p2(d0.getHours()) + ':' + p2(d0.getMinutes()); var outText = (L.id === 'fx' ? '式：' : '') + rs.text; try { if (rs.text && window.__tpFx && window.__tpFx.addHist && window.__tpFx.addHist([ts, L.name, rs.title || '', outText])) flash('「構文履歴」の表に保存しました'); else flash('保存できませんでした'); } catch (_) { flash('保存できませんでした'); } return; }
    if (a === 'openhist') { try { if (window.__tpFx && window.__tpFx.openHist && window.__tpFx.openHist()) dlg.close(); else flash('まだ履歴がありません'); } catch (_) { } return; }
    if (a === 'put') { var tx2 = body.querySelector('#sbkResult').dataset.text; try { if (window.__tpFx && typeof window.__tpFx.put === 'function') { window.__tpFx.put(tx2, false); flash('セルに入れました'); dlg.close(); } else { copy(tx2); flash('コピーしました。セルに貼ってください'); } } catch (_) { copy(tx2); } return; }
  }
  function setVal(t, scope) {
    var L = curL(), k = t.getAttribute('data-' + scope), i = Number(t.getAttribute('data-i')), val = t.value;
    if (scope === 'tv') {
      if (L.dynamic && S.tpl.fx > 0) { var rd2 = L.tpls[S.tpl.fx - 1]; (S.vals['fx:' + rd2.id] || (S.vals['fx:' + rd2.id] = defVals(rd2)))[k] = val; return false; }
      if (L.dynamic) { var f = S.vals.fx_tpl || (S.vals.fx_tpl = { fn: 'SUM' }); f[k] = val; if (k === 'fn') for (var j = 0; j < 12; j++) delete f['a' + j]; return k === 'fn'; }
      var idx = S.tpl[L.id] || 0, d = L.tpls[idx], key = L.id + ':' + d.id; (S.vals[key] || (S.vals[key] = defVals(d)))[k] = val; return false;
    }
    var c = chainOf(L)[i]; if (!c) return false; c.vals[k] = val; if (typeof c.d.params === 'function' && k === 'fn') { for (var j2 = 0; j2 < 12; j2++) delete c.vals['a' + j2]; return true; } return false;
  }
  function onInput(e) {
    var t = e.target;
    if (t.id === 'sbkRxT' || t.id === 'sbkRxI') { rxRun(body.querySelector('#sbkResult').dataset.text); return; }
    if (t.tagName === 'SELECT') return;
    var sc = t.hasAttribute('data-tv') ? 'tv' : t.hasAttribute('data-bv') ? 'bv' : null; if (!sc) return;
    setVal(t, sc); result();
  }
  function onChange(e) {
    var t = e.target;
    if (t.id === 'sbkTplSel') { S.tpl[curL().id] = Number(t.value); render(); return; }
    if (t.id === 'sbkRxI') { rxRun(body.querySelector('#sbkResult').dataset.text); return; }
    var sc = t.hasAttribute('data-tv') ? 'tv' : t.hasAttribute('data-bv') ? 'bv' : null; if (!sc) return;
    if (t.tagName === 'INPUT' && t.type !== 'checkbox') return;   // 入力中の二重処理を避ける
    var re = setVal(t, sc); if (re) render(); else result();
  }

  function open() { ensure(); render(); if (!dlg.open) dlg.showModal(); }

  function addButton() {
    var header = document.querySelector('body > header'); if (!header || document.getElementById('bSbk')) return;
    var btn = document.createElement('button'); btn.id = 'bSbk'; btn.type = 'button'; btn.textContent = '🧱 構文'; btn.title = '当てはめるだけでコマンドや数式を作る'; btn.setAttribute('aria-label', '構文ブロックを開く');
    btn.addEventListener('click', open); header.appendChild(btn);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addButton); else addButton();
  window.tpSyntaxBlocks = { open: open, _t: { LANGS: LANGS, buildTpl: buildTpl, buildChain: buildChain, defVals: defVals, S: S } };
})();
