'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Model = require('../music-prompt-research-model.js');
const Validator = require('../music-prompt-research-validator.js');
const Store = require('../music-prompt-research-store.js');

function memory() {
  const values = new Map();
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); }
  };
}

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

test('validator rejects malformed timeline containers and collections', () => {
  const record = Model.createRecord({ originalText: 'verse then chorus' });
  record.design.timeline.sectionDefinitions = 'not-an-array';
  record.design.timeline.occurrences = { occurrenceId: 'not-an-array' };
  const result = Validator.validateRecord(record);
  assert.ok(result.errors.some(error => error.includes('design.timeline.sectionDefinitions: must be an array')));
  assert.ok(result.errors.some(error => error.includes('design.timeline.occurrences: must be an array')));
  record.design.timeline = null;
  assert.ok(Validator.validateRecord(record).errors.some(error => error.includes('design.timeline: must be an object')));
});

test('validator rejects occurrences without a section and invalid repeat targets', () => {
  const record = Model.createRecord({ originalText: 'verse repeat' });
  record.design.timeline.occurrences.push({ occurrenceId: 'occurrence_1' });
  record.design.timeline.occurrences.push({ occurrenceId: 'occurrence_2', sectionDefinitionId: 'section_verse', repeatOf: 'missing_occurrence' });
  const errors = Validator.validateRecord(record).errors;
  assert.ok(errors.some(error => error.includes('occurrences[0].sectionDefinitionId: required')));
  assert.ok(errors.some(error => error.includes('occurrences[1].sectionDefinitionId: unknown section')));
  assert.ok(errors.some(error => error.includes('occurrences[1].repeatOf: unknown occurrence reference')));
});

test('validator checks instrument role and relation references', () => {
  const record = Model.createRecord({ originalText: 'accordion supports fiddle in verse' });
  record.design.timeline.sectionDefinitions.push({ id: 'section_verse', name: 'Verse' });
  record.design.timeline.occurrences.push({ occurrenceId: 'verse_1', sectionDefinitionId: 'section_verse' });
  record.design.instruments.push(
    { id: 'instrument_accordion', name: 'Accordion', roles: [{ role: 'lead', start: { sectionOccurrenceId: 'missing_occurrence' } }] },
    { id: 'instrument_fiddle', name: 'Fiddle', roles: 'not-an-array' }
  );
  record.design.instrumentRelations.push({ fromInstrumentId: 'instrument_accordion', toInstrumentId: 'missing_instrument', sectionOccurrenceId: 'missing_occurrence' });
  const errors = Validator.validateRecord(record).errors;
  assert.ok(errors.some(error => error.includes('roles: must be an array')));
  assert.ok(errors.some(error => error.includes('start.sectionOccurrenceId: unknown occurrence')));
  assert.ok(errors.some(error => error.includes('toInstrumentId: unknown instrument')));
  assert.ok(errors.some(error => error.includes('instrumentRelations[0].sectionOccurrenceId: unknown occurrence')));
});

test('validator rejects malformed instrument relation endpoints', () => {
  const record = Model.createRecord({ originalText: 'instrument relation' });
  record.design.instruments.push({ id: 'instrument_a', name: 'A' });
  record.design.instrumentRelations.push({ fromInstrumentId: 'instrument_a', toInstrumentId: 'instrument_a' });
  assert.ok(Validator.validateRecord(record).errors.some(error => error.includes('instruments must be different')));
});

test('validator rejects invalid timeline positions and reversed ranges', () => {
  const record = Model.createRecord({ originalText: 'verse' });
  record.design.timeline.sectionDefinitions.push({ id: 'section_verse', name: 'Verse' });
  record.design.timeline.occurrences.push({
    occurrenceId: 'verse_1', sectionDefinitionId: 'section_verse',
    start: { bar: 4, beat: 2 }, end: { bar: 4, beat: 2 }
  });
  assert.ok(Validator.validateRecord(record).errors.some(error => error.includes('end must be after start')));
  record.design.timeline.occurrences[0].start = { bar: 0, beat: 1 };
  assert.ok(Validator.validateRecord(record).errors.some(error => error.includes('start: must contain bar')));
});

