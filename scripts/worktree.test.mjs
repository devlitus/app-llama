import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanEnv } from "./lib/git-env.mjs";
import { parseBranch, WorktreeError } from "./lib/worktree-names.mjs";
import { createWorktree } from "./lib/worktree-create.mjs";
import { git as realGit, mainRoot, run } from "./lib/worktree-git.mjs";
import { removeWorktree } from "./lib/worktree-remove.mjs";
import { NO_SHORT_NAMES, shortPathOf } from "./lib/path-fixtures.mjs";
import { samePath } from "./lib/real-path.mjs";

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
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), "wt-create-")));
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
    assert.equal(samePath(second.path, first.path), true);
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
    assert.equal(samePath(mainRoot(root), root), true);
    assert.equal(samePath(mainRoot(join(path, "docs")), root), true);
  });
});

// Ejecuta el cuerpo con la forma 8.3 de `dir`; sin nombres cortos en el volumen, se salta el test.
async function withShort(t, dir, body) {
  const short = shortPathOf(dir);
  if (short === null) return t.skip(NO_SHORT_NAMES);
  return body(short);
}

test("main_root_desde_worktree_corto_devuelve_la_larga", async (t) => {
  await withRepo(async ({ root }) => {
    writePlan(root, "042-x");
    const { path } = await createWorktree({ root, branch: "chore/042-x", ...deps() });
    await withShort(t, join(path, "docs"), (short) => {
      assert.equal(mainRoot(short), realpathSync.native(root));
    });
  });
});

test("create_con_root_corto_devuelve_ruta_larga", async (t) => {
  await withRepo(async ({ root }) => {
    writePlan(root, "042-x");
    await withShort(t, root, async (short) => {
      const { path } = await createWorktree({ root: short, branch: "chore/042-x", ...deps() });
      assert.equal(path, join(realpathSync.native(root), ".claude", "worktrees", "042-x"));
    });
  });
});

test("create_con_root_corto_reconoce_worktree_existente", async (t) => {
  await withRepo(async ({ root }) => {
    writePlan(root, "042-x");
    await withShort(t, root, async (short) => {
      const d = deps();
      const first = await createWorktree({ root: short, branch: "chore/042-x", ...d });
      const second = await createWorktree({ root: short, branch: "chore/042-x", ...d });
      assert.equal(samePath(first.path, second.path), true);
      assert.equal(d.calls.install.length, 1);
    });
  });
});

// Fusiona la rama en origin/main con un merge commit, como hace el PR.
function mergeIntoOrigin(pusher, branch) {
  git(pusher, "fetch", "-q", "origin", branch);
  git(pusher, "merge", "-q", "--no-ff", "-m", "merge", "FETCH_HEAD");
  git(pusher, "push", "-q", "origin", "main");
}

async function openWorktree(root, slug = "042-x") {
  writePlan(root, slug);
  const { path } = await createWorktree({ root, branch: `chore/${slug}`, ...deps() });
  git(path, "add", "docs");
  git(path, "commit", "-q", "-m", "plan");
  return path;
}

const removal = (root, slug, overrides = {}) =>
  removeWorktree({ root, slug, cwd: root, fetch: realFetch, ...overrides });

test("elimina_worktree_y_rama_fusionada", async () => {
  await withRepo(async ({ root, pusher }) => {
    const path = await openWorktree(root);
    commitFile(path, "propio.txt", "p", "propio");
    git(path, "push", "-q", "origin", "chore/042-x");
    mergeIntoOrigin(pusher, "chore/042-x");

    const branchConfig = ["config", "--get-regexp", "^branch\\.chore/042-x"];
    assert.equal(run(root, branchConfig).ok, true);

    await removal(root, "042-x");
    assert.equal(existsSync(path), false);
    assert.equal(git(root, "branch", "--list", "chore/042-x"), "");
    assert.doesNotMatch(git(root, "worktree", "list", "--porcelain"), /042-x/);
    // Sale con código 1 si no queda ninguna clave: así se distingue de un fallo real.
    assert.deepEqual(run(root, branchConfig), { ok: false, out: "", err: "" });
  });
});

