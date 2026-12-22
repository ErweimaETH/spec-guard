import { loadConfig } from "../core/config.js";
import { extractChangedDiffs, getDiffTargetLabel } from "../core/git.js";
import { analyzeDrifts, buildDriftContextPack, type ContextPack } from "../core/analyzer.js";
import type { CheckReport, DriftSeverity } from "../types/index.js";

const COLOR = {
  reset: "\x1b[0m",
  red: "\x1b[31m",
  yellow: "\x1b[33m",
  green: "\x1b[32m",
  dim: "\x1b[2m",
};

function badge(severity: DriftSeverity): string {
  if (severity === "BREAKING") return `${COLOR.red}[BREAKING]${COLOR.reset}`;
  if (severity === "MINOR") return `${COLOR.yellow}[MINOR]${COLOR.reset}`;
  return `${COLOR.green}[ALIGNED]${COLOR.reset}`;
}

export function renderCheckReport(report: CheckReport, verbose: boolean): string {
  const lines: string[] = [];
  lines.push(
    `Scanned ${report.scannedFiles} file(s) (${report.diffTarget}), matched ${report.matchedSpecs.length} spec(s).`,
  );

  if (verbose && report.unmappedFiles.length > 0) {
    lines.push(`${COLOR.dim}Unmapped files: ${report.unmappedFiles.join(", ")}${COLOR.reset}`);
  }

  const actionable = report.drifts.filter((d) => d.severity !== "ALIGNED");
  if (actionable.length === 0) {
    lines.push(`${COLOR.green}No spec drift detected.${COLOR.reset}`);
    return lines.join("\n");
  }

  lines.push("");
  for (const drift of actionable) {
    lines.push(`${badge(drift.severity)} ${drift.summary}`);
    lines.push(`  Spec:  ${drift.specPath}`);
    lines.push(`  Files: ${drift.codeFiles.join(", ")}`);
    if (drift.specQuote) lines.push(`  Quote: ${drift.specQuote}`);
    if (drift.codeEvidence) lines.push(`  Diff:  ${drift.codeEvidence}`);
    lines.push("");
  }

  lines.push("Run `spec-guard sync` to generate and review Spec update patches.");
  return lines.join("\n");
}

export function renderContextPack(pack: ContextPack, verbose: boolean): string {
  const lines: string[] = [
    `# spec-guard context pack (${pack.diffTarget})`,
    `Scanned ${pack.scannedFiles} file(s), matched ${pack.matchedSpecs.length} spec(s).`,
  ];
  if (verbose && pack.unmappedFiles.length > 0) {
    lines.push(`Unmapped files: ${pack.unmappedFiles.join(", ")}`);
  }
  lines.push("", "## Grading Criteria", pack.criteria);
  for (const pair of pack.pairs) {
    lines.push("", `## Spec: ${pair.specPath}${pair.exists ? "" : " (MISSING)"}`);
    if (pair.exists) {
      lines.push("```markdown", pair.specContent.trimEnd(), "```");
    }
    for (const d of pair.diffs) {
      lines.push("", `### Diff: ${d.path} (+${d.additions}, -${d.deletions})`, "```diff", d.diff.trimEnd(), "```");
    }
  }
  return lines.join("\n");
}

export interface CheckOptions {
  cwd?: string;
  staged?: boolean;
  base?: string;
  json?: boolean;
  strict?: boolean;
  verbose?: boolean;
  contextOnly?: boolean;
  config?: string;
}

export async function runCheck(options: CheckOptions = {}): Promise<number> {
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
      if (options.contextOnly) {
        const emptyPack: ContextPack = {
          timestamp: new Date().toISOString(),
          diffTarget,
          scannedFiles: 0,
          matchedSpecs: [],
          unmappedFiles: [],
          criteria: "",
          pairs: [],
        };
        console.log(options.json ? JSON.stringify(emptyPack, null, 2) : `No changed files to pack (${diffTarget}).`);
        return 0;
      }
      const emptyReport: CheckReport = {
        timestamp: new Date().toISOString(),
        diffTarget,
        scannedFiles: 0,
        matchedSpecs: [],
        unmappedFiles: [],
        drifts: [],
        hasBlockingDrift: false,
      };
      if (options.json) {
        console.log(JSON.stringify(emptyReport, null, 2));
      } else {
        console.log(`No changed files to check (${diffTarget}).`);
      }
      return 0;
    }

    if (options.contextOnly) {
      const pack = await buildDriftContextPack({ cwd, config, diffs, diffTarget });
      console.log(options.json ? JSON.stringify(pack, null, 2) : renderContextPack(pack, Boolean(options.verbose)));
      return 0;
    }

    const report = await analyzeDrifts({
      cwd,
      config,
      diffs,
      diffTarget,
      withPatch: false,
      strict: options.strict,
    });

    if (options.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(renderCheckReport(report, Boolean(options.verbose)));
    }

    return report.hasBlockingDrift ? 1 : 0;
  } catch (err) {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }
}
