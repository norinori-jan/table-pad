# music-suite 音源参照連携仕様

更新日: 2026-12-26

## 目的

table-padで記録したSuno / Gemini等の生成結果を、音源ファイルをダウンロードせずにmusic-suiteのプロジェクト一覧から再生ページへ戻れるようにする。

共有URLは「再生ページへの参照」であり、音声バイナリや直接取得可能な音源URLとは区別する。table-padもmusic-suiteも、プロバイダーの共有ページをスクレイピングしたり、認証を迂回して音源を取得したりしない。

## 連携方式

初期版はJSONファイルの受け渡しを採用する。

1. table-padの生成結果観察カードから「music-suite連携JSON」を書き出す。
2. ユーザーがmusic-suiteトップの既存JSONインポートから読み込む。
3. music-suiteのプロジェクト一覧に外部音源参照カードを登録する。
4. カードの「生成元を開く」操作で、保存されたHTTPS共有URLを新しいタブで開く。

別オリジン間のlocalStorage共有や、Suno/GeminiのAPI接続は前提にしない。後から同一同期基盤や明示的なAPI連携を検討できる。

## JSON契約

```json
{
  "musicSuiteHandoffSchemaVersion": "music-suite-audio-reference-v1",
  "projectId": "mpr-observation-<stable-id>",
  "source": "music-prompt-research",
  "kind": "external-audio-reference",
  "name": "Three notifications",
  "title": "Three notifications",
  "provider": "Suno",
  "externalAudio": {
    "provider": "Suno",
    "title": "Three notifications",
    "url": "https://suno.com/s/<share-id>",
    "accessType": "provider-share-page"
  },
  "research": {
    "recordId": "<table-pad-record-id>",
    "observationId": "<table-pad-observation-id>",
    "experimentStage": "iteration",
    "parentObservationId": "<parent-observation-id>",
    "promptCommand": "Add more bass",
    "commandTarget": "bass",
    "changeObservation": "低音が増し、重厚感が上がった。",
    "finishedTrackEvaluation": "完成曲としての評価",
    "sourceMaterialEvaluation": "素材としての評価",
    "separationStatus": "not_tested",
    "separatedPartsObservation": ""
  },
  "updatedAt": "2026-12-26T00:00:00.000Z"
}
```

## 制約・安全性

- `externalAudio.url` はHTTPSの共有ページURLのみ許可する。
- URLはユーザーが保存した値を保持する。短縮、推測、音源直リンクへの変換をしない。
- 外部リンクを開く際は新しいタブと `noopener noreferrer` を使う。
- URLが存在しても音声のダウンロード、波形取得、編集、トラック分離が可能とは扱わない。
- 音源ファイル、Blob、base64音声データをJSONに含めない。
- 共有ページが非公開化・削除・ログイン必須になれば再生できない可能性を表示する。
- music-suite側は未知のsourceを既存の作曲アプリに誤ってルーティングしない。専用の外部音源参照カードとして扱う。
- 同一観察の重複インポートは `projectId` によるupsertで防ぐ。

## 実装分担

### table-pad

- 観察記録に保存済みの生成URLを比較画面からクリック再生できるようにする。
- 観察記録単位のmusic-suite連携JSON出力を追加する。
- 出力前にURLスキームを検証し、HTTPS以外は連携対象外にする。

### music-suite

- JSONインポートで上記スキーマを認識する。
- project listに「外部音源参照」カードを表示する。
- 「生成元を開く」リンクで共有ページを開く。
- 既存の作曲プロジェクト、works、既存同期形式は変更しない。

## 現時点の状態

これは連携契約・実装計画であり、music-suiteへの取り込みUI実装完了を意味しない。まずtable-padの観察記録・JSON入出力テストを通し、その後music-suite側を別ブランチで変更・テストする。
