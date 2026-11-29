#!/usr/bin/env node
// Comprueba el tag de release y decide qué borrador de release usar.
// Uso: node scripts/check-release-tag.mjs <tag>
//      gh api repos/<repo>/releases --paginate | node scripts/check-release-tag.mjs pick-draft <tag>

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import {
  appVersionFromMetadata,
  checkTag,
  parsePaginatedReleases,
  pickDraftRelease,
} from "./lib/release-version.mjs";

function readCargoMetadata() {
  const output = execFileSync(
    "cargo",
    ["metadata", "--no-deps", "--format-version", "1", "--locked"],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  return JSON.parse(output);
}

function checkReleaseTag(tag) {
  if (!tag) throw new Error("uso: check-release-tag.mjs <tag>");
  const version = appVersionFromMetadata(readCargoMetadata());
  const error = checkTag(tag, version);
  if (error) throw new Error(error);
  return `version=${version}`;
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
