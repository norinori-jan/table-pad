# table-pad 音楽プロンプト研究機能 設計仕様書

## 1. 目的とスコープ

本書は、table-pad に将来追加する「音楽プロンプト研究機能」の実装前設計を定義する。

機能は、ユーザーが入力した自然言語の音楽制作プロンプトを、原文を保持したまま構造化し、将来の music-suite の作詞・作曲エンジンへ渡せる音楽設計データに整理する。

本書は設計資料であり、アプリ本体、画面、AI接続、保存処理の実装は行わない。

### 1.1 対象外

- 音源のアップロード
- ステム分離
- command-master の音源分析機能との連携
- 完成した楽曲の保存
- 音源の生成
- 既存のAI APIやWorkerの利用確定

### 1.2 既存コードとの境界

調査時点の実行時実装は `index.html` 内のインラインJavaScriptである。`src/app.js` は実行時に読み込まれておらず、両者は完全に同一ではない。

本機能は既存の表保存構造を変更せず、専用の保存キーとモジュールで分離する。具体的な実装方法は本書の方針に従う。

既存の未コミット変更である `sw.js` と `workspace-shell.js` は保持する。

---

## 2. 全体フロー

```text
ユーザー入力
  -> 原文を保存
  -> AIまたは将来の解析エンジンへ送信
  -> 4分類を含む構造化応答を受け取る
  -> スキーマ検証
  -> ユーザーが確認・修正
  -> 研究レコードを保存
  -> JSONとして出力
  -> 将来の作詞・作曲エンジンへ個別に渡す
```

原文は、AIによる解釈・提案・修正の結果と分離して保持する。原文の書き換えは禁止する。

---

## 3. データモデル

### 3.1 研究レコード

```json
{
  "schemaVersion": "music-prompt-research-v1",
  "id": "mpr_...",
  "createdAt": "ISO-8601",
  "updatedAt": "ISO-8601",
  "title": "研究名",
  "originalText": "ユーザーが入力した原文",
  "musicType": "song",
  "classification": {
    "explicit": [],
    "interpretation": [],
    "suggestion": [],
    "unresolved": []
  },
  "basicDesign": {
    "genre": null,
    "tempoBpm": null,
    "timeSignature": null,
    "tonality": null,
    "structure": [],
    "emotionArc": []
  },
  "instruments": [],
  "environmentSounds": [],
  "lyricsDesign": null,
  "compositionDesign": {},
  "revisions": []
}
```

`musicType` は次の2値のみを許可する。

- `song`：歌詞のある曲
- `instrumental`：インストゥルメンタル

### 3.2 情報項目の共通形

4分類の各項目は、次の共通形を持つ。

```json
{
  "id": "item_...",
  "category": "explicit",
  "field": "tempoBpm",
  "value": "68",
  "sourceText": "68 BPM",
  "confidence": "high",
  "status": "confirmed",
  "note": ""
}
```

項目のフィールド定義：

- `id`：項目ID
- `category`：`explicit` / `interpretation` / `suggestion` / `unresolved`
- `field`：設計データ上の項目名
- `value`：値
- `sourceText`：原文の根拠。AIの提案の場合は空文字を許可する
- `confidence`：`high` / `medium` / `low`
- `status`：`confirmed` / `needs_review` / `rejected`
- `note`：ユーザーまたはAIの補足

`category` と `status` は混同しない。例えば、原文に明示されていてもユーザーが修正を必要と判断した項目は `explicit` のまま `needs_review` にできる。

### 3.3 4分類

#### explicit：明示

原文に直接書かれている条件。

例：

- 「68 BPM」
- 「6/8拍子」
- 「男性リード」
- 「アコーディオン」

原文に存在しない調、コード、メロディを `explicit` に追加しない。

#### interpretation：解釈

原文の文意から読み取った内容。原文を直接引用していない場合でも、根拠となる原文を `sourceText` に保持する。

例：

- 「静かな船歌」から、穏やかな演奏強度を想定
- 「船の轟き」から、低音域の音響を想定

解釈は確定事項ではなく、ユーザー確認を前提とする。

#### suggestion：提案

AIが追加候補として提示した内容。原文にない内容を含む。

例：

