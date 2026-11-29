#!/usr/bin/env node
// Resuelve la firma opcional del release.
// Uso: node scripts/signing-env.mjs --platform macos|windows
//      node scripts/signing-env.mjs --windows-config <thumbprint> <salida.json>

import { appendFileSync, writeFileSync } from "node:fs";
import {
  formatGithubEnv,
  resolveSigning,
  windowsSigningConfig,
} from "./lib/signing-env.mjs";

function appendIfDefined(path, text) {
  if (path) appendFileSync(path, `${text}\n`);
}

function runPlatform(platform) {
  const { mode, notarize, exports, errors } = resolveSigning(
    process.env,
    platform,
  );
  if (errors.length > 0) {
    for (const error of errors) console.error(error);
    process.exit(1);
  }
  if (Object.keys(exports).length > 0) {
    appendIfDefined(process.env.GITHUB_ENV, formatGithubEnv(exports));
  }
  appendIfDefined(
    process.env.GITHUB_OUTPUT,
    `mode=${mode}\nnotarize=${notarize}`,
  );
  console.log(`mode=${mode}`);
  console.log(`exports=${Object.keys(exports).sort().join(",")}`);
}

function runWindowsConfig(thumbprint, outputPath) {
  if (!thumbprint || !outputPath) {
    throw new Error("uso: signing-env.mjs --windows-config <thumbprint> <salida.json>");
  }
  const timestampUrl = process.env.WINDOWS_TIMESTAMP_URL?.trim() || undefined;
  const config = windowsSigningConfig(thumbprint, timestampUrl);
  writeFileSync(outputPath, `${JSON.stringify(config, null, 2)}\n`);
}

function main(args) {
  if (args[0] === "--platform") return runPlatform(args[1]);
  if (args[0] === "--windows-config") return runWindowsConfig(args[1], args[2]);
  throw new Error("uso: signing-env.mjs --platform macos|windows | --windows-config <thumbprint> <salida.json>");
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
