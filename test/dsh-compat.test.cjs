'use strict';

// 与 DSH 的服务接口适配。DSH 0.4 起计时器服务键由 timer 改为 std:timer：仍注入旧名的插件会一直等待、不会启动，
// 而且不报错。DCP-02 用本机安装的 DSH 自带的 cordis 与计时器激活插件；没有安装 DSH 时跳过。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

function dshPackages() {
  try {
    const root = execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim();
    const dir = path.join(root, '@deepseek-ai', 'dsh', 'node_modules', '@deepseek-ai');
    return fs.existsSync(path.join(dir, 'cordis-plugin-timer')) ? dir : null;
  } catch { return null; }
}
const DSH = dshPackages();
const load = (name) => import(pathToFileURL(path.join(DSH, name, 'lib', 'index.js')));

test('DCP-01 两端都使用 std:timer，不再读取已移除的 timer 服务', () => {
  for (const file of ['plugin-host.js', 'lib/client.cjs']) {
    const text = read(file);
    assert.ok(text.includes("'std:timer'"), file);
    assert.doesNotMatch(text, /(?<!:)['"]timer['"]\s*[\])]|ctx\.timer\b/, file);
  }
  assert.equal(JSON.parse(read('package.json')).engines.dsh, '>=0.4.0-alpha.3', '低于该版本没有 std:timer，装上也无法启动');
});

test('DCP-02 真实 cordis 与计时器：插件能启动，超时能触发', { skip: DSH ? false : '本机没有安装 DSH' }, async (t) => {
  const { Context, Service } = await load('cordis');
  const { default: TimerService } = await load('cordis-plugin-timer');
  const handlers = new Map();
  const plugin = new Function('harness', read('plugin-host.js'))({
    handle: (name, fn) => handlers.set(name, fn), probeEnv: () => null, readPluginVersion: () => 'x', pluginRuntimeDir: () => '',
  });
  class Llm extends Service {
    constructor(ctx) { super(ctx, 'llm'); }
    providerRetryPolicy() { return undefined; }
    // 一直不出内容，只在 signal 中断时结束
    async *stream({ signal }) { await new Promise((resolve) => signal.addEventListener('abort', resolve)); }
  }
  const root = new Context();
  await root.plugin(TimerService);
  await root.plugin(Llm);
  await root.plugin(plugin);
  assert.ok(handlers.has('enhance'), '插件没有启动');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const pending = handlers.get('models/test')({ provider: 'p', model: 'm' });
  await new Promise((resolve) => setImmediate(resolve));
  t.mock.timers.tick(30001);
  assert.equal((await pending).code, 'TIMEOUT');
});

test('DCP-03 模型统计：活动与存档会话都经 observeSession 读取，并释放句柄', async () => {
  const { createModelsRpc } = require('../src/host/domains/models/rpc.cjs');
  const pure = require('../src/host/domains/enhance/pure.cjs');
  let open = 0;
  const seen = [];
  const observation = (id) => ({
    events: [{ type: 'request/header', data: { header: { config: { provider: 'p', model: id === 'other' ? 'x' : 'm' } } } }],
    projections: { values: { sessionStats: { ttftMs: 100, ttftSteps: 1, decodeMs: 1000, decodeTokens: 50 } }, meta: {} },
    [Symbol.dispose]() { open -= 1; },
  });
  const sessionQuery = {
    listSessions: async () => [['live', true], ['cold', false], ['other', false], ['broken', true]].map(([id, live]) => ({ header: { id }, live })),
    observeSession: async (id) => { seen.push(id); if (id === 'broken') throw new Error('corrupt'); open += 1; return observation(id); },
  };
  const { handlers } = createModelsRpc({
    ...pure, ctx: { get: (name) => ({ sessionQuery })[name] }, hlog() {}, herr() {},
    resolveModelInfoCached() {}, resolveAdaptiveChain() {},
  });
  const stats = () => handlers.get('models/stats')({ provider: 'p', model: 'm', inputChars: 100 });
  const first = await stats();
  assert.deepEqual([first.ok, first.sessions, first.ttftMs, first.tokensPerSecond], [true, 2, 100, 50]);
  assert.equal(open, 0, '读取句柄必须释放');
  seen.length = 0;
  assert.equal((await stats()).sessions, 2);
  assert.deepEqual(seen, ['live', 'broken'], '存档会话使用缓存');
});

test('DCP-04 停用后注销路由；重新启用后由新实例处理增强', { skip: DSH ? false : '本机没有安装 DSH' }, async () => {
  const { Context, Service } = await load('cordis');
  const { default: TimerService } = await load('cordis-plugin-timer');
  const { EventEmitter } = require('node:events');
  const routes = new Map();
  class Web extends Service {
    constructor(ctx) { super(ctx, 'webServer'); }
    // 与 DSH 一致：重复路径抛错，返回注销函数
    register(route) {
      if (routes.has(route.path)) throw new Error(`duplicate route ${route.path}`);
      routes.set(route.path, route);
      return () => { routes.delete(route.path); };
    }
  }
  class Llm extends Service {
    constructor(ctx) { super(ctx, 'llm'); }
    providerRetryPolicy() { return undefined; }
    async *stream() { yield { type: 'text-delta', text: '修复登录超时，保持接口不变。' }; yield { type: 'finish', reason: { kind: 'stop' } }; }
  }
  const freshPlugin = () => {
    for (const file of Object.keys(require.cache)) if (file.startsWith(path.join(ROOT, 'lib') + path.sep)) delete require.cache[file];
    return require('../lib/index.cjs');
  };
  const enhance = async (seq) => {
    const request = Object.assign(new EventEmitter(), { method: 'POST', headers: { host: '127.0.0.1:3080' }, destroy() {} });
    const response = { code: 0, writeHead(code) { this.code = code; }, end(body) { this.body = String(body); } };
    const args = { sessionId: 'reload', seq, text: '修复登录超时', mode: 'base', config: { version: 2, mode: 'base', fallback: [{ provider: 'p', model: 'm' }] } };
    setImmediate(() => { request.emit('data', Buffer.from(JSON.stringify({ method: 'enhance', args }))); request.emit('end'); });
    await [...routes.values()][0].handler(request, response);
    return [response.code, JSON.parse(response.body).ok, response.body];
  };
  const root = new Context();
  await root.plugin(TimerService);
  await root.plugin(Llm);
  await root.plugin(Web);
  const first = root.plugin(freshPlugin());
  await first;
  assert.deepEqual((await enhance(1)).slice(0, 2), [200, true]);
  await first.dispose();
  assert.equal(routes.size, 0, '停用后旧路由仍在');
  await root.plugin(freshPlugin());
  const again = await enhance(2);
  assert.deepEqual(again.slice(0, 2), [200, true], again[2]);
});
