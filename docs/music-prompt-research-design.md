# table-pad 音楽プロンプト研究機能 設計仕様書 第2版

## 1. 目的

本書は、table-pad に将来追加する「音楽プロンプト研究機能」の実装前設計を定義する。

機能は、自然言語の音楽制作プロンプトを、原文を保持したまま解析し、将来の music-suite の作詞・作曲エンジンが利用できる音楽設計データへ変換する。単なる要約ではなく、根拠、時間軸、楽器、和声、リズム、メロディ、歌詞、未確定事項を構造化する。

本書は設計資料であり、アプリ本体、画面、AI接続、保存処理の実装は行わない。

## 2. 設計原則

- 原文は完全保持し、書き換えない。
- 原文とAI解釈を分離する。
- `explicit`、`interpretation`、`suggestion`、`unresolved` の4分類を維持する。
- 明示された条件をAIの提案に変えない。
- 未指定の情報を既定値で確定しない。
- AI提案はユーザー承認まで `needs_review` とする。
- 一つの楽器に複数の役割を持たせる。
- 楽器、環境音、効果音、録音質感を混同しない。
- 歌詞ありとインストゥルメンタルを同じ研究レコードで扱うが、出力契約は分離する。
- 作詞エンジン向けと作曲エンジン向けの出力を分離する。
- 既存の `tp_tables_v1` は変更しない。
- まだ存在しない music-suite の仕様を確定済みとして扱わない。

## 3. 全体フロー

```text
ユーザー入力
  -> originalText と原文証跡を保存
  -> AI解析実行を記録
  -> 4分類の根拠台帳を受け取る
  -> 根拠IDを設計データへ接続
  -> スキーマ検証
  -> ユーザーが確認・修正
  -> 未確定情報を回答・解決
  -> 研究レコードを保存
  -> 作詞・作曲のエンジン出力を個別生成
```

## 4. 正規化されたデータモデル

### 4.1 研究レコード

```json
{
  "schemaVersion": "music-prompt-research-v2",
  "recordId": "mpr_...",
  "createdAt": "ISO-8601",
  "updatedAt": "ISO-8601",
  "title": "研究名",
  "originalText": "完全な原文",
  "originalTextHash": "sha256:...",
  "musicType": {
    "value": "song",
    "status": "confirmed",
    "factId": "fact_music_type"
  },
  "facts": [],
  "design": {
    "basic": {},
    "timeline": {},
    "theory": {},
    "instruments": [],
    "environmentSounds": [],
    "recordingTextures": [],
    "lyrics": null,
    "instrumental": null,
    "emotionArc": []
  },
  "unresolved": [],
  "analysisRuns": [],
  "revisions": []
}
```

`musicType.value` は `song` または `instrumental`。

### 4.2 根拠台帳 `facts`

`facts` は、原文条件、AI解釈、AI提案、未確定事項を保持する唯一の分類台帳である。`unresolved` は、`facts` の未確定項目を解決するためのキューであり、分類の情報源を重複して持たない。

```json
{
  "id": "fact_tempo",
  "category": "explicit",
  "field": "theory.tempoBpm",
  "value": 68,
  "sourceText": "68 BPM",
  "sourceSpan": {
    "start": 24,
    "end": 30
  },
  "confidence": "high",
  "status": "confirmed",
  "note": "",
  "analysisRunId": "analysis_..."
}
```

フィールド：

- `id`：根拠ID
- `category`：4分類のいずれか
- `field`：設計データ上の参照先
- `value`：抽出値
- `sourceText`：原文の抜粘
- `sourceSpan`：原文中の開始・終了位置
- `confidence`：`high` / `medium` / `low`
- `status`：`confirmed` / `needs_review` / `rejected`
- `note`：補足
- `analysisRunId`：解析実行ID

`sourceSpan` は、原文が変更されない前提で位置を保持する。開始位置は0始まり、終了位置は半開区間（`start` を含み `end` を含まない）とする。原文に根拠がない項目を `explicit` にしてはいけない。

### 4.3 設計データから根拠を参照

設計データは値を重複保存せず、根拠IDを参照する。

```json
{
  "tempoBpm": {
    "value": 68,
    "factId": "fact_tempo",
    "status": "confirmed"
  }
}
```

AI提案は、初期状態を `needs_review` とし、承認まで `confirmed` にしない。

### 4.4 4分類

#### explicit

原文に直接書かれている条件。

例：

