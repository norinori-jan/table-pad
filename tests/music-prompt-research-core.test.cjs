'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Model = require('../music-prompt-research-model.js');
const Validator = require('../music-prompt-research-validator.js');
const Store = require('../music-prompt-research-store.js');

function validRecord() {
  const text = 'A😀B 68 BPM';
  const record = Model.createRecord({ title: 'validator test', originalText: text });
  record.facts.push(Model.createFact({
    id: 'fact_tempo', category: 'explicit', origin: 'prompt',
    field: 'design.theory.tempoBpm', value: 68,
    sourceText: '68 BPM', sourceSpan: { start: 4, end: 10 },
    status: 'confirmed'
  }));
  record.design.theory.tempoBpm = { value: 68, factId: 'fact_tempo', status: 'confirmed' };
  return record;
}

test('record creation preserves original text and schema', () => {
  const record = Model.createRecord({ originalText: '船歌', title: '舟唄' });
  assert.equal(record.schemaVersion, 'music-prompt-research-v2');
  assert.equal(record.originalText, '船歌');
  assert.ok(record.recordId.startsWith('mpr_'));
});

test('sourceSpan uses Unicode code points', () => {
  const record = validRecord();
  assert.deepEqual(Validator.validateRecord(record).errors, []);
});

test('invalid sourceSpan is rejected', () => {
  const record = validRecord();
  record.facts[0].sourceSpan = { start: 3, end: 8 };
  assert.equal(Validator.validateRecord(record).valid, false);
});

test('duplicate fact IDs are rejected', () => {
  const record = validRecord();
  record.facts.push({ ...record.facts[0] });
  assert.ok(Validator.validateRecord(record).errors.some(x => x.includes('duplicate')));
});

test('unresolved references must point to unresolved facts', () => {
  const record = validRecord();
  record.unresolved.push({ id:'q1', factId:'fact_tempo', status:'needs_review', answer:null, answeredAt:null, answerSource:null, resolvedFactId:null });
  assert.ok(Validator.validateRecord(record).errors.some(x => x.includes('must reference unresolved')));
});

test('envelope rejects duplicate record IDs', () => {
  const record = validRecord();
  const result = Validator.validateEnvelope({ storageVersion:1, records:[record, record] });
  assert.ok(result.errors.some(x => x.includes('recordId: duplicate')));
});

test('store uses only its dedicated key', () => {
  const data = new Map([['tp_tables_v1', '[{"keep":true}]']]);
  const storage = {
    getItem: key => data.has(key) ? data.get(key) : null,
    setItem: (key, value) => data.set(key, value)
  };
  const store = Store.create({ storage });
  const record = Model.createRecord({ originalText:'instrumental 12-bar blues' });
  assert.equal(store.saveRecord(record).saved, true);
  assert.ok(data.has('tp_music_prompt_research_v1'));
  assert.equal(data.get('tp_tables_v1'), '[{"keep":true}]');
});

test('corrupt storage is not overwritten', () => {
  const raw = '{broken';
  const storage = {
    getItem: key => key === Store.KEY ? raw : null,
    setItem: () => { throw new Error('must not write'); }
  };
  const store = Store.create({ storage });
  assert.throws(() => store.read(), /CORRUPTED_STORAGE_JSON/);
  assert.equal(storage.getItem(Store.KEY), raw);
});

test('invalid import is rejected before restore', () => {
  const data = new Map();
  const storage = { getItem:k=>data.get(k)||null, setItem:(k,v)=>data.set(k,v) };
  const store = Store.create({ storage });
  assert.throws(() => store.restore('{"storageVersion":9,"records":[]}', 'replace'), /INVALID_IMPORT/);
  assert.equal(data.has(Store.KEY), false);
});

test('envelope rejects candidate evidence text without a source span', () => {
  const record = Model.createRecord({ originalText: 'A😀B folk' });
  record.analysisRuns.push({ analysisRunId: 'run_evidence', status: 'received' });
  const envelope = Model.createEnvelope([record]);
  envelope.analysisCandidates.push({
    candidateId: 'candidate_unspanned_quote',
    recordId: record.recordId,
    analysisRunId: 'run_evidence',
    status: 'needs_review',
    facts: [{
      id: 'fact_unspanned_quote',
      category: 'interpretation',
      field: 'design.basic.genre',
      value: 'folk',
      sourceText: 'A😀B',
      sourceSpan: null
    }],
    approvedFacts: [],
    approvedFactIds: [],
    designPatch: {}
  });
  const result = Validator.validateEnvelope(envelope);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes('sourceText requires sourceSpan')));
});

test('envelope rejects confirmed AI interpretation without user approval evidence', () => {
  const record = Model.createRecord({ originalText: 'quiet folk song' });
  record.analysisRuns.push({ analysisRunId: 'run_confirmed_ai', status: 'received' });
  const fact = Model.createFact({
    id: 'fact_unapproved_ai',
    category: 'interpretation',
    origin: 'ai_analysis',
    field: 'design.basic.genre',
    value: 'folk',
    status: 'confirmed',
    analysisRunId: 'run_confirmed_ai'
  });
  record.facts.push(fact);
  const result = Validator.validateEnvelope(Model.createEnvelope([record]));
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes('confirmed non-explicit fact requires user approval evidence')));
});
