'use strict';

// 判断当前草稿与上一轮增强是否是同一件事，用来决定记忆链是否还适用。
// 只做本地文本重合度估计：中文按相邻两字，英文按单词（去常用词）。

/** 任一方向重合度达到该值即视为续写；样例校准见 test/client-draft-relation.test.cjs。 */
const RELATED_MIN = 0.3;

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'this', 'that', 'from', 'into', 'are', 'was', 'you', 'your', 'our',
  'not', 'but', 'can', 'will', 'should', 'must', 'have', 'has', 'please', 'when', 'then', 'all', 'any',
  // 通用动词与泛词：每份草稿都可能出现，不说明是同一件事
  'fix', 'add', 'update', 'change', 'remove', 'create', 'write', 'make', 'implement', 'improve', 'optimize', 'refactor', 'check', 'keep',
  'code', 'file', 'project', 'function', 'feature', 'issue', 'problem', 'bug', 'help', 'need', 'want', 'new',
]);
const GENERIC_CN = /帮我|麻烦|一下|一个|修复|优化|增加|添加|新增|修改|实现|检查|调整|更新|处理|支持|完善|分析|设计|编写|生成|改进|解决|存在|问题|功能|模块|代码|项目|需要|可以|现有|保持|不变/g;
// 只写相对上一版的调整（「再短一点」「翻译成英文」），离开上一版就没有意义
const FOLLOW_UP_RE = /^(?:再|继续|接着|上轮|上一轮|上一版|刚才|在此基础|另外|还要|也要|改成|换成|翻译成|更(?!新|换|改)|(?:also|continue|instead|shorter|longer|make it|translate it)\b)/i;

function tokensOf(text) {
  const out = new Set();
  const source = String(text || '').toLowerCase();
  for (const match of source.matchAll(/[a-z0-9_]{2,}/g)) {
    if (!STOP_WORDS.has(match[0])) out.add(match[0]);
  }
  for (const match of source.replace(GENERIC_CN, ' ').matchAll(/[\u4e00-\u9fff]{2,}/g)) {
    for (let i = 0; i + 1 < match[0].length; i++) out.add(match[0].slice(i, i + 2));
  }
  return out;
}

/** a 中有多大比例也出现在 b 中；a 为空时返回 null（无从判断）。 */
function coverage(a, b) {
  if (a.size === 0) return null;
  let hit = 0;
  for (const token of a) if (b.has(token)) hit += 1;
  return hit / a.size;
}

/**
 * @param draft 当前草稿正文
 * @param round 上一轮 {input, output}
 * @returns 是否仍在改同一份提示词；信息不足时返回 true（保留记忆是更安全的一侧）
 */
function isSameTask(draft, round) {
  if (!round || FOLLOW_UP_RE.test(String(draft || '').trim())) return true;
  const current = tokensOf(draft);
  const input = tokensOf(round.input);
  const output = tokensOf(round.output);
  const fromPrevious = coverage(current, new Set([...input, ...output]));
  if (fromPrevious === null) return true;
  // 大段追加时，新内容会稀释上面的比例，所以再看上一轮的文本保留了多少。
  const kept = Math.max(coverage(input, current) || 0, coverage(output, current) || 0);
  return Math.max(fromPrevious, kept) >= RELATED_MIN;
}

module.exports = { RELATED_MIN, isSameTask };
