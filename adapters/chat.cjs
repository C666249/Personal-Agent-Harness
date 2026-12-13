'use strict';
// A small Chat Completions codec. No credentials, routing, retries or business calls here.
const {nonce}=require('../runtime/platform.cjs');
const fail = code => { throw Object.assign(Error(code), {code}); };
const profiles = Object.freeze({
  deepseek: {stream:true, requireDone:true, echo:true, tools:true, thinking:'disabled'},
  agnes: {stream:false, requireDone:false, echo:false, tools:true}
});
for (const p of Object.values(profiles)) Object.freeze(p);
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const trusted=new WeakSet([profiles]);
// Per-host immutable catalogues. Unknown wire formats need a separate codec;
// a profile adapts Chat Completions flags, not arbitrary provider protocols.
function createProfiles(extra) {
  if(!record(extra))fail('profile');
  const catalog={...profiles};
  for (const [name,p] of Object.entries(extra)) {
    if (!/^[a-z][a-z0-9_-]{0,63}$/.test(name)||name in catalog||!record(p)||
        Object.keys(p).some(k=>!['stream','requireDone','echo','tools','thinking'].includes(k))||
        ['stream','requireDone','echo','tools'].some(k=>typeof p[k]!=='boolean')||
        (p.thinking!==undefined&&p.thinking!=='disabled'))fail('profile');
    catalog[name]=Object.freeze({...p});
  }
  trusted.add(catalog);
  return Object.freeze(catalog);
}
const id = x => typeof x === 'string' && x.length <= 256 && x.trim() === x && x.length > 0;

// Parse only after transport integrity is proved. JSON.parse itself accepts duplicate keys;
// scan syntactically valid JSON for semantic duplicate names (including escaped spellings).
function parse(s) {
  let value;
  try {value=JSON.parse(s);} catch {fail('bad_json');}
  const stack=[];
  for (const token of s.matchAll(/"(?:\\.|[^"\\])*"\s*:?|[[\]{}]/g)) {
    const t=token[0];
    if (t==='{' || t==='[') {
      if (stack.length>=32) fail('depth');
      stack.push(new Set());
    } else if (t==='}' || t===']') stack.pop();
    else if(t.endsWith(':')) {
      const name=JSON.parse(t.slice(0,-1)),names=stack.at(-1);
      if(names.has(name))fail('duplicate_key');
      names.add(name);
    }
  }
  return value;
}
async function decode(response, name, {limit=512000,profiles:catalog=profiles}={}) {
  if (!trusted.has(catalog)||!Object.hasOwn(catalog,name)) fail('unsupported_profile');
  const profile=catalog[name];
  if (!response.ok) {
    await response.body?.cancel().catch(()=>{});
    fail(({429:'rate_limit',408:'timeout',401:'auth',403:'auth'})[response.status] ||
       (response.status >= 500 ? 'upstream' : 'http'));
  }
  const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  const sse = mime === 'text/event-stream';
  if (!sse && mime !== 'application/json') fail('content_type');
  if (!response.body) fail('no_body');
  // Strict byte decoding before parsing. Bound the entire response, including comments.
  const decoder = new TextDecoder('utf-8', {fatal:true});
  let length=0, buffer='', text='', opaque='', finish=null, done=false, tokens=null;
  let data=[];
  const calls=new Map();
  function packet(p) {
    if (!record(p) || p.error || !Array.isArray(p.choices)) fail('envelope');
    if (p.usage?.total_tokens != null) {
      if (!Number.isSafeInteger(p.usage.total_tokens) || p.usage.total_tokens<0) fail('usage');
      tokens=p.usage.total_tokens;
    }
    if (!p.choices.length && record(p.usage) && sse) return;
    const c=p.choices[0], delta=sse ? c?.delta : c?.message;
    if (p.choices.length!==1 || (c?.index ?? 0)!==0 || finish!==null ||
        !record(delta) || (!sse && delta.role!=='assistant') ||
        (delta.role!=null && delta.role!=='assistant') || delta.refusal || delta.function_call) fail('choice');
    if (delta.content!=null) {
      if (typeof delta.content!=='string') fail('content');
      text+=delta.content;
    }
    if (delta.reasoning_content!=null) {
      if (typeof delta.reasoning_content!=='string') fail('opaque');
      if (profile.echo) opaque+=delta.reasoning_content;
    }
    if (delta.tool_calls!=null && !Array.isArray(delta.tool_calls)) fail('calls');
    for (const [n,f] of (delta.tool_calls||[]).entries()) {
      if (!record(f)) fail('fragment');
      const i=sse ? f.index : n;
      if (!Number.isSafeInteger(i) || i<0 || i>=12 || (!sse && f.index!=null && f.index!==n)) fail('index');
      const call=calls.get(i)||{function:{name:'',arguments:''}};
      if (f.type!=null) {
        if (f.type!=='function') fail('call_type');
        call.type='function';
      }
      if (f.id!=null) {
        if (!id(f.id) || (call.id && call.id!==f.id)) fail('conflicting_id');
        call.id=f.id;
      }
      if (f.function!=null && !record(f.function)) fail('function');
      for (const key of ['name','arguments']) {
        if (f.function?.[key]!=null) {
          if (typeof f.function[key]!=='string') fail('fragment_type');
          call.function[key]+=f.function[key];
        }
      }
      if (call.function.arguments.length>32000 || call.function.name.length>64) fail('size');
      calls.set(i,call);
    }
    if (c.finish_reason!=null) finish=c.finish_reason;
  }
  function line(s) {
    if (done && s.trim()) fail('trailing');
    if (s.startsWith('data:')) data.push(s.slice(5).replace(/^ /,''));
    if (!s && data.length) {
      const body=data.join('\n'); data=[];
      if (body.trim()==='[DONE]') done=true;
      else packet(parse(body));
    }
  }
  for await (const bytes of response.body) {
    if ((length+=bytes.byteLength)>limit) fail('size');
    buffer+=decoder.decode(bytes,{stream:true});
    if (sse) {
      const rows=buffer.split(/\r?\n/); buffer=rows.pop();
      for (const row of rows) line(row);
    }
  }
  buffer+=decoder.decode();
  if (sse) {
    if (buffer) line(buffer);
    line('');
    if (!done && profile.requireDone) fail('missing_done');
  } else packet(parse(buffer));
  if (finish!==(calls.size?'tool_calls':'stop') || (!calls.size && !text.trim())) fail('finish');
  if (!profile.tools&&calls.size) fail('tools_unavailable');
  const ids=new Set(), ordered=[];
  for (let i=0;i<calls.size;i++) {
    const c=calls.get(i);
    if (!c || !id(c.id) || ids.has(c.id) || c.type!=='function' ||
        !/^[A-Za-z_][A-Za-z0-9_-]*$/.test(c.function.name) || !c.function.arguments.trim()) fail('bad_call');
    ids.add(c.id); ordered.push(c);
  }
  const message={role:'assistant',content:text||null};
  if (ordered.length) {
    message.tool_calls=ordered;
    if (opaque) message.reasoning_content=opaque; // same exchange sequence only; never persist
  }
  return {message,tokens};
}

