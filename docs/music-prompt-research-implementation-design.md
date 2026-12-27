# table-pad 音楽プロンプト研究機能 実装設計書

## 1. 文書の位置付け

本書は、`docs/music-prompt-research-design.md`（音楽プロンプト研究機能 設計仕様書 第2版）を実際の table-pad に組み込むための実装設計を定義する。

本書の対象は画面構成、モジュール境界、処理フロー、保存、AI接続境界、検証、既存ワークスペースとの統合である。アプリ本体の実装・既存ファイルの変更は本書の作成段階では行わない。

### 1.1 優先する契約

実装時は設計仕様書をデータ契約の基準とする。特に次を変更しない。

- 原文を完全保持し、解析・編集によって書き換えない。
- `explicit` / `interpretation` / `suggestion` / `unresolved` の4分類を維持する。
- 根拠台帳 `facts` と正規化設計 `design` を分離する。
- AI提案はユーザー承認まで `needs_review` とする。
- 楽器、楽器の役割、楽器間の関係、環境音、効果音、録音質感を別々に扱う。
- sectionDefinitions と occurrences を分離し、曲中の出現順・反復・変化を保持する。
- 作詞向け出力と作曲向け出力を分離する。
- 未確定値・未承認提案を確定値として music-suite に渡さない。
- 既存の `tp_tables_v1` を変更しない。

### 1.2 今回の実装設計上の追加判断

設計仕様書に明記された契約を保ったうえで、画面・処理を実装可能な単位に分割する。Suno等の生成結果を観察する機能は、AIによるプロンプト解析履歴とは別の「生成観察記録」として追加する。これは facts / design の分類を変えるものではなく、研究比較用の別データである。

---

## 2. 既存アプリ構造と統合方針

### 2.1 確認できた構造

専用ブランチのコミット済みファイルから、次を確認した。

- `index.html` が実際のアプリ本体であり、表編集・集計・グラフ等の主要ロジックはインラインJavaScriptにある。
- `src/app.js` を現在のランタイムとして前提にしない。
- `workspace-shell.js` はヘッダー直後にナビゲーションとワークスペース領域を生成し、既存DOM要素を各領域へ移動する構造である。
- `workspace-shell.js` の既存ワークスペースは `table`、`official`、`news` の3つ。
- `workspace-shell.js` は既知IDの要素を移動し、MutationObserverで後から追加された対象も回収する。
- `sw.js` はHTMLレスポンスへのスクリプト注入とキャッシュを担当する。
- `index.html` は manifest と Service Worker を使用するPWAである。
- 既存表データは `localStorage` の `tp_tables_v1`、選択中の表は `tp_cur` に保存される。

### 2.2 ローカル作業ツリーとの差異に関する注意

今回読み取れたのは、GitHub上の `docs/music-prompt-research-design` ブランチのコミット済みスナップショットである。ユーザーのローカルには `workspace-shell.js` と `sw.js` の未コミット変更があると引き継がれている。

コミット済みスナップショットでは、`index.html` 末尾に `workspace-shell.js` の script 要素を確認できず、取得した `sw.js` の注入リストにも同ファイルが含まれていない。この差異は、ローカルの未コミット変更で解決されている可能性がある。したがって、ここからローカルの実際の読み込み状態を断定しない。

**実装開始前の必須確認：** ローカルの `git status`、`git diff -- workspace-shell.js sw.js`、`workspace-shell.js` の読み込み元、Service Worker の注入順を読み取り専用で確認する。既存差分を置き換えたり、取り込んだり、破棄したりしない。

### 2.3 統合方式

第4ワークスペース `music` を追加する。

- 既存の表・分析、公的データ、ニュースの機能領域は変更しない。
- 音楽研究のUIは独立したルート要素 `tp-music-research-root` の内側に描画する。
- ワークスペース切替時に既存表のDOMや選択状態を再生成しない。
- 既存の flow-hub 連携ボタンを流用しない。
- 既存表のボタン列や画面内に音楽研究の操作を追加しない。
- 既存の表データ・同期データと音楽研究データを相互変換せず、明示的なJSON入出力だけを境界とする。

### 2.4 変更対象候補（実装段階）

| ファイル | 変更・追加の役割 |
|---|---|
| `workspace-shell.js` | 第4ワークスペース、ナビゲーション、ルート領域を追加 |
| `sw.js` | 新規スクリプト/CSSの注入とキャッシュ登録。既存注入順を保持 |
| `music-prompt-research.js` | 画面制御とイベント接続 |
| `music-prompt-research.css` | 音楽研究領域専用スタイル |
| `music-prompt-research-model.js` | レコード生成、更新、状態遷移 |
| `music-prompt-research-validator.js` | スキーマ・参照・sourceSpan検証 |
| `music-prompt-research-store.js` | 専用保存領域への読み書き、バックアップ |
| `music-prompt-research-ai.js` | AIアダプター境界、解析応答の正規化 |
| `music-prompt-research-export.js` | 作詞・作曲向けJSON生成とダウンロード |
| `tests/music-prompt-research-*.test.mjs` | モデル・検証・保存・出力の自動テスト |

上記は候補であり、既存ファイルの命名規則・読み込み方式・テスト環境をローカルで再確認してから確定する。最初から全ファイルを作るのではなく、責務ごとに必要なものだけを追加する。

