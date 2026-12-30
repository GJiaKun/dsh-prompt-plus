'use strict';

// 目标模式：client 配置/状态普通模块与 timerRef 接线锁。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { REPO_ROOT } = require('../scripts/lib/chunk-decode.mjs');
const { createClientState } = require('../src/client/common/state.cjs');

test('CSTATE-01 旧 state chunk 退役，工厂在位', () => {
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'src/client/state.js')), false);
  assert.equal(typeof createClientState, 'function');
});

test('CSTATE-02 cloneDefaults 返回既有 v2 配置结构', () => {
  const api = createClientState({ host: { call: async () => ({ ok: true, config: null }) } });
  const d = api.cloneDefaults();
  assert.equal(d.version, 2);
  assert.equal(d.mode, 'base');
  assert.equal(d.context.budgetChars, 4000);
  assert.deepEqual(d.template.texts, { base: '', lite: '', standard: '', smart: '', publish: '' });
  assert.deepEqual(d.fallback, []);
});

test('CSTATE-03 saveConfig 只提交 patch，不整份覆盖磁盘配置', async () => {
  const calls = [];
  const host = { call: (method, args) => { calls.push({ method, args }); return Promise.resolve({ ok: true }); } };
  const api = createClientState({ host });
  await Promise.resolve();
  api.configState.value = api.cloneDefaults();
  calls.length = 0;
  api.saveConfig({ params: { timeoutMs: 30000 } });
  const set = calls.find((c) => c.method === 'config/set');
  assert.ok(set, '必须发 config/set');
  assert.deepEqual(set.args.config, { params: { timeoutMs: 30000 } });
});

test('CSTATE-04 host 启动同步成功后写入 sanitize 结果并解除 fresh', async () => {
  const host = {
    call: async (method) => method === 'config/get'
      ? { ok: true, config: { version: 2, memory: true, fallback: [{ provider: 'p', model: 'm' }] } }
      : { ok: true },
  };
  const api = createClientState({ host });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(api.configState.hostSync, true);
  assert.equal(api.configState.fresh, false);
  assert.equal(api.configState.value.memory, true);
  assert.deepEqual(api.configState.value.fallback, [{ provider: 'p', model: 'm' }]);
});

// 保存后用同一份存储重新创建状态，相当于刷新页面。
function reloadWith(patch) {
  const data = new Map();
  const storage = { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
  const host = { call: () => new Promise(() => {}) }; // 磁盘同步不返回，只看本地存储
  const before = createClientState({ host, storage });
  before.saveConfig(patch(before.configState.value));
  return createClientState({ host, storage }).configState.value;
}

test('CSTATE-06 设置页能选的每个档位和内置模板，刷新后都保持不变', () => {
  const C = require('../src/client/common/constants.cjs');
  const lost = [];
  const check = (label, actual, expected) => { if (actual !== expected) lost.push(label + ': ' + expected + ' -> ' + actual); };
  for (const mode of C.MODE_VALUES) {
    for (const n of C.MODE_BUDGET_OPTIONS[mode]) {
      check(mode + ' budgetChars', reloadWith((c) => ({ mode, context: { ...c.context, budgetChars: n } })).context.budgetChars, n);
    }
    for (const [key, options] of [['timeoutMs', C.MODE_TIMEOUT_OPTIONS], ['maxTokens', C.MODE_MAXTOKENS_OPTIONS], ['outputLimit', C.MODE_OUTPUTLIMIT_OPTIONS]]) {
      for (const n of options[mode]) check(mode + ' ' + key, reloadWith((c) => ({ mode, params: { ...c.params, [key]: n } })).params[key], n);
    }
    for (const pick of C.TEMPLATE_BUILTIN_KEYS) {
      check(mode + ' pick', reloadWith((c) => ({ mode, template: { ...c.template, pick: { ...c.template.pick, [mode]: pick } } })).template.pick[mode], pick);
    }
  }
  assert.deepEqual(lost, []);
});

test('CSTATE-07 旧模板名迁为增量模板；不认识的模板和档位回退默认', () => {
  const api = createClientState({ host: { call: () => new Promise(() => {}) } });
  const v = api.sanitizeV2({ version: 2, template: { pick: { base: 'supplement', lite: 'dev', standard: 'nope', smart: 'custom:9' } }, context: { budgetChars: 999 } });
  assert.deepEqual(v.template.pick, { base: 'increment', lite: 'increment', standard: 'default', smart: 'default', publish: 'default' });
  assert.equal(v.context.budgetChars, 4000);
});

test('CSTATE-05 产物内联状态模块，app 同步 timerRef', () => {
  const shared = fs.readFileSync(path.join(REPO_ROOT, 'src/client/common/runtime.cjs'), 'utf8');
  const app = fs.readFileSync(path.join(REPO_ROOT, 'src/client/app.cjs'), 'utf8');
  const client = fs.readFileSync(path.join(REPO_ROOT, 'lib/client.cjs'), 'utf8');
  assert.ok(shared.includes("require('./state.cjs')"));
  assert.ok(app.includes("timerRef.value = ctx.get('std:timer')"));
  assert.ok(client.includes('src/client/common/state.cjs'));
  assert.ok(client.includes('createClientState({ host: d.host, timerRef, storage })'));
  assert.ok(client.includes('const configState = configApi.configState;'));
});
