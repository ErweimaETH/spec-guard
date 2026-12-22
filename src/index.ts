#!/usr/bin/env node
import { Command } from "commander";
import { runInit } from "./commands/init.js";
import { runCheck } from "./commands/check.js";
import { runSync } from "./commands/sync.js";

const program = new Command();

program
  .name("spec-guard")
  .description("Spec drift detection and reverse-sync CLI for Spec-Driven Development (SDD).")
  .version("0.1.0");

program
  .command("init")
  .description("Create default .specguard.yaml and optionally install git pre-commit hook")
  .option("--hook", "Install or append .git/hooks/pre-commit")
  .option("--force", "Overwrite existing .specguard.yaml")
  .action(async (opts: { hook?: boolean; force?: boolean }) => {
    process.exitCode = await runInit(opts);
  });

program
  .command("check")
  .description("Analyze code changes against mapped Spec files for drift")
  .option("--staged", "Check staged changes (default)", true)
  .option("--base <ref>", "Compare <ref>..HEAD instead of staged changes")
  .option("--json", "Output machine-readable JSON CheckReport")
  .option("--strict", "Treat MINOR drift as blocking")
  .option("--context-only", "Output mapped Spec + diff + grading criteria without calling LLM")
  .option("-v, --verbose", "Show unmapped files")
  .option("-c, --config <path>", "Path to .specguard.yaml")
  .action(
    async (opts: {
      staged?: boolean;
      base?: string;
      json?: boolean;
      strict?: boolean;
      contextOnly?: boolean;
      verbose?: boolean;
      config?: string;
    }) => {
      process.exitCode = await runCheck(opts);
    },
  );

program
  .command("sync")
  .description("Generate minimal Search/Replace Spec patches and apply interactively")
  .option("--staged", "Use staged changes (default)", true)
  .option("--base <ref>", "Compare <ref>..HEAD instead of staged changes")
  .option("-y, --yes", "Apply patches without interactive confirmation")
  .option("-c, --config <path>", "Path to .specguard.yaml")
  .action(
    async (opts: {
      staged?: boolean;
      base?: string;
      yes?: boolean;
      config?: string;
    }) => {
      process.exitCode = await runSync(opts);
    },
  );

await program.parseAsync(process.argv);