test('validator rejects cyclic repeatOf references', () => {
  const record = Model.createRecord({ originalText: 'repeat' });
  record.design.timeline.sectionDefinitions.push({ id: 'section_a', name: 'A' });
  record.design.timeline.occurrences.push(
    { occurrenceId: 'occ_a', sectionDefinitionId: 'section_a', repeatOf: 'occ_b' },
    { occurrenceId: 'occ_b', sectionDefinitionId: 'section_a', repeatOf: 'occ_a' }
  );
  assert.ok(Validator.validateRecord(record).errors.some(error => error.includes('repeatOf cycle detected')));
});

test('validator rejects timeline occurrences referencing missing section definitions', () => {
  const record = Model.createRecord({ originalText: 'verse then chorus' });
  record.design.timeline.occurrences.push({
    occurrenceId: 'occurrence_1',
    sectionDefinitionId: 'missing_section'
  });
  assert.ok(Validator.validateRecord(record).errors.some(error => error.includes('sectionDefinitionId: unknown section')));
});

test('record rejects original text hash mismatch', () => {
  const record = validRecord();
  record.originalTextHash = 'fnv1a32:00000000';
  assert.ok(Validator.validateRecord(record).errors.some(error => error.includes('originalTextHash: does not match originalText')));
});

test('record requires sourceText whenever sourceSpan is present', () => {
  const record = validRecord();
  delete record.facts[0].sourceText;
  assert.ok(Validator.validateRecord(record).errors.some(error => error.includes('sourceText: required when sourceSpan is present')));
});

test('envelope validates approved candidate links against imported fact content', () => {
  const record = Model.createRecord({ originalText: 'quiet folk song' });
  record.analysisRuns.push({ analysisRunId: 'run_approval_link', status: 'received' });
  record.facts.push(Model.createFact({
    id: 'fact_imported_approval',
    category: 'interpretation',
    origin: 'ai_analysis',
    field: 'design.basic.genre',
    value: 'folk',
    status: 'needs_review',
    analysisRunId: 'run_approval_link'
  }));
  const envelope = Model.createEnvelope([record]);
  envelope.analysisCandidates.push({
    candidateId: 'candidate_approval_link',
    recordId: record.recordId,
    analysisRunId: 'run_approval_link',
    status: 'approved',
    sourceTextHash: record.originalTextHash,
    facts: [{ id: 'candidate_fact_1', category: 'interpretation', field: 'design.basic.genre', value: 'folk' }],
    approvedFacts: [{ candidateFactId: 'candidate_fact_1', factId: 'fact_imported_approval', approvedAt: '2026-12-26T00:00:00.000Z' }],
    approvedFactIds: ['fact_imported_approval'],
    designPatch: {}
  });
  assert.equal(Validator.validateEnvelope(envelope).valid, true);
  envelope.records[0].facts[0].value = 'blues';
  const invalid = Validator.validateEnvelope(envelope);
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.some(error => error.includes('imported fact does not match its candidate fact')));
});

test('envelope rejects candidate status inconsistent with approval count', () => {
  const record = Model.createRecord({ originalText: 'quiet folk song' });
  record.analysisRuns.push({ analysisRunId: 'run_status_count', status: 'received' });
  const envelope = Model.createEnvelope([record]);
  envelope.analysisCandidates.push({
    candidateId: 'candidate_status_count',
    recordId: record.recordId,
    analysisRunId: 'run_status_count',
    status: 'approved',
    facts: [{ id: 'candidate_fact_1', category: 'interpretation', field: 'genre', value: 'folk' }],
    approvedFacts: [],
    approvedFactIds: [],
    designPatch: {}
  });
  assert.ok(Validator.validateEnvelope(envelope).errors.some(error => error.includes('approved count is inconsistent')));
});

