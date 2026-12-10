// Despoja el cuerpo de los heredocs que Bash solo trata como datos (`cat <<'TAG'`).
// La cabecera puede ir tras órdenes encadenadas con `&&` (`cd x && cat > f <<'EOF'`); el prefijo se conserva.
// Ante cualquier duda devuelve la orden intacta: el llamador la analizará entera.
import { parseCommandList } from "./shell-words.mjs";

// El delimitador debe ir entre comillas (Bash no expande el cuerpo) y no ser un here-string `<<<`.
const HEADER = /(?<!<)<<(-?)(['"])([A-Za-z0-9_]+)\2/;
// Si la línea anterior no está cerrada, `cat` podría ser un argumento o parte de una tubería.
const OPEN_ENDING = /[|&\\]\s*$/;

// `gh … --body-file -` lee el cuerpo como texto de la issue o del PR; nunca lo ejecuta.
function readsStdinAsBody(words) {
  const [flag, value] = words.slice(-2);
  return words[0] === "gh" && value === "-" && (flag === "--body-file" || flag === "-F");
}

function isDataConsumer(text) {
  const commands = parseCommandList(text);
  if (commands?.length !== 1) return false;
  const { words } = commands[0];
  return (words.length === 1 && words[0] === "cat") || readsStdinAsBody(words);
}

// `git commit -m "$(cat <<'EOF' … EOF\n)"`: el texto solo viaja como argumento de una orden que no lo ejecuta.
const SUBSTITUTION_HEAD = /^((?:git commit|echo|printf)(?: +[A-Za-z0-9_./=:,-]+)* +)"\$\(cat <<'([A-Za-z0-9_]+)'$/;
const SUBSTITUTION_TAIL = /^\)"([A-Za-z0-9_./=: -]*)$/;

function stripSubstitutedCatHeredoc(lines) {
  const head = SUBSTITUTION_HEAD.exec(lines[0]);
  if (head === null) return null;
  const end = findTerminator(lines, 1, head[2], false);
  const tail = end === -1 || end !== lines.length - 2 ? null : SUBSTITUTION_TAIL.exec(lines[end + 1]);
  return tail === null ? null : `${head[1]}""${tail[1]}`;
}

// Separa las órdenes encadenadas con `&&` (`cd x && ls`) de la última, que es la que lee el heredoc.
// Devuelve null si el prefijo no se puede analizar (el `&&` iría dentro de unas comillas) o contiene otro heredoc.
function splitChainedPrefix(before) {
  const cut = before.lastIndexOf("&&");
  if (cut === -1) return { prefix: "", consumer: before };
  const prefix = before.slice(0, cut);
  if (prefix.includes("<<") || parseCommandList(prefix) === null) return null;
  return { prefix, consumer: before.slice(cut + 2) };
}

// Devuelve la línea sin la cabecera, o null si no se puede garantizar que sea de datos.
function headerLineWithoutOperator(line, kept, header) {
  const rest = line.slice(header.index + header[0].length);
  const before = line.slice(0, header.index);
  // Con una tubería tras la cabecera, el cuerpo alimenta a la orden que sigue al terminador y esta sí se ejecuta.
  if (rest.includes("<<") || rest.includes("|")) return null;
  // Cada mitad debe cerrar sus propias comillas: si no, la cabecera estaría dentro de un texto entrecomillado.
  if (parseCommandList(before) === null || parseCommandList(rest) === null) return null;
  const chained = splitChainedPrefix(before);
  if (chained === null) return null;
  const stripped = `${before} ${rest}`;
  if (!isDataConsumer(`${chained.consumer} ${rest}`) || OPEN_ENDING.test(stripped)) return null;
  if (kept.length > 0 && OPEN_ENDING.test(kept[kept.length - 1])) return null;
  if (parseCommandList([...kept, stripped].join("\n")) === null) return null;
  return stripped;
}

function findTerminator(lines, from, tag, allowTabs) {
  const matches = (line) => (allowTabs ? line.replace(/^\t+/, "") : line) === tag;
  const offset = lines.slice(from).findIndex(matches);
  return offset === -1 ? -1 : from + offset;
}

/** Quita el cuerpo y el terminador de los heredocs de `cat` con delimitador entrecomillado. */
export function stripDataHeredocs(command) {
  if (command.includes("\r")) return command;
  const lines = command.split("\n");
  const substituted = stripSubstitutedCatHeredoc(lines);
  if (substituted !== null) return substituted;
  const kept = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.includes("<<")) {
      kept.push(line);
      i += 1;
      continue;
    }
    const header = HEADER.exec(line);
    if (header === null) return command;
    const stripped = headerLineWithoutOperator(line, kept, header);
    if (stripped === null) return command;
    const end = findTerminator(lines, i + 1, header[3], header[1] === "-");
    if (end === -1) return command;
    kept.push(stripped);
    i = end + 1;
  }
  return kept.join("\n");
}
