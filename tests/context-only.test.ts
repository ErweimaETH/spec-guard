import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import os from "node:os";
import { buildDriftContextPack } from "../src/core/analyzer.js";
import { runCheck } from "../src/commands/check.js";
import type { SpecGuardConfig } from "../src/types/index.js";

const execFileAsync = promisify(execFile);

async function git(cwd: string, ...args: string[]): Promise<void> {
  await execFileAsync("git", args, { cwd, windowsHide: true });
}

describe("context-only mode", () => {
  it("builds a local context pack with spec content, diff, and grading criteria", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "sg-ctx-"));
    try {
      await mkdir(path.join(tmp, "specs"), { recursive: true });
      await writeFile(path.join(tmp, "specs", "auth.md"), "# Auth\n- TTL: 24h\n", "utf-8");

      const config: SpecGuardConfig = {
        version: "1",
        llm: { provider: "openai-compatible", model: "mock", apiKeyEnv: "UNSET_KEY" },
        mappings: [{ code: "src/**/*.ts", spec: "specs/auth.md" }],
        ignore: [],
        failOn: "BREAKING",
      };

      const pack = await buildDriftContextPack({
        cwd: tmp,
        config,
        diffs: [
          { path: "src/token.ts", diff: "+export const ttl = '7d';", additions: 1, deletions: 1 },
          { path: "README.md", diff: "+hello", additions: 1, deletions: 0 },
        ],
        diffTarget: "staged",
      });

      assert.deepEqual(pack.matchedSpecs, ["specs/auth.md"]);
      assert.deepEqual(pack.unmappedFiles, ["README.md"]);
      assert.equal(pack.pairs.length, 1);
      assert.equal(pack.pairs[0].exists, true);
      assert.match(pack.pairs[0].specContent, /TTL: 24h/);
      assert.match(pack.criteria, /ALIGNED/);
      assert.match(pack.criteria, /MINOR/);
      assert.match(pack.criteria, /BREAKING/);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("runCheck with contextOnly=true succeeds without SPEC_GUARD_API_KEY", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "sg-ctx-cli-"));
    const prevKey = process.env.SPEC_GUARD_API_KEY;
    const prevLog = console.log;
    let captured = "";
    try {
      delete process.env.SPEC_GUARD_API_KEY;
      await git(tmp, "init");
      await git(tmp, "config", "user.email", "test@example.com");
      await git(tmp, "config", "user.name", "Test");

      await mkdir(path.join(tmp, "specs"), { recursive: true });
      await mkdir(path.join(tmp, "src"), { recursive: true });
      await writeFile(
        path.join(tmp, ".specguard.yaml"),
        'version: "1"\nmappings:\n  - code: "src/**/*.ts"\n    spec: "specs/auth.md"\n',
        "utf-8",
      );
      await writeFile(path.join(tmp, "specs", "auth.md"), "# Auth\n- TTL: 24h\n", "utf-8");
      await writeFile(path.join(tmp, "src", "token.ts"), "export const ttl = '24h';\n", "utf-8");
      await git(tmp, "add", "-A");
      await git(tmp, "commit", "-m", "init");

      await writeFile(path.join(tmp, "src", "token.ts"), "export const ttl = '7d';\n", "utf-8");
      await git(tmp, "add", "src/token.ts");

      console.log = (msg?: unknown) => {
        captured += String(msg ?? "") + "\n";
      };
      const code = await runCheck({ cwd: tmp, staged: true, json: true, contextOnly: true });
      assert.equal(code, 0);
      const parsed = JSON.parse(captured);
      assert.equal(parsed.scannedFiles, 1);
      assert.deepEqual(parsed.matchedSpecs, ["specs/auth.md"]);
      assert.match(parsed.pairs[0].diffs[0].diff, /7d/);
    } finally {
      console.log = prevLog;
      if (prevKey !== undefined) process.env.SPEC_GUARD_API_KEY = prevKey;
      await rm(tmp, { recursive: true, force: true });
    }
  });
});
