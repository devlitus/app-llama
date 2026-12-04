#!/usr/bin/env node
// Inyecta la versión de release en Cargo.toml y Cargo.lock de la raíz.
// Uso: node scripts/set-version.mjs <X.Y.Z>

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { appVersionFromMetadata, checkReleaseVersion } from "./lib/release-version.mjs";
import { setLockVersions, setWorkspaceVersion } from "./lib/set-version.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function readCargoMetadata() {
  const output = execFileSync(
    "cargo",
    ["metadata", "--no-deps", "--format-version", "1", "--locked"],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, cwd: ROOT },
  );
  return JSON.parse(output);
}

function rewriteManifests(memberNames, version) {
  const tomlPath = join(ROOT, "Cargo.toml");
  const lockPath = join(ROOT, "Cargo.lock");
  const toml = setWorkspaceVersion(readFileSync(tomlPath, "utf8"), version);
  const lock = setLockVersions(readFileSync(lockPath, "utf8"), memberNames, version);
  writeFileSync(tomlPath, toml);
  writeFileSync(lockPath, lock);
}

function setVersion(version) {
  const error = checkReleaseVersion(version ?? "");
  if (error) throw new Error(error);
  const memberNames = readCargoMetadata().packages.map((pkg) => pkg.name);
  rewriteManifests(memberNames, version);
  const applied = appVersionFromMetadata(readCargoMetadata());
  if (applied !== version) {
    throw new Error(`la versión de la app es ${applied} tras inyectar; se esperaba ${version}`);
  }
  return `version=${version}`;
}

try {
  console.log(setVersion(process.argv[2]));
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
