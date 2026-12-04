// Notas de release: función pura que agrupa los commits publicables por tipo.

import { bumpLevel, parseCommitMessage } from "./release-bump.mjs";

export const RELEASE_NOTES_FOOTER =
  "Instaladores de Windows (.msi y -setup.exe) sin firmar: ver docs/instalacion-sin-firma.md. El .dmg de macOS solo se publica con tags manuales (docs/empaquetado.md).";

const DEFAULT_MAX_LENGTH = 125000;
const SHA_LENGTH = 7;

const SECTIONS = [
  { key: "breaking", title: "Cambios incompatibles" },
  { key: "feat", title: "Novedades" },
  { key: "fix", title: "Correcciones" },
  { key: "perf", title: "Rendimiento" },
  { key: "revert", title: "Reversiones" },
];

function sectionKey(parsed) {
  return parsed.breaking ? "breaking" : parsed.type;
}

function formatEntry({ sha, parsed }) {
  const prefix = parsed.scope ? `**${parsed.scope}:** ` : "";
  return `- ${prefix}${parsed.description} (${sha.slice(0, SHA_LENGTH)})`;
}

function publishableEntries(commits) {
  return commits
    .map(({ sha, message }) => ({ sha, parsed: parseCommitMessage(message) }))
    .filter(({ parsed }) => bumpLevel(parsed) !== null)
    .map((entry) => ({ key: sectionKey(entry.parsed), line: formatEntry(entry) }));
}

function groupBySection(entries) {
  return SECTIONS.map(({ key, title }) => ({
    title,
    lines: entries.filter((entry) => entry.key === key).map((entry) => entry.line),
  })).filter((section) => section.lines.length > 0);
}

function keepFirst(sections, count) {
  let remaining = count;
  return sections
    .map(({ title, lines }) => {
      const kept = lines.slice(0, remaining);
      remaining -= kept.length;
      return { title, lines: kept };
    })
    .filter((section) => section.lines.length > 0);
}

function render(header, sections, omitted) {
  const blocks = sections.map(({ title, lines }, index) => {
    const isLast = index === sections.length - 1;
    const withNote = omitted > 0 && isLast ? [...lines, `- … y ${omitted} cambios más`] : lines;
    return [`## ${title}`, "", ...withNote].join("\n");
  });
  return [header, ...blocks, RELEASE_NOTES_FOOTER].join("\n\n") + "\n";
}

export function buildReleaseNotes({ commits, previousTag, maxLength = DEFAULT_MAX_LENGTH }) {
  const header = previousTag ? `Cambios desde ${previousTag}.` : "Primera release de app-llama.";
  const sections = groupBySection(publishableEntries(commits));
  const total = sections.reduce((sum, section) => sum + section.lines.length, 0);
  for (let kept = total; kept > 0; kept -= 1) {
    const notes = render(header, keepFirst(sections, kept), total - kept);
    if (notes.length <= maxLength) return notes;
  }
  return render(header, [], 0);
}
