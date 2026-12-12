'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict');
const {setup}=require('../examples/apps.cjs');
const {call}=require('../examples/host.cjs');
const schema=x=>({id:x.id,tool:x.tool,after:x.after||[],intent:'依照原始请求处理此项目'});
const names=['read_question','lookup_lesson','save_review'];
function fixture(t,mutate=x=>x,opts={}) {
  const f=setup('study',{decide:({ready},req,n)=>n===1?
    [call('draft_plan',{steps:mutate(f.start.effects.map(schema))},'plan')]:ready[0].hint,...opts});
  t.after(()=>f.h.store.close());
  const {effects,...input}=f.start;
  const review=draft=>{
    if(JSON.stringify(draft.map(x=>[x.id,x.tool,x.after]))!==JSON.stringify(effects.map(x=>[x.id,x.tool,x.after])))
      return null;
    return effects; // choose the host template, never model-declared permission or args
  };
  return {...f,input,review};
}
test('optional model decomposition: one native non-business proposal before the real loop, measured in task budget',async t=>{
  const {engine,requests,input,review,h}=fixture(t);
  const id=await engine.planTask(input,{tools:names,accept:review});
  a.equal(requests.length,1);a.equal(requests[0].tools[0].function.name,'draft_plan');
  a.equal(h.get('study:q17').value,null);
  const r=await engine.run(id);
  a.equal(r.status,'verified');a.equal(r.cost.requests,4);
  a.equal(r.events.filter(x=>x.type==='dispatch').length,3);
  a.equal(r.events[0].type,'planning');
});
test('incomplete, out-of-scope, cyclic and extra-field plans never become permission',async t=>{
  for(const change of [x=>x.slice(0,-1),x=>x.map(v=>({...v,tool:'create_todo'})),
    x=>x.map(v=>({...v,after:[v.id]})),x=>x.map(v=>({...v,authorized:true}))]) {
    const {engine,h,input,review}=fixture(t,change);
    const id=await engine.planTask(input,{tools:names,accept:review});
    a.equal(engine.view(id).status,'needs_review');
    await a.rejects(engine.run(id),/no_accepted_plan/);
    a.throws(()=>engine.reconcile(id),/no_accepted_plan/);
    a.equal(h.get('study:q17').value,null);
  }
});
test('a planner cannot propose writes for a read-only task; even a permissive callback cannot elevate it',async t=>{
  const {engine,h,input,review,requests}=fixture(t);
  const id=await engine.planTask({...input,readOnly:true},{tools:names,accept:review});
  a.equal(engine.view(id).status,'needs_review');
  const allowed=requests[0].tools[0].function.parameters.properties.steps.items.properties.tool.enum;
  a.ok(!allowed.includes('save_review'));a.equal(h.get('study:q17').value,null);
});
test('planning consumes budget rather than minting a second allowance',async t=>{
  const {engine,h,input,review}=fixture(t,x=>x,{limits:{requests:1}});
  const id=await engine.planTask(input,{tools:names,accept:review});
  const r=await engine.run(id);
  a.equal(r.status,'budget');a.equal(r.cost.requests,1);a.equal(h.get('study:q17').value,null);
});
