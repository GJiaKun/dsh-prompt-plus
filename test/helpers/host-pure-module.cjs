'use strict';

// 求值 host 纯函数模块的统一入口（目标模式：普通 CommonJS，不再按 chunk 字符串切片）。
const fs = require('node:fs');
const path = require('node:path');
const { REPO_ROOT } = require('../../scripts/lib/chunk-decode.mjs');

const PURE_MODULE_REL = 'src/host/domains/enhance/pure.cjs';

function pureModuleText() {
  return fs.readFileSync(path.join(REPO_ROOT, PURE_MODULE_REL), 'utf8').replace(/\r\n/g, '\n');
}

/** 求值 PURE 模块，返回其完整导出面。 */
function loadPureModule() {
  return require(path.join(REPO_ROOT, PURE_MODULE_REL));
}

module.exports = { PURE_MODULE_REL, pureModuleText, loadPureModule };
