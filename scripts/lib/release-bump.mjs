// Lógica pura de Conventional Commits: parseo de mensajes y nivel de versión.

const SUBJECT =
  /^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\(([a-z0-9][a-z0-9-]*)\))?(!)?: (\S.*)$/;
const GIT_REVERT = /^Revert "(.+)"$/;
const BREAKING_FOOTER = /^BREAKING[ -]CHANGE: /;

const LEVEL_BY_TYPE = { feat: "minor", fix: "patch", perf: "patch", revert: "patch" };
const LEVEL_RANK = { patch: 1, minor: 2, major: 3 };

export function parseCommitMessage(message) {
  const [subject, ...body] = message.replace(/\r\n/g, "\n").split("\n");
  const revert = GIT_REVERT.exec(subject);
  if (revert) {
    return { type: "revert", scope: null, breaking: false, description: revert[1] };
  }
  const match = SUBJECT.exec(subject);
  if (!match) return null;
  const [, type, , scope, bang, description] = match;
  const breaking = Boolean(bang) || body.some((line) => BREAKING_FOOTER.test(line));
  return { type, scope: scope ?? null, breaking, description };
}

export function bumpLevel(parsed) {
  if (!parsed) return null;
  if (parsed.breaking) return "major";
  return LEVEL_BY_TYPE[parsed.type] ?? null;
}

export function highestBump(levels) {
  return levels
    .filter((level) => level !== null)
    .reduce((best, level) => (best === null || LEVEL_RANK[level] > LEVEL_RANK[best] ? level : best), null);
}

// Formato de entrada: `git log --format=%H%x00%B%x1e`.
export function parseGitLog(text) {
  return text
    .split("\x1e")
    .filter((chunk) => chunk.trim() !== "")
    .map((chunk) => {
      const separator = chunk.indexOf("\x00");
      return {
        sha: chunk.slice(0, separator).trim(),
        message: chunk.slice(separator + 1).trimEnd(),
      };
    });
}
