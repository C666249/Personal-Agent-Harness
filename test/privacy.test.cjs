'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict');
const {setup,localNotes}=require('../examples/apps.cjs');
const {Memory}=require('../runtime/context.cjs');
const {key}=require('../runtime/store.cjs');
const {call}=require('../examples/host.cjs');

const body='此行仅本次分析可见：月牙 7739';
const echo='只本次显示的模型转述：7739';
function make(t,decide) {
  const f=setup('nexa',{decide,policy:{authorize:()=>true}});
  t.after(()=>f.h.store.close());
  const task=f.engine.start({...f.start,permissions:[...f.start.permissions,'memory.export']});
  const memory=localNotes(f.h),id='USER.md';
  memory.edit({id,expected:0,body,kind:'file',source:'user'});
  const token=memory.permit({task,id});
  return {...f,task,memory,id,token};
}
test('one-shot file review: body read once, never in subsequent frames/checkpoints/events, no tools in confidential turn',async t=>{
  const f=make(t,({ready},req,n)=>n===1?echo:ready[0].hint);
  const {engine,h,task,requests}=f;
  const before=JSON.stringify(h.store.read(key('task','nexa',h.actor,task)));
  a.ok(!before.includes('7739'));
  const result=await engine.inspectFile(task,f);
  a.equal(result.text,echo);a.equal(result.revision,1);
  a.equal(requests.length,1);a.equal(requests[0].tools,undefined);
  a.equal(requests[0].tool_choice,undefined);
  const input=JSON.parse(requests[0].messages.at(-1).content);
  a.equal(input.document.body,body);a.equal(input.document.complete,true);
  await a.rejects(engine.inspectFile(task,f),/grant/);
  const panel=await engine.run(task);
  const checkpoint=h.store.read(key('task','nexa',h.actor,task));
  a.equal(panel.status,'awaiting_approval');a.equal(panel.cost.requests,2);
  a.ok(!JSON.stringify([requests.slice(1),checkpoint,panel]).includes('7739'));
  const other=engine.start(f.start);
  await engine.run(other);
  a.ok(!JSON.stringify(requests.slice(1)).includes('7739'));
});
test('file inspection rejects other scopes and unauthorized hosts, consumes on attempted outbound failure, never dispatches',async t=>{
  const f=make(t,()=>[call('save_plan',{title:body,effect:'plan'})]);
  const {engine,task,requests,h}=f;
  const wrong=new Memory(h.store,{scope:'diary',actor:h.actor,permissions:['read','export']});
  await a.rejects(engine.inspectFile(task,{...f,memory:wrong}),/file_scope/);
  const id=engine.start(f.start);
  await a.rejects(engine.inspectFile(id,f),/file_scope/);
  a.equal(requests.length,0);
  await a.rejects(engine.inspectFile(task,f),/file_response/);
  await a.rejects(engine.inspectFile(task,f),/grant/);
  a.equal(requests.length,1);a.equal(h.get('plan:'+task).value,null);
  a.ok(!JSON.stringify(engine.view(task)).includes('7739'));
});