- アコーディオンの装飾パターン候補
- イントロの時間長候補

提案は自動的に確定しない。ユーザーが承認した場合のみ `status: "confirmed"` にする。

#### unresolved：未確定

情報不足、曖昧さ、複数解釈が可能な内容。

例：

- 調性が指定されていない
- コード進行が指定されていない
- 「12小節目だけを繰り返す」のか「12小節全体を繰り返す」のか不明

`unresolved` は、推測で埋めず、確認事項として残す。

---

## 4. 音楽の基本設計

### 4.1 基本設計項目

```json
{
  "genre": {
    "value": "日本の静かな船歌",
    "category": "interpretation"
  },
  "tempoBpm": {
    "value": 68,
    "category": "explicit"
  },
  "timeSignature": {
    "value": "6/8",
    "category": "explicit"
  },
  "tonality": {
    "value": null,
    "category": "unresolved",
    "question": "調性を指定しますか？"
  },
  "structure": [],
  "emotionArc": []
}
```

各項目は、値だけでなく分類・根拠・確認状態を持つ。

### 4.2 構成

構成は区間の配列で表現する。

```json
{
  "id": "section_...",
  "name": "Verse",
  "label": "A",
  "startBar": 1,
  "endBar": null,
  "purpose": "静かな船の移動を描く",
  "category": "explicit"
}
```

原文に小節数がない場合、`endBar` は `null` とし、推測値を入れない。

### 4.3 感情変化

感情変化は時間軸上の区間として表現する。

```json
{
  "fromSection": "Verse",
  "toSection": "Chorus",
  "emotion": "静けさから高揚へ",
  "category": "interpretation",
  "status": "needs_review"
}
```

原文に感情変化の指定がない場合は、AIが提案として追加できるが、確定事項にはしない。

---

## 5. 楽器設計

### 5.1 楽器レコード

```json
{
  "id": "instrument_...",
  "name": "アコーディオン",
  "category": "explicit",
  "roles": [
    {
      "role": "主旋律",
      "startSection": "Verse",
      "endSection": "Outro",
      "method": "控えめな単音",
      "range": null,
      "volume": "quiet",
      "category": "interpretation",
      "status": "needs_review"
    },
    {
      "role": "和声",
      "startSection": "Chorus",
      "endSection": "Chorus",
      "method": "コード伴奏",
      "range": null,
      "volume": "medium",
      "category": "suggestion",
      "status": "needs_review"
    }
  ]
}
```

楽器名は自由文字列ではなく、原文の表記を保持した `name` と、将来の正規化用 `normalizedName` を分離できる形にする。

### 5.2 役割

1楽器に複数の役割を持たせられる。

標準的な役割名：

- `主旋律`
- `和声`
- `ベース`
- `リズム`
- `装飾`
- `反復音`
- `その他`

ただし、「その他」で楽器を一括処理しない。役割が不明な場合は、楽器ごとの `roles` に `unresolved` を残す。

### 5.3 必須フィールド

楽器ごとに次を管理する。

- 楽器名
- 役割
- 登場区間
- 演奏方法
- 音域
- 音量

原文にない値は `null` とする。推測値を確定事項として補わない。

### 5.4 登場区間

区間はセクション名または小節番号で表現する。

```json
{
  "start": { "section": "Intro" },
  "end": { "section": "Outro" }
}
```

小節指定がある場合は、`bar` を使用する。

---

## 6. 環境音・効果音

環境音と楽器を別配列で管理する。

```json
{
  "id": "environment_...",
  "name": "船の軋み",
  "type": "environment",
  "purpose": "船の移動感",
  "startSection": "Intro",
  "endSection": "Outro",
  "category": "explicit",
  "status": "confirmed"
}
```

`type` は次の値を使用する。

- `environment`：環境音
- `effect`：効果音

「船の軋み」「鐘」は楽器ではなく、環境音として独立管理する。

---

## 7. 歌詞あり／インストゥルメンタル

### 7.1 分岐

`musicType` により、作詞工程の有無を決定する。

- `song`：作詞エンジン向け出力を必須とする
- `instrumental`：作詞エンジン向け出力を作成しない

### 7.2 作詞エンジン向け出力

`lyricsDesign` は歌詞ありの場合のみ存在する。

