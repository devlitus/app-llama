import { existsSync, readdirSync } from "node:fs";
import { join, relative, isAbsolute } from "node:path";
import { comparablePath, realPath } from "./real-path.mjs";
import { findRegistered, git, gitFetch, run, succeeds } from "./worktree-git.mjs";
import { parseBranch, WorktreeError } from "./worktree-names.mjs";

const SHORT_MEMORY = join("docs", "memory", "short");

function isInside(dir, parent) {
  const rel = relative(comparablePath(parent), comparablePath(dir));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

function requireRegistered(root, wtDir, slug) {
  const registered = findRegistered(root, wtDir);
  if (registered === undefined || !existsSync(wtDir)) {
    throw new WorktreeError(`no hay un worktree para '${slug}' en ${wtDir}. Revisa los existentes con: git worktree list`);
  }
  return registered;
}

function requireOutsideWorktree(cwd, wtDir) {
  if (isInside(cwd, wtDir)) {
    throw new WorktreeError(`el directorio actual está dentro de ${wtDir}: ejecuta ExitWorktree primero.`);
  }
}

function requireClean(wtDir) {
  if (git(wtDir, ["status", "--porcelain"]) !== "") {
    throw new WorktreeError(`${wtDir} tiene cambios sin commit: confírmalos o descártalos antes de borrarlo.`);
  }
}

// `git worktree remove` borra los ficheros ignorados sin avisar, y la memoria corta lo está.
function requireNoPendingMemory(wtDir) {
  const dir = join(wtDir, SHORT_MEMORY);
  const pending = existsSync(dir) && readdirSync(dir).some((name) => name.endsWith(".md"));
  if (pending) {
    throw new WorktreeError(`${dir} tiene sesiones sin volcar: bórralas con el reviewer (flush) antes de quitar el worktree. R11.`);
  }
}

// Devuelve el SHA comprobado: se borra la rama solo si sigue apuntando a él.
async function requireMerged(root, branch, fetch) {
  await fetch(root);
  const sha = git(root, ["rev-parse", "--verify", `refs/heads/${branch}`]);
  if (!succeeds(root, ["merge-base", "--is-ancestor", sha, "origin/main"])) {
    throw new WorktreeError(`la rama ${branch} no está fusionada en origin/main: no se borra nada.`);
  }
  return sha;
}

function removeFromGit(exec, root, wtDir, registered) {
  if (registered.locked) exec(root, ["worktree", "unlock", wtDir]);
  try {
    exec(root, ["worktree", "remove", wtDir]);
  } catch (error) {
    try {
      exec(root, ["worktree", "lock", "--reason", "remove falló", wtDir]);
    } catch {
      // Es best-effort: no debe tapar el error original.
    }
    throw new WorktreeError(
      `${error.message}. En Windows suele ser un fichero bloqueado (un .exe en marcha, un editor abierto en el worktree): ciérralo y repite. El worktree se ha conservado.`,
    );
  }
}

// update-ref con el SHA comprobado falla si la rama avanzó entre la comprobación y el borrado.
function deleteBranchIfUnchanged(exec, root, branch, sha) {
  try {
    exec(root, ["update-ref", "-d", `refs/heads/${branch}`, sha]);
  } catch (error) {
    throw new WorktreeError(
      `${error.message}. El worktree se eliminó, pero la rama ${branch} se conserva porque avanzó después de la comprobación: revísala con 'git log origin/main..${branch}' y, si ya no hace falta, bórrala con 'git branch -D ${branch}'.`,
    );
  }
}

function worktreeDir(root, slug) {
  try {
    // El slug se valida con la misma regla que las ramas: no puede escapar de .claude/worktrees.
    return join(root, ...parseBranch(`chore/${slug}`).dir.split("/"));
  } catch {
    throw new WorktreeError(`'${slug}' no sigue la forma NNN-slug (NNN de tres cifras, slug en minúsculas). R10.`);
  }
}

// `exec` solo se inyecta en las operaciones destructivas (unlock, remove, lock, update-ref, prune);
// las consultas van directas a git.
export async function removeWorktree({ root: givenRoot, slug, cwd: givenCwd = process.cwd(), fetch = gitFetch, exec = git }) {
  const root = realPath(givenRoot);
  const cwd = realPath(givenCwd);
  const wtDir = worktreeDir(root, slug);
  const registered = requireRegistered(root, wtDir, slug);
  const branch = registered.branch?.replace("refs/heads/", "");
  if (branch === undefined) throw new WorktreeError(`${wtDir} no tiene una rama asociada (HEAD suelto).`);

  requireOutsideWorktree(cwd, wtDir);
  requireClean(wtDir);
  requireNoPendingMemory(wtDir);
  const sha = await requireMerged(root, branch, fetch);

  removeFromGit(exec, root, wtDir, registered);
  deleteBranchIfUnchanged(exec, root, branch, sha);
  run(root, ["config", "--remove-section", `branch.${branch}`]);
  exec(root, ["worktree", "prune"]);
}
