// Decide si una palabra de shell, con comodines o variables, podría expandirse a un intérprete o a la CLI de la memoria.
// Se compara el patrón con los nombres reales: así se cubre cualquier posición de la palabra sin enumerar formas.
import { INTERPRETER_NAMES } from "./memory-inline.mjs";

const PATH_WORD = /^[a-z0-9_./~:@+=,!{}$%*?[\]-]+$/;
const EXPANSION_CHAR = /[*?[{$%]/;
const PURE_EXPANSION = /^(\$\{[^}]*\}|\$[a-z_][a-z0-9_]*|\$[0-9@*]|\$\(.*)$/;
const ASSIGNMENT = /^[a-z_][a-z0-9_]*=/;
// Palabras que preceden a una orden sin ser la orden: `if true; then $x …`, `{ $x …`, `f() { $x …`.
const COMMAND_KEYWORDS = new Set(["(", "{", "!", "if", "then", "do", "else", "elif", "while", "until", "function"]);
const FUNCTION_HEADER = /^[a-z_][a-z0-9_]*\(\)\{?$/;
// Envoltorios que ejecutan su argumento (con opciones y valores intercalados): `env -u X $x …`, `timeout 5 $x …`.
const COMMAND_WRAPPERS = new Set(["time", "env", "exec", "command", "builtin", "nice", "sudo", "doas", "timeout", "xargs", "nohup", "stdbuf", "setsid", "ionice"]);
const VARIABLE = /\$\{[^}]*\}|\$\([^)]*\)?|\$[a-z_][a-z0-9_]*|\$[0-9@*]|%[a-z_]+%/;
const CLI_NAME = "memory.mjs";
const SCRIPT_EXTENSION = /\.(mjs|cjs|js|ts)/;
const MIN_LITERALS_IN_CLI_GLOB = 3;
const GLOB_SYNTAX = /[*?[\]{},]/g;
const CONCRETE_INTERPRETERS = [...INTERPRETER_NAMES, "python3"].flatMap((name) => [name, `${name}.exe`]);

const escapeLiteral = (char) => char.replace(/[.+^$()|\\/\]{}[*?-]/g, "\\$&");

function isValidRegex(source) {
  try {
    new RegExp(source);
    return true;
  } catch {
    return false;
  }
}

// Una clase que no es regex válida (`[push-guard]`, `[z-a]`) vale por cualquier carácter. Es una sobreaproximación
// deliberada: la palabra puede coincidir con más nombres que en Bash, nunca con menos, así que no abre huecos.
function bracketClass(pattern, start) {
  const end = pattern.indexOf("]", start + 2);
  if (end === -1) return null;
  const body = pattern.slice(start + 1, end).replace(/^!/, "^").replaceAll("\\", "\\\\");
  const source = `[${body}]`;
  return { source: isValidRegex(source) ? source : ".", next: end + 1 };
}

function braceAlternatives(pattern, start) {
  const end = pattern.indexOf("}", start);
  if (end === -1) return null;
  const options = pattern.slice(start + 1, end).split(",").map((option) => [...option].map(escapeLiteral).join(""));
  return { source: `(?:${options.join("|")})`, next: end + 1 };
}

function groupAt(pattern, index) {
  if (pattern[index] === "[") return bracketClass(pattern, index);
  if (pattern[index] === "{") return braceAlternatives(pattern, index);
  return null;
}

const singleCharSource = (char) => (char === "*" ? ".*" : char === "?" ? "." : escapeLiteral(char));

function globToRegex(pattern) {
  let source = "";
  for (let i = 0; i < pattern.length; ) {
    const group = groupAt(pattern, i);
    source += group ? group.source : singleCharSource(pattern[i]);
    i = group ? group.next : i + 1;
  }
  return new RegExp(`^${source}$`);
}

// Una variable se sustituye por `*`: puede valer cualquier cosa.
function templateOf(word) {
  const component = word.slice(word.lastIndexOf("/") + 1);
  const global = new RegExp(VARIABLE.source, "g");
  return { template: component.replace(global, "*"), hasVariable: VARIABLE.test(component) };
}

const literalCount = (template) => template.replace(GLOB_SYNTAX, "").length;

export const isPathWithExpansion = (word) => PATH_WORD.test(word) && EXPANSION_CHAR.test(word);

/** La palabra, en posición de orden, podría ser `node`, `bash`… (`$x`, `${n}de`, `n?de`, `/usr/bin/n?de`). */
export function mayBeInterpreter(word) {
  if (word.startsWith("$(")) return true;
  if (!isPathWithExpansion(word)) return false;
  const { template, hasVariable } = templateOf(word);
  if (!hasVariable && literalCount(template) === 0) return false;
  const pattern = globToRegex(template);
  return CONCRETE_INTERPRETERS.some((name) => pattern.test(name));
}

/** La palabra, como argumento, podría ser la ruta de `memory.mjs` (`scripts/memor?.mjs`, `${M}y.mjs`, `$(…)`). */
export function mayBeCliPath(word) {
  if (word.includes("$(")) return true;
  if (!isPathWithExpansion(word)) return false;
  const { template, hasVariable } = templateOf(word);
  if (hasVariable) return SCRIPT_EXTENSION.test(template);
  return literalCount(template) >= MIN_LITERALS_IN_CLI_GLOB && globToRegex(template).test(CLI_NAME);
}

const isCommandHead = (word) => PURE_EXPANSION.test(word) || COMMAND_WRAPPERS.has(word);

/**
 * La orden del segmento es una expansión pura (`$x`) o un envoltorio, y tras una expansión pura algún argumento lleva
 * variables: pueden armar `node` y la ruta. Con una orden literal que no es envoltorio (`echo $A $B`) no se aplica.
 */
export function runsExpandedCommandWithVariables(words) {
  const head = words.findIndex(
    (word) => !ASSIGNMENT.test(word) && !COMMAND_KEYWORDS.has(word) && !FUNCTION_HEADER.test(word),
  );
  if (head === -1 || !isCommandHead(words[head])) return false;
  return words.slice(head).some((word, index, rest) => PURE_EXPANSION.test(word) && rest.slice(index + 1).some((next) => VARIABLE.test(next)));
}
