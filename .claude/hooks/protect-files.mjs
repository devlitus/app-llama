// PreToolUse (Edit | Write | NotebookEdit | Bash | PowerShell):
// impide escribir la memoria fuera de scripts/memory.mjs (R11).

import { readHookInput, block, canonicalPath, workDir, PROJECT_DIR } from "./lib.mjs";

const MEMORY_MENTION = /docs[\\/]+memory/i;

// Un hook que lanza una excepción sale con 1, que no bloquea: ante un fallo, se deniega.
function safely(check) {
  try {
    return check();
  } catch (error) {
    return { allow: false, reason: `no se pudo analizar la orden (${error.message}); ante la duda, se bloquea.` };
  }
}

// Reserva fail-closed si falta el módulo de política: todo lo que mencione la memoria se bloquea.
function mentionsMemory(toolInput) {
  const target = toolInput.file_path ?? toolInput.notebook_path ?? toolInput.command ?? "";
  return MEMORY_MENTION.test(target);
}

const input = readHookInput();
const policy = await import("../../scripts/lib/memory-policy.mjs").catch(() => null);

const FILE_PATH_KEYS = ["file_path", "notebook_path"];

// La ruta tal cual y en forma canónica: una ruta corta (8.3) y una larga de la misma carpeta no coinciden como texto.
function inputVariants() {
  const toolInput = input.tool_input ?? {};
  const key = FILE_PATH_KEYS.find((name) => typeof toolInput[name] === "string");
  if (key === undefined) return [input];
  const canonical = { ...input, tool_input: { ...toolInput, [key]: canonicalPath(toolInput[key]) } };
  return [input, canonical];
}

// Se comprueba cada raíz (worktree activo, principal y su forma canónica) con cada variante de la ruta:
// basta con que una combinación diga «memoria».
function policyVerdict() {
  const roots = [...new Set([workDir(input), PROJECT_DIR, canonicalPath(PROJECT_DIR)])];
  const verdicts = roots.flatMap((root) => inputVariants().map((variant) => policy.checkMemoryToolUse(variant, { root })));
  return verdicts.find((candidate) => !candidate.allow) ?? verdicts[0];
}

const verdict = policy
  ? safely(policyVerdict)
  : { allow: !mentionsMemory(input.tool_input ?? {}), reason: "R11: la memoria solo se escribe con node scripts/memory.mjs" };

if (!verdict.allow) block(verdict.reason);

process.exit(0);
