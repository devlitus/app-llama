#!/usr/bin/env node
// Prepara los artefactos del release.
// Uso: node scripts/release-artifacts.mjs select --platform <p> --paths '<json>' --out <dir>
//      node scripts/release-artifacts.mjs merge <dir>

import { copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";
import {
  formatSha256Sums,
  selectInstallers,
  sha256File,
} from "./lib/release-artifacts.mjs";

const PLATFORM_SUMS = /^SHA256SUMS-.+\.txt$/;
const MERGED_SUMS = "SHA256SUMS.txt";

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
  const installers = selectInstallers(JSON.parse(paths), platform);
  await mkdir(out, { recursive: true });
  const entries = [];
  for (const source of installers) {
    const name = basename(source.replaceAll("\\", "/"));
    await copyFile(source, join(out, name));
    entries.push({ name, sha256: await sha256File(source) });
  }
  await writeFile(join(out, `SHA256SUMS-${platform}.txt`), formatSha256Sums(entries));
}

function parseSumsLine(line) {
  const match = /^(\S+) {2}(.+)$/.exec(line);
  if (!match) throw new Error(`línea de sumas con formato inválido: ${line}`);
  return { sha256: match[1], name: match[2] };
}

async function runMerge(dir) {
  if (!dir) throw new Error("uso: merge <dir>");
  const files = (await readdir(dir)).filter((file) => PLATFORM_SUMS.test(file));
  if (files.length === 0) throw new Error(`no hay SHA256SUMS-*.txt en ${dir}`);
  const entries = [];
  for (const file of files) {
    const lines = (await readFile(join(dir, file), "utf8")).split("\n");
    entries.push(...lines.filter(Boolean).map(parseSumsLine));
  }
  await writeFile(join(dir, MERGED_SUMS), formatSha256Sums(entries));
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
