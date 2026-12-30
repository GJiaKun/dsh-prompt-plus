'use strict';

// 参考内容的可信度：目录来自当前会话、敏感文件不外发、最新会话优先、代码按相关性选、总量不超预算。
// 全部经构建产物 plugin-host.js 的真实 enhance 链路执行，只替换模型与 DSH 服务。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const pure = require('../src/host/domains/enhance/pure.cjs');

const BUNDLE = fs.readFileSync(path.join(__dirname, '..', 'plugin-host.js'), 'utf8');

const reply = (text) => (async function* () {
  yield { type: 'text-delta', text };
  yield { type: 'finish', reason: { kind: 'stop' } };
})();

/** 内存文件系统：target 即真实绝对路径；links 为符号链接（与 DSH 一致：目录项给出链接目标，~/ 展开为家目录）。 */
function memoryFs(files, links = {}) {
  const reads = [];
  const real = (p) => {
    const link = Object.keys(links).find((l) => p === l || p.startsWith(l + '/'));
    return link ? links[link] + p.slice(link.length) : p;
  };
  return {
    reads,
    processPath: (target) => target,
    contains: (parent, child) => child === parent || child.startsWith(parent + '/'),
    resolve: async (p, opts) => real(p.startsWith('~/') ? '/home/u' + p.slice(1) : p.startsWith('/') ? p : opts.cwd + '/' + p),
    async listDir(dir) {
      const seen = new Map();
      for (const file of Object.keys(files).sort()) {
        if (!file.startsWith(dir + '/')) continue;
        const [name, ...rest] = file.slice(dir.length + 1).split('/');
        seen.set(name, { name, type: rest.length ? 'directory' : 'file', target: dir + '/' + name });
      }
      for (const [link, to] of Object.entries(links)) {
        if (link.slice(0, link.lastIndexOf('/')) !== dir) continue;
        const name = link.slice(dir.length + 1);
        seen.set(name, { name, type: to in files ? 'file' : 'directory', target: to });
      }
      if (seen.size === 0) throw new Error('ENOENT ' + dir);
      return [...seen.values()];
    },
    async readText(file) {
      if (!(file in files)) throw new Error('ENOENT ' + file);
      reads.push(file);
      return files[file];
    },
  };
}

const user = (text, kind) => ({ type: 'user/message', data: { content: [{ type: 'text', text }], ...(kind ? { source: { kind } } : {}) } });
const assistant = (text) => ({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text }] } } });

const FALLBACK_ROOT = '/launch';

/** @param o files / events / live / cold / host / docs（文档分析结果）/ related */
async function run(o) {
  const calls = {};
  const files = memoryFs(o.files || {}, o.links);
  const llm = {
    providerRetryPolicy: () => null,
    stream(request) {
      const id = request.messages[0].id;
      const kind = id.startsWith('enhance-s-') ? 'main' : id;
      (calls[kind] = calls[kind] || []).push(request);
      if (kind === 'enhance-relevance') return reply(JSON.stringify({ related: o.related !== false, reason: 'r' }));
      if (kind === 'enhance-intent') return reply('{"isDevIntent":true,"reason":"r"}');
      if (kind === 'enhance-docanalysis') return reply(typeof o.docs === 'string' ? o.docs : JSON.stringify(o.docs));
      if (kind === 'main') return reply('增强结果');
      return reply('{}');
    },
  };
  const session = { id: 's' };
  const services = {
    llm,
    fs: files,
    timer: { timeout: (fn, ms) => { const id = setTimeout(fn, ms); return () => clearTimeout(id); } },
    sessions: { get: (id) => (id === 's' && o.live ? session : undefined) },
    workingDirectory: { get: () => o.live, host: () => o.host },
    sandboxPolicy: { workspaceRoot: FALLBACK_ROOT, resolve: ({ session: s }) => ({ workspaceRoot: s ? o.live : FALLBACK_ROOT }) },
    sessionQuery: {
      listEvents: async () => [], filterEvents: async () => [],
      readSurface: async () => ({ events: o.events || [] }),
      observeSession: async () => {
        if (!o.cold) throw new Error('not found');
        return {
          header: { cwd: o.cold },
          projections: { values: { workingDirectory: o.cold, workingDirectoryHost: o.host }, meta: {} },
          [Symbol.dispose]() { calls.disposed = true; },
        };
      },
    },
  };
  const handlers = new Map();
  const plugin = new Function('harness', BUNDLE)({
    handle: (name, fn) => handlers.set(name, fn), probeEnv: () => null, readPluginVersion: () => 'x', pluginRuntimeDir: () => '',
  });
  plugin.apply({ get: (name) => services[name], std: { timer: services.timer }, effect: (fn) => fn(), inject() {} });
  const mode = o.mode || 'smart';
  const budgetChars = o.budget || 4000;
  const result = await handlers.get('enhance')({
    sessionId: 's', seq: 1, text: o.draft || '修复登录超时', mode,
    config: { version: 2, mode, memory: false, fallback: [{ provider: 'p', model: 'm' }], context: { budgetChars }, params: { timeoutMs: 60000, maxTokens: 4000, outputLimit: 20000 } },
  });
  assert.equal(result.ok, true, JSON.stringify(result));
  const prompt = calls.main[0].messages.at(-1).content[0].text;
  const marker = mode === 'publish' ? '【用户输入】' : '请优化以下提示词：';
  return { result, calls, reads: files.reads, reference: prompt.slice(0, prompt.indexOf(marker)).trim() };
}

