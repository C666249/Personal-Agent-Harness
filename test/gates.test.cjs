'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {setImmediate: flush} = require('node:timers/promises');
const {inspect, checkClaims, guardWrite} = require('../lib/gates.cjs');

// Independently fixed expected outcome. No value is derived from model arguments.
const goal = {task:'reading', effects:[1,2,3].flatMap(i => [
  {id:'todo'+i, tool:'create_todo', create:true, fields:{date:'2099-04-0'+i, title:'练习 '+i}},
  {id:'alarm'+i, tool:'set_reminder', after:'todo'+i, fields:{at:'2099-04-0'+i+'T20:00:00+08:00', fired:false}}
])};
function fixture() {
  const receipts = [], records = new Map();
  for (const [n, id, date] of [[1,'A','2099-04-01'], [2,'B','2099-04-02'], [3,'C','2099-04-03']]) {
    records.set('create_todo:'+id, {entity:id, title:'练习 '+n, date});
    records.set('set_reminder:'+id, {entity:id, at:date+'T20:00:00+08:00', fired:false});
    for (const [key,tool] of [['todo','create_todo'], ['alarm','set_reminder']]) {
      receipts.push({task:'reading', effect:key+n, tool, ok:true, entity:id});
    }
  }
  return {receipts, records, check:() => inspect(goal, receipts, (tool,id) => records.get(tool+':'+id))};
}

test('E1 · 三天六个独立效果；接收顺序不代替依赖关系', () => {
  const f = fixture(); f.receipts.reverse();
  const x = f.check(); assert.equal(x.state,'verified'); assert.equal(x.verified.length,6);
});
test('E2 · 少一条、重复 ID、其他任务或额外写入都不能算完成', () => {
  for (const breakIt of [
    a => a.pop(), a => a.push(a[0]), a => {a[2].entity='A';}, a => {a[3].entity='A';},
    a => {a[1].task='old';}, a => a.push({...a[0], effect:'extra'}), a => {a[4].ok=false;}
  ]) {
    const f=fixture(); breakIt(f.receipts); assert.notEqual(f.check().state,'verified');
  }
});
test('E3 · 第二个提醒回读缺失，保留 2 个待办 + 1 条已核验提醒', () => {
  const f=fixture(); f.records.delete('set_reminder:B'); f.receipts.splice(4);
  const r=f.check(); assert.equal(r.state,'partial');
  assert.deepEqual(r.verified,['todo1','alarm1','todo2']);
  assert.deepEqual(r.issues,['alarm2:readback']); assert.deepEqual(r.missing,['todo3','alarm3']);
});
test('E4 · 没有执行回执，即使库里已有相同内容，也不能归功于本次任务', () => {
  const f=fixture(); f.receipts.length=0; assert.equal(f.check().state,'no_evidence');
});
test('E5 · 跨应用：队列有歌不等于插对位置；以当时播放 B 的“下第三首”为准', () => {
  const expected={task:'queue',effects:[{id:'insert',tool:'enqueue',target:'main',
    fields:{playing:'B',order:['A','B','C','D','X','E']}}]};
  const receipt=[{task:'queue',effect:'insert',entity:'main',tool:'enqueue',ok:true}];
  const check = order => inspect(expected,receipt,() => ({entity:'main',playing:'B',order}));
  assert.equal(check(['A','B','X','C','D','E']).state,'unknown');
  assert.equal(check(['A','B','C','D','X','E']).state,'verified');
});
test('B1 · 无证据空报只纠正一次，真实发送次数不超过两次', async () => {
  const calls=[];
  const result=await checkClaims(async action => { calls.push(action); return {kind:'completion_claim'}; },
    () => ({state:'no_evidence'}));
  assert.deepEqual(calls,['request','supply_evidence_or_clarify']);
  assert.deepEqual(result,{state:'unverified',sent:2});
});
test('B2 · 需要选择时移交宿主；部分写入不追加空报纠错请求', async () => {
  for (const [kind,proof,state] of [['ask_user','no_evidence','route_to_host'],['completion_claim','partial','partial']]) {
    assert.deepEqual(await checkClaims(() => ({kind}), () => ({state:proof})), {state,sent:1});
  }
});

