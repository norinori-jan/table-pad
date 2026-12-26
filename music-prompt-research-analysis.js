(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.MusicPromptResearchAnalysis=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const isObject=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const clone=v=>JSON.parse(JSON.stringify(v));
function validateCandidate(payload,record){
 const errors=[];
 if(!isObject(payload))return {valid:false,errors:['candidate: object required']};
 if(!Array.isArray(payload.facts))errors.push('facts: array required');
 if(payload.designPatch!=null&&!isObject(payload.designPatch))errors.push('designPatch: object required');
 if(isObject(payload.designPatch)&&Object.keys(payload.designPatch).length)errors.push('designPatch: direct patches are unsupported; use individually reviewed facts');
 const points=Array.from(record.originalText||'');
 (Array.isArray(payload.facts)?payload.facts:[]).forEach((fact,i)=>{
  const p='facts['+i+']';
  if(!isObject(fact)){errors.push(p+': object required');return;}
  if(!['explicit','interpretation','suggestion','unresolved'].includes(fact.category))errors.push(p+'.category: invalid');
  if(fact.category==='explicit')errors.push(p+': AI candidate cannot create explicit facts');
  if(!fact.field)errors.push(p+'.field: required');
  if(fact.sourceText!=null&&typeof fact.sourceText!=='string')errors.push(p+'.sourceText: string required');
  if(fact.sourceSpan==null&&typeof fact.sourceText==='string'&&fact.sourceText.length)errors.push(p+'.sourceText: sourceText requires sourceSpan');
  if(fact.category==='unresolved'&&(!fact.question||typeof fact.question!=='string'))errors.push(p+'.question: unresolved candidate requires a question');
  if(fact.category==='suggestion'&&fact.sourceSpan!=null)errors.push(p+'.sourceSpan: suggestions must not claim prompt evidence');
  if(fact.sourceSpan!=null){
   const span=fact.sourceSpan;
   if(!Number.isInteger(span.start)||!Number.isInteger(span.end)||span.start<0||span.end<span.start||span.end>points.length)errors.push(p+'.sourceSpan: valid Unicode code-point range required');
   else if(points.slice(span.start,span.end).join('')!==String(fact.sourceText||''))errors.push(p+'.sourceText: does not match original prompt');
  }else if(fact.category==='interpretation'&&fact.sourceText)errors.push(p+'.sourceText: source text requires source span');

 });
 return {valid:errors.length===0,errors};
}
function createCandidate(payload,run,record,Model){
 const checked=validateCandidate(payload,record);if(!checked.valid){const e=new Error('INVALID_ANALYSIS_CANDIDATE');e.details=checked.errors;throw e;}
 const seen=new Set();
 const facts=payload.facts.map(fact=>{
  let id=typeof fact.id==='string'&&fact.id.trim()?fact.id.trim():(Model&&Model.id?Model.id('candidate_fact'):'candidate_fact_'+Date.now().toString(36)+Math.random().toString(36).slice(2,8));
  if(seen.has(id))throw new Error('DUPLICATE_CANDIDATE_FACT_ID');
  seen.add(id);
  return Object.assign({},clone(fact),{id});
 });
 return {candidateId:'candidate_'+Date.now().toString(36)+Math.random().toString(36).slice(2,8),recordId:record.recordId,analysisRunId:run.analysisRunId,createdAt:new Date().toISOString(),status:'needs_review',facts,approvedFacts:[],approvedFactIds:[],designPatch:clone(payload.designPatch||{}),summary:String(payload.summary||''),sourceTextHash:record.originalTextHash};
}
function approveFact(record,candidate,factId,Model){
 const fact=candidate.facts.find(f=>f.id===factId);if(!fact)throw new Error('CANDIDATE_FACT_NOT_FOUND');
 if(candidate.status==='rejected')throw new Error('CANDIDATE_REJECTED');
 candidate.approvedFacts=Array.isArray(candidate.approvedFacts)?candidate.approvedFacts:[];
 if(candidate.approvedFacts.some(item=>item.candidateFactId===factId))throw new Error('CANDIDATE_FACT_ALREADY_IMPORTED');
 if(Model.hashText(record.originalText)!==candidate.sourceTextHash)throw new Error('SOURCE_TEXT_CHANGED');
 const newFact=Model.createFact({id:Model.id('fact'),category:fact.category,origin:'ai_analysis',field:fact.field,value:fact.value,sourceText:fact.sourceText||'',sourceSpan:fact.sourceSpan||null,confidence:fact.confidence||'medium',status:'needs_review',analysisRunId:candidate.analysisRunId,note:fact.note||''});
 if(record.facts.some(f=>f.id===newFact.id))throw new Error('DUPLICATE_FACT_ID');
 record.facts.push(newFact);
 if(newFact.category==='unresolved'&&fact.question)Model.addUnresolved(record,{factId:newFact.id,targetPath:newFact.field,question:fact.question,options:Array.isArray(fact.options)?fact.options:[],impacts:Array.isArray(fact.impacts)?fact.impacts:[]});
 candidate.approvedFacts.push({candidateFactId:factId,factId:newFact.id,approvedAt:new Date().toISOString()});
 candidate.approvedFactIds=candidate.approvedFacts.map(item=>item.factId);
 candidate.status=candidate.approvedFacts.length===candidate.facts.length?'approved':'partially_approved';
 record.updatedAt=new Date().toISOString();return newFact;
}
function setFactStatus(record,factId,status,approvedBy){
 if(!['confirmed','needs_review','rejected'].includes(status))throw new Error('INVALID_FACT_STATUS');
 const fact=record.facts.find(f=>f.id===factId);if(!fact)throw new Error('FACT_NOT_FOUND');
 if(status==='confirmed'&&fact.category!=='explicit'&&approvedBy!=='user')throw new Error('USER_APPROVAL_REQUIRED');
 if(status==='confirmed'&&fact.category==='unresolved')throw new Error('UNRESOLVED_FACT_CANNOT_BE_CONFIRMED');
 fact.status=status;
 if(status==='confirmed'&&fact.category!=='explicit')fact.evidence={userApproved:true,approvedAt:new Date().toISOString(),approvedBy:'user'};
 if(status==='confirmed'&&fact.field&&fact.field.startsWith('design.'))applyFactToDesign(record,fact);
 else syncDesignFactStatus(record.design,fact.id,status);

 record.updatedAt=new Date().toISOString();return fact;
}
function syncDesignFactStatus(node,factId,status){
 if(!node||typeof node!=='object')return;
 if(Array.isArray(node)){node.forEach(item=>syncDesignFactStatus(item,factId,status));return;}
 if(node.factId===factId||node.presenceFactId===factId||node.existenceFactId===factId){
  if(node.factId===factId)node.status=status;
  if(node.presenceFactId===factId)node.presenceStatus=status;
  if(node.existenceFactId===factId)node.existenceStatus=status;
 }
 Object.keys(node).forEach(key=>syncDesignFactStatus(node[key],factId,status));
}
function setDesignValue(record,path,value,factId){
 if(typeof path!=='string'||!path.startsWith('design.'))return false;
 const parts=path.slice(7).split('.');
 const forbidden=new Set(['__proto__','prototype','constructor']);
 if(!parts.length||parts.some(p=>!p||forbidden.has(p)||!/^([A-Za-z_$][A-Za-z0-9_$-]*|[0-9]+)$/.test(p)))throw new Error('INVALID_DESIGN_PATH');
 const collections=new Set(['instruments','soundSources','sectionDefinitions','occurrences','roles','relationships','instrumentRelations','emotionArc','chordProgression','development','solos','phrases','storyTimeline','recordingTextures']);
 const identityFor=collection=>collection==='occurrences'?'occurrenceId':collection==='roles'?'roleId':collection==='relationships'?'relationshipId':'id';
 let node=record.design,collection=null;
 for(let i=0;i<parts.length-1;i++){
  const key=parts[i];
  if(Array.isArray(node)){
   if(/^\d+$/.test(key)){
    const index=Number(key);
    if(index>node.length)throw new Error('DESIGN_ARRAY_INDEX_OUT_OF_RANGE');
    if(node[index]==null)node[index]={};
    node=node[index];collection=null;
   }else{
    const idKey=identityFor(collection),found=node.find(item=>item&&item[idKey]===key);
    if(found)node=found;
    else{const item={[idKey]:key};node.push(item);node=item;}
    collection=null;
   }
  }else{
   if(node[key]==null)node[key]=collections.has(key)?[]:{};
   if(typeof node[key]!=='object'||node[key]===null)throw new Error('DESIGN_PATH_CONFLICT');
   collection=Array.isArray(node[key])?key:null;
   node=node[key];
  }
 }
 const last=parts[parts.length-1];
 if(Array.isArray(node)){
  if(/^\d+$/.test(last)){
   const index=Number(last);
   if(index>node.length)throw new Error('DESIGN_ARRAY_INDEX_OUT_OF_RANGE');
   if(node[index]==null)node[index]={};
   if(!isObject(value))throw new Error('DESIGN_ARRAY_ITEM_REQUIRES_OBJECT');
   Object.assign(node[index],clone(value));
   if(factId)node[index].factId=factId;
   return true;
  }
  const idKey=identityFor(collection);
  let item=node.find(entry=>entry&&entry[idKey]===last);
  if(!item){item={[idKey]:last};node.push(item);}
  if(isObject(value)){
   Object.assign(item,clone(value));
   item[idKey]=last;
   if(factId){
    if(collection==='instruments'){
     const sourceFact=Array.isArray(record.facts)?record.facts.find(f=>f&&f.id===factId):null;
     if(sourceFact&&sourceFact.category==='explicit'){item.existenceFactId=factId;delete item.presenceFactId;delete item.presenceStatus;}
     else{item.presenceFactId=factId;item.presenceStatus=sourceFact?sourceFact.status:'needs_review';}
    }else item.factId=factId;
   }
   return true;
  }
  if(collection==='instruments'){
   item.name=clone(value);
   if(factId){
    const sourceFact=Array.isArray(record.facts)?record.facts.find(f=>f&&f.id===factId):null;
    if(sourceFact&&sourceFact.category==='explicit'){item.existenceFactId=factId;delete item.presenceFactId;delete item.presenceStatus;}
    else{item.presenceFactId=factId;item.presenceStatus=sourceFact?sourceFact.status:'needs_review';}
   }
  }else if(collection==='soundSources'){
   item.name=clone(value);
   if(factId)item.factId=factId;
  }else if(collection==='sectionDefinitions'){
   item.name=clone(value);
   if(factId)item.factId=factId;
  }else{
   item.value=clone(value);
   if(factId)item.factId=factId;
  }
  return true;
 }
 const existing=node[last];
 if(isObject(existing)&&('value'in existing||'state'in existing||'factId'in existing)){
  existing.value=clone(value);existing.state='specified';existing.factId=factId;existing.status='confirmed';
 }else node[last]={value:clone(value),state:'specified',factId,status:'confirmed'};
 return true;
}
function applyFactToDesign(record,fact){
 if(!fact||typeof fact.field!=='string')return false;
 return setDesignValue(record,fact.field,fact.value,fact.id);
}
function resolveUnresolved(record,unresolvedId,answer,Model){
 const item=(record.unresolved||[]).find(q=>q.id===unresolvedId);
 if(!item)throw new Error('UNRESOLVED_NOT_FOUND');
 if(item.status!=='needs_review')throw new Error('UNRESOLVED_ALREADY_RESOLVED');
 const text=String(answer==null?'':answer).trim();if(!text)throw new Error('ANSWER_REQUIRED');
 const source=(record.facts||[]).find(f=>f.id===item.factId);
 if(!source||source.category!=='unresolved'||source.status!=='needs_review')throw new Error('UNRESOLVED_SOURCE_FACT_INVALID');
 const answeredAt=new Date().toISOString();
 const fact=Model.createFact({category:'explicit',origin:'user_answer',field:item.targetPath||source.field,value:text,status:'confirmed',confidence:'high',evidence:{answerSource:'user',unresolvedId:item.id,answerText:text,answeredAt}});
 fact.answerEvidence={unresolvedId:item.id,answeredAt,answerSource:'user',answerText:text};
 record.facts.push(fact);
 item.answer=text;item.answeredAt=answeredAt;item.answerSource='user';item.resolvedFactId=fact.id;
 item.answerEvidence={questionId:item.id,answerText:text,answeredAt};
 item.status='resolved';
 if(item.targetPath)setDesignValue(record,item.targetPath,text,fact.id);
 record.updatedAt=answeredAt;
 if(Model.addRevision)Model.addRevision(record,'未確定事項への回答',null,{unresolvedId:item.id,factId:fact.id,value:text},'user');
 return fact;
}
function createObservation(input){
 input=input||{};return {observationSchemaVersion:'music-prompt-observation-v1',observationId:'obs_'+Date.now().toString(36)+Math.random().toString(36).slice(2,8),recordId:input.recordId||null,service:input.service||'unknown',generationId:input.generationId||null,generationUrl:input.generationUrl||null,observedAt:input.observedAt||new Date().toISOString(),title:input.title||'',lyricsObservation:input.lyricsObservation||'',melodyObservation:input.melodyObservation||'',chorusObservation:input.chorusObservation||'',chordsObservation:input.chordsObservation||'',rhythmObservation:input.rhythmObservation||'',instrumentObservation:input.instrumentObservation||'',listeningEvaluation:input.listeningEvaluation||'',notes:input.notes||''};
}
return {validateCandidate,createCandidate,approveFact,setFactStatus,setDesignValue,applyFactToDesign,resolveUnresolved,createObservation};
});