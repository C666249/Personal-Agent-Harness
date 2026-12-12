'use strict';
// Local business boundary for synthetic examples, not a remote DB adapter.
const {key,assert,fingerprint}=require('../runtime/store.cjs');
const {Registry,string,object}=require('../runtime/registry.cjs');
const {adapter}=require('../adapters/chat.cjs');
const {isDeepStrictEqual:equal}=require('node:util');
const entitySchema=object({entity:string});
function host(store,actor,app,fault={}) {
  const registry=new Registry();
  const dbKey=id=>key('business',app,actor,id);
  const auditKey=op=>key('operation',app,actor,op);
  const get=id=>store.read(dbKey(id));
  const edit=(id,value,rev=get(id).rev)=>store.put(dbKey(id),value,rev);
  const seed=(id,value)=>{if(!get(id).rev)edit(id,value,0);};
  function descriptor(name,description,parameters,access) {
    return {name,description,parameters,access,cancellable:false,
      result:entitySchema,permission:app+'.'+access,risk:'low',confirm:false,
      recoverable:['wrong_input','stale_search','empty','missing_reference','timeout'],
      available:ctx=>ctx.actor===actor,revision:e=>get(e.entity).rev};
  }
  function read(name,description,schema,resolve,options={}) {
    registry.add({...descriptor(name,description,schema,'read'),...options,
      prepare(ctx) {
        const p=resolve(ctx);
        if(p.error||p.panel)return p;
        const row=get(p.entity);
        if (!row.value) return {error:'empty'};
        // Never checkpoint a raw document body for a read.
        return {...p,rev:row.rev,digest:fingerprint(row.value)};
      },
      execute(e) {
        const live=get(e.entity);
        assert(live.rev===e.prepared.rev && live.value,'read_changed');
        // A host can return only the required projection. The original stays in its own table.
        return options.resultFor ? options.resultFor(live.value,e) : {entity:e.entity};
      },
      verify(e) {
        const row=get(e.entity);
        return row.rev===e.prepared.rev && !!row.value && fingerprint(row.value)===e.prepared.digest;
      }
    });
  }
  function write(name,description,schema,resolve,options={}) {
    const log=e=>store.read(auditKey(e.op)).value;
    const verified=e=>{
      const a=log(e),live=get(e.entity);
      return !!a && a.op===e.op && a.task===e.task && a.effect===e.effect &&
        !a.undone && a.entity===e.entity && live.rev===a.afterRev &&
        equal(a.after,e.prepared.expected)&&equal(live.value,e.prepared.expected);
    };
    registry.add({...descriptor(name,description,schema,'write'),...options,
      idempotency:'operation',
      prepare(ctx) {
        const p=resolve(ctx);
        if(p.error||p.panel)return p;
        const before=get(p.entity);
        if (p.create && before.value) return {error:'exists'};
        // Opaque target and precondition are compared again inside the actual transaction.
        return {...p,rev:before.rev};
      },
      async execute(e,signal) {
        if (fault.before) await fault.before(e,signal);
        signal.throwIfAborted();
        store.atomic(()=>{
          assert(!log(e),'already_attempted');
          const live=get(e.entity);
          assert(live.rev===e.prepared.rev,'stale');
          const after=structuredClone(e.prepared.expected);
          // Optional test faults act at the host boundary, outside the verifier.
          fault.mutate?.(after,e);
          const afterRev=edit(e.entity,after,live.rev);
          store.put(auditKey(e.op),{op:e.op,task:e.task,effect:e.effect,entity:e.entity,
            before:live.value,after,afterRev},0);
        });
        if (fault.after) await fault.after(e,signal);
        return {entity:e.entity};
      },
      verify:verified, reconcile:verified,
      undo(e) {
        return store.atomic(()=>{
          assert(verified(e),'undo_conflict');
          const record=store.read(auditKey(e.op)),a=record.value;
          const rev=edit(e.entity,a.before,a.afterRev);
          store.put(auditKey(e.op),{...a,undone:e.undoOp,undoRev:rev},record.rev);
          return true;
        });
      },
      verifyUndo(e) {
        const a=log(e),live=get(e.entity);
        return a?.undone===e.undoOp && a.undoRev===live.rev && equal(live.value,a.before);
      }
    });
  }
  return {store,actor,get,edit,seed,registry,read,write};
}

// The deterministic model sees only the wire payload. No DB handle, hidden answer key or action API.
function call(name,args,id='call-1') {
  return {id,type:'function',function:{name,arguments:JSON.stringify(args)}};
}
function completion(calls) {
  const isText=typeof calls==='string';
  return Response.json({choices:[{finish_reason:isText?'stop':'tool_calls',message:
    {role:'assistant',content:isText?calls:null,...(!isText?{tool_calls:calls}:{})}}]});
}
function fake(decide=({ready})=>ready[0].hint) {
  const requests=[];
  const model=adapter({provider:'agnes',model:'offline-fixture',route:'in-process',send:async(request,opt)=>{
    requests.push(structuredClone(request));
    const state=JSON.parse(request.messages[1].content);
    const args=await decide(state,request,requests.length,opt);
    if (args instanceof Response) return args;
    if (Array.isArray(args)||typeof args==='string')return completion(args);
    const next=state.ready[0];
    return completion([call(next.tool,{effect:next.id,...args},'wire-'+requests.length)]);
  }});
  return {model,requests};
}
const event=(card,value)=>({id:card.id,actor:card.actor,task:card.task,revision:card.revision,effect:card.effect,value});
module.exports={host,call,completion,fake,event};