- 「68 BPM」
- 「6/8拍子」
- 「船の軋み」
- 「鐘」

#### interpretation

原文の文意から読み取った内容。原文の根拠位置を持つ。

#### suggestion

AIが追加候補として提示した内容。原文にない値を含む。

#### unresolved

情報不足、曖昧さ、複数解釈が可能な内容。推測で埋めない。

## 5. 原文証跡と解析履歴

### 5.1 原文証跡

研究レコードには次を保持する。

- `originalText`：ユーザー入力の完全な原文
- `originalTextHash`：原文のハッシュ
- `sourceSpan`：各根拠の原文位置

原文は読み取り専用とする。修正したい場合は新しい研究レコードを作成する。

### 5.2 AI解析実行履歴

```json
{
  "analysisRunId": "analysis_...",
  "startedAt": "ISO-8601",
  "finishedAt": "ISO-8601",
  "adapter": "future-ai-adapter",
  "adapterVersion": "unconfirmed",
  "promptTemplateVersion": "music-analysis-v1",
  "schemaVersion": "music-prompt-research-v2",
  "inputHash": "sha256:...",
  "outputHash": "sha256:...",
  "status": "succeeded",
  "factIds": ["fact_tempo"]
}
```

解析実行履歴は、モデル名や接続先を確定できない場合でも、アダプター名、テンプレート版、スキーマ版、入出力ハッシュを記録できる。

## 6. 曲の時間軸

### 6.1 セクション定義と出現順を分離

セクション定義：

```json
{
  "sectionDefinitions": [
    {
      "id": "section_verse",
      "name": "Verse",
      "role": "verse",
      "purpose": "物語を進める",
      "category": "explicit"
    }
  ]
}
```

曲中の出現順：

```json
{
  "timeline": {
    "totalBars": null,
    "occurrences": [
      {
        "occurrenceId": "verse-1",
        "sectionDefinitionId": "section_verse",
        "start": { "bar": 5, "beat": 1 },
        "end": { "bar": 12, "beat": 4 },
        "repeatOf": null,
        "variation": "original",
        "changeFromOriginal": []
      }
    ]
  }
}
```

`start` / `end` は小節・拍を保持する。小節数が不明な場合は `null`。

### 6.2 反復対象と変化

```json
{
  "repeatPolicy": {
    "value": null,
    "status": "needs_review",
    "options": ["bar-12-only", "whole-12-bars"],
    "factId": "unresolved_repeat_target"
  },
  "occurrences": [
    {
      "occurrenceId": "blues-2",
      "sectionDefinitionId": "section_blues",
      "repeatOf": "blues-1",
      "variation": "variation",
      "changeFromOriginal": [
        {
          "field": "instruments.0.presence",
          "from": "medium",
          "to": "quiet",
          "factId": "fact_variation"
        }
      ]
    }
  ]
}
```

### 6.3 区間ごとの変化

各区間に、楽器、音量、密度、感情、メロディ、和声を記録する。

```json
{
  "occurrenceId": "chorus-1",
  "instruments": ["instrument_accordion"],
  "energy": {
    "volume": "medium",
    "density": "medium",
    "factId": "fact_chorus_energy"
  },
  "emotion": {
    "value": "静けさから高揚",
    "factId": "fact_chorus_emotion"
  },
  "melody": {
    "movement": "ascending",
    "factId": "fact_chorus_melody"
  },
  "harmony": {
    "change": "expanded",
    "factId": "fact_chorus_harmony"
  }
}
```

区間名だけでなく、曲中の出現順と変化を保持する。

## 7. 音楽理論と作曲設計

### 7.1 理論データ

```json
{
  "theory": {
    "tempoBpm": {
      "value": 58,
      "factId": "fact_tempo",
      "status": "confirmed"
    },
    "timeSignature": {
      "value": null,
      "factId": "unresolved_time_signature",
      "status": "needs_review"
    },
    "tonality": {
      "tonic": null,
      "mode": null,
      "factId": "unresolved_tonality",
      "status": "needs_review"
    },
    "harmony": {
      "chordProgression": {
        "value": [],
        "factId": "unresolved_chords",
        "status": "needs_review"
      }
    },
    "rhythm": {
      "groove": null,
      "swing": null,
      "accentPattern": null,
      "status": "needs_review"
    },
    "melody": {
      "mainInstrumentId": null,
      "motif": null,
      "range": null,
      "contour": null,
      "status": "needs_review"
    }
  }
}
```

