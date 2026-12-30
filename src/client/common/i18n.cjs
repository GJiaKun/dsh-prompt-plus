'use strict';

// 客户端中英文文案事实源（普通 CommonJS，构建期由共享运行时内联）。
// 用户可见文案冻结：迁移只改变代码载体，不修改任何键名或值。
//
// ⚠⚠ PE-38 复核结论（2026-11-17 · 全功能审查）：**本字典的「零消费者」静态扫描不可信，不得据此删键**。
//   实测：静态扫描判 137 键零消费者，其中 `stage*` 17 键**全部是动态拼接消费**——
//     `button.cjs:231` `'stage' + st.stage.charAt(0).toUpperCase() + st.stage.slice(1)`
//     `button.cjs:237` `'stageDetail' + st.detailKey.charAt(0)...`
//   ⇒ 任何「按静态引用数判死键」的判据都会把这类键判死并误删（删了 = 运行期显示键名）。
//   真正确认已退役的只有 `upd*`(30) / `env*`(18) / `pluginsSwitch`(1) 三族（updater 子系统已退役，
//   且全仓无 `'upd' +` / `'env' +` 动态拼接）；**这 49 键已于同日后续批次删除**
//   （ZH/EN 各 341 → 292，`ui-freeze` 快照同步重生成）——本行原写「本批不删」，
//   与紧接的第二批事实相反，2026-11-17 第二轮体检订正。
//   ⚠ 语音相关键（voice*/errVoice*/tabVoice）已随语音功能裁剪一并删除。
const ZH = {
  enhanceButton: '优化',
  enhancing: '正在优化',
  // 2026-08-18（用户需求）：llm 阶段显示正在优化的模型序号；重试精简（从 2 起「N 正在重试」）
  enhancingModel: '{n}正在优化',
  result: '撤销优化',
  titleIdle: '一键优化',
  // v2.6.2（继续优化）：已优化过一轮后修改草稿的按钮文字与提示
  btnContinue: '继续优化',
  titleContinue: '继续优化',
  titleBusy: '点击取消',
  titleResult: '点击恢复原文',
  titleTruncated: '⚠ 输出达到长度上限，内容可能不完整。点击恢复原文',
  titleCommand: '命令无可优化',
  titleBusyInput: '当前不可优化',
  // v2.3.3（§7.10）：空输入时按钮 = 记忆开关（点击切换记忆）
  titleMemoryOn: '点击切换记忆',
  titleMemoryOff: '点击切换记忆',
  cfgTestLabelPrefix: '测试 #',
  errorPrefix: '优化失败：',
  dismiss: '知道了',
  cancel: '取消',
  errGUARD: '空输入或斜杠命令不支持优化',
  errNO_LLM: '模型服务当前不可用',
  // 2026-08-18（用户需求·删内置兜底链）：未配置模型时明确提示
  errNO_MODEL: '未配置模型，请在设置中添加模型',
  errUNKNOWN_MODEL: '优化模型不可用（不在服务目录中）',
  errNO_ADAPTER: '没有启用任何模型服务',
  errINVALID_CREDENTIAL: 'API 密钥无效或缺失',
  errQUOTA: '模型额度不足',
  errCONTEXT_WINDOW_EXCEEDED: '输入超出模型上下文窗口',
  errEMPTY_RESPONSE: '模型返回了空响应',
  errOUTPUT_TOO_LONG: '优化结果超出长度限制',
  // P0-e（2026-10-12）：max-tokens 截断的真实原因（此前误报为「模型返回了空响应」）
  errOUTPUT_TRUNCATED: '输出到长度上限被截断了（可调高回复长度上限，或缩短草稿）',
  // P0-d（2026-10-12）：降级可见——辅助检索/判定失败时明确告知结果基于不完整上下文
  degradedPrefix: '⚠ 部分上下文不可用：',
  degradedHint: '本次结果在参考/判定降级状态下生成（详见诊断日志）',
  errTIMEOUT: '请求超时，已恢复原文',
  errABORTED: '请求已取消',
  errLLM_FAILED: '优化请求异常，请重试',
  errNETWORK: '优化失败：网络不通',
  errUNKNOWN: '优化失败',
  errAllModels: '所有模型连接失败，请检查模型配置',
  errModelUnreachable: '模型连接失败（网络或配置错误）',
  // 2026-08-18（用户需求）：插件管理板块项目地址跳转链接（版本检测与更新下方）
  pluginsClientPending: '正在启动',
  // v2.4.3：版本切换确认
  // v2.4.3-fix：残缺包标注（缺 host/client 半部的历史包不可切换）
  // v2.4.0（方案 §4）：版本检测与更新卡片
  // v2.7.0：更新未重启提醒
  // v3.3.x（用户指令·移除插件内重启）：一键更新 = 执行器下载+校验（staged）→ host 安装 → 提示用户手动重启 DSH 生效
  // v2.5.0（一键更新并重启 + 环境检测）
  // v2.7.0（重启工具可用性检查）
  // v2.7.1（网络预检 + 工具不可达降级）
  // v3.2.1-o（用户需求·环境检测重构）：端口托管模式与当前 PID（替代过时的 exec-port）
  // v3.1.6（用户反馈·文案误导）：bundle 安装但执行器未拉起/中途不可达时，旧文案
  // 「请确认插件为 bundle 安装」会让用户误以为是安装问题——改为准确提示自动重试结果


  // v2.9.x（一键更新不重启·修复）：旧执行器无 restart:false 支持，阻止执行并提示重启 dsh-web
  cfgTimeout: '超时时间',
  cfgMaxTokens: '回复长度上限',
  cfgOutputLimit: '输出文字上限',
  cfgTemplateMode: '模板',
  cfgTemplateText: '自定义模板内容',
  // v2.4.7（每模式独立）：label 带当前模式名；hint 说明独立与回退语义
  cfgTemplateTextFor: '自定义模板内容（当前模式：{mode}）',
  // 模板体系扩展（2026-08-18 修订）：每模式 2 个内置模板 + 多自定义模板
  tplDefault: '默认模板',
  tplIncrement: '增量模板',
  tplCustom: '自定义：{name}',
  tplAddCustom: '+ 新建自定义模板',
  tplRemoveCustom: '删除该模板',
  tplName: '模板名称',
  tplNamePlaceholder: '模板名称（最多 40 字）',
  tplNote: '每个模式可选用内置的「默认」（只把话说清楚）或「增量」（补充没说到的大逻辑），也可以自己写模板（最多 4000 字）。',
  cfgSaved: '✓ 已保存',
  // v2.7.0：保存校验状态（转圈/失败）
  cfgSaving: '保存中…',
  cfgSaveFailed: '✗ 保存失败，请重试',
  cfgLoadFailed: '没能读到模型列表，请刷新页面重试',
  cfgNoProvider: '还没有配置模型服务',
  cfgHint: '这些设置保存在本机（浏览器缓存 + DSH 配置目录），只对当前这个 DSH 实例生效。',
  navModelPlugins: '提示词增强',
  // 2026-08-16（方案「设置界面样式与交互对齐官方」）：设置页 section 简介
  secPluginsIntro: '模型与优化参数，改动即时保存。',
  tabModels: '模型配置',
  tabParams: '优化参数',
  secMain: '模型配置',
  secFallbackEmpty: '还没有模型；请先添加模型，否则增强不可用',
  secFallbackCount: '{n} 个模型 · 按顺序尝试',
  cfgReasoningOn: '开',
  cfgReasoningOff: '关',
  // 2026-08-18（用户需求）：模型行操作 hover 提示（思考开关/上移/下移/删除）
  selThinking: '切换这个模型是否先思考再回答',
  rowUp: '上移（优先级更高）',
  rowDown: '下移（优先级更低）',
  rowRemove: '删除该模型',
  // 2026-08-18（用户需求）：开启思考后的耗时提醒（模型配置栏底部红色展示）
  cfgReasoningWarn: '⚠ 开启「思考」会明显变慢，难题再开。',
  cfgTest: '测试能不能连上',
  cfgTesting: '测试中…',
  cfgTestOk: '✓ 能连上 · {ms}ms',
  cfgTestFail: '✗ {msg}',
  cfgMeasureLive: '本次实测：首字 {ttft} · 每秒 {tps} 词元 · 基础模式约 {base} · 轻量模式约 {lite}',
  cfgMeasureLiveOk: '本次实测：能连上',
  cfgMeasureLiveFail: '实测：{msg}',
  cfgMeasureHist: '历史记录：首字 {ttft} · 每秒 {tps} 词元 · 基础模式约 {base} · 轻量模式约 {lite}',
  cfgMeasureHistEmpty: '历史记录：还没有可用数据',
  cfgAddFallback: '添加模型',
  cfgRestoreDefaults: '恢复默认',
  cfgInherited: '已沿用当前在用的模型（含思考等级）',
  // F1（配置卫生）：失效条目提示与清理
  cfgRowInvalid: '当前不可用',
  cfgChainHasInvalid: '有模型已经不可用，建议移除。',
  cfgRemoveInvalid: '移除失效',
  // F3（配置卫生）：新版本配置保护
  cfgNewerVersion: '这份设置由更新版本的插件创建，目前先用默认值运行；你原来的设置没有被改动。',
  // F8（配置卫生）：恢复默认语义
  cfgRestoreNote: '「恢复默认」会把模型链改回官方默认模型，你添加的模型会被替换。',
  // v2.2（§0.2/§6.6）：模式体系文案（MODE_OPTIONS hint 由 cfgModeHint 提供）
  cfgMode: '优化模式',
  cfgMemory: '记忆功能',
  cfgMemoryNote: '开启后，连续的几次优化会互相参考；关闭后既不读取也不记录。发送消息会清空这些记录。',
  cfgModeHintBase: '直发优化，不读取任何上下文，全体系最快最省',
  cfgModeHintLite: '本地规则分析输入要素，缺失项保守提示明确化；仅参考最近 1 轮会话（受资料量预算控制）',
  cfgModeHintStandard: '规则理解后参考工作区文件与会话记录；逐窗口判定会调用模型',
  cfgModeHintSmart: '结合对话进度、工作区文档与代码来润色，最贴近你的项目。',
  // v2.7.0（一键发布）：网络检索 + 工作区检索 + 九章规格生成
  cfgModeHintPublish: '粗略想法 → 检索同类项目 + 工作区参考，一键生成完整开发规格（九章）；多轮补充可逐步细化（上下文预算需 > 0 才启用检索）',
  cfgContextBudget: '参考资料量',
  cfgContextBudget0: '0（不带参考资料）',
  // v3.1.7（用户需求·参数无限制）：下拉框「无限制」选项文案（超时/Token/字符=0；上下文预算=16000 档）
  cfgUnlimited: '无限制',
  cfgParamsModeDefault: '本模式默认：超时 {t} · 回复上限 {k} 词元 · 文字上限 {o} 字',
  // v3.1.8（预算真正生效·每模式独立档位）：说明各模式档位范围与「预算越大注入越多」语义
  cfgContextNote: '上下文预算决定能带多少参考资料：0 表示不带；数值越大，能检索的会话和文档越多（记忆链另有 2400 字上限，与档位无关）。',
  // v2.3（§7.2/§7.3）：模式短标签 + 步骤进度文案 + 记忆开关
  modeShortBase: '基础',
  modeShortLite: '轻量',
  modeShortStandard: '标准',
  modeShortSmart: '专家',
  modeShortPublish: '发布',
  // v3.1.7（用户反馈·设置页模式下拉不跟随语言）：模式全称（设置页「优化模式」下拉选项）
  modeLabelBase: '基础模式',
  modeLabelLite: '轻量模式',
  modeLabelStandard: '标准模式',
  modeLabelSmart: '专家模式',
  modeLabelPublish: '一键发布',
  // v3.0r（细粒度进度反馈）：子步骤详情文案（detailKey → 模板，{current}/{total}/{query} 占位）
  // 2026-08-18（用户需求）：按钮提醒精简——4~6 字，保留进度数字（{current}/{total}），去 query
  stagePrepare: '正在准备',
  stageHistory: '读取会话',
  stageAnalyze: '分析任务',
  stageFiles: '检索文件',
  stageEvents: '检索会话',
  stageContext: '组装上下文',
  stageLlm: '模型调用中',
  stageDetailJudge: '判定 {current}/{total}',
  stageDetailIntent: '判定意向',
  stageDetailDocs: '分析文档',
  stageDetailCode: '检索代码',
  stageDetailPlan: '规划检索',
  stageDetailSearch: '搜索 {current}/{total}',
  stageDetailScan: '扫描工作区',
  stageDetailRetry: '重试 {current}/{total}',
  stageDetailProbe: '连通 {current}/{total}',
  stageDone: '✓',
};

