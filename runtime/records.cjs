'use strict';
const {assert,key,valid,fingerprint}=require('./common.cjs');

// Generic, single-record compare-and-swap + audit. This is for entities owned by
// a transactional store, NOT for remote effects or external players/alarms.
function checkJson(x,depth=0) {
  assert(depth<=32,'record_depth');
  if (x===null||typeof x==='string'||typeof x==='boolean'||Number.isFinite(x)) return;
  assert(x&&typeof x==='object','record_value');
  if (Array.isArray(x)) {
    for (const item of x)checkJson(item,depth+1);
  } else {
    assert(Object.getPrototypeOf(x)===Object.prototype,'record_value');
    for (const value of Object.values(x)) checkJson(value,depth+1);
  }
}
function records({store,scope,actor}) {
  assert(valid(scope)&&valid(actor),'scope');
  const row=id=>key('business',scope,actor,id);
  const audit=id=>key('operation',scope,actor,id);
  const get=id=>store.read(row(id));
  const edit=(id,value,rev=get(id).rev)=>{
    assert(valid(id),'record_id');checkJson(value);
    return store.put(row(id),value,rev);
  };
  const equal=(a,b)=>fingerprint(a)===fingerprint(b);
  function write(resolve) {
    const log=e=>store.read(audit(e.op)).value;
    const matches=(a,e)=>!!a&&a.op===e.op&&a.task===e.task&&a.effect===e.effect&&
      e.actor===actor&&a.entity===e.entity&&equal(a.after,e.prepared.expected);
    function verify(e) {
      const a=log(e),live=get(e.entity);
      return matches(a,e)&&!a.undone&&live.rev===a.afterRev&&equal(live.value,a.after);
    }
    return {
      idempotency:'operation',
      prepare(ctx) {
        assert(ctx.actor===actor,'record_actor');
        const p=resolve(ctx);
        if (p.error||p.panel) return p;
        assert(valid(p.entity)&&Object.hasOwn(p,'expected'),'record_shape');
        checkJson(p.expected);
        const before=get(p.entity);
        if (p.create&&before.value!==null) return {error:'exists'};
        return {...p,rev:before.rev};
      },
      execute(e,signal) {
        signal.throwIfAborted();
        assert(e.actor===actor&&e.entity===e.prepared.entity,'record_scope');
        store.atomic(()=>{
          assert(!log(e),'already_attempted');
          const live=get(e.entity);
          assert(live.rev===e.prepared.rev,'stale');
          const after=structuredClone(e.prepared.expected);
          const afterRev=edit(e.entity,after,live.rev);
          store.put(audit(e.op),{op:e.op,task:e.task,effect:e.effect,entity:e.entity,
            before:live.value,after,afterRev},0);
        });
        return {entity:e.entity};
      },
      verify,reconcile:verify,
      undo(e) {
        return store.atomic(()=>{
          assert(verify(e),'undo_conflict');
          const record=store.read(audit(e.op)),a=record.value;
          const rev=edit(e.entity,a.before,a.afterRev);
          store.put(audit(e.op),{...a,undone:e.undoOp,undoRev:rev},record.rev);
          return true;
        });
      },
      verifyUndo(e) {
        const a=log(e),live=get(e.entity);
        return matches(a,e)&&!!e.undoOp&&a.undone===e.undoOp&&a.undoRev===live.rev&&equal(live.value,a.before);
      }
    };
  }
  // For exact, distinct records only. Supply requirements from trusted user
  // intent, not from the model draft or the tool's own successful arguments.
  function exactGoal(requirements) {
    const goals=structuredClone(requirements);
    assert(Array.isArray(goals)&&goals.length>0&&goals.length<=64&&
      new Set(goals.map(x=>x.effect)).size===goals.length&&
      new Set(goals.map(x=>x.entity)).size===goals.length,'record_goal');
    for (const g of goals) {
      assert(valid(g.effect)&&valid(g.tool)&&valid(g.entity),'record_goal');
      checkJson(g.expected);
    }
    return task=>task.actor===actor&&task.done.length===goals.length&&goals.every(g=>{
      const entry=task.done.find(x=>x.effect===g.effect);
      if (!entry||entry.invalid||entry.undone||entry.task!==task.id||entry.actor!==actor||
          entry.tool!==g.tool||entry.entity!==g.entity)return false;
      const live=get(g.entity),receipt=store.read(audit(entry.op)).value;
      return !!receipt&&!receipt.undone&&receipt.task===task.id&&receipt.effect===g.effect&&
        receipt.entity===g.entity&&receipt.op===entry.op&&receipt.afterRev===live.rev&&
        equal(receipt.after,g.expected)&&equal(live.value,g.expected);
    });
  }
  return {get,edit,write,exactGoal};
}
module.exports={records};
