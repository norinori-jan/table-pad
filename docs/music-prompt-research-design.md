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
  "originalTextHash": "fnv1a32:...",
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
    "soundSources": [],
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

IDの名前空間は次のように分離する。

- `fact.id`：根拠台帳のID。`factId` が参照する。
- `unresolved.id`：質問・未確定項目のID。`unresolved.factId` が対応する根拠を参照する。
- `resolvedFactId`：未確定項目を解決した際に新しく発行する確定根拠のID。

同じ文字列を、根拠IDと未確定項目IDの両方に使用しない。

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

`sourceSpan` は、原文が変更されない前提で位置を保持する。開始位置は0始まり、終了位置は半開区間（`start` を含み `end` を含まない）とする。位置はUnicodeコードポイント単位で数える。

JavaScriptの `String.slice()` はUTF-16コード単位で位置を数えるため、`sourceSpan` の検証に直接使わない。検証は、まずUnicodeコードポイント配列へ変換してから半開区間を切り出す。

```text
codePoints = Array.from(originalText)
sourceText = codePoints.slice(start, end).join("")
```

例：`originalText = "A😀B"` の場合、コードポイント配列は `["A","😀","B"]` である。`sourceSpan {start:1,end:2}` は `😀` を指す。JavaScriptの `originalText.slice(1,2)` は、絵文字の上位サロゲートだけを返すため、この検証には使用しない。

実装言語間で位置が一致するよう、UTF-16コード単位ではなくUnicodeコードポイント単位で数える。結合文字を含む場合も、コードポイント単位の定義を維持する。

原文に根拠がない項目を `explicit` にしてはいけない。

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
  "inputHash": "fnv1a32:...",
  "outputHash": "fnv1a32:...",
  "status": "succeeded",
  "factIds": ["fact_tempo"]
}
```

解析実行履歴は、モデル名や接続先を確定できない場合でも、アダプター名、テンプレート版、スキーマ版、入出力ハッシュを記録できる。

### 5.3 解析実行履歴のバージョン契約

新規の解析実行履歴は `runSchemaVersion: "music-prompt-analysis-run-v1"` を持つ。既存の最小形式（`analysisRunId` と `status`）は後方互換のため読み込み可能とし、新形式の履歴だけを厳密検証する。

- `provider`：実際に選択したProvider。汎用接続では `configured_endpoint`。
- `modelId`：応答から取得できた場合のみ記録し、不明なら `null`。推測しない。
- `adapterId` / `adapterVersion`：接続アダプターと実装版。
- `promptTemplateVersion`：アプリ側が管理するテンプレート版。汎用接続など管理対象外の場合は `null`。
- `analysisSchemaVersion`：正規化候補のスキーマ版。
- `inputHash` / `outputHash`：入力原文と正規化候補のハッシュ。失敗時の `outputHash` は `null`。
- `status`：`running` / `received` / `failed` / `timed_out` / `cancelled`。完了状態には `finishedAt` を必須とする。
- `extensions`：Provider等の追加メタデータを名前空間別に格納する。各名前空間は `{ "schemaVersion": "...", "data": {} }` とし、共通の根拠分類・承認規則を上書きしない。

新形式の実行履歴を保存する際は、版情報・時刻・ハッシュ・拡張名前空間を検証する。旧形式は破壊的移行を避けるため引き続き受け入れる。Providerが返さないモデル名や、確認できない実行情報は作り出さない。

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
        "end": { "bar": 12, "beat": null },
        "repeatOf": null,
        "variation": "original",
        "changeFromOriginal": []
      }
    ]
  }
}
```

`start` / `end` は小節・拍を保持する。

- 小節番号は1から開始する。
- 拍番号は、該当する拍子の第1拍を1とする。
- 開始位置はその小節・拍を含む。
- 終了位置はその小節・拍を含まない。
- `beat: null` は拍番号を指定せず、小節単位の境界を表す。
- 開始位置で `beat: null` の場合は、その小節の先頭を指す。
- 終了位置で `beat: null` の場合は、その小節の終端を指す（半開区間では、その小節の直後を指す）。
- したがって、拍子未定でも `end: {bar:12, beat:null}` は「12小節目の終端」を表せる。
- 拍子が未確定なら、1小節の拍数を確定しない。
- BPMは「1拍が何秒か」を示す基準を保持する。
- 6/8拍子で四分音符基準か付点四分音符基準かが不明な場合、拍の基準を未確定にする。

小節数が不明な場合は `null`。拍子が未確定なら、`end.beat:4` のような暗黙の4拍子を設定しない。

### 6.2 反復対象と変化

```json
{
  "repeatPolicy": {
    "value": null,
    "status": "needs_review",
    "options": ["bar-12-only", "whole-12-bars"],
    "factId": "fact_unresolved_repeat_target"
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
      "beatUnit": null,
      "factId": "fact_tempo",
      "status": "confirmed",
      "beatUnitFactId": "fact_unresolved_beat_unit",
      "beatUnitStatus": "needs_review"
    },
    "timeSignature": {
      "value": null,
      "factId": "fact_unresolved_time_signature",
      "status": "needs_review"
    },
    "tonality": {
      "tonic": null,
      "mode": null,
      "factId": "fact_unresolved_tonality",
      "status": "needs_review"
    },
    "harmony": {
      "chordProgression": {
        "value": [],
        "factId": "fact_unresolved_chords",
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
      "factId": "fact_unresolved_chord_bar_1",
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
    "factId": "fact_unresolved_rhythm",
    "status": "needs_review"
  }
}
```

### 7.4 メロディ・モチーフ

