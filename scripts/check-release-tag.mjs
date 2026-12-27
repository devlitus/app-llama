#!/usr/bin/env node
// Valida un tag de release manual y decide qué borrador de release usar.
// Uso: node scripts/check-release-tag.mjs <tag>   (imprime version=X.Y.Z)
//      gh api repos/<repo>/releases --paginate | node scripts/check-release-tag.mjs pick-draft <tag>

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkManualTag } from "./lib/release-bump.mjs";
import { parsePaginatedReleases, pickDraftRelease } from "./lib/release-version.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function readAllTags() {
  // stderr capturado: ya viaja en error.message, y heredarlo lo imprimiría dos veces.
  const output = execFileSync("git", ["tag", "--list", "v*"], {
    encoding: "utf8",
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
  });
  return output.split("\n").filter(Boolean);
}

function checkReleaseTag(tag) {
  if (!tag) throw new Error("uso: check-release-tag.mjs <tag>");
  const error = checkManualTag(tag, readAllTags());
  if (error) throw new Error(error);
  return `version=${tag.slice(1)}`;
}

function pickDraft(tag) {
  if (!tag) throw new Error("uso: check-release-tag.mjs pick-draft <tag>");
  const releases = parsePaginatedReleases(readFileSync(0, "utf8"));
  const choice = pickDraftRelease(releases, tag);
  return choice.action === "reuse" ? `action=reuse\nrelease_id=${choice.id}` : "action=create";
}

function run([command, ...rest]) {
  return command === "pick-draft" ? pickDraft(rest[0]) : checkReleaseTag(command);
}

try {
  console.log(run(process.argv.slice(2)));
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