test('AI candidate approval is individual and does not change design until fact confirmation', () => {
  const Analysis = require('../music-prompt-research-analysis.js');
  const record = Model.createRecord({ originalText: 'A quiet folk song' });
  const run = { analysisRunId: 'run_ai_approval', status: 'received' };
  record.analysisRuns.push(run);
  const candidate = Analysis.createCandidate({ summary: 'genre candidate', facts: [
    { id: 'candidate_folk', category: 'interpretation', field: 'design.basic.genre', value: 'folk', sourceText: 'folk', sourceSpan: { start: 8, end: 12 } },
    { id: 'candidate_mood', category: 'suggestion', field: 'design.basic.emotionalIntent', value: 'wistful', sourceText: '', sourceSpan: null }
  ] }, run, record, Model);
  const imported = Analysis.approveFact(record, candidate, 'candidate_folk', Model);
  assert.equal(imported.status, 'needs_review');
  assert.equal(record.design.basic.genre, undefined);
  assert.equal(candidate.status, 'partially_approved');
  assert.equal(candidate.approvedFacts.length, 1);
  assert.throws(() => Analysis.approveFact(record, candidate, 'candidate_folk', Model), /CANDIDATE_FACT_ALREADY_IMPORTED/);
  Analysis.setFactStatus(record, imported.id, 'confirmed', 'user');
  assert.equal(record.design.basic.genre.value, 'folk');
  assert.equal(record.design.basic.genre.factId, imported.id);
  assert.equal(record.design.basic.genre.status, 'confirmed');
  assert.equal(Validator.validateRecord(record).valid, true);
});

test('AI candidate approval leaves stored data unchanged when atomic save fails', () => {
  const Analysis = require('../music-prompt-research-analysis.js');
  const data = new Map();
  let failWrites = false;
  const storage = { getItem:k=>data.get(k)||null, setItem:(k,v)=>{ if(failWrites) throw new Error('quota'); data.set(k,v); } };
  const store = Store.create({ storage });
  const record = Model.createRecord({ originalText: 'quiet folk song' });
  record.analysisRuns.push({ analysisRunId: 'run_atomic_approval', status: 'received' });
  const candidate = Analysis.createCandidate({ facts: [
    { id: 'candidate_atomic', category: 'suggestion', field: 'design.basic.genre', value: 'folk', sourceText: '', sourceSpan: null }
  ] }, record.analysisRuns[0], record, Model);
  store.saveAnalysisResult(record, candidate);
  const before = store.exportJSON();
  const changedRecord = store.get(record.recordId);
  const changedCandidate = store.listCandidates(record.recordId)[0];
  Analysis.approveFact(changedRecord, changedCandidate, 'candidate_atomic', Model);
  failWrites = true;
  assert.throws(() => store.saveAnalysisResult(changedRecord, changedCandidate), /STORAGE_WRITE_FAILED/);
  failWrites = false;
  assert.equal(store.exportJSON(), before);
  assert.equal(store.get(record.recordId).facts.length, 0);
  assert.equal(store.listCandidates(record.recordId)[0].approvedFacts.length, 0);
});

test('store refuses an observation ID being reassigned to another record', () => {
  const data = new Map();
  const storage = { getItem:k=>data.get(k)||null, setItem:(k,v)=>data.set(k,v) };
  const store = Store.create({ storage });
  const first = Model.createRecord({ originalText: 'first prompt' });
  const second = Model.createRecord({ originalText: 'second prompt' });
  store.saveRecord(first);
  store.saveRecord(second);
  const observation = {
    observationSchemaVersion: 'music-prompt-observation-v1',
    observationId: 'obs_stable',
    recordId: first.recordId,
    service: 'Suno',
    observedAt: '2026-12-26T00:00:00.000Z'
  };
  store.saveObservation(observation);
  assert.throws(() => store.saveObservation({ ...observation, recordId: second.recordId }), /OBSERVATION_ID_RECORD_CONFLICT/);
  assert.equal(store.listObservations(first.recordId).length, 1);
  assert.equal(store.listObservations(second.recordId).length, 0);
});

