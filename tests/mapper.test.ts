import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { parseSpecAnnotations, mapFilesToSpecs } from "../src/core/mapper.js";

describe("mapper", () => {
  it("parses single and multiple @spec annotations within first 20 lines", () => {
    const content = [
      "// @spec: specs/auth.md",
      "/* @spec: specs/session.md, */",
      "export const ok = true;",
    ].join("\n");
    assert.deepEqual(parseSpecAnnotations(content, 20), ["specs/auth.md", "specs/session.md"]);
  });

  it("ignores @spec annotations after line 20", () => {
    const lines = Array.from({ length: 22 }, (_, i) => `// line ${i + 1}`);
    lines.push("// @spec: specs/late.md");
    assert.deepEqual(parseSpecAnnotations(lines.join("\n"), 20), []);
  });

  it("prefers @spec annotation over config glob mappings and tracks unmapped files", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "sg-mapper-"));
    try {
      await mkdir(path.join(tmp, "src", "auth"), { recursive: true });
      await writeFile(
        path.join(tmp, "src", "auth", "token.ts"),
        "// @spec: specs/custom-token.md\nexport const ttl = 7;\n",
        "utf-8",
      );
      await writeFile(path.join(tmp, "src", "auth", "login.ts"), "export const login = true;\n", "utf-8");

      const result = await mapFilesToSpecs(
        ["src/auth/token.ts", "src/auth/login.ts", "README.md"],
        [{ code: "src/auth/**", spec: "specs/auth.md" }],
        tmp,
      );

      assert.deepEqual(result.bySpec.get("specs/custom-token.md"), ["src/auth/token.ts"]);
      assert.deepEqual(result.bySpec.get("specs/auth.md"), ["src/auth/login.ts"]);
      assert.deepEqual(result.unmapped, ["README.md"]);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});
