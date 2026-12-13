'use strict';
const a=require('node:assert/strict');
const {resolve}=require('node:path');
const {performance}=require('node:perf_hooks');
const root=resolve(process.env.PAH_HARNESS_ROOT||resolve(__dirname,'..'));
const relative=process.argv.includes('--relative');
const {Engine}=require(root+'/runtime/engine.cjs');
const {Store,key}=require(root+'/runtime/store.cjs');
const {Registry,object,validate}=require(root+'/runtime/registry.cjs');
const {adapter,createProfiles}=require(root+'/adapters/chat.cjs');
const base=new URL(process.env.PAH_TEST_URL||'http://127.0.0.1:18178');
a.equal(base.hostname,'127.0.0.1','synthetic data must stay in loopback');
const store=new Store(), registry=new Registry(), payload=[];
const type={type:'number',minimum:0,maximum:1};
const n={start:.20,goal:.35};
const item='volume', slot=key('demo','player',item);
store.put(slot,{level:n.start},0);
const real=()=>store.read(slot);
const expect=object({entity:{type:'string'},level:type});
const bits={cancellable:false,risk:'low',confirm:false,recoverable:['wrong_input','precondition'],available:()=>true,result:expect};
let actualWrites=0,lastOp=null;
registry.add({...bits,name:'read_fixture_volume',description:'Read current volume from the synthetic music player.',access:'read',permission:'demo.read',
 parameters:object({}),prepare:()=>({entity:item,rev:real().rev,level:real().value.level}),execute:()=>({entity:item,level:real().value.level}),
 verify:e=>{ const live=real(),receipt=lastOp&&store.read(lastOp).value; return (live.rev===e.prepared.rev&&live.value.level===e.prepared.level)||(receipt?.beforeRev===e.prepared.rev&&receipt?.beforeLevel===e.prepared.level&&receipt.rev===live.rev); },revision:()=>real().rev,project:r=>({level:r.level})
});
const stamp=e=>key('demo','write',e.op);
const check=e=>real().value?.level===e.prepared.target&&store.read(stamp(e)).value?.rev===real().rev;
registry.add({...bits,name:'set_fixture_volume',description:'Set absolute target volume; calculate it from the earlier verified read, not from a guess.',access:'write',permission:'demo.write',
 parameters:object({level:type}),idempotency:'operation',reconcile:check,verify:check,revision:()=>real().rev,
 prepare:ctx=>ctx.args.level===n.goal?{entity:item,rev:real().rev,target:ctx.args.level}:{error:'wrong_input'},
 execute:e=>store.atomic(()=>{
  a.equal(real().rev,e.prepared.rev);a.equal(store.read(stamp(e)).rev,0);
  const before=real();
  const rev=store.put(slot,{level:e.prepared.target},e.prepared.rev);
  store.put(stamp(e),{rev,beforeRev:before.rev,beforeLevel:before.value.level},0);lastOp=stamp(e);
  actualWrites++;
  return {entity:item,level:real().value.level};
 })
});
const provider={provider:'llama_local',profiles:createProfiles({llama_local:{stream:false,requireDone:false,echo:false,tools:true}})};
const model=adapter({...provider,model:'pah-qwen3-1.7b',route:'local-compatible-json',send:async(req,opt)=>{
  const began=performance.now();
  const p=await fetch(new URL('/v1/chat/completions',base),{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({...req,temperature:0,chat_template_kwargs:{enable_thinking:false},max_tokens:256}),signal:opt.signal,redirect:"error"});
  const body=await p.clone().json();
  const choice=body.choices?.[0];
  payload.push({http:p.status,finish:choice?.finish_reason,toolHistory:req.messages.filter(x=>x.role==='tool').map(x=>JSON.parse(x.content)),toolCalls:choice?.message?.tool_calls?.map(c=>({id:c.id,name:c.function.name,args:c.function.arguments})),ms:Math.round(performance.now()-began)});
  return p;
}});
const engine=new Engine({store,registry,model,scope:'qwen3-probe',actor:'fixture',authorize:(_ctx,permission)=>permission==='demo.read'||permission==='demo.write',
 assess:()=>real().value.level===n.goal&&real().rev===2,limits:{ms:65000,requests:8}});
(async()=>{
 try {
  a.equal(validate(n.goal,type),n.goal);
  const id=engine.start({
     goal:relative
       ? 'Read the current volume, then increase it by exactly 15 percentage points. The setter uses a 0 to 1 fraction: add 0.15. Set the resulting absolute volume. Do not write twice.'
       : 'Read current volume first. Then set fixture volume to exactly 0.35 (35 percent fractional volume). No other operation.',
     session:'local-probe',permissions:['demo.read','demo.write'],
     effects:[{id:'read-volume',tool:'read_fixture_volume'},{id:'set-volume',tool:'set_fixture_volume',after:['read-volume']}]});
  const out=await engine.run(id);
  console.log(JSON.stringify({outcome:out.status,verified:out.verified,actualWrites,finalState:real(),events:out.events.map(e=>({type:e.type,status:e.status,effect:e.effect,reason:e.reason})),modelCalls:payload},null,2));
  if (relative && out.status === 'partial') {
    a.deepEqual(out.verified,['read-volume']); a.equal(actualWrites,0); a.equal(real().value.level,n.start);
  } else {
    a.equal(out.status,'verified');a.deepEqual(out.verified,['read-volume','set-volume']);a.equal(actualWrites,1);a.equal(real().value.level,n.goal);
  }
 }finally{store.close();}
})().catch(err=>{console.error(err.stack);process.exitCode=1;});
