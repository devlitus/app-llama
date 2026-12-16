import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { cleanEnv } from "./git-env.mjs";
import { parseBranch, WorktreeError } from "./worktree-names.mjs";

const SETTINGS_LOCAL = join(".claude", "settings.local.json");

// Sin las variables GIT_* heredadas: si no, un git hook haría operar sobre otro repositorio.
function run(cwd, args) {
  const res = spawnSync("git", args, { cwd, encoding: "utf8", env: cleanEnv() });
  return { ok: res.status === 0, out: (res.stdout ?? "").trim(), err: (res.stderr ?? "").trim() };
}

function git(cwd, args) {
  const res = run(cwd, args);
  if (!res.ok) throw new WorktreeError(`git ${args.join(" ")} falló: ${res.err}`);
  return res.out;
}

const succeeds = (cwd, args) => run(cwd, args).ok;

// El principal es el padre del directorio común de git, se lance desde donde se lance.
export function mainRoot(dir) {
  return resolve(dirname(git(dir, ["rev-parse", "--path-format=absolute", "--git-common-dir"])));
}

export function gitFetch(root) {
  git(root, ["fetch", "origin", "main"]);
}

function planRelPath(slug) {
  return `docs/plans/${slug}.md`;
}

function planIsReachable(root, { slug, branch, branchExists }) {
  const rel = planRelPath(slug);
  return (
    existsSync(join(root, rel)) ||
    succeeds(root, ["cat-file", "-e", `origin/main:${rel}`]) ||
    (branchExists && succeeds(root, ["cat-file", "-e", `${branch}:${rel}`]))
  );
}

function addWorktree(root, { branch, wtDir, branchExists }) {
  const args = branchExists
    ? ["worktree", "add", wtDir, branch]
    : ["worktree", "add", "-b", branch, wtDir, "origin/main"];
  git(root, args);
}

// El plan nace sin versionar en el principal: se mueve solo si el worktree no lo trae ya.
function movePlan(root, wtDir, slug) {
  const rel = join("docs", "plans", `${slug}.md`);
  const source = join(root, rel);
  const target = join(wtDir, rel);
  if (existsSync(target) || !existsSync(source)) return;
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(source, target);
  rmSync(source);
}

function copySettingsLocal(root, wtDir) {
  const source = join(root, SETTINGS_LOCAL);
  if (!existsSync(source)) return;
  const target = join(wtDir, SETTINGS_LOCAL);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(source, target);
}

function installDependencies(installDeps, wtDir) {
  try {
    installDeps(join(wtDir, "ui"));
  } catch (error) {
    throw new WorktreeError(
      `el worktree se ha creado en ${wtDir}, pero falló la instalación de dependencias (${error.message}). ` +
        `Repítela con: npm --prefix ui ci (desde ese directorio).`,
    );
  }
}

function parseWorktrees(porcelain) {
  return porcelain
    .split(/\r?\n\r?\n/)
    .filter(Boolean)
    .map((block) => {
      const lines = block.split(/\r?\n/);
      const value = (key) => lines.find((line) => line.startsWith(`${key} `))?.slice(key.length + 1);
      return {
        path: value("worktree"),
        branch: value("branch"),
        locked: lines.some((line) => line === "locked" || line.startsWith("locked ")),
      };
    });
}

// git imprime rutas con "/" y, en Windows, la capitalización de la unidad puede variar.
const samePath = (a, b) => resolve(a).toLowerCase() === resolve(b).toLowerCase();

function findRegistered(root, wtDir) {
  const list = parseWorktrees(git(root, ["worktree", "list", "--porcelain"]));
  return list.find((entry) => samePath(entry.path, wtDir));
}

function lockWorktree(root, wtDir, slug) {
  git(root, ["worktree", "lock", "--reason", `plan ${slug}`, wtDir]);
}

function checkExisting(registered, { branch, wtDir }) {
  if (registered === undefined) {
    throw new WorktreeError(`${wtDir} existe pero no es un worktree registrado de git: revísalo o bórralo a mano.`);
  }
  if (registered.branch !== `refs/heads/${branch}`) {
    const actual = registered.branch?.replace("refs/heads/", "") ?? "(HEAD suelto)";
    throw new WorktreeError(`${wtDir} ya es el worktree de ${actual}, no de ${branch}.`);
  }
  if (!isLiveWorktree(wtDir)) {
    throw new WorktreeError(
      `${wtDir} sigue registrado en git, pero su directorio ya no es un worktree válido. ` +
        `Recupéralo con: git worktree unlock "${wtDir}", git worktree prune y vuelve a lanzar create.`,
    );
  }
}

// Fuera de un worktree, git resolvería al repositorio principal y daría por bueno un directorio ajeno.
function isLiveWorktree(wtDir) {
  if (!existsSync(wtDir)) return false;
  const top = run(wtDir, ["rev-parse", "--show-toplevel"]);
  return top.ok && samePath(top.out, wtDir);
}

// Idempotente: tras un fallo a medias, relanzar completa solo lo que falta.
function finishSetup(root, wtDir, slug, locked) {
  movePlan(root, wtDir, slug);
  if (!existsSync(join(wtDir, SETTINGS_LOCAL))) copySettingsLocal(root, wtDir);
  if (!locked) lockWorktree(root, wtDir, slug);
}

export async function createWorktree({ root, branch, fetch = gitFetch, installDeps }) {
  const { slug, dir } = parseBranch(branch);
  const wtDir = join(root, ...dir.split("/"));
  const registered = findRegistered(root, wtDir);
  if (registered !== undefined || existsSync(wtDir)) {
    checkExisting(registered, { branch, wtDir });
    finishSetup(root, wtDir, slug, registered.locked);
    return { path: wtDir };
  }

  await fetch(root);
  const branchExists = succeeds(root, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`]);
  if (!planIsReachable(root, { slug, branch, branchExists })) {
    throw new WorktreeError(`no existe docs/plans/${slug}.md ni en el principal ni en origin/main: la rama debe corresponder a un plan. R10.`);
  }

  addWorktree(root, { branch, wtDir, branchExists });
  finishSetup(root, wtDir, slug, false);
  installDependencies(installDeps, wtDir);
  return { path: wtDir };
}
