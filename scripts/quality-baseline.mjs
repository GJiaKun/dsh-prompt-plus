#!/usr/bin/env node
// Quality baseline for fixed samples.
//
// Two explicitly separate modes:
//   · enhancement fidelity / excessive rewrite are measured on the
//     checked-in corpus through the same pure functions used by the product;
//   · latency/budget behavior reuses the existing deterministic regression suite
//     (`p0-stop-bleed`) and counts passing named tests;
//   · `--live` additionally sends every `live` corpus row (each names its own mode)
//     through the running DSH `enhance` RPC. It measures the plugin INSTALLED there,
//     not this checkout, and makes real, billed model calls.
//
// Live options:
//   --url <base>       running DSH, default http://127.0.0.1:3080
//   --session <id>     an existing session. Without it smart/publish cannot resolve a
//                      project directory and run without document/code reference, so
//                      use the SAME session for the before and after runs
//   --repeat <n>       runs per sample, default 3: outputs vary between runs
//   --only L01,L06     run a subset
//   --json             full report including every output (compare two saved reports)
// Default stays offline because it must remain deterministic in CI.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { GATE_EXIT } from './lib/gate-exit.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const corpusPath = path.join(ROOT, 'test', 'fixtures', 'quality-baseline', 'corpus.json');
const corpus = JSON.parse(fs.readFileSync(corpusPath, 'utf8'));
const pure = require(path.join(ROOT, 'src', 'host', 'domains', 'enhance', 'pure.cjs'));
const argv = process.argv.slice(2);
const argOf = (flag, fallback) => {
  const i = argv.indexOf(flag);
  return i !== -1 && argv[i + 1] ? argv[i + 1] : fallback;
};
const LIVE = argv.includes('--live');
const URL_BASE = argOf('--url', process.env.DSH_URL || 'http://127.0.0.1:3080');
const SESSION = argOf('--session', '');
const ONLY = argOf('--only', '').split(',').filter(Boolean);
const startedAt = Date.now();
const REPEAT = Math.max(1, Number.parseInt(argOf('--repeat', '3'), 10) || 1);
const LEAKED_ANALYSIS_RE = /(?:^|\n)[\s#*【]*(?:调整方案|方案自评|可优化点分析|专业词汇替换|判定结论)/;
const NEGATED_RE = /不|无需|无须|禁止|避免|暂缓|勿|别|\b(?:not|no|without|never|avoid)\b|n't/i;

/** 要素是否保留：忽略大小写，`a|b` 表示任一写法都算。 */
const keepsFact = (text, fact) => fact.split('|').some((form) => text.toLowerCase().includes(form.toLowerCase()));
/** 是否凭空增加：只看肯定句，「不引入 Redis」不算。 */
const invents = (text, word) => text.split(/[。；;，,！!？?\n]|\.\s/)
  .some((clause) => clause.toLowerCase().includes(word.toLowerCase()) && !NEGATED_RE.test(clause));

function percentile(values, p) {
  if (!values.length) return 0;
  const a = values.slice().sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.max(0, Math.ceil((p / 100) * a.length) - 1))];
}

const cleanStarted = process.hrtime.bigint();
const enhancementRows = corpus.enhancement.map((sample) => {
  const output = pure.cleanOutput(sample.modelOutput, sample.input);
  const kept = sample.facts.filter((fact) => output.includes(fact));
  const growth = sample.input.length > 0 ? output.length / sample.input.length : 0;
  return {
    id: sample.id,
    factsKept: kept.length,
    factsTotal: sample.facts.length,
    factRetention: sample.facts.length ? kept.length / sample.facts.length : 1,
    growth,
    excessive: growth > sample.maxGrowth,
    output,
  };
});

const cleanElapsedMs = Number(process.hrtime.bigint() - cleanStarted) / 1e6;

function runNamedTests(file, pattern) {
  // P1-2：显式 TAP reporter（Node 24 默认 spec 输出不含 ok/not ok 行，会把 30/30 误读成 0/0）。
  const p = spawnSync(process.execPath, ['--test', '--test-reporter=tap', '--test-name-pattern', pattern, file], {
    cwd: ROOT, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
  });
  const text = String(p.stdout || '') + String(p.stderr || '');
  const rows = [...text.matchAll(/^(ok|not ok)\s+\d+\s+-\s+(.+?)(?:\s+\([^)]*ms\))?$/gm)]
    .map((m) => ({ ok: m[1] === 'ok', name: m[2].trim() }));
  const selected = rows.filter((row) => new RegExp(pattern).test(row.name));
  return {
    file,
    exit: p.status,
    total: selected.length,
    passed: selected.filter((row) => row.ok).length,
    failures: selected.filter((row) => !row.ok).map((row) => row.name),
  };
}

