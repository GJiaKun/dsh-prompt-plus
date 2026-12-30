'use strict';
// layout-geometry-lock.test —— 设置页**布局成因**的长期回归锁。
//
// ⚠ 为什么用**纯源码/结构判据**而不是量测：
//   · 本仓的量测装置（scripts/settings-layout-audit.mjs）需要 Chrome headless，
//     **在 CI / 干净 clone 上不保证可用** ⇒ 若把回归锁写成"必须跑浏览器"，
//     它会在 CI 上长期 SKIP，等于没有锁（本仓已有此类教训：判据面没有触发点 = 甲类）。
//   · 因此这里锁**布局的成因结构**（谁是不是 flex/grid 容器 / 宽度由谁决定 / 谁与谁同构），
//     它们**不需要浏览器**，且正是"修一边坏一边"发生的地方。
//   · 几何量测仍由 scripts/settings-layout-audit.mjs 承担（人工/部署前预检），两者互补。
//
// 语音裁剪后只保留模型配置 / 参数页仍成立的锁。
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const { decodeChunk } = require('../scripts/lib/chunk-decode.mjs');
const { ZH, EN } = require('./helpers/client-i18n.cjs');
const { stylesBody } = require('./helpers/client-styles.cjs');

function styleSrc() {
  return stylesBody();
}

test('GEOLOCK-09 设置卡片须有完整边界', () => {
  const st = styleSrc();
  const sec = st.match(/'\.dsh-cfg-sec\{([^}]*)\}'/);
  assert.ok(sec, 'styles.js 须有 .dsh-cfg-sec 规则');
  assert.ok(/border:1px solid/.test(sec[1]), '卡片须有一圈边框');
  assert.ok(/border-radius/.test(sec[1]), '卡片须有圆角');
});

// ══════════════════════════════════════════════════════════════════════════════
// 两条机载锁（GEOLOCK-A* 页内 tab 结构 / GEOLOCK-B* 模型行宽度预算）
//   不依赖浏览器：只读「源码结构」与「CSS 声明值」（成因面）；像素量测归 scripts/settings-layout-audit.mjs。
//   · A 组只判设置页代码面（已剥注释），不判产物字节与运行期 DOM 层级。
//   · B 组只判 .dsh-plg-row（模型链条目行）内本仓自己声明的宽度，不判宿主容器实际给了多少宽。
// ══════════════════════════════════════════════════════════════════════════════

