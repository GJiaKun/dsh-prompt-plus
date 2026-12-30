# 兼容性说明

## 1. 安装方式

用 DSH 自带的插件管理安装和更新（`dsh plugin add` / `update`），更新后重启 DSH。插件自己不下载、不安装任何东西。

DSH 按模块文件的 inode、大小和修改时间判断是否重载。同一版本号覆盖安装、且 `lib/index.cjs` 没有变化时，插件管理器会显示已生效，但进程里仍是旧代码，所以需要重启。

## 2. 接口

### host RPC（`/dsh-prompt-plus/rpc`）

| 方法 | 方向 | 说明 | 权限 |
|---|---|---|---|
| `enhance` | client → host | 执行增强 | 用户触发 |
| `enhance/progress` | client → host | 增强进度 | 只读 |
| `cancel` | client → host | 取消增强 | 用户触发 |
| `models/list` | client → host | 模型列表 | 只读 |
| `models/current` | client → host | 当前模型 | 只读 |
| `models/resolve` | client → host | 解析模型 | 只读 |
| `models/test` | client → host | 连通性测试 | 用户触发 |
| `models/stats` | client → host | 模型实测统计（扫会话投影聚合 TTFT / tokens-per-second，附 base/lite 预估秒数） | 只读 |
| `models/autochain` | client → host | 自适应链 | 只读 |
| `template/default` | client → host | 默认模板 | 只读 |
| `logs/last` | client → host | 诊断日志 | 只读 |
| `config/get` | client → host | 读取磁盘配置（$DSH_HOME/dsh-prompt-plus.config.json；DSH Desktop 动态端口配置恢复） | 只读 |
| `config/set` | client → host | 写入磁盘配置（原子写 tmp+rename，≤1MB） | 用户触发 |

> ⚠ **历史**（**已退役，不再注册**）：上游的 `voice/status`、`voice/correct` 随语音功能移除。

`enhance` 等 11 个方法由 `plugin-host.js` 注册，`config/*` 由 `lib/rpc-config.cjs` 注册。`node scripts/rpc-manifest.mjs --check` 会核对本表与代码是否一致。

以下方法没有参数校验。新增方法要么在 `lib/rpc-schema.cjs` 里写校验，要么登记在这里：

| 方法 | 桶 | 理由 |
|---|---|---|
| `cancel` | **A** 无参/只读 | 只读：取消信号（无匹配时静默成功） |
| `enhance/progress` | **A** 无参/只读 | 只读：查询优化进度（不存在的 seq 返回空） |
| `logs/last` | **A** 无参/只读 | 无参只读：返回日志环 |
| `models/autochain` | **A** 无参/只读 | 入参仅 noCache 布尔，宽松语义即契约 |
| `models/current` | **A** 无参/只读 | 无参只读：读当前选择的模型 |
| `models/list` | **A** 无参/只读 | 无参只读：列举 provider 与模型 |
| `models/stats` | **A** 只读 | 入参 provider/model **必填**（缺失返回 `BAD_ARGS`）；`inputChars` 可选展示用；无副作用 |
| `template/default` | **A** 无参/只读 | 无参只读：返回内置模板目录 |
| `models/resolve` | **B** 有参·保持宽松 | 有参（provider/model）保持宽松：非法值由下游 resolveModelInfo 兜底，收紧急属 BREAKING |

## 3. 配置项

保存在 `$DSH_HOME/dsh-prompt-plus.config.json`，浏览器的 localStorage（`dsh.enhance.config.v2`）里有一份缓存。

| key | 类型 | 默认 | 说明 |
|---|---|---|---|
| `mode` | string | `base` | 优化模式 |
| `memory` | boolean | `false` | 记忆开关 |
| `context.budgetChars` | number | `4000` | 上下文预算 |
| `context.mode` | string | `smart` | 检索模式 |
| `context.workspace` | object | `{maxFiles:3,depth:2}` | 工作区检索面 |
| `params.timeoutMs` | number | `30000` | 超时；**0 = 无限制** |
| `params.maxTokens` | number | `2000` | token 上限；**0 = provider 默认** |
| `params.outputLimit` | number | `8000` | 输出上限；**0 = 不截断** |
| `template.touched` | array | `[]` | 用户手动改过的模式键 |
| `template.mode` | string | `builtin` | 模板模式（兼容保留；新 UI 以每模式 `pick` 为准） |
| `template.texts` | object | 内置 | 每模式模板（兼容保留；有 `pick` 时不再参与解析） |
| `template.pick` | object | 各模式 `default` | 每模式选中模板键：`default`（默认模板）/ `increment`（增量模板）/ `custom:<index>`（自定义列表条目）；非法/越界回退 `default`。旧内置键 `supplement` / `dev` 读取时迁为 `increment` |
| `template.custom` | object | 各模式 `[]` | 每模式自定义模板列表 `[{name, text}]`：≤10 条/模式，`text` ≤4000，`name` ≤40 |
| `fallback` | array | 内置 | 模型链 |
| `customModels` | array | `[]` | 自定义模型 |
| `order` | array | 内置 | 模型顺序 |

- 写入时只覆盖提交的顶层键，不认识的键（例如上游的 `voice`）原样保留。
- 首次使用时，如果没有本插件的配置文件，会复制旧名插件的配置文件，原文件不改动。

## 4. 版本要求

| 依赖 | 要求 | 不满足时 |
|---|---|---|
| DSH | `>=0.4.0-alpha.3`，已在 0.4.0-rc.1 上实测 | DSH 拒绝加载插件 |
| `@deepseek-ai/dsh-client-locale` | `>=0.1.0-rc.6`，由 DSH 自带 | DSH 拒绝加载插件，✨ 和设置页都不出现 |

DSH 0.4 起计时器服务名为 `std:timer`，更早的版本没有这个名字，所以不支持。

`package.json` 里 `peerDependencies` 的包名必须与 `dsh.client.inject` 一致，修改时两处一起改。

## 5. 修改时要守住的约定

1. `plugin-host.js` 和 `lib/client.cjs` 是构建产物，保持单文件，并随源码一起提交。
2. 不随意改接口的方法名。
3. 改配置格式时要能读旧格式，不能静默丢掉用户的设置。
4. 不增加从任意网址或本地路径安装、执行代码的功能。
