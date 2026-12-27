# table-pad

table-padは、表を中心に、データの取り込み・整理・分析・可視化を行うブラウザーアプリです。株価、公開情報、ニュース、交通などの現実データを表へ変換する機能と、音楽制作プロンプトを根拠付きで研究する独立ワークスペースを持ちます。

## 現在の作業領域

- **表・分析**：表の作成・編集、CSV取込、関数、一覧、株価分析、計算、集合、グラフ、ダッシュボード、フロー、情報源。
- **公的データ**：国土地理院、気象庁、e-Stat、日本銀行、財務省、金融庁の公式情報を取得・観測し、表へ記録。
- **ニュース**：GDELTを使ったニュース取得、分野・重要度・地域の整理、保存・書き出し。
- **音楽研究**：プロンプト原文、根拠facts、設計データ、未確定事項、AI解析候補、生成結果の観察・比較、JSON入出力。

画面・モジュール・保存領域・外部連携の詳細は [table-pad機能棚卸し・整理方針](docs/table-pad-feature-inventory.md) を参照してください。

## 実行構造

- `index.html` が現在のアプリ本体です。表編集・各ビューの主要処理はインラインJavaScriptにあります。
- `sw.js` がService Workerとして、ワークスペースと追加モジュールをHTMLへ注入し、PWAキャッシュを管理します。
- `workspace-shell.js` が4つの作業領域を作成し、既存DOMをそれぞれの領域へ移動します。
- 音楽研究は専用モジュール群と専用保存キーを使い、既存表データとは分離します。
- `receive.html` と `table-pad-transfer.js` は、他アプリから渡された表データの受け取り口です。

## 保存領域

| データ | 保存先 |
|---|---|
| 表・グラフ等の元データ | `localStorage: tp_tables_v1` |
| 選択中の表 | `localStorage: tp_cur` |
| 音楽プロンプト研究 | `localStorage: tp_music_prompt_research_v1` |
| ニュース取得結果 | `localStorage: tpNewsLite.v2` と関連する日次・設定キー |
| flow-hub活動履歴 | `localStorage: table_pad_hub_activity_v1` |
| e-StatアプリID | `localStorage: tp_estat_app_id_v1` |

音楽研究データは `tp_tables_v1` に混在させません。音源バイナリも音楽研究JSONへ格納しません。表データまたは音楽研究データが破損・不正形式の場合は、元データを自動で空データへ置き換えず、保存を停止して警告・退避手段を表示します。同期トークン等の既存キーは互換性を含むため、移行前に利用箇所を確認してください。

## 起動・利用上の注意

- PWAとService WorkerはHTTPS配信時に利用できます。ローカルの `file://` ではService Workerは動きません。
- 株価のWindows CLI連携はWindows側のローカルサービスが必要です。iPhoneから `127.0.0.1:8765` のWindowsサービスへ直接接続することはできません。
- ニュース取得には専用Cloudflare Workerの設定が必要です。設定手順は [NEWS_WORKER_SETUP.md](NEWS_WORKER_SETUP.md) を参照してください。
- AI解析はHTTPSのAPIまたはWorkerを利用します。実際のプロバイダー接続には、接続先・認証・CORS・サーバー側APIキーの設定が必要です。ブラウザテストのモック成功は実サービス接続の成功を意味しません。
- APIキーやトークンをGitHubへコミットしないでください。

## 検証

音楽研究機能の自動検証は `.github/workflows/music-prompt-research-tests.yml` で実行します。JavaScript構文チェック、Node.jsテスト、ChromiumブラウザE2Eを含みます。

## 作業・変更の安全方針

- `main` と公開環境への反映は、明示的な承認なしに変更しません。
- `tp_tables_v1` の形式や既存表データを、音楽研究機能の都合で変更しません。
- 利用箇所が未確認の旧ファイル・バックアップ・Workerテンプレートは、棚卸しだけで削除しません。