const EN = {
  enhanceButton: 'Optimize',
  enhancing: 'Optimizing',
  // 2026-08-18（用户需求）：llm 阶段显示正在优化的模型序号；重试精简
  enhancingModel: '{n} optimizing',
  result: 'Undo',
  titleIdle: 'Optimize prompt',
  // v2.6.2（继续优化）：已优化过一轮后修改草稿的按钮文字与提示
  btnContinue: 'Continue',
  titleContinue: 'Continue optimizing',
  titleBusy: 'Click to cancel',
  titleResult: 'Click to undo',
  titleTruncated: '⚠ Output hit the length limit and may be incomplete. Click to undo',
  titleCommand: 'Nothing to optimize',
  titleBusyInput: 'Not ready',
  // v2.3.3（§7.10）：空输入时按钮 = 记忆开关（点击切换记忆）
  titleMemoryOn: 'Click to toggle memory',
  titleMemoryOff: 'Click to toggle memory',
  cfgTestLabelPrefix: 'Test #',
  errorPrefix: 'Optimize failed: ',
  dismiss: 'Dismiss',
  cancel: 'Cancel',
  errGUARD: 'Empty input or slash command is not supported',
  errNO_LLM: 'The model service is unavailable',
  // 2026-08-18（用户需求·删内置兜底链）：未配置模型时明确提示
  errNO_MODEL: 'No model configured; add models in settings',
  errUNKNOWN_MODEL: 'Optimize model unavailable (not in the catalog)',
  errNO_ADAPTER: 'No model service is enabled',
  errINVALID_CREDENTIAL: 'Invalid or missing API key',
  errQUOTA: 'Model quota exceeded',
  errCONTEXT_WINDOW_EXCEEDED: 'Input exceeds the context window',
  errEMPTY_RESPONSE: 'Model returned an empty response',
  errOUTPUT_TOO_LONG: 'Optimization exceeds the length limit',
  // P0-e: real reason for max-tokens truncation (was misreported as an empty response)
  errOUTPUT_TRUNCATED: 'Output was cut off at the length limit (raise the reply limit or shorten the draft)',
  // P0-d: degradation visibility — retrieval/judge failures now surface to the user
  degradedPrefix: '⚠ Partial context unavailable: ',
  degradedHint: 'This result was produced with degraded reference/analysis (see the diagnostics log)',
  errTIMEOUT: 'Request timed out, original text restored',
  errABORTED: 'Request cancelled',
  errLLM_FAILED: 'Optimize failed, please retry',
  errNETWORK: 'optimization failed: network unreachable',
  errUNKNOWN: 'Optimize failed',
  errAllModels: 'All models failed to connect; check model config',
  errModelUnreachable: 'Model connection failed (network or config)',
  // 2026-08-18（用户需求）：插件管理板块项目地址跳转链接（版本检测与更新下方）
  pluginsClientPending: 'starting',
  // v2.4.3：version switch confirmation
  // v2.4.3-fix：incomplete package marker
  // v2.4.0（方案 §4）：版本检测与更新卡片
  // v2.7.0：更新未重启提醒
  // v3.3.x (user directive · plugin-side restart removed): one-click update = executor download+verify (staged) → host install → prompt the user to restart DSH manually
  // v2.5.0 (one-click update & restart + environment check)
  // v2.7.0（重启工具可用性检查）
  // v2.7.1（网络预检 + 工具不可达降级）
  // v3.2.1-o (env-check rework): port host mode and current PID (replaces exec-port)


  // v2.9.x (install-without-restart fix): old executor lacks restart:false — block and ask to restart dsh web
  cfgTimeout: 'Timeout',
  cfgMaxTokens: 'Reply limit',
  cfgOutputLimit: 'Output limit',
  cfgTemplateMode: 'Template',
  cfgTemplateText: 'Custom template text',
  // v2.4.7（per-mode）：label 带当前模式名；hint 说明独立与回退语义
  cfgTemplateTextFor: 'custom template text (mode: {mode})',
  // Template system extension (2026-08-18 rev): 2 built-in templates per mode + multiple custom templates
  tplDefault: 'Default template',
  tplIncrement: 'Increment template',
  tplCustom: 'Custom: {name}',
  tplAddCustom: '+ New custom template',
  tplRemoveCustom: 'Delete template',
  tplName: 'Template name',
  tplNamePlaceholder: 'template name (up to 40 characters)',
  tplNote: 'Each mode can use the built-in Default (restate clearly) or Increment (fill in big missing logic), or your own template (up to 4000 characters).',
  cfgSaved: '✓ Saved',
  // v2.7.0：保存校验状态（转圈/失败）
  cfgSaving: 'Saving…',
  cfgSaveFailed: '✗ Save failed, please retry',
  cfgLoadFailed: 'could not load the model list; refresh and try again',
  cfgNoProvider: 'no model service configured',
  cfgHint: 'These settings are saved on this machine (browser storage + the DSH config directory) and apply to this DSH instance only.',
  navModelPlugins: 'Prompt Enhancement',
  // 2026-08-16（方案「设置界面样式与交互对齐官方」）：设置页 section 简介
  secPluginsIntro: 'Models and optimization settings; changes save immediately.',
  tabModels: 'Models',
  tabParams: 'Optimization',
  secMain: 'Model chain',
  secFallbackEmpty: 'no models yet; add one — enhancement is unavailable without a model',
  secFallbackCount: '{n} models, tried in order',
  cfgReasoningOn: 'On',
  cfgReasoningOff: 'Off',
  // 2026-08-18（用户需求）：模型行操作 hover 提示（思考开关/上移/下移/删除）
  selThinking: 'toggle whether this model thinks before answering',
  rowUp: 'Move up (higher priority)',
  rowDown: 'Move down (lower priority)',
  rowRemove: 'Remove this model',
  // 2026-08-18（用户需求）：开启思考后的耗时提醒（模型配置栏底部红色展示）
  cfgReasoningWarn: '⚠ Thinking mode is much slower; use it for hard tasks only.',
  cfgTest: 'test the connection',
  cfgTesting: 'Testing…',
  cfgTestOk: '✓ connected · {ms}ms',
  cfgTestFail: '✗ {msg}',
  cfgMeasureLive: 'measured now: first word {ttft} · {tps} tokens/s · basic about {base} · lite about {lite}',
  cfgMeasureLiveOk: 'measured now: connected',
  cfgMeasureLiveFail: 'Live: {msg}',
  cfgMeasureHist: 'from past runs: first word {ttft} · {tps} tokens/s · basic about {base} · lite about {lite}',
  cfgMeasureHistEmpty: 'from past runs: no data yet',
  cfgAddFallback: 'Add model',
  cfgRestoreDefaults: 'Restore defaults',
  cfgInherited: 'carried over from the model in use (with its thinking level)',
  // F1 (config hygiene): invalid entries
  cfgRowInvalid: 'Unavailable',
  cfgChainHasInvalid: 'some models are no longer available; consider removing them.',
  cfgRemoveInvalid: 'Remove invalid',
  // F3 (config hygiene): newer-version config protection
  cfgNewerVersion: 'These settings come from a newer plugin version; defaults are used for now and your settings are untouched.',
  // F8 (config hygiene): restore-defaults semantics
  cfgRestoreNote: '"Restore defaults" puts back the official default models and replaces the ones you added.',
  // v2.0.0（C3）：上下文配置文案
  cfgMode: 'optimization mode',
  cfgMemory: 'Memory',
  cfgMemoryNote: 'When on, consecutive optimizations build on each other; when off, nothing is read or recorded. Sending a message clears it.',
  cfgModeHintBase: 'Direct optimization, no context, fastest',
  cfgModeHintLite: 'Local rule analysis of the input; missing elements are clarified conservatively; only the latest conversation round (within the reference budget)',
  cfgModeHintStandard: 'Rule-based understanding, then reference workspace files and the conversation; each window is judged by the model.',
  cfgModeHintSmart: 'Uses the conversation, workspace docs and code to polish, closest to your project.',
  // v2.7.0（一键发布）：网络检索 + 工作区检索 + 九章规格生成
  cfgModeHintPublish: 'Rough idea → web-search similar projects + workspace refs, generate a full 9-chapter dev spec in one click; refine iteratively (context budget must be > 0 for retrieval)',
  cfgContextBudget: 'reference amount',
  cfgContextBudget0: '0 (no reference)',
  cfgUnlimited: 'Unlimited',
  cfgParamsModeDefault: 'mode defaults: timeout {t} · reply limit {k} tokens · text limit {o} chars',
  // v3.1.8（预算真正生效·每模式独立档位）：说明各模式档位范围与「预算越大注入越多」语义
  cfgContextNote: 'Context budget sets how much reference is attached: 0 = none; higher = more sessions and files searched (the memory chain has its own 2400-character cap, independent of the level).',
  // v2.3（§7.2/§7.3）：模式短标签 + 步骤进度文案 + 记忆开关
  modeShortBase: 'Basic',
  modeShortLite: 'Lite',
  modeShortStandard: 'Standard',
  modeShortSmart: 'Expert',
  modeShortPublish: 'Publish',
  // v3.1.7（用户反馈·设置页模式下拉不跟随语言）：模式全称（设置页「优化模式」下拉选项）
  modeLabelBase: 'Basic mode',
  modeLabelLite: 'Lite mode',
  modeLabelStandard: 'Standard mode',
  modeLabelSmart: 'Expert mode',
  modeLabelPublish: 'Publish',
  stagePrepare: 'Preparing',
  stageHistory: 'Reading',
  stageAnalyze: 'Analyzing',
  stageFiles: 'Searching',
  stageEvents: 'Searching',
  stageContext: 'Assembling',
  stageLlm: 'Optimizing',
  // v3.0r（fine-grained progress）：detailKey templates ({current}/{total}/{query})
  // 2026-08-18（用户需求）：按钮提醒精简——短词，保留进度数字，去 query
  stageDetailJudge: 'Judge {current}/{total}',
  stageDetailIntent: 'Intent',
  stageDetailDocs: 'Docs',
  stageDetailCode: 'Code',
  stageDetailPlan: 'Planning',
  stageDetailSearch: 'Search {current}/{total}',
  stageDetailScan: 'Scanning',
  stageDetailRetry: 'Retry {current}/{total}',
  stageDetailProbe: 'Probe {current}/{total}',
  stageDone: '✓',
};

module.exports = { ZH, EN };
