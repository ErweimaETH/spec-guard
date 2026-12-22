import { execFile } from "node:child_process";
import { promisify } from "node:util";
import picomatch from "picomatch";
import type { ChangedFileDiff } from "../types/index.js";

const execFileAsync = promisify(execFile);

export interface DiffOptions {
  cwd?: string;
  staged?: boolean;
  base?: string;
  ignore?: string[];
}

export function normalizePosixPath(filePath: string): string {
  return filePath.replace(/\\/g, "/").replace(/^\.\//, "");
}

export function isIgnored(filePath: string, ignorePatterns: string[]): boolean {
  if (!ignorePatterns.length) return false;
  const normalized = normalizePosixPath(filePath);
  return picomatch(ignorePatterns, { dot: true })(normalized);
}

async function runGit(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", args, {
    cwd,
    maxBuffer: 16 * 1024 * 1024,
    windowsHide: true,
  });
  return stdout;
}

export async function getRepoRoot(cwd: string = process.cwd()): Promise<string> {
  const out = await runGit(cwd, ["rev-parse", "--show-toplevel"]);
  return out.trim();
}

export function countDiffLines(diffText: string): { additions: number; deletions: number } {
  let additions = 0;
  let deletions = 0;
  for (const line of diffText.split(/\r?\n/)) {
    if (line.startsWith("+") && !line.startsWith("+++")) additions++;
    else if (line.startsWith("-") && !line.startsWith("---")) deletions++;
  }
  return { additions, deletions };
}

export function getDiffTargetLabel(options: DiffOptions): string {
  if (options.base) return `${options.base}..HEAD`;
  return "staged";
}

export async function extractChangedDiffs(options: DiffOptions = {}): Promise<ChangedFileDiff[]> {
  const cwd = options.cwd ?? process.cwd();
  const ignorePatterns = options.ignore ?? [];

  const diffArgs = options.base
    ? ["diff", "--name-only", `${options.base}..HEAD`]
    : ["diff", "--cached", "--name-only"];

  const nameOutput = await runGit(cwd, diffArgs);
  const files = nameOutput
    .split(/\r?\n/)
    .map((f) => normalizePosixPath(f.trim()))
    .filter((f) => f.length > 0 && !isIgnored(f, ignorePatterns));

  const results: ChangedFileDiff[] = [];
  for (const file of files) {
    const fileDiffArgs = options.base
      ? ["diff", `${options.base}..HEAD`, "--", file]
      : ["diff", "--cached", "--", file];
    const diff = await runGit(cwd, fileDiffArgs);
    const { additions, deletions } = countDiffLines(diff);
    results.push({ path: file, diff, additions, deletions });
  }
  return results;
}
