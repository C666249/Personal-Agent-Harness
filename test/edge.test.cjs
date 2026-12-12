'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict');
const {setup,event}=require('../examples/apps.cjs');
const {call}=require('../examples/host.cjs');
const {parse}=require('../adapters/chat.cjs');
const {object}=require('../runtime/registry.cjs');

test('codec: nested nonduplicate keys, quotes containing punctuation, escaped duplicate, and depth limit',()=>{
  const valid={a:[{b:'"'},{b:'{"x":1}'}],b:{x:1}};
  a.deepEqual(parse(JSON.stringify(valid)),valid);
  a.throws(()=>parse('{"n":{"x":1,"\\u0078":2}}'),/duplicate_key/);
  a.throws(()=>parse('['.repeat(40)+'0'+']'.repeat(40)),/depth/);
});
test('reusing a native call ID across rounds aborts before the next effect',async t=>{
  const {engine,start,h}=setup('study',{decide:({ready:[x]})=>[call(x.tool,{effect:x.id,...x.hint},'same')]});
  t.after(()=>h.store.close());
  const result=await engine.run(engine.start(start));
  a.equal(result.status,'partial');a.equal(result.events.at(-1).reason,'repeated_call_id');
  a.deepEqual(result.verified,['question']);a.equal(h.get('study:q17').value,null);
});
test('mixed write and read cannot race a decision; only a separate call may proceed',async t=>{
  const {engine,start,h,requests}=setup('diary',{decide:({ready},req,n)=>n===1?
    ready.map(x=>call(x.tool,{effect:x.id,...x.hint},x.id)):ready[0].hint});
  t.after(()=>h.store.close());
  const r=await engine.run(engine.start(start));
  const tools=requests[1].messages.filter(x=>x.role==='tool').map(x=>JSON.parse(x.content).code);
  a.deepEqual(tools,['exclusive','exclusive']);a.equal(r.status,'awaiting_approval');
  a.equal(h.get('today').rev,1);a.equal(h.get('summary').value,null);
});
test('a task in a different app with the same actor and model cannot acquire prior evidence',t=>{
  const f=setup('music');t.after(()=>f.h.store.close());
  const other=setup('study',{store:f.h.store});
  const id=f.engine.start(f.start);
  a.throws(()=>other.engine.view(id),/task_scope/);
  a.throws(()=>other.engine.referencesFor(id),/task_scope/);
});
test('UI observer failure cannot manufacture or erase business evidence',async t=>{
  const {engine,start,h}=setup('study',{policy:{onEvent:x=>{x.status='verified';throw Error('renderer');}}});
  t.after(()=>h.store.close());
  const out=await engine.run(engine.start(start));
  a.equal(out.status,'verified');a.equal(out.events[0].status,'ready');a.equal(h.get('study:q17').rev,1);
  a.ok(!JSON.stringify(out.events).includes('2 + 3'));
  a.ok(!JSON.stringify(out.events).includes('reasoning_content'));
});
test('wrong entity in tool result fails closed even when live read target exists',async t=>{
  const {engine,start,h}=setup('music',{policy:{assess:()=>true}});
  t.after(()=>h.store.close());
  h.read('bad_read','negative control',object({}),()=>({entity:'queue'}),{resultFor:()=>({entity:'library'})});
  const out=await engine.run(engine.start({...start,readOnly:true,effects:[{id:'x',tool:'bad_read',hint:{}}]}));
  a.equal(out.status,'failed');a.deepEqual(out.verified,[]);
});
test('cross-prompt read-only lookup sees no write tool or side effect and needs a single request',async t=>{
  const {engine,start,h,requests}=setup('music',{policy:{assess:s=>s.done[0].entity==='library'}});
  t.after(()=>h.store.close());
  const id=engine.start({...start,goal:'只查日落的版本，不要播放',readOnly:true,effects:[start.effects[0]]});
  const out=await engine.run(id);a.equal(out.status,'verified');a.equal(out.style,'trace');
  a.equal(requests.length,1);a.deepEqual(requests[0].tools.map(x=>x.function.name),['search_music']);
  a.equal(h.get('queue').rev,1);a.equal(h.get('playlist:回家').value,null);
});
test('tool contract requires high-risk confirmation, safe undo verifier and an available implementation',t=>{
  const f=setup('music');t.after(()=>f.h.store.close());
  const r=f.h.registry,desc=r.get('insert_track');
  a.throws(()=>r.add({...desc,name:'risk',risk:'high',confirm:false}),/write_contract/);
  a.throws(()=>r.add({...desc,name:'unsafe',verifyUndo:undefined}),/undo_contract/);
  a.throws(()=>r.add({...desc,name:'missing',execute:undefined}),/descriptor/);
  a.throws(()=>r.add(desc),/name/);
});