const PROJECT = {
  '/project/README.md': '# 项目说明\n登录模块在 src/ 目录',
  '/project/src/aaa.js': '// 无关',
  '/project/src/bbb.js': '// 无关',
  '/project/src/ccc.js': '// 无关',
  '/project/src/login.js': '// 登录 login 超时处理',
  '/launch/README.md': '# 启动目录 登录',
  '/launch/src/login.js': '// 启动目录的登录',
};
const MAP = { relatedDocs: ['README.md'], hasProjectMap: true, codePaths: ['src'], reason: 'r' };

test('REF-01 活动会话：只读会话自己的目录', async () => {
  for (const mode of ['smart', 'publish']) {
    const { reads } = await run({ mode, files: PROJECT, live: '/project', docs: MAP });
    assert.ok(reads.length > 0, mode);
    assert.deepEqual(reads.filter((f) => !f.startsWith('/project/')), [], mode);
  }
});

test('REF-02 存档会话：从会话记录取目录，并释放读取句柄', async () => {
  const { reads, calls } = await run({ files: PROJECT, cold: '/project', docs: MAP });
  assert.ok(reads.length > 0 && reads.every((f) => f.startsWith('/project/')));
  assert.equal(calls.disposed, true);
});

test('REF-03 目录未知或会话在远程主机 ⇒ 不读任何文件，并如实标记', async () => {
  for (const mode of ['smart', 'publish']) {
    for (const where of [{}, { live: '/project', host: { id: 'h', cwd: '/x' } }, { cold: '/project', host: { id: 'h', cwd: '/x' } }]) {
      const { reads, result } = await run({ mode, files: PROJECT, docs: MAP, ...where });
      assert.deepEqual(reads, [], mode + JSON.stringify(where));
      assert.ok(result.degraded.includes('workspace-root'), mode + JSON.stringify(where));
    }
  }
});

test('REF-04 敏感文件与隐藏目录不进入参考', async () => {
  const files = {
    ...PROJECT,
    '/project/.aws/login.json': '登录 SECRET1', '/project/src/login-credentials.json': '登录 SECRET2',
    '/project/src/login_api_keys.json': '登录 SECRET3', '/project/.ssh/login.md': '登录 SECRET4',
  };
  for (const mode of ['smart', 'publish']) {
    const { reads } = await run({ mode, files, live: '/project', docs: { ...MAP, codePaths: ['src', '.aws', '.ssh'] } });
    assert.deepEqual(reads.filter((f) => /aws|ssh|credentials|keys/.test(f)), [], mode);
  }
});

test('REF-05 会话参考：保留提问与最新结论，判定与注入是同一段文本', async () => {
  const events = [
    user('第一轮提问'), assistant('旧回答'.repeat(400)),
    user('最近的提问'), ...Array.from({ length: 40 }, (_, i) => assistant('过程' + i + '：' + '细节'.repeat(60))),
    assistant('分析'.repeat(900) + '最终结论：改用连接池'),
  ];
  for (const mode of ['lite', 'standard', 'smart']) {
    const { calls, reference } = await run({ mode, events, live: '/project' });
    assert.ok(reference.includes('最近的提问'), mode);
    assert.ok(reference.includes('最终结论：改用连接池'), mode);
    assert.ok(reference.length <= 4000, mode + ' ' + reference.length);
    const injected = reference.slice(reference.indexOf('\n') + 1);
    assert.ok(calls['enhance-relevance'][0].system.includes(injected), mode + ' 判定内容须与注入一致');
  }
});

