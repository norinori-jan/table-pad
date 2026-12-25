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
 const adapter=AI.create({});
 await assert.rejects(()=>adapter.analyze('prompt'),/AI_ENDPOINT_NOT_CONFIGURED/);
});

test('AI adapter sends the original prompt and context to the configured endpoint',async()=>{
 const original=global.fetch;
 let request;
 global.fetch=async(url,options)=>{
  request={url,options};
  return {ok:true,status:200,json:async()=>({facts:[],summary:'ok'})};
 };
 try{
  const adapter=AI.create({endpoint:'https://worker.example/analyze',getHeaders:()=>({Authorization:'Bearer test-token'})});
  const result=await adapter.analyze('原文🚢',{recordId:'record_1'});
  assert.equal(request.url,'https://worker.example/analyze');
  assert.equal(request.options.method,'POST');
  assert.equal(request.options.headers.Authorization,'Bearer test-token');
  const body=JSON.parse(request.options.body);
  assert.equal(body.originalText,'原文🚢');
  assert.equal(body.context.recordId,'record_1');
  assert.equal(result.payload.summary,'ok');
  assert.equal(result.status,'received');
 }finally{global.fetch=original;}
});

test('AI adapter rejects non-success HTTP responses',async()=>{
 const original=global.fetch;
 global.fetch=async()=>({ok:false,status:502});
 try{
  await assert.rejects(()=>AI.create({endpoint:'https://worker.example'}).analyze('prompt'),/AI_HTTP_502/);
 }finally{global.fetch=original;}
});

test('AI adapter rejects malformed response payloads',async()=>{
 const original=global.fetch;
 global.fetch=async()=>({ok:true,status:200,json:async()=>[]});
 try{
  await assert.rejects(()=>AI.create({endpoint:'https://worker.example'}).analyze('prompt'),/AI_RESPONSE_INVALID/);
 }finally{global.fetch=original;}
});
