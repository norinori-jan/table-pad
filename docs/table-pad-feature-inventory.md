# table-pad 機能棚卸し・整理方針

- 調査対象：`feature/music-prompt-research-implementation` のGitHub上のソース
- 調査基準HEAD：`0f787980a7e2aaea3a6d6fce39d95b2408682cfe`
- 調査方法：`index.html`、Service Worker、ワークスペース、追加スクリプト、保存キー、テスト、ドキュメントの読み取り
- 注意：Cloudflareの環境変数・秘密情報や、ユーザー端末上の実際の設定値は確認できない。未確認事項は「未確認」と記す。

## 1. アプリの役割

table-padの中心は「表を作り、外部データを表へ取り込み、整理・分析・可視化すること」。その周囲に、公式データ・ニュース・音楽プロンプト研究の独立ワークスペースと、他アプリとの受け渡しを持つ。

今後の整理では機能を一律に削るのではなく、責任境界を明確にする。

1. 表の作成・保存・編集は表コアが担当する。
2. 外部サービスごとの取得・正規化はアダプターが担当する。
3. 取得データを表へ保存する経路は共通化する。
4. ニュースの蓄積・比較と、ニュースサイトへのリンクを区別する。
5. 音楽研究データは表データと分離し、facts・design・AI候補・生成観察を専用Storeで扱う。
6. 外部アプリとの連携は、明示的な転送契約とユーザー操作を介する。

## 2. 画面・ワークスペース構成

`workspace-shell.js` がヘッダー直下に4つのワークスペースナビゲーションを作成する。

| ワークスペース | 主な役割 | 主なDOM・モジュール |
|---|---|---|
| 表・分析 | 表編集、各種分析、株価、計算、集合、グラフ、ダッシュボード、フロー、情報源 | `views`, `tabs`, `wrap`, `cv`, `lv`, `sv`, `xv`, `zv`, `dv`, `fv`, `rv` |
| 公的データ | 公的機関の情報源確認・取得・観測 | `official-info.js`, `official-sources.js`, 各公式アダプター、各観測UI |
| ニュース | GDELTニュース取得、整理、保存 | `news-lite.js`, `news-worker.js` |
| 音楽研究 | プロンプト研究、根拠レビュー、AI解析、生成観察、比較、JSON | `music-prompt-research-*.js` |

ワークスペースは既存DOMを移動する方式であり、表や選択状態を画面切替のたびに作り直さない。後から追加されるDOMはMutationObserverで所定の領域へ移動する。

表専用の `rv`（情報源ビュー）、`tsl`（表スライサー）、`slBan`（警告バナー）が移動対象から漏れていたため、`workspace-shell.js` の `TABLE_IDS` に追加し、Chromium E2Eで切替時の表示・復帰を検証した。

## 3. 表・分析ワークスペース

### 3.1 表コア

現在の実行本体は `index.html` 内の大きなインラインJavaScript。主な機能：

- 表の新規作成、タイトル編集、行・列の追加・削除・移動
- セル編集、コピー・貼り付け、元に戻す
- CSV/TSV等のファイル・貼り付け取込、区切り文字・文字コード・見出し行の判定
- 表の並べ替え、スライサー、一覧表示
- 関数・計算式、テンプレート、暗記、サブネット、シーケンス等の補助機能
- 音声入力
- 表・フロー等の他アプリからの受け取り
- 表の入出力・同期設定

主データは `localStorage: tp_tables_v1`、現在の表IDは `tp_cur`。この形式はアプリ全体の既存契約であり、音楽研究や新規モジュールの都合で直接変更しない。

### 3.2 内部ビュー

| ビュー | 主な機能 |
|---|---|
| 表 | セル編集と表操作 |
| 一覧 | 保存済み表の一覧 |
| 株価 | 日付・終値等の表データからチャートとテクニカル指標を計算 |
| 計算 | 株数・損益等の計算補助 |
| 集合 | 集合データ、共通部分、関係の確認 |
| グラフ | グラフ種類・分類・値・集計・比較・絞り込み |
| ダッシュ | 複数グラフカードと連動フィルター |
| フロー | テキストからフローチャートを生成 |
| 情報源 | ニュース媒体へのリンク、Google News検索、情報源リンク集 |