---

## 3. 画面設計

## 3.1 ワークスペース入口

ナビゲーションに「音楽研究」を1項目追加する。幅の限られるスマートフォンでは、既存ナビゲーションの横スクロールや折り返しの挙動を確認し、既存3項目が押しにくくならないようにする。

音楽研究のルート要素はワークスペース内に一つだけ置き、内部画面の切替は音楽研究モジュール自身が管理する。

## 3.2 内部画面

内部画面は次の4領域とする。

### A. 研究ライブラリ

目的：研究レコードを見つけ、再開し、新規研究を開始する。

表示項目：

- 研究タイトル
- 原文の冒頭（短いプレビュー）
- 作成日・更新日
- 音楽タイプ（song / instrumental / 未判定）
- 最終解析状態
- 未確定項目数
- レビュー待ち提案数
- 比較観察記録数

操作：

- 新しい研究を作成
- 既存レコードを開く
- タイトル変更
- JSONから復元
- 選択レコードのJSON書き出し
- レコード削除（確認ダイアログ必須。削除前にJSONバックアップを推奨）

初期表示では巨大な全データを一覧に展開せず、一覧用メタ情報と短いプレビューだけを描画する。

### B. プロンプト分析

目的：原文を登録し、解析を実行する。

構成：

1. 研究タイトル
2. 原文入力欄
3. 原文文字数・保存状態
4. 解析対象の選択（新規解析 / 既存レコードの再解析）
5. 解析実行ボタン
6. 実行状態・エラー表示
7. 解析結果の要約（分類別件数、警告件数）

原文入力は登録後に読み取り専用とする。修正したい場合は原文を直接上書きせず、新しい研究レコードを作成する。貼り付け前の一時入力と保存済み原文を区別する。

### C. 分析レビュー

目的：AI結果を根拠付きで確認し、設計を承認・修正する。

表示領域：

- 基本情報：曲種、言語、テンポ、拍子、調性
- 時間軸：セクション定義と出現順、反復、変化
- 楽器：楽器ごとの存在、役割、時間変化
- 楽器間関係：支援、応答、追従、対照など
- 環境音・効果音
- 録音質感
- 歌詞設計またはインストゥルメンタル設計
- 未確定事項
- 根拠台帳

factsは分類フィルターで切り替えられるようにする。分類は色だけで区別せず、必ず文字ラベルを表示する。

各factには以下を表示する。

- 分類ラベル
- field / value
- confidence
- status
- 原文の根拠抜粋
- 原文位置
- 関連する設計項目
- 承認・却下・修正操作

原文の根拠箇所は、保存されたsourceSpanを使ってコードポイント単位で特定する。画面上のUTF-16位置へ変換する処理は表示層に閉じ込め、データ上のsourceSpanをUTF-16へ書き換えない。

「その他の楽器」や「その他の音」を一つのカードにまとめない。各楽器・各音源・各効果音を独立した項目として表示し、同じ楽器に複数の役割がある場合は役割を複数表示する。

### D. 比較・出力

目的：解析方式・生成サービスの観察結果を比較し、エンジン向けデータを出力する。

タブまたはサブ画面：

- 解析履歴
- 生成観察
- 比較ビュー
- 作詞エンジン出力
- 作曲エンジン出力
- 全研究レコードJSON

作曲出力では `complete` / `partial` / `blocked` を明示し、未確定根拠・未承認提案がある場合は件数とIDを表示する。出力前に検証結果を表示し、検証エラーがあるデータを正常な完成データとして出力しない。

## 3.3 モバイル表示

- 4内部画面は横4列にせず、タブまたは縦方向の切替とする。
- 研究一覧と詳細を同時に狭い2カラムへ押し込まない。
- 根拠カードは「分類・値・根拠・操作」の順で縦に配置する。
- 長い原文・JSONは折りたたみ表示とする。
- タップ対象は既存PWAの操作感に合わせて十分な高さを確保する。
- 入力欄はiOSの自動ズームを避けるため16px相当以上を基本とする。
- 固定フッターと既存の画面下部バーが重ならないことを確認する。

---

## 4. モジュール境界

### 4.1 UI層

担当：

- 画面描画
- 入力・選択操作
- 状態に応じた表示
- ユーザー操作をモデル層へ渡す

禁止事項：

- UIからlocalStorageを直接操作しない。
- UIからAI APIを直接呼び出さない。
- AI応答をinnerHTMLへ無加工で挿入しない。
- UI操作だけでfactの分類や承認状態を暗黙に変更しない。

外部文字列は原則textContentで表示する。HTMLを組み立てる場合は既存の安全なエスケープ方針を確認し、必ずエスケープする。

### 4.2 Model層

担当：

- 研究レコードの生成
- factsとdesignの更新
- 承認・却下・ユーザー修正
- unresolvedの回答・解決
- revisionの追加
- analysisRunの状態管理
- 生成観察記録の追加

モデル層はDOM、localStorage、fetchに依存しない純粋関数を中心とする。

### 4.3 Validator層

担当：

