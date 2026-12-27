'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Model=require('../music-prompt-research-model.js');
const Analysis=require('../music-prompt-research-analysis.js');

function record(){
 const originalText='A😀B 68 BPM';
 const r=Model.createRecord({originalText});
 r.analysisRuns.push({analysisRunId:'analysis_1',status:'received'});
 return r;
}
test('unresolved candidate requires a concrete user question',()=>{
 const r=record();
 const missing=Analysis.validateCandidate({facts:[{
  id:'f_unresolved',category:'unresolved',field:'design.timeline.repeatPolicy',
  value:null,sourceText:'',sourceSpan:null
 }]},r);
 assert.equal(missing.valid,false);
 assert.ok(missing.errors.some(e=>e.includes('question: unresolved candidate requires a question')));
 const accepted=Analysis.validateCandidate({facts:[{
  id:'f_unresolved',category:'unresolved',field:'design.timeline.repeatPolicy',
  value:null,sourceText:'',sourceSpan:null,question:'Which part should repeat?'
 }]},r);
 assert.equal(accepted.valid,true);
});
test('candidate rejects invalid explicit source span',()=>{
 const r=record();
 const result=Analysis.validateCandidate({facts:[{id:'f1',category:'explicit',field:'tempo',value:68,sourceText:'68 BPM',sourceSpan:{start:2,end:8}}]},r);
 assert.equal(result.valid,false);
});
test('candidate requires explicit evidence to match original prompt',()=>{
 const r=record();
 const result=Analysis.validateCandidate({facts:[{id:'f1',category:'explicit',field:'tempo',value:68,sourceText:'wrong',sourceSpan:{start:4,end:10}}]},r);
 assert.equal(result.valid,false);
});
test('candidate keeps AI suggestions pending review',()=>{
 const r=record(),run=r.analysisRuns[0];
 const c=Analysis.createCandidate({facts:[{id:'f_ai',category:'interpretation',field:'genre',value:'folk'}]},run,r);
 assert.equal(c.status,'needs_review');
 const f=Analysis.approveFact(r,c,'f_ai',Model);
 assert.equal(f.status,'needs_review');
 assert.equal(f.origin,'ai_analysis');
});
test('AI fact can only be confirmed with explicit user approval',()=>{
 const r=record(),run=r.analysisRuns[0];
 const c=Analysis.createCandidate({facts:[{id:'f_ai',category:'suggestion',field:'mood',value:'nostalgic'}]},run,r);
 const imported=Analysis.approveFact(r,c,'f_ai',Model);
 assert.throws(()=>Analysis.setFactStatus(r,imported.id,'confirmed'),/USER_APPROVAL_REQUIRED/);
 Analysis.setFactStatus(r,imported.id,'confirmed','user');
 assert.equal(r.facts.find(f=>f.id===imported.id).evidence.userApproved,true);
});
test('candidate cannot be approved after source prompt hash changes',()=>{
 const r=record(),run=r.analysisRuns[0];
 const c=Analysis.createCandidate({facts:[{id:'f_ai',category:'interpretation',field:'genre',value:'folk'}]},run,r);
 r.originalText+=' changed';
 assert.throws(()=>Analysis.approveFact(r,c,'f_ai',Model),/SOURCE_TEXT_CHANGED/);
});
test('generation observation is separate from analysis run',()=>{
 const o=Analysis.createObservation({recordId:'mpr1',service:'Suno',generationUrl:'https://suno.com/song/example',listeningEvaluation:'quiet vocal'});
 assert.equal(o.service,'Suno');
 assert.equal(o.listeningEvaluation,'quiet vocal');
 assert.ok(o.observationId);
 assert.equal(o.analysisRunId,undefined);
});

