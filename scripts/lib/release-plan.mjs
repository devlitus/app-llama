// Argumentos y rango de commits del CLI `release-plan.mjs`.

const USAGE = "uso: release-plan.mjs --sha <sha> --notes-out <fichero>";

function optionValue(argv, name) {
  const index = argv.indexOf(name);
  return index === -1 ? undefined : argv[index + 1];
}

export function parsePlanArgs(argv) {
  const sha = optionValue(argv, "--sha");
  const notesOut = optionValue(argv, "--notes-out");
  if (!sha || !notesOut) throw new Error(USAGE);
  // Evita que git interprete el valor como una opción.
  if (sha.startsWith("-")) throw new Error(`el sha "${sha}" no puede empezar por "-"`);
  if (notesOut.startsWith("-")) {
    throw new Error(`el fichero de notas "${notesOut}" no puede empezar por "-"`);
  }
  return { sha, notesOut };
}

export function logRange(previousTag, sha) {
  return previousTag ? `${previousTag}..${sha}` : sha;
}