```json
{
  "melody": {
    "motif": null,
    "range": null,
    "contour": null,
    "phraseLengths": [],
    "factId": "fact_unresolved_melody",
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
      "factId": "fact_unresolved_accordion_lead",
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

役割の根拠は、4分類のいずれでもよい。

- 原文に役割が明示されている場合は `explicit`
- 文意から役割を読み取った場合は `interpretation`
- AIが追加候補として提示した場合は `suggestion`
- 役割が不明な場合は `unresolved`

役割の `factId` は、分類と承認状態を含む根拠を参照する。`suggestion` はユーザー承認まで `needs_review` とし、承認後は `confirmed` にする。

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
  "factId": "fact_unresolved_texture",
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
  "narrator": null,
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
      "factId": "fact_unresolved_lyrics_phrase"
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
    "factId": "fact_unresolved_motif",
    "status": "needs_review"
  },
  "development": [],
  "solos": [],
  "ending": {
    "resolve": false,
    "lastBar": null,
    "factId": "fact_ending",
    "status": "confirmed",
    "lastBarFactId": "fact_unresolved_ending_bar",
    "lastBarStatus": "needs_review"
  }
}
```

インストゥルメンタルでは作詞工程を必須にしない。

## 12. 未確定情報の解決

### 12.1 未確定項目

```json
{
  "id": "question_repeat",
  "factId": "fact_unresolved_repeat",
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
  "id": "question_repeat",
  "factId": "fact_unresolved_repeat",
  "answer": "whole-12-bars",
  "answeredAt": "ISO-8601",
  "answerSource": "user",
  "resolvedFactId": "fact_resolved_repeat_whole",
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
  "narrator": null,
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
  "outputState": "partial",
  "theory": {
    "tempoBpm": {
      "value": 58,
      "beatUnit": null,
      "status": "partial"
    },
    "timeSignature": null,
    "tonality": null,
    "chordProgression": [],
    "rhythm": {},
    "melody": {}
  },
  "timeline": {},
  "instruments": [],
  "soundSources": [],
  "recordingTextures": [],
  "instrumental": {},
  "unresolvedFactIds": [
    "fact_unresolved_beat_unit",
    "fact_unresolved_time_signature",
    "fact_unresolved_tonality",
    "fact_unresolved_chords",
    "fact_unresolved_rhythm",
    "fact_unresolved_melody_characteristics",
    "fact_unresolved_main_melody_instrument",
    "fact_unresolved_repeat",
    "fact_unresolved_ending_bar"
  ],
  "pendingSuggestionFactIds": [
    "fact_suggested_piano_harmony",
    "fact_suggested_drums_rhythm",
    "fact_suggested_bass",
    "fact_suggested_trumpet_lead"
  ]
}
```

`unresolvedFactIds` は、作曲エンジン出力対象に影響する未確定根拠の `fact.id` を格納する。質問の `unresolved.id` は格納しない。

対象範囲は、作曲エンジン出力の各項目に対応する根拠である。少なくとも以下を欠落させない。

- BPMの拍基準
- 拍子
- 調性
- コード進行
- リズム・グルーヴ
- メロディの特徴
- 主旋律担当楽器
- 反復対象
- 終端位置

作曲出力に関係しない歌詞の未確定情報は含めない。未確定項目が出力対象に影響する場合は、`unresolvedFactIds` に必ず含める。

未承認のAI提案は、`pendingSuggestionFactIds` に根拠IDを格納する。

```json
{
  "outputState": "partial",
  "unresolvedFactIds": ["fact_unresolved_tonality"],
  "pendingSuggestionFactIds": ["fact_suggested_accordion_lead"]
}
```

`outputState` は `complete` / `partial` / `blocked` を取る。

- `complete`：確定済み情報だけで出力可能
- `partial`：未確定または未承認提案を含む
- `blocked`：必須情報が不足し、エンジンへ送れない

未確定項目や未承認のAI提案は、推測値で埋めず識別可能なまま出力する。作曲エンジンは、これらを確定値として補完してはいけない。

作曲エンジン出力は、将来のmusic-suite仕様を確定済みとして扱わない。スキーマ名は連携境界の候補であり、実装時に仕様確認する。

## 14. 保存・編集・履歴・JSON出力

### 14.1 保存

既存の `tp_tables_v1` を変更せず、専用キーを使用する。

```text
tp_music_prompt_research_v1
```

保存値は複数の研究レコードと、研究レコード本体とは別管理する研究補助データを含むstorage envelopeとする。研究レコード自体の `schemaVersion: music-prompt-research-v2` は維持し、storage envelopeの `storageVersion` と混同しない。

```json
{
  "storageVersion": 1,
  "updatedAt": "ISO-8601",
  "records": [],
  "generationObservations": [],
  "analysisCandidates": []
}
```

- `records`：研究レコード本体。各レコードは本書4章のv2契約に従う。
- `generationObservations`：Suno等の生成結果についてユーザーが観察した記録。各項目は `recordId` と独立した `observationSchemaVersion` を持つ。
- `analysisCandidates`：AI解析から得た検証済み候補。確定済み研究レコードへ適用する前の隔離領域とする。
- 研究レコード単体JSON出力は補助データを混在させない。必要な場合は、補助データを含む研究パッケージを別形式として明示する。

このキーの初期実装はlocalStorageを想定するが、複数タブ同時編集の完全な排他制御を保証するものではない。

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

### 14.5 検証規則

保存、復元、エンジン出力の前に、次を検証する。

