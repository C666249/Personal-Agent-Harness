'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {resumeQueue} = require('../cases/lunaxy-queue.cjs');

// Read the actual documented exchange; a broken ID or stale receipt is a failed test.
const doc = readFileSync(join(__dirname, '../docs/contract.md'), 'utf8');
const section = doc.split('<a id="music-wire"></a>')[1].split('\n## ')[0];
const packets = [...section.matchAll(/```json\r?\n([\s\S]*?)\r?\n```/g)].map(m => JSON.parse(m[1]));
const [first, response, next] = packets;

function demo(order = ['A','B','C']) {
  const goal = {task:'t', panel:'p', canInsert:true, ordinal:3, revision:7,
    candidates:['X','Y'], current:'B'};
  const choice = {task:'t', panel:'p', ref:'X'};
  const live = {revision:7, current:'B', mode:'sequential', order:[...order]};
  const calls = [];
  const host = {
    read() { calls.push('read'); return structuredClone(live); },
    insertIfCurrent({revision, current, mode, slot, ref}) {
      calls.push('write');
      if (revision !== live.revision || current !== live.current || mode !== live.mode) return false;
      live.order.splice(slot, 0, ref);
      live.revision++;
      return true;
    }
  };
  const input = {goal, choice, completion:structuredClone(response), host};
  return {...input, live, calls, run:() => resumeQueue(input)};
}

test('M1 · 文档报文可复放：同一个调用、同一个原始 ID、一份拒绝回执、下一轮撤下写工具', () => {
  assert.equal(packets.length,3);
  const msg = response.choices[0].message;
  const fn = first.tools[0].function;
  assert.equal(first.tools.length,1);
  assert.equal(fn.name,msg.tool_calls[0].function.name);
  assert.deepEqual(fn.parameters.properties.song_refs.items.enum,['X']);
  const out = demo().run();
  assert.equal(out.tool.tool_call_id,msg.tool_calls[0].id);
  assert.deepEqual(next,{model:first.model,stream:false,messages:[...first.messages,msg,out.tool]});
});
test('M2 · 已选 X 但待播不足：真实数量、合法替代与取消，零写入，当前项和队列不变', () => {
  for (const [order,pending] of [[['A','B','C'],1],[['A','B'],0]]) {
    const f=demo(order), before=structuredClone(f.live), out=f.run();
    assert.deepEqual(f.calls,['read']);
    assert.deepEqual(f.live,before);
    assert.equal(out.state,'awaiting_input');
    assert.deepEqual(JSON.parse(out.tool.content),{ok:false,state:'not_dispatched',
      code:'queue_too_short',requested:3,pending,max:pending+1});
    assert.equal(out.prompt,'当前曲后有'+pending+'首待播，最多可排到第'+(pending+1)+'首。未改动队列。改放第'+(pending+1)+'首，还是取消？');
  }
  // A fresh, explicit human choice changes the goal. Not a fallback by the model.
  const f=demo();
  const out=f.run();
  assert.equal(out.state,'awaiting_input');
  f.choice.panel='alternative';
  f.goal.panel='alternative';
  f.goal.ordinal=2;
  f.completion.choices[0].message.tool_calls[0].id='q2';
  f.completion.choices[0].message.tool_calls[0].function.arguments='{"song_refs":["X"],"upcoming_number":2}';
  const retry=f.run();
  assert.equal(retry.state,'scope_verified');
  assert.equal(retry.tool.tool_call_id,'q2');
  assert.deepEqual(f.calls,['read','read','write','read']);
  assert.deepEqual(f.live.order,['A','B','C','X']);
});
test('M3 · 刚好能放到第三首及队中插入：按原意保序，写后重新读取，未改变播放项', () => {
  for (const tail of [[],['E']]) {
    const f=demo(['A','B','C','D',...tail]);
    assert.equal(f.run().state,'scope_verified');
    assert.deepEqual(f.calls,['read','write','read']);
    assert.deepEqual(f.live,{revision:8,current:'B',mode:'sequential',order:['A','B','C','D','X',...tail]});
    assert.equal(f.run().state,'not_dispatched'); // old selection's revision
    assert.equal(f.calls.filter(x=>x==='write').length,1);
  }
});
test('M4 · 只选歌不扩大权限；旧面板、位置偷换、同名错目标、并发或模式变化均不能写入', () => {
  for (const alter of [
    f=>{f.goal.canInsert=false;}, f=>{f.choice.task='other';}, f=>{f.choice.panel='old';},
    f=>{f.choice.ref='Y';}, f=>{f.goal.candidates=['Y'];}, f=>{f.live.revision++;},
    f=>{f.live.current='C';}, f=>{f.live.mode='shuffle';}, f=>{f.live.order.push('X');},
    f=>{f.live.order.push('B');},
    (f,fn)=>{fn.name='play';}, (f,fn)=>{fn.arguments='{';},
    (f,fn)=>{fn.arguments='{"song_refs":["X"],"upcoming_number":1}';},
    (f,fn)=>{fn.arguments='{"song_refs":["X"],"upcoming_number":3,"play":true}';}
  ]) {
    const f=demo(['A','B','C','D']);
    alter(f,f.completion.choices[0].message.tool_calls[0].function);
    const before=structuredClone(f.live);
    assert.equal(f.run().state,'not_dispatched');
    assert.ok(!f.calls.includes('write'));
    assert.deepEqual(f.live,before);
  }
});
test('M5 · 截断、纯正文、缺 ID 和不支持的多调用整批拦截，不制造回填消息', () => {
  for (const alter of [
    c=>{c.finish_reason='length';}, c=>{c.finish_reason='stop';},
    c=>{c.message={role:'assistant',content:'已加入'};},
    c=>{c.message.tool_calls[0].id='';}, c=>{c.message.tool_calls.push(c.message.tool_calls[0]);}
  ]) {
    const f=demo();
    alter(f.completion.choices[0]);
    assert.throws(f.run,/tool envelope/);
    assert.deepEqual(f.calls,[]);
  }
});
test('M6 · 写入后失联、回读位置错误或切歌：未知，禁止宣称完成或自动重发', () => {
  for (const fault of [
    () => {throw Error('lost ack');}, s => s.order.reverse(), s => {s.current='X';}
  ]) {
    const f=demo(['A','B','C','D','E']);
    const insert=f.host.insertIfCurrent;
    f.host.insertIfCurrent = proposal => { insert(proposal); fault(f.live); return true; };
    const out=f.run();
    assert.equal(out.state,'unknown');
    assert.equal(JSON.parse(out.tool.content).code,'reconcile_first');
    assert.equal(f.calls.filter(x=>x==='write').length,1);
  }
});
