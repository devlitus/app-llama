// Lógica pura para fijar la versión de la app en Cargo.toml y Cargo.lock.

import { checkReleaseVersion } from "./release-version.mjs";

const VERSION_LINE = /^version = "[^"]*"/;
const NAME_LINE = /^name = "([^"]*)"\s*$/;

// Cada elemento conserva su terminador (`\n` o `\r\n`) para reescribir sin alterar el resto.
function splitLines(text) {
  return text.match(/[^\n]*\n|[^\n]+/g) ?? [];
}

function withVersion(line, version) {
  return line.replace(VERSION_LINE, `version = "${version}"`);
}

function assertValidVersion(version) {
  const error = checkReleaseVersion(version);
  if (error) throw new Error(error);
}

function isHeader(line) {
  return line.trimStart().startsWith("[");
}

function sectionVersionIndex(lines, header) {
  const start = lines.findIndex((line) => line.trimEnd() === header);
  if (start === -1) throw new Error(`falta la sección ${header}`);
  for (let index = start + 1; index < lines.length && !isHeader(lines[index]); index += 1) {
    if (VERSION_LINE.test(lines[index])) return index;
  }
  throw new Error(`falta la clave version en ${header}`);
}

export function setWorkspaceVersion(cargoToml, version) {
  assertValidVersion(version);
  const lines = splitLines(cargoToml);
  const index = sectionVersionIndex(lines, "[workspace.package]");
  lines[index] = withVersion(lines[index], version);
  return lines.join("");
}

function packageBlockStarts(lines) {
  return lines.flatMap((line, index) => (line.trimEnd() === "[[package]]" ? [index] : []));
}

function blockEnd(lines, start) {
  const next = lines.findIndex((line, index) => index > start && isHeader(line));
  return next === -1 ? lines.length : next;
}

function findMemberBlocks(lines, name) {
  return packageBlockStarts(lines).filter((start) => {
    const end = blockEnd(lines, start);
    return lines.slice(start + 1, end).some((line) => NAME_LINE.exec(line)?.[1] === name);
  });
}

function setBlockVersion(lines, start, version) {
  const end = blockEnd(lines, start);
  for (let index = start + 1; index < end; index += 1) {
    if (VERSION_LINE.test(lines[index])) {
      lines[index] = withVersion(lines[index], version);
      return;
    }
  }
  throw new Error(`el bloque del paquete en la línea ${start + 1} no tiene version`);
}

export function setLockVersions(lockText, packageNames, version) {
  assertValidVersion(version);
  const lines = splitLines(lockText);
  for (const name of packageNames) {
    const blocks = findMemberBlocks(lines, name);
    if (blocks.length !== 1) {
      throw new Error(`Cargo.lock debe tener exactamente un bloque "${name}", hay ${blocks.length}`);
    }
    setBlockVersion(lines, blocks[0], version);
  }
  return lines.join("");
}

// Intenta restaurar todos los ficheros aunque alguno falle; devuelve las rutas que no se pudieron.
function restoreAll(files, write) {
  return files.flatMap(({ path, original }) => {
    try {
      write(path, original);
      return [];
    } catch {
      return [path];
    }
  });
}

// Escribe todos los ficheros y verifica; si algo falla, deja todos como estaban.
export function writeAllOrRestore(files, { write, verify }) {
  try {
    for (const { path, updated } of files) write(path, updated);
    verify();
  } catch (error) {
    const unrestored = restoreAll(files, write);
    if (unrestored.length === 0) throw error;
    throw new Error(`${error.message}; no se pudo restaurar: ${unrestored.join(", ")}`, {
      cause: error,
    });
  }
}
