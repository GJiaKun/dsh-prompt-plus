'use strict';

// 新草稿与续写的区分：换主题应重新开始，改写、追加、撤回后再改应保留记忆。
const test = require('node:test');
const assert = require('node:assert/strict');
const { isSameTask } = require('../src/client/common/draft-relation.cjs');

const LOGIN = {
  input: '修复登录接口的超时问题',
  output: '请修复登录接口的超时问题：定位超时发生的环节，保持现有对外接口与返回结构不变，并说明修改原因。',
};
const ENGLISH = {
  input: 'fix the login timeout bug',
  output: 'Fix the login timeout bug: locate the step that times out, keep the public API unchanged, and explain the change.',
};

test('REL-01 换主题重写 ⇒ 新任务', () => {
  for (const [draft, round] of [
    ['写一份周报模板', LOGIN],
    ['写一首秋天的诗，四句，押韵', LOGIN],
    ['帮我设计一个纸牌游戏，支持 2-4 人，要有记分和撤销', LOGIN],
    ['分析一下为什么构建产物体积变大了，并给出可以裁剪的模块清单', LOGIN],
    ['write a weekly report template for the design team', ENGLISH],
    ['summarize this article in three bullet points', ENGLISH],
    ['write a weekly report template', LOGIN],
    // 只有「修复」「优化」「fix」这类通用动词相同，不算同一件事
    ['修复导出', { input: '修复登录', output: '请修复登录功能中存在的问题，保持现有接口不变。' }],
    ['优化首页', { input: '优化登录', output: '请优化登录功能，保持现有接口不变。' }],
    ['帮我修复一下导出功能的问题', { input: '帮我修复一下登录功能的问题', output: '请修复登录功能中存在的问题。' }],
    ['fix the export button', ENGLISH],
  ]) assert.equal(isSameTask(draft, round), false, draft);
});

test('REL-02 小改、删减、追加、撤回后再改 ⇒ 续写', () => {
  for (const [draft, round] of [
    [LOGIN.output + '另外补充单元测试。', LOGIN],
    [LOGIN.output.slice(0, 20), LOGIN],
    ['修复登录', LOGIN],
    // 清空后只写相对上一版的调整
    ['再短一点', LOGIN],
    ['翻译成英文', LOGIN],
    ['接着上轮的方案，把配置改成可热更新', LOGIN],
    ['make it shorter', ENGLISH],
    ['修复登录接口的超时问题，顺便看看注册接口', LOGIN],
    [LOGIN.output + '\n' + '还需要整理部署文档、更新监控面板、核对告警阈值、通知值班同事、准备回滚预案。'.repeat(3), LOGIN],
    [ENGLISH.input + ' and add a regression test', ENGLISH],
    [ENGLISH.output.replace('explain the change', 'write release notes'), ENGLISH],
  ]) assert.equal(isSameTask(draft, round), true, draft);
});

test('REL-03 信息不足时不误删记忆', () => {
  assert.equal(isSameTask('？', LOGIN), true);
  assert.equal(isSameTask('', LOGIN), true);
  assert.equal(isSameTask('任意内容', undefined), true);
});
