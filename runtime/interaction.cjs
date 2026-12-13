'use strict';
const {randomUUID}=require('./platform.cjs');
const {assert,valid}=require('./common.cjs');
const inputKinds=['single','multi','time','text','confirm','continue','undo'];
const displayKinds=['file','plan','progress','result'];
function create({actor,task,revision,effect,kind,title,choices=[],expires}) {
  assert(valid(actor)&&valid(task)&&valid(effect)&&valid(title)&&Number.isSafeInteger(revision)&&
    Number.isSafeInteger(expires)&&[...inputKinds,...displayKinds].includes(kind),'panel_fields');
  if (['single','multi'].includes(kind)) {
    assert(choices.length>0 && choices.length<=32 && choices.every(x=>valid(x.id)&&valid(x.label)) &&
      new Set(choices.map(c=>c.id)).size===choices.length,'choices');
  }
  return {version:1,id:randomUUID(),actor,task,revision,effect,kind,title,
    choices:choices.map(({id,label})=>({id,label})),expires,phase:'created'};
}
function present(p,now=Date.now(),history=false) {
  const phase=history?'history':now>=p.expires?'expired':p.phase==='created'?'visible':p.phase;
  return {...structuredClone(p),phase,interactive:phase==='visible'&&inputKinds.includes(p.kind)};
}
// The caller is a trusted native UI boundary; a model can never submit events.
function answer(p,event,now=Date.now()) {
  assert(p.phase==='visible' && inputKinds.includes(p.kind) && now<p.expires,'panel_inactive');
  for (const k of ['id','actor','task','revision','effect']) assert(p[k]===event?.[k],'panel_scope');
  if (event.cancel===true) return {phase:'cancelled'};
  const value=event.value;
  const allowed=x=>p.choices.some(c=>c.id===x);
  if (p.kind==='multi') assert(Array.isArray(value)&&value.length>0 && value.every(allowed) &&
    new Set(value).size===value.length,'selection');
  if (p.kind==='single') assert(allowed(value),'selection');
  if (p.kind==='time') assert(typeof value==='string' && /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(value),'time');
  if (p.kind==='text') assert(typeof value==='string' && value.trim() && value.length<=1024,'text');
  if (['confirm','continue','undo'].includes(p.kind)) assert(value===true,'confirmation');
  return {phase:p.kind==='confirm'?'approved':'selected',value:structuredClone(value)};
}
function project(s,history=false,now=Date.now()) {
  const card=s.panel?present(s.panel,now,history):null;
  const verified=s.done.filter(e=>!e.undone && !e.invalid && !(s.inflight?.undo&&s.inflight.effect===e.effect)).map(x=>x.effect);
  return {task:s.id,revision:s.revision,style:s.effects.some(e=>e.after.length)?'plan':'trace',
    status:s.status,goalState:s.goalState,verified,missing:s.effects.filter(e=>!verified.includes(e.id)).map(e=>e.id),
    unknown:s.inflight?.effect??null,card,events:structuredClone(s.events),cost:structuredClone(s.cost)};
}
module.exports={create,present,answer,project,inputKinds,displayKinds};