- schemaVersionと必須フィールド
- IDの一意性と名前空間
- factId / sectionDefinitionId / sectionOccurrenceId / instrumentIdの参照
- sourceSpanとsourceTextの一致
- factsのcategoryとstatusの整合
- designのfact参照整合
- unresolvedFactIdsとpendingSuggestionFactIdsの整合
- 出力契約の検証

検証エラーと警告を分ける。エラーは保存・出力を止める対象、警告はユーザー確認を促す対象とする。

### 4.4 Store層

担当：

- 専用キーからの読み込み
- 保存前検証
- JSONシリアライズ
- 容量超過・保存不可の捕捉
- バックアップ・復元
- 将来の保存方式変更を隠蔽するインターフェース

### 4.5 AI Adapter層

担当：

- provider固有の通信形式を隠す
- 原文と解析指示を送る
- 応答を受け取る
- JSONとして解析する
- 正規化処理へ渡す
- 実行情報・エラー情報を返す

AI Adapterは画面・保存処理を直接変更しない。

### 4.6 Export層

担当：

- 作詞向けの必要項目抽出
- 作曲向けの必要項目抽出
- 未確定・未承認情報の明示
- 出力前検証
- JSONファイル生成

Export層は元の研究レコードを変更しない。

---

## 5. AI解析処理フロー

## 5.1 基本処理

1. ユーザーが原文を入力する。
2. 原文を研究レコードとして保存する。
3. 原文ハッシュを計算する。
4. analysisRunを `running` で追加する。
5. AI Adapterへ原文・解析指示・schemaVersionを渡す。
6. AI応答を文字列として受け取る。
7. JSON構文を検証する。
8. 必須構造・許可値・配列型を検証する。
9. sourceSpanが原文に一致するか検証する。
10. fact参照と設計参照を検証する。
11. 検証に通った候補をレビュー待ちとして表示する。
12. ユーザーが確認した内容を研究レコードへ反映する。
13. analysisRunに完了状態・出力ハッシュ・factIdsを記録する。
14. revisionを追加して保存する。

AIの生応答を直接designへ代入しない。解析結果は候補オブジェクトとして隔離し、検証・レビュー後に適用する。

## 5.2 解析結果の受け入れ条件

- 原文にない情報をexplicitにしない。
- 原文のsourceSpanが特定できない主張をexplicitとして採用しない。
- sourceSpanが不正なら該当factを自動修復せず、検証エラーまたは未確定として扱う。
- 楽器・環境音・効果音・録音質感を分類して分離する。
- 楽器名が複数ある場合、個別レコードとして扱う。
- 役割が明示されない場合、勝手に主旋律・伴奏などへ確定しない。
- 曖昧な時間表現・反復対象・拍基準を推測で確定しない。
- 歌詞の有無とインストゥルメンタルを混同しない。
- 提案は `suggestion` かつ `needs_review` で登録する。
- AIが返した未知のfieldやenum値は破棄せず黙認するのではなく、検証エラーとして記録する。

## 5.3 再解析

再解析は既存facts/designを上書きしない。

- 新しいanalysisRunを追加する。
- 新しいfact IDを発行する。
- 既存factとの対応候補を提示する。
- ユーザーが採用・維持・却下を判断する。
- 既にユーザーが確定した値をAIの再解析結果で自動変更しない。
- 原文ハッシュが同じでも、モデル・テンプレート・解析日時の違いを保持する。
- 原文が異なる研究は別レコードとして扱う。

---

## 6. facts / design / statusの操作規則

### 6.1 4分類と承認状態

分類と承認状態は別の軸として表示・管理する。

| category | 初期status | ユーザー操作 |
|---|---|---|
| explicit | 原文根拠を検証後confirmed。要確認時はneeds_review | 根拠確認、修正、誤抽出の報告 |
| interpretation | needs_review | 承認、修正、却下 |
| suggestion | needs_review | 採用、修正して採用、却下 |
| unresolved | needs_review | 質問への回答、保留 |

explicitの内容自体をAIの提案に変更しない。解釈を修正する場合は元factを消さず、revisionと新しいfactで履歴を残す。

### 6.2 承認・却下

- 承認は対象factのstatusをconfirmedにし、ユーザー承認の記録をrevisionへ残す。
- 却下はstatusをrejectedにする。値を物理削除しない。
- 修正採用は元factを保持し、新しいfactを発行してdesignの参照を切り替える。
- suggestionを承認した事実が追跡できるようにする。
- unresolvedをユーザーが回答した場合、元の未確定factをconfirmedに変更せず、新しいresolved factを作成する。

### 6.3 designの更新

designの値は対応するfactIdを参照する。画面から値を直接変更する操作は、必ず新しいfactの作成または既存factの明示的な訂正として処理する。

楽器の存在は役割とは別に扱う。存在を示す `existenceFactId` は、仕様書の検証規則に従いexplicit根拠を参照する。役割の根拠は4分類すべてを許容する。

---

## 7. 未確定事項の質問・回答・再分析

## 7.1 質問表示

質問カードには以下を表示する。

- 質問文
- 関連する原文・sourceSpan（存在する場合）
- 現在の未確定値
- 選択肢（optionsがある場合）
- 自由入力欄（選択肢だけで表せない場合）
- 影響するdesignのtargetPath
- 回答・保留操作

質問をまとめて表示しても、回答は質問単位で保存する。

## 7.2 回答処理