test('answered unresolved question creates confirmed user-answer fact and maps design',()=>{
 const r=record();
 const unresolved=Model.createFact({id:'fact_repeat_question',category:'unresolved',origin:'prompt',field:'design.timeline.repeatPolicy',value:null,status:'needs_review'});
 r.facts.push(unresolved);
 r.unresolved.push({id:'question_repeat',factId:unresolved.id,targetPath:'design.timeline.repeatPolicy',question:'Repeat which scope?',options:['bar-12-only','whole-12-bars'],answer:null,answeredAt:null,answerSource:null,resolvedFactId:null,answerEvidence:null,status:'needs_review'});
 const answer=Analysis.resolveUnresolved(r,'question_repeat','whole-12-bars',Model);
 assert.equal(answer.origin,'user_answer');
 assert.equal(r.unresolved[0].status,'resolved');
 assert.equal(r.design.timeline.repeatPolicy.value,'whole-12-bars');
 assert.equal(r.design.timeline.repeatPolicy.factId,answer.id);
});
test('confirmed AI fact maps design only after explicit user approval',()=>{
 const r=record(),run=r.analysisRuns[0];
 const c=Analysis.createCandidate({facts:[{id:'f_ai',category:'interpretation',field:'design.basic.genre',value:'folk'}]},run,r);
 const fact=Analysis.approveFact(r,c,'f_ai',Model);
 assert.equal(r.design.basic.genre,undefined);
 Analysis.setFactStatus(r,fact.id,'confirmed','user');
 assert.equal(r.design.basic.genre.value,'folk');
 assert.equal(r.design.basic.genre.factId,fact.id);
});

test('envelope rejects AI candidate facts without IDs and invalid source spans',()=>{
 const r=record();
 const envelope=Model.createEnvelope([r]);
 envelope.analysisCandidates=[{
  candidateId:'candidate_1',recordId:r.recordId,analysisRunId:'analysis_1',
  sourceTextHash:r.originalTextHash,status:'needs_review',
  facts:[{category:'interpretation',field:'design.basic.genre',value:'folk',sourceText:'wrong',sourceSpan:{start:4,end:10}}],
  approvedFactIds:[]
 }];
 const result=require('../music-prompt-research-validator.js').validateEnvelope(envelope);
 assert.equal(result.valid,false);
 assert.ok(result.errors.some(e=>e.includes('.id: required')));
 assert.ok(result.errors.some(e=>e.includes('sourceText: does not match original prompt')));
});
test('envelope rejects AI candidate source hash mismatch and unsupported direct design patches',()=>{
 const r=record();
 const envelope=Model.createEnvelope([r]);
 envelope.analysisCandidates=[{
  candidateId:'candidate_2',recordId:r.recordId,analysisRunId:'analysis_1',
  sourceTextHash:'fnv1a32:00000000',status:'needs_review',
  facts:[{id:'f1',category:'interpretation',field:'design.basic.genre',value:'folk'}],
  approvedFactIds:[],designPatch:{theory:{tempoBpm:120}}
 }];
 const result=require('../music-prompt-research-validator.js').validateEnvelope(envelope);
 assert.equal(result.valid,false);
 assert.ok(result.errors.some(e=>e.includes('sourceTextHash')));
 assert.ok(result.errors.some(e=>e.includes('direct patches are unsupported')));
});

test('approved candidate fact keeps a distinct ID from the imported record fact',()=>{
 const r=record(),run=r.analysisRuns[0];
 const c=Analysis.createCandidate({facts:[{id:'candidate_fact_1',category:'interpretation',field:'genre',value:'folk'}]},run,r,Model);
 const imported=Analysis.approveFact(r,c,'candidate_fact_1',Model);
 assert.notEqual(imported.id,'candidate_fact_1');
 assert.deepEqual(c.approvedFacts[0],{candidateFactId:'candidate_fact_1',factId:imported.id,approvedAt:c.approvedFacts[0].approvedAt});
 assert.deepEqual(c.approvedFactIds,[imported.id]);
});

test('candidate rejects non-empty direct design patches before persistence',()=>{
 const r=record(),run=r.analysisRuns[0];
 const payload={facts:[{id:'f_ai',category:'suggestion',field:'design.theory.tempoBpm',value:68}],designPatch:{theory:{tempoBpm:68}}};
 const checked=Analysis.validateCandidate(payload,r);
 assert.equal(checked.valid,false);
 assert.ok(checked.errors.some(e=>e.includes('direct patches are unsupported')));
 assert.throws(()=>Analysis.createCandidate(payload,run,r,Model),/INVALID_ANALYSIS_CANDIDATE/);
});

