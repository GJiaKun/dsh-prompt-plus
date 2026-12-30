# dsh-prompt-plus

English | [简体中文](README.md)

[![npm](https://img.shields.io/npm/v/dsh-prompt-plus)](https://www.npmjs.com/package/dsh-prompt-plus) [![CI](https://github.com/GJiaKun/dsh-prompt-plus/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/GJiaKun/dsh-prompt-plus/actions/workflows/ci.yml) [![License](https://img.shields.io/npm/l/dsh-prompt-plus)](LICENSE)

A [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness) plugin: click ✨ to rewrite the draft in the composer into a clearer, more actionable prompt. You can undo the result.

> Modified from [Fishsb/dsh-voice-prompt-enhancer](https://github.com/Fishsb/dsh-voice-prompt-enhancer) v3.5.2: all voice features were removed, much of the enhancement logic was reworked, and it was adapted to DSH 0.4. For voice input, use the upstream plugin. See the [changelog](CHANGELOG.md) (Chinese) for the differences.

## Install

Requires DSH **0.4.0-alpha.3 or later**, with `pnpm` in PATH.

```sh
dsh plugin --profile web add dsh-prompt-plus
```

To install the latest commit from the repository instead, use `github:GJiaKun/dsh-prompt-plus` as the package name.

Restart DSH and refresh the page. The ✨ button appears in the composer toolbar. To update or remove:

```sh
dsh plugin --profile web update dsh-prompt-plus
dsh plugin --profile web remove dsh-prompt-plus
```

Do not enable it together with the upstream plugin, or you will see two ✨ buttons. When you switch from upstream, your settings are copied on first use and the original file is left untouched.

## Usage

1. Open Settings → "Prompt Enhancement" and make sure the model chain has at least one working model. Models come from the services already configured in DSH.
2. Write a draft and click ✨. You can keep typing or cancel while it runs.
3. Undo to restore your original draft.

| Mode | What it refers to |
|---|---|
| Basic | The draft only |
| Lite | The last round of conversation |
| Standard | Relevant parts of the last 10 rounds |
| Expert | Relevant parts of the last 3 rounds, plus project docs and code |
| One-click Publish | Conversation, project files and web search; expands an idea into a full development spec |

Other settings:

- **Model chain**: models are tried in order, moving on when one is unavailable. Each can be tested.
- **Memory**: rounds of optimization before sending build on each other; cleared on send. Off by default.
- **Templates and parameters**: a custom template per mode, plus reference length, timeout and reply length.

The interface follows the DSH language (Chinese or English).

## Privacy

- The plugin collects and reports nothing. Settings stay in `$DSH_HOME` on your machine and in your browser.
- Your draft is sent to **the model service you chose in the model chain**. Except in Basic mode, excerpts of the current conversation may be included. Expert and One-click Publish also include excerpts of project files.
- One-click Publish uses DSH web search, with search terms taken from your draft.
- Common sensitive files (`.env`, keys, credentials) and hidden directories are skipped. This is based on file names and cannot catch everything. Use Basic mode for confidential projects.

## Known limitations

- After enhancement, @ references in the draft become plain `@full/path` text. The path is kept, but it is no longer a tag.
- A draft written only in Chinese will not match English code without Chinese comments, so no code is included.
- Memory has no effect in Basic mode.

## Development

Requires Node.js 22 or later. No runtime dependencies.

```sh
npm run build   # generates plugin-host.js and lib/client.cjs from src/; commit both
npm test
npm run gate -- --accept-unjudged=arch-claims,cards
```

| Path | Contents |
|---|---|
| `src/host/` | Server side: finding references, calling models, cleaning output |
| `src/client/` | Interface: button and settings page |
| `prompts/` | Prompts; run `node scripts/sync-prompts.mjs` after editing, then build |
| `lib/` | Entry point, HTTP interface and settings storage |

To release: bump the version in `package.json` and `package-lock.json`, update the changelog, rebuild, commit and push to `master`, then push a `v<version>` tag. It is published to npm once the tests pass.

See the [compatibility notes](docs/compatibility-matrix.md) (Chinese) for interfaces, settings and version limits. Issues and pull requests are welcome; please include tests for behavior changes.

## License

[Apache-2.0](LICENSE). Copyright notices for the upstream and modified parts are in [NOTICE](NOTICE). This project is not affiliated with the upstream author, DeepSeek, or DSH Plus (`@dsh-plus/*`).
