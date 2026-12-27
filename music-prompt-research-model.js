(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MusicPromptResearchModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const RECORD_SCHEMA = 'music-prompt-research-v2';
  const STORAGE_VERSION = 1;
  const FACT_CATEGORIES = ['explicit', 'interpretation', 'suggestion', 'unresolved'];
  const FACT_STATUSES = ['confirmed', 'needs_review', 'rejected'];

  function now() { return new Date().toISOString(); }
  function id(prefix) {
    const random = Math.random().toString(36).slice(2, 10);
    return prefix + '_' + Date.now().toString(36) + random;
  }
  function clone(value) {
    if (value === undefined) return undefined;
    return JSON.parse(JSON.stringify(value));
  }
  function hashText(text) {
    let hash = 2166136261;
    for (const char of String(text)) {
      hash ^= char.codePointAt(0);
      hash = Math.imul(hash, 16777619);
    }
    return 'fnv1a32:' + (hash >>> 0).toString(16).padStart(8, '0');
  }
  function createRecord(input) {
    input = input || {};
    const timestamp = now();
    const originalText = String(input.originalText == null ? '' : input.originalText);
    return {
      schemaVersion: RECORD_SCHEMA,
      recordId: input.recordId || id('mpr'),
      createdAt: input.createdAt || timestamp,
      updatedAt: timestamp,
      title: String(input.title || '名称未設定の研究'),
      originalText: originalText,
      originalTextHash: hashText(originalText),
      musicType: input.musicType ? clone(input.musicType) : { value: null, status: 'needs_review', factId: null },
      seriesRef: input.seriesRef ? clone(input.seriesRef) : null,
      facts: [],
      design: {
        basic: {},
        timeline: { sectionDefinitions: [], occurrences: [], repeatPolicy: null, totalBars: null },
        theory: { tempoBpm: null, timeSignature: null, tonality: null, chordProgression: [], rhythm: {}, melody: {} },
        instruments: [],
        instrumentRelations: [],
        constraints: [],
        soundSources: [],
        recordingTextures: [],
        lyrics: null,
        instrumental: null,
        emotionArc: []
      },
      unresolved: [],
      analysisRuns: [],
      revisions: [],
      generationObservations: []
    };
  }
  function createFact(input) {
    input = input || {};
    const category = FACT_CATEGORIES.includes(input.category) ? input.category : 'interpretation';
    const defaultStatus = category === 'explicit' && input.verifiedSource === true ? 'confirmed' : 'needs_review';
    return {
      id: input.id || id('fact'),
      category: category,
      origin: input.origin || 'prompt',
      field: input.field || null,
      value: input.value === undefined ? null : clone(input.value),
      sourceText: input.sourceText || '',
      sourceSpan: input.sourceSpan ? clone(input.sourceSpan) : null,
      confidence: input.confidence || 'medium',
      status: FACT_STATUSES.includes(input.status) ? input.status : defaultStatus,
      note: input.note || '',
      analysisRunId: input.analysisRunId || null,
      evidence: input.evidence ? clone(input.evidence) : null
    };
  }
  function addFact(record, input) {
    const fact = createFact(input);
    record.facts.push(fact);
    record.updatedAt = now();
    return fact;
  }
  function addUnresolved(record, input) {
    input = input || {};
    const item = {
      id: input.id || id('question'),
      factId: input.factId,
      targetPath: input.targetPath || null,
      question: String(input.question || ''),
      options: Array.isArray(input.options) ? clone(input.options) : [],
      answer: null,
      answeredAt: null,
      answerSource: null,
      resolvedFactId: null,
      answerEvidence: null,
      impacts: Array.isArray(input.impacts) ? clone(input.impacts) : [],
      status: 'needs_review'
    };
    record.unresolved.push(item);
    record.updatedAt = now();
    return item;
  }
  function addRevision(record, reason, before, after, source) {
    const revision = {
      revisionId: id('rev'),
      at: now(),
      reason: reason || 'ユーザー編集',
      source: source || 'user',
      analysisRunId: null,
      before: clone(before),
      after: clone(after),
      changedPaths: []
    };
    record.revisions = Array.isArray(record.revisions) ? record.revisions : [];
    record.revisions.push(revision);
    record.updatedAt = revision.at;
    return revision;
  }
  function setTitle(record, title) {
    const before = record.title;
    record.title = String(title || '').trim() || '名称未設定の研究';
    addRevision(record, 'タイトル変更', before, record.title);
    return record;
  }
  function createSeries(input) {
    input = input || {};
    const timestamp = now();
    return {
      seriesSchemaVersion: 'music-prompt-series-v1',
      seriesId: input.seriesId || id('series'),
      title: String(input.title || '名称未設定のシリーズ'),
      createdAt: input.createdAt || timestamp,
      updatedAt: timestamp,
      motifs: Array.isArray(input.motifs) ? clone(input.motifs) : []
    };
  }
  function createEnvelope(records) {
    return {
      storageVersion: STORAGE_VERSION,
      updatedAt: now(),
      records: Array.isArray(records) ? clone(records) : [],
      series: [],
      generationObservations: [],
      analysisCandidates: []
    };
  }
  return {
    RECORD_SCHEMA, STORAGE_VERSION, FACT_CATEGORIES, FACT_STATUSES,
    id, clone, hashText, createRecord, createFact, addFact, addUnresolved,
    addRevision, setTitle, createSeries, createEnvelope
  };
});