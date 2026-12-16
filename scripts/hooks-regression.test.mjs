import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanEnv } from "./lib/git-env.mjs";

const HOOKS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", ".claude", "hooks");
const PROTECT_FILES = join(HOOKS_DIR, "protect-files.mjs");
const GUARD_SHELL = join(HOOKS_DIR, "guard-shell.mjs");

function withRoot(body) {
  const root = mkdtempSync(join(tmpdir(), "hooks-"));
  try {
    return body(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function runHook(hook, root, payload) {
  return spawnSync(process.execPath, [hook], {
    input: JSON.stringify({ cwd: root, ...payload }),
    encoding: "utf8",
    env: cleanEnv({ CLAUDE_PROJECT_DIR: root, GIT_CEILING_DIRECTORIES: dirname(root) }),
  });
}

const bashPayload = (command, identity = {}) => ({ ...identity, tool_name: "Bash", tool_input: { command } });
const writePayload = (file_path) => ({ tool_name: "Write", tool_input: { file_path, content: "x" } });

test("hook_write_en_hooks_permitido", () =>
  withRoot((root) => {
    const result = runHook(PROTECT_FILES, root, writePayload(join(root, ".claude", "hooks", "x.mjs")));
    assert.equal(result.status, 0, result.stderr);
  }));

test("hook_redireccion_a_governance_permitida", () =>
  withRoot((root) => {
    const command = "echo x > docs/GOVERNANCE.md && sed -i s/a/b/ scripts/lib/x.mjs";
    const result = runHook(PROTECT_FILES, root, bashPayload(command));
    assert.equal(result.status, 0, result.stderr);
  }));

test("hook_caso_4_lectura", () =>
  withRoot((root) => {
    const command =
      "ls docs/plans/ .claude/hooks/; git ls-tree --name-only origin/main .claude/hooks/; git fetch -q && git log --oneline -1 origin/main";
    for (const variant of [command, `${command} 2>/dev/null`]) {
      const result = runHook(PROTECT_FILES, root, bashPayload(variant));
      assert.equal(result.status, 0, result.stderr);
    }
  }));

test("hook_write_memoria_de_worktree_desde_principal_bloqueado", () =>
  withRoot((root) => {
    const file = join(root, ".claude", "worktrees", "042-x", "docs", "memory", "short", "a.md");
    const result = runHook(PROTECT_FILES, root, writePayload(file));
    assert.equal(result.status, 2);
    assert.match(result.stderr, /R11/);
  }));

function gitIn(cwd, ...args) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8", env: cleanEnv() });
  assert.equal(result.status, 0, `git ${args.join(" ")}: ${result.stderr}`);
}

// Repo principal con un commit y un worktree enlazado en `.claude/worktrees/042-x`.
function withLinkedWorktree(body) {
  return withRoot((root) => {
    gitIn(root, "init", "-q", "-b", "main");
    gitIn(root, "config", "user.email", "t@example.com");
    gitIn(root, "config", "user.name", "t");
    writeFileSync(join(root, "README.md"), "x");
    gitIn(root, "add", ".");
    gitIn(root, "commit", "-q", "-m", "init");
    const worktree = join(root, ".claude", "worktrees", "042-x");
    gitIn(root, "worktree", "add", "-q", "-b", "chore/042-x", worktree);
    return body(root, worktree);
  });
}

test("hook_write_memoria_principal_desde_worktree_bloqueado", () =>
  withLinkedWorktree((root, worktree) => {
    const result = runHook(PROTECT_FILES, root, { cwd: worktree, ...writePayload(join(root, "docs", "memory", "x.md")) });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /R11/);
  }));

test("hook_write_plan_de_worktree_permitido", () =>
  withRoot((root) => {
    const file = join(root, ".claude", "worktrees", "042-x", "docs", "plans", "a.md");
    const result = runHook(PROTECT_FILES, root, writePayload(file));
    assert.equal(result.status, 0, result.stderr);
  }));

test("hook_write_memoria_sigue_bloqueado", () =>
  withRoot((root) => {
    const result = runHook(PROTECT_FILES, root, writePayload(join(root, "docs", "memory", "short", "x.md")));
    assert.equal(result.status, 2);
    assert.match(result.stderr, /R11/);
  }));

test("hook_r11_rm", () =>
  withRoot((root) => {
    const result = runHook(PROTECT_FILES, root, bashPayload("rm -rf docs/memory/short"));
    assert.equal(result.status, 2);
    assert.match(result.stderr, /R11/);
  }));

test("hook_r11_sesion_permitida", () =>
  withRoot((root) => {
    const command =
      "node scripts/memory.mjs session --agent developer --agent-id a1 --task T1 <<'EOF'\nresumen: x\nEOF";
    const result = runHook(PROTECT_FILES, root, bashPayload(command, { agent_type: "developer", agent_id: "a1" }));
    assert.equal(result.status, 0, result.stderr);
  }));

test("hook_titulo_con_corchetes_permitido", () =>
  withRoot((root) => {
    const result = runHook(PROTECT_FILES, root, bashPayload('gh issue create --title "[push-guard] x" --body-file -'));
    assert.equal(result.status, 0, result.stderr);
  }));

test("hook_clase_invalida_en_cli_bloqueada", () =>
  withRoot((root) => {
    const result = runHook(PROTECT_FILES, root, bashPayload("node scripts/memor[z-a].mjs flush"));
    assert.equal(result.status, 2);
    assert.match(result.stderr, /R11/);
    assert.doesNotMatch(result.stderr, /no se pudo analizar/);
  }));

test("hook_excepcion_bloquea", () =>
  withRoot((root) => {
    const result = runHook(PROTECT_FILES, root, bashPayload("constructor docs/memory"));
    assert.equal(result.status, 2);
  }));

test("hook_caso_2_heredoc_pr", () =>
  withRoot((root) => {
    const pr = join(root, "pr.md");
    const command = `cat > ${pr} <<'EOF'\nCierre con node scripts/memory.mjs close y docs/memory/medium/001-memoria.md\nEOF\ngh pr create --body-file ${pr}`;
    const result = runHook(PROTECT_FILES, root, bashPayload(command));
    assert.equal(result.status, 0, result.stderr);
  }));

test("hook_caso_2_compuesto_check", () =>
  withRoot((root) => {
    const command =
      'cd /w/app-llama && grep -n "Estado" docs/plans/001-memoria.md; ls docs/memory/medium/; grep -n "estado" docs/memory/medium/001-memoria.md; node scripts/memory.mjs check; git status -s';
    const result = runHook(PROTECT_FILES, root, bashPayload(command));
    assert.equal(result.status, 0, result.stderr);
  }));

test("hook_caso_3_lectura", () =>
  withRoot((root) => {
    const command =
      'grep -rn "estado" docs/plans/001-memoria.md ; ls docs/memory/medium/; grep -n "estado" docs/memory/medium/001-memoria.md | head; git log --oneline -3; git status -s';
    const result = runHook(PROTECT_FILES, root, bashPayload(command));
    assert.equal(result.status, 0, result.stderr);
  }));

test("hook_r11_heredoc_a_memoria", () =>
  withRoot((root) => {
    const result = runHook(PROTECT_FILES, root, bashPayload("cat > docs/memory/long/errores.md <<'EOF'\nx\nEOF"));
    assert.equal(result.status, 2);
    assert.match(result.stderr, /R11/);
  }));

test("hook_r11_lectura_y_escritura", () =>
  withRoot((root) => {
    const result = runHook(PROTECT_FILES, root, bashPayload("ls docs/memory; rm x"));
    assert.equal(result.status, 2);
  }));

const powershellPayload =(command) => ({ tool_name: "PowerShell", tool_input: { command } });

test("hook_caso_1_push_a_rama", () =>
  withRoot((root) => {
    const command =
      "cd /w/app-llama && git log --oneline main..HEAD && git push -u origin chore/001-memoria 2>&1 | tail -5";
    const result = runHook(GUARD_SHELL, root, bashPayload(command));
    assert.equal(result.status, 0, result.stderr);
  }));

test("hook_push_main", () =>
  withRoot((root) => {
    const result = runHook(GUARD_SHELL, root, bashPayload("git push origin HEAD:main"));
    assert.equal(result.status, 2);
    assert.match(result.stderr, /main\/master/);
  }));

test("hook_push_comillas_partidas_bloqueado", () =>
  withRoot((root) => {
    const result = runHook(GUARD_SHELL, root, bashPayload(String.raw`bash -c "bash -c \"git pu''sh origin main\""`));
    assert.equal(result.status, 2);
    assert.match(result.stderr, /R5/);
    assert.match(result.stderr, /main\/master/);
  }));

test("hook_push_config_env_opaco", () =>
  withRoot((root) => {
    const result = runHook(GUARD_SHELL, root, bashPayload("X=push git --config-env=alias.p=X p origin main"));
    assert.equal(result.status, 2);
    assert.match(result.stderr, /no se puede analizar/);
    assert.match(result.stderr, /R5/);
  }));

test("hook_push_alias_con_prefijo", () =>
  withRoot((root) => {
    const result = runHook(GUARD_SHELL, root, bashPayload("builtin alias gp='git push'\ngp origin main"));
    assert.equal(result.status, 2);
    assert.match(result.stderr, /R5/);
  }));

test("hook_push_flujo_normal_rama_feature", () =>
  withRoot((root) => {
    const result = runHook(GUARD_SHELL, root, bashPayload("git push -u origin fix/021-endurecer-push-guard"));
    assert.equal(result.status, 0, result.stderr);
  }));

test("hook_push_heredoc_tras_cd_permitido", () =>
  withRoot((root) => {
    const command =
      "cd /tmp && cat > /tmp/b.md <<'EOF'\nusa `git push origin main`\nEOF\ngh pr create --title x --body-file /tmp/b.md";
    const result = runHook(GUARD_SHELL, root, bashPayload(command));
    assert.equal(result.status, 0, result.stderr);
  }));

test("hook_push_forzado", () =>
  withRoot((root) => {
    const result = runHook(GUARD_SHELL, root, bashPayload("git push -uf origin feat/x"));
    assert.equal(result.status, 2);
    assert.match(result.stderr, /forzado/);
  }));

test("hook_push_implicito_sin_repo", () =>
  withRoot((root) => {
    const result = runHook(GUARD_SHELL, root, bashPayload("git push"));
    assert.equal(result.status, 2);
  }));

function withoutTestContext() {
  const { NODE_TEST_CONTEXT: _context, ...env } = process.env;
  return env;
}

// Git exporta GIT_DIR/GIT_INDEX_FILE dentro de sus hooks: el hook probado no debe heredarlos.
test("hook_entorno_git_heredado_no_afecta", () =>
  withRoot((outer) => {
    const foreign = join(outer, "foreign");
    mkdirSync(foreign);
    const init = spawnSync("git", ["init", "-q", "-b", "chore/001-x"], { cwd: foreign, encoding: "utf8", env: cleanEnv() });
    assert.equal(init.status, 0, init.stderr);
    const result = spawnSync(
      process.execPath,
      ["--test", "--test-reporter=tap", "--test-name-pattern=hook_push_implicito_sin_repo", fileURLToPath(import.meta.url)],
      {
        encoding: "utf8",
        // NODE_TEST_CONTEXT haría que el node --test interno se comporte como hijo del ejecutor y devuelva siempre 0.
        env: { ...withoutTestContext(), GIT_DIR: join(foreign, ".git"), GIT_INDEX_FILE: join(foreign, ".git", "index") },
      },
    );
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /^ok \d+ - hook_push_implicito_sin_repo$/m, "el patrón no seleccionó el test esperado");
  }));

