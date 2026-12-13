'use strict';
const {assert,valid}=require('./common.cjs');
const VERSION=1;
// V0.2 stored unversioned JSON. Versioning is lazy: inspecting old tasks never
// writes, and the next CAS save stamps the version without clearing receipts.
function decodeTask({value:s,rev},{actor,id}) {
  assert(s?.actor===actor && s.id===id && s.revision===rev,'task_scope');
  assert(!Object.hasOwn(s,'formatVersion')||s.formatVersion===VERSION,'task_version');
  assert(valid(s.session)&&valid(s.status)&&typeof s.model==='string'&&s.model.length>0&&
    ['effects','done','events','permissions','failed','selections','attempts'].every(k=>Array.isArray(s[k]))&&
    s.cost&&s.events.length===rev&&s.events.at(-1)?.task===id&&s.events.at(-1)?.seq===rev,'task_corrupt');
  return {...s,formatVersion:VERSION};
}
module.exports={VERSION,decodeTask};
