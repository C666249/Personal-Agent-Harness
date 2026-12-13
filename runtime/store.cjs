'use strict';
const {DatabaseSync} = require('node:sqlite');
const {assert,key,valid,fingerprint}=require('./common.cjs');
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
  taskIds({scope,actor,after,limit}) {
    // The trailing comma is part of the prefix, not user input. JSON escapes
    // punctuation inside actor/scope. The adjacent ASCII range ends at '-'.
    const prefix=key('task',scope,actor).slice(0,-1);
    return this.db.prepare('SELECT k FROM kv WHERE k>=? AND k<? AND k>? ORDER BY k LIMIT ?')
      .all(prefix+',',prefix+'-',after?key('task',scope,actor,after):'',limit)
      .map(row=>JSON.parse(row.k)[3]);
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