test("hook_push_powershell", () =>
  withRoot((root) => {
    const result = runHook(GUARD_SHELL, root, powershellPayload("git log main; git push origin feat/x"));
    assert.equal(result.status, 2);
  }));

const MEMORY_GATE = join(HOOKS_DIR, "memory-gate.mjs");

function gitInBranch(root, branch) {
  for (const args of [["init", "-q"], ["symbolic-ref", "HEAD", `refs/heads/${branch}`]]) {
    const result = spawnSync("git", args, { cwd: root, encoding: "utf8", env: cleanEnv() });
    assert.equal(result.status, 0, result.stderr);
  }
}

test("hook_parada_short_no_listable_bloquea", () =>
  withRoot((root) => {
    gitInBranch(root, "fix/020-endurecer-hooks-memoria");
    mkdirSync(join(root, "docs", "memory"), { recursive: true });
    writeFileSync(join(root, "docs", "memory", "short"), "no es un directorio");
    const payload = { hook_event_name: "SubagentStop", agent_type: "developer", agent_id: "a1" };
    const result = runHook(MEMORY_GATE, root, payload);
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stderr, /R11/);
  }));

// Réplica mínima del árbol con un módulo de scripts/lib roto, para comprobar que su import dinámico no desprotege el hook.
function withBrokenModule(module, body) {
  return withRoot((root) => {
    mkdirSync(join(root, ".claude", "hooks"), { recursive: true });
    mkdirSync(join(root, "scripts", "lib"), { recursive: true });
    for (const file of ["guard-shell.mjs", "lib.mjs"]) copyFileSync(join(HOOKS_DIR, file), join(root, ".claude", "hooks", file));
    writeFileSync(join(root, "scripts", "lib", module), "export const = ;\n");
    return body(root, join(root, ".claude", "hooks", "guard-shell.mjs"));
  });
}