調性は主音とモードを分離する。`短調`だけでは主音を確定しない。

### 7.2 コード進行

コード進行は、位置付きの配列で表現する。

```json
{
  "chordProgression": [
    {
      "start": { "bar": 1, "beat": 1 },
      "end": { "bar": 1, "beat": 4 },
      "chord": null,
      "factId": "unresolved_chord_bar_1",
      "status": "needs_review"
    }
  ]
}
```

コードが未指定の場合は空配列と未確定項目を残す。通常の12小節ブルースだからという理由だけで、拍子やコードを確定しない。

### 7.3 リズム・グルーヴ

```json
{
  "rhythm": {
    "groove": null,
    "subdivision": null,
    "swing": null,
    "accentPattern": [],
    "factId": "unresolved_rhythm",
    "status": "needs_review"
  }
}
```

### 7.4 メロディ・モチーフ

```json
{
  "melody": {
    "mainInstrumentId": null,
    "motif": null,
    "range": null,
    "contour": null,
    "phraseLengths": [],
    "factId": "unresolved_melody",
    "status": "needs_review"
  }
}
```

## 8. 楽器設計

### 8.1 楽器レコード

```json
{
  "id": "instrument_accordion",
  "name": "アコーディオン",
  "normalizedName": null,
  "roles": [
    {
      "role": "lead",
      "start": { "sectionOccurrenceId": "verse-1" },
      "end": { "sectionOccurrenceId": "outro-1" },
      "method": null,
      "range": null,
      "volume": null,
      "presence": null,
      "density": null,
      "factId": "unresolved_accordion_lead",
      "status": "needs_review"
    }
  ],
  "relationships": [],
  "recordingTexture": []
}
```

1楽器に複数の役割を持たせられる。

役割例：

- `lead`
- `harmony`
- `bass`
- `rhythm`
- `ornament`
- `countermelody`
- `pad`

「その他」で一括処理しない。役割が不明な場合は未確定項目を残す。

### 8.2 楽器間の関係

```json
{
  "fromInstrumentId": "instrument_accordion",
  "toInstrumentId": "instrument_fiddle",
  "relation": "supports",
  "sectionOccurrenceId": "chorus-1",
  "factId": "fact_relationship",
  "status": "confirmed"
}
```

関係：

- `supports`：主旋律を支える
- `follows`：追従する
- `answers`：応答する
- `supports_harmony`：和声を支える
- `supports_rhythm`：リズムを支える
- `contrasts`：対照する

### 8.3 音量・存在感・密度の時間変化

```json
{
  "instrumentId": "instrument_accordion",
  "timeline": [
    {
      "sectionOccurrenceId": "intro-1",
      "volume": "quiet",
      "presence": "subtle",
      "density": "sparse",
      "factId": "fact_accordion_intro",
      "status": "needs_review"
    }
  ]
}
```

## 9. 環境音、効果音、録音質感

### 9.1 環境音・効果音

```json
{
  "id": "sound_ship_creak",
  "name": "船の軋み",
  "type": "environment",
  "purpose": "船の移動感",
  "start": { "sectionOccurrenceId": "intro-1" },
  "end": { "sectionOccurrenceId": "outro-1" },
  "factId": "fact_ship_creak",
  "status": "confirmed"
}
```

`type` は `environment` または `effect`。

環境音と効果音は楽器配列とは別に管理する。

### 9.2 録音質感

録音質感は独立した配列で管理する。

```json
{
  "id": "texture_ship",
  "kind": "recording_texture",
  "distance": "distant",
  "room": "large_room",
  "wetDry": "wet",
  "noise": "low",
  "quality": "old_recording",
  "factId": "unresolved_texture",
  "status": "needs_review"
}
```

値：

- `distance`：近距離／遠距離
- `room`：部屋鳴り
- `wetDry`：ウェット／ドライ
- `noise`：ノイズ量
- `quality`：音響的な質感

## 10. 歌詞ありの設計

`musicType.value === "song"` の場合のみ `design.lyrics` を必須とする。

```json
{
  "language": "日本語",
  "theme": "船の旅",
  "narrator": "船乗り",
  "storyTimeline": [
    {
      "sectionOccurrenceId": "verse-1",
      "event": "出航",
      "factId": "fact_story_verse"
    }
  ],
  "phrases": [
    {
      "phraseId": "phrase_1",
      "sectionOccurrenceId": "verse-1",
      "text": null,
      "syllables": null,
      "accent": null,
      "melodyReference": null,
      "vocalMethod": null,
      "factId": "unresolved_lyrics_phrase"
    }
  ],
  "chorusRole": "物語の結論",
  "vocal": {
    "lead": "男性リード",
    "chorus": "男性ユニゾン",
    "method": null,
    "factId": "fact_vocal"
  }
}
```

