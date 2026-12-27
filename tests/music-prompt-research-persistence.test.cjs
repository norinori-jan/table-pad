'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Model=require('../music-prompt-research-model.js');
const Validator=require('../music-prompt-research-validator.js');
const Store=require('../music-prompt-research-store.js');
const Analysis=require('../music-prompt-research-analysis.js');
function memory(){const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,v),_map:m};}
test('candidate and observation persist separately from research records',()=>{
 const storage=memory(),store=Store.create({storage});
 const r=Model.createRecord({originalText:'quiet folk song'});
 store.saveRecord(r);
 const run={analysisRunId:'run_1',status:'received'};r.analysisRuns.push(run);store.saveRecord(r);
 const candidate=Analysis.createCandidate({facts:[{id:'ai_fact',category:'interpretation',field:'genre',value:'folk'}]},run,r,Model);
 store.saveCandidate(candidate);
 const observation=Analysis.createObservation({recordId:r.recordId,service:'Gemini',listeningEvaluation:'soft piano'});
 store.saveObservation(observation);
 const restored=Store.create({storage});
 assert.equal(restored.listCandidates(r.recordId).length,1);
 assert.equal(restored.listObservations(r.recordId)[0].service,'Gemini');
 assert.equal(restored.list().length,1);
});
test('validator blocks a confirmed unresolved fact',()=>{
 const r=Model.createRecord({originalText:'uncertain ending'});
 r.facts.push(Model.createFact({id:'u1',category:'unresolved',origin:'prompt',field:'ending',value:'?',status:'confirmed'}));
 assert.equal(Validator.validateRecord(r).valid,false);
});
test('approved candidate fact cannot be imported twice',()=>{
 const r=Model.createRecord({originalText:'blues'}),run={analysisRunId:'run_1'};
 const c=Analysis.createCandidate({facts:[{id:'f1',category:'interpretation',field:'genre',value:'blues'}]},run,r);
 Analysis.approveFact(r,c,'f1',Model);
 assert.throws(()=>Analysis.approveFact(r,c,'f1',Model),/ALREADY_IMPORTED/);
});

test('envelope validates observations and candidates against parent records and analysis runs',()=>{
 const r=Model.createRecord({originalText:'blues'});
 r.analysisRuns.push({analysisRunId:'run_valid',status:'received'});
 const observation=Analysis.createObservation({recordId:r.recordId,service:'Suno'});
 const candidate=Analysis.createCandidate({facts:[{id:'candidate_fact',category:'interpretation',field:'genre',value:'blues'}]},{analysisRunId:'run_valid'},r,Model);
 const envelope=Model.createEnvelope([r]);envelope.generationObservations.push(observation);envelope.analysisCandidates.push(candidate);
 assert.equal(Validator.validateEnvelope(envelope).valid,true);
 const broken=JSON.parse(JSON.stringify(envelope));broken.analysisCandidates[0].recordId='missing';
 assert.equal(Validator.validateEnvelope(broken).valid,false);
});

test('observation save rejects missing schema, required fields, and non-string values',()=>{
 const storage=memory(),store=Store.create({storage});
 const r=Model.createRecord({originalText:'prompt'});store.saveRecord(r);
 assert.throws(()=>store.saveObservation({observationId:'o1',recordId:r.recordId,service:'Suno',observedAt:new Date().toISOString()}),/INVALID_OBSERVATION/);
 assert.throws(()=>store.saveObservation({observationSchemaVersion:'music-prompt-observation-v1',observationId:'o2',recordId:r.recordId,service:'Suno',observedAt:new Date().toISOString(),chordsObservation:42}),/INVALID_OBSERVATION/);
});

test('analysis result saves record and candidate in one validated envelope write',()=>{
 const storage=memory(),store=Store.create({storage});
 const r=Model.createRecord({originalText:'quiet folk song'});
 const run={analysisRunId:'run_atomic',status:'received'};
 r.analysisRuns.push(run);
 const candidate=Analysis.createCandidate({facts:[{id:'f_atomic',category:'suggestion',field:'design.genre',value:'folk'}]},run,r,Model);
 store.saveAnalysisResult(r,candidate);
 const restored=Store.create({storage});
 assert.equal(restored.get(r.recordId).analysisRuns.length,1);
 assert.equal(restored.listCandidates(r.recordId).length,1);
});
test('invalid candidate cannot leave a partially saved analysis run',()=>{
 const storage=memory(),store=Store.create({storage});
 const r=Model.createRecord({originalText:'quiet folk song'});
 r.analysisRuns.push({analysisRunId:'run_bad',status:'received'});
 const candidate={candidateId:'candidate_bad',recordId:r.recordId,analysisRunId:'run_bad',status:'needs_review',facts:[],approvedFacts:[],approvedFactIds:[],designPatch:{theory:{tempoBpm:120}}};
 assert.throws(()=>store.saveAnalysisResult(r,candidate),/INVALID_BACKUP/);
 assert.equal(store.list().length,0);
 assert.equal(store.listCandidates(r.recordId).length,0);
});

test('series persist, merge from backup, and cannot be deleted while referenced', () => {
  const storage = memory(), store = Store.create({ storage });
  const record = Model.createRecord({ originalText:'four-note piano motif' });
  const series = Model.createSeries({ seriesId:'series_night_store', title:'The Night That Was Never Recorded', motifs:[{ motifId:'motif_four_note', name:'Four-note piano motif' }] });
  record.seriesRef = { seriesId:series.seriesId, motifRefs:['motif_four_note'] };
  store.saveSeries(series);
  store.saveRecord(record);
  series.motifs[0].introducedInRecordId = record.recordId;
  store.saveSeries(series);
  assert.equal(store.listSeries()[0].seriesId, series.seriesId);
  assert.throws(() => store.deleteSeries(series.seriesId), /SERIES_IN_USE/);
  const otherStorage = memory(), otherStore = Store.create({ storage:otherStorage });
  otherStore.restore(store.backup(), 'replace');
  assert.equal(otherStore.listSeries()[0].motifs[0].motifId, 'motif_four_note');
  assert.equal(otherStore.get(record.recordId).seriesRef.seriesId, series.seriesId);
  const detached = otherStore.get(record.recordId);
  detached.seriesRef = null;
  otherStore.saveRecord(detached);
  assert.equal(otherStore.deleteSeries(series.seriesId).deleted, true);
  assert.equal(otherStore.deleteRecord(record.recordId).deleted, true);
});

test('legacy full backup without series remains readable and imports an empty series collection', () => {
  const store = Store.create({ storage:memory() });
  const record = Model.createRecord({ originalText:'legacy prompt' });
  const legacy = { storageVersion:1, records:[record], generationObservations:[], analysisCandidates:[] };
  const incoming = store.validateImport(JSON.stringify(legacy));
  assert.deepEqual(incoming.series, []);
  store.restore(JSON.stringify(legacy), 'replace');
  assert.deepEqual(store.read().series, []);
});