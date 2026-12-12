'use strict';
// Acceptance oracles for a test harness, not a replacement for an app's permission,
// persistence or native scheduler. Inputs come from trusted test/host code, not a model.
const {isDeepStrictEqual: equal} = require('node:util');

function inspect(expected, receipts, readback) {
  const seen = new Set(), bound = new Map(), approved = new Set();
  const verified = [], missing = [], issues = [];
  const validId = x => typeof x === 'string' && x.trim() !== '';
  if (!validId(expected.task) || !Array.isArray(expected.effects) || !expected.effects.length) throw Error('empty goal');
  for (const e of expected.effects) {
    if (!validId(e.id) || approved.has(e.id) || !validId(e.tool) ||
        !e.fields || Object.getPrototypeOf(e.fields) !== Object.prototype || !Object.keys(e.fields).length ||
        ('create' in e && typeof e.create !== 'boolean') ||
        ('target' in e && !validId(e.target)) || ('after' in e && !validId(e.after)) ||
        [e.create === true, e.target != null, e.after != null].filter(Boolean).length !== 1 ||
        (e.after != null && !approved.has(e.after))) throw Error('bad effect: ' + e.id);
    approved.add(e.id);
    const candidates = receipts.filter(r => r.effect === e.id && r.task === expected.task);
    if (!candidates.length) { missing.push(e.id); continue; }
    const r = candidates[0];
    const target = e.create === true ? r.entity : e.after != null ? bound.get(e.after) : e.target;
    if (candidates.length !== 1 || !validId(target) || r.entity !== target ||
        r.tool !== e.tool || r.ok !== true || (e.create === true && seen.has(target))) {
      issues.push(e.id + ':identity'); continue;
    }
    const live = readback(e.tool, target);
    if (!live || live.entity !== target || !Object.entries(e.fields).every(([k, v]) =>
      Object.hasOwn(live, k) && equal(live[k], v))) {
      issues.push(e.id + ':readback'); continue;
    }
    bound.set(e.id, target);
    if (e.create === true) seen.add(target);
    verified.push(e.id);
  }
  // A mixed ledger must stop the caller even if every intended effect passed.
  // It cannot by itself prove an unauthorized write: the host must reconcile.
  if (receipts.some(r => r.task !== expected.task || !approved.has(r.effect))) {
    issues.push('out_of_scope');
    return {state:'scope_conflict', verified, missing, issues};
  }
  const state = issues.length || missing.length
    ? verified.length ? 'partial' : receipts.length ? 'unknown' : 'no_evidence'
    : 'verified';
  return {state, verified, missing, issues};
}

// Narrow scenario: an action request receives only unsupported completion prose.
// Each exchange is ONE wire attempt, with transport fallback turned off.
async function checkClaims(exchange, inspectHost) {
  for (let sent = 1; sent <= 2; sent++) {
    const proposal = await exchange(sent === 1 ? 'request' : 'supply_evidence_or_clarify');
    const proof = await inspectHost();
    if (proof.state !== 'no_evidence') return {state:proof.state, sent};
    if (proposal.kind !== 'completion_claim') return {state:'route_to_host', sent};
  }
  return {state:'unverified', sent:2};
}

// Single-operation asynchronous host adapter for fault injection. reserve() must
// record a durable, unique intent before dispatch. Only the host can reconcile;
// a timeout detaches this caller, NOT an already-started native side effect.
async function guardWrite({operationId, host, signal, deadlineMs = 1000, clock = () => performance.now()}) {
  if (typeof operationId !== 'string' || !operationId.trim() || !Number.isFinite(deadlineMs) || deadlineMs <= 0) throw Error('invalid budget or key');
  const due = clock() + deadlineMs;
  if (!Number.isFinite(due)) throw Error('invalid clock');
  const stop = new AbortController();
  function expired() {
    const now = clock();
    if (!Number.isFinite(now) || now >= due) stop.abort('timeout');
    return stop.signal.aborted;
  }
  const cancel = () => stop.abort('cancelled');
  if (signal?.aborted) cancel();
  else signal?.addEventListener('abort', cancel, {once:true});
  const timer = setTimeout(() => stop.abort('timeout'), deadlineMs);
  let sent = false;
  const interrupted = () => ({state:sent ? 'unknown' : 'not_dispatched', reason: stop.signal.reason});
  const halted = new Promise(resolve => {
    if (stop.signal.aborted) resolve(interrupted());
    else stop.signal.addEventListener('abort', () => resolve(interrupted()), {once:true});
  });
  async function run() {
    if (expired()) return interrupted();
    const reserved = await host.reserve(operationId, stop.signal);
    if (expired()) return interrupted();
    if (reserved !== true) return {state:'needs_reconciliation'};
    sent = true;
    await host.execute(operationId, stop.signal);
    if (expired()) return interrupted();
    const proof = await host.verify(operationId, stop.signal);
    if (expired()) return interrupted();
    return {state: proof === true ? 'verified' : 'unknown'};
  }
  try { return await Promise.race([halted, run()]); }
  catch { return {state:sent ? 'unknown' : 'not_dispatched', reason:'host_error'}; }
  finally { clearTimeout(timer); signal?.removeEventListener('abort', cancel); }
}
module.exports = {inspect, checkClaims, guardWrite};
