'use strict';

// 工作区参考：解析「当前会话」的项目目录，并在其中按相关性挑选文件。
// 目录取不到时返回空串，由调用方跳过检索——绝不退回 DSH 的启动目录，否则会把别的项目当成参考。
const {
  rankFiles, shouldIgnoreFile, snippetFromLines, keywordSegments, normalizeCodePath,
  V2_WORKSPACE_TIMEOUT_MS, SCAN_FILE_LIST_MAX, SNIPPET_BUDGET,
} = require('./pure.cjs');

const DOC_FILE_RE = /\.md$/i;
const CODE_FILE_RE = /\.(?:js|cjs|mjs|ts|jsx|tsx|py|go|rs|java|cpp|c|h|cs|rb|php|sql|sh|vue|html|css|json|yaml|yml|toml)$/i;
/** 文件名没有命中时，最多读取多少个文件的内容来找关键词。 */
const CONTENT_SCAN_MAX = 30;

const FS_METHODS = ['listDir', 'resolve', 'readText', 'contains', 'processPath'];

/**
 * 限定在项目目录内：target 是 DSH 解析后的真实位置，符号链接指向目录外、
 * 或指向目录内的敏感文件时都不放行。目录只看所在位置，不套文件名规则（src/auth 是正常目录）。
 */
function createScope(fsSvc, rootTarget) {
  const rootPath = fsSvc.processPath(rootTarget);
  return (target, isDirectory) => {
    if (!fsSvc.contains(rootTarget, target)) return false;
    const rel = fsSvc.processPath(target).slice(rootPath.length).replace(/^[\\/]+/, '');
    return !shouldIgnoreFile(isDirectory ? rel + '/_' : rel);
  };
}

