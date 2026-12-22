export interface LlmConfig {
  provider: "openai-compatible";
  model: string;
  baseUrl?: string;
  apiKeyEnv: string;
}

export interface SpecMappingRule {
  code: string;
  spec: string;
}

export interface SpecGuardConfig {
  version: "1";
  llm: LlmConfig;
  mappings: SpecMappingRule[];
  ignore: string[];
  failOn: "BREAKING" | "MINOR";
}

export type DriftSeverity = "ALIGNED" | "MINOR" | "BREAKING";

export interface SpecPatch {
  specPath: string;
  searchBlock: string;
  replaceBlock: string;
  rationale: string;
}

export interface DriftItem {
  id: string;
  specPath: string;
  codeFiles: string[];
  severity: DriftSeverity;
  summary: string;
  specQuote: string;
  codeEvidence: string;
  suggestedPatch?: SpecPatch;
}

export interface CheckReport {
  timestamp: string;
  diffTarget: string;
  scannedFiles: number;
  matchedSpecs: string[];
  unmappedFiles: string[];
  drifts: DriftItem[];
  hasBlockingDrift: boolean;
}

export interface ChangedFileDiff {
  path: string;
  diff: string;
  additions: number;
  deletions: number;
}
