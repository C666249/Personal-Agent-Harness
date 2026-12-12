'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict');
const {decode,pair,adapter,probe}=require('../adapters/chat.cjs');
const {completion,call}=require('../examples/host.cjs');
const utf8=x=>Buffer.from(x,'utf8');
const frame=(delta,finish_reason=null)=>'data: '+JSON.stringify({choices:[{index:0,delta,finish_reason}]})+'\r\n\r\n';
const end='data: [DONE]\r\n\r\n';
const split=data=>new Response(new ReadableStream({
  start(c) {for(const byte of utf8(data))c.enqueue(Uint8Array.of(byte));c.close();}
}),{headers:{'content-type':'text/event-stream; charset=UTF-8'}});
const start=(index,id)=>({index,id,type:'function',function:{name:'lookup_',arguments:'{"q":"'}});
const finish=(index,query)=>({index,function:{name:'song',arguments:query+'"}'}});
const input=frame({role:'assistant',reasoning_content:'opaque',tool_calls:[start(1,'b'),start(0,'a')]})+
  frame({tool_calls:[finish(0,'日🌙'),finish(1,'落')]})+frame({},'tool_calls')+
  'data: {"choices":[],"usage":{"total_tokens":37}}\r\n\r\n';

test('wire: interleaved fragments, split CRLF, UTF-8, index order, usage + exact result pairing',async()=>{
  const {message,tokens}=await decode(split(input+end),'deepseek');
  a.equal(tokens,37);
  a.equal(message.reasoning_content,'opaque');
  a.deepEqual(message.tool_calls,[call('lookup_song',{q:'日🌙'},'a'),call('lookup_song',{q:'落'},'b')]);
  const rows=[{id:'a',value:{result:'A'}},{id:'b',value:{result:'B'}}];
  const reply=pair(message,rows);
  a.deepEqual(reply.slice(1).map(x=>[x.tool_call_id,JSON.parse(x.content).result]),[['a','A'],['b','B']]);
  for (const bad of [rows.slice(1),rows.toReversed(),[rows[0],rows[0]]])a.throws(()=>pair(message,bad),/pairing/);
});
test('wire: provider-bound terminator policy; non-echo lane discards opaque text',async()=>{
  await a.rejects(decode(split(input),'deepseek'),/missing_done/);
  a.equal((await decode(split(input),'agnes')).message.reasoning_content,undefined);
  const x=await decode(completion([call('lookup_song',{q:'雨'})]),'agnes');
  a.equal(x.tokens,null);
  a.equal(x.message.tool_calls[0].function.name,'lookup_song');
});
test('wire: duplicate/holey/conflicting calls, illegal tail and incomplete stream fail closed',async()=>{
  for(const wire of [
    input.replace('"id":"b"','"id":"a"')+end,
    input.replaceAll('"index":1','"index":2')+end,
    frame({tool_calls:[start(0,'b')]})+frame({tool_calls:[{id:'c',...finish(0,'y')}]},'tool_calls')+end,
    input+end+'data: {"choices": []}\n\n',
    frame({content:'partial'})+end,
    frame({content:'truncated'},'length')+end,
    frame({tool_calls:[start(0,'b')]},'stop')+end,
    'data: {"choices":[\n\n'+end
  ]) await a.rejects(decode(split(wire),'deepseek'));
  await a.rejects(decode(split(input+end),'agnes',{limit:8}),/size/);
});
test('wire: metadata, protocol shape, stop reason, role, invalid UTF-8',async()=>{
  for (const doc of [
    {choices:[{finish_reason:'stop',message:{role:'system',content:'ok'}}]},
    {choices:[{finish_reason:'stop',message:{role:'assistant',content:'ok',refusal:'no'}}]},
    {choices:[{finish_reason:'content_filter',message:{role:'assistant',content:'ok'}}]},
    {choices:[{finish_reason:'tool_calls',message:{role:'assistant',tool_calls:[]}}]},
    {choices:[],error:{message:'error'}},
    {choices:[{finish_reason:'stop',message:{role:'assistant',content:'OK'}}],usage:{total_tokens:-1}}
  ])await a.rejects(decode(Response.json(doc),'agnes'));
  await a.rejects(decode(new Response(Uint8Array.of(0xC3,0x28),{headers:{'content-type':'application/json'}}),'agnes'));
  await a.rejects(decode(new Response('hello'),'agnes'),/content_type/);
  await a.rejects(decode(completion('hello'),'unconfigured'),/unsupported_profile/);
});
test('wire: transport status errors retain distinct causes',async()=>{
  for(const [status,code] of [[401,'auth'],[408,'timeout'],[429,'rate_limit'],[502,'upstream'],[404,'http']])
    await a.rejects(decode(new Response(null,{status}),'agnes'),{code});
});
test('wire: two-request challenge accepts only actual matching receipt, not fluent prose',async()=>{
  const config={provider:'agnes',model:'fake',route:'test/a'};
  const probeModel=correct=>adapter({...config,send:req=>{
    a.equal(req.stream,false);
    if (req.messages.at(-1).role==='user')return completion([call('check_receipt',{})]);
    return completion(correct?JSON.parse(req.messages.at(-1).content).receipt:'all done');
  }});
  a.deepEqual(await probe(probeModel(true)),{key:probeModel(true).key,requests:2,tokens:null,verified:'roundtrip_only'});
  await a.rejects(probe(probeModel(false)),/probe_echo/);
  await a.rejects(probe(adapter({...config,send:()=>completion('text only')})),/probe_call/);
  await a.rejects(probe(adapter({...config,send:()=>completion([call('check_receipt',{x:1})])})),/probe_args/);
});
test('wire: disabled thinking request on DeepSeek lane; invalid profile and oversized payload never sent',async()=>{
  let count=0;
  const config={provider:'deepseek',model:'fixture',route:'in-process',send:req=>{
    count++;
    a.equal(req.stream,true);a.equal(req.thinking.type,'disabled');
    return split(frame({content:'OK'},'stop')+end);
  }};
  a.throws(()=>adapter({...config,provider:'other'}),/profile/);
  await a.rejects(adapter({...config,limit:2}).exchange({messages:[],tools:[]}),/request_size/);
  a.equal(count,0);
  let bytes=0;
  const result=await adapter(config).exchange({messages:[],tools:[],charge:n=>bytes+=n});
  a.equal(count,1);a.ok(bytes>0);a.equal(result.message.content,'OK');
});
