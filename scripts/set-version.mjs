#!/usr/bin/env node
// Inyecta la versión de release en Cargo.toml y Cargo.lock de la raíz.
// Uso: node scripts/set-version.mjs <X.Y.Z>

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { appVersionFromMetadata, checkReleaseVersion } from "./lib/release-version.mjs";
import { setLockVersions, setWorkspaceVersion, writeAllOrRestore } from "./lib/set-version.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function readCargoMetadata() {
  const output = execFileSync(
    "cargo",
    ["metadata", "--no-deps", "--format-version", "1", "--locked"],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, cwd: ROOT },
  );
  return JSON.parse(output);
}

function assertAppVersion(version) {
  const applied = appVersionFromMetadata(readCargoMetadata());
  if (applied !== version) {
    throw new Error(`la versión de la app es ${applied} tras inyectar; se esperaba ${version}`);
  }
}

function rewriteManifests(memberNames, version) {
  const tomlPath = join(ROOT, "Cargo.toml");
  const lockPath = join(ROOT, "Cargo.lock");
  const tomlOriginal = readFileSync(tomlPath, "utf8");
  const lockOriginal = readFileSync(lockPath, "utf8");
  const files = [
    {
      path: tomlPath,
      original: tomlOriginal,
      updated: setWorkspaceVersion(tomlOriginal, version),
    },
    {
      path: lockPath,
      original: lockOriginal,
      updated: setLockVersions(lockOriginal, memberNames, version),
    },
  ];
  writeAllOrRestore(files, { write: writeFileSync, verify: () => assertAppVersion(version) });
}

function setVersion(version) {
  const error = checkReleaseVersion(version ?? "");
  if (error) throw new Error(error);
  const memberNames = readCargoMetadata().packages.map((pkg) => pkg.name);
  rewriteManifests(memberNames, version);
  return `version=${version}`;
}

try {
  console.log(setVersion(process.argv[2]));
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
