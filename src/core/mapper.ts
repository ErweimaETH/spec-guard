import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import picomatch from "picomatch";
import type { SpecMappingRule } from "../types/index.js";
import { normalizePosixPath } from "./git.js";

const SPEC_ANNOTATION_RE = /@spec:\s*([^\s*#>]+)/g;

export function parseSpecAnnotations(fileContent: string, maxLines: number = 20): string[] {
  const lines = fileContent.split(/\r?\n/).slice(0, maxLines);
  const found: string[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    SPEC_ANNOTATION_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = SPEC_ANNOTATION_RE.exec(line)) !== null) {
      const raw = match[1].replace(/[),;]+$/, "");
      const clean = normalizePosixPath(raw);
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        found.push(clean);
      }
    }
  }
  return found;
}

export interface MappingResult {
  /** Map from specPath (posix relative) -> code file paths */
  bySpec: Map<string, string[]>;
  unmapped: string[];
}

export async function mapFilesToSpecs(
  filePaths: string[],
  mappings: SpecMappingRule[],
  cwd: string = process.cwd(),
): Promise<MappingResult> {
  const bySpec = new Map<string, string[]>();
  const unmapped: string[] = [];

  const compiled = mappings.map((rule) => ({
    matcher: picomatch(rule.code, { dot: true }),
    spec: normalizePosixPath(rule.spec),
  }));

  for (const rawFile of filePaths) {
    const file = normalizePosixPath(rawFile);
    const matchedSpecs = new Set<string>();

    // Priority 1: @spec: <path> in first 20 lines
    const absPath = path.resolve(cwd, file);
    if (existsSync(absPath)) {
      try {
        const content = await readFile(absPath, "utf-8");
        for (const annotated of parseSpecAnnotations(content, 20)) {
          matchedSpecs.add(annotated);
        }
      } catch {
        // File might be deleted or unreadable; fall through to config mapping.
      }
    }

    // Priority 2: .specguard.yaml glob mappings
    if (matchedSpecs.size === 0) {
      for (const rule of compiled) {
        if (rule.matcher(file)) {
          matchedSpecs.add(rule.spec);
          break;
        }
      }
    }

    if (matchedSpecs.size === 0) {
      unmapped.push(file);
      continue;
    }

    for (const spec of matchedSpecs) {
      const list = bySpec.get(spec) ?? [];
      list.push(file);
      bySpec.set(spec, list);
    }
  }

  return { bySpec, unmapped };
}