1. ユーザー回答を取得する。
2. answer、answeredAt、answerSource=userを記録する。
3. resolvedFactId用の新しいfactを作成する。
4. 新しいfactのcategory/statusを仕様書の契約に沿って設定する。
5. 対象designのfactIdを新しいfactへ接続する。
6. impactsに記載された依存項目を再評価する。
7. validatorを実行する。
8. revisionを追加して保存する。

回答内容が曖昧、矛盾、選択肢外の場合は自動確定せず、再質問または自由記述の確認を行う。

## 7.3 再分析との関係

質問への回答だけで確定できる設計値は、AI再解析を必須にしない。回答により複数の設計項目が変化し、依存関係の再計算が必要な場合のみ、モデル層で再計算する。AIが必要な場合は別analysisRunを追加する。

---

## 8. 保存領域・データ形式

## 8.1 保存キー

設計仕様書のキーを維持する。

```text
tp_music_prompt_research_v1
```

既存の `tp_tables_v1`、`tp_cur`、同期用キー、構文履歴等を変更しない。音楽研究データを既存表の行・列へ格納しない。

## 8.2 保存形式

保存値はJSON文字列とし、トップレベルに形式識別子と複数レコードを保持する。

```json
{
  "storageVersion": 1,
  "updatedAt": "ISO-8601",
  "records": []
}
```

各recordは設計仕様書の `schemaVersion: music-prompt-research-v2` を持つ。保存形式のversionと研究レコードのschemaVersionは別の概念として管理する。

## 8.3 保存方式

初期実装は既存アプリの保存方式に合わせ、専用localStorageキーを使う。ただし同期的なlocalStorageに巨大な履歴・音源データを蓄積しない。

- 原文・facts・design・解析履歴・revision・生成観察記録をJSONとして保存する。
- 音源バイナリを保存しない。
- 保存前にシリアライズと検証を行う。
- setItem失敗時は画面に明示し、保存成功と表示しない。
- 保存失敗時に既存保存値を空データで上書きしない。
- 保存前の値を読み取り、差分・件数・サイズを確認できるようにする。
- 研究レコードの削除・全消去は明示的な確認を必須とする。
- JSONバックアップをいつでも取得できるようにする。

容量・保存速度が実データで問題になる場合は、次段階でIndexedDBへの移行を検討する。その場合もStoreインターフェースとデータ契約を維持し、既存表データの保存方式には触れない。

## 8.4 JSON復元

復元は既存データを即時上書きしない。

1. ファイルを読み込む。
2. JSON構文を検証する。
3. storageVersion / schemaVersionを検証する。
4. 全IDと参照関係を検証する。
5. sourceSpanを検証する。
6. 重複recordIdを検出する。
7. 追加・置換・中止をユーザーに選ばせる。
8. 置換前は既存データのバックアップを取得する。
9. 保存後に件数と結果を表示する。

未知の将来versionは、古い実装で無理に読み込んで再保存しない。

---

## 9. Suno等の比較研究

## 9.1 解析履歴と生成観察を分離

`analysisRuns` はGemini等のモデルがプロンプトをどう解釈したかを記録する。Suno等の生成サービスで得られた結果は、別の `generationObservations` として記録する。

観察記録の候補フィールド：

```json
{
  "observationId": "obs_...",
  "platform": "Suno",
  "observedAt": "ISO-8601",
  "promptText": "実際に投入したプロンプト",
  "visibleSettings": {},
  "visibleVersion": null,
  "resultDescription": "ユーザーが観察した結果",
  "userEvaluation": {},
  "audioAvailable": false,
  "notes": ""
}
```

この項目は研究レコードのfacts/designとは独立させる。生成サービスの内部仕様や非公開パラメータを推測して保存しない。

## 9.2 音源を必須にしない

- 音源ダウンロードができなくても研究を継続できる。
- 実際に投入したプロンプトを保持する。
- 画面上で確認できた設定・バージョンのみ記録する。
- 生成結果の印象、構成、楽器の聞こえ方、歌唱、展開などをユーザーが文章で記録できる。
- 音源ファイルやステムは必須項目にしない。
- 音源が後日利用可能になった場合も、別途追加できる拡張余地を残す。

## 9.3 比較単位

比較では、何を同じ条件にしたかを明示する。

- 同一原文・同一プロンプト
- 同一原文・異なる解析モデル
- 同一原文・異なるプロンプト表現
- 同一サービス・異なる設定
- 同一設計データ・異なる生成サービス

「同じプロンプト」と「同じ設計データから作った別プロンプト」を混同しない。比較画面では比較条件と差分を先に表示する。

---

## 10. music-suite向け出力

## 10.1 出力の種類

- 全研究レコード
- 選択研究レコード
- 作詞エンジン向け
- 作曲エンジン向け

## 10.2 出力前検証

- schemaVersion
- 必須フィールド
- fact参照
- section / occurrence / instrument参照
- sourceSpan
- 未確定根拠
- 未承認提案
- song / instrumentalの必須条件
- outputState

## 10.3 出力状態

- complete：出力対象の必須条件が満たされている。
- partial：未確定事項または未承認提案を識別可能な状態で含む。
- blocked：必須情報や参照整合性が不足し、安全に受け渡せない。