test('design paths create and update stable-ID array entries without string-key array properties',()=>{
 const r=record();
 Analysis.setDesignValue(r,'design.instruments.instrument_accordion',{name:'アコーディオン',attributes:{register:'mid'},roles:[],relationships:[]},'fact_instrument');
 Analysis.setDesignValue(r,'design.instruments.instrument_accordion.attributes.register','low','fact_register');
 Analysis.setDesignValue(r,'design.soundSources.sound_bell',{name:'鐘',sourceKind:{value:null,state:'unspecified'}},'fact_bell');
 Analysis.setDesignValue(r,'design.timeline.sectionDefinitions.section_chorus',{name:'Chorus'},'fact_chorus');
 assert.equal(r.design.instruments.length,1);
 assert.equal(r.design.instruments[0].id,'instrument_accordion');
 assert.equal(r.design.instruments[0].presenceFactId,'fact_instrument');
 assert.equal(r.design.instruments[0].presenceStatus,'needs_review');
 assert.equal(r.design.instruments[0].attributes.register.value,'low');
 assert.equal(r.design.soundSources[0].id,'sound_bell');
 assert.equal(r.design.soundSources[0].factId,'fact_bell');
 assert.equal(r.design.timeline.sectionDefinitions[0].id,'section_chorus');
 assert.equal(r.design.timeline.sectionDefinitions[0].name,'Chorus');
 assert.equal(Object.keys(r.design.instruments).includes('instrument_accordion'),false);
});

test('scalar facts map to named sound and instrument collection items with fact references',()=>{
 const r=record();
 Analysis.setDesignValue(r,'design.instruments.instrument_accordion','アコーディオン','fact_accordion');
 Analysis.setDesignValue(r,'design.soundSources.sound_ship_creak','船の軋み','fact_ship_creak');
 Analysis.setDesignValue(r,'design.timeline.sectionDefinitions.section_intro','Intro','fact_intro');
 assert.deepEqual(r.design.instruments[0],{id:'instrument_accordion',name:'アコーディオン',presenceFactId:'fact_accordion',presenceStatus:'needs_review'});
 assert.deepEqual(r.design.soundSources[0],{id:'sound_ship_creak',name:'船の軋み',factId:'fact_ship_creak'});
 assert.deepEqual(r.design.timeline.sectionDefinitions[0],{id:'section_intro',name:'Intro',factId:'fact_intro'});
});

test('AI instrument presence remains an interpretation reference, not explicit existence',()=>{
 const r=record(),run=r.analysisRuns[0];
 const c=Analysis.createCandidate({facts:[{id:'f_instrument',category:'interpretation',field:'design.instruments.instrument_accordion',value:{name:'アコーディオン',attributes:{},roles:[],relationships:[]}}]},run,r,Model);
 const fact=Analysis.approveFact(r,c,'f_instrument',Model);
 Analysis.setFactStatus(r,fact.id,'confirmed','user');
 const item=r.design.instruments[0];
 assert.equal(item.name,'アコーディオン');
 assert.equal(item.presenceFactId,fact.id);
 assert.equal(item.presenceStatus,'confirmed');
 assert.equal(item.existenceFactId,undefined);
 assert.equal(require('../music-prompt-research-validator.js').validateRecord(r).valid,true);
});
test('explicit instrument presence uses existenceFactId',()=>{
 const r=record();
 const fact=Model.createFact({id:'f_instrument_explicit',category:'explicit',origin:'user_edit',field:'design.instruments.instrument_accordion',value:{name:'アコーディオン'},sourceText:'68 BPM',sourceSpan:{start:4,end:10},status:'confirmed'});
 r.facts.push(fact);
 Analysis.applyFactToDesign(r,fact);
 assert.equal(r.design.instruments[0].existenceFactId,fact.id);
 assert.equal(r.design.instruments[0].presenceFactId,undefined);
 assert.equal(require('../music-prompt-research-validator.js').validateRecord(r).valid,true);
});

test('rejecting an AI instrument presence fact updates the design reference status',()=>{
 const r=record(),run=r.analysisRuns[0];
 const c=Analysis.createCandidate({facts:[{id:'f_presence',category:'interpretation',field:'design.instruments.instrument_accordion',value:{name:'アコーディオン',attributes:{},roles:[],relationships:[]}}]},run,r,Model);
 const fact=Analysis.approveFact(r,c,'f_presence',Model);
 Analysis.setFactStatus(r,fact.id,'confirmed','user');
 Analysis.setFactStatus(r,fact.id,'rejected','user');
 assert.equal(r.design.instruments[0].presenceStatus,'rejected');
 assert.equal(require('../music-prompt-research-validator.js').validateRecord(r).valid,true);
});

test('candidate cannot attach quoted prompt evidence without a source span',()=>{
 const r=record();
 const checked=Analysis.validateCandidate({facts:[{
  id:'f_unspanned_quote',category:'interpretation',field:'design.basic.genre',
  value:'folk',sourceText:'A😀B',sourceSpan:null
 }]},r);
 assert.equal(checked.valid,false);
 assert.ok(checked.errors.some(e=>e.includes('sourceText requires sourceSpan')));
});
