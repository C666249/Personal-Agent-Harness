'use strict';
// MUSIC-02 offline acceptance adapter. The host supplies a trusted goal, a live
// panel event and unique IDs. One complete, normalized call for ONE NEW song;
// this is neither a network parser nor an Android persistence/authorization layer.
function resumeQueue({goal, choice, completion, host}) {
  const valid = id => typeof id === 'string' && id.trim() !== '';
  const turn = completion?.choices;
  const message = turn?.[0]?.message;
  const calls = message?.tool_calls;
  const call = calls?.[0];
  if (!Array.isArray(turn) || turn.length !== 1 || turn[0]?.finish_reason !== 'tool_calls' ||
      message?.role !== 'assistant' || !Array.isArray(calls) || calls.length !== 1 ||
      !valid(call?.id) || call.type !== 'function' || !valid(call.function?.name) ||
      typeof call.function.arguments !== 'string') {
    throw Error('incomplete or unsupported tool envelope');
  }
  const reply = (state, proof, prompt) => ({
    state, prompt, tool: {role:'tool', tool_call_id:call.id, content:JSON.stringify(proof)}
  });
  const refuse = (code, fields = {}, prompt) =>
    reply(prompt ? 'awaiting_input' : 'not_dispatched', {ok:false, state:'not_dispatched', code, ...fields}, prompt);
  if (goal.canInsert !== true || !valid(goal.task) || !valid(goal.panel) ||
      choice?.task !== goal.task || choice.panel !== goal.panel || !valid(choice.ref) ||
      !goal.candidates.includes(choice.ref)) return refuse('invalid_selection_or_scope');
  const n = goal.ordinal, ref = choice.ref;
  let args;
  try { args = JSON.parse(call.function.arguments); } catch { return refuse('invalid_json'); }
  if (call.function.name !== 'add_to_queue' || !Number.isSafeInteger(n) || n < 1 ||
      args?.upcoming_number !== n || !Array.isArray(args.song_refs) ||
      args.song_refs.length !== 1 || args.song_refs[0] !== ref || Object.keys(args).length !== 2) {
    return refuse('proposal_mismatch');
  }

  let before;
  try { before = host.read(); } catch { return refuse('snapshot_unavailable'); }
  if (!Number.isSafeInteger(goal.revision) || before?.revision !== goal.revision ||
      !valid(goal.current) || before.current !== goal.current || before.mode !== 'sequential') {
    return refuse('refresh_queue');
  }
  const order = before.order;
  if (!Array.isArray(order) || !order.every(valid) || new Set(order).size !== order.length ||
      !order.includes(goal.current) || order.includes(ref)) return refuse('needs_identity_check');

  // Slot comes from the user goal and the fresh host snapshot, not the model's default.
  const index = order.indexOf(goal.current);
  const pending = order.length - index - 1;
  const max = pending + 1;
  if (n > max) {
    return refuse('queue_too_short', {requested:n, pending, max},
      '当前曲后有' + pending + '首待播，最多可排到第' + max + '首。未改动队列。改放第' + max + '首，还是取消？');
  }
  const slot = index + n;
  const expected = [...order.slice(0, slot), ref, ...order.slice(slot)];
  const unknown = () => reply('unknown', {ok:false, state:'unknown', code:'reconcile_first'});
  try {
    // Demo host must compare revision/current/mode and write atomically.
    const ack = host.insertIfCurrent({revision:goal.revision, current:goal.current,
      mode:'sequential', slot, ref});
    if (ack !== true) return unknown();
    const after = host.read();
    if (!Number.isSafeInteger(after?.revision) || after.revision <= goal.revision ||
        after.current !== goal.current || after.mode !== 'sequential' ||
        !Array.isArray(after.order) || after.order.length !== expected.length ||
        !expected.every((id,i) => after.order[i] === id)) return unknown();
    return reply('scope_verified', {ok:true, state:'verified', ref, ordinal:n});
  } catch { return unknown(); }
}

module.exports = {resumeQueue};