partialをcompleteとして扱わない。blockedの場合は、通常のエンジン投入用データとして出力せず、検証レポートと修正対象を表示する。

## 10.4 連携境界

music-suite側の実装仕様は未確定であるため、現段階ではファイル出力を第一段階とする。将来API連携を追加しても、Export層の出力契約を維持する。送信前にユーザー確認を挟み、送信先・schemaVersion・outputStateを表示する。

---

## 11. AIプロバイダー・エラー処理・セキュリティ

## 11.1 プロバイダー抽象化

`MusicPromptResearchAIAdapter` を共通境界とする。

```text
analyze({
  originalText,
  schemaVersion,
  promptTemplateVersion,
  context
}) -> {
  rawResponse,
  normalizedCandidate,
  providerMetadata,
  usageMetadata,
  error
}
```

プロバイダー名やモデル名は設定・実行結果から記録する。Suno内部の仕様を知っているかのような固定値を作らない。

## 11.2 APIキー・認証

- APIキーをindex.html、追加JS、CSS、Git履歴へ書かない。
- ブラウザから秘密鍵を直接送信する構成を標準にしない。
- Worker等のサーバ側中継を使う場合は、認証・CORS・レート制限・入力サイズ制限を確認する。
- 既存Workerを再利用できると決めつけない。
- 接続先、認証方式、ユーザー別キーの扱いは別途確認してから実装する。
- エラー画面に秘密情報や認証ヘッダーを表示しない。

## 11.3 エラー分類

| エラー | 処理 |
|---|---|
| オフライン・通信失敗 | 原文を保持し、再試行可能にする |
| 401 / 403 | 認証・権限エラーとして説明 |
| 429 | 待機・再試行案内。連続自動再試行しない |
| 5xx | 一時的なサービスエラーとして扱う |
| timeout | analysisRunをtimeoutとして終了し、原文を保持 |
| JSON parse error | 生応答を隔離し、候補へ適用しない |
| schema error | 不正箇所を示し、候補を適用しない |
| sourceSpan error | 該当factを承認対象にしない |
| storage quota | 保存失敗を明示し、既存値を保持 |
| export error | ファイル生成失敗を表示し、レコードを変更しない |

通信エラーと解析結果の検証エラーを区別する。

---

## 12. テスト設計

## 12.1 Model / Validator単体テスト

- 研究レコードの新規作成
- originalTextの不変性
- 4分類の許可値
- ID重複・名前空間衝突
- fact参照切れ
- sectionDefinition / occurrence参照切れ
- instrument参照切れ
- sourceSpanのUnicodeコードポイント検証
- 絵文字を含む原文（例：A😀B）
- 結合文字を含む原文
- 未承認suggestionがconfirmedにならないこと
- unresolvedが確定値として出力されないこと
- explicitな楽器存在と役割factの分離
- 複数楽器・複数役割の保持
- 歌詞あり／インストゥルメンタルの条件分岐
- unresolvedFactIds / pendingSuggestionFactIdsの完全性

## 12.2 Storeテスト

- 専用キーからの保存・復元
- `tp_tables_v1` が変更されないこと
- 壊れたJSONの扱い
- localStorage利用不可
- 容量超過
- 保存失敗時に既存データを保持すること
- JSONバックアップと復元
- 重複IDを含むファイルの拒否
- 未知schemaVersionの保護

## 12.3 AI Adapterテスト

- 正常なJSON応答
- Markdown fence付き応答
- 空応答
- 不正JSON
- 必須フィールド不足
- 未知enum
- sourceSpan不一致
- timeout
- 401 / 403 / 429 / 5xx
- 再解析で既存の確定factが上書きされないこと
- AI提案がneeds_reviewで登録されること

Markdown fenceを除去する場合も、単純な文字列置換で別の内容を誤って採用しないよう、応答形式を厳密に扱う。

## 12.4 UI / Browserテスト

- 第4ワークスペースの表示・切替
- 既存3ワークスペースの動作維持
- ワークスペース切替後の表データ保持
- モバイル幅での操作
- 原文保存・読み取り専用表示
- 4分類フィルター
- sourceSpanの根拠表示
- 提案の承認・却下
- unresolvedの回答
- 再解析履歴の表示
- 比較観察の追加・編集
- JSON出力・復元
- Service Worker更新後の新規ファイル読み込み
- オフライン時の既存レコード閲覧

## 12.5 回帰テスト

既存の表編集、CSV入出力、グラフ、ダッシュ、フロー、公的データ、ニュース、音声連携を壊していないことを確認する。既存テストの実行環境・コマンドを確認してから実施し、実行していないテストを成功扱いにしない。

---

## 13. 実装順序

実装は次の順で小さく進める。各段階で差分・テスト結果を確認してから次へ進む。

### Phase 0：実装直前の現状確認

- ローカルbranch / HEAD / status
- `workspace-shell.js` と `sw.js` の未コミット差分
- workspace-shellの読み込み経路と実行順
- Service Workerの注入・キャッシュ対象
- 既存のCSS・JS命名規則
- テスト実行方法

### Phase 1：データ基盤

- Model
- Validator
- Store
- JSONバックアップ・復元
- 単体テスト

画面やAI接続より先に、原文・根拠・設計の保存と検証を完成させる。

