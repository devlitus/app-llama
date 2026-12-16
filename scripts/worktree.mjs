// Uso: node scripts/worktree.mjs create <tipo>/<NNN-slug> | remove <NNN-slug>
import { spawnSync } from "node:child_process";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createWorktree } from "./lib/worktree-create.mjs";
import { mainRoot } from "./lib/worktree-git.mjs";
import { removeWorktree } from "./lib/worktree-remove.mjs";
import { WorktreeError } from "./lib/worktree-names.mjs";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));

function npmCi(uiDir) {
  // Node rechaza lanzar npm.cmd sin shell (EINVAL) y avisa (DEP0190) si se pasan argumentos
  // con shell: por eso va un único comando fijo, sin datos externos.
  const res = spawnSync("npm ci", { cwd: uiDir, stdio: "inherit", shell: true });
  if (res.status !== 0) throw new Error(`npm ci terminó con código ${res.status}`);
}

const USAGE = "uso: node scripts/worktree.mjs create <feat|fix|chore>/<NNN-slug> | remove <NNN-slug>";

async function main(argv) {
  const [command, target] = argv;
  if (!target) throw new WorktreeError(USAGE);
  const root = mainRoot(SCRIPT_DIR);
  if (command === "create") {
    const { path } = await createWorktree({ root, branch: target, installDeps: npmCi });
    console.log(path);
  } else if (command === "remove") {
    await removeWorktree({ root, slug: target });
    console.log(`worktree ${target} eliminado`);
  } else {
    throw new WorktreeError(USAGE);
  }
}

main(process.argv.slice(2)).catch((error) => {
  if (!(error instanceof WorktreeError)) throw error;
  console.error(error.message);
  process.exit(1);
});
