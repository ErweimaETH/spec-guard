import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { loadConfig } from "../core/config.js";
import { extractChangedDiffs, getDiffTargetLabel } from "../core/git.js";
import { analyzeDrifts } from "../core/analyzer.js";
import { applyPatchToFile, formatPatchDiff } from "../core/patcher.js";

export interface SyncOptions {
  cwd?: string;
  staged?: boolean;
  base?: string;
  yes?: boolean;
  config?: string;
}

export async function runSync(options: SyncOptions = {}): Promise<number> {
  const cwd = options.cwd ?? process.cwd();
  try {
    const config = await loadConfig(cwd, options.config);
    const diffTarget = getDiffTargetLabel({ staged: options.staged, base: options.base });
    const diffs = await extractChangedDiffs({
      cwd,
      staged: options.staged,
      base: options.base,
      ignore: config.ignore,
    });

    if (diffs.length === 0) {
      console.log(`No changed files to sync (${diffTarget}).`);
      return 0;
    }

    const report = await analyzeDrifts({
      cwd,
      config,
      diffs,
      diffTarget,
      withPatch: true,
    });

    const patchable = report.drifts.filter((d) => d.suggestedPatch && d.severity !== "ALIGNED");
    if (patchable.length === 0) {
      console.log("No actionable spec patches generated.");
      return 0;
    }

    const rl = options.yes ? null : createInterface({ input: stdin, output: stdout });
    let appliedCount = 0;
    try {
      for (const drift of patchable) {
        const patch = drift.suggestedPatch!;
        console.log(`\n[${drift.severity}] ${drift.summary}`);
        console.log(`Rationale: ${patch.rationale}`);
        console.log(formatPatchDiff(patch));

        let shouldApply = Boolean(options.yes);
        if (!shouldApply && rl) {
          const answer = (await rl.question("Apply this patch? [y/N]: ")).trim().toLowerCase();
          shouldApply = answer === "y" || answer === "yes";
        }

        if (!shouldApply) {
          console.log("Skipped.");
          continue;
        }

        const result = await applyPatchToFile(patch, cwd);
        if (result.applied) {
          appliedCount++;
          console.log(`Applied patch to ${patch.specPath}`);
        } else {
          console.error(`Failed to apply patch to ${patch.specPath}: ${result.reason}`);
        }
      }
    } finally {
      rl?.close();
    }

    console.log(`\nSync finished: ${appliedCount}/${patchable.length} patch(es) applied.`);
    return 0;
  } catch (err) {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }
}
