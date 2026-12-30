'use strict';

// 目标模式：client 中英文文案普通模块的冻结与产物接线锁。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { REPO_ROOT } = require('../scripts/lib/chunk-decode.mjs');
const { I18N_MODULE_REL, i18nSource, ZH, EN } = require('./helpers/client-i18n.cjs');

test('CI18N-01 旧 i18n chunk 退役，普通模块与测试单一入口在位', () => {
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'src/client/i18n.js')), false);
  assert.equal(fs.existsSync(path.join(REPO_ROOT, I18N_MODULE_REL)), true);
  assert.equal(typeof ZH, 'object');
  assert.equal(typeof EN, 'object');
});

// 语音裁剪：语音相关键（voice*/errVoice*/tabVoice）整体删除，键数随之下降；判据仍是两侧键集严格相等 + 数量锁。
test('CI18N-02 ZH/EN 顶层键集完全相等且保持 130 键', () => {
  const zhKeys = Object.keys(ZH).sort();
  const enKeys = Object.keys(EN).sort();
  assert.equal(zhKeys.length, 130);
  assert.equal(enKeys.length, 130);
  assert.deepEqual(zhKeys, enKeys);
  assert.deepEqual(zhKeys.filter((k) => /voice/i.test(k)), [], '语音文案键不得回流');
});

test('CI18N-03 用户可见文案快照仍逐字命中', () => {
  const source = i18nSource();
  for (const fragment of [
    "navModelPlugins: '提示词增强'",
    "enhanceButton: '优化'",
    "titleResult: '点击恢复原文'",
  ]) {
    assert.ok(source.includes(fragment), '文案锚点缺失：' + fragment);
  }
});

test('CI18N-04 共享运行时聚合文案模块，产物不再装载旧 chunk', () => {
  const shared = fs.readFileSync(path.join(REPO_ROOT, 'src/client/common/runtime.cjs'), 'utf8');
  const client = fs.readFileSync(path.join(REPO_ROOT, 'lib/client.cjs'), 'utf8');
  assert.ok(shared.includes("require('./i18n.cjs')"));
  assert.ok(shared.includes('ZH: i18n.ZH'));
  assert.ok(client.includes('src/client/common/i18n.cjs'));
  assert.equal(client.includes('src/client/i18n.js'), false);
  assert.equal((client.match(/require\(['"]\.\.?\//g) || []).length, 0);
});

test('CI18N-06 已纠偏文案不得回退（2026-11-22 批1/批2 文案-契约锁）', () => {
  assert.match(ZH.cfgHint, /DSH 配置目录/, '设置说明必须写明磁盘双写，不得退回「只存浏览器」');
  assert.match(EN.cfgHint, /DSH config directory/);
  assert.match(ZH.cfgContextNote, /2400/, '预算说明必须写明记忆链 2400 上限（D3）');
  assert.match(EN.cfgContextNote, /2400/);
  assert.match(ZH.cfgModeHintStandard, /调用模型/, 'standard 逐窗口判定会调用模型，不得写「不额外调用模型」');
  assert.equal(/不额外调用模型/.test(ZH.cfgModeHintStandard), false);
  assert.equal(/no extra model call/i.test(EN.cfgModeHintStandard), false);
  assert.match(ZH.cfgModeHintLite, /最近 1 轮会话/);
  assert.match(EN.cfgModeHintLite, /latest conversation round/);
  assert.equal(Object.keys(ZH).length, Object.keys(EN).length, '文案锁不改变键数平衡');
});

test('CI18N-05 构建后 ZH/EN 仍从共享运行时同名解构', () => {
  const client = fs.readFileSync(path.join(REPO_ROOT, 'lib/client.cjs'), 'utf8');
  assert.ok(client.includes('ZH: i18n.ZH'));
  assert.ok(client.includes('EN: i18n.EN'));
  assert.ok(client.includes('dictionary: ZH'));
});