test('store refuses a candidate ID being reassigned to another record', () => {
  const data = new Map();
  const storage = { getItem:k=>data.get(k)||null, setItem:(k,v)=>data.set(k,v) };
  const store = Store.create({ storage });
  const first = Model.createRecord({ originalText: 'first prompt' });
  const second = Model.createRecord({ originalText: 'second prompt' });
  first.analysisRuns.push({ analysisRunId: 'run_candidate_stable', status: 'received' });
  store.saveRecord(first);
  store.saveRecord(second);
  const candidate = {
    candidateId: 'candidate_stable',
    recordId: first.recordId,
    analysisRunId: 'run_candidate_stable',
    sourceTextHash: first.originalTextHash,
    status: 'needs_review',
    facts: [],
    approvedFacts: [],
    approvedFactIds: [],
    designPatch: {}
  };
  store.saveCandidate(candidate);
  assert.throws(() => store.saveCandidate({ ...candidate, recordId: second.recordId }), /CANDIDATE_ID_RECORD_CONFLICT/);
  assert.equal(store.listCandidates(first.recordId).length, 1);
  assert.equal(store.listCandidates(second.recordId).length, 0);
});

test('validator checks nested design fact references beyond known top-level fields', () => {
  const record = validRecord();
  record.design.timeline.sectionDefinitions.push({
    id: 'section_intro',
    name: 'Intro',
    vocal: { factId: 'missing_vocal_fact' }
  });
  const result = Validator.validateRecord(record);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes('design.timeline.sectionDefinitions[0].vocal.factId: unknown fact reference')));
});

test('validator requires every unresolved fact to have exactly one question record', () => {
  const record = Model.createRecord({ originalText: 'Repeat the final bar.' });
  record.facts.push(Model.createFact({
    id: 'fact_unresolved_repeat',
    category: 'unresolved',
    origin: 'prompt',
    field: 'design.timeline.repeatPolicy',
    value: null,
    status: 'needs_review'
  }));
  assert.ok(Validator.validateRecord(record).errors.some(error => error.includes('unresolved fact must have exactly one matching question')));
  Model.addUnresolved(record, {
    id: 'question_repeat',
    factId: 'fact_unresolved_repeat',
    targetPath: 'design.timeline.repeatPolicy',
    question: 'What should repeat?'
  });
  assert.equal(Validator.validateRecord(record).valid, true);
});


test('individual record JSON export can be imported as a one-record envelope', () => {
 const storage=memory(),store=Store.create({storage});
 const record=Model.createRecord({title:'Single record backup',originalText:'quiet shanty in 6/8'});
 const individualJSON=JSON.stringify(record);
 const incoming=store.validateImport(individualJSON);
 assert.equal(incoming.storageVersion,Model.STORAGE_VERSION);
 assert.equal(incoming.records.length,1);
 assert.equal(incoming.records[0].recordId,record.recordId);
 assert.deepEqual(incoming.generationObservations,[]);
 assert.deepEqual(incoming.analysisCandidates,[]);
 store.restore(individualJSON,'merge');
 assert.equal(store.get(record.recordId).title,'Single record backup');
});

test('older full backup without optional collections imports with empty collections', () => {
 const storage=memory(),store=Store.create({storage});
 const record=Model.createRecord({originalText:'instrumental blues'});
 const legacy={records:[record]};
 const incoming=store.validateImport(JSON.stringify(legacy));
 assert.equal(incoming.storageVersion,Model.STORAGE_VERSION);
 assert.deepEqual(incoming.generationObservations,[]);
 assert.deepEqual(incoming.analysisCandidates,[]);
});


