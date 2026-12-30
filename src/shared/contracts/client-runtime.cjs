'use strict';

// 客户端共享契约入口（目标模式：普通 CommonJS 源码，由构建器打成自包含表达式）。
// 只聚合无环境依赖的纯数据与纯函数；不得 require 浏览器或宿主模块。
const result = require('./result.cjs');

module.exports = {
  RESULT_STATUS: result.RESULT_STATUS,
  resultStatusOf: result.resultStatusOf,
  resultIsTerminal: result.resultIsTerminal,
  postprocessOutcomeOf: result.postprocessOutcomeOf,
  RPC_METHODS: require('./rpc.cjs').RPC_METHODS,
};