test("rama_sin_fusionar_no_borra_nada", async () => {
  await withRepo(async ({ root }) => {
    const path = await openWorktree(root);
    commitFile(path, "propio.txt", "p", "propio");
    await assert.rejects(removal(root, "042-x"), /fusionad/);
    assert.equal(existsSync(path), true);
    assert.match(git(root, "branch", "--list", "chore/042-x"), /chore\/042-x/);
    assert.match(git(root, "worktree", "list", "--porcelain"), /^locked plan 042-x$/m);
  });
});

test("cambios_sin_commit_no_borra_nada", async () => {
  await withRepo(async ({ root }) => {
    const path = await openWorktree(root);
    writeFileSync(join(path, "README.md"), "cambiado");
    await assert.rejects(removal(root, "042-x"), /sin commit/);
    assert.equal(existsSync(path), true);
  });
});

test("memoria_corta_pendiente_no_borra_nada", async () => {
  await withRepo(async ({ root }) => {
    const path = await openWorktree(root);
    // Como en el repo real, la memoria corta está ignorada.
    appendFileSync(join(root, ".git", "info", "exclude"), "docs/memory/short/\n");
    const shortDir = join(path, "docs", "memory", "short");
    mkdirSync(shortDir, { recursive: true });
    writeFileSync(join(shortDir, "s.md"), "sesion");
    await assert.rejects(removal(root, "042-x"), /R11/);
    assert.equal(existsSync(join(shortDir, "s.md")), true);
  });
});

test("worktree_inexistente_falla", async () => {
  await withRepo(async ({ root }) => {
    await assert.rejects(removal(root, "099-nada"), /git worktree list/);
  });
});

test("cwd_dentro_del_worktree_falla", async () => {
  await withRepo(async ({ root }) => {
    const path = await openWorktree(root);
    await assert.rejects(removal(root, "042-x", { cwd: join(path, "docs") }), /ExitWorktree/);
    assert.equal(existsSync(path), true);
  });
});

test("remove_cwd_corto_dentro_del_worktree_falla", async (t) => {
  await withRepo(async ({ root }) => {
    const path = await openWorktree(root);
    await withShort(t, path, async (short) => {
      await assert.rejects(removal(root, "042-x", { cwd: short }), /ExitWorktree/);
      assert.equal(existsSync(path), true);
    });
  });
});

test("remove_con_root_corto_elimina_worktree_fusionado", async (t) => {
  await withRepo(async (ctx) => {
    const path = await mergedWorktree(ctx);
    await withShort(t, ctx.root, async (short) => {
      await removal(short, "042-x", { cwd: short });
      assert.equal(existsSync(path), false);
      assert.equal(git(ctx.root, "branch", "--list", "chore/042-x"), "");
      assert.doesNotMatch(git(ctx.root, "worktree", "list", "--porcelain"), /042-x/);
    });
  });
});

test("fetch_se_llama_antes_de_comprobar_la_fusion", async () => {
  await withRepo(async ({ root }) => {
    const d = deps();
    const path = await openWorktree(root);
    await assert.rejects(removal(root, "042-x", { fetch: d.fetch }), /fusionad/);
    assert.equal(d.calls.fetch, 1);
    assert.equal(existsSync(path), true);
  });
});

async function mergedWorktree({ root, pusher }) {
  const path = await openWorktree(root);
  git(path, "push", "-q", "origin", "chore/042-x");
  mergeIntoOrigin(pusher, "chore/042-x");
  return path;
}

test("elimina_worktree_no_bloqueado", async () => {
  await withRepo(async (ctx) => {
    const path = await mergedWorktree(ctx);
    git(ctx.root, "worktree", "unlock", path);

    await removal(ctx.root, "042-x");
    assert.equal(existsSync(path), false);
    assert.equal(git(ctx.root, "branch", "--list", "chore/042-x"), "");
  });
});