test('full backup restores observations and analysis candidates with their record references', () => {
  const sourceRecord = Model.createRecord({ originalText: 'quiet folk song' });
  sourceRecord.analysisRuns.push({ analysisRunId: 'run_restore_candidate', status: 'received' });
  const envelope = Model.createEnvelope([sourceRecord]);
  envelope.generationObservations.push({
    observationSchemaVersion: 'music-prompt-observation-v1',
    observationId: 'observation_restore_1',
    recordId: sourceRecord.recordId,
    service: 'Suno',
    observedAt: '2026-12-26T00:00:00.000Z',
    title: 'First take',
    chordsObservation: 'Am7 / D9'
  });
  envelope.analysisCandidates.push({
    candidateId: 'candidate_restore_1',
    recordId: sourceRecord.recordId,
    analysisRunId: 'run_restore_candidate',
    status: 'needs_review',
    sourceTextHash: sourceRecord.originalTextHash,
    facts: [{ id: 'candidate_fact_restore', category: 'interpretation', field: 'design.basic.genre', value: 'folk' }],
    approvedFacts: [],
    approvedFactIds: [],
    designPatch: {}
  });
  assert.equal(Validator.validateEnvelope(envelope).valid, true);
  const input = JSON.stringify(envelope);
  const data = new Map();
  const storage = { getItem: key => data.has(key) ? data.get(key) : null, setItem: (key, value) => data.set(key, value) };
  const store = Store.create({ storage });
  const incoming = store.validateImport(input);
  assert.equal(incoming.generationObservations[0].recordId, sourceRecord.recordId);
  assert.equal(incoming.analysisCandidates[0].recordId, sourceRecord.recordId);
  store.restore(input, 'replace');
  const restored = store.read();
  assert.deepEqual(restored.records, envelope.records);
  assert.deepEqual(restored.generationObservations, envelope.generationObservations);
  assert.deepEqual(restored.analysisCandidates, envelope.analysisCandidates);
  assert.equal(restored.records[0].analysisRuns[0].analysisRunId, restored.analysisCandidates[0].analysisRunId);
});

test('full backup rejects explicitly malformed optional collections instead of silently dropping them', () => {
  const record = Model.createRecord({ originalText: 'quiet folk song' });
  const malformed = Model.createEnvelope([record]);
  malformed.generationObservations = { unexpected: true };
  const data = new Map();
  const storage = { getItem: key => data.has(key) ? data.get(key) : null, setItem: (key, value) => data.set(key, value) };
  const store = Store.create({ storage });
  assert.throws(() => store.restore(JSON.stringify(malformed), 'replace'), /INVALID_IMPORT/);
  assert.equal(data.has(Store.KEY), false);
});


test('invalid JSON and duplicate IDs are rejected without changing existing backup', () => {
  const storage = memory();
  const store = Store.create({ storage });
  const existing = Model.createRecord({ title: 'keep existing', originalText: 'existing prompt' });
  store.saveRecord(existing);
  const before = storage.getItem(Store.KEY);

  assert.throws(() => store.restore('{broken json', 'replace'), /INVALID_JSON/);
  assert.equal(storage.getItem(Store.KEY), before);

  const duplicateRecord = Model.createEnvelope([existing, existing]);
  assert.throws(() => store.restore(JSON.stringify(duplicateRecord), 'replace'), /INVALID_IMPORT/);
  assert.equal(storage.getItem(Store.KEY), before);

  const incomingRecord = Model.createRecord({ title: 'new record', originalText: 'new prompt' });
  const duplicateObservation = Model.createEnvelope([incomingRecord]);
  duplicateObservation.generationObservations.push(
    { observationSchemaVersion:'music-prompt-observation-v1', observationId:'same_observation', recordId:incomingRecord.recordId, service:'Suno', observedAt:'2026-12-26T00:00:00.000Z' },
    { observationSchemaVersion:'music-prompt-observation-v1', observationId:'same_observation', recordId:incomingRecord.recordId, service:'Suno', observedAt:'2026-12-26T00:00:00.000Z' }
  );
  assert.throws(() => store.restore(JSON.stringify(duplicateObservation), 'merge'), /INVALID_IMPORT/);
  assert.equal(storage.getItem(Store.KEY), before);

  const duplicateCandidate = Model.createEnvelope([incomingRecord]);
  incomingRecord.analysisRuns.push({ analysisRunId:'run_duplicate_candidate', status:'received' });
  duplicateCandidate.records[0] = incomingRecord;
  const candidate = { candidateId:'same_candidate', recordId:incomingRecord.recordId, analysisRunId:'run_duplicate_candidate', status:'needs_review', sourceTextHash:incomingRecord.originalTextHash, facts:[], approvedFacts:[], approvedFactIds:[], designPatch:{} };
  duplicateCandidate.analysisCandidates.push(candidate, { ...candidate });
  assert.throws(() => store.restore(JSON.stringify(duplicateCandidate), 'merge'), /INVALID_IMPORT/);
  assert.equal(storage.getItem(Store.KEY), before);
});

