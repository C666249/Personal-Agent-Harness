'use strict';
const {valid,assert}=require('./common.cjs');
const object=(properties={},required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false});
const string={type:'string',minLength:1,maxLength:512};
function validate(v,s,depth=0) {
  assert(depth<=12 && s && typeof s==='object','schema');
  if (s.enum) assert(s.enum.includes(v),'enum');
  switch(s.type) {
    case 'object':
      assert(v!==null && typeof v==='object' && !Array.isArray(v) && Object.getPrototypeOf(v)===Object.prototype,'object');
      assert((s.required||[]).every(k=>Object.hasOwn(v,k)),'required');
      for (const [k,val] of Object.entries(v)) {
        assert(Object.hasOwn(s.properties,k),'extra_field');
        validate(val,s.properties[k],depth+1);
      }
      break;
    case 'array':
      assert(Array.isArray(v) && v.length>=(s.minItems??0) && v.length<=(s.maxItems??100),'array');
      v.forEach(x=>validate(x,s.items,depth+1)); break;
    case 'number':
    case 'integer': {
      assert(s.type==='integer'?Number.isSafeInteger(v):Number.isFinite(v),s.type);
      for (const k of ['minimum','maximum','exclusiveMinimum','exclusiveMaximum']) {
        if (Object.hasOwn(s,k)) assert(Number.isFinite(s[k]),'schema_bound');
      }
      assert((s.minimum===undefined||v>=s.minimum) && (s.maximum===undefined||v<=s.maximum) &&
        (s.exclusiveMinimum===undefined||v>s.exclusiveMinimum) &&
        (s.exclusiveMaximum===undefined||v<s.exclusiveMaximum),s.type);
      break;
    }
    case 'string':
      assert(typeof v==='string' && v.length>=(s.minLength??0) && v.length<=(s.maxLength??2048),'string'); break;
    case 'boolean': assert(typeof v==='boolean','boolean'); break;
    default: assert(false,'unsupported_schema');
  }
  return v;
}
class Registry {
  #tools=new Map();
  add(t) {
    assert(valid(t.name) && /^[a-z][a-z_0-9]{0,63}$/.test(t.name) && !this.#tools.has(t.name),'name');
    assert(valid(t.description) && ['read','write'].includes(t.access) &&
      valid(t.permission) && ['low','high'].includes(t.risk) &&
      typeof t.confirm==='boolean' && typeof t.cancellable==='boolean' &&
      typeof t.available==='function' && typeof t.prepare==='function' &&
      typeof t.execute==='function' && typeof t.verify==='function' &&
      Array.isArray(t.recoverable) && t.parameters?.type==='object' && t.result?.type==='object','descriptor');
    assert(t.access!=='write'||(t.idempotency==='operation' && typeof t.reconcile==='function' &&
      (t.risk!=='high'||t.confirm)),'write_contract');
    assert(!t.undo||typeof t.undo==='function'&&typeof t.verifyUndo==='function','undo_contract');
    this.#tools.set(t.name,Object.freeze({...t}));return this;
  }
  get(name){const t=this.#tools.get(name);assert(t,'unknown_tool');return t;}
  offer(task,ready) {
    const effects=ready.filter(e=>{
      const t=this.get(e.tool);
      return task.permissions.includes(t.permission) && (!task.readOnly || t.access==='read') &&
        t.available(structuredClone({actor:task.actor,effect:e,task:task.id}))===true;
    });
    return [...new Set(effects.map(e=>e.tool))].map(name=>{
      const {description,parameters}=this.get(name);
      assert(!Object.hasOwn(parameters.properties,'effect'),'reserved');
      const ids=effects.filter(e=>e.tool===name).map(e=>e.id);
      return {type:'function',function:{name,description,parameters:object(
        {...structuredClone(parameters.properties),effect:{type:'string',enum:ids}},
        [...(parameters.required||[]),'effect'])}};
    });
  }
}
module.exports={Registry,validate,object,string};
