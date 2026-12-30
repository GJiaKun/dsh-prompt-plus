'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { spawn, spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const corpus = JSON.parse(fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'quality-baseline', 'corpus.json'), 'utf8'));
const pure = require(path.join(ROOT, 'src', 'host', 'domains', 'enhance', 'pure.cjs'));

test('QB-01 增强固定语料：受保护事实零丢失、过度改写为零', () => {
  let kept = 0;
  let total = 0;
  const excessive = [];
  for (const row of corpus.enhancement) {
    const out = pure.cleanOutput(row.modelOutput, row.input);
    for (const fact of row.facts) { total += 1; if (out.includes(fact)) kept += 1; }
    if (out.length / row.input.length > row.maxGrowth) excessive.push(row.id);
  }
  assert.equal(kept, total, '固定语料的事实保留率必须 100%');
  assert.deepEqual(excessive, [], '不得出现超阈过度改写');
});

test('QB-03 基线阈值显式且非空（阈值本身是质量回归契约）', () => {
  assert.equal(corpus.thresholds.enhancementFactRetentionMin, 1);
  assert.equal(corpus.thresholds.excessiveRewriteRateMax, 0);
  assert.ok(corpus.thresholds.latencyRulePassRateMin > 0);
  assert.ok(Number.isFinite(corpus.thresholds.localCleanTotalMsMax));

  // P1-2 契约：quality-baseline 必须显式使用 TAP reporter；spec 输出不得被 TAP 正则命中。
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'quality-baseline.mjs'), 'utf8');
  assert.ok(src.includes("'--test-reporter=tap'"), 'quality-baseline 必须显式指定 --test-reporter=tap');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qb-reporter-'));
  try {
    fs.writeFileSync(path.join(dir, 'probe.test.cjs'),
      "const test=require('node:test');\ntest('QB-N1 probe', () => {});\ntest('QB-N2 probe', () => {});\n", 'utf8');
    // 剥掉外层 node --test 的 IPC 上下文，否则嵌套 runner 不写 stdout（与 agents-doc-truth DOC-03 同源）。
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    delete env.NODE_CHANNEL_FD;
    const spec = spawnSync(process.execPath, ['--test', '--test-reporter=spec', 'probe.test.cjs'], { cwd: dir, encoding: 'utf8', env });
    const tap = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'probe.test.cjs'], { cwd: dir, encoding: 'utf8', env });
    assert.equal(spec.status, 0, 'spec reporter 夹具必须通过');
    assert.equal(tap.status, 0, 'tap reporter 夹具必须通过');
    const tapRe = /^(ok|not ok)\s+\d+\s+-\s+(.+?)(?:\s+\([^)]*ms\))?$/gm;
    assert.equal([...String(spec.stdout || '').matchAll(tapRe)].length, 0, 'spec 输出不得被 TAP 正则命中（0/0 的根因）');
    assert.equal([...String(tap.stdout || '').matchAll(tapRe)].length, 2, 'TAP 输出必须提供 2 条 named-test 行');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('QB-04 对比样本自洽：要素都在草稿里，「凭空增加」词都不在草稿里', () => {
  assert.ok(corpus.live.length >= 15 && corpus.live.length <= 20);
  assert.equal(new Set(corpus.live.map((row) => row.id)).size, corpus.live.length);
  for (const row of corpus.live) {
    assert.ok(['base', 'lite', 'standard', 'smart', 'publish'].includes(row.mode), row.id);
    assert.ok(row.facts.length > 0 && row.forbidden.length > 0, row.id);
    for (const fact of row.facts) assert.ok(fact.split('|').some((form) => row.input.includes(form)), row.id + ' ' + fact);
    for (const word of row.forbidden) assert.ok(!row.input.toLowerCase().includes(word.toLowerCase()), row.id + ' ' + word);
  }
});

test('QB-05 --live 按样本指定模式，并分别统计丢失、凭空增加与混入分析', async () => {
  const replies = {
    L06: '请修复登录超时：token 30 分钟后过期时刷新失败；接口路径 /api/auth/refresh 保持不变；不引入 Redis；补充单元测试。',
    L10: 'Fix the LOGIN timeout.\n## 调整方案\n一、…',
  };
  const seen = [];
  let config = { mode: 'base' };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      const { method, args } = JSON.parse(body);
      if (method === 'enhance') seen.push(args);
      const row = method === 'enhance' && corpus.live.find((item) => item.input === args.text);
      const result = method === 'config/get' ? { ok: true, config }
        : replies[row.id] ? { ok: true, text: replies[row.id], model: 'fake' } : { ok: false, code: 'LLM_ERROR', message: 'x' };
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(result));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    delete env.NODE_CHANNEL_FD;
    const live = async (...extra) => {
      const child = spawn(process.execPath, ['scripts/quality-baseline.mjs', '--live', '--json', '--session', 'S', '--only', 'L06,L10,L12', ...extra,
        '--url', 'http://127.0.0.1:' + server.address().port], { cwd: ROOT, env });
      let out = '';
      child.stdout.on('data', (chunk) => { out += chunk; });
      const code = await new Promise((resolve) => child.on('close', resolve));
      return { code, live: JSON.parse(out).live };
    };
    const { code, live: result } = await live('--repeat', '1');
    assert.notEqual(code, 0, '有失败与混入分析时不得判通过');
    assert.deepEqual(seen.map((args) => [args.sessionId, args.mode, args.config.mode]), [['S', 'smart', 'smart'], ['S', 'smart', 'smart'], ['S', 'lite', 'lite']]);
    const [l06, l10, l12] = result.rows;
    assert.deepEqual([l06.missing, l06.invented, l06.leakedAnalysis], [[], ['单元测试'], false]);
    assert.deepEqual([l10.missing, l10.leakedAnalysis], [['API'], true]);
    assert.deepEqual([l12.ok, l12.error.code], [false, 'LLM_ERROR']);
    assert.deepEqual([result.metrics.allFactsKeptRate, result.metrics.inventedRate, result.metrics.leakedAnalysisRate], [0.5, 0.5, 0.5]);
    assert.equal((await live('--repeat', '2')).live.rows.length, 6);
    config = null;
    const unconfigured = await live();
    assert.notEqual(unconfigured.code, 0, '没有配置时一条都没测，不得判通过');
    assert.equal(unconfigured.live.status, 'failed');
  } finally {
    server.close();
  }
});