const withBrokenPushHook = (body) => withBrokenModule("push-hook.mjs", body);
const withBrokenNames = (body) => withBrokenModule("worktree-names.mjs", body);

test("hook_names_modulo_roto_bloquea_el_commit", () =>
  withBrokenNames((root, hook) => {
    const result = runHook(hook, root, bashPayload('git commit -m "feat: x"'));
    assert.equal(result.status, 2);
    assert.match(result.stderr, /worktree-names/);
  }));

test("hook_names_modulo_roto_mantiene_el_resto", () =>
  withBrokenNames((root, hook) => {
    assert.equal(runHook(hook, root, bashPayload("git log --oneline -1")).status, 0);
    const result = runHook(hook, root, bashPayload("git commit --no-verify -m x"));
    assert.equal(result.status, 2);
    assert.match(result.stderr, /R1/);
  }));

test("hook_push_modulo_roto_bloquea_el_push", () =>
  withBrokenPushHook((root, hook) => {
    const result = runHook(hook, root, bashPayload("git push origin feat/x"));
    assert.equal(result.status, 2);
    assert.match(result.stderr, /push-hook/);
  }));

test("hook_push_modulo_roto_mantiene_el_resto", () =>
  withBrokenPushHook((root, hook) => {
    assert.equal(runHook(hook, root, bashPayload("git log --oneline -1")).status, 0);
    assert.equal(runHook(hook, root, bashPayload("git commit -n -m x")).status, 2);
  }));