歌詞設計は以下を保持する。

- 語り手
- 物語の時間軸
- 歌詞フレーズと区間の対応
- 音節・アクセント
- 歌唱方法
- メロディとの対応
- コーラスの役割

## 11. インストゥルメンタルの設計

`musicType.value === "instrumental"` の場合、`design.instrumental` を必須とする。

```json
{
  "mainMelodyInstrumentId": "instrument_trumpet",
  "motif": {
    "value": null,
    "factId": "unresolved_motif",
    "status": "needs_review"
  },
  "development": [],
  "solos": [],
  "ending": {
    "resolve": false,
    "lastBar": 12,
    "factId": "fact_ending",
    "status": "confirmed"
  }
}
```

インストゥルメンタルでは作詞工程を必須にしない。

## 12. 未確定情報の解決

### 12.1 未確定項目

```json
{
  "id": "unresolved_repeat",
  "targetPath": "design.timeline.repeatPolicy",
  "question": "12小節目だけを繰り返しますか、12小節全体を繰り返しますか？",
  "options": ["bar-12-only", "whole-12-bars"],
  "answer": null,
  "answeredAt": null,
  "answerSource": null,
  "resolvedFactId": null,
  "impacts": [
    {
      "targetPath": "design.timeline.occurrences",
      "effect": "反復対象に応じて出現順を生成"
    }
  ],
  "status": "needs_review"
}
```

### 12.2 解決後

```json
{
  "id": "unresolved_repeat",
  "answer": "whole-12-bars",
  "answeredAt": "ISO-8601",
  "answerSource": "user",
  "resolvedFactId": "fact_repeat_whole",
  "status": "resolved"
}
```

解決後は、根拠IDを設計データへ接続し、影響する項目を再計算する。

AI提案はユーザー承認まで未確定扱いとする。

## 13. エンジン出力契約

### 13.1 作詞エンジン向け

```json
{
  "schemaVersion": "music-suite-lyrics-v1",
  "recordId": "mpr_...",
  "musicType": "song",
  "language": "日本語",
  "theme": "船の旅",
  "narrator": "船乗り",
  "storyTimeline": [],
  "phrases": [],
  "vocal": {},
  "timelineReferences": []
}
```

作詞出力は作曲情報を混ぜず、作詞に必要な項目だけを抽出する。

### 13.2 作曲エンジン向け

```json
{
  "schemaVersion": "music-suite-composition-v1",
  "recordId": "mpr_...",
  "musicType": "instrumental",
  "theory": {
    "tempoBpm": 58,
    "timeSignature": null,
    "tonality": null,
    "chordProgression": [],
    "rhythm": {},
    "melody": {}
  },
  "timeline": {},
  "instruments": [],
  "environmentSounds": [],
  "recordingTextures": [],
  "instrumental": {},
  "unresolvedFactIds": [
    "unresolved_time_signature",
    "unresolved_tonality",
    "unresolved_chords"
  ]
}
```

未確定項目は、推測値で埋めず `unresolvedFactIds` に残す。

作曲エンジン出力は、将来のmusic-suite仕様を確定済みとして扱わない。スキーマ名は連携境界の候補であり、実装時に仕様確認する。

## 14. 保存・編集・履歴・JSON出力

### 14.1 保存

既存の `tp_tables_v1` を変更せず、専用キーを使用する。

```text
tp_music_prompt_research_v1
```

保存単位は研究レコード1件。複数レコードを配列で保存する。

### 14.2 編集

- 原文は読み取り専用
- タイトル、分類、設計、未確定回答を編集可能
- 原文を修正したい場合は新しいレコードを作成
- 設計データの値は根拠IDを参照

### 14.3 履歴

```json
{
  "revisionId": "rev_...",
  "at": "ISO-8601",
  "reason": "ユーザー修正",
  "source": "user",
  "analysisRunId": null,
  "before": {},
  "after": {},
  "changedPaths": ["design.theory.tempoBpm"]
}
```

再解釈時は元の解釈を上書きせず、新しい履歴と解析実行を追加する。

### 14.4 JSON出力

