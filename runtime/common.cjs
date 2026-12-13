'use strict';
const {sha256} = require('./platform.cjs');
const assert = (condition,code) => { if (!condition) throw Object.assign(Error(code),{code}); };
const key = (...parts)=>JSON.stringify(parts);
function fingerprint(value) {
  const normalized=JSON.stringify(value,(_,v)=>v && typeof v==='object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v);
  return sha256(normalized);
}
const valid = v=>typeof v==='string' && v.trim().length>0 && v.trim()===v && v.length<=128;
module.exports={assert,key,valid,fingerprint};