// 耗时规则是离线回归，与已安装的插件无关，--live 时不跑
const latencySuite = LIVE ? null : runNamedTests('test/p0-stop-bleed.test.cjs', 'P0-b|超时|额度|耗时');

const metrics = {
  enhancementFactRetention: enhancementRows.reduce((s, r) => s + r.factRetention, 0) / Math.max(1, enhancementRows.length),
  excessiveRewriteRate: enhancementRows.filter((r) => r.excessive).length / Math.max(1, enhancementRows.length),
  enhancementGrowthP50: percentile(enhancementRows.map((r) => r.growth), 50),
  latencyRulePassRate: latencySuite ? latencySuite.passed / Math.max(1, latencySuite.total) : null,
  localCleanTotalMs: cleanElapsedMs,
};

const t = corpus.thresholds;
const checks = {
  enhancementFactRetention: metrics.enhancementFactRetention >= t.enhancementFactRetentionMin,
  excessiveRewriteRate: metrics.excessiveRewriteRate <= t.excessiveRewriteRateMax,
  ...(latencySuite ? { latencyRulePassRate: metrics.latencyRulePassRate >= t.latencyRulePassRateMin && latencySuite.total > 0 } : {}),
  localCleanLatency: metrics.localCleanTotalMs <= t.localCleanTotalMsMax,
};

const report = {
  scope: LIVE ? 'live-model-fixed-samples' : 'offline-fixed-samples',
  metrics,
  thresholds: t,
  checks,
  suites: latencySuite ? { latency: { total: latencySuite.total, passed: latencySuite.passed, failures: latencySuite.failures } } : {},
  enhancementRows,
  notMeasured: LIVE ? [] : ['live-llm-quality'],
};

async function rpc(method, args) {
  const response = await fetch(new URL('/dsh-prompt-plus/rpc', URL_BASE), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ method, args }),
    signal: AbortSignal.timeout(180000),
  });
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* caller sees raw status */ }
  if (!response.ok) throw new Error('RPC HTTP ' + response.status + ': ' + text.slice(0, 300));
  return json;
}

if (LIVE) {
  let config = null;
  try {
    const cfg = await rpc('config/get', {});
    config = cfg && cfg.config && typeof cfg.config === 'object' ? cfg.config : null;
  } catch (error) {
    report.live = { status: 'failed', error: String(error && error.message || error), rows: [] };
    checks.liveModelQuality = false;
  }
  if (!config && !report.live) {
    report.live = { status: 'failed', error: 'config/get returned no saved config; open the plugin settings once and save', rows: [] };
    checks.liveModelQuality = false;
  }
  if (config) {
    const liveRows = [];
    const selected = corpus.live.filter((sample) => !ONLY.length || ONLY.includes(sample.id));
    const jobs = Array.from({ length: REPEAT }, (_, run) => selected.map((sample) => ({ sample, run: run + 1 }))).flat();
    for (const [i, { sample, run }] of jobs.entries()) {
      const began = Date.now();
      let out;
      try {
        out = await rpc('enhance', {
          sessionId: SESSION || 'quality-' + startedAt + '-' + i,
          seq: startedAt + i,
          text: sample.input,
          config: { ...config, mode: sample.mode },
          mode: sample.mode,
        });
      } catch (error) {
        out = { ok: false, code: 'RPC_FAILED', message: String(error && error.message || error) };
      }
      const text = out && out.ok === true && typeof out.text === 'string' ? out.text : '';
      const growth = text.length / sample.input.length;
      liveRows.push({
        id: sample.id, run, kind: sample.kind, mode: sample.mode, input: sample.input, text,
        ok: text !== '',
        model: out && out.model,
        error: text === '' ? { code: out && out.code, message: out && out.message } : null,
        degraded: (out && out.degraded) || [],
        durationMs: Date.now() - began,
        missing: text === '' ? [] : sample.facts.filter((fact) => !keepsFact(text, fact)),
        // 草稿里没有、模型常会自行加上的要求；命中即「凭空增加」
        invented: sample.forbidden.filter((word) => invents(text, word)),
        leakedAnalysis: LEAKED_ANALYSIS_RE.test(text),
        growth,
        excessive: sample.maxGrowth !== null && growth > sample.maxGrowth,
      });
    }
    // 质量指标只统计成功的行；失败单独体现在 successRate，避免混为「要素丢失」
    const done = liveRows.filter((row) => row.ok);
    const share = (rows, test) => rows.filter(test).length / Math.max(1, rows.length);
    const liveMetrics = {
      successRate: share(liveRows, (row) => row.ok),
      allFactsKeptRate: share(done, (row) => row.missing.length === 0),
      inventedRate: share(done, (row) => row.invented.length > 0),
      leakedAnalysisRate: share(done, (row) => row.leakedAnalysis),
      excessiveRewriteRate: share(done, (row) => row.excessive),
      degradedRate: share(done, (row) => row.degraded.length > 0),
      growthP50: percentile(done.map((row) => row.growth), 50),
      durationP50Ms: percentile(done.map((row) => row.durationMs), 50),
    };
    report.live = { status: 'measured', models: [...new Set(done.map((row) => row.model).filter(Boolean))], metrics: liveMetrics, rows: liveRows };
    // 要素保留与凭空增加要看改动前后的对比，不设绝对门槛
    checks.liveModelQuality = done.length > 0 && done.length === liveRows.length && liveMetrics.leakedAnalysisRate === 0;
  }
}

