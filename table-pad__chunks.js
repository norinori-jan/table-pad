/* table-pad: 🧩 コマンドの塊（図解つき）
   PowerShell / VS Code / Git / Node・Python / Windows 診断 の「作業のひとまとまり」を、
   図で流れを見ながら、空欄を埋めるだけで作る。単独で動く1ファイル。外部へ通信しません。
   画面ではコマンドを実行しません（コピーして PowerShell や VS Code のターミナルに貼って使います）。
   quick-ref へは URL（#import=）で送れ、quick-ref のコードブロックからはここ（#fromqr=）へ届きます。 */
(function () {
  'use strict';
  if (window.__tpChunks) return;
  window.__tpChunks = true;

  var QR_URL = 'https://norinori-jan.github.io/quick-ref/';
  var ID_RE = /^[\p{L}\p{N}_.\-]+$/u;
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  // PowerShell の単引用符リテラル。‘ ’ ‚ ‛ も PowerShell では引用符なので、同じく二重にする
  function q(s) { return "'" + String(s).replace(/['‘’‚‛]/g, function (c) { return c + c; }) + "'"; }
  function lit(v) { return /^-?\d+(\.\d+)?$/.test(v) ? v : q(v); }
  function T(k, label, def, o) { var p = { k: k, label: label, type: 'txt', def: def }; if (o) for (var i in o) p[i] = o[i]; return p; }
  function N(k, label, def, min, max) { return { k: k, label: label, type: 'num', def: def, min: min, max: max }; }
  function SEL(k, label, def, opts) { return { k: k, label: label, type: 'sel', def: def, opts: opts }; }
  var WHATIF = SEL('w', '実行のしかた', '-WhatIf', [['-WhatIf', 'まず試す（何も変えず、やることだけ表示）'], ['', '本番で実行する']]);
  function sw(v) { return v.w ? ' ' + v.w : ''; }

  /* ---- ファイルを書き出す PowerShell を作る（here-string を使わないので入れ子にしても壊れない） ----
     .NET の書き込みは PowerShell の「今の場所」を知らないので、必ず絶対パスにして渡す */
  function here(rel) { return 'Join-Path (Get-Location).Path ' + q(rel); }
  function arr(name, lines) {
    return '$' + name + ' = @(\n' + lines.map(function (l) { return '  ' + q(l); }).join(',\n') + '\n) -join "`r`n"';
  }
  function wf(pathExpr, lines, o) {
    o = o || {};
    var out = ['$f = ' + pathExpr, 'New-Item -ItemType Directory -Force -Path (Split-Path -Parent $f) | Out-Null'];
    if (o.mode === 'bak') out.push("if (Test-Path -LiteralPath $f) { Copy-Item -LiteralPath $f -Destination ($f + '.bak') -Force }");
    else out.push("if (Test-Path -LiteralPath $f) { $f = $f + '.new'; Write-Host ('[SKIP] already exists. wrote to: ' + $f) }");
    out.push(arr('t', lines));
    out.push('[IO.File]::WriteAllText($f, $t + "`r`n", (New-Object Text.UTF8Encoding ' + (o.bom ? '$true' : '$false') + '))');
    out.push("Write-Host ('saved: ' + $f)");
    return out.join('\n');
  }
  function jl(obj) { return JSON.stringify(obj, null, 2).split('\n'); }

  var CH = [];
  function C(id, cat, risk, t, goal, params, steps, o) {
    var c = { id: id, cat: cat, risk: risk, t: t, goal: goal, params: params, steps: steps, result: '', warn: '' };
    if (o) for (var i in o) c[i] = o[i];
    CH.push(c);
  }
  function S(k, t, why, code) { return { k: k, t: t, why: why, c: code }; }

  /* ================= PowerShell ================= */
  C('ls-csv', 'ps', 0, 'フォルダのファイル一覧を CSV にする', '中にあるファイルの名前・大きさ・更新日を表にして保存する',
    [T('dir', '調べるフォルダ', '.'), T('ext', '拡張子の絞り込み（* なら全部）', '*'), T('out', '保存する CSV', 'files.csv')],
    function (v) {
      return [
        S('find', '集める', 'フォルダの下にあるファイルを、サブフォルダの中まで全部集める。-Filter で拡張子を絞る',
          `$files = Get-ChildItem -LiteralPath ${q(v.dir)} -Recurse -File -Filter ${q(v.ext)}`),
        S('do', '必要な列だけにする', '表に残す列（フルパス・大きさ・更新日）だけを選ぶ',
          `$rows = $files | Select-Object FullName, Length, LastWriteTime`),
        S('out', 'CSV に書く', 'Excel で開ける UTF-8 の CSV にする',
          `$rows | Export-Csv -LiteralPath ${q(v.out)} -NoTypeInformation -Encoding UTF8`),
        S('chk', '件数を確かめる', '何件書いたかを表示する',
          `Write-Host ('{0} files -> {1}' -f @($rows).Count, ${q(v.out)})`)];
    }, { result: 'CSV ファイルができる（Excel で開ける）' });

  C('sort-ext', 'ps', 1, '拡張子ごとのフォルダに仕分ける', '散らかったフォルダの中を、pdf・jpg・xlsx … のフォルダに分けて移す',
    [T('dir', '仕分けするフォルダ', '.'), WHATIF],
    function (v) {
      var w = sw(v);
      return [
        S('find', '対象を集める', 'そのフォルダ直下のファイルだけを集める（サブフォルダの中は触らない）',
          `$files = Get-ChildItem -LiteralPath ${q(v.dir)} -File`),
        S('do', '1つずつ仕分ける', '拡張子の名前のフォルダを作り、そこへ移す。拡張子がないものは noext へ',
          `foreach ($f in $files) {
  $ext = $f.Extension.TrimStart('.').ToLower()
  if ($ext -eq '') { $ext = 'noext' }
  $to = Join-Path $f.DirectoryName $ext
  New-Item -ItemType Directory -Force -Path $to${w} | Out-Null
  Move-Item -LiteralPath $f.FullName -Destination $to${w}
}`),
        S('chk', '結果を見る', '仕分け後のフォルダを表示する',
          `Get-ChildItem -LiteralPath ${q(v.dir)} -Directory | Select-Object Name`)];
    }, { result: '拡張子の名前のフォルダに、ファイルが移る', warn: '-WhatIf のあいだは何も動きません。表示を見て良ければ「本番で実行する」に切り替えます。同じ名前のファイルが先にあると、その1つはエラーになります。' });

  C('old-files', 'ps', 1, '古いファイルを別フォルダへ退避する', 'N 日より前に更新されたファイルを、消さずに退避先へ移す',
    [T('dir', '調べるフォルダ', '.'), N('days', '何日より古い？', 90, 1, 9999), T('to', '退避先フォルダ', 'archive'), WHATIF],
    function (v) {
      var w = sw(v);
      return [
        S('pre', '基準の日を決める', '今日から N 日さかのぼった日を作る',
          `$limit = (Get-Date).AddDays(-${v.days})`),
        S('find', '古いものを探す', '更新日が基準より前のファイルだけに絞る（サブフォルダは見ない）',
          `$old = Get-ChildItem -LiteralPath ${q(v.dir)} -File | Where-Object { $_.LastWriteTime -lt $limit }`),
        S('chk', '何件あるか見る', '移す前に、件数と名前を表示する',
          `Write-Host ('{0} files older than ${v.days} days' -f @($old).Count)
$old | Select-Object Name, LastWriteTime`),
        S('do', '退避先へ移す', '退避先フォルダを作って移す。削除はしない',
          `New-Item -ItemType Directory -Force -Path ${q(v.to)}${w} | Out-Null
$old | Move-Item -Destination ${q(v.to)}${w}`)];
    }, { result: '古いファイルが退避先に集まる（消えない）', warn: '退避先は、いま PowerShell がいる場所からの相対パスです。調べるフォルダの中に作ると、次回その中も対象になります。' });

  C('grep-files', 'ps', 0, '文字を含むファイルを探して一覧にする', '言葉が書かれた行を、ファイル名・行番号つきで探して保存する',
    [T('dir', '探すフォルダ', '.'), T('word', '探す言葉', 'TODO'), T('ext', '対象ファイル（*.txt など）', '*.txt'), T('out', '保存する CSV', 'hits.csv')],
    function (v) {
      return [
        S('find', '対象ファイルを集める', 'フォルダの下から、拡張子が合うファイルを集める',
          `$files = Get-ChildItem -LiteralPath ${q(v.dir)} -Recurse -File -Filter ${q(v.ext)}`),
        S('find', '言葉を探す', '-SimpleMatch は、記号を正規表現にせず、そのままの文字として探す',
          `$hits = $files | Select-String -Pattern ${q(v.word)} -SimpleMatch`),
        S('do', '表にする', 'ファイル・行番号・行の中身だけを残す',
          `$rows = $hits | Select-Object Path, LineNumber, Line`),
        S('out', '保存して先頭を見る', 'CSV に書き、画面には先頭の 20 行を出す',
          `$rows | Export-Csv -LiteralPath ${q(v.out)} -NoTypeInformation -Encoding UTF8
$rows | Select-Object -First 20`)];
    }, { result: '見つかった場所の一覧（CSV と画面）' });

  C('replace-in-files', 'ps', 2, '文字を一括で置き換える（バックアップつき）', 'フォルダの中のファイルで、ある言葉を別の言葉に変える。先に .bak を作る',
    [T('dir', '対象フォルダ', '.'), T('ext', '対象ファイル', '*.txt'), T('from', '置き換える前の言葉', 'old'), T('to', '置き換えたあとの言葉', 'new', { empty: true }),
      SEL('mode', '動かし方', 'list', [['list', '見るだけ（置き換えない）'], ['run', 'バックアップを作って置き換える']])],
    function (v) {
      var a = [
        S('find', '対象を集める', 'フォルダの下から、拡張子が合うファイルを集める',
          `$targets = Get-ChildItem -LiteralPath ${q(v.dir)} -Recurse -File -Filter ${q(v.ext)}`),
        S('find', '言葉を含むものだけに絞る', '-Quiet は「あったか」だけを true / false で返す',
          `$hit = $targets | Where-Object { Select-String -LiteralPath $_.FullName -Pattern ${q(v.from)} -SimpleMatch -Quiet }`),
        S('chk', '対象を見る', '置き換える前に、どのファイルが対象かを表示する',
          `Write-Host ('{0} files will change' -f @($hit).Count)
$hit | Select-Object FullName`)];
      if (v.mode === 'run') {
        a.push(S('do', 'バックアップを作る', '元のファイルの隣に .bak のコピーを作る',
          `foreach ($f in $hit) { Copy-Item -LiteralPath $f.FullName -Destination ($f.FullName + '.bak') -Force }`));
        a.push(S('do', '置き換えて書き戻す', 'UTF-8（BOM なし）で書き戻す',
          `$utf8 = New-Object Text.UTF8Encoding $false
foreach ($f in $hit) {
  $text = [IO.File]::ReadAllText($f.FullName)
  [IO.File]::WriteAllText($f.FullName, $text.Replace(${q(v.from)}, ${q(v.to)}), $utf8)
}`));
      }
      return a;
    }, { result: '対象のファイルが書き換わる（元は .bak に残る）', warn: 'UTF-8 のファイル向けです。Shift-JIS のファイルは文字化けします。まず「見るだけ」で対象を確かめてから、置き換える設定にします。' });

  C('rename-seq', 'ps', 1, 'ファイル名に連番をつける', 'img_001.jpg、img_002.jpg … のように、名前順に番号つきの名前へ変える',
    [T('dir', '対象フォルダ', '.'), T('ext', '対象ファイル', '*.jpg'), T('prefix', '名前の頭につける文字', 'img_', { empty: true }), N('digits', '番号の桁数', 3, 1, 8), WHATIF],
    function (v) {
      var w = sw(v);
      return [
        S('find', '名前順に並べる', '対象ファイルを名前順に集める',
          `$files = Get-ChildItem -LiteralPath ${q(v.dir)} -File -Filter ${q(v.ext)} | Sort-Object Name`),
        S('do', '1つずつ新しい名前にする', '1 から数え、頭の文字 + 番号 + 元の拡張子 にする',
          `$i = 1
foreach ($f in $files) {
  $new = '{0}{1:D${v.digits}}{2}' -f ${q(v.prefix)}, $i, $f.Extension
  Rename-Item -LiteralPath $f.FullName -NewName $new${w}
  $i++
}`),
        S('chk', '結果を見る', '変えたあとの名前を表示する',
          `Get-ChildItem -LiteralPath ${q(v.dir)} -File -Filter ${q(v.ext)} | Select-Object Name`)];
    }, { result: 'ファイル名が連番になる', warn: '変更後の名前が、すでにある別のファイル名と同じになるとエラーです。-WhatIf で先に確かめてください。' });

  C('csv-filter', 'ps', 0, 'CSV を条件で絞って別の CSV にする', '列の値が条件に合う行だけを取り出す',
    [T('in', '読む CSV', 'data.csv'), T('col', '列の名前', 'name'),
      SEL('op', '条件', '-eq', [['-eq', '-eq（等しい）'], ['-ne', '-ne（等しくない）'], ['-gt', '-gt（より大きい）'], ['-lt', '-lt（より小さい）'], ['-ge', '-ge（以上）'], ['-le', '-le（以下）'], ['-like', '-like（* で部分一致）']]),
      T('val', '値', 'abc'), T('out', '保存する CSV', 'result.csv')],
    function (v) {
      var numOp = /^-(gt|lt|ge|le)$/.test(v.op) && /^-?\d+(\.\d+)?$/.test(v.val);
      var lhs = (numOp ? '[double]' : '') + '$_.' + q(v.col);
      return [
        S('find', 'CSV を読む', '1行目の見出しを列の名前として、行を読み込む',
          `$rows = Import-Csv -LiteralPath ${q(v.in)} -Encoding UTF8`),
        S('do', '条件で絞る', numOp ? '数字として比べるので [double] をつける' : '文字として比べる',
          `$hit = $rows | Where-Object { ${lhs} ${v.op} ${lit(v.val)} }`),
        S('out', '別の CSV に書く', '絞った行だけを書き出す',
          `$hit | Export-Csv -LiteralPath ${q(v.out)} -NoTypeInformation -Encoding UTF8`),
        S('chk', '件数を確かめる', '元の行数と、絞ったあとの行数を表示する',
          `Write-Host ('{0} -> {1} rows' -f @($rows).Count, @($hit).Count)`)];
    }, { result: '条件に合う行だけの CSV' });

  C('json-extract', 'ps', 0, 'JSON から項目を抜き出して表にする', 'JSON の配列から、決めた項目だけを CSV にする',
    [T('in', '読む JSON', 'data.json'), T('prop', '配列がある場所（なければ空）', 'items', { empty: true, re: /^[\p{L}\p{N}_.]*$/u, reMsg: '英数字・日本語・_ . だけ' }),
      T('fields', '取り出す項目（, で区切る）', 'id,name', { list: /^[\p{L}\p{N}_]+$/u }), T('out', '保存する CSV', 'items.csv')],
    function (v) {
      var f = v.fields.split(',').map(function (x) { return x.trim(); }).filter(Boolean).join(', ');
      return [
        S('find', 'JSON を読む', 'ファイル全体を文字として読み、オブジェクトに変える',
          `$data = Get-Content -LiteralPath ${q(v.in)} -Raw -Encoding UTF8 | ConvertFrom-Json`),
        S('find', '配列を取り出す', v.prop ? '指定した場所の配列を取り出す' : 'ファイル全体が配列なので、そのまま使う',
          `$list = $data${v.prop ? '.' + v.prop : ''}`),
        S('do', '項目を選ぶ', '欲しい項目だけを残す',
          `$rows = $list | Select-Object ${f}`),
        S('out', '保存して先頭を見る', 'CSV に書き、先頭の 10 行を表示する',
          `$rows | Export-Csv -LiteralPath ${q(v.out)} -NoTypeInformation -Encoding UTF8
$rows | Select-Object -First 10`)];
    }, { result: '選んだ項目の CSV' });

  C('zip-backup', 'ps', 1, '日付つき zip でバックアップする', 'フォルダを日時つきの zip にして保存し、古い zip を決めた数だけ残して整理する',
    [T('src', 'バックアップするフォルダ', '.'), T('dst', 'zip を置くフォルダ', '..\\backup'), T('name', 'zip の名前の頭', 'backup', { id: true }), N('keep', '残す世代の数', 5, 1, 999), WHATIF],
    function (v) {
      var w = sw(v);
      return [
        S('pre', '日時の名前を作る', '例: 20261212-153000',
          `$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'`),
        S('pre', '置き場所を作る', 'なければ作る（あっても何も起きない）',
          `New-Item -ItemType Directory -Force -Path ${q(v.dst)} | Out-Null
$zip = Join-Path ${q(v.dst)} (${q(v.name + '-')} + $stamp + '.zip')`),
        S('do', '圧縮する', 'フォルダの中身をまとめて zip にする',
          `Compress-Archive -Path (Join-Path ${q(v.src)} '*') -DestinationPath $zip`),
        S('chk', 'できたか見る', 'zip の場所と大きさを表示する',
          `Write-Host ('{0} ({1} KB)' -f $zip, [math]::Round((Get-Item -LiteralPath $zip).Length / 1KB))`),
        S('do', '古い zip を整理する', '新しい順に並べ、決めた数より古いものを消す',
          `Get-ChildItem -LiteralPath ${q(v.dst)} -Filter ${q(v.name + '-*.zip')} | Sort-Object LastWriteTime -Descending | Select-Object -Skip ${v.keep} | Remove-Item${w}`)];
    }, { result: 'zip ができて、古い zip が整理される', warn: '置き場所を、バックアップするフォルダの中にしないでください（圧縮中の zip まで入ってしまいます）。最後の行は、消すので、まず -WhatIf で確かめます。' });

  C('log-errors', 'ps', 0, 'ログから ERROR の行を抜き出す', 'ログファイルで、ある言葉を含む行だけを抜き出して数え、別ファイルに保存する',
    [T('file', 'ログファイル', 'app.log'), T('word', '探す言葉', 'ERROR'), T('out', '保存するファイル', 'errors.txt'),
      SEL('enc', 'ログの文字コード', 'UTF8', [['UTF8', 'UTF-8'], ['Default', 'Shift-JIS（日本語 Windows の標準）']])],
    function (v) {
      return [
        S('find', 'ログを読む', '1行ずつの文字として読み込む',
          `$lines = Get-Content -LiteralPath ${q(v.file)} -Encoding ${v.enc}`),
        S('find', '言葉を含む行を探す', '大文字・小文字は区別しない。記号は、そのままの文字として探す',
          `$hit = $lines | Select-String -Pattern ${q(v.word)} -SimpleMatch`),
        S('chk', '件数を見る', '何行見つかったか表示する',
          `Write-Host ('{0} of {1} lines' -f @($hit).Count, @($lines).Count)`),
        S('out', '別ファイルに保存する', '見つかった行の文字だけを書き出す',
          `$hit | ForEach-Object { $_.Line } | Set-Content -LiteralPath ${q(v.out)} -Encoding UTF8`)];
    }, { result: '該当行だけのテキスト', warn: '文字化けしたときは、文字コードを切り替えます。' });

  C('hash-verify', 'ps', 0, 'ダウンロードしたファイルのハッシュを照合する', 'サイトに書かれた SHA256 と、手元のファイルの値が同じか確かめる',
    [T('file', '確かめるファイル', 'setup.exe'), T('exp', 'サイトに書かれた SHA256（64 文字）', '0000000000000000000000000000000000000000000000000000000000000000', { re: /^[0-9a-fA-F]{64}$/, reMsg: '16進数 64 文字' })],
    function (v) {
      return [
        S('pre', '正しい値を置く', 'サイトに書かれていた値',
          `$exp = ${q(v.exp)}`),
        S('find', '手元の値を計算する', 'ファイルから SHA256 を計算する',
          `$h = (Get-FileHash -LiteralPath ${q(v.file)} -Algorithm SHA256).Hash`),
        S('chk', '比べる', '大文字・小文字は区別せず比べ、結果を出す',
          `if ($h -ieq $exp) { Write-Host '[OK] match' } else { Write-Host '[NG] different'; Write-Host $h }`)];
    }, { result: '[OK] か [NG] が出る', warn: '[NG] のファイルは開かず、取りなおしてください。' });

  C('download-verify', 'ps', 0, 'ファイルを取ってきて、ハッシュを確かめる', 'https の URL からダウンロードし、大きさとハッシュを表示する（値があれば照合）',
    [T('url', 'ダウンロードする URL（https）', 'https://example.com/file.zip', { re: /^https:\/\/[^\s'"`\u2018\u2019]+$/, reMsg: 'https:// で始まる URL' }), T('out', '保存する名前', 'download.zip'),
      T('sha', '正しい SHA256（なければ空）', '', { empty: true, re: /^([0-9a-fA-F]{64})?$/, reMsg: '空か、16進数 64 文字' })],
    function (v) {
      var a = [
        S('pre', '通信の方式をそろえる', 'Windows PowerShell 5.1 は、これがないと https で失敗することがある',
          `[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12`),
        S('do', '取ってくる', 'URL のファイルを保存する',
          `Invoke-WebRequest -Uri ${q(v.url)} -OutFile ${q(v.out)} -UseBasicParsing`),
        S('chk', '大きさを見る', '保存できたか、KB で表示する',
          `Write-Host ('{0} KB' -f [math]::Round((Get-Item -LiteralPath ${q(v.out)}).Length / 1KB))`),
        S('chk', 'ハッシュを出す', '照合用の値を表示する',
          `$h = (Get-FileHash -LiteralPath ${q(v.out)} -Algorithm SHA256).Hash
Write-Host $h`)];
      if (v.sha) a.push(S('chk', '正しい値と比べる', '一致したか表示する',
        `if ($h -ieq ${q(v.sha)}) { Write-Host '[OK] match' } else { Write-Host '[NG] different' }`));
      return a;
    }, { result: 'ファイルが保存され、ハッシュが出る' });

  C('schedule-task', 'ps', 1, 'スクリプトを毎日決まった時刻に動かす', 'Windows のタスク スケジューラに、毎日の実行を登録する',
    [T('name', 'タスクの名前', 'MyDailyTask', { id: true }), T('script', '動かす .ps1 のフルパス', 'C:\\scripts\\run.ps1'), T('time', '毎日の時刻（24 時間）', '09:00', { re: /^([01]\d|2[0-3]):[0-5]\d$/, reMsg: '09:00 の形' })],
    function (v) {
      return [
        S('pre', '何を動かすか', 'PowerShell で、その .ps1 を実行する',
          `$act = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -ExecutionPolicy Bypass -File "' + ${q(v.script)} + '"')`),
        S('pre', 'いつ動かすか', '毎日、決めた時刻',
          `$trg = New-ScheduledTaskTrigger -Daily -At ${q(v.time)}`),
        S('do', '登録する', '同じ名前があるとエラー。その場合は先に消す',
          `Register-ScheduledTask -TaskName ${q(v.name)} -Action $act -Trigger $trg`),
        S('chk', '登録を確かめる', '次に動く時刻などを表示する',
          `Get-ScheduledTask -TaskName ${q(v.name)} | Get-ScheduledTaskInfo`),
        S('chk', '消したいとき', '行頭の # を外して動かすと、登録が消える',
          `# Unregister-ScheduledTask -TaskName ${q(v.name)} -Confirm:$false`)];
    }, { result: 'タスク スケジューラに登録される', warn: '管理者として開いた PowerShell が必要なことがあります。' });

  C('env-path', 'ps', 1, '環境変数 PATH に、フォルダを追加する', 'コマンドとして呼べるフォルダを増やす（自分のアカウントだけ）',
    [T('dir', '追加するフォルダ', 'C:\\tools')],
    function (v) {
      return [
        S('find', '今の PATH を読む', '自分のアカウントの PATH を取り出す。なければ空にする',
          `$cur = [Environment]::GetEnvironmentVariable('Path', 'User')
if (-not $cur) { $cur = '' }`),
        S('do', 'なければ足す', 'すでに入っていたら何もしない',
          `$new = ${q(v.dir)}
if (($cur -split ';') -contains $new) {
  Write-Host 'already in PATH'
} else {
  [Environment]::SetEnvironmentVariable('Path', ($cur.TrimEnd(';') + ';' + $new).TrimStart(';'), 'User')
  Write-Host 'added. open a new PowerShell window'
}`)];
    }, { result: '新しく開いた PowerShell から、そのフォルダのコマンドが使える', warn: 'いま開いているウィンドウには反映されません。新しく開き直します。' });

  C('dup-files', 'ps', 0, '同じ中身のファイルを探す', '名前が違っても、中身が同じファイルの組を見つける（消しはしない）',
    [T('dir', '調べるフォルダ', '.')],
    function (v) {
      return [
        S('find', 'ハッシュを全部計算する', '中身が同じなら、ハッシュも同じになる',
          `$hs = Get-ChildItem -LiteralPath ${q(v.dir)} -Recurse -File | Get-FileHash -Algorithm SHA256`),
        S('do', '同じハッシュでまとめる', '2つ以上あるグループだけ残す',
          `$dups = $hs | Group-Object Hash | Where-Object { $_.Count -gt 1 }`),
        S('chk', '一覧を出す', 'グループごとに、ファイルの場所を並べて表示する',
          `Write-Host ('{0} groups' -f @($dups).Count)
$dups | ForEach-Object { $_.Group.Path; '' }`)];
    }, { result: '重複しているファイルの組が表示される', warn: '時間がかかります。このあとで消すかどうかは、一覧を見て自分で決めます。' });

  C('safe-skeleton', 'ps', 0, '安全に動かすスクリプトの型（ログつき）', '失敗したら止まり、記録が残る、実務スクリプトの土台',
    [T('dir', 'ログを置くフォルダ', 'logs'), T('name', 'ログの名前', 'job', { id: true })],
    function (v) {
      return [
        S('pre', '失敗したら止める', 'エラーを見逃さず、そこで止める設定',
          `$ErrorActionPreference = 'Stop'`),
        S('pre', 'ログを始める', '画面に出たことを、日時つきのファイルに記録する',
          `New-Item -ItemType Directory -Force -Path ${q(v.dir)} | Out-Null
$log = Join-Path ${q(v.dir)} (${q(v.name + '-')} + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.log')
Start-Transcript -Path $log | Out-Null`),
        S('do', '本体を try の中で動かす', '失敗したら catch で理由を出す。どちらでも最後にログを閉じる',
          `try {
  Write-Host 'start'
  Write-Host 'work here'
  Write-Host '[OK] done'
} catch {
  Write-Host ('[NG] ' + $_.Exception.Message)
} finally {
  Stop-Transcript | Out-Null
}`)];
    }, { result: 'logs フォルダにログができる', warn: '"work here" の行を、自分の処理に置き換えて使います。' });

  /* ================= VS Code ================= */
  var EXT_ID = /^[A-Za-z0-9][A-Za-z0-9-]*\.[A-Za-z0-9][A-Za-z0-9.-]*$/;
  var NO_CODE = "if (-not $ok) { Write-Host '[NG] code command not found. VS Code: Ctrl+Shift+P -> Shell Command: Install code command in PATH' }";

  C('vsc-ext-install', 'vsc', 1, '拡張機能をまとめて入れる', '拡張機能の ID を並べて、コマンドでいっぺんに入れる',
    [T('list', '拡張機能の ID（, で区切る）', 'ms-vscode.powershell,esbenp.prettier-vscode,eamodio.gitlens', { list: EXT_ID })],
    function (v) {
      var ids = v.list.split(',').map(function (x) { return x.trim(); }).filter(Boolean).map(q).join(', ');
      return [
        S('pre', 'code コマンドが使えるか見る', 'VS Code をコマンドから操作する入口。なければ [NG] を出す',
          `$ok = [bool](Get-Command code -ErrorAction SilentlyContinue)
${NO_CODE}`),
        S('pre', '入れる拡張機能の一覧', 'ID は、拡張機能のページの「Identifier」に書いてある',
          `$ids = @(${ids})`),
        S('do', '1つずつ入れる', '入っているものは上書き（--force）',
          `if ($ok) { foreach ($id in $ids) { & code --install-extension $id --force } }`),
        S('chk', '入っている一覧を見る', '今入っている拡張機能の ID を表示する',
          `if ($ok) { & code --list-extensions }`)];
    }, { result: '拡張機能が入る', warn: '拡張機能は、入れる前にページで作者を確かめます。' });

  C('vsc-ext-sync', 'vsc', 0, '拡張機能の一覧を保存して、別の PC に入れ直す', '今の拡張機能をファイルに書き出す／そのファイルから全部入れる',
    [SEL('mode', 'やること', 'save', [['save', '一覧を保存する（今の PC）'], ['restore', '一覧から入れる（別の PC）']]), T('file', '一覧のファイル', 'vscode-extensions.txt')],
    function (v) {
      var a = [S('pre', 'code コマンドが使えるか見る', 'なければ [NG] を出す', `$ok = [bool](Get-Command code -ErrorAction SilentlyContinue)
${NO_CODE}`)];
      if (v.mode === 'save') {
        a.push(S('out', '一覧を書き出す', '1行に1つ、拡張機能の ID',
          `if ($ok) { & code --list-extensions | Set-Content -LiteralPath ${q(v.file)} -Encoding UTF8 }`));
        a.push(S('chk', '中身を見る', '書けたか確かめる', `if ($ok) { Get-Content -LiteralPath ${q(v.file)} }`));
      } else {
        a.push(S('find', '一覧を読む', '空の行は飛ばす', `$ids = Get-Content -LiteralPath ${q(v.file)} -Encoding UTF8 | Where-Object { $_.Trim() }`));
        a.push(S('do', '1つずつ入れる', '', `if ($ok) { foreach ($id in $ids) { & code --install-extension $id.Trim() --force } }`));
      }
      return a;
    }, { result: '一覧のファイルができる／拡張機能が入る' });

  C('vsc-open', 'vsc', 0, 'VS Code をコマンドで開く', 'フォルダ・ファイル・指定の行・2つの比較を、ターミナルから開く',
    [T('dir', '開くフォルダ', '.'), T('file', '開くファイル', 'README.md'), N('line', '開く行', 1, 1, 999999), T('file2', '比べる相手のファイル', 'README.md.bak')],
    function (v) {
      return [
        S('do', 'フォルダを開く', '指定したフォルダを、VS Code で開く', `& code ${q(v.dir)}`),
        S('do', '新しいウィンドウで開く', '今のウィンドウを残したいとき', `& code -n ${q(v.dir)}`),
        S('do', '指定の行を開く', 'ファイル名:行番号 の形', `& code -g ${q(v.file + ':' + v.line)}`),
        S('do', '2つのファイルを比べる', '差分が左右に並んで出る', `& code --diff ${q(v.file)} ${q(v.file2)}`)];
    }, { result: 'VS Code が開く', warn: '4つのうち、使いたい行だけを動かします。' });

  C('vsc-tasks', 'vsc', 1, 'VS Code のタスクを作る（tasks.json）', 'Ctrl+Shift+P →「Tasks: Run Task」で、スクリプトをボタンのように動かせるようにする',
    [T('label', 'タスクの名前', 'run-script', { id: true }), T('script', '動かす .ps1（フォルダからの相対パス）', 'scripts\\run.ps1'),
      SEL('group', '種類', 'build', [['build', 'ビルド（Ctrl+Shift+B で動く）'], ['test', 'テスト'], ['', '指定しない']])],
    function (v) {
      var t = { label: v.label, type: 'shell', command: 'powershell', args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', '${workspaceFolder}\\' + v.script], problemMatcher: [] };
      if (v.group) t.group = v.group;
      return [
        S('out', 'tasks.json を書く', '.vscode フォルダの中に作る。すでにあれば、tasks.json.new に書いて上書きしない',
          wf(here('.vscode\\tasks.json'), jl({ version: '2.0.0', tasks: [t] }), { mode: 'safe' })),
        S('chk', '使い方を表示する', 'VS Code でそのフォルダを開き、タスクを選んで動かす',
          `Write-Host ${q('VS Code: Ctrl+Shift+P -> Tasks: Run Task -> ' + v.label)}`)];
    }, { result: '.vscode\\tasks.json ができる', warn: 'VS Code でフォルダを開いた場所（作業フォルダ）で動かします。' });

  C('vsc-settings', 'vsc', 1, '作業フォルダの設定（settings.json）を作る', '保存で整形・文字コード・改行・字下げを、フォルダごとにそろえる',
    [N('tab', '字下げの幅', 2, 1, 8), SEL('eol', '改行', 'lf', [['lf', 'LF（Git・Web の標準）'], ['crlf', 'CRLF（Windows）']]),
      SEL('fmt', '保存で整形', 'true', [['true', 'する'], ['false', 'しない']])],
    function (v) {
      var o = { 'editor.tabSize': Number(v.tab), 'editor.formatOnSave': v.fmt === 'true', 'files.eol': v.eol === 'crlf' ? '\r\n' : '\n', 'files.encoding': 'utf8', 'files.trimTrailingWhitespace': true, 'files.insertFinalNewline': true, 'files.autoSave': 'afterDelay', 'terminal.integrated.defaultProfile.windows': 'PowerShell' };
      return [
        S('out', 'settings.json を書く', 'この作業フォルダだけに効く設定。すでにあれば settings.json.new に書く',
          wf(here('.vscode\\settings.json'), jl(o), { mode: 'safe' })),
        S('chk', '開いて確かめる', '', `if (Get-Command code -ErrorAction SilentlyContinue) { & code '.vscode\\settings.json' }`)];
    }, { result: '.vscode\\settings.json ができる' });

  C('vsc-snippet', 'vsc', 1, 'スニペット（短い入力で長い文を出す）を作る', '例: ts と打つと、決まった数行が出る',
    [SEL('lang', '言語', 'powershell', [['powershell', 'PowerShell'], ['javascript', 'JavaScript'], ['json', 'JSON'], ['markdown', 'Markdown'], ['python', 'Python']]),
      T('name', 'スニペットの名前', 'try-catch', { id: true }), T('prefix', '呼び出す短い言葉', 'tc', { id: true }),
      T('body', '出す文（| で改行。$1 は入力位置）', 'try {|  $1|} catch {|  Write-Host $_.Exception.Message|}'), T('desc', '説明', 'try と catch の型')],
    function (v) {
      var o = {}; o[v.name] = { prefix: v.prefix, body: v.body.split('|'), description: v.desc };
      return [
        S('out', 'スニペットのファイルを書く', 'VS Code のユーザー設定の snippets フォルダに作る。すでにあれば .new に書く',
          wf('Join-Path $env:APPDATA ' + q('Code\\User\\snippets\\' + v.lang + '.json'), jl(o), { mode: 'safe' })),
        S('chk', '使い方を表示する', '', `Write-Host ${q('open a ' + v.lang + ' file, type ' + v.prefix + ' and press Tab')}`)];
    }, { result: '短い言葉 + Tab で、文が出る', warn: 'すでに同じ言語のスニペットがあるときは、.new の中身を、元のファイルに足します。' });

  C('vsc-keybind', 'vsc', 0, 'ショートカットキーを1つ足す', 'キーの組み合わせに、VS Code の操作をひもづける',
    [T('key', 'キー', 'ctrl+alt+t', { re: /^[a-z0-9+\[\]\\\/.,;'`=-]+$/i, reMsg: 'ctrl+alt+t のように' }),
      SEL('cmd', '操作', 'workbench.action.terminal.toggleTerminal', [['workbench.action.terminal.toggleTerminal', 'ターミナルを出す・隠す'], ['workbench.action.tasks.runTask', 'タスクを選んで動かす'], ['editor.action.formatDocument', '文書を整形する'], ['workbench.action.files.saveAll', 'すべて保存する'], ['workbench.action.toggleSidebarVisibility', 'サイドバーを出す・隠す']])],
    function (v) {
      return [
        S('pre', '足す1件を作る', 'keybindings.json の中の1件分',
          arr('json', ['  { "key": ' + JSON.stringify(v.key) + ', "command": ' + JSON.stringify(v.cmd) + ' }'])),
        S('do', 'クリップボードに入れる', '貼り付けるために', `Set-Clipboard -Value $json`),
        S('do', 'ファイルを開く', 'keybindings.json が開く。[ ] の中の、前の行の末尾にカンマをつけて、続けて貼り付ける',
          `$kb = Join-Path $env:APPDATA 'Code\\User\\keybindings.json'
if (Get-Command code -ErrorAction SilentlyContinue) { & code $kb }`)];
    }, { result: 'クリップボードに1件が入り、設定ファイルが開く', warn: '設定ファイルは、自動では書き換えません（中身を壊さないため）。貼り付けは、自分で行います。' });

  C('vsc-launch', 'vsc', 1, 'F5 で動かす設定（launch.json）を作る', 'F5 を押すだけで、今のファイルを動かし、止めて調べられるようにする',
    [SEL('kind', '種類', 'node', [['node', 'Node.js'], ['powershell', 'PowerShell'], ['python', 'Python']]), T('prog', '動かす .js（Node のとき）', 'index.js')],
    function (v) {
      var c;
      if (v.kind === 'node') c = { name: 'Node: run', type: 'node', request: 'launch', program: '${workspaceFolder}/' + v.prog, skipFiles: ['<node_internals>/**'] };
      else if (v.kind === 'powershell') c = { name: 'PowerShell: run this file', type: 'PowerShell', request: 'launch', script: '${file}', cwd: '${workspaceFolder}' };
      else c = { name: 'Python: run this file', type: 'debugpy', request: 'launch', program: '${file}', console: 'integratedTerminal' };
      return [
        S('out', 'launch.json を書く', 'すでにあれば launch.json.new に書く',
          wf(here('.vscode\\launch.json'), jl({ version: '0.2.0', configurations: [c] }), { mode: 'safe' })),
        S('chk', '使い方を表示する', '', `Write-Host 'VS Code: open the file, press F5'`)];
    }, { result: '.vscode\\launch.json ができる' });

  C('vsc-hygiene', 'vsc', 1, '作業フォルダの基本ファイルを3つ作る', '.editorconfig（字下げと改行）・.gitattributes（改行の扱い）・.gitignore（Git に入れないもの）',
    [SEL('eol', '改行', 'lf', [['lf', 'LF（Git・Web の標準）'], ['crlf', 'CRLF（Windows）']]), N('indent', '字下げの幅', 2, 1, 8),
      SEL('stack', 'プロジェクトの種類', 'node', [['node', 'Node.js'], ['python', 'Python'], ['none', '指定しない']])],
    function (v) {
      var ec = ['root = true', '', '[*]', 'charset = utf-8', 'end_of_line = ' + v.eol, 'insert_final_newline = true', 'trim_trailing_whitespace = true', 'indent_style = space', 'indent_size = ' + v.indent, '', '[*.ps1]', 'charset = utf-8-bom', 'end_of_line = crlf', '', '[*.md]', 'trim_trailing_whitespace = false'];
      var ga = ['* text=auto eol=' + v.eol, '*.ps1 text eol=crlf', '*.png binary', '*.jpg binary', '*.zip binary'];
      var gi = { node: ['node_modules/', 'dist/', '.env', '*.log'], python: ['__pycache__/', '*.pyc', '.venv/', '.env'], none: ['.env', '*.log'] }[v.stack].concat(['Thumbs.db', '.DS_Store']);
      return [
        S('out', '.editorconfig を書く', '編集ソフトが、字下げ・改行・文字コードをそろえてくれる', wf(here('.editorconfig'), ec, { mode: 'safe' })),
        S('out', '.gitattributes を書く', 'Git が改行を勝手に変えないようにする', wf(here('.gitattributes'), ga, { mode: 'safe' })),
        S('out', '.gitignore を書く', 'パスワードや、生成物を Git に入れない', wf(here('.gitignore'), gi, { mode: 'safe' }))];
    }, { result: '3つのファイルができる', warn: 'すでにあるファイルは上書きせず、.new に書きます。' });

  C('vsc-newproject', 'vsc', 1, '新しいプロジェクトのフォルダを作って開く', 'フォルダ・README・Git の準備まで作り、VS Code で開く',
    [T('name', 'プロジェクトの名前', 'my-app', { id: true }), T('base', '作る場所', '.')],
    function (v) {
      return [
        S('pre', '作る場所を決める', 'すでに同じ名前があれば、何もしない',
          `$p = Join-Path ${q(v.base)} ${q(v.name)}
$ok = -not (Test-Path -LiteralPath $p)
if (-not $ok) { Write-Host '[NG] already exists' }`),
        S('do', 'フォルダと README を作る', '', `if ($ok) {
  New-Item -ItemType Directory -Path $p | Out-Null
  Set-Content -LiteralPath (Join-Path $p 'README.md') -Value ${q('# ' + v.name)} -Encoding UTF8
}`),
        S('do', 'Git を始める', 'このフォルダを Git で管理できるようにする', `if ($ok) { & git -C $p init }`),
        S('do', 'VS Code で開く', '', `if ($ok -and (Get-Command code -ErrorAction SilentlyContinue)) { & code $p }`)];
    }, { result: '新しいフォルダが VS Code で開く' });

  /* ================= Git ================= */
  var NOQ = { noq: true };
  var BR = { re: /^[A-Za-z0-9][A-Za-z0-9._\/-]*$/, reMsg: '英数字と . _ / - だけ' };

  C('git-daily', 'git', 1, '毎日の保存（状況を見て、コミットして、送る）', '変更を確かめてから、1回分としてまとめて保存し、GitHub に送る',
    [T('msg', '変更のひとこと（英語がおすすめ）', 'update notes', NOQ)],
    function (v) {
      return [
        S('chk', '状況を見る', 'どのファイルが変わったか', `git status -s`),
        S('chk', '変更の量を見る', '送る前に、増減の行数を見る', `git diff --stat`),
        S('do', 'まとめて入れて、保存する', '全部をコミット対象にして、ひとことをつけて保存する', `git add -A
git commit -m ${q(v.msg)}`),
        S('out', 'GitHub に送る', '拒否されたら、git pull --rebase をしてから、もう一度', `git push`)];
    }, { result: 'GitHub に変更が届く', warn: '機密のファイル（鍵・パスワード）が git status に出ていないか、送る前に見てください。' });

  C('git-branch', 'git', 0, '枝を作って作業する', 'main は触らず、枝（ブランチ）で作業して、あとで合わせる',
    [T('branch', '枝の名前', 'feature/notes', BR), T('base', '元になる枝', 'main', BR)],
    function (v) {
      return [
        S('pre', '元の枝を最新にする', '先に最新を取ってから枝を作ると、ずれにくい', `git switch ${v.base}
git pull --ff-only`),
        S('do', '枝を作って移る', '', `git switch -c ${v.branch}`),
        S('do', '作業のあとで保存する', '行頭の # を外して使う', `# git add -A
# git commit -m 'work in progress'`),
        S('out', '枝を GitHub に送る', '初回は -u で、送り先を覚えさせる', `git push -u origin ${v.branch}`),
        S('chk', '元の枝へ戻るとき', '行頭の # を外して使う', `# git switch ${v.base}`)];
    }, { result: '新しい枝ができ、GitHub に届く' });

  C('git-undo', 'git', 2, '取り消す（状況別）', '「変更を捨てる」「add を戻す」「直前のコミットを戻す」「メッセージを直す」',
    [SEL('kind', '何を取り消す？', 'restore', [['restore', 'ファイルの変更を捨てる（戻せない）'], ['unstage', 'add を取り消す（変更は残る）'], ['soft', '直前のコミットを取り消す（変更は残る）'], ['amend', '直前のコミットのメッセージを直す']]),
      T('file', 'ファイル', 'README.md'), T('msg', '新しいメッセージ', 'fix message', NOQ)],
    function (v) {
      var m = {
        restore: S('do', '変更を捨てる', '最後のコミットの状態に戻る。捨てた変更は戻せない', `git restore -- ${q(v.file)}`),
        unstage: S('do', 'add を取り消す', 'ファイルの中身は、そのまま', `git restore --staged -- ${q(v.file)}`),
        soft: S('do', 'コミットを取り消す', '変更はそのまま残る。まだ push していないコミットだけに使う', `git reset --soft HEAD~1`),
        amend: S('do', 'メッセージを直す', 'まだ push していないコミットだけに使う', `git commit --amend -m ${q(v.msg)}`)
      };
      return [S('chk', 'まず状況を見る', '何が起きているか確かめる', `git status -s
git log --oneline -3`), m[v.kind], S('chk', 'もう一度見る', '直ったか確かめる', `git status -s`)];
    }, { result: '状況に応じて元に戻る', warn: '「変更を捨てる」は戻せません。push したあとのコミットには、reset や amend を使いません。' });

  C('git-clone', 'git', 0, '別の PC で GitHub から取ってきて、名前を設定する', 'clone して、そのフォルダだけの名前とメールを決める',
    [T('url', 'GitHub の URL', 'https://github.com/norinori-jan/table-pad.git', { re: /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+(\.git)?$/, reMsg: 'https://github.com/○/○ の形' }), T('dir', '置くフォルダ名', 'table-pad', { id: true }),
      T('user', 'コミットに出る名前', 'Your Name', NOQ), T('mail', 'コミットに出るメール', 'you@example.com', { re: /^[^\s'"]+@[^\s'"]+$/, reMsg: 'メールの形' })],
    function (v) {
      return [
        S('find', '取ってくる', '履歴ごと、手元にコピーする', `git clone ${q(v.url)} ${q(v.dir)}`),
        S('pre', 'そのフォルダへ入る', '', `Set-Location -LiteralPath ${q(v.dir)}`),
        S('do', '名前とメールを決める', 'このフォルダだけに効く（--global をつけない）', `git config user.name ${q(v.user)}
git config user.email ${q(v.mail)}`),
        S('chk', '確かめる', '', `git config --local --list | Select-String 'user'
git status -s`)];
    }, { result: 'フォルダができて、名前が設定される' });

  C('git-search', 'git', 0, '履歴から探す', '言葉・変更内容・ファイルの歴史・「この行は誰がいつ」を調べる',
    [T('word', '探す言葉', 'login', NOQ), T('file', 'ファイル（なければ空）', 'index.html', { empty: true })],
    function (v) {
      var a = [
        S('find', 'メッセージで探す', 'コミットのひとことに、その言葉があるもの', `git log --oneline -i --grep=${q(v.word)}`),
        S('find', '中身の変更で探す', 'その言葉が、増えた・減ったコミット', `git log --oneline -S${q(v.word)}`)];
      if (v.file) {
        a.push(S('find', 'ファイルの歴史', '名前を変えても追いかける', `git log --oneline --follow -- ${q(v.file)}`));
        a.push(S('find', 'この行は誰がいつ', '行ごとに、最後に直した人と日付', `git blame -- ${q(v.file)}`));
      }
      return a;
    }, { result: '見つかったコミットの一覧' });

  C('git-guard', 'git', 0, '押す前の安全チェック（貼り付けブロックの型）', 'フォルダ名・未保存の変更・手元が先に進みすぎていないかを確かめてから最新にする',
    [T('name', '期待するフォルダ名', 'table-pad', { id: true }), T('br', '枝の名前', 'main', BR)],
    function (v) {
      return [
        S('pre', 'いまの場所を確かめる', 'Git のフォルダか、名前が合っているか', `$top = (& git rev-parse --show-toplevel 2>$null)
if (-not $top) { Write-Host '[NG] not in a git repo' }
elseif ((Split-Path $top -Leaf) -ne ${q(v.name)}) { Write-Host '[NG] wrong folder' }
else { Write-Host ('repo: ' + $top) }`),
        S('chk', '未保存の変更がないか', 'あれば止める（追跡中のファイルだけ見る）', `$dirty = & git status --porcelain --untracked-files=no
if ($dirty) { Write-Host '[NG] uncommitted changes:'; $dirty }`),
        S('chk', '手元が先に進みすぎていないか', 'GitHub より先のコミットがあれば知らせる', `& git fetch origin 2>&1 | Out-Null
$ahead = [int](& git rev-list --count ('origin/' + ${q(v.br)} + '..HEAD'))
if ($ahead -gt 0) { Write-Host ('[NG] local is ahead by ' + $ahead) }`),
        S('do', '最新にする', '合流できないときは、止まる（上書きしない）', `& git pull --ff-only origin ${q(v.br)}`)];
    }, { result: '問題があれば [NG] が出る', warn: 'この塊は、チェックと表示だけです。[NG] が出たら、そこで手を止めて、中身を見ます。' });

  /* ================= Node・Python ================= */
  C('node-init', 'js', 1, 'Node のプロジェクトを始める', 'フォルダを作り、package.json を作り、部品を入れる',
    [T('name', 'プロジェクトの名前', 'my-tool', { id: true }), T('pkg', '入れる部品（なければ空）', 'dayjs', { empty: true, re: /^(@[\w.-]+\/)?[\w.-]+$/, reMsg: 'パッケージ名' })],
    function (v) {
      var a = [
        S('pre', 'フォルダを作って入る', '', `New-Item -ItemType Directory -Force -Path ${q(v.name)} | Out-Null
Set-Location -LiteralPath ${q(v.name)}`),
        S('do', 'package.json を作る', '質問に答えず、初期値で作る', `& npm init -y`)];
      if (v.pkg) a.push(S('do', '部品を入れる', 'node_modules と package-lock.json ができる', `& npm install ${q(v.pkg)}`));
      a.push(S('chk', '確かめる', 'バージョンと、入った部品の一覧', `& node -v
& npm -v
& npm ls --depth=0`));
      return a;
    }, { result: 'package.json のあるフォルダができる', warn: 'Node.js が入っていないと、node / npm が見つからないと出ます。' });

  C('local-server', 'js', 0, '手元で Web ページを試すサーバーを立てる', 'フォルダの中の HTML を、ブラウザと同じ Wi-Fi の iPhone で見る',
    [T('dir', '公開するフォルダ', '.'), N('port', 'ポート番号', 8080, 1024, 65535), SEL('tool', '使うもの', 'python', [['python', 'Python（python -m http.server）'], ['serve', 'Node（npx serve）']])],
    function (v) {
      var run = v.tool === 'python' ? `& python -m http.server ${v.port}` : `& npx --yes serve -l ${v.port}`;
      return [
        S('pre', 'そのフォルダへ入る', '', `Set-Location -LiteralPath ${q(v.dir)}`),
        S('chk', 'iPhone 用の URL を出す', '同じ Wi-Fi につないだ iPhone の Safari で開く', `$ip = Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1 -ExpandProperty IPAddress
Write-Host ('iPhone: http://' + $ip + ':${v.port}/')`),
        S('do', 'ブラウザで開く', 'この PC のブラウザ', `Start-Process 'http://localhost:${v.port}/'`),
        S('do', 'サーバーを起動する', '止めるときは Ctrl+C', run)];
    }, { result: 'http://localhost:ポート/ で見える', warn: 'Service Worker（PWA のオフライン）は、https か localhost でしか動きません。iPhone の http://IP では動きません。' });

  C('py-venv', 'js', 1, 'Python の専用環境（venv）を作る', 'プロジェクトごとに部品を分けて、入れた部品の一覧を保存する',
    [T('dir', 'プロジェクトのフォルダ', '.'), T('pkg', '入れる部品', 'requests', { re: /^[\w.\-\[\]=<>]+$/, reMsg: 'パッケージ名' })],
    function (v) {
      return [
        S('pre', 'そのフォルダへ入る', '', `Set-Location -LiteralPath ${q(v.dir)}`),
        S('do', '専用環境を作る', '.venv フォルダができる', `& python -m venv .venv`),
        S('pre', '専用環境を有効にする', '「スクリプトの実行が無効」と出たら、先頭の行を先に動かす', `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
& .\\.venv\\Scripts\\Activate.ps1`),
        S('do', '部品を入れる', '', `& python -m pip install ${q(v.pkg)}`),
        S('out', '一覧を保存する', '別の PC で、同じ環境を作り直せる', `& python -m pip freeze | Set-Content -Encoding UTF8 requirements.txt`)];
    }, { result: '.venv と requirements.txt ができる' });

  C('node-check', 'js', 0, 'Node プロジェクトの点検', '古い部品・弱点・入っているものを調べる（何も変えない）',
    [T('dir', 'プロジェクトのフォルダ', '.')],
    function (v) {
      return [
        S('pre', 'そのフォルダへ入る', '', `Set-Location -LiteralPath ${q(v.dir)}`),
        S('chk', '入っているもの', '', `& npm ls --depth=0`),
        S('chk', '古くなったもの', '更新できる部品の一覧', `& npm outdated`),
        S('chk', '弱点の点検', '既知の弱点がある部品を知らせる', `& npm audit`),
        S('chk', 'scripts の一覧', 'npm run で動かせるもの', `Get-Content -LiteralPath package.json -Raw -Encoding UTF8 | ConvertFrom-Json | Select-Object -ExpandProperty scripts`)];
    }, { result: '点検の結果が画面に出る' });

  /* ================= Windows 診断 ================= */
  C('win-pcinfo', 'win', 0, 'PC の情報を1つのファイルに集める', 'OS・機種・CPU・メモリ・ディスクを、問い合わせ用にまとめる',
    [T('out', '保存するファイル', 'pcinfo.txt')],
    function (v) {
      return [
        S('pre', '集める入れ物', '', `$r = @()`),
        S('find', 'OS と機種', '', `$r += (Get-CimInstance Win32_OperatingSystem | Select-Object Caption, Version, OSArchitecture | Format-List | Out-String)
$r += (Get-CimInstance Win32_ComputerSystem | Select-Object Name, Manufacturer, Model | Format-List | Out-String)`),
        S('find', 'CPU とメモリ', '', `$r += (Get-CimInstance Win32_Processor | Select-Object Name, NumberOfCores | Format-List | Out-String)
$r += ('RAM_GB: ' + [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB, 1))`),
        S('find', 'ディスク', '容量と空き', `$r += (Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | Select-Object DeviceID, @{n='SizeGB';e={[math]::Round($_.Size/1GB)}}, @{n='FreeGB';e={[math]::Round($_.FreeSpace/1GB)}} | Format-Table | Out-String)`),
        S('out', 'ファイルに書く', '', `$r | Set-Content -LiteralPath ${q(v.out)} -Encoding UTF8
Write-Host ('saved: ' + ${q(v.out)})`)];
    }, { result: 'PC の情報のテキスト' });

  C('win-net', 'win', 0, 'ネットワークの切り分け（上から順に）', '自分の設定 → 名前解決 → 届くか → ポートが開いているか、の順に調べる',
    [T('host', '調べる相手（名前）', 'example.com', { re: /^[A-Za-z0-9][A-Za-z0-9.\-]*$/, reMsg: 'ホスト名' }), N('port', 'ポート番号', 443, 1, 65535)],
    function (v) {
      return [
        S('chk', '① 自分の設定', 'IP アドレス・ゲートウェイ・DNS', `Get-NetIPConfiguration | Select-Object InterfaceAlias, IPv4Address, IPv4DefaultGateway, DNSServer`),
        S('chk', '② 名前が引けるか', '失敗なら DNS の問題', `Resolve-DnsName ${q(v.host)}`),
        S('chk', '③ 届くか', '応答がなくても、相手が ping を止めているだけのこともある', `Test-Connection -ComputerName ${q(v.host)} -Count 2`),
        S('chk', '④ ポートが開いているか', 'TcpTestSucceeded が True なら、つながる', `Test-NetConnection ${q(v.host)} -Port ${v.port} | Select-Object ComputerName, RemotePort, TcpTestSucceeded`)];
    }, { result: 'どの段階で止まるかが分かる', warn: '上の段階で失敗したら、下は見ません。止まった段階が、原因の場所です。' });

  C('win-disk', 'win', 0, '容量を食っているフォルダを探す', 'フォルダごとの大きさを計って、大きい順に並べる',
    [T('dir', '調べるフォルダ', 'C:\\Users'), N('top', '上から何件', 10, 1, 200)],
    function (v) {
      return [
        S('find', '直下のフォルダを集める', '', `$dirs = Get-ChildItem -LiteralPath ${q(v.dir)} -Directory -ErrorAction SilentlyContinue`),
        S('do', '大きさを計る', '中のファイルの合計（GB）。時間がかかる', `$sizes = foreach ($d in $dirs) {
  $sum = (Get-ChildItem -LiteralPath $d.FullName -Recurse -File -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
  [pscustomobject]@{ Folder = $d.Name; GB = [math]::Round($sum / 1GB, 2) }
}`),
        S('chk', '大きい順に出す', '', `$sizes | Sort-Object GB -Descending | Select-Object -First ${v.top}`)];
    }, { result: '大きいフォルダの順位' });

  C('win-port', 'win', 0, '重い・ポートを使っているプロセスを調べる', 'メモリを使っている順と、あるポートを使っているプログラムを調べる',
    [N('top', '上から何件', 10, 1, 100), N('port', '調べるポート', 8080, 1, 65535)],
    function (v) {
      return [
        S('chk', 'メモリを使っている順', '', `Get-Process | Sort-Object WorkingSet -Descending | Select-Object -First ${v.top} Name, Id, @{n='MB';e={[math]::Round($_.WorkingSet/1MB)}}`),
        S('find', 'そのポートを使っているのは', 'OwningProcess が、プロセスの番号', `$c = Get-NetTCPConnection -LocalPort ${v.port} -ErrorAction SilentlyContinue | Select-Object LocalPort, State, OwningProcess
$c`),
        S('chk', '番号から名前を引く', '上で見つかったときだけ表示される', `$c | ForEach-Object { Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue | Select-Object Name, Id, Path }`)];
    }, { result: 'プロセスの一覧' });

  C('win-winget', 'win', 1, 'アプリの更新を確かめて入れる（winget）', '更新できるアプリの一覧を見て、必要なものだけ更新する',
    [T('id', '更新するアプリの ID（一覧に出る）', 'Microsoft.PowerShell', { re: /^[A-Za-z0-9][A-Za-z0-9.\-]*$/, reMsg: 'アプリの ID' })],
    function (v) {
      return [
        S('pre', 'winget があるか', '', `& winget --version`),
        S('chk', '更新できるものの一覧', '', `& winget upgrade`),
        S('do', '1つだけ更新する', '一覧の ID を指定する', `& winget upgrade --id ${q(v.id)}`)];
    }, { result: '指定したアプリが更新される', warn: '「すべて更新」はしません。1つずつ、中身を確かめて更新します。' });

  /* ================= 追加: PowerShell（ファイル・文字・環境） ================= */
  C('csv-merge', 'ps', 0, '複数の CSV を1つにまとめる', 'フォルダの中の、同じ形の CSV をつなげて1つの CSV にする',
    [T('dir', 'CSV のあるフォルダ', '.'), T('pat', '対象のファイル名', '*.csv'), T('out', '保存する CSV（対象の外に置く）', 'merged.csv')],
    function (v) {
      return [
        S('find', '対象を集める', 'まとめた結果のファイル自身は、対象から外す',
          `$files = Get-ChildItem -LiteralPath ${q(v.dir)} -Filter ${q(v.pat)} -File | Where-Object { $_.Name -ne (Split-Path -Leaf ${q(v.out)}) }`),
        S('find', '1つずつ読んで、つなげる', '見出し（1行目）は、最初の1回だけ使われる',
          `$all = foreach ($f in $files) { Import-Csv -LiteralPath $f.FullName -Encoding UTF8 }`),
        S('out', '1つの CSV に書く', '', `$all | Export-Csv -LiteralPath ${q(v.out)} -NoTypeInformation -Encoding UTF8`),
        S('chk', '件数を見る', '', `Write-Host ('{0} files -> {1} rows' -f @($files).Count, @($all).Count)`)];
    }, { result: '1つにまとまった CSV', warn: '見出し（列の名前）が、そろっている CSV 向けです。' });

  C('encoding-convert', 'ps', 2, '文字コードを Shift-JIS から UTF-8 に変える', '文字化けするテキストを、UTF-8 に直す（元は .bak に残す）',
    [T('dir', '対象フォルダ', '.'), T('ext', '対象ファイル', '*.txt'), SEL('mode', '動かし方', 'list', [['list', '見るだけ（変えない）'], ['run', 'バックアップを作って変える']])],
    function (v) {
      var a = [
        S('find', '対象を集める', '', `$files = Get-ChildItem -LiteralPath ${q(v.dir)} -Recurse -File -Filter ${q(v.ext)}`),
        S('chk', '対象を見る', '変える前に、どのファイルか確かめる', `Write-Host ('{0} files' -f @($files).Count)
$files | Select-Object FullName`)];
      if (v.mode === 'run') {
        a.push(S('do', 'バックアップを作る', '', `foreach ($f in $files) { Copy-Item -LiteralPath $f.FullName -Destination ($f.FullName + '.bak') -Force }`));
        a.push(S('do', 'Shift-JIS で読んで、UTF-8 で書く', '日本語 Windows の標準（コードページ 932）で読む',
          `$sjis = [Text.Encoding]::GetEncoding(932)
$utf8 = New-Object Text.UTF8Encoding $false
foreach ($f in $files) {
  $text = [IO.File]::ReadAllText($f.FullName, $sjis)
  [IO.File]::WriteAllText($f.FullName, $text, $utf8)
}`));
      }
      return a;
    }, { result: 'ファイルが UTF-8 になる（元は .bak）', warn: 'すでに UTF-8 のファイルを変えると、文字化けします。まず「見るだけ」で対象を確かめ、1つだけで試してから、全部に使います。' });

  C('date-copy', 'ps', 1, '日付つきでコピーを残す', 'ファイルを触る前に、report_20261213-081500.xlsx のような控えを作る',
    [T('file', 'コピーするファイル', 'report.xlsx'), T('dst', '控えを置くフォルダ', 'backup')],
    function (v) {
      return [
        S('pre', 'もとのファイルを指す', '', `$src = Get-Item -LiteralPath ${q(v.file)}`),
        S('pre', '控えの名前を作る', '名前 + 日時 + 拡張子', `$name = $src.BaseName + '_' + (Get-Date -Format 'yyyyMMdd-HHmmss') + $src.Extension`),
        S('do', '置き場所を作ってコピーする', '', `New-Item -ItemType Directory -Force -Path ${q(v.dst)} | Out-Null
Copy-Item -LiteralPath $src.FullName -Destination (Join-Path ${q(v.dst)} $name)`),
        S('chk', '確かめる', '', `Get-ChildItem -LiteralPath ${q(v.dst)} | Sort-Object LastWriteTime -Descending | Select-Object -First 5 Name, Length`)];
    }, { result: '日時つきの控えができる' });

  C('empty-folders', 'ps', 1, '空のフォルダを探して消す', '中に何もないフォルダを見つけて、まず一覧にし、あとで消す',
    [T('dir', '調べるフォルダ', '.'), WHATIF],
    function (v) {
      return [
        S('find', '空のフォルダを探す', '隠しファイルも含めて、中身がゼロのもの。深い場所から順に並べる',
          `$empty = Get-ChildItem -LiteralPath ${q(v.dir)} -Recurse -Directory | Where-Object { @(Get-ChildItem -LiteralPath $_.FullName -Force).Count -eq 0 } | Sort-Object { $_.FullName.Length } -Descending`),
        S('chk', '一覧を見る', '', `Write-Host ('{0} empty folders' -f @($empty).Count)
$empty | Select-Object FullName`),
        S('do', '消す', '', `$empty | Remove-Item${sw(v)}`)];
    }, { result: '空のフォルダが消える', warn: '1回で消えるのは、いちばん深い空フォルダだけです。親も空になったら、もう一度動かします。まず -WhatIf で一覧を見ます。' });

  C('big-files', 'ps', 0, '大きいファイルの上位を見る', '容量を食っているファイルを、大きい順に並べる',
    [T('dir', '調べるフォルダ', '.'), N('top', '上から何件', 20, 1, 500)],
    function (v) {
      return [
        S('find', '全部のファイルを集める', '', `$files = Get-ChildItem -LiteralPath ${q(v.dir)} -Recurse -File -ErrorAction SilentlyContinue`),
        S('do', '大きい順に並べる', '', `$top = $files | Sort-Object Length -Descending | Select-Object -First ${v.top}`),
        S('chk', 'MB で見る', '', `$top | Select-Object FullName, @{n='MB';e={[math]::Round($_.Length/1MB,1)}}`)];
    }, { result: '大きいファイルの順位' });

  C('ext-sizes', 'ps', 0, '拡張子ごとの件数と合計サイズ', 'どの種類のファイルが、どれだけ容量を使っているか',
    [T('dir', '調べるフォルダ', '.')],
    function (v) {
      return [
        S('find', '全部のファイルを集める', '', `$files = Get-ChildItem -LiteralPath ${q(v.dir)} -Recurse -File -ErrorAction SilentlyContinue`),
        S('do', '拡張子でまとめて、合計する', '', `$sum = $files | Group-Object Extension | ForEach-Object {
  [pscustomobject]@{ Ext = $_.Name; Count = $_.Count; MB = [math]::Round(($_.Group | Measure-Object Length -Sum).Sum / 1MB, 1) }
}`),
        S('chk', '大きい順に出す', '', `$sum | Sort-Object MB -Descending`)];
    }, { result: '拡張子ごとの表' });

  C('rename-replace', 'ps', 1, 'ファイル名の一部を置き換える', '名前の中の、空白や決まった文字を、別の文字に変える（正規表現）',
    [T('dir', '対象フォルダ', '.'), T('ext', '対象ファイル', '*'), T('pat', '探す文字（正規表現）', '\\s+'), T('rep', '置き換える文字', '_', { empty: true }), WHATIF],
    function (v) {
      var w = sw(v);
      return [
        S('find', '対象を集める', '', `$files = Get-ChildItem -LiteralPath ${q(v.dir)} -File -Filter ${q(v.ext)}`),
        S('do', '名前を作って、変わるものだけ変える', '-replace は、正規表現で置き換える。\\s+ は「空白の連続」',
          `foreach ($f in $files) {
  $new = $f.Name -replace ${q(v.pat)}, ${q(v.rep)}
  if ($new -ne $f.Name) { Rename-Item -LiteralPath $f.FullName -NewName $new${w} }
}`),
        S('chk', '結果を見る', '', `Get-ChildItem -LiteralPath ${q(v.dir)} -File -Filter ${q(v.ext)} | Select-Object Name`)];
    }, { result: 'ファイル名が変わる', warn: '変更後の名前が、すでにあるファイル名と同じだとエラーです。-WhatIf で先に確かめます。' });

  C('clip-list', 'ps', 0, 'ファイル名の一覧をクリップボードに入れる', 'メールや表に貼るために、フォルダ内のファイル名を一覧にしてコピーする',
    [T('dir', '対象フォルダ', '.'), SEL('kind', '何を入れる？', 'Name', [['Name', 'ファイル名だけ'], ['FullName', 'フルパス']])],
    function (v) {
      return [
        S('find', '集めて、名前だけにする', '', `$list = Get-ChildItem -LiteralPath ${q(v.dir)} -File | Select-Object -ExpandProperty ${v.kind}`),
        S('out', 'クリップボードに入れる', '貼り付けは、Ctrl+V', `$list | Set-Clipboard`),
        S('chk', '何件入れたか', '', `Write-Host ('{0} names copied' -f @($list).Count)`)];
    }, { result: 'クリップボードに一覧が入る' });

  C('ps-profile', 'ps', 1, 'PowerShell を開くたびに使える短縮コマンドを足す', '長いコマンドに、短い名前をつけて、いつでも呼べるようにする',
    [T('fname', '短い名前', 'll', { id: true }), T('body', '動かす内容（1行）', 'Get-ChildItem -Force | Sort-Object LastWriteTime -Descending | Select-Object -First 20')],
    function (v) {
      return [
        S('pre', 'プロファイル（起動時に読まれるファイル）を用意する', 'なければ空で作る。あれば、そのまま',
          `$p = $PROFILE
if (-not (Test-Path -LiteralPath $p)) { New-Item -ItemType File -Force -Path $p | Out-Null }`),
        S('pre', '足す内容を作る', '目印の行つき。同じものを二重に足さないため',
          arr('add', ['', '# chunk: ' + v.fname, 'function ' + v.fname + ' {', '  ' + v.body, '}'])),
        S('do', 'なければ足す', 'すでに目印があれば、何もしない',
          `$cur = Get-Content -LiteralPath $p -Raw
if ($cur -and $cur.Contains(${q('# chunk: ' + v.fname)})) {
  Write-Host 'already added'
} else {
  Add-Content -LiteralPath $p -Value $add -Encoding UTF8
  Write-Host ('added to: ' + $p)
}`),
        S('chk', '使い方', '', `Write-Host ${q('open a new PowerShell window and type: ' + v.fname)}`)];
    }, { result: '新しい PowerShell で、短い名前が使える', warn: '実行ポリシーで、プロファイルが読まれない設定のこともあります。その場合は、新しいウィンドウで何も起きません。' });

  /* ================= 追加: Git ================= */
  C('git-stash', 'git', 1, '作業を一時的にしまう（stash）', '途中の変更をいったん退避して、別の作業をし、あとで戻す',
    [T('msg', 'しまうときのひとこと', 'wip notes', NOQ)],
    function (v) {
      return [
        S('chk', '状況を見る', '', `git status -s`),
        S('do', 'しまう', '-u は、新しく作ったファイルも一緒に', `git stash push -u -m ${q(v.msg)}`),
        S('chk', 'しまったものの一覧', '', `git stash list`),
        S('do', '戻すとき', '行頭の # を外して使う。いちばん新しいものが戻って、一覧から消える', `# git stash pop`)];
    }, { result: '変更がいったん消え、あとで戻せる' });

  C('git-tag', 'git', 1, '版に印をつける（タグ）', 'v1.0.0 のような印をつけて、GitHub に送る',
    [T('tag', 'タグの名前', 'v1.0.0', { re: /^[A-Za-z0-9][A-Za-z0-9._-]*$/, reMsg: '英数字と . _ - だけ' }), T('msg', 'ひとこと', 'release', NOQ)],
    function (v) {
      return [
        S('do', '印をつける', '今のコミットに、メモつきの印', `git tag -a ${v.tag} -m ${q(v.msg)}`),
        S('out', 'GitHub に送る', 'タグは、push しないと届かない', `git push origin ${v.tag}`),
        S('chk', '印の一覧', '', `git tag --list`),
        S('chk', '間違えたとき', '行頭の # を外して使う。手元のタグを消す（送ったものは別）', `# git tag -d ${v.tag}`)];
    }, { result: 'タグがつき、GitHub に届く' });

  C('git-conflict', 'git', 1, '競合（コンフリクト）が出たときの見方', '合流で止まったとき、どこが競合しているかを見つけて、直して、続ける',
    [T('file', '競合しているファイル', 'index.html')],
    function (v) {
      return [
        S('chk', '状況を見る', 'Unmerged paths の下が、競合しているファイル', `git status`),
        S('find', '競合のファイルだけ出す', '', `git diff --name-only --diff-filter=U`),
        S('find', '競合の印を探す', '<<<<<<< と ======= と >>>>>>> の間が、自分と相手の違い。どちらかに直して、印の行は消す',
          `Select-String -LiteralPath ${q(v.file)} -Pattern '^(<<<<<<<|=======|>>>>>>>)'`),
        S('do', '直したあと', '行頭の # を外して使う', `# git add -- ${q(v.file)}
# git commit`),
        S('chk', 'やめたいとき', '合流する前に戻る。行頭の # を外して使う', `# git merge --abort`)];
    }, { result: '競合の場所が分かる', warn: '直す作業は、エディタ（VS Code）で行います。この塊は、探して、案内するだけです。' });

  C('git-diff', 'git', 0, '2つの版の違いを見る', '前のコミットとの違い・枝どうしの違いを、一覧と中身で見る',
    [T('a', '比べる元', 'HEAD~1', { re: /^[A-Za-z0-9][A-Za-z0-9._~^\/-]*$/, reMsg: 'コミットや枝の名前' }), T('b', '比べる先', 'HEAD', { re: /^[A-Za-z0-9][A-Za-z0-9._~^\/-]*$/, reMsg: 'コミットや枝の名前' }), T('file', 'ファイル（なければ空）', '', { empty: true })],
    function (v) {
      var a = [
        S('find', '変わったファイルの一覧', 'M=変更、A=追加、D=削除', `git diff --name-status ${v.a} ${v.b}`),
        S('find', '増減の量', '', `git diff --stat ${v.a} ${v.b}`)];
      a.push(S('find', '中身の違い', v.file ? 'そのファイルだけ' : '全部（長いときは、ファイルを指定する）', `git --no-pager diff ${v.a} ${v.b}${v.file ? ' -- ' + q(v.file) : ''}`));
      return a;
    }, { result: '違いが画面に出る' });

  C('git-untrack', 'git', 1, 'うっかり入れたファイルを Git から外す', 'ファイルは残したまま、Git の管理から外し、.gitignore に書く',
    [T('path', '外すファイル／フォルダ', '.env')],
    function (v) {
      return [
        S('do', 'Git の管理から外す', 'ファイル自体は、手元に残る', `git rm -r --cached -- ${q(v.path)}`),
        S('out', '.gitignore に書く', '二度と入らないようにする', `Add-Content -LiteralPath .gitignore -Value ${q(v.path)} -Encoding UTF8`),
        S('do', '保存する', '行頭の # を外して使う', `# git add .gitignore
# git commit -m 'stop tracking ${v.path.replace(/'/g, '')}'`),
        S('chk', '確かめる', '', `git status -s`)];
    }, { result: '以後 Git に入らない', warn: 'すでに GitHub に送った秘密（鍵・パスワード）は、外しても履歴に残ります。その場合は、鍵そのものを作り直します。' });

  /* ================= 追加: Windows ================= */
  C('win-installed', 'win', 0, '入っているソフトの一覧を CSV にする', '名前・バージョン・提供元を、棚卸し用に保存する',
    [T('out', '保存する CSV', 'apps.csv')],
    function (v) {
      return [
        S('pre', '調べる場所（レジストリ）', '入っているソフトの情報が、ここに登録されている',
          `$keys = 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*', 'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*', 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'`),
        S('find', '名前のあるものを集める', '', `$apps = Get-ItemProperty $keys -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName } | Select-Object DisplayName, DisplayVersion, Publisher | Sort-Object DisplayName`),
        S('out', 'CSV に書く', '', `$apps | Export-Csv -LiteralPath ${q(v.out)} -NoTypeInformation -Encoding UTF8
Write-Host ('{0} apps -> {1}' -f @($apps).Count, ${q(v.out)})`)];
    }, { result: 'ソフトの一覧 CSV' });

  C('win-events', 'win', 0, 'イベントログから、最近のエラーを見る', '「いつから調子が悪い？」を、ログで調べる',
    [SEL('log', 'どのログ？', 'System', [['System', 'System（Windows 本体・機器）'], ['Application', 'Application（アプリ）']]), N('days', '何日前まで', 3, 1, 90), N('max', '最大何件', 30, 1, 500)],
    function (v) {
      return [
        S('pre', '範囲を決める', 'Level 2 = エラー（1 = 重大）', `$since = (Get-Date).AddDays(-${v.days})`),
        S('find', 'エラーを集める', '何もなければ、何も出ない', `$ev = Get-WinEvent -FilterHashtable @{ LogName = ${q(v.log)}; Level = 1, 2; StartTime = $since } -MaxEvents ${v.max} -ErrorAction SilentlyContinue`),
        S('chk', '見やすく出す', '', `Write-Host ('{0} events' -f @($ev).Count)
$ev | Select-Object TimeCreated, Id, ProviderName, @{n='Message';e={($_.Message -split "\`n")[0]}}`)];
    }, { result: 'エラーの一覧' });

  C('win-services', 'win', 1, 'サービスの状態を見て、再起動する', '動かなくなったサービスを、名前で調べて、再起動する',
    [T('name', 'サービスの名前', 'Spooler', { id: true }), WHATIF],
    function (v) {
      return [
        S('chk', '状態を見る', 'Running なら動いている', `Get-Service -Name ${q(v.name)} | Select-Object Name, Status, StartType`),
        S('chk', '依存しているもの', 'これが止まると、一緒に止まるサービス', `Get-Service -Name ${q(v.name)} -DependentServices | Select-Object Name, Status`),
        S('do', '再起動する', '', `Restart-Service -Name ${q(v.name)}${sw(v)}`)];
    }, { result: 'サービスが再起動する', warn: '管理者として開いた PowerShell が必要です。まず -WhatIf で何が起きるかを見ます。' });

  C('win-users', 'win', 0, 'この PC のユーザーと、管理者を見る', 'ローカルのユーザー一覧と、管理者グループの中身',
    [T('group', '調べるグループ', 'Administrators', { id: true })],
    function (v) {
      return [
        S('find', 'ローカルのユーザー', '有効か、最後にログオンしたのはいつか', `Get-LocalUser | Select-Object Name, Enabled, LastLogon`),
        S('find', 'グループのメンバー', '管理者の権限を持つのは誰か', `Get-LocalGroupMember -Group ${q(v.group)} | Select-Object Name, ObjectClass`)];
    }, { result: 'ユーザーと管理者の一覧' });

  C('win-wifi', 'win', 0, '今の Wi-Fi と、保存済みの Wi-Fi の名前を見る', '電波の強さ・つながっている先・過去に保存した名前（パスワードは出さない）',
    [],
    function () {
      return [
        S('chk', '今のつながり', 'SSID・電波の強さ（Signal）・通信速度', `netsh wlan show interfaces`),
        S('chk', '保存済みの名前', '過去につないだことのあるネットワーク名', `netsh wlan show profiles`)];
    }, { result: 'Wi-Fi の状況', warn: 'パスワードを表示するコマンドもありますが、ここには入れていません。' });

  C('win-firewall', 'win', 0, '受信を許可しているファイアウォールのルールを見る', '外から入ってこられる口が、開いていないか確かめる',
    [N('top', '最大何件', 30, 1, 500)],
    function (v) {
      return [
        S('find', '受信を許可しているルール', '有効なものだけ', `$rules = Get-NetFirewallRule -Direction Inbound -Enabled True -Action Allow`),
        S('chk', '名前で並べて出す', '', `$rules | Sort-Object DisplayName | Select-Object -First ${v.top} DisplayName, Profile`)];
    }, { result: '許可ルールの一覧' });

  C('win-defender', 'win', 0, 'Defender の状態を確かめて、クイックスキャンする', 'ウイルス対策が有効か、定義が新しいかを見て、簡易スキャンをする',
    [SEL('scan', 'スキャン', 'no', [['no', '状態を見るだけ'], ['quick', 'クイックスキャンもする']])],
    function (v) {
      var a = [
        S('chk', '状態を見る', 'AntivirusEnabled が True、定義の日付が新しいか', `Get-MpComputerStatus | Select-Object AMServiceEnabled, AntivirusEnabled, AntivirusSignatureLastUpdated, QuickScanEndTime`),
        S('chk', '見つかった脅威', '', `Get-MpThreatDetection | Select-Object -First 10 InitialDetectionTime, ThreatID`)];
      if (v.scan === 'quick') a.push(S('do', 'クイックスキャン', '数分かかる', `Start-MpScan -ScanType QuickScan`));
      return a;
    }, { result: 'Defender の状態', warn: '管理者として開いた PowerShell が必要なことがあります。' });

  /* ================= 追加: VS Code・Node ================= */
  C('vsc-ext-recommend', 'vsc', 1, 'この作業フォルダの「おすすめ拡張機能」を決める', '開いた人に、入れるとよい拡張機能を案内する（extensions.json）',
    [T('list', '拡張機能の ID（, で区切る）', 'ms-vscode.powershell,esbenp.prettier-vscode', { list: EXT_ID })],
    function (v) {
      var ids = v.list.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
      return [
        S('out', 'extensions.json を書く', 'すでにあれば extensions.json.new に書く', wf(here('.vscode\\extensions.json'), jl({ recommendations: ids }), { mode: 'safe' })),
        S('chk', '使い方', 'フォルダを開くと、VS Code が「おすすめの拡張機能を入れますか」と聞く', `Write-Host 'VS Code asks to install the recommended extensions when you open this folder'`)];
    }, { result: '.vscode\\extensions.json ができる' });

  C('vsc-workspace', 'vsc', 1, '複数のフォルダを1つの窓で開くファイルを作る', '.code-workspace を作って、まとめて開く',
    [T('name', 'ファイルの名前', 'my-work', { id: true }), T('folders', 'フォルダ（, で区切る）', 'table-pad,quick-ref,ai-hub', { list: /^[^'"`,]+$/ })],
    function (v) {
      var fs = v.folders.split(',').map(function (x) { return x.trim(); }).filter(Boolean).map(function (p) { return { path: p }; });
      return [
        S('out', '.code-workspace を書く', 'フォルダは、このファイルからの相対パス。すでにあれば .new に書く', wf(here(v.name + '.code-workspace'), jl({ folders: fs, settings: {} }), { mode: 'safe' })),
        S('do', '開く', '', `if (Get-Command code -ErrorAction SilentlyContinue) { & code ${q(v.name + '.code-workspace')} }`)];
    }, { result: '複数のフォルダが1つの窓で開く' });

  C('npm-scripts', 'js', 1, 'npm run で動かせる短い名前を足す', 'package.json の scripts に、長いコマンドを短い名前で登録する',
    [T('name', '短い名前', 'start', { id: true }), T('cmd', '動かすコマンド', 'node index.js', NOQ)],
    function (v) {
      return [
        S('do', 'scripts に足す', 'package.json を直接いじらず、npm に書かせる', `& npm pkg set ${q('scripts.' + v.name + '=' + v.cmd)}`),
        S('chk', '登録を見る', '', `& npm pkg get scripts`),
        S('do', '動かす', '行頭の # を外して使う', `# & npm run ${v.name}`)];
    }, { result: 'npm run 名前 で動く', warn: 'package.json のあるフォルダで動かします。' });

  /* ================= 追加: Microsoft 365 ================= */
  var UPN = { re: /^[^\s'"@]+@[^\s'"@]+\.[^\s'"@]+$/, reMsg: 'メールの形（ユーザー名@会社.com）' };
  C('graph-user', 'm365', 0, 'Microsoft 365 のユーザー1人の状態を調べる', '有効か・部署・ライセンスを、Graph で読み取る（変更はしない）',
    [T('upn', 'ユーザー（メールアドレス）', 'taro@example.com', UPN)],
    function (v) {
      return [
        S('pre', '部品を用意する', 'Microsoft Graph の PowerShell 部品。初回だけ入る（自分のアカウント内）',
          `if (-not (Get-Module -ListAvailable Microsoft.Graph.Users)) { Install-Module Microsoft.Graph.Users -Scope CurrentUser -Force }`),
        S('pre', 'サインインする', '読み取りだけの許可。ブラウザが開く', `Connect-MgGraph -Scopes 'User.Read.All'`),
        S('find', 'ユーザーを読む', '', `Get-MgUser -UserId ${q(v.upn)} -Property DisplayName, UserPrincipalName, AccountEnabled, Department, JobTitle | Select-Object DisplayName, UserPrincipalName, AccountEnabled, Department, JobTitle`),
        S('find', 'ライセンスを読む', '', `Get-MgUserLicenseDetail -UserId ${q(v.upn)} | Select-Object SkuPartNumber`),
        S('do', '終わったら切る', '', `Disconnect-MgGraph`)];
    }, { result: 'ユーザーの状態', warn: '会社のアカウントでは、管理者の許可（同意）が要ることがあります。読み取りだけで、変更はしません。' });

  C('graph-users-csv', 'm365', 0, 'Microsoft 365 の全ユーザーを CSV にする', '名前・メール・部署・有効かどうかを、棚卸し用に書き出す',
    [T('out', '保存する CSV', 'm365-users.csv')],
    function (v) {
      return [
        S('pre', '部品を用意する', '初回だけ入る', `if (-not (Get-Module -ListAvailable Microsoft.Graph.Users)) { Install-Module Microsoft.Graph.Users -Scope CurrentUser -Force }`),
        S('pre', 'サインインする', '読み取りだけ', `Connect-MgGraph -Scopes 'User.Read.All'`),
        S('find', '全員を読む', '人数が多いと時間がかかる', `$users = Get-MgUser -All -Property DisplayName, UserPrincipalName, AccountEnabled, Department | Select-Object DisplayName, UserPrincipalName, AccountEnabled, Department`),
        S('out', 'CSV に書く', '', `$users | Export-Csv -LiteralPath ${q(v.out)} -NoTypeInformation -Encoding UTF8
Write-Host ('{0} users -> {1}' -f @($users).Count, ${q(v.out)})`),
        S('do', '終わったら切る', '', `Disconnect-MgGraph`)];
    }, { result: 'ユーザー一覧の CSV', warn: '個人情報の入ったファイルです。保存場所と、渡す相手に気をつけます（AI には貼りません）。' });

  /* ================= iPhone から PC へ ================= */
  C('ps-receive', 'ps', 1, 'iPhone から届いたスクリプトを scripts に取り込む', 'AirDrop・iCloud・メールで届いた .ps1 を、ホームの scripts に置き、動かし方を表示する',
    [SEL('where', '届いた場所', 'Downloads', [['Downloads', 'ダウンロード（AirDrop・メール・ファイル保存）'], ['iCloudDrive', 'iCloud ドライブ'], ['Desktop', 'デスクトップ']]), T('pat', 'ファイル名の形', '*.ps1*')],
    function (v) {
      return [
        S('find', '新しいものを1つ探す', '更新日が新しい順に並べて、先頭の1つ。.ps1.txt になっていても拾う',
          `$from = Join-Path $HOME ${q(v.where)}
$src = Get-ChildItem -LiteralPath $from -Filter ${q(v.pat)} -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $src) { Write-Host '[NG] no file found' }`),
        S('chk', '中身を確かめる', '動かす前に、先頭を読む（知らない中身は動かさない）',
          `if ($src) { Write-Host $src.FullName; Get-Content -LiteralPath $src.FullName -TotalCount 15 }`),
        S('do', 'scripts に置く', '.txt がついていたら外す。ネットから来た印（ブロック）も外す',
          `if ($src) {
  $dir = Join-Path $HOME 'scripts'
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $dst = Join-Path $dir ($src.Name -replace '\\.txt$', '')
  Copy-Item -LiteralPath $src.FullName -Destination $dst -Force
  Unblock-File -LiteralPath $dst -ErrorAction SilentlyContinue
  Write-Host ('saved: ' + $dst)
}`),
        S('chk', '動かし方', '中身を確かめてから、この行を貼って動かす',
          `if ($src) { Write-Host ('run: powershell -NoProfile -ExecutionPolicy Bypass -File "' + $dst + '"') }`)];
    }, { result: 'scripts フォルダにスクリプトが置かれる', warn: '届いたスクリプトは、中身を読んでから動かします。iCloud ドライブは、iCloud for Windows を入れた PC の、ホームの iCloudDrive フォルダです。' });

  /* ================= 画面 ================= */
  var CATS = [['ps', 'PowerShell'], ['vsc', 'VS Code'], ['git', 'Git'], ['js', 'Node・Python'], ['win', 'Windows 診断'], ['m365', 'Microsoft 365']];
  var CATNAME = {}; CATS.forEach(function (c) { CATNAME[c[0]] = c[1]; });
  var KIND = { pre: ['準備', '#a78bfa'], find: ['探す・読む', '#4A9EFF'], do: ['変える・計算', '#ffb454'], out: ['書く・出力', '#4cd08a'], chk: ['確かめる', '#9aa3b8'] };
  var RISK = ['🟢 見るだけ', '🟡 作る・変える', '🔴 上書き・戻せない'];
  var MODES = [['paste', 'そのまま貼る'], ['file', '.ps1 に保存'], ['task', 'VS Code タスク']];
  var MODENOTE = {
    paste: 'PowerShell（または VS Code の統合ターミナル）に、そのまま貼って使います。',
    file: '貼ると、ホームの scripts フォルダに .ps1 として保存されます。あとで何度でも動かせます（同じ名前があれば .bak に退避）。',
    task: '貼ると、scripts\\名前.ps1 と .vscode\\tasks.json ができます（VS Code でフォルダを開いた場所で貼る）。tasks.json があれば tasks.json.new に書きます。'
  };

  /* ---- 入力の検査 ---- */
  function bad(p, msg) { return { ok: false, v: String(p.def), err: p.label + '：' + msg }; }
  function check(p, raw) {
    var v = raw == null ? '' : String(raw);
    if (/[\r\n\u0000]/.test(v)) return bad(p, '改行は使えません');
    if (p.type === 'sel') { return p.opts.some(function (o) { return o[0] === v; }) ? { ok: true, v: v } : bad(p, '選びなおしてください'); }
    if (p.type === 'num') {
      var n = Number(v);
      if (v.trim() === '' || !isFinite(n) || Math.floor(n) !== n || n < p.min || n > p.max) return bad(p, p.min + '〜' + p.max + ' の整数');
      return { ok: true, v: String(n) };
    }
    if (v === '') return p.empty ? { ok: true, v: '' } : bad(p, '空にはできません');
    if (p.id && !ID_RE.test(v)) return bad(p, '英数字・日本語・_ . - だけ使えます');
    if (p.re && !p.re.test(v)) return bad(p, p.reMsg || '形が違います');
    if (p.noq && /["“”]/.test(v)) return bad(p, 'ダブルクォートは使えません');
    if (p.list) {
      var parts = v.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
      if (!parts.length || parts.length > 40 || !parts.every(function (x) { return p.list.test(x); })) return bad(p, '「,」で区切った、正しい名前が必要です');
    }
    return { ok: true, v: v };
  }
  function resolve(ch, raw) {
    var v = {}, errs = [];
    ch.params.forEach(function (p) {
      var r = check(p, raw && raw[p.k] != null ? raw[p.k] : p.def);
      v[p.k] = r.v; if (!r.ok) errs.push({ k: p.k, msg: r.err });
    });
    return { v: v, errs: errs };
  }
  function defRaw(ch) { var r = {}; ch.params.forEach(function (p) { r[p.k] = String(p.def); }); return r; }
  function byId(id) { return CH.filter(function (c) { return c.id === id; })[0]; }

  /* ---- 出力を作る ---- */
  function stepsText(steps) { return steps.map(function (s, i) { return '# ' + (i + 1) + '. ' + s.t + '\n' + s.c; }).join('\n\n'); }
  function bodyText(ch, v) { return '# ' + ch.t + '\n# ' + ch.goal + '\n\n' + stepsText(ch.steps(v)); }
  function safeName(s) { return String(s || '').replace(/[^A-Za-z0-9_\-]/g, '-').replace(/^-+|-+$/g, '') || 'chunk'; }
  function tasksJson(name, script) {
    var t = { label: name, type: 'shell', command: 'powershell', args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', '${workspaceFolder}\\' + script], problemMatcher: [] };
    return jl({ version: '2.0.0', tasks: [t] });
  }
  function wrapFile(name, body) {
    return wf('Join-Path (Join-Path $HOME \'scripts\') ' + q(name + '.ps1'), body.split('\n'), { bom: true, mode: 'bak' }) +
      '\nWrite-Host (\'run: powershell -NoProfile -ExecutionPolicy Bypass -File "\' + $f + \'"\')';
  }
  function wrapTask(name, body) {
    var script = 'scripts\\' + name + '.ps1';
    return wf(here(script), body.split('\n'), { bom: true, mode: 'bak' }) + '\n' +
      wf(here('.vscode\\tasks.json'), tasksJson(name, script), { mode: 'safe' }) +
      '\nWrite-Host ' + q('VS Code: Ctrl+Shift+P -> Tasks: Run Task -> ' + name);
  }
  function finalText(body, id, mode, fname) {
    var name = ID_RE.test(fname || '') ? fname : safeName(id);
    if (mode === 'file') return wrapFile(name, body);
    if (mode === 'task') return wrapTask(name, body);
    return body;
  }

  /* ---- 保存データ ---- */
  var LSK = 'tp-chunks-v1';
  var ST = { tray: [], mine: [] };
  try {
    var j0 = JSON.parse(localStorage.getItem(LSK) || '{}');
    if (Array.isArray(j0.tray)) ST.tray = j0.tray.filter(function (x) { return x && typeof x.id === 'string'; }).slice(0, 60);
    if (Array.isArray(j0.mine)) ST.mine = j0.mine.filter(function (x) { return x && typeof x.id === 'string' && typeof x.code === 'string'; }).slice(0, 200);
  } catch (e) { }
  function save() { try { localStorage.setItem(LSK, JSON.stringify(ST)); } catch (e) { } }

  var V = { det: false, view: 'list', cat: 'all', q: '', id: null, raw: {}, mode: 'paste', fname: '', draft: { idx: -1, t: '', code: '' }, msg: '' };
  var dlg, body, ctx = { body: '', id: 'chunk', title: '', items: [] };

  var CSS = '#ckDlg{max-width:760px;width:calc(100% - 16px);max-height:94vh;padding:0;border:1px solid var(--bd,#323a4d);border-radius:14px;background:var(--bg,#0f1117);color:var(--tx,#eef1f7);overflow:auto}#ckDlg::backdrop{background:rgba(0,0,0,.6)}' +
    '#ckDlg .ck{padding:12px;display:flex;flex-direction:column;gap:9px;font:14px/1.65 -apple-system,"Hiragino Sans","Noto Sans JP",sans-serif}' +
    '#ckDlg .ck-h{display:flex;justify-content:space-between;align-items:center;gap:8px}#ckDlg .ck-h b{font-size:16px}#ckDlg a{color:var(--blue,#4A9EFF)}' +
    '#ckDlg button,#ckDlg select,#ckDlg input,#ckDlg textarea{font:inherit;font-size:14px;color:var(--tx,#eef1f7);background:var(--p,#181b24);border:1px solid var(--bd,#323a4d);border-radius:9px;padding:7px 10px;box-sizing:border-box}' +
    '#ckDlg button{cursor:pointer}#ckDlg button.on{background:var(--blue,#4A9EFF);border-color:var(--blue,#4A9EFF);color:#06101f;font-weight:700}' +
    '#ckDlg .ck-tabs,#ckDlg .ck-row{display:flex;gap:6px;flex-wrap:wrap;align-items:center}#ckDlg .ck-tabs button,#ckDlg .ck-row button{width:auto;flex:0 0 auto;margin:0}' +
    '#ckDlg .ck-note{font-size:12.5px;color:var(--dim,#9aa3b8)}#ckDlg .ck-warn{font-size:13px;color:#ffd37a;background:rgba(255,211,122,.08);border:1px solid rgba(255,211,122,.35);border-radius:9px;padding:7px 10px}' +
    '#ckDlg .ck-err{font-size:13px;color:#ff9a9a}' +
    '#ckDlg .ck-card{display:block;width:100%;text-align:left;background:var(--p,#181b24);border:1px solid var(--bd,#323a4d);border-radius:11px;padding:10px 12px;margin:0 0 7px}' +
    '#ckDlg .ck-card b{display:block;font-size:15px}#ckDlg .ck-card span.g{display:block;font-size:12.5px;color:var(--dim,#9aa3b8);margin:2px 0 5px}' +
    '#ckDlg .ck-dots{display:flex;gap:4px;align-items:center;font-size:12px;color:var(--dim,#9aa3b8);flex-wrap:wrap}#ckDlg .ck-dot{width:10px;height:10px;border-radius:50%;display:inline-block}' +
    '#ckDlg .ck-sec{font-size:13px;font-weight:700;margin-top:4px;color:var(--dim,#9aa3b8)}' +
    '#ckDlg .ck-f{display:grid;grid-template-columns:1fr;gap:7px}#ckDlg .ck-f label{font-size:12.5px;color:var(--dim,#9aa3b8);display:block}#ckDlg .ck-f input,#ckDlg .ck-f select,#ckDlg textarea{width:100%}' +
    '#ckDlg textarea{min-height:120px;font:13px/1.55 ui-monospace,Menlo,Consolas,monospace}' +
    '#ckDlg .ck-flow{display:flex;flex-wrap:wrap;gap:4px;align-items:stretch}#ckDlg .ck-flow i{align-self:center;font-style:normal;color:var(--dim,#9aa3b8);font-size:12px}' +
    '#ckDlg .ck-node{flex:0 1 auto;min-width:92px;max-width:46%;background:var(--p,#181b24);border:1px solid var(--bd,#323a4d);border-top:4px solid var(--c,#4A9EFF);border-radius:9px;padding:5px 8px;text-align:left;cursor:pointer}' +
    '#ckDlg .ck-node small{display:block;font-size:11px;color:var(--dim,#9aa3b8)}#ckDlg .ck-node b{display:block;font-size:12.5px;line-height:1.35}#ckDlg .ck-node.nb{cursor:default}' +
    '#ckDlg .ck-legend{display:flex;gap:10px;flex-wrap:wrap;font-size:12px;color:var(--dim,#9aa3b8)}' +
    '#ckDlg .ck-step{background:var(--p,#181b24);border:1px solid var(--bd,#323a4d);border-left:5px solid var(--c,#4A9EFF);border-radius:10px;padding:9px 10px}#ckDlg .ck-step.flash{outline:2px solid #ffd37a}' +
    '#ckDlg .ck-sh{display:flex;gap:7px;align-items:center}#ckDlg .ck-sh b{flex:1;font-size:14.5px}#ckDlg .ck-n{background:var(--c,#4A9EFF);color:#06101f;font-weight:700;border-radius:50%;width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;font-size:12px;flex:none}' +
    '#ckDlg .ck-k{font-size:11px;color:var(--c,#4A9EFF);border:1px solid var(--c,#4A9EFF);border-radius:99px;padding:0 7px;white-space:nowrap}#ckDlg .ck-sh button{padding:2px 8px;font-size:12px}' +
    '#ckDlg .ck-why{font-size:13px;color:var(--dim,#9aa3b8);margin:3px 0 5px}' +
    '#ckDlg pre.ck-code,#ckDlg pre.ck-out{margin:0;padding:9px 10px;background:#0b1220;color:#f3f6fc;border:1px solid #3a4660;border-radius:9px;white-space:pre-wrap;overflow-wrap:anywhere;font:13px/1.65 ui-monospace,Menlo,Consolas,monospace;text-align:left}' +
    '#ckDlg .ck-arrow{text-align:center;color:var(--dim,#9aa3b8);line-height:1;margin:3px 0 0}' +
    '#ckDlg .ck-outbox{position:sticky;bottom:0;background:var(--bg,#0f1117);padding:8px 0 4px;border-top:1px solid var(--bd,#323a4d);display:flex;flex-direction:column;gap:6px}' +
    '#ckDlg pre.ck-out{max-height:32vh;overflow:auto}#ckDlg [hidden]{display:none!important}#ckDlg summary{cursor:pointer;font-size:13px;color:var(--blue,#4A9EFF);padding:2px 0}' +
    '#ckDlg .ck-badge{font-size:12px;border:1px solid var(--bd,#323a4d);border-radius:99px;padding:0 8px;white-space:nowrap}' +
    '#ckDlg .ck-in{font-size:12.5px;color:var(--dim,#9aa3b8)}#ckDlg #ckMsg{font-size:12.5px;color:#7ee0a0}';

  function ensure() {
    if (dlg) return;
    var st = document.createElement('style'); st.id = 'ck-css'; st.textContent = CSS; document.head.appendChild(st);
    dlg = document.createElement('dialog'); dlg.id = 'ckDlg'; dlg.setAttribute('aria-label', 'コマンドの塊');
    dlg.innerHTML = '<div class="ck" id="ckBody"></div>'; document.body.appendChild(dlg); body = dlg.querySelector('#ckBody');
    dlg.addEventListener('toggle', function (e) { if (e.target && e.target.id === 'ckDet') V.det = e.target.open; }, true); dlg.addEventListener('click', onClick); dlg.addEventListener('input', onInput); dlg.addEventListener('change', onInput);
  }

  function fieldHtml(p, v) {
    var id = 'ckp_' + p.k, h = '<div><label for="' + id + '">' + esc(p.label) + '</label>';
    if (p.type === 'sel') h += '<select id="' + id + '" data-p="' + esc(p.k) + '">' + p.opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(v) === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>';
    else h += '<input id="' + id + '" data-p="' + esc(p.k) + '" type="' + (p.type === 'num' ? 'number' : 'text') + '" value="' + esc(v) + '" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"' + (p.type === 'num' ? ' inputmode="numeric" min="' + p.min + '" max="' + p.max + '"' : '') + '>';
    return h + '</div>';
  }
  function matches(ch) {
    if (V.cat !== 'all' && ch.cat !== V.cat) return false;
    var s = V.q.trim().toLowerCase(); if (!s) return true;
    var hay = (ch.t + ' ' + ch.goal + ' ' + ch.id + ' ' + CATNAME[ch.cat] + ' ' + ch.steps(resolve(ch, null).v).map(function (x) { return x.t; }).join(' ')).toLowerCase();
    return s.split(/\s+/).every(function (w) { return hay.indexOf(w) >= 0; });
  }
  function listHtml() {
    var rows = CH.filter(matches);
    if (!rows.length) return '<div class="ck-note">見つかりません。言葉を変えてみてください（例: csv, zip, 拡張機能, ブランチ）。</div>';
    return rows.map(function (ch) {
      var st = ch.steps(resolve(ch, null).v);
      return '<button type="button" class="ck-card" data-act="open" data-id="' + esc(ch.id) + '"><b>' + esc(ch.t) + '</b><span class="g">' + esc(ch.goal) + '</span><span class="ck-dots">' +
        st.map(function (s) { return '<i class="ck-dot" style="background:' + KIND[s.k][1] + '"></i>'; }).join('') + ' ' + st.length + ' ステップ ・ ' + esc(CATNAME[ch.cat]) + ' ・ ' + RISK[ch.risk] + '</span></button>';
    }).join('');
  }
  function tabsHtml() {
    var t = [['list', '📚 カタログ'], ['tray', '🧺 かご（' + ST.tray.length + '）'], ['mine', '✏ 自分の塊（' + ST.mine.length + '）']];
    var cur = V.view === 'detail' ? 'list' : V.view;
    return '<div class="ck-tabs">' + t.map(function (x) { return '<button type="button" data-act="tab" data-v="' + x[0] + '" class="' + (cur === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>';
  }
  function outBoxHtml(opts) {
    opts = opts || {};
    return '<div class="ck-outbox" id="ckOutBox"><div class="ck-row"><button type="button" class="on" data-act="copy">📋 コピー</button><button type="button" data-act="share">📲 PC へ</button><button type="button" data-act="toqr">📤 quick-ref へ</button>' +
      (opts.noTray ? '' : '<button type="button" data-act="addtray">🧺 かご</button>') + '<span id="ckMsg"></span></div>' +
      '<details id="ckDet"' + (V.det ? ' open' : '') + '><summary>出力を見る・貼り方を選ぶ</summary><div class="ck-tabs" style="margin-top:6px">' + MODES.map(function (m) { return '<button type="button" data-act="mode" data-v="' + m[0] + '">' + m[1] + '</button>'; }).join('') + '</div>' +
      '<div class="ck-row" id="ckNameRow" hidden style="margin-top:6px"><label class="ck-note" for="ckFname">スクリプトの名前</label><input id="ckFname" autocomplete="off" autocapitalize="off" spellcheck="false" style="flex:1;min-width:120px"></div>' +
      '<div class="ck-note" id="ckModeNote" style="margin:6px 0"></div><pre class="ck-out" id="ckOutPre"></pre></details></div>';
  }

  function render() {
    var h = '<div class="ck-h"><b>🧩 コマンドの塊</b><span><a href="' + QR_URL + '" data-act="qropen">📚 quick-ref へ</a> <button type="button" data-act="close">閉じる</button></span></div>' + tabsHtml();
    if (V.view === 'list') {
      h += '<div class="ck-note">やりたい作業を選ぶと、流れが図で出ます。空欄を埋めると、PowerShell や VS Code にそのまま貼れる「塊」ができます。画面では何も実行しません。</div>';
      h += '<input type="search" id="ckQ" placeholder="探す（例: csv / zip / 拡張機能 / ブランチ）" value="' + esc(V.q) + '" autocomplete="off">';
      h += '<div class="ck-tabs"><button type="button" data-act="cat" data-v="all" class="' + (V.cat === 'all' ? 'on' : '') + '">すべて（' + CH.length + '）</button>' +
        CATS.map(function (c) { return '<button type="button" data-act="cat" data-v="' + c[0] + '" class="' + (V.cat === c[0] ? 'on' : '') + '">' + c[1] + '（' + CH.filter(function (x) { return x.cat === c[0]; }).length + '）</button>'; }).join('') + '</div>';
      h += '<div id="ckList">' + listHtml() + '</div>';
    } else if (V.view === 'detail') {
      var ch = byId(V.id);
      h += '<div class="ck-row"><button type="button" data-act="back">← 一覧へ</button><span class="ck-badge">' + esc(CATNAME[ch.cat]) + '</span><span class="ck-badge">' + RISK[ch.risk] + '</span></div>';
      h += '<div><b style="font-size:16px">' + esc(ch.t) + '</b><div class="ck-note">' + esc(ch.goal) + '</div></div>';
      if (ch.warn) h += '<div class="ck-warn">⚠ ' + esc(ch.warn) + '</div>';
      h += '<div class="ck-sec">① 決めること（空欄を埋める）</div><div class="ck-f">' + ch.params.map(function (p) { return fieldHtml(p, V.raw[p.k] != null ? V.raw[p.k] : p.def); }).join('') + '</div><div class="ck-err" id="ckErr"></div>';
      h += '<div class="ck-sec">② 流れ（図）</div><div id="ckFlow"></div><div class="ck-sec">③ 1つずつの中身</div><div id="ckSteps"></div>' + outBoxHtml();
    } else if (V.view === 'tray') {
      h += '<div class="ck-note">いくつかの塊を、順番にならべて、1つのスクリプトにします。上から順に動きます（変数名が重なるときは、あとのものが上書きします）。</div>';
      if (!ST.tray.length) h += '<div class="ck-note">まだ空です。カタログで塊を開き、「🧺 かごに入れる」を押します。</div>';
      else {
        h += ST.tray.map(function (it, i) {
          return '<div class="ck-card" style="display:flex;gap:6px;align-items:center"><span style="flex:1"><b>' + (i + 1) + '. ' + esc(trayTitle(it)) + '</b></span>' +
            '<button type="button" data-act="trayup" data-i="' + i + '">↑</button><button type="button" data-act="traydown" data-i="' + i + '">↓</button><button type="button" data-act="trayopen" data-i="' + i + '">開く</button><button type="button" data-act="traydel" data-i="' + i + '">✕</button></div>';
        }).join('');
        h += '<div class="ck-row"><button type="button" data-act="trayclear">かごを空にする</button></div>' + outBoxHtml({ noTray: true });
      }
    } else if (V.view === 'mine') {
      h += '<div class="ck-note">自分のコマンドを、塊として保存します。quick-ref の「コードブロックの 🧩 ボタン」からも、ここに届きます。保存した塊は「.ps1 に保存」や「VS Code タスク」に変えられます。</div>';
      if (V.msg) h += '<div class="ck-warn" style="color:#7ee0a0;border-color:rgba(126,224,160,.4);background:rgba(126,224,160,.07)">' + esc(V.msg) + '</div>';
      h += ST.mine.map(function (m, i) { return '<button type="button" class="ck-card" data-act="mineopen" data-i="' + i + '"><b>' + esc(m.t) + '</b><span class="g">' + esc(m.code.split('\n')[0].slice(0, 70)) + '</span></button>'; }).join('');
      h += '<div class="ck-sec">' + (V.draft.idx >= 0 ? '編集中' : '新しい塊') + '</div><div class="ck-f"><div><label for="ckMt">名前</label><input id="ckMt" value="' + esc(V.draft.t) + '" autocomplete="off"></div><div><label for="ckMc">コマンド（貼り付け）</label><textarea id="ckMc" spellcheck="false" autocapitalize="off" autocorrect="off">' + esc(V.draft.code) + '</textarea></div></div>' +
        '<div class="ck-row"><button type="button" class="on" data-act="minesave">💾 保存</button><button type="button" data-act="minenew">新規</button>' + (V.draft.idx >= 0 ? '<button type="button" data-act="minedel">削除</button><button type="button" data-act="minetray">🧺 かごへ</button>' : '') + '</div>' + outBoxHtml({ noTray: true });
    }
    body.innerHTML = h;
    if (V.view === 'detail') live(); else if (V.view === 'tray' || V.view === 'mine') liveOut();
  }
  function trayTitle(it) { if (it.code != null) return (it.t || '自分の塊') + '（自分の塊）'; var ch = byId(it.id); return ch ? ch.t : it.id; }

  function flowHtml(ch, steps, v) {
    var ins = ch.params.map(function (p) { return p.label.replace(/（.*$/, ''); }).slice(0, 4).join('・');
    var h = '<div class="ck-flow"><div class="ck-node nb" style="--c:#e8e8f0"><small>決める</small><b>' + esc(ins) + '</b></div>';
    steps.forEach(function (s, i) {
      h += '<i>▶</i><button type="button" class="ck-node" style="--c:' + KIND[s.k][1] + '" data-act="goto" data-i="' + i + '"><small>' + (i + 1) + '. ' + KIND[s.k][0] + '</small><b>' + esc(s.t) + '</b></button>';
    });
    h += '<i>▶</i><div class="ck-node nb" style="--c:#4cd08a"><small>できあがり</small><b>' + esc(ch.result || '実行する') + '</b></div></div>';
    h += '<div class="ck-legend">' + Object.keys(KIND).map(function (k) { return '<span><i class="ck-dot" style="background:' + KIND[k][1] + '"></i> ' + KIND[k][0] + '</span>'; }).join('') + '</div>';
    return h;
  }
  function stepsHtml(steps) {
    return steps.map(function (s, i) {
      return '<div class="ck-step" id="ckS' + i + '" style="--c:' + KIND[s.k][1] + '"><div class="ck-sh"><span class="ck-n">' + (i + 1) + '</span><b>' + esc(s.t) + '</b><span class="ck-k">' + KIND[s.k][0] + '</span><button type="button" data-act="copystep" data-i="' + i + '">コピー</button></div>' +
        (s.why ? '<div class="ck-why">' + esc(s.why) + '</div>' : '') + '<pre class="ck-code" data-code="' + i + '"></pre></div>' + (i < steps.length - 1 ? '<div class="ck-arrow">▼</div>' : '');
    }).join('');
  }

  var curSteps = [];
  function live() {
    var ch = byId(V.id); if (!ch || !body) return;
    var r = resolve(ch, V.raw); curSteps = ch.steps(r.v);
    var e = body.querySelector('#ckErr'); if (e) e.textContent = r.errs.length ? r.errs.map(function (x) { return x.msg; }).join(' / ') + '（その欄は、元の値で作っています）' : '';
    var f = body.querySelector('#ckFlow'); if (f) f.innerHTML = flowHtml(ch, curSteps, r.v);
    var s = body.querySelector('#ckSteps'); if (s) { s.innerHTML = stepsHtml(curSteps); curSteps.forEach(function (st, i) { var p = s.querySelector('[data-code="' + i + '"]'); if (p) p.textContent = st.c; }); }
    ctx = { body: bodyText(ch, r.v), id: ch.id, title: ch.t, cat: CATNAME[ch.cat], single: true };
    liveOut();
  }
  function trayBody() {
    var parts = ST.tray.map(function (it) {
      if (it.code != null) return '# ===== ' + (it.t || '自分の塊') + ' =====\n' + it.code;
      var ch = byId(it.id); if (!ch) return '';
      return '# ===== ' + ch.t + ' =====\n' + stepsText(ch.steps(resolve(ch, it.v).v));
    }).filter(Boolean);
    return '# コマンドの塊 ' + parts.length + ' 個（上から順に動く）\n\n' + parts.join('\n\n');
  }
  function trayItems() {
    return ST.tray.map(function (it) {
      if (it.code != null) return { id: it.id, title: it.t || '自分の塊', cat: '自分の塊', text: it.code };
      var ch = byId(it.id); return ch ? { id: ch.id, title: ch.t, cat: CATNAME[ch.cat], text: bodyText(ch, resolve(ch, it.v).v) } : null;
    }).filter(Boolean);
  }
  function liveOut() {
    if (V.view === 'tray') ctx = { body: trayBody(), id: 'chunks', title: 'コマンドの塊まとめ', items: trayItems() };
    else if (V.view === 'mine') ctx = { body: '# ' + (V.draft.t || '自分の塊') + '\n\n' + V.draft.code, id: V.draft.idx >= 0 && ST.mine[V.draft.idx] ? ST.mine[V.draft.idx].id : 'my-chunk', title: V.draft.t || '自分の塊', cat: '自分の塊', single: true };
    var box = body && body.querySelector('#ckOutBox'); if (!box) return;
    var name = ID_RE.test(V.fname || '') ? V.fname : safeName(ctx.id);
    Array.prototype.forEach.call(box.querySelectorAll('[data-act=mode]'), function (b) { b.classList.toggle('on', b.getAttribute('data-v') === V.mode); });
    var nr = box.querySelector('#ckNameRow'); if (nr) { nr.hidden = V.mode === 'paste'; var inp = nr.querySelector('input'); if (inp && document.activeElement !== inp) inp.value = V.fname || safeName(ctx.id); }
    box.querySelector('#ckModeNote').textContent = MODENOTE[V.mode];
    box.querySelector('#ckOutPre').textContent = finalText(ctx.body, ctx.id, V.mode, name);
  }
  function outText() { var name = ID_RE.test(V.fname || '') ? V.fname : safeName(ctx.id); return finalText(ctx.body, ctx.id, V.mode, name); }

  /* 画面の出力を .ps1 ファイル（UTF-8 BOM・CRLF）にして、共有メニュー（AirDrop・ファイル・メール）へ渡す */
  function shareFile() {
    var name = (ID_RE.test(V.fname || '') ? V.fname : safeName(ctx.id)) + '.ps1';
    var text = '\uFEFF' + outText().replace(/\r?\n/g, '\r\n');
    var blob = new Blob([text], { type: 'text/plain' }), file = null;
    try { file = new File([blob], name, { type: 'text/plain' }); } catch (e) { }
    function save() {
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; dlg.appendChild(a); a.click(); dlg.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000); flash('ファイルとして保存しました（ファイル アプリ）');
    }
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: name }).then(function () { flash('共有しました'); }, function (e) { if (!e || e.name !== 'AbortError') save(); });
    } else save();
  }
  function flash(msg) { var m = body && body.querySelector('#ckMsg'); if (m) { m.textContent = msg; setTimeout(function () { var mm = body && body.querySelector('#ckMsg'); if (mm) mm.textContent = ''; }, 2600); } }
  function copy(text, msg) {
    var done = function () { flash(msg || 'コピーしました'); };
    function fb() { var a = document.createElement('textarea'); a.value = text; a.style.position = 'fixed'; a.style.opacity = '0'; dlg.appendChild(a); a.select(); try { document.execCommand('copy'); done(); } catch (e) { flash('選択して手動でコピーしてください'); } dlg.removeChild(a); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fb); else fb();
  }

  /* ---- quick-ref とのつなぎ ---- */
  function hash8(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ('00000000' + (h >>> 0).toString(16)).slice(-8); }
  function toHtml(text) { return esc(text).replace(/\n/g, '<br>'); }
  function qrPayload(items) {
    var now = Date.now();
    return { source: 'table-pad', items: items.map(function (it) {
      return { id: 'chunk-' + safeName(it.id) + '-' + hash8(it.text), title: '🧩 ' + it.title, tags: ['コマンドの塊', it.cat], url: '', sensitive: false, body: toHtml(it.text), fields: [{ key: 'ソース', value: 'table-pad 塊' }], encBody: null, encFields: null, createdAt: now, updatedAt: now };
    }) };
  }
  function b64(json) { return btoa(unescape(encodeURIComponent(json))); }
  function sendQr(items) {
    var json = JSON.stringify(qrPayload(items)), url = QR_URL + '#import=' + b64(json);
    if (url.length > 60000) {
      var blob = new Blob([JSON.stringify({ items: qrPayload(items).items, attachments: [] })], { type: 'application/json' });
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'table-pad__chunks.json'; document.body.appendChild(a); a.click(); document.body.removeChild(a);
      flash('大きいので JSON を保存しました。quick-ref の取り込みで読み込んでください'); return;
    }
    location.href = url;
  }

  function onClick(e) {
    var t = e.target.closest('[data-act]'); if (!t) return;
    var act = t.getAttribute('data-act'), i = Number(t.getAttribute('data-i')), v = t.getAttribute('data-v');
    if (act === 'qropen') return;
    e.preventDefault();
    if (act === 'close') { dlg.close(); return; }
    if (act === 'tab') { V.view = v; V.msg = ''; render(); return; }
    if (act === 'cat') { V.cat = v; render(); return; }
    if (act === 'open') { V.id = t.getAttribute('data-id'); var ch = byId(V.id); V.raw = defRaw(ch); V.view = 'detail'; render(); dlg.scrollTop = 0; return; }
    if (act === 'back') { V.view = 'list'; render(); return; }
    if (act === 'goto') { var el = body.querySelector('#ckS' + i); if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.add('flash'); setTimeout(function () { el.classList.remove('flash'); }, 1200); } return; }
    if (act === 'copystep') { if (curSteps[i]) copy(curSteps[i].c, 'この部分をコピーしました'); return; }
    if (act === 'mode') { V.mode = v; liveOut(); return; }
    if (act === 'copy') { copy(outText()); return; }
    if (act === 'share') { shareFile(); return; }
    if (act === 'toqr') { sendQr(ctx.items && ctx.items.length ? ctx.items : [{ id: ctx.id, title: ctx.title, cat: ctx.cat || '', text: outText() }]); return; }
    if (act === 'addtray') {
      var c2 = byId(V.id);
      if (V.view === 'detail' && c2) {
        var k = -1; ST.tray.forEach(function (x, n) { if (x.id === c2.id && x.code == null) k = n; });
        var it = { id: c2.id, v: resolve(c2, V.raw).v };
        if (k >= 0) { ST.tray[k] = it; flash('かごの中身を更新しました'); } else { ST.tray.push(it); flash('かごに入れました（' + ST.tray.length + '）'); }
        save(); var tb = body.querySelector('[data-act=tab][data-v=tray]'); if (tb) tb.textContent = '🧺 かご（' + ST.tray.length + '）';
      }
      return;
    }
    if (act === 'trayup' && i > 0) { var a = ST.tray[i]; ST.tray[i] = ST.tray[i - 1]; ST.tray[i - 1] = a; save(); render(); return; }
    if (act === 'traydown' && i < ST.tray.length - 1) { var b = ST.tray[i]; ST.tray[i] = ST.tray[i + 1]; ST.tray[i + 1] = b; save(); render(); return; }
    if (act === 'traydel') { ST.tray.splice(i, 1); save(); render(); return; }
    if (act === 'trayclear') { ST.tray = []; save(); render(); return; }
    if (act === 'trayopen') {
      var ti = ST.tray[i]; if (!ti) return;
      if (ti.code != null) { var mi = -1; ST.mine.forEach(function (m, n) { if (m.id === ti.id) mi = n; }); V.view = 'mine'; V.draft = mi >= 0 ? { idx: mi, t: ST.mine[mi].t, code: ST.mine[mi].code } : { idx: -1, t: ti.t, code: ti.code }; render(); return; }
      var tc = byId(ti.id); if (!tc) return; V.id = tc.id; V.raw = Object.assign(defRaw(tc), ti.v); V.view = 'detail'; render(); return;
    }
    if (act === 'mineopen') { var m = ST.mine[i]; if (m) { V.draft = { idx: i, t: m.t, code: m.code }; render(); } return; }
    if (act === 'minenew') { V.draft = { idx: -1, t: '', code: '' }; V.msg = ''; render(); return; }
    if (act === 'minesave') {
      var d = V.draft, tt = (d.t || '').trim() || '無題の塊', cc = String(d.code || '').replace(/\r\n/g, '\n');
      if (!cc.trim()) { flash('コマンドが空です'); return; }
      if (cc.length > 60000) { flash('長すぎます（6 万文字まで）'); return; }
      if (d.idx >= 0 && ST.mine[d.idx]) { ST.mine[d.idx].t = tt; ST.mine[d.idx].code = cc; }
      else { ST.mine.unshift({ id: 'my-' + Date.now().toString(36) + hash8(cc).slice(0, 3), t: tt, code: cc }); V.draft.idx = 0; }
      V.draft.t = tt; V.draft.code = cc; save(); V.msg = '保存しました'; render(); return;
    }
    if (act === 'minedel') { if (V.draft.idx >= 0 && confirm('この塊を削除しますか？')) { ST.mine.splice(V.draft.idx, 1); V.draft = { idx: -1, t: '', code: '' }; save(); render(); } return; }
    if (act === 'minetray') {
      var mm = ST.mine[V.draft.idx]; if (!mm) return;
      if (!ST.tray.some(function (x) { return x.id === mm.id; })) ST.tray.push({ id: mm.id, t: mm.t, code: mm.code });
      save(); V.view = 'tray'; render(); return;
    }
  }
  function onInput(e) {
    var t = e.target;
    if (e.type === 'change' && t.tagName !== 'SELECT') return;   // 入力欄を離れたときの change で画面を作り直すと、押したボタンが消えて反応しなくなる
    if (t.id === 'ckQ') { V.q = t.value; var l = body.querySelector('#ckList'); if (l) l.innerHTML = listHtml(); return; }
    if (t.id === 'ckFname') { V.fname = t.value.trim(); liveOut(); return; }
    if (t.id === 'ckMt') { V.draft.t = t.value; liveOut(); return; }
    if (t.id === 'ckMc') { V.draft.code = t.value; liveOut(); return; }
    var k = t.getAttribute && t.getAttribute('data-p');
    if (k) { V.raw[k] = t.value; live(); }
  }

  function open() { ensure(); render(); if (!dlg.open) dlg.showModal(); }
  function addButton() {
    var header = document.querySelector('body > header'); if (!header || document.getElementById('bCk')) return;
    var btn = document.createElement('button'); btn.id = 'bCk'; btn.type = 'button'; btn.textContent = '🧩 塊'; btn.title = '図を見ながら、コマンドの塊を作る'; btn.setAttribute('aria-label', 'コマンドの塊を開く');
    btn.addEventListener('click', open); header.appendChild(btn);
  }

  /* ---- quick-ref から届いたコード（#fromqr=） ---- */
  function readHash() {
    var m = /^#fromqr=(.+)$/.exec(location.hash || ''); if (!m) return false;
    var got = 0, first = null;
    try {
      var j = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')))));
      (Array.isArray(j.items) ? j.items : []).slice(0, 20).forEach(function (x) {
        var code = String(x && x.code || '').replace(/\r\n/g, '\n').slice(0, 60000), t = String(x && x.t || '').slice(0, 80) || 'quick-ref から';
        if (!code.trim()) return;
        var dup = ST.mine.filter(function (y) { return y.code === code && y.t === t; })[0];
        if (!dup) { dup = { id: 'my-' + Date.now().toString(36) + hash8(code).slice(0, 3), t: t, code: code }; ST.mine.unshift(dup); }
        got++; if (!first) first = dup;
      });
    } catch (e) { }
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { }
    if (!got) return false;
    save(); V.view = 'mine'; V.draft = { idx: ST.mine.indexOf(first), t: first.t, code: first.code }; V.msg = 'quick-ref から ' + got + ' 件を受け取りました。保存済みです';
    open(); return true;
  }

  function start() { addButton(); setTimeout(readHash, 400); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.addEventListener('hashchange', function () { readHash(); });

  /* ---- 検査用（画面には出さない） ---- */
  function variants(ch) {
    var base = defRaw(ch), out = [Object.assign({}, base)];
    ch.params.forEach(function (p) {
      if (p.type === 'sel') p.opts.forEach(function (o) { if (o[0] !== base[p.k]) { var r = Object.assign({}, base); r[p.k] = o[0]; out.push(r); } });
    });
    return out;
  }
  window.tpChunks = { open: open, _t: { CH: CH, resolve: resolve, bodyText: bodyText, finalText: finalText, variants: variants, check: check, qrPayload: qrPayload, ST: ST, V: V, q: q, safeName: safeName, wf: wf } };
})();
