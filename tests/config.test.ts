import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validateConfig } from "../src/core/config.js";
import { extractJsonObject } from "../src/llm/client.js";

describe("config & llm helpers", () => {
  it("validates a minimal config with defaults", () => {
    const cfg = validateConfig({
      version: "1",
      mappings: [{ code: "src/**/*.ts", spec: "specs/app.md" }],
    });
    assert.equal(cfg.llm.provider, "openai-compatible");
    assert.equal(cfg.llm.apiKeyEnv, "SPEC_GUARD_API_KEY");
    assert.equal(cfg.failOn, "BREAKING");
  });

  it("rejects invalid failOn values", () => {
    assert.throws(() => validateConfig({ version: "1", failOn: "INFO" }), /failOn/);
  });

  it("extracts JSON from fenced markdown response", () => {
    const raw = "```json\n{\"drifts\": []}\n```";
    assert.equal(extractJsonObject(raw), '{"drifts": []}');
  });
});