### 3.3 株価機能

現在の `index.html` には、主要銘柄の検索候補、Yahoo!ファイナンスへのリンク、Windows J-Quants CLI連携、CSV取込、内蔵履歴データの表示を行うJ-Quants関連パネルがある。内蔵データは履歴であり、リアルタイム株価ではない。株価ビュー自体は、表の「日付」「終値」等の列を検出して計算する。

Windows CLI接続先は `127.0.0.1:8765`。iPhoneからWindows上のlocalhostサービスへ直接接続できる前提にしない。

## 4. 外部データ取得・正規化

### 4.1 現実データ取得モーダル

`real-world-entry.js` は表・分析側に「現実データを取得する」入口を追加する。現行の取得種別：

- 株価：Stooq CSV取得、取得できない場合の中継経路
- ニュース：GDELT検索
- 気象：気象庁公開JSON
- 交通：公式運行情報の貼り付け・正規化

取得結果はプレビューを経て表へ追加する。公式データワークスペースの専用観測UIとは、取得対象・データ形式が重なる箇所があるため、「汎用取得入口」と「公式機関専用の詳細観測」を区別する。

### 4.2 公的データワークスペース

| モジュール | 取得・観測対象 |
|---|---|
| `gsi-official-adapter.js` / `gsi-observation-ui.js` | 国土地理院の標高等 |
| `jma-official-adapter.js` / `jma-observation-ui.js` | 気象庁の気象・地震等 |
| `estat-official-adapter.js` / `estat-observation-ui.js` | e-Stat統計 |
| `boj-official-adapter.js` / `boj-observation-ui.js` | 日本銀行統計 |
| `mof-official-adapter.js` / `mof-observation-ui.js` | 財務省の国債・金利等 |
| `fsa-official-adapter.js` / `fsa-observation-ui.js` | 金融庁の公表情報 |

`official-info.js` は情報源一覧と各モジュールの読込状態を表示する。取得結果は `official-data-adapter.js` と `official-data-store.js` を介して表へ保存される。現行の公式データ保存先は既存表の `tp_tables_v1` であり、音楽研究の専用保存領域とは異なる。

e-StatのアプリIDは `tp_estat_app_id_v1` に保存される。実際のAPI可用性、CORS、認証、外部サービスの稼働は環境依存であり、ソースがあることだけでは本番接続成功を意味しない。

## 5. ニュース

ニュースには役割の異なる2つの入口がある。

1. 表・分析内の「情報源」ビュー：ニュース媒体へのリンクとGoogle News検索。主に外部サイトを探す入口。
2. ニュースワークスペース：`news-lite.js` がCloudflare Worker経由でGDELTの記事情報を取得し、分野・重要度・地域を推定して保存・書き出す。

ニュース保存キーは `tpNewsLite.v2`。日次取得量・回数、取得間隔、Worker URLにも別キーがある。Worker側は `news-worker.js` と `wrangler.news.toml` が構成ファイル。Worker URLは端末側の設定が必要で、接続先が登録されていない状態では取得できない。

ニュース媒体リンク、GDELT取得・蓄積、公式機関の一次情報取得は同じ機能ではない。UI整理ではこの違いをラベルと配置で明示する。

## 6. 音楽プロンプト研究

音楽研究は表データと独立したワークスペース・保存領域を持つ。

| モジュール | 責務 |
|---|---|
| `music-prompt-research-model.js` | レコード・fact・質問・revision・保存Envelopeの生成 |
| `music-prompt-research-validator.js` | スキーマ、ID、参照、sourceSpan、候補、観察記録の検証 |
| `music-prompt-research-store.js` | 専用localStorageキーの読み書き、検証、JSON復元 |
| `music-prompt-research-analysis.js` | 候補作成、個別承認、設計反映、未確定事項の回答 |
| `music-prompt-research-ai.js` | 汎用HTTPS API / Cloudflare Workerとの通信・応答正規化 |
| `music-prompt-research-ai-ui.js` | AI接続設定、解析実行、候補の個別承認 |
| `music-prompt-research.js` | ライブラリ、原文登録、根拠レビュー、生成観察、比較、JSON入出力 |