function pair(message,results) {
  const calls=message.tool_calls;
  if (!Array.isArray(calls) || !calls.length || calls.length!==results.length ||
      new Set(calls.map(x=>x.id)).size!==calls.length) fail('pairing');
  return [message,...calls.map((call,i)=>{
    if (!id(call.id) || results[i].id!==call.id || !record(results[i].value)) fail('pairing');
    return {role:'tool',tool_call_id:call.id,content:JSON.stringify(results[i].value)};
  })];
}

// The host supplies the trusted, fixed transport. One exchange == one physical attempt.
// Use a new instance for any change in provider/account/model/URL. Never share frames.
function adapter({provider,model,route,send,limit=100000,profiles:catalog=profiles}) {
  if (!trusted.has(catalog)||!id(provider)||!Object.hasOwn(catalog,provider)||
      !id(model)||!id(route)||typeof send!=='function'||!Number.isSafeInteger(limit)||limit<1) fail('profile');
  const profile=catalog[provider];
  // Keep original route keys for V0.2; custom profile changes require a new task.
  const identity=[provider,model,route];
  if (!Object.hasOwn(profiles,provider)) identity.push(profile.stream,profile.requireDone,
    profile.echo,profile.tools,profile.thinking??null);
  const key=JSON.stringify(identity);
  async function exchange({messages,tools,signal,charge}) {
    const request={model,messages,stream:profile.stream,max_tokens:2048};
    if (tools.length&&!profile.tools) fail('tools_unavailable');
    if (tools.length)Object.assign(request,{tools,tool_choice:'auto'});
    if (profile.thinking==='disabled') request.thinking={type:'disabled'};
    const size=new TextEncoder().encode(JSON.stringify(request)).length;
    if (size>limit) fail('request_size');
    signal?.throwIfAborted();
    charge?.(size);
    const result=await decode(await send(request,{signal}),provider,{profiles:catalog});
    signal?.throwIfAborted();
    return result;
  }
  return Object.freeze({exchange,key});
}

async function probe(model,{signal=AbortSignal.timeout(30000)}={}) {
  const messages=[{role:'user',content:'Call check_receipt once with {}. Return only the receipt you receive.'}];
  const tools=[{type:'function',function:{name:'check_receipt',description:'Read one nonce; no app access.',
    parameters:{type:'object',properties:{},additionalProperties:false}}}];
  const first=await model.exchange({messages,tools,signal});
  const calls=first.message.tool_calls;
  if (calls?.length!==1 || calls[0].function.name!=='check_receipt') fail('probe_call');
  const args=parse(calls[0].function.arguments);
  if (!record(args)||Object.keys(args).length) fail('probe_args');
  const receipt=nonce();
  const frames=pair(first.message,[{id:calls[0].id,value:{receipt}}]);
  const last=await model.exchange({messages:[...messages,...frames],tools,signal});
  if (last.message.tool_calls || last.message.content?.trim()!==receipt) fail('probe_echo');
  return {key:model.key,verified:'roundtrip_only',requests:2,
    tokens:first.tokens==null||last.tokens==null?null:first.tokens+last.tokens};
}
module.exports={adapter,decode,pair,probe,profiles,createProfiles,parse};