```json
{
  "language": "日本語",
  "theme": "船の旅",
  "narrative": "静かな船歌",
  "vocalType": "男性リード",
  "chorusType": "男性ユニゾン",
  "sections": [
    {
      "section": "Verse",
      "lyricsRequirement": "船の旅を描く"
    }
  ],
  "category": "explicit"
}
```

作詞エンジンへ渡す際は、作曲情報を混ぜず、作詞に必要な項目だけを抽出する。

### 7.3 作曲エンジン向け出力

`compositionDesign` は、歌詞あり／インストゥルメンタルの両方に存在する。

```json
{
  "basicDesign": {},
  "instruments": [],
  "environmentSounds": [],
  "structure": []
}
```

作曲エンジンへ渡す際は、作詞情報を混ぜず、作曲に必要な項目だけを抽出する。

### 7.4 インストゥルメンタル

`lyricsDesign` は `null` または省略する。

作詞工程を必須にしない。作曲エンジン向け出力のみを生成する。

---

## 8. 未確定情報をAIが勝手に確定しない仕組み

### 8.1 原則

AIは、原文にない値を確定事項として返さない。

原文にない値は次のいずれかにする。

- `suggestion`：追加候補
- `unresolved`：確認事項

### 8.2 AI応答の必須制約

AI応答は、次を満たさなければ拒否する。

- `schemaVersion` が一致する
- `classification` が4分類を持つ
- `musicType` が `song` または `instrumental`
- `explicit` の項目が原文に根拠を持つ
- 原文にない調・コード・メロディを `explicit` にしない
- 未指定の値を推測値として確定しない
- `unresolved` に確認質問を持たせられる

### 8.3 確定の制御

`status` は以下の状態を持つ。

- `confirmed`：ユーザーが確認済み
- `needs_review`：確認待ち
- `rejected`：ユーザーが却下

AIの提案は、初期状態を必ず `needs_review` とする。ユーザーが承認するまで `confirmed` にしない。

### 8.4 原文根拠の検証

`explicit` と `interpretation` は、原文の抜粘または原文の位置情報を持つ。

原文に根拠が見つからない項目は、`explicit` として受け付けない。

---

## 9. 保存・編集・履歴・JSON出力

### 9.1 保存先

既存の `tp_tables_v1` を変更しない。

新しいキーを使用する。

```text
tp_music_prompt_research_v1
```

保存単位は研究レコード1件とする。複数の研究レコードを配列で保存する。

### 9.2 保存データ

```json
{
  "schemaVersion": "music-prompt-research-store-v1",
  "records": []
}
```

各レコードは、原文・分類・基本設計・楽器・環境音・作詞設計・作曲設計・履歴を持つ。

### 9.3 編集

ユーザーは次を編集できる。

- 原文：原文は変更せず、`originalText` を読み取り専用とする
- タイトル
- 4分類の値
- 基本設計
- 楽器と役割
- 環境音
- 確認状態
- 未確定事項への回答

原文を修正したい場合は、新しい研究レコードとして作成する。

### 9.4 履歴

履歴は `revisions` に保存する。

```json
{
  "revisionId": "rev_...",
  "at": "ISO-8601",
  "reason": "ユーザー修正",
  "before": {},
  "after": {},
  "source": "user"
}
```

履歴は、ユーザー修正と再解釈の両方を対象とする。

再解釈時は、元の解釈を上書きせず、新しい履歴を追加する。

### 9.5 JSON出力

研究レコードのJSON出力は、既存の表バックアップ `bIO` とは分離する。

出力は次の2種類を用意する。

- 全研究レコード
- 選択中の研究レコード

将来のmusic-suiteへ渡す出力は、保存レコード全体ではなく、次の2つを個別に抽出する。

- 作詞エンジン向け
- 作曲エンジン向け

### 9.6 復元

JSONの復元は、スキーマバージョンと必須フィールドを検証する。

不正なレコードは、既存の保存データへ混ぜさせない。

---

## 10. 将来のAI接続方式

### 10.1 接続方式の原則

現時点では、既存のAPIやWorkerを再利用できるとは決めない。

AI接続の要件は、次の独立したアダプターとして定義する。

