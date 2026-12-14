// Lógica pura de Conventional Commits: parseo de mensajes, nivel y cálculo de versión.

import { checkReleaseVersion } from "./release-version.mjs";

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
      // Parar es mejor que publicar con datos incompletos: el formato cambió o el mensaje contiene \x1e.
      if (separator === -1) {
        throw new Error(
          `entrada de git log sin separador NUL: ${JSON.stringify(chunk.trim().slice(0, 40))}`,
        );
      }
      return {
        sha: chunk.slice(0, separator).trim(),
        message: chunk.slice(separator + 1).trimEnd(),
      };
    });
}

export function compareVersions(a, b) {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) return left[index] - right[index];
  }
  return 0;
}

function parseTagVersion(tag) {
  if (!tag.startsWith("v")) return null;
  const version = tag.slice(1);
  return checkReleaseVersion(version) === null ? version : null;
}

export function latestTagVersion(tags) {
  return tags
    .map((tag) => ({ tag, version: parseTagVersion(tag) }))
    .filter((candidate) => candidate.version !== null)
    .reduce(
      (best, candidate) =>
        best === null || compareVersions(candidate.version, best.version) > 0 ? candidate : best,
      null,
    );
}

function bumpedParts([major, minor, patch], level) {
  // En 0.x un cambio incompatible sube el minor: pasar a 1.0.0 lo decide una persona.
  if (level === "major" && major > 0) return [major + 1, 0, 0];
  if (level === "major" || level === "minor") return [major, minor + 1, 0];
  return [major, minor, patch + 1];
}

export function applyBump(version, level) {
  if (!Object.hasOwn(LEVEL_RANK, level)) throw new Error(`nivel de versión desconocido: ${level}`);
  const next = bumpedParts(version.split(".").map(Number), level).join(".");
  const error = checkReleaseVersion(next);
  if (error) throw new Error(error);
  return next;
}

function firstRelease(baseVersion) {
  const error = checkReleaseVersion(baseVersion);
  if (error) throw new Error(`versión base inválida: ${error}`);
  return baseVersion;
}

function assertNewerThanExisting(version, allTags) {
  const latest = latestTagVersion(allTags);
  if (latest && compareVersions(version, latest.version) <= 0) {
    throw new Error(`la versión calculada v${version} no supera el tag existente ${latest.tag}`);
  }
}

export function planRelease({ reachableTags, allTags, baseVersion, messages }) {
  const previous = latestTagVersion(reachableTags);
  const bump = highestBump(messages.map((message) => bumpLevel(parseCommitMessage(message))));
  const previousTag = previous?.tag ?? null;
  if (bump === null) {
    const version = previous?.version ?? baseVersion;
    return { release: false, version, tag: `v${version}`, previousTag, bump };
  }
  const version = previous ? applyBump(previous.version, bump) : firstRelease(baseVersion);
  assertNewerThanExisting(version, allTags);
  return { release: true, version, tag: `v${version}`, previousTag, bump };
}

export function checkManualTag(tag, allTags) {
  const version = tag.startsWith("v") ? tag.slice(1) : null;
  if (version === null) return `el tag "${tag}" debe empezar por "v"`;
  const versionError = checkReleaseVersion(version);
  if (versionError) return `${tag}: ${versionError}`;
  const latest = latestTagVersion(allTags.filter((other) => other !== tag));
  if (latest && compareVersions(version, latest.version) <= 0) {
    return `el tag ${tag} no supera el tag existente ${latest.tag}`;
  }
  return null;
}

export function formatPlanOutput(plan) {
  return [
    `release=${plan.release}`,
    `version=${plan.version}`,
    `tag=${plan.tag}`,
    `previous_tag=${plan.previousTag ?? ""}`,
  ].join("\n");
}
