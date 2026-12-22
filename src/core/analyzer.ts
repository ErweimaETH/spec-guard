import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import type {
  ChangedFileDiff,
  CheckReport,
  DriftItem,
  DriftSeverity,
  SpecGuardConfig,
} from "../types/index.js";
import { callLlmJson } from "../llm/client.js";
import { DRIFT_SYSTEM_PROMPT, buildDriftMessages } from "../llm/prompts.js";
import { mapFilesToSpecs } from "./mapper.js";

export interface SpecDiffPair {
  specPath: string;
  exists: boolean;
  specContent: string;
  codeFiles: string[];
  diffs: ChangedFileDiff[];
}

export interface ContextPack {
  timestamp: string;
  diffTarget: string;
  scannedFiles: number;
  matchedSpecs: string[];
  unmappedFiles: string[];
  criteria: string;
  pairs: SpecDiffPair[];
}

export async function buildDriftContextPack(params: {
  cwd: string;
  config: SpecGuardConfig;
  diffs: ChangedFileDiff[];
  diffTarget: string;
}): Promise<ContextPack> {
  const { cwd, config, diffs, diffTarget } = params;
  const { bySpec, unmapped } = await mapFilesToSpecs(
    diffs.map((d) => d.path),
    config.mappings,
    cwd,
  );
  const diffByPath = new Map<string, ChangedFileDiff>(diffs.map((d) => [d.path, d]));
  const pairs: SpecDiffPair[] = [];

  for (const [specPath, codeFiles] of bySpec.entries()) {
    const absSpec = path.resolve(cwd, specPath);
    const exists = existsSync(absSpec);
    const specContent = exists ? await readFile(absSpec, "utf-8") : "";
    const relevantDiffs = codeFiles
      .map((f) => diffByPath.get(f))
      .filter((d): d is ChangedFileDiff => Boolean(d));
    pairs.push({ specPath, exists, specContent, codeFiles, diffs: relevantDiffs });
  }

  return {
    timestamp: new Date().toISOString(),
    diffTarget,
    scannedFiles: diffs.length,
    matchedSpecs: Array.from(bySpec.keys()),
    unmappedFiles: unmapped,
    criteria: DRIFT_SYSTEM_PROMPT,
    pairs,
  };
}

interface RawDriftResponse {
  drifts?: Array<{
    id?: string;
    severity?: string;
    summary?: string;
    specQuote?: string;
    codeEvidence?: string;
    codeFiles?: string[];
    suggestedPatch?: {
      searchBlock?: string;
      replaceBlock?: string;
      rationale?: string;
    };
  }>;
}

export function isBlockingSeverity(
  severity: DriftSeverity,
  failOn: "BREAKING" | "MINOR",
): boolean {
  if (severity === "BREAKING") return true;
  if (severity === "MINOR" && failOn === "MINOR") return true;
  return false;
}

function normalizeSeverity(raw?: string): DriftSeverity {
  const upper = String(raw ?? "ALIGNED").toUpperCase();
  if (upper === "BREAKING") return "BREAKING";
  if (upper === "MINOR") return "MINOR";
  return "ALIGNED";
}

export interface AnalyzeOptions {
  cwd: string;
  config: SpecGuardConfig;
  diffs: ChangedFileDiff[];
  diffTarget: string;
  withPatch: boolean;
  strict?: boolean;
  llmCaller?: typeof callLlmJson;
}

export async function analyzeDrifts(options: AnalyzeOptions): Promise<CheckReport> {
  const { cwd, config, diffs, diffTarget, withPatch } = options;
  const effectiveFailOn = options.strict ? "MINOR" : config.failOn;
  const llmCaller = options.llmCaller ?? callLlmJson;

  const { bySpec, unmapped } = await mapFilesToSpecs(
    diffs.map((d) => d.path),
    config.mappings,
    cwd,
  );

  const diffByPath = new Map<string, ChangedFileDiff>(diffs.map((d) => [d.path, d]));
  const matchedSpecs = Array.from(bySpec.keys());
  const drifts: DriftItem[] = [];

  for (const [specPath, codeFiles] of bySpec.entries()) {
    const absSpec = path.resolve(cwd, specPath);
    if (!existsSync(absSpec)) {
      drifts.push({
        id: `missing-spec-${drifts.length + 1}`,
        specPath,
        codeFiles,
        severity: "BREAKING",
        summary: `Mapped Spec file does not exist: ${specPath}`,
        specQuote: "",
        codeEvidence: `Changed files: ${codeFiles.join(", ")}`,
      });
      continue;
    }

    const specContent = await readFile(absSpec, "utf-8");
    const relevantDiffs = codeFiles
      .map((f) => diffByPath.get(f))
      .filter((d): d is ChangedFileDiff => Boolean(d));

    const messages = buildDriftMessages({
      specPath,
      specContent,
      diffs: relevantDiffs,
      withPatch,
    });

    const resp = await llmCaller<RawDriftResponse>(config.llm, messages);
    for (const item of resp.drifts ?? []) {
      const severity = normalizeSeverity(item.severity);
      const drift: DriftItem = {
        id: item.id || `drift-${drifts.length + 1}`,
        specPath,
        codeFiles: Array.isArray(item.codeFiles) && item.codeFiles.length ? item.codeFiles : codeFiles,
        severity,
        summary: String(item.summary ?? "").trim() || "Unspecified drift",
        specQuote: String(item.specQuote ?? ""),
        codeEvidence: String(item.codeEvidence ?? ""),
      };

      if (
        withPatch &&
        item.suggestedPatch?.searchBlock &&
        typeof item.suggestedPatch.replaceBlock === "string"
      ) {
        drift.suggestedPatch = {
          specPath,
          searchBlock: item.suggestedPatch.searchBlock,
          replaceBlock: item.suggestedPatch.replaceBlock,
          rationale: String(item.suggestedPatch.rationale ?? ""),
        };
      }
      drifts.push(drift);
    }
  }

  const hasBlockingDrift = drifts.some((d) => isBlockingSeverity(d.severity, effectiveFailOn));

  return {
    timestamp: new Date().toISOString(),
    diffTarget,
    scannedFiles: diffs.length,
    matchedSpecs,
    unmappedFiles: unmapped,
    drifts,
    hasBlockingDrift,
  };
}
