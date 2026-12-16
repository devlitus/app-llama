// Uso: node scripts/worktree.mjs create <tipo>/<NNN-slug>
import { spawnSync } from "node:child_process";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createWorktree, mainRoot } from "./lib/worktree-create.mjs";
import { WorktreeError } from "./lib/worktree-names.mjs";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));

function npmCi(uiDir) {
  const res = spawnSync("npm", ["ci"], { cwd: uiDir, stdio: "inherit", shell: process.platform === "win32" });
  if (res.status !== 0) throw new Error(`npm ci terminó con código ${res.status}`);
}

async function main(argv) {
  const [command, branch] = argv;
  if (command !== "create" || !branch) {
    throw new WorktreeError("uso: node scripts/worktree.mjs create <feat|fix|chore>/<NNN-slug>");
  }
  const { path } = await createWorktree({ root: mainRoot(SCRIPT_DIR), branch, installDeps: npmCi });
  console.log(path);
}

main(process.argv.slice(2)).catch((error) => {
  if (!(error instanceof WorktreeError)) throw error;
  console.error(error.message);
  process.exit(1);
});
