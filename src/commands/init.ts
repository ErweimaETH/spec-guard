import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { CONFIG_FILENAME, DEFAULT_CONFIG_YAML } from "../core/config.js";

const HOOK_MARKER = "# spec-guard pre-commit hook";
const HOOK_SNIPPET = `${HOOK_MARKER}
if command -v spec-guard >/dev/null 2>&1; then
  spec-guard check --staged
elif [ -f "./dist/index.js" ]; then
  node ./dist/index.js check --staged
fi
`;

export interface InitOptions {
  cwd?: string;
  hook?: boolean;
  force?: boolean;
}

export async function runInit(options: InitOptions = {}): Promise<number> {
  const cwd = options.cwd ?? process.cwd();
  const configPath = path.join(cwd, CONFIG_FILENAME);

  try {
    if (existsSync(configPath) && !options.force) {
      console.log(`Config already exists: ${configPath} (use --force to overwrite)`);
    } else {
      await writeFile(configPath, DEFAULT_CONFIG_YAML, "utf-8");
      console.log(`Created ${CONFIG_FILENAME}`);
    }

    if (options.hook) {
      const hooksDir = path.join(cwd, ".git", "hooks");
      if (!existsSync(path.join(cwd, ".git"))) {
        console.error("Error: .git directory not found. Cannot install pre-commit hook.");
        return 2;
      }
      await mkdir(hooksDir, { recursive: true });
      const hookPath = path.join(hooksDir, "pre-commit");
      if (existsSync(hookPath)) {
        const existing = await readFile(hookPath, "utf-8");
        if (existing.includes(HOOK_MARKER)) {
          console.log("pre-commit hook already contains spec-guard.");
        } else {
          await writeFile(hookPath, `${existing.trimEnd()}\n\n${HOOK_SNIPPET}`, "utf-8");
          await chmod(hookPath, 0o755);
          console.log("Appended spec-guard to existing .git/hooks/pre-commit");
        }
      } else {
        await writeFile(hookPath, `#!/bin/sh\n\n${HOOK_SNIPPET}`, "utf-8");
        await chmod(hookPath, 0o755);
        console.log("Installed .git/hooks/pre-commit");
      }
    }

    return 0;
  } catch (err) {
    console.error(`Init failed: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }
}
