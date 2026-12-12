'use strict';
const {test} = require('node:test');
const {strict: assert} = require('node:assert');
const {createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');

for (const [path, digest] of [
  ['AGENT_RESEARCH.md', '5fba67fd2de876405d7efaf0e4bf5914439b1a956308dd79d981d072e1505c12'],
  ['DOT_AGENT_RESEARCH.md', 'd990d9e007b307c27ff17c16418ced4f2fd4ec8beefc5d1f6d239e25ae5d5702']
]) {
  test('原始研究的 SHA-256 · ' + path, () => {
    const bytes = readFileSync(join(__dirname, '..', 'research', 'originals', path));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), digest);
  });
}