```text
MusicPromptResearchAIAdapter
  -> analyze(prompt)
  -> validate(response)
  -> normalize(response)
```

接続方式は、実装時に次を確認して選択する。

- 既存APIの存在
- 認証方式
- CORS対応
- Workerの有無
- 応答形式
- タイムアウト
- レート制限
- キーの保存方法

### 10.2 未確認の既存API・Worker

table-pad に現在確認できる外部処理は、同期Worker、J-Quants、公的データ、ニュースWorkerである。

これらをAI接続として再利用できるとは判断しない。既存APIを利用する場合は、別途仕様確認が必要である。

### 10.3 推奨する境界

AI接続は、研究機能のUIや保存処理から分離する。

```text
研究UI
  -> AIアダプター
  -> HTTP/Worker/将来の専用API
```

AIアダプターは、レスポンスを必ずスキーマ検証し、失敗時はUIへ明示的なエラーを返す。

秘密情報をソースコードや設計書へ記載しない。

---

## 11. 検証用題材A：ハルシオン号の舟唄

### 11.1 入力

```text
ハルシオン号の舟唄
日本語の静かな明治時代風の船歌
6/8拍子、68 BPM、短調
男性リードと男性ユニゾン合唱
アコーディオン、低音フィドル、船の軋み、鐘などの環境音
歌詞とIntro、Verse、Chorus、Outroの指定がある。
```

### 11.2 同一データ形式への表現

```json
{
  "schemaVersion": "music-prompt-research-v1",
  "title": "ハルシオン号の舟唄",
  "originalText": "ハルシオン号の舟唄\n日本語の静かな明治時代風の船歌\n6/8拍子、68 BPM、短調\n男性リードと男性ユニゾン合唱\nアコーディオン、低音フィドル、船の軋み、鐘などの環境音\n歌詞とIntro、Verse、Chorus、Outroの指定がある。",
  "musicType": "song",
  "classification": {
    "explicit": [
      { "field": "timeSignature", "value": "6/8", "sourceText": "6/8拍子" },
      { "field": "tempoBpm", "value": 68, "sourceText": "68 BPM" },
      { "field": "tonality", "value": "短調", "sourceText": "短調" },
      { "field": "vocalType", "value": "男性リード", "sourceText": "男性リード" }
    ],
    "interpretation": [
      { "field": "genre", "value": "日本の静かな船歌", "sourceText": "日本語の静かな明治時代風の船歌" }
    ],
    "suggestion": [],
    "unresolved": []
  },
  "basicDesign": {
    "genre": "日本の静かな船歌",
    "tempoBpm": 68,
    "timeSignature": "6/8",
    "tonality": "短調",
    "structure": ["Intro", "Verse", "Chorus", "Outro"],
    "emotionArc": []
  },
  "instruments": [
    {
      "name": "アコーディオン",
      "roles": [
        {
          "role": "主旋律",
          "startSection": "Intro",
          "endSection": "Outro",
          "category": "suggestion",
          "status": "needs_review"
        }
      ]
    },
    {
      "name": "低音フィドル",
      "roles": [
        {
          "role": "ベース",
          "startSection": "Intro",
          "endSection": "Outro",
          "category": "suggestion",
          "status": "needs_review"
        }
      ]
    }
  ],
  "environmentSounds": [
    {
      "name": "船の軋み",
      "type": "environment",
      "category": "explicit",
      "status": "confirmed"
    },
    {
      "name": "鐘",
      "type": "effect",
      "category": "suggestion",
      "status": "needs_review"
    }
  ],
  "lyricsDesign": {
    "language": "日本語",
    "vocalType": "男性リード",
    "chorusType": "男性ユニゾン",
    "sections": ["Intro", "Verse", "Chorus", "Outro"]
  },
  "compositionDesign": {}
}
```

### 11.3 検証結果

- `song` として表現できる
- 作詞設計と作曲設計を分離できる
- 楽器ごとの役割を複数持てる
- 環境音を楽器から独立できる
- 原文にない役割や登場区間は `suggestion` または `unresolved` として扱える
- 「短調」は原文に明示されているため `explicit` とできる
- 具体的な調名やコード進行は原文にないため補わない

---

## 12. 検証用題材B：十二小節目

