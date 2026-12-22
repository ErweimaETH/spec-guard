import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import YAML from "yaml";
import type { SpecGuardConfig } from "../types/index.js";

export const CONFIG_FILENAME = ".specguard.yaml";

export const DEFAULT_IGNORE = [
  "**/node_modules/**",
  "**/dist/**",
  "**/dist-tests/**",
  "**/*.lock",
  "**/package-lock.json",
  "**/pnpm-lock.yaml",
  "**/yarn.lock",
  "tests/**",
  "**/*.test.ts",
  "**/*.spec.ts",
];

export const DEFAULT_CONFIG_YAML = `version: "1"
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
  - "**/package-lock.json"
  - "tests/**"
  - "**/*.test.ts"
  - "**/*.spec.ts"
failOn: BREAKING
`;

export function validateConfig(raw: unknown): SpecGuardConfig {
  if (!raw || typeof raw !== "object") {
    throw new Error("Config must be a YAML object.");
  }
  const obj = raw as Record<string, unknown>;
  const version = String(obj.version ?? "1");
  if (version !== "1") {
    throw new Error(`Unsupported config version "${version}". Expected "1".`);
  }

  const llmRaw = (obj.llm ?? {}) as Record<string, unknown>;
  const provider = String(llmRaw.provider ?? "openai-compatible");
  if (provider !== "openai-compatible") {
    throw new Error(`Unsupported LLM provider "${provider}". Expected "openai-compatible".`);
  }
  const model = typeof llmRaw.model === "string" && llmRaw.model.trim() ? llmRaw.model.trim() : "gpt-4o-mini";
  const baseUrl =
    typeof llmRaw.baseUrl === "string" && llmRaw.baseUrl.trim() ? llmRaw.baseUrl.trim() : undefined;
  const apiKeyEnv =
    typeof llmRaw.apiKeyEnv === "string" && llmRaw.apiKeyEnv.trim()
      ? llmRaw.apiKeyEnv.trim()
      : "SPEC_GUARD_API_KEY";

  const mappingsRaw = Array.isArray(obj.mappings) ? obj.mappings : [];
  const mappings = mappingsRaw.map((entry, idx) => {
    if (!entry || typeof entry !== "object") {
      throw new Error(`mappings[${idx}] must be an object with "code" and "spec".`);
    }
    const e = entry as Record<string, unknown>;
    if (typeof e.code !== "string" || !e.code.trim() || typeof e.spec !== "string" || !e.spec.trim()) {
      throw new Error(`mappings[${idx}] requires non-empty string fields "code" and "spec".`);
    }
    return { code: e.code.trim(), spec: e.spec.trim() };
  });

  const ignore = Array.isArray(obj.ignore)
    ? obj.ignore.filter((x): x is string => typeof x === "string" && x.trim().length > 0)
    : [...DEFAULT_IGNORE];

  const failOnRaw = String(obj.failOn ?? "BREAKING").toUpperCase();
  if (failOnRaw !== "BREAKING" && failOnRaw !== "MINOR") {
    throw new Error(`Invalid failOn value "${failOnRaw}". Expected "BREAKING" or "MINOR".`);
  }

  return {
    version: "1",
    llm: {
      provider: "openai-compatible",
      model,
      ...(baseUrl ? { baseUrl } : {}),
      apiKeyEnv,
    },
    mappings,
    ignore,
    failOn: failOnRaw,
  };
}

export async function loadConfig(cwd: string = process.cwd(), configPath?: string): Promise<SpecGuardConfig> {
  const resolved = configPath ? path.resolve(cwd, configPath) : path.join(cwd, CONFIG_FILENAME);
  if (!existsSync(resolved)) {
    throw new Error(`Config file not found: ${resolved}. Run "spec-guard init" first.`);
  }
  const text = await readFile(resolved, "utf-8");
  const parsed = YAML.parse(text);
  return validateConfig(parsed);
}