### Phase 2：第4ワークスペースとライブラリ

- workspace-shellへのmusic追加
- 独立ルート要素
- 音楽研究のCSS/JS読み込み
- ライブラリ一覧
- 新規研究・原文保存・再表示

この段階ではAI接続を行わず、サンプルレコードで動作確認する。

### Phase 3：レビュー画面

- facts表示
- sourceSpan表示
- design表示
- 承認・却下・修正
- unresolvedの質問・回答
- revision表示

### Phase 4：AI解析接続

- AI Adapter
- 認証・通信境界
- 応答検証
- analysisRuns
- 再解析・差分レビュー

接続先と認証方式が確認できるまではモックAdapterでテストする。

### Phase 5：比較・出力

- generationObservations
- 解析方式比較
- Suno等の手動観察記録
- 作詞向けJSON
- 作曲向けJSON
- outputState検証

### Phase 6：PWA・回帰確認

- Service Workerキャッシュ更新
- オフライン動作
- デスクトップ・スマートフォン
- 既存機能回帰
- データバックアップと復元

---

## 14. 実装開始の承認条件

次の条件を満たしてからアプリ本体へ変更を加える。

1. ローカルの未コミット差分を確認し、保持対象を明確にした。
2. workspace-shell.jsの実際の読み込み経路を特定した。
3. sw.jsの注入順・キャッシュ更新方針を確認した。
4. 研究レコードの保存・検証・出力テストを先に用意した。
5. AI接続先と認証方式を確認した。未確定ならモックで進める。
6. 変更対象ファイルを限定した。
7. 既存データ・既存ワークスペースを変更しないことを確認した。

この設計書の完成はアプリ実装の開始許可を意味しない。実装に進む際も専用ブランチで作業し、mainへのマージ・公開は別途明示的な指示があるまで行わない。

---

## 15. 現時点の未確定事項

以下は実装時に確認・決定する。推測で確定しない。

- ローカルのworkspace-shell.js / sw.jsの未コミット差分と実際の読み込み経路
- AI接続先、利用モデル、認証・Worker構成
- localStorageで扱う研究データの実容量とIndexedDB移行要否
- Suno等の観察時にユーザーが記録できる設定項目
- music-suite側で最終的に採用する作詞・作曲JSON契約
- 生成観察記録に画像や音源参照を将来追加するか

これらが未確定であっても、データモデル・UI・Validator・Storeの独立設計は先行できる。


---

## 16. 仕様整合性監査で確認した追加ルール・未決事項

元仕様書 `docs/music-prompt-research-design.md` 第2版と本書を照合した結果、実装前に曖昧さを残してはいけない点を記録する。以下はアプリ実装を開始する前にデータ契約へ反映する。

### 16.1 ユーザー回答から作るresolved factの出所

元仕様書では、未確定項目への回答時に `resolvedFactId` で「新しい確定根拠」を参照する。一方、factsの4分類は原文に対する `explicit` / `interpretation` / `suggestion` / `unresolved` として定義され、sourceSpanもoriginalText上の位置を指す。

そのため、ユーザーが質問に回答して得た値を、原文に書かれていた `explicit` と同じ意味で扱うと、原文証拠とユーザー回答の出所が混同される。

**実装前の推奨契約：**

- 4分類は増やさず維持する。
- factに出所を示す独立フィールド（例：`origin: "prompt" | "user_answer" | "ai_analysis"`）を追加する。
- `origin:"prompt"` のfactは、原文に対応するsourceSpan/sourceTextを必須とする。
- `origin:"user_answer"` のfactは、回答元の `unresolved.id` を参照する回答証跡を必須とし、originalText上のsourceSpanを捏造しない。
- ユーザー回答で確定したfactは、ユーザーが明示的に回答した内容として扱い、承認主体・日時・回答原文を保持する。
- `unresolved` カテゴリの元factと質問レコードは履歴として残し、resolvedFactIdで新しいfactへ接続する。

この追加フィールドは現行の `music-prompt-research-v2` の例に存在しないため、スキーマ互換性を確認してから確定する。実装開始前に元仕様書の改訂版へ反映すること。元仕様書を改訂せず、実装側だけで独自解釈しない。

### 16.2 生成観察記録の保存場所

本書9章で追加した `generationObservations` は、元仕様書の研究レコードv2に定義されたトップレベルフィールドではない。したがって、現行v2レコードへ無断で追加してはならない。

**推奨：** 生成観察記録は研究レコード本体から分離し、保存エンベロープ側に独立コレクションとして持つ。

```json
{
  "storageVersion": 1,
  "updatedAt": "ISO-8601",
  "records": [],
  "generationObservations": []
}
```

各観察記録は `recordId` で研究レコードを参照し、独立した `observationSchemaVersion` を持つ。Validatorは参照先recordの存在を確認する。研究レコード単体のJSON出力では、観察記録を混ぜず、必要な場合は「研究レコード＋観察記録」の明示的な研究パッケージ出力を用意する。

### 16.3 解析成功とユーザー承認を分離

`analysisRuns.status:"succeeded"` は、プロバイダー応答の取得と構文・スキーマ検証が成功したことを示す。候補内の全factがユーザー承認済みであることを意味しない。