test('REF-06 系统注入的消息不占用轮次', async () => {
  const events = [
    user('真正的提问', 'user'), assistant('回答'),
    ...Array.from({ length: 12 }, () => user('后台通知', 'subagent-settled')), user('时间', 'time-context'),
  ];
  const { reference } = await run({ mode: 'lite', events });
  assert.ok(reference.includes('真正的提问'));
  assert.ok(!reference.includes('后台通知'));
});

test('REF-07 会话与草稿中的特殊字符原样到达判定模型', async () => {
  const tricky = "模板里用 {current} 和 {history}，再把 $& 换成 $$HOME、$' 和 $1";
  const { calls } = await run({ events: [user(tricky), assistant('好')], draft: '处理登录：' + tricky, files: PROJECT, live: '/project', docs: MAP });
  for (const kind of ['enhance-relevance', 'enhance-intent', 'enhance-docanalysis']) {
    assert.equal(calls[kind][0].system.split(tricky).length - 1, 2, kind + ' 会话与草稿各出现一次');
  }
});

test('REF-08 代码按相关性选择，路径写法不影响结果', async () => {
  for (const codePaths of [['src'], ['./src/'], ['src/**'], ['src/**/*.js'], ['src/login.js'], [], ['server']]) {
    const { reference } = await run({ files: PROJECT, live: '/project', docs: { ...MAP, codePaths } });
    assert.deepEqual(reference.match(/src\/\w+\.js/g), ['src/login.js'], JSON.stringify(codePaths));
  }
});

test('REF-09 没有相关代码时不凑数；路径不得越出项目目录', async () => {
  const none = await run({ files: PROJECT, live: '/project', docs: MAP, draft: '优化支付回调' });
  assert.ok(!none.reference.includes('【相关代码参考】'));
  const escape = await run({ files: PROJECT, live: '/project', docs: { ...MAP, codePaths: ['../launch/src', '../../launch/src/login.js'] } });
  assert.ok(escape.reads.every((f) => f.startsWith('/project/')));
});

test('REF-10 深层目录：直接从文档指明的路径开始找', async () => {
  const files = { '/project/README.md': '登录', '/project/packages/core/src/auth/login.js': '// 登录' };
  const { reference } = await run({ files, live: '/project', docs: { ...MAP, codePaths: ['packages/core/src'] } });
  assert.ok(reference.includes('packages/core/src/auth/login.js'));
});

test('REF-11 普通英文草稿也能匹配文件', async () => {
  const { reference } = await run({ files: PROJECT, live: '/project', docs: MAP, draft: 'fix the login timeout bug' });
  assert.deepEqual(reference.match(/src\/\w+\.js/g), ['src/login.js']);
});

test('REF-12 文档参考用本地内容；编造的路径被丢弃', async () => {
  const real = await run({ files: PROJECT, live: '/project', docs: { ...MAP, relatedDocs: ['./README.md', 'docs/不存在.md'] } });
  assert.ok(real.reference.includes('登录模块在 src/ 目录'));
  assert.ok(!real.reference.includes('不存在'));
  const fake = await run({ files: PROJECT, live: '/project', docs: { ...MAP, relatedDocs: ['docs/不存在.md'] } });
  assert.ok(!fake.reference.includes('【项目文档参考】'));
});

test('REF-13 任何预算下注入总量都不超过所选预算', async () => {
  const files = { '/project/README.md': '登录 说明\n'.repeat(500) };
  for (let i = 0; i < 6; i++) {
    files['/project/docs/login' + i + '.md'] = '登录 文档\n'.repeat(500);
    files['/project/src/login' + i + '.js'] = '// 登录 代码\n'.repeat(500);
  }
  const events = [user('登录'.repeat(3000)), assistant('回答'.repeat(5000))];
  const docs = { ...MAP, relatedDocs: ['README.md', 'docs/login0.md', 'docs/login1.md'] };
  for (const mode of ['smart', 'publish']) {
    for (const budget of [2000, 4000, 8000, 16000]) {
      if (mode === 'publish' && budget === 2000) continue;
      const { reference } = await run({ mode, files, events, docs, budget, live: '/project' });
      assert.ok(reference.length <= budget, mode + ' ' + budget + ' 实得 ' + reference.length);
      if (mode === 'smart') for (const title of ['【相关会话参考', '【项目文档参考】', '【相关代码参考】']) assert.ok(reference.includes(title), budget + title);
    }
  }
});