function delayed(stage) {
  const keys = new Set(), log = [];
  let unblock, reached;
  const blocker=new Promise(resolve => {unblock=resolve;});
  const ready=new Promise(resolve => {reached=resolve;});
  const step=async name => {log.push(name); if (stage===name) {reached(); await blocker;}};
  return {unblock, ready, keys, log, host:{
    async reserve(key) {if (keys.has(key)) return false; keys.add(key); await step('reserve'); return true;},
    async execute() {await step('execute');},
    async verify() {await step('verify'); return true;}
  }};
}
for (const stage of ['reserve','execute','verify']) {
  test('C · 取消悬挂的 '+stage+'，迟到结果不推进，重试前要对账', {timeout:3000}, async () => {
    const f=delayed(stage), controller=new AbortController();
    const options={operationId:'op1',host:f.host};
    const task=guardWrite({...options, signal:controller.signal});
    await f.ready; controller.abort();
    const result=await task;
    assert.deepEqual(result,{state:stage==='reserve'?'not_dispatched':'unknown',reason:'cancelled'});
    assert.ok(f.keys.has('op1'));
    const before=f.log.slice();
    f.unblock(); await flush(); assert.deepEqual(f.log,before);
    assert.equal((await guardWrite(options)).state,'needs_reconciliation');
    assert.deepEqual(f.log,before);
  });
}
test('C · 忽略取消信号的异步写入到期，不能自动重发或显示成功', {timeout:3000}, async () => {
  const f=delayed('execute');
  const result=await guardWrite({operationId:'op1',host:f.host,deadlineMs:25});
  assert.deepEqual(result,{state:'unknown',reason:'timeout'});
  f.unblock(); await flush(); assert.deepEqual(f.log,['reserve','execute']);
});
test('C · 日志不可写时不派发；真实路径先预留、再写、后读', async () => {
  const f=delayed(null);
  const failed=await guardWrite({operationId:'op1',host:{...f.host,reserve(){throw Error('disk full');}}});
  assert.equal(failed.state,'not_dispatched'); assert.deepEqual(f.log,[]);
  assert.equal((await guardWrite({operationId:'op2',host:f.host})).state,'verified');
  assert.deepEqual(f.log,['reserve','execute','verify']);
});

test('E6 · 非布尔创建标志、空 ID 或非法字段不构成可核验目标', () => {
  for (const invalid of [{create:'false'}, {target:''}, {target:42}, {fields:['a']}, {fields:{}}, {after:''}]) {
    const scope={task:'edit',effects:[{id:'one',tool:'edit',target:'authorized',fields:{title:'A'},...invalid}]};
    const out=[{task:'edit',effect:'one',tool:'edit',entity:'other',ok:true}];
    assert.throws(() => inspect(scope,out,() => ({entity:'other',title:'A'})),/bad effect/);
  }
});
test('C · 定时器未抢到主线程时，仍须逐段检查单调时钟', async () => {
  for (const stage of ['reserve','execute','verify']) {
    let now=0;
    const log=[];
    const order=['reserve','execute','verify'];
    const host=Object.fromEntries(order.map(k => [k,() => {
      log.push(k); if (stage===k) now=35; return true;
    }]));
    const out=await guardWrite({operationId:'op',host,clock:()=>now,deadlineMs:5});
    assert.deepEqual(out,{state:stage==='reserve'?'not_dispatched':'unknown',reason:'timeout'});
    assert.deepEqual(log,order.slice(0,order.indexOf(stage)+1));
  }
  for (const operationId of ['','  ',1,false,{}]) {
    await assert.rejects(guardWrite({operationId}),/invalid/);
  }
});

test('E7 · 六份都对也不能遮住跨任务或计划外回执，先隔离对账', async () => {
  for (const extra of [{task:'old'}, {effect:'other'}]) {
    const f = fixture();
    f.receipts.push({...f.receipts[0], ...extra});
    const result = f.check();
    assert.equal(result.state, 'scope_conflict');
    assert.equal(result.verified.length, 6);
    assert.deepEqual(result.issues, ['out_of_scope']);
    const next = await checkClaims(() => ({kind:'completion_claim'}), f.check);
    assert.deepEqual(next, {state:'scope_conflict', sent:1});
  }
});

test('E8 · Study Hub 迁移示例：本人选择、旧版答案都不是本题当前发布的标准答案', () => {
  const expected = {task:'review', effects:[{id:'key', tool:'read_key', target:'q17',
    fields:{revision:4, source:'published_key', choices:['B']}}]};
  const receipts = [{task:'review',effect:'key',entity:'q17',tool:'read_key',ok:true}];
  const row = {entity:'q17', revision:4, source:'published_key', choices:['B']};
  const check = changes => inspect(expected, receipts, () => ({...row,...changes})).state;
  assert.equal(check({source:'my_answer'}), 'unknown');
  assert.equal(check({revision:3}), 'unknown');
  assert.equal(check({choices:['A']}), 'unknown');
  assert.equal(check({}), 'verified');
});
