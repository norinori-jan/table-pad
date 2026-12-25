(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.MusicPromptResearchAnalysis=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const isObject=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const clone=v=>JSON.parse(JSON.stringify(v));
function validateCandidate(payload,record){
 const errors=[];
 if(!isObject(payload))return {valid:false,errors:['candidate: object required']};
 if(!Array.isArray(payload.facts))errors.push('facts: array required');
 if(payload.designPatch!=null&&!isObject(payload.designPatch))errors.push('designPatch: object required');
 const points=Array.from(record.originalText||'');
 (Array.isArray(payload.facts)?payload.facts:[]).forEach((fact,i)=>{
  const p='facts['+i+']';
  if(!isObject(fact)){errors.push(p+': object required');return;}
  if(!['explicit','interpretation','suggestion','unresolved'].includes(fact.category))errors.push(p+'.category: invalid');
  if(!fact.field)errors.push(p+'.field: required');
  if(fact.category==='explicit'){
   const span=fact.sourceSpan;
   if(!span||!Number.isInteger(span.start)||!Number.isInteger(span.end)||span.start<0||span.end<span.start||span.end>points.length)errors.push(p+'.sourceSpan: valid Unicode code-point range required');
   else if(points.slice(span.start,span.end).join('')!==String(fact.sourceText||''))errors.push(p+'.sourceText: does not match original prompt');
  }
  if(fact.category!=='explicit'&&fact.sourceSpan!=null)errors.push(p+'.sourceSpan: only explicit facts may cite prompt spans');
 });
 return {valid:errors.length===0,errors};
}
function createCandidate(payload,run,record){
 const checked=validateCandidate(payload,record);if(!checked.valid){const e=new Error('INVALID_ANALYSIS_CANDIDATE');e.details=checked.errors;throw e;}
 return {candidateId:'candidate_'+Date.now().toString(36)+Math.random().toString(36).slice(2,8),recordId:record.recordId,analysisRunId:run.analysisRunId,createdAt:new Date().toISOString(),status:'needs_review',facts:clone(payload.facts),designPatch:clone(payload.designPatch||{}),summary:String(payload.summary||''),sourceTextHash:record.originalTextHash};
}
function approveFact(record,candidate,factId,Model){
 const fact=candidate.facts.find(f=>f.id===factId);if(!fact)throw new Error('CANDIDATE_FACT_NOT_FOUND');
 if(candidate.status==='rejected')throw new Error('CANDIDATE_REJECTED');
 if(candidate.approvedFactIds&&candidate.approvedFactIds.includes(factId))throw new Error('CANDIDATE_FACT_ALREADY_IMPORTED');
 if(Model.hashText(record.originalText)!==candidate.sourceTextHash)throw new Error('SOURCE_TEXT_CHANGED');
 const newFact=Model.createFact({id:fact.id,category:fact.category,origin:'ai',field:fact.field,value:fact.value,sourceText:fact.sourceText||'',sourceSpan:fact.sourceSpan||null,confidence:fact.confidence||'medium',status:'needs_review',analysisRunId:candidate.analysisRunId,note:fact.note||''});
 if(record.facts.some(f=>f.id===newFact.id))throw new Error('DUPLICATE_FACT_ID');
 record.facts.push(newFact);candidate.approvedFactIds=Array.isArray(candidate.approvedFactIds)?candidate.approvedFactIds:[];candidate.approvedFactIds.push(factId);record.updatedAt=new Date().toISOString();return newFact;
}
function setFactStatus(record,factId,status,approvedBy){
 if(!['confirmed','needs_review','rejected'].includes(status))throw new Error('INVALID_FACT_STATUS');
 const fact=record.facts.find(f=>f.id===factId);if(!fact)throw new Error('FACT_NOT_FOUND');
 if(status==='confirmed'&&fact.category!=='explicit'&&approvedBy!=='user')throw new Error('USER_APPROVAL_REQUIRED');
 if(status==='confirmed'&&fact.category==='unresolved')throw new Error('UNRESOLVED_FACT_CANNOT_BE_CONFIRMED');
 fact.status=status;if(status==='confirmed'&&fact.category!=='explicit')fact.evidence={userApproved:true,approvedAt:new Date().toISOString(),approvedBy:'user'};
 record.updatedAt=new Date().toISOString();return fact;
}
function createObservation(input){
 input=input||{};return {observationId:'obs_'+Date.now().toString(36)+Math.random().toString(36).slice(2,8),recordId:input.recordId||null,service:input.service||'unknown',generationId:input.generationId||null,generationUrl:input.generationUrl||null,observedAt:input.observedAt||new Date().toISOString(),title:input.title||'',lyricsObservation:input.lyricsObservation||'',melodyObservation:input.melodyObservation||'',chorusObservation:input.chorusObservation||'',rhythmObservation:input.rhythmObservation||'',instrumentObservation:input.instrumentObservation||'',listeningEvaluation:input.listeningEvaluation||'',notes:input.notes||''};
}
return {validateCandidate,createCandidate,approveFact,setFactStatus,createObservation};
});