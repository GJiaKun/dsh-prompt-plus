'use strict';

// 真实按钮组件 + 真实增强会话模块：验证结果写入输入框之后的草稿同步行为。
const test = require('node:test');
const assert = require('node:assert/strict');
const { createClientHelpers } = require('../src/client/common/helpers.cjs');
const { createEnhanceButton } = require('../src/client/domains/enhance/button.cjs');
const { resultStatusOf } = require('../src/shared/contracts/result.cjs');
const { ZH } = require('../src/client/common/i18n.cjs');

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** 只实现按钮用到的 hooks；effect 按依赖变化执行，与 React 语义一致。 */
function createReact() {
  const slots = [];
  let index = 0;
  let pending = [];
  return {
    begin() { index = 0; pending = []; },
    commit() {
      for (const { i, fn } of pending) {
        if (slots[i].cleanup) slots[i].cleanup();
        slots[i].cleanup = fn() || null;
      }
    },
    unmount() { for (const slot of slots) if (slot && slot.cleanup) slot.cleanup(); },
    React: {
      Fragment: 'fragment',
      createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
      useState(initial) {
        const i = index++;
        if (!slots[i]) slots[i] = { value: typeof initial === 'function' ? initial() : initial };
        return [slots[i].value, (next) => { slots[i].value = typeof next === 'function' ? next(slots[i].value) : next; }];
      },
      useRef(initial) {
        const i = index++;
        if (!slots[i]) slots[i] = { current: initial };
        return slots[i];
      },
      useEffect(fn, deps) {
        const i = index++;
        const prev = slots[i];
        if (prev && deps && deps.every((v, j) => v === prev.deps[j])) return;
        slots[i] = { deps, cleanup: prev && prev.cleanup };
        pending.push({ i, fn });
      },
    },
  };
}

function createSession(respond, seed) {
  const backing = new Map(Object.entries(seed || {}));
  const storage = {
    getItem: (k) => (backing.has(k) ? backing.get(k) : null),
    setItem: (k, v) => backing.set(k, v),
    removeItem: (k) => backing.delete(k),
  };
  const configState = { value: { mode: 'smart', memory: true } };
  const host = { call: () => Promise.resolve(respond()) };
  const helpers = createClientHelpers({ host, configState, dictionary: ZH, storage, resultStatusOf });
  const input = { draft: '' };
  const inputActions = { setDraft: (v) => { input.draft = v; } };
  let mounted = null;
  let tree = null;
  const noop = () => {};
  return {
    helpers,
    input,
    mount() {
      const harness = createReact();
      const Button = createEnhanceButton({
        ...helpers, React: harness.React, host, configState, timerSvc: null, rpcMethods: {},
        setLastDraft: noop, subscribeConfig: () => noop, saveConfig: noop, modeShortLabel: (t, m) => m,
      });
      mounted = { harness, Button };
      this.render();
    },
    render() {
      // 渲染两次：effect 里写回的草稿要在下一次渲染才可见
      for (let i = 0; i < 2; i++) {
        mounted.harness.begin();
        tree = mounted.Button({ sessionId: 's', input: { ...input }, inputActions });
        mounted.harness.commit();
      }
      return tree;
    },
    unmount() { mounted.harness.unmount(); },
    type(text) { input.draft = text; return this.render(); },
  };
}

test('BTN-01 结果写入后用户手动改回原文 ⇒ 保持原文，不再换回', async () => {
  const s = createSession(() => ({ ok: true, text: '增强结果' }));
  s.mount();
  s.type('原文').props.onClick();
  await flush();
  s.render();
  assert.equal(s.input.draft, '增强结果');
  s.type('原文');
  assert.equal(s.input.draft, '原文');
  assert.equal(s.helpers.storeFor('s').phase, 'idle');
});

test('BTN-02 增强期间切走会话 ⇒ 回来后补写一次结果', async () => {
  const s = createSession(() => ({ ok: true, text: '增强结果' }));
  s.mount();
  s.type('原文').props.onClick();
  s.unmount();
  await flush();
  assert.equal(s.input.draft, '原文', '切走时不写草稿');
  s.mount();
  assert.equal(s.input.draft, '增强结果');
  s.type('原文');
  assert.equal(s.input.draft, '原文', '补写只发生一次');
});

test('BTN-03 刷新页面后仍能补写未消费的结果', () => {
  const s = createSession(() => ({ ok: true }), { 'dsh-enh-result:s': JSON.stringify({ b: '原文', e: '增强结果' }) });
  s.input.draft = '原文';
  s.mount();
  assert.equal(s.input.draft, '增强结果');
});

test('BTN-04 等待期间继续写，失败后内容还在', async () => {
  const s = createSession(() => ({ ok: false, code: 'TIMEOUT' }));
  s.mount();
  s.type('原文').props.onClick();
  s.type('原文，等待时又写了一段');
  await flush();
  s.render();
  assert.equal(s.input.draft, '原文，等待时又写了一段');
});

test('BTN-05 截断与参考降级给出各自的提示', async () => {
  const titleFor = async (extra) => {
    const s = createSession(() => ({ ok: true, text: '增强结果', ...extra }));
    s.mount();
    s.type('原文').props.onClick();
    await flush();
    return s.render().props.title;
  };
  assert.equal(await titleFor({}), ZH.titleResult);
  assert.equal(await titleFor({ truncated: true, degraded: ['output-truncated'] }), ZH.titleTruncated);
  assert.equal(await titleFor({ degraded: ['docs'] }), ZH.degradedPrefix + ZH.degradedHint);
});

test('BTN-06 从未写进输入框的结果不进入记忆', async () => {
  const s = createSession(() => ({ ok: true, text: '增强结果' }));
  s.mount();
  s.type('原文').props.onClick();
  s.type('原文，又写了一段');
  s.unmount();
  await flush();
  s.mount();
  assert.equal(s.input.draft, '原文，又写了一段');
  assert.deepEqual([s.helpers.storeFor('s').memoryRounds.length, s.helpers.storeFor('s').optimized], [0, false]);
});

test('BTN-07 写进输入框后再编辑，记忆保留', async () => {
  const s = createSession(() => ({ ok: true, text: '增强结果' }));
  s.mount();
  s.type('原文').props.onClick();
  await flush();
  s.type('增强结果，再补一句');
  assert.equal(s.helpers.storeFor('s').memoryRounds.length, 1);
});
