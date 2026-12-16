import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HOOKS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", ".claude", "hooks");
const GUARD_SHELL = join(HOOKS_DIR, "guard-shell.mjs");
const STOP_GATE = join(HOOKS_DIR, "stop-gate.mjs");
const MEMORY_GATE = join(HOOKS_DIR, "memory-gate.mjs");
const LIB_URL = pathToFileURL(join(HOOKS_DIR, "lib.mjs"));

// Git exporta GIT_INDEX_FILE, GIT_DIR... dentro de sus hooks; si los tests los heredan,
// operan sobre el repositorio ajeno en lugar de sobre el temporal.
const REPO_ENV_VARS = new Set([
  "GIT_INDEX_FILE",
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_PREFIX",
  "GIT_COMMON_DIR",
  "GIT_OBJECT_DIRECTORY",
  "GIT_ALTERNATE_OBJECT_DIRECTORIES",
  "GIT_NAMESPACE",
  "GIT_CEILING_DIRECTORIES",
]);

function cleanEnv(extra = {}) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !REPO_ENV_VARS.has(name.toUpperCase())),
  );
  return { ...env, ...extra };
}

function git(cwd, ...args) {
  const res = spawnSync("git", args, { cwd, encoding: "utf8", env: cleanEnv() });
  assert.equal(res.status, 0, `git ${args.join(" ")}: ${res.stderr}`);
  return res.stdout.trim();
}

// Repo principal en `main` con un commit y un worktree enlazado en `branch`.
async function withWorktree(branch, body) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "hooks-wt-")));
  const main = join(base, "main");
  const wt = join(base, "wt");
  try {
    mkdirSync(main);
    git(main, "init", "-q", "-b", "main");
    git(main, "config", "user.email", "t@example.com");
    git(main, "config", "user.name", "t");
    git(main, "config", "core.hooksPath", ".githooks");
    writeFileSync(join(main, "README.md"), "x");
    git(main, "add", ".");
    git(main, "commit", "-q", "-m", "init");
    git(main, "worktree", "add", "-q", "-b", branch, wt);
    return await body({ main, wt, base });
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

function runHook(hook, { project, cwd, payload }) {
  return spawnSync(process.execPath, [hook], {
    input: JSON.stringify({ cwd, ...payload }),
    encoding: "utf8",
    env: cleanEnv({ CLAUDE_PROJECT_DIR: project, GIT_CEILING_DIRECTORIES: dirname(project) }),
  });
}

const bash = (command) => ({ tool_name: "Bash", tool_input: { command } });
const writePlan = (root, slug) => {
  mkdirSync(join(root, "docs", "plans"), { recursive: true });
  writeFileSync(join(root, "docs", "plans", `${slug}.md`), "# plan");
};

// workDir se ejecuta en este proceso: se acota la búsqueda de repos al padre de `project` y se
// retiran las variables de repo heredadas (p. ej. de un commit desde un worktree enlazado)
// mientras dura la llamada, para que ni un temporal dentro de otro repo ni el repo ajeno la contaminen.
async function loadWorkDir(project) {
  const env = {
    ...Object.fromEntries([...REPO_ENV_VARS].map((name) => [name, undefined])),
    CLAUDE_PROJECT_DIR: project,
    GIT_CEILING_DIRECTORIES: dirname(project),
  };
  const { workDir } = await withEnv(env, () => import(`${LIB_URL.href}?project=${encodeURIComponent(project)}`));
  return (input) => withEnvSync(env, () => workDir(input));
}

function setEnv(vars) {
  const previous = Object.fromEntries(Object.keys(vars).map((name) => [name, process.env[name]]));
  for (const [name, value] of Object.entries(vars)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  return () => {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  };
}

function withEnvSync(vars, fn) {
  const restore = setEnv(vars);
  try {
    return fn();
  } finally {
    restore();
  }
}

async function withEnv(vars, fn) {
  const restore = setEnv(vars);
  try {
    return await fn();
  } finally {
    restore();
  }
}

const same = (a, b) => assert.equal(resolve(a), resolve(b));

test("work_dir_usa_toplevel_del_cwd", () =>
  withWorktree("chore/001-x", async ({ main, wt }) => {
    mkdirSync(join(wt, "ui"));
    const workDir = await loadWorkDir(main);
    same(workDir({ cwd: join(wt, "ui") }), wt);
  }));

test("work_dir_sin_cwd_usa_project_dir", () =>
  withWorktree("chore/001-x", async ({ main }) => {
    const workDir = await loadWorkDir(main);
    same(workDir({}), main);
  }));

test("work_dir_cwd_fuera_de_repo_usa_project_dir", () =>
  withWorktree("chore/001-x", async ({ main, base }) => {
    const outside = join(base, "sin-git");
    mkdirSync(outside);
    const workDir = await loadWorkDir(main);
    same(workDir({ cwd: outside }), main);
  }));

const COMMIT = bash('git commit -m "chore: x"');

test("work_dir_ignora_git_dir_y_git_index_file_absolutos_heredados", () =>
  withWorktree("chore/001-x", async ({ main, wt }) => {
    mkdirSync(join(wt, "ui"));
    const gitDir = join(main, ".git");
    const workDir = await loadWorkDir(main);
    await withEnv({ GIT_DIR: gitDir, GIT_INDEX_FILE: join(gitDir, "index") }, () => {
      same(workDir({ cwd: join(wt, "ui") }), wt);
    });
  }));

test("entorno_con_git_index_file_heredado_no_rompe_los_tests", async () => {
  await withEnv({ GIT_INDEX_FILE: join(".git", "index") }, () =>
    withWorktree("chore/001-x", ({ main, wt }) => {
      writePlan(wt, "001-x");
      const result = runHook(GUARD_SHELL, { project: main, cwd: wt, payload: COMMIT });
      assert.equal(result.status, 0, result.stderr);
    }),
  );
});

test("guard_commit_en_worktree_con_plan_permitido", () =>
  withWorktree("chore/001-x", ({ main, wt }) => {
    writePlan(wt, "001-x");
    const result = runHook(GUARD_SHELL, { project: main, cwd: wt, payload: COMMIT });
    assert.equal(result.status, 0, result.stderr);
  }));

test("guard_commit_en_worktree_sin_plan_bloqueado", () =>
  withWorktree("chore/001-x", ({ main, wt }) => {
    writePlan(main, "001-x");
    const result = runHook(GUARD_SHELL, { project: main, cwd: wt, payload: COMMIT });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /R10/);
  }));

test("guard_commit_cwd_principal_en_main_bloqueado", () =>
  withWorktree("chore/001-x", ({ main, wt }) => {
    writePlan(wt, "001-x");
    const result = runHook(GUARD_SHELL, { project: main, cwd: main, payload: COMMIT });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /no se hacen commits en 'main'/);
  }));

