# Feature Specification: spec-guard MVP

**Version**: v0.1.0
**Status**: Draft

## 1. 目标与边界

- **核心目标**：检测 Git 代码变更与对应 Spec 文档之间的语义漂移（Spec Drift），并生成最小化的 Spec 更新补丁供人工确认。
- **MVP 非目标**：不做全仓库静态分析、不自动修改业务代码、不静默覆盖 Spec 文件。

## 2. 核心数据模型

- 配置文件：`.specguard.yaml`
  - `version`: `"1"`
  - `llm`: `{ provider: "openai-compatible", model, baseUrl?, apiKeyEnv }`（默认 `SPEC_GUARD_API_KEY`）
  - `mappings`: `{ code: glob, spec: path }[]`
  - `ignore`: `string[]`（默认忽略 `node_modules`、`dist`、lockfile、测试文件）
  - `failOn`: `"BREAKING" | "MINOR"`（默认 `"BREAKING"`）
- 漂移等级：`DriftSeverity = "ALIGNED" | "MINOR" | "BREAKING"`
- 单条漂移记录：`DriftItem { id, specPath, codeFiles, severity, summary, specQuote, codeEvidence, suggestedPatch? }`
- 逆向同步补丁：`SpecPatch { specPath, searchBlock, replaceBlock, rationale }`
- 检测汇总报告：`CheckReport { timestamp, diffTarget, scannedFiles, matchedSpecs, drifts, hasBlockingDrift }`

## 3. CLI 命令规范

| 命令 | 说明 | 关键参数 | 退出码 |
| :--- | :--- | :--- | :--- |
| `spec-guard init` | 在项目根目录生成默认 `.specguard.yaml` | `--hook` 自动写入 `.git/hooks/pre-commit`；`--force` 覆盖已有配置 | `0` 成功 / `2` 异常 |
| `spec-guard check` | 扫描代码变更并输出漂移报告 | `--staged`（默认）、`--base <ref>`、`--json`、`--strict`（将 MINOR 也视为阻断）、`--context-only`（纯本地输出 Spec + Diff + 判定准则上下文包，不调 LLM） | `0` 无阻断漂移 / `1` 存在阻断漂移 / `2` 配置或调用错误 |
| `spec-guard sync` | 生成 Spec 补丁并交互式应用 | `--staged` / `--base <ref>` / `--yes`（跳过确认直接应用） | `0` 完成 / `2` 异常 |

### 映射优先级规则

1. **文件内显式注解**：扫描变更文件前 20 行中的 `@spec: <path>`（支持多条）。
2. **配置文件规则**：按 `.specguard.yaml` 中 `mappings` 的 glob 顺序匹配。
3. **未命中处理**：记录为 `unmapped`（`--verbose` 模式下提示），不触发 LLM 调用。

## 4. Prompt 判定标准

- **`ALIGNED`（无漂移）**：变量/私有函数重命名、格式化、注释增删、不改变外部行为的重构、修复违背 Spec 的 Bug。
- **`MINOR`（轻微漂移）**：新增非核心配置项、日志字段、文案调整、补充 Spec 未提及的局部边缘情况处理。
- **`BREAKING`（破坏性漂移）**：函数签名/API/数据结构/CLI 参数或退出码变化、核心业务规则/状态机/权限/阈值修改、删除 Spec 要求的功能或新增未定义的核心能力。

### 逆向补丁生成约束

- 严格 JSON 输出。
- `searchBlock` 必须是 Spec 原文中逐字连续存在的 3~15 行上下文。
- `replaceBlock` 沿用原 Spec Markdown 结构、列表风格与术语，不重写未受影响段落。
