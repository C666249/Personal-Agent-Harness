'use strict';
const {DatabaseSync} = require('node:sqlite');
const {createHash} = require('node:crypto');
const assert = (condition,code) => { if (!condition) throw Object.assign(Error(code),{code}); };
const key = (...parts)=>JSON.stringify(parts);
function fingerprint(value) {
  const normalized=JSON.stringify(value,(_,v)=>v && typeof v==='object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v);
  return createHash('sha256').update(normalized).digest('hex');
}
const valid = v=>typeof v==='string' && v.trim().length>0 && v.trim()===v && v.length<=128;
class Store {
  constructor(path=':memory:') {
    this.db=new DatabaseSync(path);
    this.db.exec('PRAGMA busy_timeout=1000; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY,v TEXT NOT NULL, rev INTEGER NOT NULL) STRICT');
    this.get=this.db.prepare('SELECT v,rev FROM kv WHERE k=?');
    this.ins=this.db.prepare('INSERT OR IGNORE INTO kv VALUES(?,?,1)');
    this.up=this.db.prepare('UPDATE kv SET v=?,rev=rev+1 WHERE k=? AND rev=?');
  }
  read(k) {
    const row=this.get.get(k);
    return row?{value:JSON.parse(row.v),rev:row.rev}:{value:null,rev:0};
  }
  put(k,value,expected) {
    const payload=JSON.stringify(value);
    const r=expected===0?this.ins.run(k,payload):this.up.run(payload,k,expected);
    assert(r.changes===1,'revision_conflict');
    return expected+1;
  }
  // All callbacks are synchronous. Never hold a DB lock over I/O or user interaction.
  atomic(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result=fn(); assert(!result?.then,'async_transaction');
      this.db.exec('COMMIT'); return result;
    } catch (e) {this.db.exec('ROLLBACK');throw e;}
  }
  close(){this.db.close();}
}
module.exports={Store,key,valid,assert,fingerprint};
