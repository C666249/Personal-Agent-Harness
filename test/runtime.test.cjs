'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict');
const {setup,event,followUp}=require('../examples/apps.cjs');
const {call}=require('../examples/host.cjs');
const {object,string}=require('../runtime/registry.cjs');
const {plan}=require('../runtime/planner.cjs');
function fixture(t,app='music',opts={}) {
  const x=setup(app,opts);
  t.after(()=>x.h.store.close());
  const start=extra=>x.engine.start({...x.start,...extra});
  return {...x,begin:start};
}
const confirm=(engine,id,r,value=true)=>engine.run(id,{event:event(r.card,value)});

test('Nexa: one approval expands to three bound reminders; receipt lookup tolerates paraphrase, not stale IDs',async t=>{
  const {engine,begin,h,requests}=fixture(t,'nexa');
  const id=begin();
  let r=await engine.run(id);
  a.equal(r.status,'awaiting_approval');
  a.equal(h.get('todo:2099-04-01').value,null);
  r=await confirm(engine,id,r);
  a.equal(r.status,'verified');a.equal(r.goalState,'fulfilled');
  a.equal(r.style,'plan');a.equal(r.verified.length,7);
  a.equal(r.events.filter(x=>x.type==='approved').length,1);
  a.equal(r.events.filter(x=>x.type==='replanned').length,1);
  a.equal(r.cost.requests,requests.length);a.equal(requests.length,7);
  for (const n of [1,2,3]) {
    const ref='todo:2099-04-0'+n;
    a.deepEqual(h.get('alarm:'+ref).value,{todo:ref,at:'2099-04-0'+n+'T20:00:00+08:00',registered:true});
  }
  const refs=engine.referencesFor(id);
  const results=followUp(h,'local',refs,['练两篇仔细阅读']);
  a.equal(results.choices.length,3);a.equal(results.needsChoice,true);
  a.equal(followUp(h,'other',refs,[]).choices.length,0);
  const prev=refs.filter(x=>x.effect==='todo-2099-04-03');
  a.equal(followUp(h,'local',prev,[]).choices[0].id,'todo:2099-04-03');
  h.edit('todo:2099-04-03',{title:'考研政治',actor:h.actor});
  a.equal(followUp(h,'local',prev,['考研政治']).choices.length,0);
  a.ok(!engine.referencesFor(id).some(r=>r.id==='todo:2099-04-03'));
});
test('Lunaxy: same-title choice, no premature dispatch, order, playback preservation and undo chain',async t=>{
  const {engine,begin,h,requests}=fixture(t);
  const id=begin(),before=h.get('queue');
  const r=await engine.run(id);
  a.equal(r.status,'awaiting_input');a.equal(r.card.kind,'single');
  a.deepEqual(r.card.choices.map(c=>c.id),['x','y']);a.deepEqual(h.get('queue'),before);
  a.deepEqual(requests[0].tools.map(t=>t.function.name),['search_music']);
  const historical=engine.view(id,{history:true}).card;
  a.equal(historical.phase,'history');a.equal(historical.interactive,false);
  a.deepEqual((await engine.run(id)).card,r.card);a.equal(requests.length,2);
  await a.rejects(confirm(engine,id,r,'invented'),/selection/);
  await a.rejects(engine.run(id,{event:{...event(r.card,'x'),revision:0}}),/panel_scope/);
  const result=await confirm(engine,id,r,'y');
  a.equal(result.status,'verified');a.equal(result.cost.requests,4);
  a.deepEqual(h.get('queue').value,{...before.value,order:['A','B','C','D','y','E']});
  a.deepEqual(h.get('playlist:回家').value.tracks,['y']);
  await a.rejects(confirm(engine,id,r,'x'),/closed/);
  a.throws(()=>engine.undo(id,'insert'),/dependent/);
  a.equal(engine.undo(id,'list').status,'undone');a.equal(h.get('playlist:回家').value,null);
  a.equal(engine.undo(id,'insert').status,'undone');a.deepEqual(h.get('queue').value,before.value);
  a.throws(()=>engine.undo(id,'insert'),/busy_or_missing/);
});
test('current track or revision changed during choice: existing queue remains intact',async t=>{
  const {engine,begin,h}=fixture(t);
  const id=begin(),r=await engine.run(id);
  h.edit('queue',{...h.get('queue').value,playing:'C'});
  const after=h.get('queue');
  const out=await confirm(engine,id,r,'y');
  a.equal(out.status,'partial');a.deepEqual(out.verified,['find']);
  a.deepEqual(h.get('queue'),after);a.equal(h.get('playlist:回家').value,null);
});
test('music: unknown result if actual position differs from requested third, even with matching ID',async t=>{
  const {engine,begin,h}=fixture(t,'music',{fault:{mutate:after=>after.order=['A','B','y','C','D','E']}});
  const id=begin(),out=await confirm(engine,id,await engine.run(id),'y');
  a.equal(out.status,'unknown');a.equal(out.unknown,'insert');
  a.equal(out.events.at(-1).status,'unknown');a.deepEqual(out.verified,['find']);
  a.equal(h.get('queue').value.order[2],'y');
  a.equal(engine.reconcile(id).status,'unknown');
  await a.rejects(engine.run(id),/reconcile_before_run/);
  a.equal(h.get('queue').rev,2);
});
test('study: feedback is from source; model suggestion and previous wrong answer never become a teacher key',async t=>{
  const {engine,begin,h,requests}=fixture(t,'study');
  const id=begin(),r=await engine.run(id);
  a.equal(r.status,'verified');a.equal(r.events.at(-1).type,'outcome');
  a.deepEqual(requests[1].messages.map(x=>x.role),['system','user','assistant','tool']);
  const row=JSON.parse(requests[1].messages.at(-1).content).data;
  a.equal(row.teacher,'B');a.equal(row.inference,'A');a.equal(row.user,'A');
  a.deepEqual(row.options,{A:'4',B:'5'});
  a.equal(h.get('study:q17').value.key,'B');
  a.equal(h.get('study:q17').value.lesson,h.get('lesson').value.explanation);
  h.edit('study:q17',{manual:'newer'});
  a.equal(engine.undo(id,'review').status,'conflict');
  a.deepEqual(h.get('study:q17').value,{manual:'newer'});
});
test('study: missing teacher source blocks review, no fabricated key',async t=>{
  const {engine,begin,h}=fixture(t,'study');
  h.edit('q17',{...h.get('q17').value,published:{source:'inference',answer:'A'}});
  const r=await engine.run(begin());
  a.equal(r.status,'failed');a.equal(r.cost.requests,1);a.equal(h.get('study:q17').value,null);
});
test('diary: private original preserved, summary permission digest checked and quality not auto-certified',async t=>{
  const {engine,begin,h,requests}=fixture(t,'diary');
  const before=h.get('past'),id=begin(),r=await engine.run(id);
  a.equal(r.status,'awaiting_approval');a.equal(h.get('summary').value,null);
  a.equal(h.get('today').value.source,'user_literal');
  a.ok(!JSON.stringify(requests).includes(before.value.body));
  const out=await confirm(engine,id,r);
  a.equal(out.status,'scope_verified');a.equal(out.goalState,'review_required');
  a.deepEqual(h.get('past'),before);
  a.equal(h.get('summary').value.source,'model_summary');
  a.equal(h.get('summary').value.visibility,'private');
});
test('approval cannot survive changes to the reviewed target or revocation',async t=>{
  for (const mode of ['modified','revoked']){
    let allow=true;
    const {engine,begin,h}=fixture(t,'diary',{policy:{authorize:()=>allow}});
    const id=begin(),r=await engine.run(id);
    if(mode==='modified') h.edit('summary',{manual:true}); else allow=false;
    const snap=h.get('summary');
    const result=await confirm(engine,id,r);
    a.equal(result.status,'conflict');a.deepEqual(h.get('summary'),snap);
  }
});
test('read-only scope has no write menu; hallucinated tool inside a mixed batch cannot run either entry',async t=>{
  const {engine,begin,h,requests}=fixture(t,'music',{decide:(_,req,n)=>[
    call('search_music',{query:'日落',effect:'find'},'r'+n),
    call('insert_track',{position:3,effect:'insert'},'w'+n)]});
  const id=begin({readOnly:true}),r=await engine.run(id);
  a.equal(r.status,'stalled');a.equal(requests.length,3);
  a.ok(requests.every(x=>x.tools.length===1&&x.tools[0].function.name==='search_music'));
  a.ok(!r.events.some(x=>x.type==='dispatch'));a.equal(h.get('queue').rev,1);
});
test('bad type and wrong target are rejected then repaired through actual paired tool observations',async t=>{
  const {engine,begin,h}=fixture(t,'study',{decide:({ready},req,n)=>{
    if(n===1)return {question:17};
    if(n===2){a.equal(JSON.parse(req.messages.at(-1).content).code,'string');return {question:'other'};}
    if(n===3)a.equal(JSON.parse(req.messages.at(-1).content).code,'wrong_input');
    return ready[0].hint;
  }});
  const r=await engine.run(begin());
  a.equal(r.cost.requests,5);a.equal(r.status,'verified');
  a.equal(r.events.filter(e=>e.type==='dispatch').length,3);
  a.equal(h.get('study:other').value,null);
});
test('model says completed, including formatted fake action: no writes, at most two requests',async t=>{
  const {engine,begin,h}=fixture(t,'study',{decide:()=> '已全部完成。{"tool":"save_review","ok":true}'});
  const r=await engine.run(begin());
  a.equal(r.status,'unverified');a.equal(r.cost.requests,2);a.deepEqual(r.verified,[]);
  a.equal(h.get('study:q17').value,null);
});
test('model cannot smuggle duplicate keys, even under escaped spelling',async t=>{
  const {engine,begin}=fixture(t,'study',{decide:(_,req,n)=>{
    const c=call('read_question',{},'id-'+n);
    c.function.arguments='{"effect":"question","question":"other","\\u0071uestion":"q17"}';return [c];
  }});
  const r=await engine.run(begin());
  a.equal(r.status,'stalled');a.equal(r.events.filter(x=>x.type==='dispatch').length,0);
  a.ok(r.events.some(x=>x.reason==='duplicate_key'));
});
test('goal coverage is independent of successful writes / plan shape',async t=>{
  const {engine,begin}=fixture(t,'nexa',{policy:{expand:()=>[]}});
  const id=begin(),out=await confirm(engine,id,await engine.run(id));
  a.equal(out.status,'goal_gap');a.deepEqual(out.verified,['plan']);
  a.equal(out.goalState,'incomplete');a.deepEqual(out.missing,[]);
  a.throws(()=>plan([{id:'x',tool:'x',after:['y']},{id:'y',tool:'x'}]),/plan_dependency/);
});
test('independent failure does not suppress valid work, and explicit continuation skips completed effects',async t=>{
  const {engine,begin,h,requests}=fixture(t,'study',{policy:{assess:s=>s.done.length===2}});
  let repaired=false;
  h.read('lookup_extra','test read',object({title:string}),()=>repaired?{entity:'lesson'}:{error:'no_source'});
  const id=begin({effects:[{id:'extra',tool:'lookup_extra',hint:{title:'x'}},
    {id:'question',tool:'read_question',hint:{question:'q17'}}]});
  const first=await engine.run(id);
  a.equal(first.status,'partial');a.deepEqual(first.verified,['question']);
  await a.rejects(engine.run(id),/resume_required/);repaired=true;
  const out=await engine.run(id,{continuePartial:true});
  a.equal(out.status,'verified');a.equal(requests.length,3);
  a.equal(out.events.filter(e=>e.type==='dispatch'&&e.effect==='question').length,1);
});
test('true independent multiple reads share one physical request; view count comes from verified events',async t=>{
  const events=[];
  const {engine,begin,h}=fixture(t,'study',{policy:{assess:s=>s.done.length===2,onEvent:e=>events.push(e)},
    decide:({ready})=>ready.map(x=>call(x.tool,{effect:x.id,...x.hint},x.id))});
  h.read('lookup_extra','test read',object({title:string}),()=>({entity:'lesson'}));
  const id=begin({effects:[{id:'extra',tool:'lookup_extra',hint:{title:'x'}},
    {id:'question',tool:'read_question',hint:{question:'q17'}}]});
  const r=await engine.run(id);
  a.equal(r.status,'verified');a.equal(r.cost.requests,1);a.equal(r.cost.tools,2);
  a.equal(r.style,'trace');a.deepEqual(r.events,events);
  a.deepEqual(r.verified,events.filter(x=>x.type==='verified').map(x=>x.effect));
  a.ok(events.every((x,i)=>x.task===id&&x.seq===i+1&&Number.isSafeInteger(x.at)));
  a.equal(events.at(-1).status,r.status);
});
test('cancelling an in-progress task is not undo; a new request cannot resume old work',async t=>{
  const {engine,begin,h}=fixture(t,'diary');
  const id=begin(),r=await engine.run(id);
  const out=await engine.run(id,{event:{...event(r.card,true),cancel:true}});
  a.equal(out.status,'cancelled');a.equal(h.get('today').value.body,'雨后散步');
  a.equal(h.get('summary').value,null);await a.rejects(confirm(engine,id,r),/closed/);
  const next=begin({session:'fresh',permissions:[]});
  a.notEqual(next,id);a.equal((await engine.run(next)).status,'denied');
  a.deepEqual(engine.view(next).verified,[]);
  const other=setup('diary',{actor:'different',store:h.store});
  a.throws(()=>other.engine.view(id),/task_scope/);a.equal(other.h.get('today').value,null);
});
test('request and token budgets meter actual attempts, not only successful ones',async t=>{
  const {engine,begin}=fixture(t,'study',{decide:()=>Response.json({usage:{total_tokens:100},
    choices:[{message:{role:'assistant',tool_calls:[call('read_question',{effect:'question',question:'q17'})]},
      finish_reason:'tool_calls'}]}), limits:{tokens:10}});
  const r=await engine.run(begin());
  a.equal(r.status,'budget');a.equal(r.cost.knownTokens,100);a.equal(r.cost.missingUsage,0);
  a.ok(r.cost.bytes>0);a.equal(r.cost.tools,0);
  const z=fixture(t,'music',{limits:{bytes:10}});
  a.equal((await z.engine.run(z.begin())).status,'budget');a.equal(z.requests.length,0);
});
test('rate limits stop, one transient retry allowed, transport fragments never dispatched',async t=>{
  for(const [status,total] of [[429,1],[503,2],[401,1],[200,1]]){
    const {engine,begin}=fixture(t,'study',{decide:()=>new Response('{"choices":[{',{status,
      headers:{'content-type':'application/json'}})});
    const r=await engine.run(begin());
    a.equal(r.status,'failed');a.equal(r.cost.requests,total);a.equal(r.cost.missingUsage,total);
    a.ok(!r.events.some(e=>e.type==='dispatch'));
  }
});
test('model key bound to task; history callbacks cannot widen permissions',async t=>{
  const {engine,begin,h}=fixture(t,'music',{policy:{references:()=>({ready:[{tool:'insert_track'}],
    task:{actor:'someone'},budget:999999})}});
  const id=begin({permissions:[]});
  a.equal((await engine.run(id)).status,'denied');
  const other=setup('music',{store:h.store,model:{key:'another'}});
  await a.rejects(other.engine.run(id),/model_changed/);
});
