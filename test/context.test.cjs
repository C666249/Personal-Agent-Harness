'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict');
const {Store}=require('../runtime/store.cjs');
const {Memory,rank,context,locate}=require('../runtime/context.cjs');
const {setup,event,localNotes}=require('../examples/apps.cjs');
const {retime}=require('../examples/followup.cjs');
const ui=require('../runtime/interaction.cjs');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');

test('follow-up: observed search miss, model reformulation, real object panel, AM/PM, one approval, undo',async t=>{
  const prior=setup('nexa');t.after(()=>prior.h.store.close());
  const task=prior.engine.start(prior.start);
  await prior.engine.run(task,{event:event((await prior.engine.run(task)).card,true)});
  const {engine,id,requests}=retime(prior,task);
  const key='alarm:todo:2099-04-02',before=prior.h.get(key);
  const r=await engine.run(id);
  a.equal(requests.length,2);
  a.equal(JSON.parse(requests[1].messages.at(-1).content).code,'empty');
  a.equal(r.card.choices.length,3);a.equal(r.card.kind,'single');
  const pick=await engine.run(id,{event:event(r.card,'todo:2099-04-02')});
  a.deepEqual(pick.card.choices.map(x=>x.id),['05:30','17:30']);
  const proposal=await engine.run(id,{event:event(pick.card,'17:30')});
  a.equal(proposal.card.kind,'confirm');a.deepEqual(prior.h.get(key),before);
  const finish=await engine.run(id,{event:event(proposal.card,true)});
  a.equal(finish.status,'verified');
  a.equal(finish.events.filter(e=>e.type==='approved').length,1);
  a.equal(prior.h.get(key).value.at,'2099-04-02T17:30:00+08:00');
  a.equal(prior.h.get('alarm:todo:2099-04-01').rev,1);
  a.equal(engine.undo(id,'time').status,'undone');
  a.deepEqual(prior.h.get(key).value,before.value);
});

