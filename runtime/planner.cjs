'use strict';
const {valid,assert}=require('./common.cjs');
const {object,string,validate}=require('./registry.cjs');
const {parse}=require('../adapters/chat.cjs');
function plan(effects) {
  assert(Array.isArray(effects)&&effects.length>0&&effects.length<=64,'plan_size');
  const ids=new Set();
  return effects.map(e=>{
    const after=e.after??[];
    assert(valid(e.id)&&valid(e.tool)&&!ids.has(e.id)&&Array.isArray(after)&&
      after.every(x=>ids.has(x))&&new Set(after).size===after.length,'plan_dependency');
    ids.add(e.id);
    return {...structuredClone(e),after};
  });
}
function ready(s) {
  const done=new Set(s.done.filter(x=>!x.undone&&!x.invalid).map(x=>x.effect));
  const failed=new Set(s.failed.map(x=>x.effect));
  return s.effects.filter(e=>!done.has(e.id)&&!failed.has(e.id)&&e.after.every(x=>done.has(x)));
}
// Host-only refinement adds requirements; it cannot silently replace or drop the original goal.
function refine(s,extra) {
  if (!extra?.length) return false;
  s.effects=plan([...s.effects,...extra]);
  return true;
}
// No business function is callable in this turn. Host acceptance reconstructs the
// approved task, not a blind pass-through of the model's free-form description.
function proposal(names) {
  const item=object({id:string,tool:{type:'string',enum:names},intent:string,
    after:{type:'array',maxItems:16,items:string}});
  return {type:'function',function:{name:'draft_plan',description:'Propose ordered effects with dependencies. No actions or permission.',
    parameters:object({steps:{type:'array',minItems:1,maxItems:16,items:item}})}};
}
function acceptPlan(message,schema,names,accept) {
  const [call,...rest]=message.tool_calls||[];
  assert(!rest.length&&call?.function?.name==='draft_plan','no_proposal');
  const draft=plan(validate(parse(call.function.arguments),schema).steps);
  const result=plan(accept(draft));
  assert(result.every(x=>names.includes(x.tool)),'invalid_scope');
  return result;
}
module.exports={plan,ready,refine,proposal,acceptPlan};
