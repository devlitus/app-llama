// Detecta si un comando de shell menciona la memoria (docs/memory) o la CLI que la escribe, aunque esté ofuscado.
import { INTERPRETER, splitSegments } from "./memory-inline.mjs";
import { isPathWithExpansion, mayBeCliPath, mayBeInterpreter, runsExpandedCommandWithVariables } from "./shell-expansion.mjs";
import { withSubstitutedBackticks } from "./shell-substitution.mjs";

const P = "[a-z0-9_.-]";

const DOCS_WORD = new RegExp(`(?<!${P})docs(?=$|[/\\s;&|])`);
const MEMORY_WORD = new RegExp(`(?<!${P})memory(?!${P})`);
const MENTIONS = [
  new RegExp(`docs/memory(?!${P})`),
  { all: [DOCS_WORD, MEMORY_WORD] },
  /docs\/[^\s/;&|]*[*?[{]/,
  new RegExp(`[^\\s/;&|]*[*?[{][^\\s/;&|]*/memory(?!${P})`),
  new RegExp(`docs/m(e(m(o(r)?)?)?)?(?!${P})`),
  { all: [/\$[a-z_{(]|%[a-z_]+%/, { any: [DOCS_WORD, MEMORY_WORD] }] },
];
const CLI_MENTION = new RegExp(`(?<!${P})memory[.-]`);

function matches(pattern, text) {
  if (pattern instanceof RegExp) return pattern.test(text);
  if (pattern.all) return pattern.all.every((part) => matches(part, text));
  return pattern.any.some((part) => matches(part, text));
}

const stripDotSegments = (text) => text.replace(/(^|[/\s=])\.\//g, "$1");
const resolveParents = (text) => text.replace(/([^/\s]+)\/\.\.\//g, (whole, segment) => (segment === ".." ? whole : ""));

function normalizePath(text) {
  let current = text;
  for (;;) {
    const next = resolveParents(stripDotSegments(current.replace(/\/{2,}/g, "/")));
    if (next === current) return current;
    current = next;
  }
}

// `\` es separador en Windows (variante A) y escape en bash (variante B): basta con que una variante mencione la memoria.
function variantsOf(command) {
  const plain = command.toLowerCase().replace(/\\\r?\n/g, "").replace(/['"]/g, "");
  return [plain.replace(/\\/g, "/"), plain.replace(/\\/g, "")].map(normalizePath);
}

// Los paréntesis separan palabras en PowerShell (`node (Resolve-Path scripts/memor?.mjs)`).
const hasCliPath = (text) => text.split(/[\s()]+/).some(mayBeCliPath);

const afterLiteralInterpreter = (segment) => {
  const interpreter = INTERPRETER.exec(segment);
  return interpreter ? segment.slice(interpreter.index + interpreter[0].length) : null;
};

// Con un intérprete literal basta cualquier expansión en sus argumentos. Sin él, una palabra con expansión que pueda
// valer `node`/`bash` (en cualquier posición: tras `env -u X`, `command -p`, `f() {`…) seguida de una ruta que pueda
// valer `memory.mjs` se trata como un intérprete que ejecuta la CLI.
function segmentPassesExpansionToInterpreter(segment) {
  const rest = afterLiteralInterpreter(segment);
  if (rest !== null) return rest.includes("$(") || rest.split(/\s+/).some(isPathWithExpansion) || hasCliPath(rest);
  const words = segment.trim().split(/\s+/);
  return (
    runsExpandedCommandWithVariables(words) ||
    words.some((word, index) => mayBeInterpreter(word) && hasCliPath(words.slice(index + 1).join(" ")))
  );
}

// El nombre de la CLI construido con comodín o variable no contiene el literal `memory.`: se detecta por el patrón.
const mentionsCliByExpansionIn = (variant) => splitSegments(variant).some(segmentPassesExpansionToInterpreter);

// La comilla invertida solo cuenta como sustitución de comandos en este análisis; en el resto es texto (Markdown).
const mentionsCliByExpansion = (command) =>
  variantsOf(withSubstitutedBackticks(command)).some(mentionsCliByExpansionIn);
const mentionsCliLiterally = (command) => variantsOf(command).some((variant) => CLI_MENTION.test(variant));

export function mentionsCli(command) {
  return mentionsCliLiterally(command) || mentionsCliByExpansion(command);
}

export function touchesMemory(command) {
  return mentionsCli(command) || variantsOf(command).some((variant) => MENTIONS.some((mention) => matches(mention, variant)));
}