- すべての `factId` が `facts[].id` に存在する。
- すべての `sectionDefinitionId` が `timeline.sectionDefinitions[].id` に存在する。
- すべての `sectionOccurrenceId` が `timeline.occurrences[].occurrenceId` に存在する。
- すべての `instrumentId` が `design.instruments[].id` に存在する。
- `unresolved.id` と `fact.id` は別の名前空間として、同じ文字列を使用しない。
- `unresolved.factId` が `facts[].id` に存在する。
- `resolvedFactId` が新しい確定根拠を参照し、解決前の未確定根拠を参照しない。
- 同じ設計値が複数箇所に存在する場合、値と `factId` が矛盾しない。
- `sourceSpan` の範囲が原文内であり、`Array.from(originalText).slice(start, end).join("")` が `sourceText` と一致する。
- `sourceSpan` はUnicodeコードポイント単位である。
- 未確定値が `confirmed` または確定値としてエンジン出力に入らない。
- 未承認のAI提案が `confirmed` または確定値としてエンジン出力に入らない。
- `unresolvedFactIds` が、作曲出力対象に影響する `category:"unresolved"` の `status:"needs_review"` 根拠を欠落させない。
- `pendingSuggestionFactIds` が、作曲出力対象に影響する `category:"suggestion"` の `status:"needs_review"` 根拠を欠落させない。
- `unresolvedFactIds` と `pendingSuggestionFactIds` に `unresolved.id` を格納しない。
- 役割の `factId` が `facts` の根拠を参照する。
- 役割の根拠分類と承認状態が整合する。
  - `explicit`：`confirmed` または `needs_review`
  - `interpretation`：`confirmed`、`needs_review` または `rejected`
  - `suggestion`：`confirmed`、`needs_review` または `rejected`
  - `unresolved`：`needs_review`
