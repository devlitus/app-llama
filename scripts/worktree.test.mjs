import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanEnv } from "./lib/git-env.mjs";
import { parseBranch } from "./lib/worktree-names.mjs";
import { createWorktree, mainRoot } from "./lib/worktree-create.mjs";

function git(cwd, ...args) {
  const res = spawnSync("git", args, { cwd, encoding: "utf8", env: cleanEnv() });
  assert.equal(res.status, 0, `git ${args.join(" ")}: ${res.stderr}`);
  return res.stdout.trim();
}

const commitFile = (repo, name, content, message) => {
  writeFileSync(join(repo, name), content);
  git(repo, "add", name);
  git(repo, "commit", "-q", "-m", message);
};

// Principal con un origin bare local. `origin/main` queda un commit por delante de `main`.
async function withRepo(body) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "wt-create-")));
  const origin = join(base, "origin.git");
  const root = join(base, "main");
  const pusher = join(base, "pusher");
  try {
    git(base, "init", "-q", "--bare", "-b", "main", origin);
    mkdirSync(root);
    git(root, "init", "-q", "-b", "main");
    git(root, "config", "user.email", "t@example.com");
    git(root, "config", "user.name", "t");
    commitFile(root, "README.md", "x", "init");
    git(root, "remote", "add", "origin", origin);
    git(root, "push", "-q", "origin", "main");
    git(base, "clone", "-q", origin, pusher);
    git(pusher, "config", "user.email", "t@example.com");
    git(pusher, "config", "user.name", "t");
    commitFile(pusher, "nuevo.txt", "n", "adelantado");
    git(pusher, "push", "-q", "origin", "main");
    return await body({ root, origin, pusher, base });
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

const realFetch = (root) => git(root, "fetch", "-q", "origin", "main");
const writePlan = (root, slug, content = "# plan") => {
  mkdirSync(join(root, "docs", "plans"), { recursive: true });
  writeFileSync(join(root, "docs", "plans", `${slug}.md`), content);
};

function deps(overrides = {}) {
  const calls = { install: [], fetch: 0 };
  return {
    calls,
    fetch: (root) => {
      calls.fetch += 1;
      realFetch(root);
    },
    installDeps: (dir) => calls.install.push(dir),
    ...overrides,
  };
}

const wtPath = (root, slug) => join(root, ".claude", "worktrees", slug);

test("parse_branch_valida", () => {
  assert.deepEqual(parseBranch("feat/007-biblioteca-gguf"), {
    type: "feat",
    slug: "007-biblioteca-gguf",
    dir: ".claude/worktrees/007-biblioteca-gguf",
  });
});

test("parse_branch_rechaza_tipo_y_numero", () => {
  for (const branch of ["feature/42-x", "chore/42-x", "chore/042-X", "chore/042-"]) {
    assert.throws(() => parseBranch(branch), /feat\|fix\|chore\/NNN-slug/, branch);
  }
});

test("crea_desde_origin_main", async () => {
  await withRepo(async ({ root }) => {
    writePlan(root, "042-x");
    const d = deps();
    const { path } = await createWorktree({ root, branch: "chore/042-x", ...d });
    assert.equal(path, wtPath(root, "042-x"));
    assert.equal(git(path, "rev-parse", "HEAD"), git(root, "rev-parse", "origin/main"));
    assert.notEqual(git(root, "rev-parse", "main"), git(path, "rev-parse", "HEAD"));
    assert.equal(git(path, "branch", "--show-current"), "chore/042-x");
    assert.deepEqual(d.calls.install, [join(path, "ui")]);
  });
});

test("mueve_el_plan_al_worktree", async () => {
  await withRepo(async ({ root }) => {
    writePlan(root, "042-x", "contenido intacto");
    const { path } = await createWorktree({ root, branch: "chore/042-x", ...deps() });
    assert.equal(readFileSync(join(path, "docs", "plans", "042-x.md"), "utf8"), "contenido intacto");
    assert.equal(existsSync(join(root, "docs", "plans", "042-x.md")), false);
  });
});

test("plan_ya_en_origin_main_no_mueve_nada", async () => {
  await withRepo(async ({ root, pusher }) => {
    mkdirSync(join(pusher, "docs", "plans"), { recursive: true });
    commitFile(pusher, "docs/plans/042-x.md", "# versionado", "plan");
    git(pusher, "push", "-q", "origin", "main");
    const { path } = await createWorktree({ root, branch: "chore/042-x", ...deps() });
    assert.equal(readFileSync(join(path, "docs", "plans", "042-x.md"), "utf8"), "# versionado");
    assert.equal(git(root, "status", "--porcelain", "--", "docs"), "");
  });
});

test("sin_plan_falla_sin_efectos", async () => {
  await withRepo(async ({ root }) => {
    await assert.rejects(createWorktree({ root, branch: "chore/042-x", ...deps() }), /R10/);
    assert.equal(git(root, "branch", "--list", "chore/042-x"), "");
    assert.equal(existsSync(wtPath(root, "042-x")), false);
  });
});

test("nombre_invalido_falla_sin_efectos", async () => {
  await withRepo(async ({ root }) => {
    const d = deps();
    await assert.rejects(createWorktree({ root, branch: "feature/42-x", ...d }), /feat\|fix\|chore/);
    assert.equal(d.calls.fetch, 0);
    assert.equal(existsSync(join(root, ".claude")), false);
  });
});

test("reabre_rama_existente", async () => {
  await withRepo(async ({ root }) => {
    git(root, "switch", "-q", "-c", "chore/042-x");
    commitFile(root, "propio.txt", "p", "propio");
    const tip = git(root, "rev-parse", "HEAD");
    git(root, "switch", "-q", "main");
    writePlan(root, "042-x");
    const { path } = await createWorktree({ root, branch: "chore/042-x", ...deps() });
    assert.equal(git(path, "rev-parse", "HEAD"), tip);
    assert.equal(git(root, "branch", "--list", "chore/*").replace(/[*+ ]/g, ""), "chore/042-x");
  });
});

test("worktree_existente_devuelve_ruta", async () => {
  await withRepo(async ({ root }) => {
    writePlan(root, "042-x");
    const d = deps();
    const first = await createWorktree({ root, branch: "chore/042-x", ...d });
    const second = await createWorktree({ root, branch: "chore/042-x", ...d });
    assert.equal(second.path, first.path);
    assert.equal(d.calls.install.length, 1);
  });
});

test("copia_settings_local_si_existe", async () => {
  await withRepo(async ({ root }) => {
    writePlan(root, "042-x");
    const sin = await createWorktree({ root, branch: "chore/042-x", ...deps() });
    assert.equal(existsSync(join(sin.path, ".claude", "settings.local.json")), false);

    writePlan(root, "043-y");
    mkdirSync(join(root, ".claude"), { recursive: true });
    writeFileSync(join(root, ".claude", "settings.local.json"), '{"a":1}');
    const con = await createWorktree({ root, branch: "chore/043-y", ...deps() });
    assert.equal(readFileSync(join(con.path, ".claude", "settings.local.json"), "utf8"), '{"a":1}');
  });
});

test("deja_el_worktree_bloqueado", async () => {
  await withRepo(async ({ root }) => {
    writePlan(root, "042-x");
    await createWorktree({ root, branch: "chore/042-x", ...deps() });
    assert.match(git(root, "worktree", "list", "--porcelain"), /^locked plan 042-x$/m);
  });
});

test("fallo_de_installdeps_conserva_worktree_y_avisa", async () => {
  await withRepo(async ({ root }) => {
    writePlan(root, "042-x");
    const installDeps = () => {
      throw new Error("sin red");
    };
    await assert.rejects(
      createWorktree({ root, branch: "chore/042-x", ...deps({ installDeps }) }),
      /npm --prefix ui ci/,
    );
    assert.equal(existsSync(wtPath(root, "042-x")), true);
  });
});

test("reabre_rama_con_el_plan_solo_en_la_rama", async () => {
  await withRepo(async ({ root }) => {
    git(root, "switch", "-q", "-c", "chore/042-x");
    mkdirSync(join(root, "docs", "plans"), { recursive: true });
    commitFile(root, "docs/plans/042-x.md", "# en la rama", "plan");
    git(root, "switch", "-q", "main");
    assert.equal(existsSync(join(root, "docs", "plans", "042-x.md")), false);
    const { path } = await createWorktree({ root, branch: "chore/042-x", ...deps() });
    assert.equal(readFileSync(join(path, "docs", "plans", "042-x.md"), "utf8"), "# en la rama");
  });
});

test("directorio_no_registrado_falla_sin_tocarlo", async () => {
  await withRepo(async ({ root }) => {
    writePlan(root, "042-x");
    mkdirSync(wtPath(root, "042-x"), { recursive: true });
    const d = deps();
    await assert.rejects(createWorktree({ root, branch: "chore/042-x", ...d }), /no es un worktree/);
    assert.equal(d.calls.install.length, 0);
    assert.equal(git(root, "branch", "--list", "chore/042-x"), "");
    assert.equal(existsSync(join(root, "docs", "plans", "042-x.md")), true);
  });
});

test("worktree_de_otra_rama_falla_sin_tocarlo", async () => {
  await withRepo(async ({ root }) => {
    writePlan(root, "043-y");
    const { path } = await createWorktree({ root, branch: "feat/043-y", ...deps() });
    const d = deps();
    await assert.rejects(createWorktree({ root, branch: "fix/043-y", ...d }), /feat\/043-y/);
    assert.equal(d.calls.install.length, 0);
    assert.equal(git(path, "branch", "--show-current"), "feat/043-y");
    assert.equal(git(root, "branch", "--list", "fix/043-y"), "");
  });
});

test("relanzar_completa_los_pasos_que_faltan", async () => {
  await withRepo(async ({ root }) => {
    mkdirSync(join(root, ".claude"), { recursive: true });
    writeFileSync(join(root, ".claude", "settings.local.json"), '{"a":1}');
    writePlan(root, "042-x");
    const d = deps();
    const { path } = await createWorktree({ root, branch: "chore/042-x", ...d });
    git(root, "worktree", "unlock", path);
    rmSync(join(path, ".claude", "settings.local.json"));
    rmSync(join(path, "docs", "plans", "042-x.md"));
    writePlan(root, "042-x", "# pendiente");

    await createWorktree({ root, branch: "chore/042-x", ...d });
    assert.match(git(root, "worktree", "list", "--porcelain"), /^locked plan 042-x$/m);
    assert.equal(readFileSync(join(path, ".claude", "settings.local.json"), "utf8"), '{"a":1}');
    assert.equal(readFileSync(join(path, "docs", "plans", "042-x.md"), "utf8"), "# pendiente");
    assert.equal(existsSync(join(root, "docs", "plans", "042-x.md")), false);
    assert.equal(d.calls.install.length, 1);
  });
});

test("worktree_registrado_sin_directorio_falla_sin_recrearlo", async () => {
  await withRepo(async ({ root }) => {
    mkdirSync(join(root, ".claude"), { recursive: true });
    writeFileSync(join(root, ".claude", "settings.local.json"), '{"a":1}');
    writePlan(root, "042-x");
    const { path } = await createWorktree({ root, branch: "chore/042-x", ...deps() });
    rmSync(path, { recursive: true, force: true });

    await assert.rejects(
      createWorktree({ root, branch: "chore/042-x", ...deps() }),
      /git worktree unlock .*git worktree prune/s,
    );
    assert.equal(existsSync(path), false);
  });
});

test("main_root_desde_un_worktree_devuelve_el_principal", async () => {
  await withRepo(async ({ root }) => {
    writePlan(root, "042-x");
    const { path } = await createWorktree({ root, branch: "chore/042-x", ...deps() });
    assert.equal(mainRoot(root), root);
    assert.equal(mainRoot(join(path, "docs")), root);
  });
});