test("guard_push_implicito_usa_rama_del_worktree", async () => {
  const push = bash("git push origin");
  await withWorktree("chore/001-x", ({ main, wt }) => {
    const result = runHook(GUARD_SHELL, { project: main, cwd: wt, payload: push });
    assert.equal(result.status, 0, result.stderr);
  });
  await withWorktree("tmp-b", ({ main, wt }) => {
    git(wt, "switch", "-q", "--detach");
    git(main, "switch", "-q", "-c", "chore/001-x");
    git(wt, "switch", "-q", "main");
    const result = runHook(GUARD_SHELL, { project: main, cwd: wt, payload: push });
    assert.equal(result.status, 2);
  });
});

function stubGate(root, exitCode) {
  mkdirSync(join(root, "scripts"), { recursive: true });
  writeFileSync(join(root, "scripts", "quality-gate.mjs"), `process.exit(${exitCode});\n`);
}

function touchUi(root) {
  mkdirSync(join(root, "ui"), { recursive: true });
  writeFileSync(join(root, "ui", "a.ts"), "x");
}

test("stop_gate_cambio_en_worktree_gate_rojo", () =>
  withWorktree("chore/001-x", ({ main, wt }) => {
    stubGate(wt, 1);
    touchUi(wt);
    const result = runHook(STOP_GATE, { project: main, cwd: wt, payload: {} });
    assert.equal(result.status, 2, result.stderr);
  }));

test("stop_gate_worktree_limpio_sale_0", () =>
  withWorktree("chore/001-x", ({ main, wt }) => {
    stubGate(main, 1);
    touchUi(main);
    const result = runHook(STOP_GATE, { project: main, cwd: wt, payload: {} });
    assert.equal(result.status, 0, result.stderr);
  }));

const subagentStop = { hook_event_name: "SubagentStop", agent_type: "developer", agent_id: "a1" };

test("memory_gate_stop_developer_sin_sesion_en_worktree", () =>
  withWorktree("chore/001-x", ({ main, wt }) => {
    const result = runHook(MEMORY_GATE, { project: main, cwd: wt, payload: subagentStop });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /sesión/);
  }));

test("memory_gate_stop_principal_en_main_pasa", () =>
  withWorktree("chore/001-x", ({ main }) => {
    const result = runHook(MEMORY_GATE, { project: main, cwd: main, payload: subagentStop });
    assert.equal(result.status, 0, result.stderr);
  }));
