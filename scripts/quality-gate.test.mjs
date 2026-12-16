import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanEnv } from "./lib/git-env.mjs";

const THIS_FILE = fileURLToPath(import.meta.url);
const SCRIPTS = join(THIS_FILE, "..");
const GATE_TEST = "gate_hijos_no_heredan_git_dir_del_entorno";
const CHILD_MARKER = "hijo-ejecutado";

// El test hijo lanza git sin `env`: si el gate le pasa GIT_DIR, tocaría el repositorio víctima.
// Trabaja en su cwd (la raíz del sandbox) para no dejar restos fuera y marca que se ejecutó.
const CHILD_TEST = `
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
test("hijo", () => {
  const cwd = join(process.cwd(), "hijo-repo");
  mkdirSync(cwd);
  execFileSync("git", ["init", "-q"], { cwd });
  execFileSync("git", ["symbolic-ref", "HEAD", "refs/heads/contaminada"], { cwd });
  writeFileSync(join(process.cwd(), "${CHILD_MARKER}"), "");
});
`;

const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", env: cleanEnv() }).trim();

// Copia las librerías sin sus tests: el gate del sandbox solo debe ejecutar el test hijo.
const isGateLib = (src) => !basename(src).endsWith(".test.mjs");

function createGateSandbox(root) {
  const scripts = join(root, "scripts");
  mkdirSync(scripts);
  cpSync(join(SCRIPTS, "quality-gate.mjs"), join(scripts, "quality-gate.mjs"));
  cpSync(join(SCRIPTS, "lib"), join(scripts, "lib"), { recursive: true, filter: isGateLib });
  writeFileSync(join(scripts, "memory.mjs"), "process.exit(0);\n");
  writeFileSync(join(scripts, "hijo.test.mjs"), CHILD_TEST);
}

function createRepo(parent, name) {
  const repo = join(parent, name);
  mkdirSync(repo);
  git(repo, "init", "-q", "-b", "main");
  return repo;
}

// NODE_TEST_CONTEXT hace que el `node --test` anidado no lance sus ficheros de prueba.
function withoutTestContext(extra) {
  const env = { ...process.env, ...extra };
  delete env.NODE_TEST_CONTEXT;
  return env;
}

function repoGitEnv(repo) {
  return { GIT_DIR: join(repo, ".git"), GIT_INDEX_FILE: join(repo, ".git", "index") };
}

function repoState(repo) {
  const gitDir = join(repo, ".git");
  return {
    head: readFileSync(join(gitDir, "HEAD"), "utf8"),
    config: readFileSync(join(gitDir, "config"), "utf8"),
  };
}

function runNode(args, cwd, env) {
  return spawnSync(process.execPath, args, { cwd, env, encoding: "utf8", stdio: "pipe" });
}

const output = (res) => `${res.stdout}\n${res.stderr}`;

test(GATE_TEST, () => {
  const root = mkdtempSync(join(tmpdir(), "gate-env-"));
  try {
    createGateSandbox(root);
    const victim = createRepo(root, "victima");
    const before = repoState(victim);

    const res = runNode([join(root, "scripts", "quality-gate.mjs")], root, withoutTestContext(repoGitEnv(victim)));

    assert.equal(res.status, 0, output(res));
    assert.ok(existsSync(join(root, CHILD_MARKER)), `el test hijo no se ejecutó\n${output(res)}`);
    assert.deepEqual(repoState(victim), before);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// Simula lanzar este fichero dentro de un git hook: sus propias llamadas a git no deben tocar el repo heredado.
test("gate_test_no_toca_el_repo_git_del_entorno", () => {
  const root = mkdtempSync(join(tmpdir(), "gate-outer-"));
  try {
    const outer = createRepo(root, "exterior");
    const before = repoState(outer);
    const args = ["--test", `--test-name-pattern=^${GATE_TEST}$`, THIS_FILE];

    const res = runNode(args, root, withoutTestContext(repoGitEnv(outer)));

    assert.deepEqual(repoState(outer), before, output(res));
    assert.equal(res.status, 0, output(res));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
