import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { cleanEnv } from "./git-env.mjs";
import { WorktreeError } from "./worktree-names.mjs";

// Sin las variables GIT_* heredadas: si no, un git hook haría operar sobre otro repositorio.
export function run(cwd, args) {
  const res = spawnSync("git", args, { cwd, encoding: "utf8", env: cleanEnv() });
  return { ok: res.status === 0, out: (res.stdout ?? "").trim(), err: (res.stderr ?? "").trim() };
}

export function git(cwd, args) {
  const res = run(cwd, args);
  if (!res.ok) throw new WorktreeError(`git ${args.join(" ")} falló: ${res.err}`);
  return res.out;
}

export const succeeds = (cwd, args) => run(cwd, args).ok;

// El principal es el padre del directorio común de git, se lance desde donde se lance.
export function mainRoot(dir) {
  return resolve(dirname(git(dir, ["rev-parse", "--path-format=absolute", "--git-common-dir"])));
}

export function gitFetch(root) {
  git(root, ["fetch", "origin", "main"]);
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
export const samePath = (a, b) => resolve(a).toLowerCase() === resolve(b).toLowerCase();

export function findRegistered(root, wtDir) {
  const list = parseWorktrees(git(root, ["worktree", "list", "--porcelain"]));
  return list.find((entry) => samePath(entry.path, wtDir));
}