test('bounded long history: pinned goal, recent and semantic hits, no other task, raw role replay, or frame splitting',()=>{
  const task={goal:'完善阅读任务',constraints:{minutes:30},actor:'me',session:'s',id:'t',done:[]};
  const row={actor:'me',session:'s',task:'t',role:'user',exportable:true,expires:20};
  const history=Array.from({length:300},(_,i)=>({...row,id:'id'+i,text:i===3?'精读专项':'旧信息'+i}));
  for (const fields of [{actor:'other'},{session:'x'},{task:'x'},{expires:1},{role:'assistant'},{exportable:false}])
    history.push({...row,id:'excluded'+history.length,text:'PRIVATE',...fields});
  const frame=[{role:'assistant',content:null,tool_calls:[{id:'c'}]},
    {role:'tool',tool_call_id:'c',content:'x'.repeat(2000)}];
  let summarized=0;
  const input={task,ready:[],history,now:10,budget:800,queries:['阅读练习'],frames:[frame],
    semantic:(_,v)=>v.includes('精读')?1:0,
    summary:texts=>{summarized=texts.length;a.ok(!texts.includes('PRIVATE'));return '摘要';}};
  const messages=context(input),wire=JSON.stringify(messages);
  a.ok(Buffer.byteLength(wire)<=800);a.ok(wire.includes('精读专项')&&wire.includes('旧信息299'));
  a.ok(wire.includes('摘要')&&summarized>200);a.ok(!wire.includes('PRIVATE'));
  a.ok(messages.every(x=>x.role!=='tool'&&x.role!=='assistant'));
  a.equal(JSON.parse(messages[1].content).constraints.minutes,30);
  a.throws(()=>context({...input,budget:16}),/context_required/);
});
test('semantic ranking is pluggable, bounded, and cannot turn expired or unverified receipts into authority',()=>{
  const rows=[{id:'a',text:'夜晚听爵士乐'},{id:'b',text:'钥匙'}];
  const ranker=(_,text)=>text===rows[0].text?0.9:0;
  a.equal(rank(['入睡前的曲风'],rows,ranker)[0].id,'a');
  a.throws(()=>rank(['x'],rows,()=>NaN),/semantic_score/);
  const receipt={actor:'me',session:'s',id:'a',rev:3,verified:true,expires:2};
  const r=locate({actor:'me',session:'s',now:2,receipts:[receipt,{...receipt,verified:false,expires:3}],
    read:()=>{throw Error('should not read');}});
  a.equal(r.choices.length,0);
});
test('local file CRUD, automatic recall off, metadata is not body, versions, explicit source and one-shot authority',t=>{
  const {h}=setup('nexa');t.after(()=>h.store.close());
  const m=localNotes(h),id='USER.md',file={id,kind:'file',source:'user',body:'我习惯睡前练阅读'};
  a.equal(m.edit({...file,expected:0}),1);
  a.deepEqual(m.search(['阅读'],{auto:true}),[]);
  a.equal(m.search(['阅读'])[0].body,undefined);
  a.equal(m.read(id).body,file.body);
  const task='task-a',token=m.permit({task,id});
  a.deepEqual(m.consume(token,{task,id}),{body:file.body,id,revision:1,source:'user',complete:true});
  a.throws(()=>m.consume(token,{task,id}),/grant/);
  for (const bad of [{task:'other',id},{task,id:'MEMORY.md'}]){
    const g=m.permit({task,id});
    a.throws(()=>m.consume(g,bad),/grant/);a.throws(()=>m.consume(g,{task,id}),/grant/);
  }
  const stale=m.permit({task,id});
  m.edit({...file,expected:1,body:'改为写作'});
  a.throws(()=>m.consume(stale,{task,id}),/grant_stale/);
  a.throws(()=>m.edit({...file,expected:1}),/memory_conflict/);
  a.equal(m.read(id).body,'改为写作');a.deepEqual(m.search(['阅读']),[]);
  a.equal(m.delete(id,2),3);a.throws(()=>m.read(id),/not_found/);
  a.deepEqual(m.versions(id).map(x=>x.rev),[1,2,3]);a.ok(m.versions(id).every(x=>!('body' in x)));
});
test('memory: store survives reopening, grants do not, scopes and subjects isolated',t=>{
  const dir=mkdtempSync(join(tmpdir(),'pah-memory-')),file=join(dir,'vault.sqlite');
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const config={actor:'u',scope:'notes',permissions:['read','write','export']};
  const a1=new Store(file),m1=new Memory(a1,config);
  const id='theme',task='t';
  m1.edit({id,expected:0,kind:'inference',source:'activity#10',body:'喜欢阅读'});
  const token=m1.permit({id,task});a1.close();
  const a2=new Store(file);t.after(()=>a2.close());
  const m2=new Memory(a2,config);
  a.throws(()=>m2.consume(token,{id,task}),/grant/);
  a.equal(m2.read(id).body,'喜欢阅读');a.equal(m2.search(['阅读'])[0].kind,'inference');
  for (const p of [{scope:'diary'},{actor:'other'}])a.throws(()=>new Memory(a2,{...config,...p}).read(id),/not_found/);
  const none=new Memory(a2,{...config,permissions:[]});
  a.throws(()=>none.read(id),/memory_permission/);a.throws(()=>none.permit({id,task}),/memory_permission/);
});
test('memory: versioned expiry, explicit revocation and timed grant expiry',t=>{
  const s=new Store();t.after(()=>s.close());
  let now=5;
  const m=new Memory(s,{scope:'app',actor:'a',permissions:['read','write','export'],clock:()=>now});
  const id='tmp',task='x';
  m.edit({id,kind:'short',body:'午间',source:'local',expires:10,expected:0});
  const g=m.permit({task,id});m.revoke(task);a.throws(()=>m.consume(g,{task,id}),/grant/);
  const grant=m.permit({task,id,ttl:2});now=7;
  a.throws(()=>m.consume(grant,{task,id}),/grant/);now=10;
  a.deepEqual(m.search(['午间']),[]);a.throws(()=>m.read(id),/not_found/);
});
test('interaction: typed input, expiry, task fencing, no click on display-only/history panels',()=>{
  const common={actor:'a',task:'t',effect:'x',revision:10,expires:110,title:'选一个'};
  const choices=[{id:'a',label:'A'},{id:'b',label:'B'}];
  for (const [kind,yes,no] of [['single','a','c'],['multi',['b','a'],['a','a']],['time','17:30','24:05'],
      ['text','下一页',' '],['confirm',true,'true'],['continue',true,'yes'],['undo',true,1]]) {
    const p=ui.present(ui.create({...common,kind,choices}),100);
    const reply=event(p,yes);
    a.deepEqual(ui.answer(p,reply,101).value,yes);
    a.throws(()=>ui.answer(p,event(p,no),101));
    a.throws(()=>ui.answer(p,{...reply,task:'other'},101),/panel_scope/);
    a.throws(()=>ui.answer(p,reply,110),/panel_inactive/);
    a.throws(()=>ui.answer(ui.present(p,100,true),reply,101),/panel_inactive/);
  }
  for (const kind of ['plan','progress','result','file']){
    const p=ui.present(ui.create({...common,kind}),100);
    a.equal(p.interactive,false);a.throws(()=>ui.answer(p,event(p,true),101),/panel_inactive/);
  }
});