// Dobla `git`: falla en los subcomandos indicados y delega en el real en el resto.
const failingOn = (failing, afterReal = () => {}) => (cwd, args) => {
  if (failing.includes(`${args[0]} ${args[1]}`)) throw new WorktreeError(`git ${args.join(" ")} falló: simulado`);
  const out = realGit(cwd, args);
  afterReal(args);
  return out;
};

test("remove_fallido_conserva_worktree_bloqueado_y_causa", async () => {
  await withRepo(async (ctx) => {
    const path = await mergedWorktree(ctx);
    const exec = failingOn(["worktree remove"]);
    await assert.rejects(removal(ctx.root, "042-x", { exec }), /simulado[\s\S]*Windows/);
    assert.equal(existsSync(path), true);
    assert.match(git(ctx.root, "branch", "--list", "chore/042-x"), /chore\/042-x/);
    assert.match(git(ctx.root, "worktree", "list", "--porcelain"), /^locked .*remove fall/m);
  });
});

test("remove_fallido_no_oculta_el_error_si_falla_el_bloqueo", async () => {
  await withRepo(async (ctx) => {
    await mergedWorktree(ctx);
    const exec = failingOn(["worktree remove", "worktree lock"]);
    await assert.rejects(removal(ctx.root, "042-x", { exec }), /git worktree remove .* falló: simulado/);
  });
});

test("rama_que_avanza_tras_comprobar_no_se_borra", async () => {
  await withRepo(async (ctx) => {
    await mergedWorktree(ctx);
    const advance = (args) => {
      if (args[0] === "worktree" && args[1] === "remove") git(ctx.root, "update-ref", "refs/heads/chore/042-x", "main");
    };
    await assert.rejects(removal(ctx.root, "042-x", { exec: failingOn([], advance) }), /se eliminó[\s\S]*chore\/042-x[\s\S]*avanzó[\s\S]*git branch -D/);
    assert.match(git(ctx.root, "branch", "--list", "chore/042-x"), /chore\/042-x/);
  });
});

test("slug_invalido_habla_del_slug", async () => {
  await withRepo(async ({ root }) => {
    await assert.rejects(removal(root, "Mal_Slug"), /'Mal_Slug' no sigue la forma NNN-slug/);
  });
});

// Copia el script a un repo temporal: así `mainRoot` resuelve ese repo y no el real.
function runCli(root, args) {
  const here = dirname(fileURLToPath(import.meta.url));
  mkdirSync(join(root, "scripts"), { recursive: true });
  cpSync(join(here, "worktree.mjs"), join(root, "scripts", "worktree.mjs"));
  cpSync(join(here, "lib"), join(root, "scripts", "lib"), { recursive: true });
  return spawnSync(process.execPath, [join(root, "scripts", "worktree.mjs"), ...args], {
    cwd: dirname(root),
    encoding: "utf8",
    env: cleanEnv(),
  });
}

test("cli_remove_fallido_sale_con_error_sin_traza", async () => {
  await withRepo(async ({ root }) => {
    const path = await openWorktree(root);
    writeFileSync(join(path, "README.md"), "cambiado");
    const res = runCli(root, ["remove", "042-x"]);
    assert.notEqual(res.status, 0);
    assert.doesNotMatch(res.stdout, /eliminado/);
    assert.match(res.stderr, /sin commit/);
    assert.doesNotMatch(res.stderr, /\n\s+at /);
    assert.equal(existsSync(path), true);
  });
});

test("cli_remove_correcto_informa_tras_borrar", async () => {
  await withRepo(async (ctx) => {
    const path = await mergedWorktree(ctx);
    const res = runCli(ctx.root, ["remove", "042-x"]);
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /worktree 042-x eliminado/);
    assert.equal(existsSync(path), false);
  });
});
