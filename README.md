# spec-guard

Spec 漂移检测与逆向同步 CLI 工具，补齐 [`sdd-workflow-kit`](https://github.com/ErweimaETH/sdd-workflow-kit) 的“执行后校验”闭环。

## 工作流闭环

```text
Spec 定义 (sdd-workflow-kit) → AI 编码 → 漂移检测与逆向同步 (spec-guard)
```

## 快速开始

```bash
npm install
npm run build
npm test
## 在本项目下执行连接测试
npm link
## 进入目标项目根目录，生成 .specguard.yaml 并可选挂载 pre-commit 钩子
spec-guard init --hook
```

## 命令说明

| 命令 | 说明 | 关键参数 | 退出码 |
| :--- | :--- | :--- | :--- |
| `spec-guard init` | 生成 `.specguard.yaml` | `--hook` 安装 `.git/hooks/pre-commit`；`--force` 覆盖已有配置 | `0` 成功 / `2` 异常 |
| `spec-guard check` | 扫描代码变更与 Spec 漂移 | `--staged`（默认）、`--base <ref>`、`--json`、`--strict`、`--context-only`（纯本地打包上下文，不调 LLM）、`--verbose` | `0` 无阻断 / `1` 阻断 / `2` 异常 |
| `spec-guard sync` | 生成最小 Search/Replace 补丁并确认写回 | `--staged`、`--base <ref>`、`--yes` | `0` 完成 / `2` 异常 |

## 配置示例（`.specguard.yaml`）

```yaml
version: "1"
llm:
  provider: openai-compatible
  model: gpt-4o-mini
  # baseUrl: https://api.openai.com/v1
  apiKeyEnv: SPEC_GUARD_API_KEY
mappings:
  - code: "src/**/*.ts"
    spec: "specs/spec-guard-mvp.md"
ignore:
  - "**/node_modules/**"
  - "**/dist/**"
  - "**/*.lock"
  - "tests/**"
failOn: BREAKING
```

## 环境变量

设置 `SPEC_GUARD_API_KEY`（或在 `.specguard.yaml` 的 `llm.apiKeyEnv` 中指定其他环境变量名），支持任意 OpenAI 兼容端点（`llm.baseUrl`）。

## 映射优先级

1. 变更文件前 20 行中的显式注解：`@spec: specs/xxx.md`（支持多条）。
2. `.specguard.yaml` 中的 `mappings` glob 顺序规则。
3. 未命中文件记录为 `unmapped`（`--verbose` 可见），不会触发 LLM 调用。
