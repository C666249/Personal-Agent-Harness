'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict');
const {validate,object,string}=require('../runtime/registry.cjs');
const {Engine}=require('../runtime/engine.cjs');
const {Store,key}=require('../runtime/store.cjs');
const {records}=require('../runtime/records.cjs');
const {setup,event}=require('../examples/apps.cjs');
const {completion,call,fake}=require('../examples/host.cjs');
const {adapter,createProfiles,probe,decode}=require('../adapters/chat.cjs');
function scenario(t,name='music',options={}) {
  const f=setup(name,options);
  t.after(()=>f.h.store.close());
  return {...f,id:f.engine.start(f.start)};
}
test('number: finite floating point and explicit inclusive/exclusive bounds, no coercion; integer remains strict',()=>{
  const schema={type:'number',minimum:-1,exclusiveMaximum:0.9};
  for (const v of [-1,0.25,8e-4,.899]) a.equal(validate(v,schema),v);
  for (const v of [-1.01,.9,'0.5',null,Infinity,-Infinity,NaN,JSON.parse('1e999')]) {
    a.throws(()=>validate(v,schema),/number/);
  }
  a.equal(validate(.4,{type:'number',exclusiveMinimum:.3,maximum:.4}),.4);
  for (const v of [.6,Number.MAX_SAFE_INTEGER+1]) a.throws(()=>validate(v,{type:'integer'}),/integer/);
  for (const n of [null,'1',Infinity,NaN]) a.throws(()=>validate(0,{type:'number',maximum:n}),/schema_bound/);
});
test('float arguments: invalid proposal does not dispatch, second native call writes and reads 0.25 only',async t=>{
  const f=scenario(t,'study',{decide:(_,req,n)=>({level:n===1?1.2:.25}),
    policy:{assess:s=>s.done.length===1&&f.h.get('gain').value.level===.25}});
  f.h.write('set_level','set mixer level',object({level:{type:'number',minimum:0,maximum:1}}),
    c=>({entity:'gain',expected:c.args}));
  const id=f.engine.start({...f.start,effects:[{id:'mix',tool:'set_level'}]});
  const v=await f.engine.run(id);
  a.equal(v.status,'verified');a.equal(v.events.filter(x=>x.type==='dispatch').length,1);
  a.deepEqual(f.h.get('gain'),{value:{level:.25},rev:1});
  a.deepEqual(JSON.parse(f.requests[1].messages.at(-1).content),{ok:false,code:'number'});
});
test('legacy unversioned checkpoint migrates lazily, preserves ID, grants, panel and already verified effects',async t=>{
  const f=scenario(t),{store}=f.h;
  const first=await f.engine.run(f.id);
  const k=key('task','music',f.h.actor,f.id),old=store.read(k);
  delete old.value.formatVersion;
  store.db.prepare('UPDATE kv SET v=? WHERE k=?').run(JSON.stringify(old.value),k);
  a.equal(f.engine.view(f.id).card.id,first.card.id);
  a.equal(f.engine.listTasks().items[0].formatVersion,1);
  a.equal(store.read(k).value.formatVersion,undefined);
  const out=await f.engine.run(f.id,{event:event(first.card,'x')});
  a.equal(out.status,'verified');a.equal(store.read(k).value.formatVersion,1);
  a.equal(out.events.filter(x=>x.effect==='find'&&x.type==='dispatch').length,1);
  a.equal(f.h.get('queue').rev,2);
});
test('unknown format and inconsistent revision history are unreadable and never silently rewritten',async t=>{
  const f=scenario(t);
  const k=key('task','music',f.h.actor,f.id),s=f.h.store.read(k);
  for (const patch of [{formatVersion:2},{formatVersion:null},{events:[]}]){
    f.h.store.db.prepare('UPDATE kv SET v=? WHERE k=?').run(JSON.stringify({...s.value,...patch}),k);
    a.throws(()=>f.engine.view(f.id),/task_version|task_corrupt/);
    await a.rejects(f.engine.run(f.id),/task_version|task_corrupt/);
    a.equal(f.h.store.read(k).rev,s.rev);a.equal(f.requests.length,0);
  }
});
test('paged task inventory stays scoped by actor and app, excludes payloads and uses stable keyset cursors',t=>{
  const f=scenario(t,'music',{actor:'a"b%_*'}),store=f.h.store;
  const mine=[f.id,...Array.from({length:4},()=>f.engine.start(f.start))].sort();
  for (const [app,actor] of [['study',f.h.actor],['music','a"b%_*x'],['music','a"b']]) {
    const other=setup(app,{store,actor});
    other.engine.start(other.start);
  }
  let next=null,ids=[];
  do {
    const page=f.engine.listTasks({limit:2,after:next});
    ids.push(...page.items.map(x=>x.id));
    a.ok(page.items.every(x=>!('goal' in x)&&!('permissions' in x)&&!('done' in x)));
    next=page.next;
  } while(next);
  a.deepEqual(ids,mine);
  for(const limit of [0,-1,101,2.5])a.throws(()=>f.engine.listTasks({limit}),/page/);
});
test('host panel TTL persists across restart; independent one-time memory grants are not extended',async t=>{
  let now=10000;
  const f=scenario(t,'music',{policy:{panelTtlMs:90000,clock:()=>now}});
  const r=await f.engine.run(f.id);
  a.equal(r.card.expires,100000);
  const again=setup('music',{store:f.h.store,policy:{clock:()=>now}});
  now=90000;a.equal(again.engine.view(f.id).card.interactive,true);
  now=100000;a.equal(again.engine.view(f.id).card.interactive,false);
  a.equal((await again.engine.run(f.id,{event:event(r.card,'x')})).status,'expired');
  a.equal(f.h.get('queue').rev,1);
  for (const panelTtlMs of [0,-1,NaN,Infinity])a.throws(()=>setup('music',{store:f.h.store,policy:{panelTtlMs}}),/panel_ttl/);
});
const local={stream:false,requireDone:false,echo:false,tools:true};
test('isolated immutable provider catalogue: native two-turn receipt roundtrip, model identity and schema flags',async()=>{
  const p={...local},profiles=createProfiles({local:p});
  p.tools=false;
  const config={model:'cpu',provider:'local',route:'loopback',send:req=>{
    a.equal(req.stream,false);a.ok(!req.thinking);
    return completion(req.messages.length===1?[call('check_receipt',{})]:JSON.parse(req.messages.at(-1).content).receipt);
  }};
  a.throws(()=>adapter(config),/profile/);
  const model=adapter({...config,profiles});
  a.equal((await probe(model)).verified,'roundtrip_only');
  a.notEqual(adapter({...config,profiles:createProfiles({local:{...local,echo:true}})}).key,model.key);
  a.throws(()=>createProfiles({deepseek:p}),/profile/);
  a.throws(()=>createProfiles({local:{...local,url:'https://invalid.example'}}),/profile/);
  a.throws(()=>adapter({...config,profiles:{local}}),/profile/);
});
test('text-only profile: no send on native tool request and rejects unsolicited model calls',async()=>{
  const profiles=createProfiles({local:{...local,tools:false}});
  let requests=0;
  const model=adapter({model:'local',provider:'local',route:'test',profiles,send:()=>requests++});
  await a.rejects(probe(model),/tools_unavailable/);
  a.equal(requests,0);
  await a.rejects(decode(completion([call('write',{})]),'local',{profiles}),/tools_unavailable/);
});
test('async multi-operation rollback: reverse dependent order, explicit effects only, no synthetic global reset',async t=>{
  const f=scenario(t),{engine,id,h}=f;
  await engine.run(id,{event:event((await engine.run(id)).card,'y')});
  await a.rejects(engine.undoMany(id,['insert']),/dependent/);
  await a.rejects(engine.undoMany(id,['list','list']),/undo_batch/);
  a.ok(h.get('playlist:回家').value);
  const result=await engine.undoMany(id,['insert','list']);
  a.deepEqual(result.undone,['list','insert']);a.deepEqual(result.pending,[]);a.equal(result.reason,null);
  a.deepEqual(h.get('queue').value.order,['A','B','C','D','E']);
  a.equal(h.get('playlist:回家').value,null);a.deepEqual(result.view.verified,['find']);
});
test('asynchronous rollback: user edit between inverse operations stops the chain and is preserved',async t=>{
  const f=scenario(t,'music',{policy:{onEvent:e=>{
    if(e.reason==='undo_readback')f.h.edit('queue',{manual:true});
  }}});
  const {engine,id,h}=f;
  await engine.run(id,{event:event((await engine.run(id)).card,'y')});
  const out=await engine.undoMany(id,['insert','list']);
  a.deepEqual(out.undone,['list']);a.deepEqual(out.pending,['insert']);
  a.equal(out.reason,'conflict');a.deepEqual(h.get('queue').value,{manual:true});
});
for(const method of ['undo','undoMany'])for(const failure of ['false','reject']){
  test('no Promise-as-proof: '+method+', async verifyUndo '+failure+', lost inverse receipt and recovery',async t=>{
    const f=scenario(t,'study'),{h}=f;
    const row=records({store:h.store,scope:'study',actor:h.actor});
    const ops=row.write(()=>({entity:'audit',expected:{v:'after'}}));
    let inverses=0,allowProof=false;
    h.registry.add({...h.registry.get('save_review'),...ops,name:'edit_record',
      parameters:object({}),result:object({entity:string}),
      undo(e){inverses++;return ops.undo(e);},
      async verifyUndo(e){
        if(allowProof)return ops.verifyUndo(e);
        if(failure==='reject')throw Error('lost inverse read');
        return false;
      }});
    const {model}=fake(()=>({}));
    const fresh=()=>new Engine({store:h.store,scope:'study',actor:h.actor,registry:h.registry,model,
      assess:()=>true,authorize:()=>true});
    const engine=fresh();
    const id=engine.start({...f.start,effects:[{id:'change',tool:'edit_record'}]});
    a.equal((await engine.run(id)).status,'verified');
    const out=method==='undo'?engine.undo(id,'change'):(await engine.undoMany(id,['change'])).view;
    a.equal(out.status,'unknown');a.equal(out.unknown,'change');a.deepEqual(out.verified,[]);
    a.equal(h.get('audit').value,null);a.equal(inverses,1);
    const reboot=fresh();
    a.equal(reboot.reconcile(id).status,'unknown');
    a.equal((await reboot.reconcileUndo(id)).status,'unknown');
    a.ok(!reboot.view(id).events.some(e=>e.status==='undone'));
    await a.rejects(reboot.run(id),/reconcile_before_run/);
    await a.rejects(reboot.undoMany(id,['change']),/busy_or_missing/);
    allowProof=true;
    a.equal((await reboot.reconcileUndo(id)).status,'undone');a.equal(inverses,1);
    a.equal(h.get('audit').rev,2);await a.rejects(reboot.reconcileUndo(id),/no_pending_undo/);
  });
}
test('exact local record goals: reject well-formed, verified writes that missed the trusted target',async t=>{
  const f=scenario(t,'study');
  const r=records({store:f.h.store,scope:'study',actor:f.h.actor});
  for(const x of [undefined,NaN,Infinity,{lost:undefined},new Date()])a.throws(()=>r.edit('bad',x),/record_value/);
  a.equal(r.get('bad').rev,0);
  const target={effect:'change',entity:'mixer',tool:'volume',expected:{level:.55}};
  a.throws(()=>r.exactGoal([target,target]),/record_goal/);
  const assess=r.exactGoal([target]);
  target.expected.level=.88; // caller mutation cannot rewrite independent acceptance evidence
  f.h.write('volume','fixture',object({level:{type:'number'}}),({args})=>({entity:'mixer',expected:args}));
  const {model}=fake(()=>({level:.88}));
  const engine=new Engine({store:f.h.store,scope:'study',actor:f.h.actor,registry:f.h.registry,model,
    authorize:()=>true,assess});
  const id=engine.start({...f.start,effects:[{id:'change',tool:'volume'}]});
  const v=await engine.run(id);
  a.equal(r.get('mixer').value.level,.88);a.deepEqual(v.verified,['change']);a.equal(v.status,'goal_gap');
});
test('custom provider flags survive recreation but a route change cannot resume a previous task',async t=>{
  const options={provider:'local',model:'x',route:'host/a',send:()=>{throw Error('must not send');}};
  const f=scenario(t,'music',{model:adapter({...options,profiles:createProfiles({local})})});
  const g=setup('music',{store:f.h.store,model:adapter({...options,profiles:createProfiles({local:{...local,stream:true}})})});
  await a.rejects(g.engine.run(f.id),/model_changed/);
  a.equal(f.h.get('queue').rev,1);
});