test('merge restore rejects IDs already present in storage without partial writes', () => {
  const storage = memory();
  const store = Store.create({ storage });
  const existing = Model.createRecord({ originalText:'existing' });
  store.saveRecord(existing);
  const before = storage.getItem(Store.KEY);
  const incoming = Model.createEnvelope([Model.createRecord({ originalText:'new' })]);
  incoming.generationObservations.push({
    observationSchemaVersion:'music-prompt-observation-v1',
    observationId:'existing_observation',
    recordId:incoming.records[0].recordId,
    service:'Suno',
    observedAt:'2026-12-26T00:00:00.000Z'
  });
  const current = store.read();
  current.generationObservations.push({
    observationSchemaVersion:'music-prompt-observation-v1',
    observationId:'existing_observation',
    recordId:existing.recordId,
    service:'Suno',
    observedAt:'2026-12-26T00:00:00.000Z'
  });
  store.restore(JSON.stringify(current), 'replace');
  const beforeDuplicate = storage.getItem(Store.KEY);
  assert.throws(() => store.restore(JSON.stringify(incoming), 'merge'), /DUPLICATE_OBSERVATION_ID/);
  assert.equal(storage.getItem(Store.KEY), beforeDuplicate);
  assert.notEqual(beforeDuplicate, before);
});

test('explicit unsupported storage version remains rejected', () => {
 const storage=memory(),store=Store.create({storage});
 const record=Model.createRecord({originalText:'blues'});
 const unsupported={storageVersion:99,records:[record],generationObservations:[],analysisCandidates:[]};
 assert.throws(()=>store.validateImport(JSON.stringify(unsupported)),/INVALID_IMPORT/);
});

test('versioned analysis runs validate provenance, hashes and namespaced extensions', () => {
  const record = Model.createRecord({ originalText:'Three notifications' });
  const run = {
    runSchemaVersion:'music-prompt-analysis-run-v1', analysisRunId:'run_v1',
    provider:'gemini', adapterId:'music-prompt-ai-adapter', adapterVersion:'1.0.0',
    promptTemplateVersion:'music-analysis-prompt-v1', analysisSchemaVersion:'music-prompt-research-v2',
    startedAt:'2026-12-27T10:00:00.000Z', finishedAt:'2026-12-27T10:00:01.000Z',
    status:'received', modelId:null, inputHash:Model.hashText(record.originalText),
    outputHash:Model.hashText('normalized candidate'), extensions:{
      'provider.google':{schemaVersion:'google-response-v1',data:{finishReason:'STOP'}}
    }
  };
  record.analysisRuns.push(run);
  assert.equal(Validator.validateRecord(record).valid, true);
  const broken = JSON.parse(JSON.stringify(record));
  broken.analysisRuns[0].extensions['provider.google'].schemaVersion = '';
  assert.ok(Validator.validateRecord(broken).errors.some(error => error.includes('extensions.provider.google.schemaVersion')));
  const missingHash = JSON.parse(JSON.stringify(record));
  missingHash.analysisRuns[0].outputHash = null;
  assert.ok(Validator.validateRecord(missingHash).errors.some(error => error.includes('outputHash: required')));
});