- analysisRunの実行結果とfactごとのreview statusを独立させる。
- 解析が成功しても、`interpretation` / `suggestion` は `needs_review` のままにする。
- 検証エラーがある応答は成功として扱わず、失敗理由と隔離された診断情報を記録する。
- 候補をレビュー中のまま離れても、再表示できるよう候補の保存要否と保存先を明示する。候補保存を採用する場合は、確定済みfacts/designと混在しない領域に置く。

### 16.4 AI生応答の保存とプライバシー

AI Adapterの戻り値に `rawResponse` を含めることと、rawResponseを永続保存することは別である。

- 初期設定ではrawResponseを永続保存しない。
- デバッグ目的で保存する場合は、ユーザーが明示的に有効化できるようにし、保存先・保存期間・削除方法を表示する。
- APIキー、認証ヘッダー、個人情報等をログへ含めない。
- 通常のanalysisRunsには、モデル・テンプレート版・入出力ハッシュ・実行状態・factIds等の必要なメタデータを優先して保存する。

### 16.5 複数タブ・古い状態からの上書き防止

localStorageは同一オリジンの複数タブから同時に更新できる。単純な読み込み→変更→setItemでは、古いタブが新しい内容を上書きする可能性がある。

- 保存直前に現在の保存値と読み込み時のrevision/versionを照合する。
- 読み込み後に別タブで更新されていた場合は自動上書きせず、競合として通知する。
- 競合時は最新データの再読込とユーザー判断を促す。
- 可能ならstorageイベントで他タブの更新を検知する。ただしイベント検知だけを整合性保証にしない。
- 競合検知・復旧の単体テストを用意する。

localStorage自体に原子的なcompare-and-swapはないため、この方式は完全な同時書き込み制御ではない。複数タブ同時編集が実運用要件になる場合は、IndexedDB等のトランザクション可能な保存方式を検討する。

### 16.6 作曲出力のID集合は機械的に導出する

`unresolvedFactIds` と `pendingSuggestionFactIds` は画面側で手入力・固定配列管理しない。

- 作曲出力に含まれる設計パスとその根拠参照から対象factを収集する。
- `category:"unresolved"` かつ `status:"needs_review"` の根拠を `unresolvedFactIds` に含める。
- `category:"suggestion"` かつ `status:"needs_review"` の根拠を `pendingSuggestionFactIds` に含める。
- 作曲出力に影響しない歌詞固有の未確定factは含めない。
- 重複を除去し、参照先の存在・category・statusをValidatorで再確認する。
- 出力例の配列をそのまま本番ロジックへコピーしない。

### 16.7 sourceSpanのUI表示

sourceSpanはUnicodeコードポイント単位のまま保存・検証する。ブラウザ上の文字列範囲表示がUTF-16オフセットを必要とする場合は、表示直前に変換する専用関数を用意する。

- 保存値をUTF-16へ変換して書き戻さない。
- surrogate pairを途中で分割しない。
- 結合文字はコードポイント単位の仕様を維持する（見た目の書記素クラスタ単位へ勝手に変更しない）。
- 検証とUI表示の双方で、絵文字・結合文字のテストを行う。

### 16.8 実装着手前のデータ契約ゲート

次の項目は元仕様書の改訂または明示的な決定が必要であり、未解決のままAI解析やエンジン出力を実装しない。

1. user_answer由来factのoriginと4分類の関係。
2. generationObservationsをstorage envelope側に分離する契約。
3. analysisRun成功とfact承認状態の分離。
4. AI候補・rawResponseの永続保存方針。
5. 作曲出力のunresolved/suggestion ID集合の導出規則。
6. 複数タブ競合時の保存方針。

このゲートはアプリ本体の変更許可ではない。まず元仕様書と本実装設計書のデータ契約を揃え、その後にPhase 0のローカル現状確認へ進む。


## 17. 元仕様書第3版相当の契約反映（実装設計の整合更新）

元仕様書に第19章「データ契約の補足・確定規則」が追加されたため、本書の実装方針は次のように確定する。旧章の記述と本章が異なる場合は、元仕様書第19章および本章の新しい規則を優先する。

### 17.1 fact.originとanswerEvidence

- すべてのfactに `origin` を必須とする。
- 許可値は `prompt` / `ai_analysis` / `user_answer`。
- `category` と `origin` の組み合わせは元仕様書19.1の表に従い、Validatorで検証する。
- ユーザー回答から作る確定factは `category:"explicit", origin:"user_answer"` とし、`answerEvidence` に質問ID・回答文・回答日時・回答元を保持する。
- ユーザー回答由来factにoriginalText上のsourceSpanを付与しない。
- 元のunresolved factと質問を残し、resolvedFactIdで回答由来factへ接続する。

### 17.2 storage envelope

保存キー `tp_music_prompt_research_v1` の値は、次のstorage envelopeとする。

```json
{
  "storageVersion": 1,
  "updatedAt": "ISO-8601",
  "records": [],
  "generationObservations": [],
  "analysisCandidates": []
}
```

研究レコード本体は `schemaVersion:"music-prompt-research-v2"` を維持する。storageVersionとrecord schemaVersionを混同しない。生成観察と未採用AI候補はrecord本体へ混ぜない。

### 17.3 analysisCandidatesとanalysisRuns

