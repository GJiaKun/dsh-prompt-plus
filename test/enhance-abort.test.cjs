'use strict';

// 中断模型流。标准异步生成器在等待上游时，return() 要排到等待结束后才执行，
// 所以这里的假模型用真正的 async function*：只有 signal 能让它提前结束。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const BUNDLE = fs.readFileSync(path.join(__dirname, '..', 'plugin-host.js'), 'utf8');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** speed：把插件里的超时缩短多少倍。ignoreSignal：模拟不理会 signal 的适配器。 */
function boot({ speed = 1, ignoreSignal = false, services = {} } = {}) {
  const calls = [];
  const llm = {
    providerRetryPolicy: () => undefined,
    async *stream(options) {
      const call = { model: options.model, system: String(options.system || ''), aborted: false };
      calls.push(call);
      if (options.model === 'hang') {
        await new Promise((resolve) => {
          if (options.signal) options.signal.addEventListener('abort', () => { call.aborted = true; if (!ignoreSignal) resolve(); });
        });
        return;
      }
      yield { type: 'text-delta', text: '优化后的草稿' };
      yield { type: 'finish', reason: { kind: 'stop' } };
    },
  };
  const handlers = new Map();
  const plugin = new Function('harness', BUNDLE)({
    handle: (name, fn) => handlers.set(name, fn), probeEnv: () => null, readPluginVersion: () => 'x', pluginRuntimeDir: () => '',
  });
  const timer = { timeout: (fn, ms) => { const id = setTimeout(fn, ms / speed); return () => clearTimeout(id); } };
  plugin.apply({ get: (name) => ({ llm, ...services })[name], std: { timer }, effect() {} });
  const enhance = (seq, models, mode = 'base') => handlers.get('enhance')({
    sessionId: 's', seq, text: '修复登录超时', mode,
    config: { mode, fallback: models.map((model) => ({ provider: 'p', model })), params: { maxTokens: 2000, timeoutMs: 60000 } },
  });
  return { handlers, calls, enhance };
}

const within = (promise, ms, message) => Promise.race([promise, wait(ms).then(() => assert.fail(message))]);

for (const ignoreSignal of [false, true]) {
  test('ABT-01 首个模型不响应 ⇒ 看门狗到点就换下一个' + (ignoreSignal ? '（适配器不理会 signal）' : ''), async () => {
    const { calls, enhance } = boot({ speed: 100, ignoreSignal });
    const out = await within(enhance(1, ['hang', 'good']), 1500, '没有切到备用模型');
    assert.deepEqual([out.ok, out.model], [true, 'good']);
    assert.equal(calls[0].aborted, true, '必须通知上游停止');
  });
}

test('ABT-02 取消立即停掉请求，同一会话可以马上再试', async () => {
  const { handlers, calls, enhance } = boot();
  const first = enhance(1, ['hang']);
  await wait(30);
  await handlers.get('cancel')({ sessionId: 's', seq: 1 });
  assert.equal((await within(first, 500, '取消后请求仍在等待')).ok, false);
  assert.equal(calls[0].aborted, true);
  assert.equal((await within(enhance(2, ['good']), 500, '再次增强被上一次卡住')).ok, true);
});

test('ABT-03 在判定阶段取消 ⇒ 停掉判定，不再发起后续调用', async () => {
  const event = (type, text) => ({ type, data: { message: { content: [{ type: 'text', text }] } } });
  const { handlers, calls, enhance } = boot({
    services: { sessionQuery: { readSurface: async () => ({ events: [event('user/message', '之前的问题'), event('assistant/message', '之前的回答')] }) } },
  });
  const first = enhance(1, ['hang'], 'smart');
  await wait(50);
  assert.equal(calls.length, 1, '应停在第一个判定调用');
  await handlers.get('cancel')({ sessionId: 's', seq: 1 });
  assert.equal((await within(first, 500, '取消后判定仍在等待')).ok, false);
  assert.equal(calls[0].aborted, true);
  assert.equal(calls.length, 1, '取消后不得再调用模型');
});

test('ABT-04 总超时与连通性测试超时都能停掉请求', async () => {
  const { handlers, calls, enhance } = boot({ speed: 200 });
  assert.equal((await within(enhance(1, ['hang']), 2500, '总超时没有生效')).ok, false);
  assert.equal((await within(handlers.get('models/test')({ provider: 'p', model: 'hang' }), 1500, '测试超时没有生效')).code, 'TIMEOUT');
  assert.ok(calls.every((call) => call.aborted));
});
