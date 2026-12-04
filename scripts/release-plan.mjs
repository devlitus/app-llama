#!/usr/bin/env node
// Calcula el plan de release de un commit y escribe las notas.
// Uso: node scripts/release-plan.mjs --sha <sha> --notes-out <fichero>
// La salida `version`/`tag` solo es válida si `release=true`.

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  formatPlanOutput,
  latestTagVersion,
  parseGitLog,
  planRelease,
} from "./lib/release-bump.mjs";
import { buildReleaseNotes } from "./lib/release-notes.mjs";
import { logRange, parsePlanArgs } from "./lib/release-plan.mjs";
import { appVersionFromMetadata } from "./lib/release-version.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function run(command, args) {
  return execFileSync(command, args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function gitTags(extraArgs) {
  return run("git", ["tag", ...extraArgs, "--list", "v*"]).split("\n").filter(Boolean);
}

function readBaseVersion() {
  const output = run("cargo", ["metadata", "--no-deps", "--format-version", "1", "--locked"]);
  return appVersionFromMetadata(JSON.parse(output));
}

function planAndNotes({ sha, notesOut }) {
  const allTags = gitTags([]);
  const reachableTags = gitTags(["--merged", sha]);
  const previousTag = latestTagVersion(reachableTags)?.tag ?? null;
  const log = run("git", ["log", "--format=%H%x00%B%x1e", logRange(previousTag, sha), "--"]);
  const commits = parseGitLog(log);
  const plan = planRelease({
    reachableTags,
    allTags,
    baseVersion: readBaseVersion(),
    messages: commits.map((commit) => commit.message),
  });
  mkdirSync(dirname(notesOut), { recursive: true });
  writeFileSync(notesOut, buildReleaseNotes({ commits, previousTag: plan.previousTag }));
  return formatPlanOutput(plan);
}

try {
  console.log(planAndNotes(parsePlanArgs(process.argv.slice(2))));
} catch (error) {
  console.error(error.stderr ? `${error.message}\n${error.stderr}` : error.message);
  process.exit(1);
}
