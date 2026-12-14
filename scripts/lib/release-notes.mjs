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

const CODE_SPAN = /(`[^`]*`)/;
const MENTION = /(^|[^A-Za-z0-9_])@([A-Za-z0-9][A-Za-z0-9-]*(?:\/[A-Za-z0-9][A-Za-z0-9_.-]*)?)/g;

// Las menciones van como código para que GitHub no notifique a desconocidos.
export function escapeMentions(text) {
  return text
    .split(CODE_SPAN)
    .map((part, index) => (index % 2 === 1 ? part : part.replace(MENTION, "$1`@$2`")))
    .join("");
}

function formatEntry({ sha, parsed }) {
  const prefix = parsed.scope ? `**${parsed.scope}:** ` : "";
  return `- ${prefix}${escapeMentions(parsed.description)} (${sha.slice(0, SHA_LENGTH)})`;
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

function omittedLine(omitted) {
  return `- … y ${omitted} cambios más`;
}

function render(header, sections, omitted) {
  if (sections.length === 0 && omitted > 0) {
    return [header, omittedLine(omitted), RELEASE_NOTES_FOOTER].join("\n\n") + "\n";
  }
  const blocks = sections.map(({ title, lines }, index) => {
    const isLast = index === sections.length - 1;
    const withNote = omitted > 0 && isLast ? [...lines, omittedLine(omitted)] : lines;
    return [`## ${title}`, "", ...withNote].join("\n");
  });
  return [header, ...blocks, RELEASE_NOTES_FOOTER].join("\n\n") + "\n";
}

export function buildReleaseNotes({ commits, previousTag, maxLength = DEFAULT_MAX_LENGTH }) {
  const header = previousTag ? `Cambios desde ${previousTag}.` : "Primera release de app-llama.";
  const sections = groupBySection(publishableEntries(commits));
  const total = sections.reduce((sum, section) => sum + section.lines.length, 0);
  for (let kept = total; kept >= 0; kept -= 1) {
    const notes = render(header, keepFirst(sections, kept), total - kept);
    if (notes.length <= maxLength) return notes;
  }
  const minimum = render(header, [], total).length;
  throw new Error(
    `las notas de release ocupan como mínimo ${minimum} caracteres y superan el máximo de ${maxLength}`,
  );
}
