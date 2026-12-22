import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { SpecPatch } from "../types/index.js";

export interface PatchApplyResult {
  applied: boolean;
  reason?: string;
}

function normalizeEol(text: string): string {
  return text.replace(/\r\n/g, "\n");
}

function restoreEol(text: string, useCrlf: boolean): string {
  return useCrlf ? text.replace(/\n/g, "\r\n") : text;
}

export function applyPatchToText(original: string, patch: Pick<SpecPatch, "searchBlock" | "replaceBlock">): {
  ok: boolean;
  content?: string;
  reason?: string;
} {
  const useCrlf = original.includes("\r\n");
  const hay = normalizeEol(original);
  const needle = normalizeEol(patch.searchBlock);
  const replacement = normalizeEol(patch.replaceBlock);

  if (!needle.trim()) {
    return { ok: false, reason: "searchBlock is empty." };
  }

  const firstIdx = hay.indexOf(needle);
  if (firstIdx === -1) {
    return { ok: false, reason: "searchBlock was not found verbatim in the spec file." };
  }

  const secondIdx = hay.indexOf(needle, firstIdx + needle.length);
  if (secondIdx !== -1) {
    return { ok: false, reason: "searchBlock matched multiple locations; refusing ambiguous replacement." };
  }

  const updated = hay.slice(0, firstIdx) + replacement + hay.slice(firstIdx + needle.length);
  return { ok: true, content: restoreEol(updated, useCrlf) };
}

export function formatPatchDiff(patch: SpecPatch): string {
  const lines: string[] = [
    `--- a/${patch.specPath}`,
    `+++ b/${patch.specPath}`,
  ];
  for (const line of normalizeEol(patch.searchBlock).split("\n")) {
    lines.push(`- ${line}`);
  }
  for (const line of normalizeEol(patch.replaceBlock).split("\n")) {
    lines.push(`+ ${line}`);
  }
  return lines.join("\n");
}

export async function applyPatchToFile(patch: SpecPatch, cwd: string = process.cwd()): Promise<PatchApplyResult> {
  const absPath = path.resolve(cwd, patch.specPath);
  const original = await readFile(absPath, "utf-8");
  const result = applyPatchToText(original, patch);
  if (!result.ok || result.content === undefined) {
    return { applied: false, reason: result.reason };
  }
  await writeFile(absPath, result.content, "utf-8");
  return { applied: true };
}
