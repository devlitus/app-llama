#!/usr/bin/env node
// Comprueba que el tag de release coincide con la versión de la app.
// Uso: node scripts/check-release-tag.mjs <tag>

import { execFileSync } from "node:child_process";
import { appVersionFromMetadata, checkTag } from "./lib/release-version.mjs";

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
  return version;
}

try {
  console.log(`version=${checkReleaseTag(process.argv[2])}`);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
