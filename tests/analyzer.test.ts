import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { analyzeDrifts, isBlockingSeverity } from "../src/core/analyzer.js";
import type { SpecGuardConfig } from "../src/types/index.js";

describe("analyzer", () => {
  it("evaluates blocking severity based on failOn", () => {
    assert.equal(isBlockingSeverity("ALIGNED", "BREAKING"), false);
    assert.equal(isBlockingSeverity("MINOR", "BREAKING"), false);
    assert.equal(isBlockingSeverity("MINOR", "MINOR"), true);
    assert.equal(isBlockingSeverity("BREAKING", "BREAKING"), true);
  });

  it("builds CheckReport with mocked LLM response and patch", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "sg-analyzer-"));
    try {
      await mkdir(path.join(tmp, "specs"), { recursive: true });
      await mkdir(path.join(tmp, "src"), { recursive: true });
      await writeFile(path.join(tmp, "specs", "auth.md"), "# Auth\n- Token TTL: 24h\n", "utf-8");
      await writeFile(path.join(tmp, "src", "token.ts"), "export const ttl = '7d';\n", "utf-8");

      const config: SpecGuardConfig = {
        version: "1",
        llm: { provider: "openai-compatible", model: "mock", apiKeyEnv: "MOCK_KEY" },
        mappings: [{ code: "src/**/*.ts", spec: "specs/auth.md" }],
        ignore: [],
        failOn: "BREAKING",
      };

      const mockCaller = async <T>() =>
        ({
          drifts: [
            {
              id: "d1",
              severity: "BREAKING",
              summary: "Token TTL changed from 24h to 7d",
              specQuote: "- Token TTL: 24h",
              codeEvidence: "ttl = '7d'",
              suggestedPatch: {
                searchBlock: "- Token TTL: 24h",
                replaceBlock: "- Token TTL: 7d",
                rationale: "Align TTL with code",
              },
            },
          ],
        }) as T;

      const report = await analyzeDrifts({
        cwd: tmp,
        config,
        diffs: [{ path: "src/token.ts", diff: "+export const ttl = '7d';", additions: 1, deletions: 1 }],
        diffTarget: "staged",
        withPatch: true,
        llmCaller: mockCaller as never,
      });

      assert.equal(report.hasBlockingDrift, true);
      assert.equal(report.matchedSpecs.length, 1);
      assert.equal(report.drifts[0].suggestedPatch?.replaceBlock, "- Token TTL: 7d");
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});
