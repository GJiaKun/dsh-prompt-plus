'use strict';

// 状态语义收口锁：增强结果的四态语义。
//   changed | unchanged | skipped | failed
// 关键约束：失败优先于跳过与无改动；degraded 只表示结果质量下降，不改变终态类别。
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const result = require(path.join(ROOT, 'src', 'shared', 'contracts', 'result.cjs'));
const { commitEnhanceResult } = require(path.join(ROOT, 'src', 'shared', 'contracts', 'enhance-result.cjs'));

test('SSA-01 增强四态：超时失败、截断失败、原样、改动均可判', () => {
  assert.equal(result.resultStatusOf(commitEnhanceResult({ timedOut: true })), 'failed');
  assert.equal(result.resultStatusOf(commitEnhanceResult({ kind: 'maxtokens', text: '' })), 'failed');
  assert.equal(result.resultStatusOf(commitEnhanceResult({ kind: 'ok', before: 'a', text: 'a' })), 'unchanged');
  assert.equal(result.resultStatusOf(commitEnhanceResult({ kind: 'ok', before: 'a', text: 'b' })), 'changed');
});

test('SSA-02 degraded 不改变终态：降级但成功仍是 changed/unchanged，失败仍是 failed', () => {
  assert.equal(result.resultStatusOf({ ok: true, changed: true, degraded: ['docs'] }), 'changed');
  assert.equal(result.resultStatusOf({ ok: true, changed: false, degraded: ['history-timeout'] }), 'unchanged');
  assert.equal(result.resultStatusOf({ ok: false, code: 'TIMEOUT', degraded: ['docs'] }), 'failed');
});

test('SSA-06 所有后处理结果共享同一形状：status/text/changes/reason/degraded', () => {
  const out = result.postprocessOutcomeOf({ ok: true, text: 'b', before: 'a', removed: ['嗯'], reason: 'fixture', degraded: ['docs'] });
  assert.deepEqual(out, { status: 'changed', text: 'b', changes: ['嗯'], reason: 'fixture', degraded: true });
});
