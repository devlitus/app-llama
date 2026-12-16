// Fuente única del nombre de rama de un plan (R10); la usan guard-shell y worktree.mjs.
export const BRANCH = /^(feat|fix|chore)\/(\d{3})-[a-z0-9]+(-[a-z0-9]+)*$/;

export const WORKTREES_DIR = ".claude/worktrees";

export class WorktreeError extends Error {
  constructor(message) {
    super(message);
    this.name = "WorktreeError";
  }
}

export function parseBranch(branch) {
  if (!BRANCH.test(branch)) {
    throw new WorktreeError(
      `la rama '${branch}' no sigue la forma feat|fix|chore/NNN-slug (NNN de tres cifras, slug en minúsculas). R10.`,
    );
  }
  const [type, slug] = branch.split("/");
  return { type, slug, dir: `${WORKTREES_DIR}/${slug}` };
}