専用保存キーは `tp_music_prompt_research_v1`。既存の `tp_tables_v1` には保存しない。研究データは原文とfingerprint、facts（explicit / interpretation / suggestion / unresolved）、design、unresolved、analysisRuns、analysisCandidates、generationObservationsを分離する。

AIが作成したfactをexplicitとして扱わない。AI候補は個別承認し、設計データへ反映する。楽器の明示的な存在とAIによる存在推定も区別する。音源・音イベントは `soundSources[]` に個別に保持し、「その他の音源」へまとめない。音源バイナリの保存や、URLだけで音声を取得できるという前提は置かない。

AI接続の実サービス利用には、HTTPS接続先、WorkerのAPP_TOKEN、プロバイダーAPIキー、CORS許可設定等が必要。現在の自動テストはモック接続を含むが、実サービスへの疎通は別途設定・確認が必要である。AIトークン入力はメモリ内だけで使用し、ワークスペースを離れる際に消去する。

## 7. 他アプリ・横断連携

- `hub-activity.js`：操作・意味イベントを記録。
- `hub-handoff.js` / `hub-ui.js`：flow-hubへの引き継ぎ。
- `transport-adapter.js` / `geo-observation.js` / `train-record-store.js` / `train-entry.js`：交通データの正規化・位置情報・表保存。
- `input-guide.js`：情報を表にするための手引き。
- `table-pad-transfer.js` / `receive.html`：voice-pad等からの転送データ受信。
- `index.html` 内の翻訳パネル：英語ニュースの翻訳支援、読み上げ、他の音声アプリへの受け渡し。

ヘッダーや固定ボタンが複数モジュールから追加される。iPhoneでの操作領域を圧迫しないよう、今後のUI整理では「常設ナビゲーション」「ワークスペース内操作」「必要時だけ開くモーダル」を区別する。

## 8. 保存領域と責任境界

| キー | 用途 | 現在の扱い |
|---|---|---|
| `tp_tables_v1` | 表・公式データ・交通記録等 | 既存表データの中心。形式変更禁止 |
| `tp_cur` | 現在選択中の表 | 表コア |
| `tp_music_prompt_research_v1` | 音楽研究Envelope | 専用Store・Validator |
| `tpNewsLite.v2` | ニュース取得結果 | ニュースモジュール |
| `tpNewsLite.workerUrl.v1` 等 | ニュース取得設定・日次量 | 端末設定 |
| `tp_estat_app_id_v1` | e-StatアプリID | e-Statアダプター |
| `table_pad_hub_activity_v1` | 操作・意味イベント | flow-hub連携 |
| `tp_sync_endpoint`, `tp_sync_token` | 既存の受信同期設定 | 既存互換。移行前に用途確認 |
| `tp_set_transfer` | 他アプリからの一時転送 | 受信後に消費 |

`tp_tables_v1` は公式データ・交通記録などからも利用される共有領域。専用機能を増やす場合、独自キーに分離するか、既存表へ追加するかを明示的に決める。

## 9. 現行の実行経路に接続されていないファイル

以下はGitHub上に存在するが、現行 `index.html` のscript読み込み、`sw.js` の注入、または動的ロードから利用経路を確認できなかったもの。削除対象と決めつけず、保留・再接続・統合の候補として扱う。

