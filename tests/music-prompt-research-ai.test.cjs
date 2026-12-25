'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const AI=require('../music-prompt-research-ai.js');

test('AI adapter refuses insecure remote endpoints before sending credentials',async()=>{
 const original=global.fetch;let called=false;
 global.fetch=async()=>{called=true;return {ok:true,status:200,json:async()=>({facts:[]})};};
 try{
  await assert.rejects(()=>AI.create({endpoint:'http://worker.example/analyze',getHeaders:()=>({Authorization:'Bearer secret'})}).analyze('prompt'),/AI_ENDPOINT_HTTPS_REQUIRED/);
  assert.equal(called,false);
 }finally{global.fetch=original;}
});

test('AI adapter permits HTTP only for local development endpoints',async()=>{
 const original=global.fetch;let called=false;
 global.fetch=async()=>{called=true;return {ok:true,status:200,json:async()=>({facts:[]})};};
 try{
  await AI.create({endpoint:'http://localhost:8787/analyze'}).analyze('prompt');
  assert.equal(called,true);
 }finally{global.fetch=original;}
});

test('AI adapter refuses to run without a configured endpoint',async()=>{
 await assert.rejects(()=>AI.create({}).analyze('prompt'),/AI_ENDPOINT_NOT_CONFIGURED/);
});

test('AI adapter sends the original prompt and context to a generic endpoint',async()=>{
 const original=global.fetch;let request;
 global.fetch=async(url,options)=>{request={url,options};return {ok:true,status:200,json:async()=>({facts:[],summary:'ok'})};};
 try{
  const result=await AI.create({endpoint:'https://worker.example/analyze',getHeaders:()=>({Authorization:'Bearer test-token'})}).analyze('原文🚢',{recordId:'record_1'});
  assert.equal(request.url,'https://worker.example/analyze');
  assert.equal(request.options.headers.Authorization,'Bearer test-token');
  const body=JSON.parse(request.options.body);
  assert.equal(body.originalText,'原文🚢');
  assert.equal(body.context.recordId,'record_1');
  assert.equal(result.payload.summary,'ok');
 }finally{global.fetch=original;}
});

test('Cloudflare Worker mode builds Gemini request and normalizes its native response',async()=>{
 const original=global.fetch;let request;
 global.fetch=async(url,options)=>{request={url,options};return {ok:true,status:200,json:async()=>({candidates:[{content:{parts:[{text:'```json\n{"summary":"ok","facts":[]}\n```'}]}}]})};};
 try{
  const result=await AI.create({transport:'cloudflare-worker',provider:'gemini',endpoint:'https://speak-native.example',getHeaders:()=>({'X-App-Token':'secret'})}).analyze('舟唄',{recordId:'r1'});
  assert.equal(request.url,'https://speak-native.example/gemini-proxy');
  assert.equal(request.options.headers['X-App-Token'],'secret');
  assert.equal(request.options.headers.Authorization,undefined);
  const body=JSON.parse(request.options.body);
  assert.equal(body.messages[0].role,'system');
  assert.equal(JSON.parse(body.messages[1].content).originalText,'舟唄');
  assert.equal(result.payload.summary,'ok');
  assert.equal(result.provider,'gemini');
 }finally{global.fetch=original;}
});

test('Cloudflare Worker mode supports Claude and OpenAI response shapes',async()=>{
 const original=global.fetch;
 try{
  for(const [provider,url,payload] of [
   ['claude','https://worker.example/claude-proxy',{content:[{type:'text',text:'{"facts":[],"summary":"claude"}'}]}],
   ['openai','https://worker.example/openai-proxy',{choices:[{message:{content:'{"facts":[],"summary":"openai"}'}}]}]
  ]){
   let calledUrl='';
   global.fetch=async(u)=>{calledUrl=u;return {ok:true,status:200,json:async()=>payload};};
   const result=await AI.create({transport:'cloudflare-worker',provider,endpoint:'https://worker.example',getHeaders:()=>({'X-App-Token':'t'})}).analyze('prompt');
   assert.equal(calledUrl,url);
   assert.equal(result.payload.summary,provider);
  }
 }finally{global.fetch=original;}
});

test('Cloudflare Worker requires app token and rejects prompts over 4000 code points',async()=>{
 const original=global.fetch;let called=false;
 global.fetch=async()=>{called=true;return {ok:true,status:200,json:async()=>({})};};
 try{
  const adapter=AI.create({transport:'cloudflare-worker',endpoint:'https://worker.example',getHeaders:()=>({})});
  await assert.rejects(()=>adapter.analyze('prompt'),/AI_WORKER_APP_TOKEN_REQUIRED/);
  const tokenAdapter=AI.create({transport:'cloudflare-worker',endpoint:'https://worker.example',getHeaders:()=>({'X-App-Token':'t'})});
  await assert.rejects(()=>tokenAdapter.analyze('🚢'.repeat(4001)),/AI_PROMPT_TOO_LONG/);
  assert.equal(called,false);
 }finally{global.fetch=original;}
});

test('Cloudflare Worker mode reports provider and malformed JSON errors',async()=>{
 const original=global.fetch;
 global.fetch=async()=>({ok:true,status:200,json:async()=>({candidates:[{content:{parts:[{text:'not json'}]}}]})});
 try{
  const adapter=AI.create({transport:'cloudflare-worker',endpoint:'https://worker.example',getHeaders:()=>({'X-App-Token':'t'})});
  await assert.rejects(()=>adapter.analyze('prompt'),/AI_RESPONSE_JSON_NOT_FOUND/);
  global.fetch=async()=>({ok:true,status:200,json:async()=>({error:{message:'invalid token'}})});
  await assert.rejects(()=>adapter.analyze('prompt'),/AI_PROVIDER_ERROR/);
 }finally{global.fetch=original;}
});

test('AI adapter rejects non-success HTTP responses',async()=>{
 const original=global.fetch;global.fetch=async()=>({ok:false,status:502});
 try{await assert.rejects(()=>AI.create({endpoint:'https://worker.example'}).analyze('prompt'),/AI_HTTP_502/);}
 finally{global.fetch=original;}
});

test('AI adapter rejects malformed response payloads',async()=>{
 const original=global.fetch;global.fetch=async()=>({ok:true,status:200,json:async()=>[]});
 try{await assert.rejects(()=>AI.create({endpoint:'https://worker.example'}).analyze('prompt'),/AI_RESPONSE_INVALID/);}
 finally{global.fetch=original;}
});