- 全研究レコード
- 選択中の研究レコード
- 作詞エンジン向け出力
- 作曲エンジン向け出力

復元時はスキーマバージョン、必須フィールド、根拠ID参照を検証する。

## 15. 将来のAI接続

現時点では既存APIやWorkerを再利用できるとは決めない。

```text
MusicPromptResearchAIAdapter
  -> analyze(originalText)
  -> validate(response)
  -> normalize(response)
```

実装時に、認証、CORS、Worker、タイムアウト、レート制限、キー保存、応答形式を確認する。

秘密情報をソースコードや設計書へ記載しない。

## 16. 検証題材A：ハルシオン号の舟唄

### 16.1 原文

```text
ハルシオン号の舟唄
日本語の静かな明治時代風の船歌
6/8拍子、68 BPM、短調
男性リードと男性ユニゾン合唱
アコーディオン、低音フィドル、船の軋み、鐘
物語性と静かな感情の変化
歌詞とIntro、Verse、Chorus、Outroの指定がある。
```

### 16.2 JSON例

```json
{
  "schemaVersion": "music-prompt-research-v2",
  "recordId": "mpr_harusion",
  "originalText": "ハルシオン号の舟唄\n日本語の静かな明治時代風の船歌\n6/8拍子、68 BPM、短調\n男性リードと男性ユニゾン合唱\nアコーディオン、低音フィドル、船の軋み、鐘\n物語性と静かな感情の変化\n歌詞とIntro、Verse、Chorus、Outroの指定がある。",
  "originalTextHash": "sha256:...",
  "musicType": {
    "value": "song",
    "factId": "fact_music_type",
    "status": "confirmed"
  },
  "facts": [
    {
      "id": "fact_time_signature",
      "category": "explicit",
      "field": "design.theory.timeSignature",
      "value": "6/8",
      "sourceText": "6/8拍子",
      "sourceSpan": { "start": 26, "end": 31 },
      "status": "confirmed"
    },
    {
      "id": "fact_tempo",
      "category": "explicit",
      "field": "design.theory.tempoBpm",
      "value": 68,
      "sourceText": "68 BPM",
      "sourceSpan": { "start": 32, "end": 38 },
      "status": "confirmed"
    },
    {
      "id": "fact_ship_creak",
      "category": "explicit",
      "field": "design.environmentSounds",
      "value": "船の軋み",
      "sourceText": "船の軋み",
      "sourceSpan": { "start": 72, "end": 76 },
      "status": "confirmed"
    },
    {
      "id": "fact_bell",
      "category": "explicit",
      "field": "design.environmentSounds",
      "value": "鐘",
      "sourceText": "鐘",
      "sourceSpan": { "start": 77, "end": 78 },
      "status": "confirmed"
    },
    {
      "id": "fact_music_type",
      "category": "explicit",
      "field": "musicType",
      "value": "song",
      "sourceText": "歌詞",
      "sourceSpan": { "start": 92, "end": 94 },
      "status": "confirmed"
    },
    {
      "id": "fact_genre",
      "category": "interpretation",
      "field": "design.basic.genre",
      "value": "日本の静かな船歌",
      "sourceText": "日本語の静かな明治時代風の船歌",
      "sourceSpan": { "start": 10, "end": 25 },
      "status": "needs_review"
    },
    {
      "id": "fact_minor",
      "category": "interpretation",
      "field": "design.theory.tonality.mode",
      "value": "minor",
      "sourceText": "短調",
      "sourceSpan": { "start": 39, "end": 41 },
      "status": "needs_review"
    },
    {
      "id": "fact_vocal",
      "category": "explicit",
      "field": "design.lyrics.vocal",
      "value": "男性リードと男性ユニゾン",
      "sourceText": "男性リードと男性ユニゾン合唱",
      "sourceSpan": { "start": 42, "end": 56 },
      "status": "confirmed"
    },
    {
      "id": "fact_emotion",
      "category": "interpretation",
      "field": "design.emotionArc",
      "value": "静けさ",
      "sourceText": "物語性と静かな感情の変化",
      "sourceSpan": { "start": 79, "end": 91 },
      "status": "needs_review"
    },
    {
      "id": "unresolved_accordion_lead",
      "category": "suggestion",
      "field": "design.instruments.instrument_accordion.roles.lead",
      "value": "主旋律",
      "sourceText": "",
      "status": "needs_review"
    },
    {
      "id": "unresolved_fiddle_bass",
      "category": "suggestion",
      "field": "design.instruments.instrument_fiddle.roles.bass",
      "value": "ベース",
      "sourceText": "",
      "status": "needs_review"
    },
    {
      "id": "unresolved_tonic",
      "category": "unresolved",
      "field": "design.theory.tonality.tonic",
      "value": null,
      "sourceText": "",
      "status": "needs_review"
    }
  ],
  "design": {
    "basic": {
      "genre": {
        "value": "日本の静かな船歌",
        "factId": "fact_genre",
        "status": "needs_review"
      }
    },
    "timeline": {
      "sectionDefinitions": [
        { "id": "section_intro", "name": "Intro" },
        { "id": "section_verse", "name": "Verse" },
        { "id": "section_chorus", "name": "Chorus" },
        { "id": "section_outro", "name": "Outro" }
      ],
      "occurrences": [
        {
          "occurrenceId": "intro-1",
          "sectionDefinitionId": "section_intro",
          "start": { "bar": null, "beat": null },
          "end": { "bar": null, "beat": null },
          "repeatOf": null,
          "variation": "original"
        },
        {
          "occurrenceId": "verse-1",
          "sectionDefinitionId": "section_verse",
          "start": { "bar": null, "beat": null },
          "end": { "bar": null, "beat": null },
          "repeatOf": null,
          "variation": "original"
        }
      ]
    },
    "theory": {
      "tempoBpm": { "value": 68, "factId": "fact_tempo", "status": "confirmed" },
      "timeSignature": { "value": "6/8", "factId": "fact_time_signature", "status": "confirmed" },
      "tonality": {
        "tonic": null,
        "mode": "minor",
        "factId": "fact_minor",
        "status": "needs_review"
      }
    },
    "instruments": [
      {
        "id": "instrument_accordion",
        "name": "アコーディオン",
        "roles": [
          {
            "role": "lead",
            "factId": "unresolved_accordion_lead",
            "status": "needs_review"
          }
        ],
        "relationships": []
      },
      {
        "id": "instrument_fiddle",
        "name": "低音フィドル",
        "roles": [
          {
            "role": "bass",
            "factId": "unresolved_fiddle_bass",
            "status": "needs_review"
          }
        ],
        "relationships": []
      }
    ],
    "environmentSounds": [
      {
        "id": "sound_ship_creak",
        "name": "船の軋み",
        "type": "environment",
        "factId": "fact_ship_creak",
        "status": "confirmed"
      },
      {
        "id": "sound_bell",
        "name": "鐘",
        "type": "effect",
        "factId": "fact_bell",
        "status": "confirmed"
      }
    ],
    "recordingTextures": [],
    "lyrics": {
      "language": "日本語",
      "narrator": "船乗り",
      "storyTimeline": [],
      "phrases": [],
      "vocal": {
        "lead": "男性リード",
        "chorus": "男性ユニゾン",
        "factId": "fact_vocal",
        "status": "confirmed"
      }
    },
    "instrumental": null,
    "emotionArc": [
      {
        "sectionOccurrenceId": "verse-1",
        "emotion": "静けさ",
        "factId": "fact_emotion",
        "status": "needs_review"
      }
    ]
  },
  "unresolved": [
    {
      "id": "unresolved_tonic",
      "factId": "unresolved_tonic",
      "targetPath": "design.theory.tonality.tonic",
      "question": "主音を指定しますか？",
      "options": [],
      "answer": null,
      "status": "needs_review"
    }
  ],
  "analysisRuns": [],
  "revisions": []
}
```