| ファイル | 現状の確認 | 整理時の扱い |
|---|---|---|
| `src/app.js` | 現行の `index.html` はインライン実装。scriptとして読み込まれていない | 旧分割版か、将来の移行元かを履歴確認 |
| `src/watchlist.js` | `index.html` にwatchlist用DOM・script読み込みが見当たらない | 現行株価パネルとの機能差を比較してから判断 |
| `styles/app.css` | `index.html` のlink読み込みを確認できない | インラインCSSとの重複・旧版の可能性 |
| `stock-api.css` | 読み込みを確認できない | 旧J-Quantsパネル用か確認 |
| `stock-api-worker.js` | オプションWorkerテンプレート。アプリ本体からの接続は確認できない | デプロイ用途があるか確認 |
| `news-compare.js` | script読み込みを確認できない。文字化けした表示文字列が含まれる | 復旧価値・履歴を確認。現行ニュース機能と重複評価 |
| `official-data-ui.js` | script読み込みを確認できない | 公式データ入口の現行UIと統合するか判断 |
| `music-prompt-research.css` | standalone CSSは空に近く、研究UI側がスタイルを動的注入 | 重複・不要キャッシュ候補。ただし削除は別判断 |

`table-pad-transfer.js` は `receive.html` のES moduleから読み込まれるため、未接続ファイルとは異なる。バックアップHTML、`.bak`、Worker設定ファイルも用途確認前に削除しない。

## 10. 機能重複・整理候補

### 株価

- 株価ビュー：任意の表をチャート・指標として分析。
- J-Quantsパネル：銘柄検索、CLI、CSV、内蔵履歴の入口。
- 現実データ取得：Stooq等からCSVを表へ取り込む入口。
- `src/watchlist.js`：別実装のウォッチリスト・CSVスクリーニングだが、現行画面への接続は未確認。

「銘柄の登録・監視」「価格データ取得」「表の株価分析」を別責務として定義し、重複する入口を一本化するか、用途の違いを明記する。

### ニュース

- 情報源ビュー：ニュースサイトを探す。
- ニュースワークスペース：GDELT取得・整理・保存。
- 現実データ取得：ニュース検索結果を表へ変換。
- 旧ニュース比較ファイル：現行接続未確認。

「読む」「取得・蓄積する」「表に変換する」を分け、同じ検索機能を複数箇所に増やさない。

### 公的データ

- 公式情報源一覧
- 機関別取得・観測パネル
- 汎用の現実データ取得モーダル
- 汎用の公的情報手入力UI（現行接続未確認）

公式データの取得、手入力観測、表への保存を明確に区別し、保存処理を共通化する。

### 常設UI

ヘッダー内の複数ボタン、flow-hubへの固定ボタン、翻訳ランチャー、現実データ取得、入力手引き、公式情報の固定ボタン等がある。すべてを常設するのではなく、主要作業の入口をワークスペース内に集約し、補助機能は必要時に表示する方向で検討する。ただし、操作習慣を壊す一括削除は行わない。

## 11. 推奨する整理順

1. **現行接続の固定**：script注入順、workspace移動対象、Service Workerキャッシュ、DOM所有者を一覧化する。
2. **データ契約の固定**：`tp_tables_v1`、音楽研究Envelope、ニュース保存、公式データ・交通データの保存先と責務を文書化する。
3. **入口の整理**：株価・ニュース・公的データの重複入口を、用途を残したまま統合する。
4. **未接続資産の判断**：旧watchlist、旧news compare、旧CSS、旧Worker等を「再接続」「統合」「保留」「削除候補」に分類する。
5. **UI整理**：常設ボタンと補助モーダルを整理し、iPhone幅・高さで操作性を検証する。
6. **検証追加**：各ワークスペース切替、表状態保持、保存領域分離、転送、PWA再読込、390px表示を自動テストへ追加する。

## 12. 変更しない制約

- `main` へ直接変更しない。PRのマージ・公開デプロイは明示承認なしに行わない。
- `tp_tables_v1` の既存形式を無断変更しない。
- 音楽研究の専用データを既存表へ混ぜない。
- 音源バイナリを研究JSONへ格納しない。
- APIキー、Worker秘密情報、同期トークンをGitへ追加しない。
- 未接続ファイルやバックアップを、調査だけで削除しない。