- AI応答は自動的にrecordのfacts/designへ適用しない。
- 自動検証に成功した候補をstorage envelopeの `analysisCandidates` に隔離する。
- `analysisRuns.status` は解析・自動検証の結果、fact.statusはレビュー・承認状態を示す。
- `analysisRuns.factIds` はrecordへ適用済みのfactのみを参照する。
- rawResponseは初期設定では永続保存しない。

### 17.4 生成観察

Suno等の生成観察はstorage envelopeの `generationObservations` に保存し、独立したobservationSchemaVersionとrecordIdを持つ。研究レコード単体出力には含めず、研究パッケージ出力を別途用意する。

### 17.5 作曲出力のID集合

`unresolvedFactIds` と `pendingSuggestionFactIds` は、作曲出力対象のdesign pathから根拠factをたどって導出する。UIの固定配列や未確定キューのIDを使わず、fact.idを出力する。出力直前にcategory/statusと参照整合性を再検証する。

### 17.6 保存競合

localStorageの複数タブ同時編集に完全な排他保証はない。読み込み時のrevision/versionと保存直前の最新値を比較し、差異があれば自動上書きを止めて競合を表示する。storageイベントは通知に限り、排他保証とみなさない。

### 17.7 実装ゲートの更新

元仕様書19.9の契約を採用した後、実装開始前に以下を再確認する。

1. A・Bの全factにoriginが存在し、categoryとの組み合わせが許可される。
2. prompt由来factのsourceSpan/sourceTextが原文と一致する。
3. user_answer由来factがanswerEvidenceを持ち、originalText上のsourceSpanを持たない。
4. storage envelopeと研究レコード単体JSONの入出力が区別される。
5. analysisCandidatesが確定recordから隔離される。
6. 生成観察のrecordId参照が検証される。
7. 作曲出力の未確定・未承認ID集合がdesign参照から導出される。
8. 複数タブ競合で古い値を自動上書きしない。

この更新も実装開始許可ではない。ローカルの未コミット変更確認とPhase 0は別途実施する。


## 18. 音楽意味論監査を反映した実装規則

元仕様書第20章を実装上の正規ルールとして採用する。第16・17章の旧記述と矛盾する場合は、元仕様書第20章および本章を優先する。

### 18.1 状態モデル

- `unspecified` は設計フィールドの状態であり、fact categoryではない。原文に値がないだけでunresolved factや質問を生成しない。
- `unresolved` は具体的な曖昧さ・判断保留がある場合に限る。
- 原文が未確定を明示した場合は `category:"unresolved", origin:"prompt"` を許可し、sourceSpan/sourceTextを必須とする。AIが判定した場合は `origin:"ai_analysis"` とする。
- 作曲出力の未確定ID集合には、作曲に影響する実在のunresolved factだけを含める。unspecified状態をfact IDに擬装しない。

### 18.2 AI候補の適用境界

- AI解析前の研究レコード例は原文由来factのみで構成する。
- AI由来factを正規レコードへ適用する場合は、有効なanalysisRunId、採用証跡、revisionを必須とする。
- 未採用のinterpretation / suggestion / unresolved候補と候補design patchはstorage envelopeのanalysisCandidatesへ隔離する。
- candidateのfact IDと採用後の正規fact IDは別IDにする。
- analysisRuns.factIdsは正規レコードに適用済みのfactのみを参照する。
- AI解析の成功を候補の承認とみなさない。

### 18.3 楽器・音源・意味の分離

- 楽器の存在、音域、音色、奏法、音楽的役割を独立属性として保持する。
- 音域からbass roleを推定しない。楽器名からlead等のroleを推定しない。
- soundSourcesは環境音・効果音・楽器的な音・合図等を早期に固定分類しないための共通コレクションとする。sourceKindとmusicalRoleを分離する。
- genre、era/style influence、character/mood、narrative intent、emotional intentは別々に保持する。quiet等の性格語をvolumeへ自動変換しない。
- global emotional intentとsection-specific emotionArcを分離し、根拠のないセクション割当てを禁止する。

### 18.4 終止スコープ

最後の音の旋律的解決、和声的解決、カデンツ、曲全体の終結感を別の概念として保持する。「最後の音を解決させない」だけでは和声的・形式的な終止まで未解決と決めつけず、final-note-onlyの制約として保存する。lastBarは指定または実際に必要な場合だけ質問する。

### 18.5 実装ゲートへの追加検査

1. A/Bの正規レコードfactsにAI未承認候補が混在しない。
2. AI由来で適用済みのfactはanalysisRunIdと採用証跡を持つ。
3. prompt由来の明示的な未確定だけがunresolved/promptとして許可される。
4. unspecifiedフィールドから質問・factを自動生成しない。
5. 楽器属性とrolesが独立し、低音域をbass roleへ変換しない。
6. soundSourcesが環境音・効果音の二択に閉じていない。
7. ジャンル・時代様式・性格・物語性・感情意図を分離する。
8. 最後の音の解決指定を和声・カデンツ・全体終止へ拡張しない。
9. セクション名から典型的な役割や感情変化位置を補完しない。

この章も実装許可ではない。実装開始前には引き続きローカルのブランチ・HEAD・status確認とPhase 0の現状調査を行う。