test('legacy analysis run entries remain valid during additive migration', () => {
  const record = Model.createRecord({ originalText:'legacy run' });
  record.analysisRuns.push({ analysisRunId:'legacy_1', status:'received' });
  assert.equal(Validator.validateRecord(record).valid, true);
});

test('failed and timed-out versioned runs preserve failure provenance without output hash', () => {
  const record = Model.createRecord({ originalText:'failed request' });
  record.analysisRuns.push({
    runSchemaVersion:'music-prompt-analysis-run-v1', analysisRunId:'run_failed',
    provider:'gemini', adapterId:'music-prompt-ai-adapter', adapterVersion:'1.0.0',
    promptTemplateVersion:'music-analysis-prompt-v1', analysisSchemaVersion:'music-prompt-research-v2',
    startedAt:'2026-12-27T10:00:00.000Z', finishedAt:'2026-12-27T10:00:45.000Z',
    status:'timed_out', modelId:null, inputHash:Model.hashText(record.originalText),
    outputHash:null, errorCode:'AI_TIMEOUT', extensions:{}
  });
  assert.equal(Validator.validateRecord(record).valid, true);
});

test('series references and constraint facts are validated without changing v2 schema', () => {
  const record = Model.createRecord({ originalText: 'Keep the four-note piano motif.' });
  assert.equal(record.schemaVersion, 'music-prompt-research-v2');
  record.facts.push(Model.createFact({ id:'fact_constraint', category:'explicit', origin:'prompt', field:'design.constraints.vocals', value:'no vocals', sourceText:'four-note piano motif', sourceSpan:{start:9,end:30}, status:'confirmed' }));
  record.design.constraints.push({ id:'constraint_no_vocals', type:'exclusion', target:'vocals', scope:'whole_track', factId:'fact_constraint', status:'confirmed' });
  const series = Model.createSeries({ seriesId:'series_night', title:'The Night That Was Never Recorded', motifs:[{ motifId:'motif_four_note_piano', name:'Recurring four-note piano motif', instrument:'felt piano', description:'four-note recurring motif', introducedInRecordId:record.recordId, inheritanceRule:{preserveIdentity:true,allowVariation:true,variationScope:['timing','harmony']} }] });
  record.seriesRef = { seriesId:series.seriesId, motifRefs:['motif_four_note_piano'] };
  const envelope = Model.createEnvelope([record]); envelope.series.push(series);
  assert.equal(Validator.validateEnvelope(envelope).valid, true);
  const broken = JSON.parse(JSON.stringify(envelope)); broken.records[0].design.constraints[0].factId = 'missing_fact';
  assert.equal(Validator.validateEnvelope(broken).valid, false);
  const missingMotif = JSON.parse(JSON.stringify(envelope)); missingMotif.records[0].seriesRef.motifRefs = ['missing_motif'];
  assert.ok(Validator.validateEnvelope(missingMotif).errors.some(error => error.includes('unknown motif reference')));
});

test('constraints require a supported type and complete evidence fields', () => {
  const record = Model.createRecord({ originalText:'No vocals.' });
  record.design.constraints.push({ id:'bad_constraint', type:'ban', target:'', scope:null, factId:null, status:'unknown' });
  const errors = Validator.validateRecord(record).errors;
  assert.ok(errors.some(error => error.includes('constraints[0].type: invalid')));
  assert.ok(errors.some(error => error.includes('constraints[0].target: required')));
  assert.ok(errors.some(error => error.includes('constraints[0].factId: required')));
});