検証結果：

- 原文の条件を失わない
- 船の軋みと鐘を明示条件として保持
- 作詞・作曲の設計を分離
- 楽器役割は未確定として保持
- 主音は未確定
- 感情変化は区間単位で保持可能

## 17. 検証題材B：十二小節目

### 17.1 原文

```text
インストゥルメンタルの12小節ブルース
58 BPM
アップライトピアノ、ブラシドラム、ウッドベース、ミュートトランペット
最後の音を解決させない
12小節目だけを繰り返すのか、12小節全体を繰り返すのかは未確定。
```

### 17.2 JSON例

```json
{
  "schemaVersion": "music-prompt-research-v2",
  "recordId": "mpr_twelve",
  "originalText": "インストゥルメンタルの12小節ブルース\n58 BPM\nアップライトピアノ、ブラシドラム、ウッドベース、ミュートトランペット\n最後の音を解決させない\n12小節目だけを繰り返すのか、12小節全体を繰り返すのかは未確定。",
  "originalTextHash": "sha256:...",
  "musicType": {
    "value": "instrumental",
    "factId": "fact_music_type",
    "status": "confirmed"
  },
  "facts": [
    {
      "id": "fact_tempo",
      "category": "explicit",
      "field": "design.theory.tempoBpm",
      "value": 58,
      "sourceText": "58 BPM",
      "sourceSpan": { "start": 20, "end": 26 },
      "status": "confirmed"
    },
    {
      "id": "fact_ending",
      "category": "explicit",
      "field": "design.instrumental.ending.resolve",
      "value": false,
      "sourceText": "最後の音を解決させない",
      "sourceSpan": { "start": 62, "end": 73 },
      "status": "confirmed"
    },
    {
      "id": "fact_music_type",
      "category": "explicit",
      "field": "musicType",
      "value": "instrumental",
      "sourceText": "インストゥルメンタル",
      "sourceSpan": { "start": 0, "end": 10 },
      "status": "confirmed"
    },
    {
      "id": "fact_form",
      "category": "explicit",
      "field": "design.basic.form",
      "value": "12小節ブルース",
      "sourceText": "12小節ブルース",
      "sourceSpan": { "start": 11, "end": 19 },
      "status": "confirmed"
    },
    {
      "id": "unresolved_repeat",
      "category": "unresolved",
      "field": "design.timeline.repeatPolicy",
      "value": null,
      "sourceText": "12小節目だけを繰り返すのか、12小節全体を繰り返すのかは未確定。",
      "status": "needs_review"
    },
    {
      "id": "unresolved_time_signature",
      "category": "unresolved",
      "field": "design.theory.timeSignature",
      "value": null,
      "sourceText": "",
      "status": "needs_review"
    },
    {
      "id": "unresolved_tonality",
      "category": "unresolved",
      "field": "design.theory.tonality",
      "value": null,
      "sourceText": "",
      "status": "needs_review"
    },
    {
      "id": "unresolved_chords",
      "category": "unresolved",
      "field": "design.theory.harmony.chordProgression",
      "value": null,
      "sourceText": "",
      "status": "needs_review"
    },
    {
      "id": "unresolved_rhythm",
      "category": "unresolved",
      "field": "design.theory.rhythm",
      "value": null,
      "sourceText": "",
      "status": "needs_review"
    },
    {
      "id": "unresolved_melody",
      "category": "unresolved",
      "field": "design.theory.melody",
      "value": null,
      "sourceText": "",
      "status": "needs_review"
    },
    {
      "id": "unresolved_piano_harmony",
      "category": "suggestion",
      "field": "design.instruments.instrument_piano.roles.harmony",
      "value": "和声",
      "sourceText": "",
      "status": "needs_review"
    },
    {
      "id": "unresolved_drums_rhythm",
      "category": "suggestion",
      "field": "design.instruments.instrument_drums.roles.rhythm",
      "value": "リズム",
      "sourceText": "",
      "status": "needs_review"
    },
    {
      "id": "unresolved_bass",
      "category": "suggestion",
      "field": "design.instruments.instrument_bass.roles.bass",
      "value": "ベース",
      "sourceText": "",
      "status": "needs_review"
    },
    {
      "id": "unresolved_trumpet_lead",
      "category": "suggestion",
      "field": "design.instruments.instrument_trumpet.roles.lead",
      "value": "主旋律",
      "sourceText": "",
      "status": "needs_review"
    }
  ],
  "design": {
    "basic": {
      "form": {
        "value": "12小節ブルース",
        "factId": "fact_form",
        "status": "confirmed"
      }
    },
    "timeline": {
      "totalBars": 12,
      "sectionDefinitions": [
        {
          "id": "section_blues",
          "name": "12-bar blues",
          "factId": "fact_form",
          "status": "confirmed"
        }
      ],
      "occurrences": [
        {
          "occurrenceId": "blues-1",
          "sectionDefinitionId": "section_blues",
          "start": { "bar": 1, "beat": 1 },
          "end": { "bar": 12, "beat": 4 },
          "repeatOf": null,
          "variation": "original"
        }
      ],
      "repeatPolicy": {
        "value": null,
        "factId": "unresolved_repeat",
        "status": "needs_review",
        "options": ["bar-12-only", "whole-12-bars"]
      }
    },
    "theory": {
      "tempoBpm": {
        "value": 58,
        "factId": "fact_tempo",
        "status": "confirmed"
      },
      "timeSignature": {
        "value": null,
        "factId": "unresolved_time_signature",
        "status": "needs_review"
      },
      "tonality": {
        "tonic": null,
        "mode": null,
        "factId": "unresolved_tonality",
        "status": "needs_review"
      },
      "harmony": {
        "chordProgression": {
          "value": [],
          "factId": "unresolved_chords",
          "status": "needs_review"
        }
      },
      "rhythm": {
        "groove": null,
        "swing": null,
        "factId": "unresolved_rhythm",
        "status": "needs_review"
      },
      "melody": {
        "mainInstrumentId": "instrument_trumpet",
        "motif": null,
        "range": null,
        "factId": "unresolved_melody",
        "status": "needs_review"
      }
    },
    "instruments": [
      {
        "id": "instrument_piano",
        "name": "アップライトピアノ",
        "roles": [
          {
            "role": "harmony",
            "factId": "unresolved_piano_harmony",
            "status": "needs_review"
          }
        ],
        "relationships": []
      },
      {
        "id": "instrument_drums",
        "name": "ブラシドラム",
        "roles": [
          {
            "role": "rhythm",
            "factId": "unresolved_drums_rhythm",
            "status": "needs_review"
          }
        ],
        "relationships": []
      },
      {
        "id": "instrument_bass",
        "name": "ウッドベース",
        "roles": [
          {
            "role": "bass",
            "factId": "unresolved_bass",
            "status": "needs_review"
          }
        ],
        "relationships": []
      },
      {
        "id": "instrument_trumpet",
        "name": "ミュートトランペット",
        "roles": [
          {
            "role": "lead",
            "factId": "unresolved_trumpet_lead",
            "status": "needs_review"
          }
        ],
        "relationships": []
      }
    ],
    "environmentSounds": [],
    "recordingTextures": [],
    "lyrics": null,
    "instrumental": {
      "mainMelodyInstrumentId": null,
      "motif": null,
      "development": [],
      "solos": [],
      "ending": {
        "resolve": false,
        "lastBar": 12,
        "factId": "fact_ending",
        "status": "confirmed"
      }
    },
    "emotionArc": []
  },
  "unresolved": [
    {
      "id": "unresolved_repeat",
      "factId": "unresolved_repeat",
      "targetPath": "design.timeline.repeatPolicy",
      "question": "12小節目だけを繰り返しますか、12小節全体を繰り返しますか？",
      "options": ["bar-12-only", "whole-12-bars"],
      "answer": null,
      "answeredAt": null,
      "answerSource": null,
      "resolvedFactId": null,
      "impacts": [
        {
          "targetPath": "design.timeline.occurrences",
          "effect": "反復対象に応じて出現順を生成"
        }
      ],
      "status": "needs_review"
    },
    {
      "id": "unresolved_time_signature",
      "factId": "unresolved_time_signature",
      "targetPath": "design.theory.timeSignature",
      "question": "拍子を指定しますか？",
      "options": [],
      "answer": null,
      "status": "needs_review"
    },
    {
      "id": "unresolved_tonality",
      "factId": "unresolved_tonality",
      "targetPath": "design.theory.tonality",
      "question": "調性を指定しますか？",
      "options": [],
      "answer": null,
      "status": "needs_review"
    },
    {
      "id": "unresolved_chords",
      "factId": "unresolved_chords",
      "targetPath": "design.theory.harmony.chordProgression",
      "question": "コード進行を指定しますか？",
      "options": [],
      "answer": null,
      "status": "needs_review"
    }
  ],
  "analysisRuns": [],
  "revisions": []
}
```

検証結果：

- インストゥルメンタルとして表現
- 作詞工程を不要にする
- 調性、コード進行、拍子を未確定として保持
- 通常の12小節ブルースを理由に既定値を確定しない
- 反復対象を選択肢付きの未確定項目として保持
- 終止・未解決感を `resolve:false` として保持
- 楽器役割と楽器間関係を拡張可能な形で保持

## 18. 既存コードへの影響

本機能は既存の表保存構造を変更しない。

推奨する実装境界：

- `workspace-shell.js` に専用ワークスペースを追加
- 新しい研究モジュールを `sw.js` の注入・キャッシュ対象へ追加
- 新しい保存キーを使用
- `index.html` の既存インライン実装は変更しない
- `src/app.js` は実行時コードではないため変更対象にしない

本設計書は、上記の実装を行う前提の設計資料である。
