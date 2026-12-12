'use strict';
// Read only immutable, known paths from an existing local Git object database.
// Never execute the user's worktree, check out a branch, or fall back to current HEAD.
const {execFileSync, spawnSync} = require('node:child_process');
const {mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {resolve, join, dirname} = require('node:path');
const repo = process.argv[2];
if (!repo) {
  console.error('用法：node cases/replay-nexa.cjs <含 Nexa Stable 159 的本地 Git 仓库>');
  process.exit(2);
}
const pin = '78a926e657ee32654d85653c765018776c3ab792';
const env = {...process.env, GIT_NO_REPLACE_OBJECTS:'1', GIT_NO_LAZY_FETCH:'1', GIT_ALLOW_PROTOCOL:''};
const read = (type, name) => execFileSync('git', ['-C', resolve(repo), 'cat-file', type, name], {
  maxBuffer: 12 * 1024 * 1024, env, stdio:['ignore','pipe','pipe']
});
const tests = ['harness-native', 'harness-work', 'agnes156-wire', 'fusion155-wire', 'nexa-stable158-work-card']
  .map(n => 'tests/' + n + '.test.cjs');
const paired = ['nexa-agent.js', 'nexa-agent-native.js', 'nexa-agent-work.css'];
const files = [
  ...tests,
  ...paired.map(n => 'android/app/src/main/assets/' + n),
  ...[...paired, 'agent-harness.js', 'todo.html', ...['core','goal','client','host','output','versions','work']
    .map(n => 'nexa-agent-' + n + '.js')].map(n => 'ui/' + n)
];
const scratch = mkdtempSync(join(tmpdir(), 'pah-nexa159-'));
try {
  read('commit', pin);
  for (const file of files) {
    const target = join(scratch, file);
    mkdirSync(dirname(target), {recursive:true});
    writeFileSync(target, read('blob', pin + ':' + file), {flag:'wx'});
  }
  console.log('Nexa @ ' + pin + ' · 原有生产源码与专项测试；服务商、存储和提醒桥使用测试替身');
  // Only exercise the checked-in local fixtures. Do not contact external providers.
  const out = spawnSync(process.execPath, ['--test', ...tests], {
    cwd: scratch, stdio:'inherit', timeout:120000, env:{...env, TZ:'Asia/Shanghai'}
  });
  if (out.error) throw out.error;
  process.exitCode = out.status ?? 1;
  if (process.exitCode === 0) {
    const work = readFileSync(join(scratch, 'tests/harness-work.test.cjs'), 'utf8');
    const boundary = work.indexOf("\ntest('optional empty lookup");
    if (boundary < 0) throw Error('fixture boundary not found');
    const checks = readFileSync(join(__dirname, 'diagnose-159.js.txt'), 'utf8');
    const diagnostic = 'tests/pah-diagnostics.cjs';
    writeFileSync(join(scratch, diagnostic), work.slice(0,boundary) + '\n' + checks, {flag:'wx'});
    console.log('另跑两个基线诊断；复现缺口不代表功能通过。');
    const replay = spawnSync(process.execPath, [diagnostic], {
      cwd:scratch, stdio:'inherit', timeout:20000, env:{...env, TZ:'Asia/Shanghai'}
    });
    if (replay.error) throw replay.error;
    process.exitCode = replay.status ?? 1;
  }
} catch (error) {
  console.error('无法回放：请确认 Git 可用、包含指定版本的完整对象且临时目录可写。不会切到其他版本。');
  console.error(error.stderr?.toString().trim() || error.message);
  process.exitCode = 1;
} finally {
  rmSync(scratch, {recursive:true, force:true});
}