function createWorkspace({ ctx, startWaitAbort, hlog, ignoreDirs }) {
  /** 活动会话：以 DSH 当前解析结果为准（会跟随 worktree 切换）。 */
  function liveRoot(session) {
    const directories = ctx.get('workingDirectory');
    if (directories && typeof directories.host === 'function' && directories.host(session)) return '';
    const policy = ctx.get('sandboxPolicy');
    return policy && typeof policy.resolve === 'function' ? policy.resolve({ session }).workspaceRoot : '';
  }

  /** 未激活的会话：从会话记录读取；无法确认是否在远程主机时视为未知。 */
  async function storedRoot(sessionId) {
    const query = ctx.get('sessionQuery');
    if (!query || typeof query.observeSession !== 'function') return '';
    const wait = startWaitAbort(ctx.std.timer, V2_WORKSPACE_TIMEOUT_MS);
    try {
      // 读取与释放放在同一个 then 里：即使等待超时，迟到的句柄也会被释放。
      const root = await wait.race(Promise.resolve(query.observeSession(sessionId)).then((observation) => {
        try {
          const snapshot = observation.projections;
          if (!snapshot || ['workingDirectory', 'workingDirectoryHost'].some((key) => snapshot.meta?.[key]?.error)) return '';
          if (snapshot.values.workingDirectoryHost) return '';
          return snapshot.values.workingDirectory ?? observation.header.cwd;
        } finally {
          observation[Symbol.dispose]?.();
        }
      }));
      return wait.timedOut() ? '' : root;
    } finally {
      wait.dispose();
    }
  }

  /** @returns 会话项目目录的绝对路径；未知、远程或读取失败时为空串。 */
  async function sessionRoot(sessionId) {
    try {
      const sessions = ctx.get('sessions');
      const live = sessions && typeof sessions.get === 'function' ? sessions.get(sessionId) : undefined;
      const root = live ? liveRoot(live) : await storedRoot(sessionId);
      return typeof root === 'string' ? root : '';
    } catch (e) {
      hlog('[enhance] workspace root unavailable', e && e.message ? e.message : e);
      return '';
    }
  }

  async function search({ root, extRe, keywords, maxFiles, maxDepth, within, keepUnmatched }) {
    const fsSvc = ctx.get('fs');
    if (!root || !fsSvc || FS_METHODS.some((name) => typeof fsSvc[name] !== 'function')) return [];
    const wait = startWaitAbort(ctx.std.timer, V2_WORKSPACE_TIMEOUT_MS);
    const texts = new Map();
    let allowed = () => false;

    /** 读取失败或超时返回 null，由调用方跳过该项。 */
    const attempt = async (start) => {
      if (wait.timedOut()) return null;
      try {
        const value = await wait.race(start());
        return wait.timedOut() ? null : value;
      } catch (e) {
        return null;
      }
    };
    const readText = async (rel) => {
      if (!texts.has(rel)) {
        const target = await attempt(() => fsSvc.resolve(rel, { cwd: root }));
        const text = target === null || !allowed(target) ? null : await attempt(() => fsSvc.readText(target));
        texts.set(rel, typeof text === 'string' ? text : null);
      }
      return texts.get(rel);
    };
    const walk = async (target, rel, level, out) => {
      if (level > maxDepth || out.length >= SCAN_FILE_LIST_MAX) return;
      for (const entry of await attempt(() => fsSvc.listDir(target)) || []) {
        const name = entry && entry.name;
        if (!name || !entry.target || !allowed(entry.target, entry.type === 'directory')) continue;
        const childRel = rel ? rel + '/' + name : name;
        if (entry.type === 'directory') {
          if (!ignoreDirs.has(name) && !name.startsWith('.')) await walk(entry.target, childRel, level + 1, out);
        } else if (extRe.test(name) && !shouldIgnoreFile(childRel)) {
          out.push(childRel);
        }
      }
    };
    const scan = async (rel) => {
      const out = [];
      const target = await attempt(() => fsSvc.resolve(rel || root, { cwd: root }));
      if (target !== null && allowed(target, true)) await walk(target, rel, 1, out);
      return out;
    };
    const segments = keywordSegments(keywords);
    const rank = async (files) => {
      const byName = rankFiles(files, keywords, maxFiles).map((item) => item.path);
      if (byName.length > 0 || segments.length === 0) return byName;
      const scored = [];
      for (const rel of files.slice(0, CONTENT_SCAN_MAX)) {
        const text = (await readText(rel) || '').toLowerCase();
        const score = segments.filter((segment) => text.includes(segment)).length;
        if (score > 0) scored.push({ rel, score });
      }
      return scored.sort((a, b) => b.score - a.score).slice(0, maxFiles).map((item) => item.rel);
    };

    try {
      const rootTarget = await attempt(() => fsSvc.resolve(root));
      if (rootTarget === null) return [];
      allowed = createScope(fsSvc, rootTarget);
      const picked = [];
      // 草稿与文档指明的位置优先：点名的文件直接采用，目录则在其中按相关性排序。
      const scoped = [];
      for (const rel of new Set((within || []).map((item) => normalizeCodePath(item.startsWith(root + '/') ? item.slice(root.length) : item)).filter(Boolean))) {
        if (rel.split('/').some((part) => ignoreDirs.has(part)) || shouldIgnoreFile(rel + '/_')) continue;
        if (extRe.test(rel) && !shouldIgnoreFile(rel) && await readText(rel) !== null) picked.push(rel);
        else scoped.push(...await scan(rel));
      }
      if (picked.length < maxFiles) picked.push(...await rank([...new Set(scoped)]));
      if (picked.length === 0) {
        const all = await scan('');
        picked.push(...await rank(all));
        if (picked.length === 0 && keepUnmatched) picked.push(...all.slice(0, maxFiles));
      }
      const out = [];
      for (const rel of [...new Set(picked)].slice(0, maxFiles)) {
        const text = await readText(rel);
        if (text !== null) out.push({ path: rel, snippet: snippetFromLines(text.split('\n'), segments, SNIPPET_BUDGET) });
      }
      return out;
    } finally {
      wait.dispose();
    }
  }

  return {
    sessionRoot,
    /** 没有匹配时仍返回前几篇：后面还有模型判断相关性。 */
    searchDocs: (options) => search({ ...options, extRe: DOC_FILE_RE, keepUnmatched: true }),
    /** 没有匹配就返回空：结果会直接当作项目事实注入，不能凑数。 */
    searchCode: (options) => search({ ...options, extRe: CODE_FILE_RE, keepUnmatched: false }),
  };
}

module.exports = { createWorkspace, createScope, FS_METHODS };