- `suggestion` の `confirmed` は、ユーザー承認済みであることを示す。
- `unresolved` の値が `confirmed` または確定値として出力されない。
- 楽器の存在を示す `existenceFactId` が `explicit` の根拠を参照する。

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
  "originalTextHash": "fnv1a32:...",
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
      "sourceSpan": {
        "start": 26,
        "end": 31
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_tempo",
      "category": "explicit",
      "field": "design.theory.tempoBpm",
      "value": 68,
      "sourceText": "68 BPM",
      "sourceSpan": {
        "start": 32,
        "end": 38
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_ship_creak",
      "category": "explicit",
      "field": "design.soundSources.sound_ship_creak",
      "value": "船の軋み",
      "sourceText": "船の軋み",
      "sourceSpan": {
        "start": 72,
        "end": 76
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_bell",
      "category": "explicit",
      "field": "design.soundSources.sound_bell",
      "value": "鐘",
      "sourceText": "鐘",
      "sourceSpan": {
        "start": 77,
        "end": 78
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_music_type",
      "category": "explicit",
      "field": "musicType",
      "value": "song",
      "sourceText": "歌詞",
      "sourceSpan": {
        "start": 92,
        "end": 94
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_genre",
      "category": "explicit",
      "field": "design.basic.genre",
      "value": "船歌",
      "sourceText": "船歌",
      "sourceSpan": {
        "start": 23,
        "end": 25
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_language",
      "category": "explicit",
      "field": "design.lyrics.language",
      "value": "日本語",
      "sourceText": "日本語",
      "sourceSpan": {
        "start": 10,
        "end": 13
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_section_intro",
      "category": "explicit",
      "field": "design.timeline.sectionDefinitions.section_intro",
      "value": "Intro",
      "sourceText": "Intro",
      "sourceSpan": {
        "start": 95,
        "end": 100
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_section_verse",
      "category": "explicit",
      "field": "design.timeline.sectionDefinitions.section_verse",
      "value": "Verse",
      "sourceText": "Verse",
      "sourceSpan": {
        "start": 101,
        "end": 106
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_section_chorus",
      "category": "explicit",
      "field": "design.timeline.sectionDefinitions.section_chorus",
      "value": "Chorus",
      "sourceText": "Chorus",
      "sourceSpan": {
        "start": 107,
        "end": 113
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_section_outro",
      "category": "explicit",
      "field": "design.timeline.sectionDefinitions.section_outro",
      "value": "Outro",
      "sourceText": "Outro",
      "sourceSpan": {
        "start": 114,
        "end": 119
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_mode",
      "category": "explicit",
      "field": "design.theory.tonality.mode",
      "value": "minor",
      "sourceText": "短調",
      "sourceSpan": {
        "start": 39,
        "end": 41
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_vocal",
      "category": "explicit",
      "field": "design.lyrics.vocal",
      "value": "男性リードと男性ユニゾン合唱",
      "sourceText": "男性リードと男性ユニゾン合唱",
      "sourceSpan": {
        "start": 42,
        "end": 56
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_emotional_intent",
      "category": "explicit",
      "field": "design.basic.emotionalIntent",
      "value": "静かな感情の変化",
      "sourceText": "静かな感情の変化",
      "sourceSpan": {
        "start": 83,
        "end": 91
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_accordion_exists",
      "category": "explicit",
      "field": "design.instruments.instrument_accordion",
      "value": "アコーディオン",
      "sourceText": "アコーディオン",
      "sourceSpan": {
        "start": 57,
        "end": 64
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_fiddle_exists",
      "category": "explicit",
      "field": "design.instruments.instrument_fiddle",
      "value": "低音フィドル",
      "sourceText": "低音フィドル",
      "sourceSpan": {
        "start": 65,
        "end": 71
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_fiddle_register",
      "category": "explicit",
      "field": "design.instruments.instrument_fiddle.attributes.register",
      "value": "low",
      "sourceText": "低音",
      "sourceSpan": {
        "start": 65,
        "end": 67
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_character_quiet",
      "category": "explicit",
      "field": "design.basic.character",
      "value": "静かな",
      "sourceText": "静かな",
      "sourceSpan": {
        "start": 14,
        "end": 17
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_era_influence",
      "category": "explicit",
      "field": "design.basic.styleInfluences",
      "value": "明治時代風",
      "sourceText": "明治時代風",
      "sourceSpan": {
        "start": 17,
        "end": 22
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_narrative_intent",
      "category": "explicit",
      "field": "design.basic.narrativeIntent",
      "value": "物語性",
      "sourceText": "物語性",
      "sourceSpan": {
        "start": 79,
        "end": 82
      },
      "status": "confirmed",
      "origin": "prompt"
    }
  ],
  "design": {
    "basic": {
      "genre": {
        "value": "船歌",
        "factId": "fact_genre",
        "status": "confirmed"
      },
      "styleInfluences": [
        {
          "value": "明治時代風",
          "factId": "fact_era_influence",
          "status": "confirmed"
        }
      ],
      "character": {
        "value": "静かな",
        "factId": "fact_character_quiet",
        "status": "confirmed"
      },
      "narrativeIntent": {
        "value": true,
        "factId": "fact_narrative_intent",
        "status": "confirmed"
      },
      "emotionalIntent": {
        "value": "静かな感情の変化",
        "factId": "fact_emotional_intent",
        "status": "confirmed"
      }
    },
    "timeline": {
      "sectionDefinitions": [
        {
          "id": "section_intro",
          "name": "Intro",
          "factId": "fact_section_intro",
          "status": "confirmed"
        },
        {
          "id": "section_verse",
          "name": "Verse",
          "factId": "fact_section_verse",
          "status": "confirmed"
        },
        {
          "id": "section_chorus",
          "name": "Chorus",
          "factId": "fact_section_chorus",
          "status": "confirmed"
        },
        {
          "id": "section_outro",
          "name": "Outro",
          "factId": "fact_section_outro",
          "status": "confirmed"
        }
      ],
      "occurrences": [
        {
          "occurrenceId": "intro-1",
          "sectionDefinitionId": "section_intro",
          "start": {
            "bar": null,
            "beat": null
          },
          "end": {
            "bar": null,
            "beat": null
          },
          "repeatOf": null,
          "variation": "original"
        },
        {
          "occurrenceId": "verse-1",
          "sectionDefinitionId": "section_verse",
          "start": {
            "bar": null,
            "beat": null
          },
          "end": {
            "bar": null,
            "beat": null
          },
          "repeatOf": null,
          "variation": "original"
        },
        {
          "occurrenceId": "chorus-1",
          "sectionDefinitionId": "section_chorus",
          "start": {
            "bar": null,
            "beat": null
          },
          "end": {
            "bar": null,
            "beat": null
          },
          "repeatOf": null,
          "variation": "original"
        },
        {
          "occurrenceId": "outro-1",
          "sectionDefinitionId": "section_outro",
          "start": {
            "bar": null,
            "beat": null
          },
          "end": {
            "bar": null,
            "beat": null
          },
          "repeatOf": null,
          "variation": "original"
        }
      ]
    },
    "theory": {
      "tempoBpm": {
        "value": 68,
        "beatUnit": {
          "value": null,
          "state": "unspecified"
        },
        "factId": "fact_tempo",
        "status": "confirmed"
      },
      "timeSignature": {
        "value": "6/8",
        "factId": "fact_time_signature",
        "status": "confirmed"
      },
      "tonality": {
        "tonic": {
          "value": null,
          "state": "unspecified"
        },
        "mode": {
          "value": "minor",
          "factId": "fact_mode",
          "status": "confirmed"
        }
      }
    },
    "instruments": [
      {
        "id": "instrument_accordion",
        "name": "アコーディオン",
        "existenceFactId": "fact_accordion_exists",
        "attributes": {},
        "roles": [],
        "relationships": []
      },
      {
        "id": "instrument_fiddle",
        "name": "低音フィドル",
        "existenceFactId": "fact_fiddle_exists",
        "attributes": {
          "register": {
            "value": "low",
            "factId": "fact_fiddle_register",
            "status": "confirmed"
          }
        },
        "roles": [],
        "relationships": []
      }
    ],
    "soundSources": [
      {
        "id": "sound_ship_creak",
        "name": "船の軋み",
        "sourceKind": {
          "value": null,
          "state": "unspecified"
        },
        "factId": "fact_ship_creak"
      },
      {
        "id": "sound_bell",
        "name": "鐘",
        "sourceKind": {
          "value": null,
          "state": "unspecified"
        },
        "factId": "fact_bell"
      }
    ],
    "recordingTextures": [],
    "lyrics": {
      "language": {
        "value": "日本語",
        "factId": "fact_language",
        "status": "confirmed"
      },
      "storyTimeline": [],
      "phrases": [],
      "vocal": {
        "value": "男性リードと男性ユニゾン合唱",
        "factId": "fact_vocal",
        "status": "confirmed"
      }
    },
    "instrumental": null,
    "emotionArc": []
  },
  "unresolved": [],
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
  "originalTextHash": "fnv1a32:...",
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
      "sourceSpan": {
        "start": 20,
        "end": 26
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_ending_final_note",
      "category": "explicit",
      "field": "design.instrumental.ending.finalNoteResolution",
      "value": "avoid_resolution",
      "sourceText": "最後の音を解決させない",
      "sourceSpan": {
        "start": 62,
        "end": 73
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_music_type",
      "category": "explicit",
      "field": "musicType",
      "value": "instrumental",
      "sourceText": "インストゥルメンタル",
      "sourceSpan": {
        "start": 0,
        "end": 10
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_form",
      "category": "explicit",
      "field": "design.basic.form",
      "value": "12小節ブルース",
      "sourceText": "12小節ブルース",
      "sourceSpan": {
        "start": 11,
        "end": 19
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_unresolved_repeat",
      "category": "unresolved",
      "field": "design.timeline.repeatPolicy",
      "value": null,
      "sourceText": "12小節目だけを繰り返すのか、12小節全体を繰り返すのかは未確定。",
      "sourceSpan": {
        "start": 74,
        "end": 107
      },
      "status": "needs_review",
      "origin": "prompt"
    },
    {
      "id": "fact_piano_exists",
      "category": "explicit",
      "field": "design.instruments.instrument_piano",
      "value": "アップライトピアノ",
      "sourceText": "アップライトピアノ",
      "sourceSpan": {
        "start": 27,
        "end": 36
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_drums_exists",
      "category": "explicit",
      "field": "design.instruments.instrument_drums",
      "value": "ブラシドラム",
      "sourceText": "ブラシドラム",
      "sourceSpan": {
        "start": 37,
        "end": 43
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_bass_exists",
      "category": "explicit",
      "field": "design.instruments.instrument_bass",
      "value": "ウッドベース",
      "sourceText": "ウッドベース",
      "sourceSpan": {
        "start": 44,
        "end": 50
      },
      "status": "confirmed",
      "origin": "prompt"
    },
    {
      "id": "fact_trumpet_exists",
      "category": "explicit",
      "field": "design.instruments.instrument_trumpet",
      "value": "ミュートトランペット",
      "sourceText": "ミュートトランペット",
      "sourceSpan": {
        "start": 51,
        "end": 61
      },
      "status": "confirmed",
      "origin": "prompt"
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
          "start": {
            "bar": 1,
            "beat": null
          },
          "end": {
            "bar": 12,
            "beat": null
          },
          "repeatOf": null,
          "variation": "original"
        }
      ],
      "repeatPolicy": {
        "value": null,
        "factId": "fact_unresolved_repeat",
        "status": "needs_review",
        "options": [
          "bar-12-only",
          "whole-12-bars"
        ]
      }
    },
    "theory": {
      "tempoBpm": {
        "value": 58,
        "beatUnit": {
          "value": null,
          "state": "unspecified"
        },
        "factId": "fact_tempo",
        "status": "confirmed"
      },
      "timeSignature": {
        "value": null,
        "state": "unspecified"
      },
      "tonality": {
        "tonic": {
          "value": null,
          "state": "unspecified"
        },
        "mode": {
          "value": null,
          "state": "unspecified"
        }
      },
      "harmony": {
        "chordProgression": {
          "value": [],
          "state": "unspecified"
        }
      },
      "rhythm": {
        "groove": {
          "value": null,
          "state": "unspecified"
        },
        "swing": {
          "value": null,
          "state": "unspecified"
        }
      },
      "melody": {
        "motif": {
          "value": null,
          "state": "unspecified"
        },
        "range": {
          "value": null,
          "state": "unspecified"
        },
        "contour": {
          "value": null,
          "state": "unspecified"
        }
      }
    },
    "instruments": [
      {
        "id": "instrument_piano",
        "name": "アップライトピアノ",
        "existenceFactId": "fact_piano_exists",
        "attributes": {},
        "roles": [],
        "relationships": []
      },
      {
        "id": "instrument_drums",
        "name": "ブラシドラム",
        "existenceFactId": "fact_drums_exists",
        "attributes": {},
        "roles": [],
        "relationships": []
      },
      {
        "id": "instrument_bass",
        "name": "ウッドベース",
        "existenceFactId": "fact_bass_exists",
        "attributes": {},
        "roles": [],
        "relationships": []
      },
      {
        "id": "instrument_trumpet",
        "name": "ミュートトランペット",
        "existenceFactId": "fact_trumpet_exists",
        "attributes": {},
        "roles": [],
        "relationships": []
      }
    ],
    "soundSources": [],
    "recordingTextures": [],
    "lyrics": null,
    "instrumental": {
      "mainMelodyInstrumentId": {
        "value": null,
        "state": "unspecified"
      },
      "motif": {
        "value": null,
        "state": "unspecified"
      },
      "development": [],
      "solos": [],
      "ending": {
        "finalNoteResolution": {
          "value": "avoid_resolution",
          "scope": "final_note_only",
          "factId": "fact_ending_final_note",
          "status": "confirmed"
        }
      }
    },
    "emotionArc": []
  },
  "unresolved": [
    {
      "id": "question_repeat",
      "factId": "fact_unresolved_repeat",
      "targetPath": "design.timeline.repeatPolicy",
      "question": "12小節目だけを繰り返しますか、12小節全体を繰り返しますか？",
      "options": [
        "bar-12-only",
        "whole-12-bars"
      ],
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


## 19. データ契約の補足・確定規則

本章は第2版の4分類・原文保持・未承認提案の保護を維持したまま、ユーザー回答、AI候補、生成観察、保存競合の出所と状態を明確にする。

### 19.1 factの出所 `origin`

`category` は情報の性質、`origin` はその情報がどこから生じたかを表す。両者を同じ意味で使用しない。

`origin` の許可値：

- `prompt`：ユーザーが最初に入力したoriginalTextに直接含まれる情報。
- `ai_analysis`：AIが抽出・解釈・提案・未確定判定として作成した情報。
- `user_answer`：質問に対してユーザーが後から回答した情報。

`origin` はすべてのfactで必須とする。

| category | origin | 意味・制約 |
|---|---|---|
| explicit | prompt | originalTextに直接明記されたユーザー指定。sourceSpan/sourceText必須 |
| explicit | user_answer | ユーザーが質問に明示回答した指定。answerEvidence必須。originalTextのsourceSpanは禁止 |
| interpretation | ai_analysis | 原文の意味に基づく解釈。根拠となる原文箇所があればsourceSpanを保持 |
| suggestion | ai_analysis | AIの追加提案。承認までneeds_review。原文に存在しない提案値をsourceTextとして偽装しない |
| unresolved | ai_analysis | AIが情報不足・曖昧さを判定した項目。曖昧さの根拠が原文にあればsourceSpanを保持 |

上記以外の組み合わせはValidatorで拒否する。特に、`origin:"user_answer"` のfactを `category:"interpretation"` や `suggestion` として登録しない。ユーザーが回答として明示した内容は `explicit` とし、originで原文指定と区別する。

factの共通フィールドは従来どおり維持する。追加フィールド：

```json
{
  "id": "fact_resolved_tempo",
  "category": "explicit",
  "origin": "user_answer",
  "field": "design.theory.tempoBpm.beatUnit",
  "value": "quarter_note",
  "sourceText": "",
  "confidence": "high",
  "status": "confirmed",
  "answerEvidence": {
    "unresolvedId": "question_beat_unit",
    "answeredAt": "ISO-8601",
    "answerSource": "user",
    "answerText": "四分音符を1拍として指定します"
  }
}
```

`answerEvidence.unresolvedId` は `unresolved[].id` を参照する。回答元の質問・回答文・日時を保持し、originalText上のsourceSpanを作らない。回答を反映した後も元のunresolved factと質問レコードを削除・上書きしない。質問側の `resolvedFactId` はこの新しいfactを参照する。

`origin:"prompt"` のfactはsourceSpan/sourceTextを必須とし、sourceSpan検証を行う。sourceSpanが存在しないfactは、原文にない情報をexplicitにしてはならない。AI由来factのsourceSpanは、AIが根拠とした原文箇所を示すものであり、AIが生成した値自体が原文に書かれていることを意味しない。

### 19.2 未確定回答の状態遷移

1. 初期状態では `category:"unresolved"` のfactと質問レコードを作成する。
2. ユーザー回答を受け取ったら、回答文・回答日時・回答元・質問IDを保存する。
3. 回答から `category:"explicit", origin:"user_answer", status:"confirmed"` の新しいfactを作成する。
4. 元のunresolved factは `category:"unresolved", status:"needs_review"` のまま保持する。
5. 質問レコードにanswer、answeredAt、answerSource、resolvedFactIdを記録し、statusをresolvedにする。
6. designの該当値を新しいresolved factへ接続する。
7. impactsに示された依存先を再検証し、revisionを追加する。

回答が曖昧・矛盾・選択肢外の場合はresolvedにせず、追加質問または保留とする。ユーザーが「提案として検討したい」と答えた場合は、明示的な確定回答とみなさず、別途suggestionとして扱う。

### 19.3 AI解析実行・候補・承認の分離

`analysisRuns.status` はAI処理・応答検証の状態を示し、factの承認状態を示さない。

- `succeeded`：応答を受信し、JSON構文・schema・参照・sourceSpan等の自動検証に成功した。
- `failed`：通信、応答形式、schema、参照、sourceSpan等の検証に失敗した。
- `timeout`：規定時間内に応答を得られなかった。
- `cancelled`：ユーザー操作等で処理を中断した。

factごとの `status` は別に管理する。AI解析がsucceededでも、`interpretation` と `suggestion` はユーザー確認まで `needs_review` とする。

AIの検証済み候補は `analysisCandidates` に隔離し、確定済みrecordのfacts/designへ自動マージしない。候補は `recordId` と `analysisRunId` を参照し、候補fact・候補design・検証結果・作成日時を持つ。ユーザーが採用した候補だけを新しいfact IDでrecordへ適用する。却下候補も履歴として残せるようにする。

`analysisRuns.factIds` はrecordへ適用済みのfactだけを参照する。未採用候補のIDはanalysisCandidate側で管理する。

### 19.4 AI生応答

AI Adapterが実行中に受け取るrawResponseは、解析・検証のための一時データである。初期仕様では永続保存しない。analysisRunsにはprovider/model識別子（取得可能な範囲）、template/schema version、input/output hash、状態、日時、適用済みfactIds等のメタデータを保存する。認証情報、APIキー、Authorizationヘッダーは一切保存しない。

デバッグ目的でrawResponse保存を将来追加する場合は、明示的なオプトイン、保存期間、保存先、削除方法、機微情報のマスキングを別途設計する。

### 19.5 生成観察記録

Suno等の生成結果に関する観察は研究レコードのfacts/design/analysisRunsに混在させず、storage envelopeの `generationObservations` に保存する。観察記録は独立した `observationSchemaVersion`、一意な `observationId`、参照先 `recordId`、platform、observedAt、実際に投入したpromptText、画面上で確認できた設定、ユーザーによる結果説明・評価を持つ。

音源ファイルの存在は必須にしない。サービスの非公開内部仕様を推測して記録しない。研究レコード単体の出力には自動混入させず、必要なら観察記録を含む研究パッケージを明示的に出力する。

### 19.6 作曲出力に含める未確定・提案ID

`unresolvedFactIds` と `pendingSuggestionFactIds` は固定配列や画面状態から作らず、作曲出力対象のdesign pathから参照されるfactをたどって導出する。

- 作曲出力に影響する `category:"unresolved", status:"needs_review"` を `unresolvedFactIds` に含める。
- 作曲出力に影響する `category:"suggestion", status:"needs_review"` を `pendingSuggestionFactIds` に含める。
- `unresolved.id` は含めず、必ず `fact.id` を格納する。
- 作詞固有など作曲出力に影響しないfactは含めない。
- 出力直前に参照先の存在・category・statusを再検証する。
- 未確定・未承認の値を確定値に置き換えない。

### 19.7 複数タブでの保存競合

localStorageは複数タブ間で原子的なcompare-and-swapを提供しない。初期実装では完全な同時編集保証を謳わず、次の保護を行う。

- 読み込み時の保存version/revisionを保持する。
- 保存直前に最新保存値を再読込し、読み込み時から変化していれば自動上書きしない。
- 競合を表示し、最新データの再読込またはユーザーによる内容確認を促す。
- storageイベントは更新通知として使えるが、排他制御の保証として扱わない。
- 競合検知・古いタブからの上書き防止をテストする。

複数タブ同時編集を強く保証する必要が生じた場合は、IndexedDB等のトランザクションを利用できる保存方式を検討する。

### 19.8 sourceSpanのUI表示

sourceSpanは保存・検証ともUnicodeコードポイント単位とする。DOMの文字列範囲表示がUTF-16オフセットを要求する場合は、表示専用変換関数で変換し、変換後の値をデータへ書き戻さない。surrogate pairを分割しない。結合文字は書記素クラスタへ再定義せず、コードポイント単位の契約を維持する。

### 19.9 スキーマ変更と互換性

本仕様書は実装前の設計資料であり、現時点でv2レコードは本番保存されていない前提とする。今回追加した `origin`、`answerEvidence`、storage envelope、analysisCandidatesは実装開始前に採用する契約である。将来v2形式を実データとして配布・保存した後に互換性を壊す変更を行う場合は、schemaVersionを更新し、明示的なmigrationとバックアップを用意する。


## 20. 音楽意味論の監査規則とサンプル補正

第16章・第17章のJSON例は、AI解析前の「原文から確認できる情報を正規化した研究レコード」として改訂した。AIが作る解釈・提案・未確定候補を、解析実行履歴なしに正規レコードへ先行適用しない。

### 20.1 未指定と未確定を区別する

- **未指定（unspecified）**：原文に値がなく、矛盾や曖昧さも明示されていない。質問やunresolved factを自動生成しない。設計値の状態として `state:"unspecified"` を使う。
- **未確定（unresolved）**：原文に複数候補・判断保留・明示的な未確定がある、またはAI解析が具体的な曖昧さを検出した。4分類の `unresolved` factと質問キューを作る。
- `unresolved` のoriginは通常 `ai_analysis` だが、原文自体が未確定を明記する場合に限り `origin:"prompt"` を許可する。この場合は原文のsourceSpan/sourceTextを必須とする。

未指定をすべて質問に変換してはならない。作曲に必要な時点で不足が問題になる場合に限り、質問候補として提示する。

### 20.2 AI候補と正規レコードの境界

- AI解析前のサンプルには、原文から直接確認できるfactだけを格納する。
- AI解析後の `interpretation` / `suggestion` / AI由来 `unresolved` は、`analysisRunId` を持つ候補としてstorage envelopeの `analysisCandidates` に隔離する。
- 候補を採用する際は、新しいfact IDで正規レコードへ追加し、採用者・採用日時・元candidate ID・analysisRunIdをrevisionまたは採用証跡へ残す。
- `analysisRuns.factIds` は採用後に正規レコードへ追加されたfactだけを指す。未採用候補のfact IDを入れない。
- 原文由来factは `origin:"prompt"` とし、AI解析の有無にかかわらず `analysisRunId` を必須にしない。AI由来で正規レコードに適用されたfactは、必ず有効な `analysisRunId` を参照する。

### 20.3 楽器の属性と演奏上の役割

楽器の存在、音域・音色・奏法、演奏上の役割を別の情報として扱う。

- `instrument` は楽器の識別を表す。原文に明示された存在は `existenceFactId`（explicit fact）で参照し、AI由来の存在候補は `presenceFactId` と `presenceStatus` で別に保持する。AIの解釈・提案をexplicitへ昇格させない。
- `attributes.register` は低音域・高音域などの音域を表す。
- `attributes.timbre` は音色、`attributes.technique` は奏法を表す。
- `roles[]` は主旋律、伴奏、和声、ベースライン、リズム、対旋律、装飾等の音楽的機能を表す。
- 「低音フィドル」は低音域の指定であり、ベースライン担当の指定ではない。
- 楽器名だけから主旋律・和声・リズム等の役割を確定しない。一つの楽器に複数の役割を持たせられ、同じ役割を複数楽器が担ってもよい。

### 20.4 音源・音イベントの分類

`soundSources` と `effectSounds` の二択へ早期分類せず、まず `soundSources[]` に音源・音イベントとして登録する。音源の種類（環境音、効果音、楽器的な打音、合図、複合音等）と、音楽上の役割（拍節、アクセント、合図、雰囲気等）は別々に保持する。分類できない場合は `state:"unspecified"` とし、鐘を自動的に環境音へ分類しない。

録音質感（ノイズ、距離、残響、帯域、録音年代感等）は、個別の音イベントや楽器そのものと混同せず独立して保持する。

### 20.5 音楽的な意味の粒度

- ジャンル（例：船歌）、時代・様式の影響（例：明治時代風）、全体の性格（例：静かな）、物語性、感情変化の意図を別フィールドに分ける。
- 「静かな」を音量が小さいと同一視しない。音量・密度・エネルギーは別の指定がある場合にのみ確定する。
- 「静かな感情の変化」は全体の表現意図として保持し、どのセクションで何の感情へ変わるかは別途根拠がない限り割り当てない。
- セクション定義・出現順・各セクションの役割・感情変化の位置を分離する。セクション名だけからVerse/Chorusの典型的な役割を補完しない。

### 20.6 終止・解決の対象範囲

「最後の音を解決させない」は、まず最後の音・旋律上の解決に対する指定として保持する。和声進行の終止、カデンツ、曲全体の終結感まで同じ意味と解釈しない。データでは `finalNoteResolution` と `scope:"final_note_only"` のように対象範囲を明示し、別の指定がない限り `lastBar` を質問しない。

### 20.7 サンプルA・Bの確定範囲

- A：短調、6/8、68 BPM、男性リードと男性ユニゾン合唱、アコーディオン、低音フィドル、船の軋み、鐘、船歌、日本語、明治時代風、静かな性格、物語性、静かな感情変化、セクション名は原文指定として保持する。フィドルの低音域とベースライン役割を混同せず、アコーディオンの主旋律役割も未承認候補として扱う。主音、BPMの拍単位、鐘の音源分類は未指定であり、初期状態で質問にしない。
- B：12小節ブルース、58 BPM、4楽器、最後の音を解決させない指定、反復対象が未確定であることを保持する。反復対象だけを原文由来のunresolvedとして質問する。拍子、調性、コード、リズム、メロディ、主旋律楽器、最後の音が属する小節、BPMの拍単位は未指定であり、初期状態で質問にしない。
- どちらの例もAI解析実行前のレコードであり、`analysisRuns:[]` とする。AIによる役割候補等は、解析を実行した後に候補領域へ作成する。


## 19.10 追加指示による生成実験と素材評価（2026-12-26追加）

生成結果の記録は、単発の完成曲比較だけでなく、基準生成から追加指示を重ねる実験を扱う。

### 実験の単位

- `experimentStage`: `baseline`（基準生成）または `iteration`（追加指示による再生成）。
- `parentObservationId`: 追加指示を加える前の生成観察ID。反復実験の親子関係を保持する。
- `promptCommand`: 実際に追加した指示文を原文のまま保存する。
- `commandTarget`: 低音、音色、テンポ、展開、リズム、その他のどこを変更しようとしたか。
- `changeObservation`: 変更前後に実際に聴き取れた差分。指示した内容と、実際に起きた変化を混同しない。

### 比較実験の原則

基準プロンプトを固定し、追加指示は原則一度に一つだけ変更する。例：

1. 基準生成（Three Notifications）。
2. `Add more bass`。
3. `Make it acoustic`。
4. `Increase the tempo`。
5. `Reduce percussion` または `Build gradually`。

各再生成は別の観察レコードとして保存し、親レコードと実際の追加指示を結び付ける。サービス側が同じ旋律・音源を維持する保証はないため、差分は聴取結果として記録し、指示文から自動的に成功を推定しない。

### 完成曲評価と素材評価の分離

- `finishedTrackEvaluation`: 完成曲としての魅力、雰囲気、展開、音質、物語場面との適合。
- `sourceMaterialEvaluation`: 作曲・編曲素材としての使いやすさ、音色の特徴、再利用可能性、加工の余地。

完成曲として音質や展開が弱くても、素材として有用な場合がある。両者を一つの総合点にまとめない。

### トラック分離・パート分析

- `separationStatus`: `not_tested` / `possible` / `partial` / `failed` / `not_applicable`。
- `separatedPartsObservation`: 実際に分離・確認できたパート名と各パートの観察を記録する。
- 分離可能性は未検証の仮説として扱い、Gemini出力が素朴・音質が低いという印象だけで分離可能と断定しない。
- 「その他」を楽器群の一括受け皿として扱わない。内容が分からない場合は不明のままにし、確認できた音源・楽器・役割を個別に記録する。
- 音源ファイルが取得できない場合も、共有URLとユーザーの聴取観察を保存できる。URLが音声取得や自動解析を保証するものではない。

### 後方互換性

既存の `music-prompt-observation-v1` に任意フィールドを追加する。既存レコードに新フィールドがなくても有効とし、storageVersion、研究レコードのschemaVersion、`tp_tables_v1` は変更しない。


## 21. 拡張契約：シリーズ継承・制約・将来のAI対応（2026-12-27）

本章は既存の \`music-prompt-research-v2\` と storage \`storageVersion:1\` を維持したまま追加する。旧バックアップに追加項目がない場合は空として扱い、旧データを一括変換しない。

### 21.1 シリーズと曲の分離

シリーズ共通のモチーフは研究レコードへ複製せず、storage envelopeの \`series[]\` に一度だけ保存する。各レコードは任意の \`seriesRef\` でシリーズと使用モチーフを参照する。

\`\`\`json
{
  "seriesSchemaVersion": "music-prompt-series-v1",
  "seriesId": "series_night",
  "title": "The Night That Was Never Recorded",
  "createdAt": "ISO-8601",
  "updatedAt": "ISO-8601",
  "motifs": [{
    "motifId": "motif_four_note_piano",
    "name": "Recurring four-note piano motif",
    "instrument": "felt piano",
    "description": "four-note recurring motif",
    "introducedInRecordId": "mpr_three_notifications",
    "inheritanceRule": {
      "preserveIdentity": true,
      "allowVariation": true,
      "variationScope": ["timing", "harmony"]
    }
  }]
}
\`\`\`

研究レコード側は \`seriesRef: { "seriesId": "...", "motifRefs": ["..."] }\` を持つ。モチーフの音高・音程・リズムなど、原文にない内容は自動補完しない。シリーズ参照先・motifRefs・introducedInRecordIdはValidatorで検証する。

### 21.2 制約・禁止事項

曲ごとの \`design.constraints[]\` に \`id\`、\`type\`（\`exclusion\` / \`requirement\` / \`limitation\`）、\`target\`、\`scope\`、\`factId\`、\`status\` を保持する。必ずfactを参照し、原文の禁止とAI提案を混同しない。「no strong percussion」は「all percussion prohibited」へ拡大解釈しない。

### 21.3 拡張の原則

- 既存の \`category\` / \`origin\` / \`status\` の意味を変えない。
- provider固有機能名を共通の音楽設計モデルへ直接埋め込まない。
- 新しい分析項目は、根拠・対象範囲・状態を保ったうえで追加する。
- 不明な値は省略または未指定として保持し、AIの推測で確定しない。
- 旧Envelopeの \`series\` 欠落は空配列として読み込む。生成観察と候補の格納先はEnvelopeのまま維持する。
- 将来、互換性を壊す変更が必要になった場合はschemaVersion更新と明示的migrationを別作業として行う。
