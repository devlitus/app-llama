// Utilidades compartidas por los hooks de Claude Code.
// Contrato: exit 0 = permitir; exit 2 + stderr = bloquear y explicar el motivo a Claude.

import { spawnSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

export const PROJECT_DIR = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();

export function readHookInput() {
  try {
    return JSON.parse(readFileSync(0, "utf8"));
  } catch {
    return {};
  }
}

export function block(reason) {
  process.stderr.write(`BLOQUEADO por governance: ${reason}\nVer docs/GOVERNANCE.md\n`);
  process.exit(2);
}

export function gitIn(dir, args) {
  const res = spawnSync("git", args, { cwd: dir, encoding: "utf8" });
  return res.status === 0 ? res.stdout.trim() : null;
}

export function git(args) {
  return gitIn(PROJECT_DIR, args);
}

// Forma canónica (en Windows expande los nombres 8.3 que git ya devuelve largos) con el ancestro
// existente más cercano; lo que no existe se conserva. Es una copia mínima de scripts/lib/real-path.mjs:
// un hook no importa de scripts/lib, porque un import roto lo haría salir con 1, que no bloquea.
export function canonicalPath(path) {
  const absolute = resolve(path);
  const missing = [];
  for (let current = absolute; ; current = dirname(current)) {
    try {
      return join(realpathSync.native(current), ...missing);
    } catch {
      if (dirname(current) === current) return absolute;
      missing.unshift(basename(current));
    }
  }
}

// CLAUDE_PROJECT_DIR no sigue a la sesión al entrar en un worktree; el cwd del input sí.
export function workDir(input) {
  const toplevel = input?.cwd ? gitIn(input.cwd, ["rev-parse", "--show-toplevel"]) : null;
  return canonicalPath(toplevel || PROJECT_DIR);
}
