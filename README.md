# dsh-prompt-plus

[English](README.en.md) | 简体中文

[![npm](https://img.shields.io/npm/v/dsh-prompt-plus)](https://www.npmjs.com/package/dsh-prompt-plus) [![CI](https://github.com/GJiaKun/dsh-prompt-plus/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/GJiaKun/dsh-prompt-plus/actions/workflows/ci.yml) [![License](https://img.shields.io/npm/l/dsh-prompt-plus)](LICENSE)

[DeepSeek Harness（DSH）](https://github.com/deepseek-ai/deepseek-harness)插件：点一下 ✨，把输入框里的草稿改写成更清楚、可执行的提示词。不满意可以撤销。

> 本项目由 [Fishsb/dsh-voice-prompt-enhancer](https://github.com/Fishsb/dsh-voice-prompt-enhancer) v3.5.2 修改而来：去掉了全部语音功能，重做了提示词增强的多处逻辑，并适配 DSH 0.4。需要语音输入请使用上游版本。主要差异见[更新记录](CHANGELOG.md)。

## 安装

需要 DSH **0.4.0-alpha.3 或更高版本**，并且 `pnpm` 在 PATH 中。

```sh
dsh plugin --profile web add dsh-prompt-plus
```

也可以把包名换成 `github:GJiaKun/dsh-prompt-plus`，直接安装仓库里的最新提交。

重启 DSH 并刷新页面，输入框工具行出现 ✨ 就是装好了。更新和卸载：

```sh
dsh plugin --profile web update dsh-prompt-plus
dsh plugin --profile web remove dsh-prompt-plus
```

不要与上游插件同时启用，否则会出现两个 ✨ 按钮。从上游换过来时，首次使用会复制原有设置，不改动原文件。

## 使用

1. 打开“设置 → 提示词增强”，确认模型链里至少有一个可用的模型。模型来自你在 DSH 里已经配置的服务。
2. 在输入框写草稿，点 ✨。等待时可以继续写，也可以取消。
3. 需要的话点“撤销优化”，恢复原来的草稿。

| 模式 | 改写时参考的内容 |
|---|---|
| 基础 | 只看草稿 |
| 轻量 | 最近 1 轮对话 |
| 标准 | 最近 10 轮里相关的对话 |
| 专家 | 最近 3 轮里相关的对话，加上项目文档和代码 |
| 一键发布 | 对话、项目文件和网络搜索，把想法扩写成完整的开发规格 |

其他设置：

- **模型链**：按顺序尝试多个模型，前一个不可用时换下一个；可以逐个测试连通性。
- **记忆**：发送前的多轮优化会互相参考，发送后清空。默认关闭。
- **模板与参数**：每种模式可用自己的模板；可调参考内容的长度、超时和回复长度。

界面跟随 DSH 的语言，支持中文和英文。

## 隐私

- 插件不收集、不上报数据。设置保存在本机的 `$DSH_HOME` 目录和浏览器里。
- 草稿会发给**你在模型链里选的模型服务**。除基础模式外，还可能带上当前会话的片段；专家和一键发布模式还会带上项目文件的片段。
- 一键发布模式会用 DSH 的网络搜索，搜索词来自你的草稿。
- 读取项目文件时会跳过 `.env`、密钥、凭据等常见敏感文件和隐藏目录，但这只是按文件名判断，不能保证拦住所有敏感内容。项目涉密时请用基础模式。

## 已知限制

- 草稿里的 @ 引用在增强后会变成 `@完整路径` 文字，路径不丢，但不再是标签。
- 纯中文草稿搜不到没有中文注释的英文代码，这时不会带上代码参考。
- 记忆在基础模式下不起作用。

## 开发

需要 Node.js 22 或更高版本，没有运行时依赖。

```sh
npm run build   # 由 src/ 生成 plugin-host.js 和 lib/client.cjs，两个文件都要提交
npm test
npm run gate -- --accept-unjudged=arch-claims,cards
```

| 位置 | 内容 |
|---|---|
| `src/host/` | 服务端：检索参考、调用模型、清理输出 |
| `src/client/` | 界面：按钮和设置页 |
| `prompts/` | 提示词；修改后先运行 `node scripts/sync-prompts.mjs`，再构建 |
| `lib/` | 插件入口、接口和设置读写 |

发布新版本：更新 `package.json`、`package-lock.json` 里的版本号和更新记录，重新构建并提交，推送到 `master`，再推送 `v版本号` 标签。测试通过后会自动发布到 npm。

接口、配置项和版本边界见[兼容性说明](docs/compatibility-matrix.md)。欢迎提 Issue 和 PR；改动行为时请附上测试。

## 许可证

[Apache-2.0](LICENSE)。上游与修改部分的版权声明见 [NOTICE](NOTICE)。本项目与上游作者、DeepSeek 以及 DSH Plus（`@dsh-plus/*`）没有隶属关系。
