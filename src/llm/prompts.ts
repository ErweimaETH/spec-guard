import type { ChangedFileDiff } from "../types/index.js";
import type { ChatMessage } from "./client.js";

export const DRIFT_SYSTEM_PROMPT = `You are a strict software specification drift auditor.
Compare the provided Git diff against the target Spec markdown file.
Ignore harmless refactors, formatting, comments, and variable renames.

Classify each finding into exactly one severity:
- ALIGNED: Pure internal refactoring, formatting, comment edits, performance tweaks without external behavior change, or bug fixes that bring code back into compliance with the Spec.
- MINOR: Non-core config options, log fields, copy/message tweaks, or narrow edge-case fallbacks not mentioned in the Spec.
- BREAKING: Function signatures, API paths, request/response schemas, CLI flags/exit codes, core business rules, state machine transitions, permission checks, thresholds, removed required features, or newly added undocumented core capabilities.

Output ONLY a strict JSON object matching this schema:
{
  "drifts": [
    {
      "id": "drift-1",
      "severity": "ALIGNED" | "MINOR" | "BREAKING",
      "summary": "One-sentence explanation of the drift",
      "specQuote": "Exact short quote from the Spec (or empty string if undocumented)",
      "codeEvidence": "Key changed behavior from the diff",
      "codeFiles": ["relative/path.ts"],
      "suggestedPatch": {
        "searchBlock": "Verbatim contiguous 3-15 lines copied directly from the Spec",
        "replaceBlock": "Minimal updated lines preserving original markdown style and terms",
        "rationale": "Why this Spec edit aligns documentation with code"
      }
    }
  ]
}

Rules for suggestedPatch:
1. Include suggestedPatch ONLY when withPatch=true and severity is MINOR or BREAKING.
2. searchBlock MUST appear verbatim and continuously in the original Spec text.
3. Never rewrite unrelated sections of the Spec.
4. If there is no drift at all, return { "drifts": [] }.`;

export function buildDriftMessages(params: {
  specPath: string;
  specContent: string;
  diffs: ChangedFileDiff[];
  withPatch: boolean;
}): ChatMessage[] {
  const diffSection = params.diffs
    .map(
      (d) =>
        `### File: ${d.path} (+${d.additions}, -${d.deletions})\n\`\`\`diff\n${d.diff}\n\`\`\``,
    )
    .join("\n\n");

  const userContent = [
    `withPatch: ${params.withPatch}`,
    `specPath: ${params.specPath}`,
    "",
    "## Target Spec",
    "```markdown",
    params.specContent,
    "```",
    "",
    "## Code Diffs",
    diffSection,
  ].join("\n");

  return [
    { role: "system", content: DRIFT_SYSTEM_PROMPT },
    { role: "user", content: userContent },
  ];
}