test('REF-14 shouldIgnoreFile：拦凭据，不误伤普通源码', () => {
  for (const file of ['.ssh/config', '.aws/config', '.docker/config.json', 'api_keys.json', 'apikey.txt', 'db-credentials.json',
    'conf/client-secret.yaml', 'private_key.txt', 'passwords.csv', 'config/api_keys.py', 'a/.git/config', 'infra/prod.tfvars', 'service-account.json']) {
    assert.equal(pure.shouldIgnoreFile(file), true, file);
  }
  for (const file of ['serviceAccountKey.json', 'firebase-adminsdk-abc.json', 'gcp-key.json', 'tokens.json', 'auth_tokens.json', 'accessToken.json',
    'dbCredentials.json', 'userSecrets.json', 'mysecrets.yaml', 'kubeconfig.yaml', 'terraform.tfvars.json', 'vault.yml', 'auth.json', 'cookies.json',
    'passwords.md', '密码.md', '账号密码.md', 'docs/密钥.md', '服务器账号.md', '密码记录.txt']) {
    assert.equal(pure.shouldIgnoreFile(file), true, file);
  }
  for (const file of ['src/api-key.ts', 'reset-password.ts', 'forgot_password.py', 'password.vue', 'docs/password-policy.md', '密码重置设计.md',
    'builder/main.go', 'distributed/lock.py', 'building.md', 'tokenizer.json', 'src/accessToken.ts', 'package.json', 'hotkey.json']) {
    assert.equal(pure.shouldIgnoreFile(file), false, file);
  }
  for (const file of ['src/tokenizer.js', 'src/password-reset.ts', 'src/components/PasswordInput.vue', 'src/secretary.js', 'docs/keyboard.md', 'src/monkey.ts', 'README.md']) {
    assert.equal(pure.shouldIgnoreFile(file), false, file);
  }
});

test('REF-15 不读项目目录之外的文件：家目录写法与符号链接', async () => {
  const files = {
    ...PROJECT, '/home/u/other/src/login.js': '// 登录 OUTSIDE', '/outside/login.js': '// 登录 OUTSIDE', '/outside/plan.md': '登录 OUTSIDE',
    '/project/config/credentials.json': '登录 OUTSIDE',
  };
  const links = { '/project/linked': '/outside', '/project/plan.md': '/outside/plan.md', '/project/src/login-data.json': '/project/config/credentials.json' };
  for (const mode of ['smart', 'publish']) {
    const { reads, reference } = await run({ mode, files, links, live: '/project', docs: { ...MAP, codePaths: ['~/other/src', 'linked', 'src'] } });
    assert.deepEqual(reads.filter((f) => !f.startsWith('/project/') || f.includes('credentials')), [], mode);
    assert.ok(!reference.includes('OUTSIDE'), mode);
  }
});

test('REF-16 装得下就完整保留；装不下时把回复没用完的空间让给提问', async () => {
  const long = '背景'.repeat(300) + '【关键】不要改数据库结构' + '说明'.repeat(300);
  const { reference } = await run({ mode: 'smart', events: [user(long), assistant('好的，已完成。')], live: '/project' });
  assert.ok(reference.includes(long) && reference.includes('好的，已完成。'));
  const lines = ['[用户] ' + '问'.repeat(900), '[助手] 好'];
  const out = pure.selectRecentLines(lines, 600);
  assert.ok(out.length <= 600 && out.length > 550, String(out.length));
});

test('REF-17 草稿点名的文件优先选中，即使在扫描深度之外', async () => {
  const files = { ...PROJECT, '/project/src/client/common/state.cjs': '// 预算', '/project/test/state.test.cjs': '// 预算 读取' };
  for (const name of ['src/client/common/state.cjs', '/project/src/client/common/state.cjs']) {
    const { reference } = await run({ files, live: '/project', docs: { ...MAP, codePaths: [] }, draft: '请修改 ' + name + ' 里读取预算的地方，要加上 16000' });
    const code = reference.slice(reference.indexOf('【相关代码参考】'));
    assert.ok(code.startsWith('【相关代码参考】\n📄 src/client/common/state.cjs'), name + code);
  }
});

test('REF-18 压缩后的会话摘要仍可作为参考', async () => {
  const { reference } = await run({ mode: 'lite', events: [user('会话摘要：改用连接池', 'compact-checkpoint')], live: '/project' });
  assert.ok(reference.includes('改用连接池'));
});
