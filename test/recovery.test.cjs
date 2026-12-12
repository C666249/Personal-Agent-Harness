'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {spawnSync}=require('node:child_process');
const {setup,event}=require('../examples/apps.cjs');
const {Store,key}=require('../runtime/store.cjs');

function local(t,app,opts={}) {
  const f=setup(app,opts);
  t.after(()=>f.h.store.close());
  return {...f,id:f.engine.start(f.start)};
}
function crash(t,point) {
  const dir=mkdtempSync(join(tmpdir(),'pah-v02-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const path=join(dir,'host.sqlite');
  // Exit without closing SQLite or returning a receipt at the critical boundary.
  const child=spawnSync(process.execPath,['-e',[
    "const {Store,key}=require('./runtime/store.cjs');",
    "const {setup,event}=require('./examples/apps.cjs');",
    "const store=new Store(process.argv[1]);",
    "const opts={store,fault:{[process.argv[2]]:()=>process.exit(83)}};",
    "const {engine,start}=setup('music',opts);",
    "const id=engine.start(start);store.put('test-id',id,0);",
    "engine.run(id).then(r=>engine.run(id,{event:event(r.card,'y')}));"
  ].join('\n'),path,point],{cwd:join(__dirname,'..'),timeout:5000,encoding:'utf8'});
  a.equal(child.status,83,child.stderr);
  const store=new Store(path),f=setup('music',{store});
  t.after(()=>store.close());
  return {...f,id:store.read('test-id').value};
}
test('real process exit after SQLite commit: reconcile unique receipt, resume only the missing playlist',async t=>{
  const {engine,h,requests,id}=crash(t,'after');
  a.equal(engine.view(id).unknown,'insert');a.equal(h.get('queue').rev,2);
  await a.rejects(engine.run(id),/reconcile_before_run/);
  const r=engine.reconcile(id);
  a.equal(r.status,'partial');a.deepEqual(r.verified,['find','insert']);
  a.equal(requests.length,0);a.equal(h.get('queue').value.order[4],'y');
  const final=await engine.run(id,{continuePartial:true});
  a.equal(final.status,'verified');a.equal(h.get('queue').rev,2);
  a.equal(requests.length,1);a.equal(requests[0].tools[0].function.name,'make_playlist');
  a.equal(engine.reconcile(id).status,'verified');
  a.equal(engine.undo(id,'list').status,'undone');a.equal(h.get('playlist:回家').value,null);
});
test('real process exit before commit: identical-looking external state is not proof, no automatic retry',async t=>{
  const {engine,h,requests,id}=crash(t,'before');
  const q=h.get('queue');
  a.equal(q.rev,1);
  h.edit('queue',{...q.value,order:['A','B','C','D','y','E']});
  a.equal(engine.reconcile(id).status,'unknown');
  await a.rejects(engine.run(id,{continuePartial:true}),/reconcile_before_run/);
  a.equal(h.get('playlist:回家').value,null);a.equal(requests.length,0);
});
test('lost reply after actual write: do not call again, reconcile and independently verify final intent',async t=>{
  const {engine,id,h}=local(t,'study',{fault:{after:()=>{throw Error('connection lost');}}});
  const r=await engine.run(id);
  a.equal(r.status,'unknown');a.equal(h.get('study:q17').rev,1);
  a.equal(engine.reconcile(id).status,'verified');a.equal(h.get('study:q17').rev,1);
  a.equal(engine.view(id).events.filter(x=>x.type==='reconciled').length,1);
});
test('write timeout: stop before side effect, no replay and no success; one model timeout retry only',async t=>{
  const stuck=()=>new Promise(()=>{});
  const {engine,id,h}=local(t,'study',{limits:{ms:100},fault:{before:stuck}});
  const r=await engine.run(id);
  a.equal(r.status,'unknown');a.equal(h.get('study:q17').value,null);
  a.equal(engine.reconcile(id).status,'unknown');
  const z=local(t,'music',{limits:{ms:20},decide:stuck});
  const out=await z.engine.run(z.id);
  a.equal(out.status,'failed');a.equal(out.cost.requests,2);
  a.equal(out.events.at(-1).reason,'timeout');
});
test('cancel during model transfer ignores stale result; no write or automatic restart',async t=>{
  const ac=new AbortController();
  const {engine,id,h}=local(t,'study',{decide:({ready})=>{ac.abort();return ready[0].hint;}});
  const r=await engine.run(id,{signal:ac.signal});
  a.equal(r.status,'cancelled');a.equal(h.get('study:q17').value,null);
  a.ok(!r.events.some(x=>x.type==='dispatch'));
  await a.rejects(engine.run(id),/closed/);
});
test('abort after dispatch: stop subsequent effects, retain operation reconciliation even with no reply',async t=>{
  const ac=new AbortController();
  const {engine,id,h}=local(t,'music',{fault:{after:()=>ac.abort()}});
  const r=await engine.run(id);
  const out=await engine.run(id,{signal:ac.signal,event:event(r.card,'y')});
  a.equal(out.status,'unknown');a.equal(h.get('queue').rev,2);
  const p=engine.reconcile(id);
  a.equal(p.status,'partial');a.equal(h.get('playlist:回家').value,null);
});
test('a repeated panel submit racing a first submit cannot produce two writes',async t=>{
  let release;
  const gate=new Promise(r=>{release=r;});
  const {engine,id,h}=local(t,'diary',{fault:{before:e=>e.effect==='summary'?gate:null}});
  const r=await engine.run(id),input={event:event(r.card,true)};
  const running=engine.run(id,input);
  await a.rejects(engine.run(id,input),/reconcile_before_run|no_active_panel/);
  release();a.equal((await running).status,'scope_verified');
  a.equal(h.get('summary').rev,1);
});
test('concurrent external edit between prepare and write is protected by DB revision',async t=>{
  const {engine,id,h}=local(t,'study',{fault:{before:e=>h.edit(e.entity,{mine:true})}});
  const r=await engine.run(id);
  a.equal(r.status,'unknown');a.deepEqual(h.get('study:q17').value,{mine:true});
  a.equal(engine.reconcile(id).status,'unknown');
});
test('expired confirmations are inert and require a new proposal',async t=>{
  let clock=1;
  const {engine,id,h}=local(t,'nexa',{policy:{clock:()=>clock}});
  const r=await engine.run(id);clock=61001;
  a.equal(engine.view(id).card.interactive,false);
  const out=await engine.run(id,{event:event(r.card,true)});
  a.equal(out.status,'expired');a.equal(h.get('plan:'+id).value,null);
  const replacement=await engine.run(id);
  a.notEqual(replacement.card.id,r.card.id);
  await a.rejects(engine.run(id,{event:event(r.card,true)}),/panel_scope/);
});
test('task checkpoint revision is compare-and-swap, no lost update on stale callback',t=>{
  const {h,id}=local(t,'study');
  const k=key('task','study',h.actor,id),old=h.store.read(k);
  h.store.put(k,{...old.value,revision:old.rev+1},old.rev);
  a.throws(()=>h.store.put(k,old.value,old.rev),/revision_conflict/);
  a.equal(h.store.read(k).rev,old.rev+1);
});
