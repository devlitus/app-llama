import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { findRegistered, gitFetch, git, run, samePath, succeeds } from "./worktree-git.mjs";
import { realPath } from "./real-path.mjs";
import { parseBranch, WorktreeError } from "./worktree-names.mjs";

const SETTINGS_LOCAL = join(".claude", "settings.local.json");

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

// `root` en forma canónica: la ruta devuelta es la que git y el resto de herramientas ven.
export async function createWorktree({ root: givenRoot, branch, fetch = gitFetch, installDeps }) {
  const root = realPath(givenRoot);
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
