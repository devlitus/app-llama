#!/usr/bin/env node
// Prepara los artefactos del release.
// Uso: node scripts/release-artifacts.mjs select --platform <p> --paths '<json>' --out <dir>
//      node scripts/release-artifacts.mjs merge <dir>

import { parseArgs } from "node:util";
import {
  mergeSums,
  parsePathsArg,
  selectArtifacts,
} from "./lib/release-artifacts.mjs";

async function runSelect(args) {
  const { values } = parseArgs({
    args,
    options: {
      platform: { type: "string" },
      paths: { type: "string" },
      out: { type: "string" },
    },
  });
  const { platform, paths, out } = values;
  if (!platform || !paths || !out) {
    throw new Error("uso: select --platform <p> --paths '<json>' --out <dir>");
  }
  await selectArtifacts({ platform, paths: parsePathsArg(paths), out });
}

async function runMerge(dir) {
  if (!dir) throw new Error("uso: merge <dir>");
  await mergeSums(dir);
}

async function main([command, ...args]) {
  if (command === "select") return runSelect(args);
  if (command === "merge") return runMerge(args[0]);
  throw new Error("uso: release-artifacts.mjs select|merge ...");
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error.message);
  process.exit(1);
});