### 12.1 入力

```text
インストゥルメンタルの12小節ブルース
58 BPM
アップライトピアノ、ブラシスネア、ウォーキングベース、
ミュートトランペット
最後の音を解決させない
12小節目だけを繰り返すのか、12小節全体を繰り返すのかは未確定。
```

### 12.2 同一データ形式への表現

```json
{
  "schemaVersion": "music-prompt-research-v1",
  "title": "十二小節目",
  "originalText": "インストゥルメンタルの12小節ブルース\n58 BPM\nアップライトピアノ、ブラシスネア、ウォーキングベース、ミュートトランペット\n最後の音を解決させない\n12小節目だけを繰り返すのか、12小節全体を繰り返すのかは未確定。",
  "musicType": "instrumental",
  "classification": {
    "explicit": [
      { "field": "tempoBpm", "value": 58, "sourceText": "58 BPM" },
      { "field": "form", "value": "12小節ブルース", "sourceText": "12小節ブルース" },
      { "field": "ending", "value": "最後の音を解決させない", "sourceText": "最後の音を解決させない" }
    ],
    "interpretation": [],
    "suggestion": [],
    "unresolved": [
      {
        "field": "repeatTarget",
        "value": null,
        "question": "12小節目だけを繰り返しますか、それとも12小節全体を繰り返しますか？"
      },
      {
        "field": "tonality",
        "value": null,
        "question": "調性を指定しますか？"
      },
      {
        "field": "chordProgression",
        "value": null,
        "question": "コード進行を指定しますか？"
      }
    ]
  },
  "basicDesign": {
    "genre": "12小節ブルース",
    "tempoBpm": 58,
    "timeSignature": null,
    "tonality": null,
    "structure": [
      {
        "name": "12-bar blues",
        "startBar": 1,
        "endBar": 12,
        "category": "explicit"
      }
    ],
    "emotionArc": []
  },
  "instruments": [
    {
      "name": "アップライトピアノ",
      "roles": [
        {
          "role": "和声",
          "category": "suggestion",
          "status": "needs_review"
        }
      ]
    },
    {
      "name": "ブラシスネア",
      "roles": [
        {
          "role": "リズム",
          "category": "suggestion",
          "status": "needs_review"
        }
      ]
    },
    {
      "name": "ウォーキングベース",
      "roles": [
        {
          "role": "ベース",
          "category": "suggestion",
          "status": "needs_review"
        }
      ]
    },
    {
      "name": "ミュートトランペット",
      "roles": [
        {
          "role": "主旋律",
          "category": "suggestion",
          "status": "needs_review"
        }
      ]
    }
  ],
  "environmentSounds": [],
  "lyricsDesign": null,
  "compositionDesign": {}
}
```

### 12.3 検証結果

- `instrumental` として表現できる
- `lyricsDesign` を省略または `null` にできる
- 作詞工程を必須にしない
- 調性とコード進行を未確定のまま保持できる
- 「12小節目だけ／12小節全体」の曖昧さを `unresolved` にできる
- 「最後の音を解決させない」を明示事項として保持できる
- 楽器ごとの役割は、原文にないため提案として扱える

---

## 13. A・B共通形式の検証結論

AとBは、同じ研究レコードのスキーマで表現できる。

違いは次のフィールドで表現する。

- `musicType`
- `lyricsDesign`
- `basicDesign`
- `instruments`
- `environmentSounds`
- `classification`

共通データ形式を使うことで、次を実現できる。

- 歌詞ありとインストを同じ保存単位で管理
- 作詞・作曲出力を個別に抽出
- 未確定事項を確定事項と分離
- 楽器ごとの役割を複数保持
- 環境音を独立管理
- 原文を変更せずに再解釈

---

## 14. 既存コードへの影響

本機能は、既存の表保存構造を変更しない。

推奨する分離方法：

- `workspace-shell.js` に専用ワークスペースを追加
- 新しい研究モジュールを `sw.js` の注入とキャッシュ対象へ追加
- 新しい保存キーを使用
- `index.html` の既存インライン実装は変更しない
- `src/app.js` は実行時コードではないため、変更対象にしない

本設計書は、上記の実装を行う前提の設計資料である。
