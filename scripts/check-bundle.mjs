#!/usr/bin/env node
// Valida la configuración de empaquetado de Tauri (src-tauri/tauri*.conf.json).

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkBundleConfig } from "./lib/bundle-config.mjs";

const TAURI_DIR = join(fileURLToPath(import.meta.url), "..", "..", "src-tauri");

function readJson(name, { optional }) {
  const path = join(TAURI_DIR, name);
  if (optional && !existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`${name}: no se pudo leer como JSON (${error.message})`);
  }
}

function loadConfigs() {
  return {
    base: readJson("tauri.conf.json", { optional: false }),
    windows: readJson("tauri.windows.conf.json", { optional: true }),
    macos: readJson("tauri.macos.conf.json", { optional: true }),
  };
}

function main() {
  const io = {
    exists: (relPath) => existsSync(join(TAURI_DIR, relPath)),
    readPng: (relPath) => readFileSync(join(TAURI_DIR, relPath)),
  };
  const errors = checkBundleConfig(loadConfigs(), io);
  if (errors.length > 0) {
    errors.forEach((error) => console.error(error));
    process.exit(1);
  }
  console.log("config de empaquetado OK");
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