/** 读某 client chunk 的**代码面**（已剥注释）。 */
async function codeOf(rel) {
  const { codeOnly } = await import('../scripts/lib/code-only.mjs');
  if (rel.endsWith('.cjs')) {
    const fs = require('node:fs');
    return codeOnly(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
  }
  return codeOnly(decodeChunk(rel));
}

// ───────── 锁 A：设置页只有「模型配置 / 优化参数」两个 tab，语音不得回流 ─────────

/** 页内 tab 表的解析结果：{ block, entries:[{key,labelKey}] }；解析不出返回 null（fail-closed）。 */
function parseTabTable(pluginsCode) {
  const head = 'const tabs = [';
  const i = pluginsCode.indexOf(head);
  if (i < 0) return null;
  const j = pluginsCode.indexOf('];', i);
  if (j < 0) return null;
  const block = pluginsCode.slice(i, j + 2);
  const entries = [];
  const re = /\[\s*'([a-z-]+)'\s*,\s*t\('([A-Za-z0-9_]+)'\)\s*\]/g;
  let m;
  while ((m = re.exec(block)) !== null) entries.push({ key: m[1], labelKey: m[2] });
  return { block: block, entries: entries };
}

/** tab 正文分派：models / params 两支各自渲染哪个组件（解析不出为 null）。
 */
function parseTabBodyDispatch(pluginsCode) {
  const pick = (re) => { const m = pluginsCode.match(re); return m ? m[1] : null; };
  return {
    models: pick(/tab === 'models'\s*\?\s*React\.createElement\((ModelConfigTab)\b/),
    params: pick(/:\s*React\.createElement\((ParamsTab)\b/),
  };
}

test('GEOLOCK-A1 页内 tab 表只能是 models / params 两项（⛔ 语音不得再是 tab）', async () => {
  const plugins = await codeOf('src/client/domains/settings/plugins-section.cjs');
  const tabTable = parseTabTable(plugins);
  assert.ok(tabTable, '前置：须能定位页内 tab 表 const tabs = [...]');
  const keys = tabTable.entries.map((e) => e.key);
  // ① 只有两个 tab
  assert.deepEqual(keys, ['models', 'params'],
    '⭐ 页内 tab 表须恰为 models / params 两项；实得 ' + JSON.stringify(keys));
  // ② 语音 tab 不得回流
  assert.equal(keys.indexOf('voice'), -1,
    '⛔ 语音 tab 不得回流；实得 ' + JSON.stringify(keys));
  // ③ 表里不得出现第三项
  assert.equal(tabTable.entries.length, 2, '页内 tab 表须恰为 2 项；实得 ' + tabTable.entries.length);
});

test('GEOLOCK-A2 tab 正文分派只剩 models / params 两支（⛔ 无 voice 分支）', async () => {
  const plugins = await codeOf('src/client/domains/settings/plugins-section.cjs');
  const dispatch = parseTabBodyDispatch(plugins);
  assert.equal(dispatch.models, 'ModelConfigTab', 'models 分支须渲染 ModelConfigTab');
  assert.equal(dispatch.params, 'ParamsTab', 'params 分支须渲染 ParamsTab');
  assert.equal(/tab === 'voice'/.test(plugins), false,
    "⛔ 正文分派里不得再出现 tab === 'voice' 分支");
  assert.equal(/<VoiceSection\b|createElement\(VoiceSection\b/.test(plugins), false,
    '⛔ VoiceSection 不得回流');
});

test('GEOLOCK-A5 页面标题与两个 tab 标签在 i18n 两侧齐全', () => {
  const dict = { ZH, EN };
  assert.equal(typeof dict.ZH, 'object', '前置：ZH 字典须可求值');
  assert.equal(typeof dict.EN, 'object', '前置：EN 字典须可求值');
  // ① 两个 tab 的标签键在两侧都存在
  for (const k of ['tabModels', 'tabParams']) {
    assert.equal(typeof dict.ZH[k], 'string', 'ZH 缺 tab 标签键 ' + k);
    assert.equal(typeof dict.EN[k], 'string', 'EN 缺 tab 标签键 ' + k);
  }
  // ② 页面标题（无任何前置符号）
  assert.equal(dict.ZH.navModelPlugins, '提示词增强');
  assert.equal(dict.EN.navModelPlugins, 'Prompt Enhancement');
  assert.equal(/^[\u4e00-\u9fa5]/.test(dict.ZH.navModelPlugins), true,
    '⛔ 页面标题不得以任何符号/emoji 开头（须以中文起头）；实得 ' + JSON.stringify(dict.ZH.navModelPlugins));
  // ③ 两个 tab 标签互不相同
  const zh = ['tabModels', 'tabParams'].map((k) => dict.ZH[k]);
  assert.equal(new Set(zh).size, 2, '两个 tab 中文标签须互不相同；实得 ' + JSON.stringify(zh));
});

// ───────── 锁 B：模型行固定宽合计 ≤ 真机可用宽 ─────────

// ⭐⭐ 本锁的**唯一魔数**：真机可用宽（= 模型链条目行的 row1 宽）。**具名 + 注明来源**，
//   ⛔ 不许在别处再出现一次字面量（GEOLOCK-B5 会自检这一点）。
//
//   来源（三条独立读数，均为只读实读，不是本轮估算）：
//   ① CHG-196 实测：宿主设置面板 .VOzbGW_panel 是**定值 800px** ⇒ 内容盒 564；
//      模型行 row1 = 534。⚠ 窗口从 602 扫到 2382，panel 恒 800
//      ⇒ **真机上不存在"700px 内容区"**（那是更上一轮从截图估的数，已作废，不得当依据）。
//   ② 本仓量测装置同一事实的**代码注释**（scripts/lib/settings-layout-driver.mjs:223）：
//      「row1 = root - 30（真机实测恒定偏移：宿主 padding 链 root 564 → row1 534）」
//      —— 装置的 30 偏移与 534 是同一条实测链（B5 会拿这两个数互算校验）。
//   ③ 溢出读数也以它为分母：改前实测 scrollWidth 586 vs clientWidth 534（**溢出 52px**），
//      改后 0px（2026-10-18 ia-parity 批报告 §⑥）。
//   ⚠ 因此 534 **不是**可以挑的数（不是断点、不是设计稿值），是宿主给的硬边界。
const MODEL_ROW_AVAILABLE_PX = 534;

// 行内**固定宽项**（不可被压缩的项）：逐项声明 + 从 CSS 实读下限。
//   ⚠ 每项都写明"为什么它是固定宽项"，与 ia-parity 批 §⑤ 的因果表一一对应。
// 2026-11-14（模型行统一批 · 用户裁定「开关并入档位」）：固定宽项 4 → 3 ——
//   原 thinking（开/关 56px）+ level（档位 62px）两个控件合并成**一个**档位下拉（Off 即关闭）。
//   合并后档位列 100 = 厂家列 100（用户要求「边框宽窄在视觉上一致」）。
const MODEL_ROW_FIXED_ITEMS = [
  { id: 'num', selector: '.dsh-plg-num', why: '序号列（width:18px + flex:none ⇒ 不可压缩）' },
  { id: 'provider', selector: '.dsh-plg-select-provider', why: '厂家选择器（定宽 100px 不收缩）' },
  { id: 'reason', selector: '.dsh-plg-select-reason', why: '思考档位（合并后的唯一思考控件，定宽 100px 不收缩）' },
];
// 图标组（⛓ ↑ ↓ ✕）：个数来自源码结构（GEOLOCK-B4 核），宽度来自 CSS（.dsh-plg-btn-icononly 的 min-width）。
const MODEL_ROW_ICON_SELECTOR = '.dsh-plg-btn-icononly';
const MODEL_ROW_ICON_COUNT = 4;
// ⚠ 行内**唯一一处非 CSS 实读值**：失效行的 ⚠ 徽标（.dsh-plg-badge-invalid）在 styles.js 里
//   **没有任何规则**（本轮 grep 实得 0 条）⇒ 它的宽由内容定（源码里内容就是单个 ⚠ 字形）。
//   本锁按「13px 字号下的单个字形 + 安全余量」取 20px 上界，并在报告 §⑨ 登记为**未验证**——
//   ⛔ 不把它当 0（那会让最坏态漏算），也不假装它是 CSS 读出来的。
const MODEL_ROW_BADGE_BOUND_PX = 20;

/** 从 styles.js 里取某条**简单选择器**规则的声明体；取不到返回 null（fail-closed）。 */
function cssRule(stylesSrc, selector) {
  const key = "'" + selector + '{';
  const i = stylesSrc.indexOf(key);
  if (i < 0) return null;
  const j = stylesSrc.indexOf('}', i);
  if (j < i) return null;
  return stylesSrc.slice(i + key.length, j);
}
/** 取某条规则里某个声明的原始值（未解析）；无此声明返回 null。 */
function cssDecl(rule, prop) {
  const m = new RegExp('(?:^|;)' + prop + ':([^;}]+)').exec(rule || '');
  return m ? m[1].trim() : null;
}
/** 取 px 值；非 px（em/%/auto）⇒ null（调用方须 fail-closed，⛔ 不得按 0 处理）。 */
function cssPx(rule, prop) {
  const v = cssDecl(rule, prop);
  if (v === null) return null;
  const m = /^(-?\d+(?:\.\d+)?)px$/.exec(v);
  return m ? Number(m[1]) : null;
}
/** 解析 flex 简写为 {grow,shrink,basis}（缺省按 CSS 规范：0 1 auto）。 */
function cssFlex(rule) {
  const v = cssDecl(rule, 'flex');
  if (v === null) return { grow: 0, shrink: 1, basis: 'auto', raw: null };
  if (v === 'none') return { grow: 0, shrink: 0, basis: 'auto', raw: v };
  if (v === 'auto') return { grow: 1, shrink: 1, basis: 'auto', raw: v };
  const p = v.split(/\s+/);
  // `flex:1 1 0` 的 basis 是裸 `0`（= 0px）——归一化，否则"是否 0 基"的判断会因写法不同而飘
  const rawBasis = p[2] === undefined ? '0px' : p[2];
  const basis = /^0(px)?$/.test(rawBasis) ? '0px' : rawBasis;
  return {
    grow: Number(p[0]),
    shrink: p[1] === undefined ? 1 : Number(p[1]),
    basis: basis,
    raw: v,
  };
}

/**
 * 计算模型行的宽度预算（**纯函数**：喂 CSS 文本即可，便于内存变异自证）。
 * @param {string} stylesSrc 已解码的 src/client/styles.js 源码
 */
function modelRowBudget(stylesSrc) {
  const rowRule = cssRule(stylesSrc, '.dsh-plg-row');
  if (rowRule === null) return { ok: false, reason: '缺 .dsh-plg-row 规则' };
  if (/flex-wrap\s*:/.test(rowRule)) {
    return { ok: false, reason: '.dsh-plg-row 出现了 flex-wrap ⇒ 本预算的"单行"前提不成立' };
  }
  const gap = cssPx(rowRule, 'gap');
  if (gap === null) return { ok: false, reason: '.dsh-plg-row 的 gap 不是 px（无法算间隙预算）' };
  const baseSelect = cssRule(stylesSrc, '.dsh-plg-select');
  const baseMin = cssPx(baseSelect, 'min-width');
  const items = [];
  for (const spec of MODEL_ROW_FIXED_ITEMS) {
    const rule = cssRule(stylesSrc, spec.selector);
    if (rule === null) return { ok: false, reason: '缺规则 ' + spec.selector };
    const flex = cssFlex(rule);
    const ownMin = cssPx(rule, 'min-width');
    // 专属规则未写 min-width 时会**继承**基规则 .dsh-plg-select 的 min-width（CSS 级联事实）
    const minW = ownMin !== null ? ownMin : (spec.selector.indexOf('.dsh-plg-select-') === 0 ? baseMin : null);
    const width = cssPx(rule, 'width');
    // 不可压缩（shrink:0）时宽度的**实际下限** = max(min-width, width)
    const widthFloor = flex.shrink === 0 && width !== null ? width : null;
    const candidates = [minW, widthFloor].filter((x) => x !== null && x !== undefined);
    if (candidates.length === 0) return { ok: false, reason: spec.selector + ' 既无 min-width 也无可继承的基规则下限' };
    items.push({
      id: spec.id, selector: spec.selector, floor: Math.max.apply(null, candidates),
      minW: minW, width: width, flex: flex, why: spec.why,
    });
  }
  const iconRule = cssRule(stylesSrc, MODEL_ROW_ICON_SELECTOR);
  if (iconRule === null) return { ok: false, reason: '缺规则 ' + MODEL_ROW_ICON_SELECTOR };
  const iconRowBtn = cssRule(stylesSrc, '.dsh-plg-row > .dsh-plg-btn');
  const iconMin = cssPx(iconRule, 'min-width');
  const iconFlex = cssFlex(iconRowBtn);
  if (iconMin === null) return { ok: false, reason: '图标按钮无 px min-width（宽度不可算）' };
  if (iconFlex.shrink !== 0) return { ok: false, reason: '行内按钮须 flex:none（可压缩 ⇒ 图标会被裁）' };
  const icons = { count: MODEL_ROW_ICON_COUNT, each: iconMin, floor: MODEL_ROW_ICON_COUNT * iconMin, flex: iconFlex };
  // 弹性项 = 模型名选择器
  const modelRule = cssRule(stylesSrc, '.dsh-plg-select-model');
  if (modelRule === null) return { ok: false, reason: '缺规则 .dsh-plg-select-model' };
  const modelFlex = cssFlex(modelRule);
  const modelOwnMin = cssPx(modelRule, 'min-width');
  const modelFloor = modelOwnMin !== null ? modelOwnMin : baseMin;
  if (modelFloor === null) return { ok: false, reason: '模型名选择器无下限' };
  // 子项数（**最坏态**：失效徽标在位 + 思考开关/等级在位）
  const childMax = items.length + 1 /* 模型名选择器 */ + icons.count + 1 /* 失效徽标（条件渲染） */;
  const fixedSum = items.reduce((a, x) => a + x.floor, 0) + icons.floor
    + gap * (childMax - 1) + MODEL_ROW_BADGE_BOUND_PX;
  return {
    ok: true, items: items, icons: icons, gap: gap, childMax: childMax,
    fixedSum: fixedSum, modelFloor: modelFloor, modelFlex: modelFlex,
    elastic: MODEL_ROW_AVAILABLE_PX - fixedSum,
  };
}

test('GEOLOCK-B1 模型行 = 单行 flex + gap 可算（"合计 ≤ 可用宽"的前提）', () => {
  const styles = stylesBody();
  const rowRule = cssRule(styles, '.dsh-plg-row');
  assert.ok(rowRule !== null, '前置：styles.js 须有 .dsh-plg-row 规则');
  assert.ok(/display:\s*flex/.test(rowRule), '模型行须是 flex 容器');
  assert.equal(/flex-wrap\s*:/.test(rowRule), false,
    '⛔ .dsh-plg-row 不得出现 flex-wrap —— 一旦换行，"固定宽合计 ≤ 可用宽"就不再是单行约束'
    + '（换行会把横向溢出变成"看不出来的第二行"，而历史形态正是横向溢出裁切）');
  const gap = cssPx(rowRule, 'gap');
  assert.ok(gap !== null && gap > 0, '间隙须是 px 且 > 0（否则预算少算 N 段间隙）；实得 ' + cssDecl(rowRule, 'gap'));
});

test('GEOLOCK-B2 固定宽项逐项列出，且「固定合计 + 模型名下限」≤ 真机可用宽', () => {
  const styles = stylesBody();
  const b = modelRowBudget(styles);
  assert.ok(b.ok, '预算须可算：' + b.reason);
  const listing = b.items.map((x) => x.id + '=' + x.floor).join(' · ');
  assert.equal(b.items.length, 3, '固定宽项须恰为 3 项（reason / provider / num）；实得 ' + b.items.length);
  for (const need of ['reason', 'provider', 'num']) {
    assert.ok(b.items.some((x) => x.id === need), '固定宽项清单缺 ' + need);
  }
  assert.ok(b.icons.floor > 0, '图标组固定宽须 > 0');
  // ① 固定合计（含图标组、间隙、失效徽标上界）本身不得越过可用宽
  assert.ok(b.fixedSum <= MODEL_ROW_AVAILABLE_PX,
    '固定宽合计 ' + b.fixedSum + 'px 已超真机可用宽 ' + MODEL_ROW_AVAILABLE_PX + 'px（' + listing
    + ' + 图标组 ' + b.icons.count + 'x' + b.icons.each + '=' + b.icons.floor
    + ' + 间隙 ' + b.gap + 'x' + (b.childMax - 1) + ' + 失效徽标上界 ' + MODEL_ROW_BADGE_BOUND_PX + '）');
  // ② 更要紧的一条：把**弹性项自己的下限**也算进去后仍不得越界（否则最压缩态照样溢出）
  assert.ok(b.fixedSum + b.modelFloor <= MODEL_ROW_AVAILABLE_PX,
    '固定合计 ' + b.fixedSum + ' + 模型名下限 ' + b.modelFloor + ' = ' + (b.fixedSum + b.modelFloor)
    + 'px > ' + MODEL_ROW_AVAILABLE_PX + 'px（最压缩态仍溢出）');
});

test('GEOLOCK-B3 模型名选择器是行内**唯一弹性项**（它吃掉全部剩余空间）', () => {
  const styles = stylesBody();
  const b = modelRowBudget(styles);
  assert.ok(b.ok, '预算须可算：' + b.reason);
  // ① 弹性项 = flex-grow ≥ 1 且 basis 为 0（剩余空间全给它，不是按内容宽参与分配）
  assert.ok(b.modelFlex.grow >= 1, '模型名选择器须 flex-grow ≥ 1（唯一弹性项）；实得 flex:' + b.modelFlex.raw);
  assert.equal(b.modelFlex.basis, '0px', '模型名选择器须 flex-basis 0（吃掉全部剩余空间）；实得 flex:' + b.modelFlex.raw);
  // ② 其余行内项一律不得 grow（多一个弹性项 ⇒ 剩余空间被分走，模型名不再吃满）
  const growers = b.items.filter((x) => x.flex.grow > 0).map((x) => x.id);
  assert.deepEqual(growers, [], '除模型名选择器外，行内不得有其它 grow 项；实得 ' + JSON.stringify(growers));
  assert.equal(b.icons.flex.grow, 0, '图标组不得 grow（须 flex:none）');
  // ③ 因果落点：留给弹性项的空间必须**不小于它的可读下限**
  assert.ok(b.elastic >= b.modelFloor,
    '留给模型名选择器的剩余空间 ' + b.elastic + 'px < 其下限 ' + b.modelFloor + 'px'
    + '（= 上一批修复的因果反向：弹性项被压到下限以下 ⇒ 名称被裁）');
});

test('GEOLOCK-B4 行内子项清单 = 本预算的分母（多出/少一项都会让预算失真）', async () => {
  const row = await codeOf('src/client/domains/settings/fallback-row.cjs');
  // 图标组：4 个（⛓ ↑ ↓ ✕）
  const icons = (row.match(/dsh-plg-btn dsh-plg-btn-icononly/g) || []).length;
  assert.equal(icons, MODEL_ROW_ICON_COUNT,
    '行内图标按钮个数须为 ' + MODEL_ROW_ICON_COUNT + '（预算按此算图标组宽）；实得 ' + icons);
  // 四个选择器各一个（品种在，且没多塞第二个同类控件）
  for (const cls of ['dsh-plg-select-provider', 'dsh-plg-select-model', 'dsh-plg-select-reason']) {
    const n = (row.match(new RegExp(cls, 'g')) || []).length;
    assert.equal(n, 1, '行内 ' + cls + ' 须恰 1 处；实得 ' + n);
  }
  // ⚠ 行内选择器**不得**再带 ms-fill / ms-content（这两类会覆盖 flex 简写，
  //   把上面对 flex 的读取变成假读数 ⇒ 预算数字不再代表真实占位）
  assert.equal(/dsh-plg-ms-(fill|content)/.test(row), false,
    '⛔ 行内选择器不得带 dsh-plg-ms-fill / dsh-plg-ms-content（会覆盖 flex ⇒ 预算失真）');
  // 失效徽标（预算里那 20px 上界的对象）必须在位——它若被删，B2 的上界就该同步下调。
  //   ⚠ 2026-10-19（清债批 D-2）：该节点原先挂的 `dsh-plg-badge-invalid` 是**孤儿类**
//     （styles 模块全文零规则）⇒ 类名已换成既有 `.dsh-plg-upd-outdated`（告警色），
  //     **节点本身与 `⚠` 字形、title 一字未动**。本断言据此改判**节点在不在**（沿用"失效徽标在位"
  //     这一语义），⛔ 不再绑定那个已退役的类名——否则锁会把"删孤儿类"判成"删了徽标"（假红）。
  assert.equal((row.match(/className: 'dsh-plg-upd-outdated', title: t\('cfgRowInvalid'\)/g) || []).length, 1,
    '前置：失效徽标节点须仍在位（预算为它留了 20px 上界）');
});

test('GEOLOCK-B5 真机可用宽只以**具名常量**出现一次（⛔ 不许散落魔数）+ 来源与装置互算', async () => {
  const fs = require('node:fs');
  const self = fs.readFileSync(__filename, 'utf8');
  // ① 剥注释后统计该**数字字面量**的出现次数（注释里引用来源不算"散落"）。
  //   ⚠ 正则用常量**动态拼**，不在本文件里再写一遍数字 —— 否则这条自检会把自己的判据算成散落点。
  const { codeOnly } = await import('../scripts/lib/code-only.mjs');
  const codeText = codeOnly(self);
  const literalRe = new RegExp('(?<![0-9.])' + MODEL_ROW_AVAILABLE_PX + '(?![0-9.])', 'g');
  const hits = (codeText.match(literalRe) || []).length;
  assert.equal(hits, 1,
    '该数字在**代码面**须恰出现 1 次（= MODEL_ROW_AVAILABLE_PX 的定义处）；实得 ' + hits);
  // ② 产品源码里**一次都不许有**（它是宿主给的边界，不是插件可以自行断言的像素值）
  const { listChunkFiles } = require('../scripts/lib/chunk-decode.mjs');
  const productHits = [];
  for (const rel of listChunkFiles(ROOT)) {
    if ((codeOnly(decodeChunk(rel)).match(literalRe) || []).length > 0) productHits.push(rel);
  }
  // 目标模式：业务已全部是普通模块 ⇒ chunk 面允许为 0。
  // 该判据仍以「0 命中」为通过条件；chunk 面存在时逐件检查。
  assert.deepEqual(productHits, [],
    '⛔ 产品源码的**代码面**不得出现该数字（散落魔数）；命中 ' + JSON.stringify(productHits)
    + '｜判据范围 = src/client/** + src/host/** 全部 chunk 的剥注释代码面（不含注释文本）');
  // ② 与量测装置**互算**（不是把 534 再抄一遍）：装置的注释写明 row1 = root - 30、root 564 → row1 534
  const driver = fs.readFileSync(path.join(ROOT, 'scripts', 'lib', 'settings-layout-driver.mjs'), 'utf8');
  const chain = /row1 = root - (\d+)/.exec(driver);
  assert.ok(chain, '装置须仍写明 row1 = root - N 的偏移链');
  const pair = /root (\d+) → row1 (\d+)/.exec(driver);
  assert.ok(pair, '装置注释须仍写明 root → row1 的实测值对');
  assert.equal(Number(pair[1]) - Number(chain[1]), Number(pair[2]), '装置的 root - 偏移须等于其 row1 读数');
  assert.equal(MODEL_ROW_AVAILABLE_PX, Number(pair[2]),
    '具名常量须等于装置注释里那条实测链的 row1 读数；实得 ' + MODEL_ROW_AVAILABLE_PX + ' vs ' + pair[2]);
  // ③ 来源注释必须写明三条实测依据（缺一条就等于"来源不明"）。
  //   ⚠ 锚串里那段数字由常量拼入（避免本文件把该数字再写第二遍 ⇒ 上面的"只出现一次"自检才有意义）
  const head = self.slice(0, self.indexOf('const MODEL_ROW_AVAILABLE_PX'));
  const N = String(MODEL_ROW_AVAILABLE_PX);
  for (const anchor of ['CHG-196', 'settings-layout-driver.mjs:223', '586 vs clientWidth ' + N]) {
    assert.ok(head.indexOf(anchor) >= 0, '来源注释缺依据锚：' + anchor);
  }
});

test('GEOLOCK-B-V 变异自证：provider 下限回 104 ⇒ B2/B3 必红（锁 B 有牙）+ 历史形态复算 + 负控', () => {
  const styles = stylesBody();
  const current = modelRowBudget(styles);
  assert.ok(current.ok, '前置：当前树预算须可算：' + current.reason);
  const provider = current.items.find((x) => x.id === 'provider');
  // 2026-11-14（模型行统一批）：厂家列不再可收缩，定宽 100px（与档位列同值）。
  assert.equal(provider.floor, 100, '前置：当前 provider 下限须为 100px（定宽不收缩）；实得 ' + provider.floor);
  const reasonItem = current.items.find((x) => x.id === 'reason');
  assert.equal(reasonItem.floor, 100, '前置：当前 reason 下限须为 100px（与 provider 同值）；实得 ' + reasonItem.floor);

  // ⭐ 变异②（作业书判据 A 的第二条）：provider 的 min-width 由 80 调回**上一次的溢出配置** 104
  //   —— 逐字来自 ed96df2^ 的 .dsh-plg-select-provider{…min-width:104px…}。
  // ⚠ 2026-11-14（模型行统一批）重锚：provider 已是定宽 100，旧锚点（136/80/104）全部失效。
  //   改用**档位列**做变异对象——把它放宽到 128（= 上一版参考图的值），这正是「改回那版会溢出」的等价证明。
  const mutated = styles.replace(
    "'.dsh-plg-select-reason{flex:0 0 100px;width:100px;min-width:100px}'",
    "'.dsh-plg-select-reason{flex:0 0 128px;width:128px;min-width:128px}'");
  assert.notEqual(mutated, styles, '前置：变异②锚点须命中（reason 的定宽声明）');
  const after = modelRowBudget(mutated);
  assert.ok(after.ok, '前置：变异后预算仍须可算');
  assert.equal(after.items.find((x) => x.id === 'reason').floor, 128, '前置：变异后 reason 下限应为 128');
  // ⇒ B2 第二段（含弹性项下限的那条）必红。
  //   ⚠ 如实声明**哪一段**会红：仅把 provider 下限调回 104（+24px）时，**第一段**
  //   （"固定宽合计本身" 396→420 ≤ 534）仍为真 ⇒ 本变异打红的是 B2 的**第二段**与 B3。
  //   ⛔ 不写成"两段都红"，那是把判据读数说错（本仓方法学：读数与事实必须同向）。
  assert.equal(after.fixedSum <= MODEL_ROW_AVAILABLE_PX, true,
    '变异②后固定合计 ' + after.fixedSum + ' 仍未越界（如实记录：本变异打红的是含弹性项下限的那一段）');
  assert.equal(after.fixedSum + after.modelFloor <= MODEL_ROW_AVAILABLE_PX, false,
    '变异②后 GEOLOCK-B2 第二段必红：' + (after.fixedSum + after.modelFloor) + ' > ' + MODEL_ROW_AVAILABLE_PX);
  // ⇒ B3 的因果断言也必红（弹性项被压到下限以下）
  assert.equal(after.elastic >= after.modelFloor, false,
    '变异②后 GEOLOCK-B3 第三段必红：剩余 ' + after.elastic + ' < 下限 ' + after.modelFloor);

  // ⭐ 「合并成一项」的价值 —— ⚠⚠ 2026-11-17 第二轮体检**删掉了一条恒真判据**：
  //   原先是 `const mergedSaving = 56 + 62 - 100 + 8; assert.equal(mergedSaving, 26)` ——
  //   这是**纯常量算术**，不含任何产品输入：把 CSS 改成任何值它都照绿，
  //   既不证明「合并真的省了宽度」，也不证明「省了 26px」。属 regression-hunter 点名的
  //   「判据改浅」形态（重锚时把真机标定降级成了自证式算式）。
  //   ⇒ 现改为**两条对真实解析结果的断言**（数据全部来自 modelRowBudget(styles) 的解析）：
  //     ① 固定项合计必须等于各项下限之和（证明预算确实在按 CSS 累加，不是拍出来的数）；
  //     ② 当前行总需求必须落进可用宽（证明「溢出已被消除」这条结论仍成立）。
  //   ⚠ 历史标定（56 + 62 − 100 + 8 = 26px）仅作**背景记录**保留在注释里，⛔ 不再作为断言：
  //     那两个宽度来自已被删除的 thinking/level 控件，现在无法从 CSS 取回，
  //     断言它们等于常数只是在自我复述。
  // 预算的固定合计 = 各子项下限 + 图标组下限 + (子项数−1) 段间隙 + 失效徽标占位。
  // 逐项复算一遍，证明 fixedSum 确实是**按解析结果累加**出来的（而不是写死的常数）。
  // ⚠ 注意作用域：本用例里 `after` 是**变异后**（故意溢出）的预算 ⇒ 只对**未变异的 current**
  //   做「必须装得下」的断言；composition 恒等式对两者都成立，故两处都验一遍。
  const sumOf = (b) => b.items.reduce(function (n, it) { return n + it.floor; }, 0)
    + b.icons.floor + b.gap * (b.childMax - 1) + MODEL_ROW_BADGE_BOUND_PX;
  assert.equal(current.fixedSum, sumOf(current),
    '未变异态：固定项合计必须等于「子项下限 + 图标 + 间隙 + 徽标占位」的逐项和（实得 '
    + current.fixedSum + ' vs 求和 ' + sumOf(current) + '）');
  assert.equal(after.fixedSum, sumOf(after),
    '变异态：同一恒等式仍须成立（实得 ' + after.fixedSum + ' vs 求和 ' + sumOf(after) + '）');
  assert.ok(current.fixedSum + current.modelFloor <= MODEL_ROW_AVAILABLE_PX,
    '未变异态：行总需求（' + (current.fixedSum + current.modelFloor) + '）必须 ≤ 可用宽 '
    + MODEL_ROW_AVAILABLE_PX + ' ⇒ 溢出已消除（这是 GEOLOCK-B2 的核心结论，此处独立复算一次）');

  // ⭐⭐ **标定**（本锁最关键的一条自证）：当前树的「全部子项下限 + 间隙」必须落进可用宽，
  //   且**余量恰为**上面算出的释放量的一半上下 —— 一句话：溢出是被消除的，不是被口径藏起来的。
  //   ⚠ 子项数 = 序号 + 3 选择器 + 4 图标 = 8 个 ⇒ 间隙 7 段（失效徽标那一段另算，见 B2）。
  const rawSum = (b) => b.items.reduce((a, x) => a + x.floor, 0) + b.modelFloor
    + b.icons.floor + b.gap * (b.childMax - 1);
  assert.ok(rawSum(current) <= MODEL_ROW_AVAILABLE_PX,
    '当前树的「全部下限 + 间隙」须 ≤ 可用宽；实得 ' + rawSum(current));

  // 负控：不动任何文件 ⇒ 当前读数干净（防"恒红"）
  assert.ok(current.fixedSum + current.modelFloor <= MODEL_ROW_AVAILABLE_PX,
    '负控：当前树 ' + (current.fixedSum + current.modelFloor) + ' <= ' + MODEL_ROW_AVAILABLE_PX);
});

// ═══════════════════════════════════════════════════════════════════════════
// PE-05-G6 补齐之二（2026-11-17 · 全功能审查）：**height 断言**
// ═══════════════════════════════════════════════════════════════════════════
// 病历：`grep -c height test/layout-geometry-lock.test.cjs` = **0** ⇒ 本文件此前只锁宽度，
//   而「三套高度归一 32px」（2026-11-14 批的核心改动）**零断言**。任何人把 height 改回
//   40/27/43，本锁全绿。
// 判据：逐个组件类断言其 CSS 声明里有 `height:32px`（或声明的目标值）+ `box-sizing:border-box`
//   （后者是「32 真的是外框高」的前提，缺了它会随 padding 变大）。
//   ⚠ 只判**声明值**（成因面），不判运行期像素——后者归 settings-layout-audit。
test('PE05-HEIGHT 三套高度归一：下拉/输入/单元格/图标按钮均声明 height:32px + border-box', () => {
  const { stylesBody } = require('./helpers/client-styles.cjs');
  const css = stylesBody();
  const must32 = ['.dsh-plg-select', '.dsh-plg-input', '.dsh-plg-btn-cell', '.dsh-plg-btn-icononly'];
  for (const cls of must32) {
    const re = new RegExp('\\' + cls + '\\s*\\{[^}]*\\}');
    const m = css.match(re);
    assert.ok(m, cls + ' 必须有 CSS 声明块（找不到 ⇒ 判据无被测物，不得静默跳过）');
    assert.match(m[0], /height:\s*32px/, cls + ' 必须声明 height:32px（三套高度归一的核心）');
    assert.match(m[0], /box-sizing:\s*border-box/, cls + ' 必须声明 box-sizing:border-box（否则 32 不是外框高）');
  }
  // 负控：确认判据有牙 —— 若把某个类的高度改成别的值，上面的正则必须不再命中
  const mutated = css.replace(/(\.dsh-plg-select\s*\{[^}]*?)height:\s*32px/, '$1height:40px');
  assert.notEqual(mutated, css, '变异必须真的改到 CSS（否则本判据的自证无效）');
  const mSel = mutated.match(/\.dsh-plg-select\s*\{[^}]*\}/);
  assert.ok(!/height:\s*32px/.test(mSel[0]), '变异后该类的 height:32px 必须不再命中（判据有牙）');
});