report.notMeasured = report.notMeasured.filter((item) => {
  if (item === 'live-llm-quality') return report.live?.status !== 'measured';
  return true;
});
if (argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
else {
  console.log((LIVE ? 'Live model quality baseline (fixed samples)' : 'Offline quality baseline (fixed samples)'));
  console.log('  enhancement fact retention : ' + (metrics.enhancementFactRetention * 100).toFixed(1) + '%');
  console.log('  excessive rewrite rate     : ' + (metrics.excessiveRewriteRate * 100).toFixed(1) + '%');
  if (latencySuite) console.log('  latency rule pass rate     : ' + (metrics.latencyRulePassRate * 100).toFixed(1) + '% (' + latencySuite.passed + '/' + latencySuite.total + ')');
  console.log('  local clean total latency  : ' + metrics.localCleanTotalMs.toFixed(1) + 'ms');
  if (report.live?.status === 'measured') {
    const live = report.live.metrics;
    const pct = (value) => (value * 100).toFixed(1) + '%';
    console.log('  live model success         : ' + pct(live.successRate) + ' (' + report.live.rows.length + ' runs)');
    console.log('  live all facts kept        : ' + pct(live.allFactsKeptRate));
    console.log('  live invented requirements : ' + pct(live.inventedRate));
    console.log('  live leaked analysis       : ' + pct(live.leakedAnalysisRate));
    console.log('  live excessive rewrite     : ' + pct(live.excessiveRewriteRate));
    console.log('  live degraded reference    : ' + pct(live.degradedRate));
    console.log('  live growth / duration P50 : ' + live.growthP50.toFixed(2) + 'x / ' + live.durationP50Ms + 'ms');
    for (const row of report.live.rows) {
      const notes = [
        row.ok ? '' : 'FAILED ' + row.error.code,
        row.missing.length ? 'missing: ' + row.missing.join(' | ') : '',
        row.invented.length ? 'invented: ' + row.invented.join(' | ') : '',
        row.leakedAnalysis ? 'leaked analysis' : '',
        row.degraded.length ? 'degraded: ' + row.degraded.join(' | ') : '',
        row.excessive ? 'too long ' + row.growth.toFixed(1) + 'x' : '',
      ].filter(Boolean);
      if (notes.length) console.log('    ' + row.id + '#' + row.run + ' [' + row.mode + '] ' + notes.join('; '));
    }
    console.log('  live models                : ' + report.live.models.join(', '));
  } else if (report.live?.status === 'failed') {
    console.log('  live model quality         : FAILED · ' + report.live.error);
  }

  console.log('  not measured               : ' + (report.notMeasured.join(', ') || 'none'));
}

const failed = Object.keys(checks).filter((key) => checks[key] !== true);
if (failed.length) {
  console.error('QUALITY FAIL: ' + failed.join(', '));
  process.exit(GATE_EXIT.FAIL);
}
process.exit(GATE_EXIT.ALL_PASS);
