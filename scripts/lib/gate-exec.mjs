import { spawnSync } from "node:child_process";
import { cleanEnv } from "./git-env.mjs";

// El gate corre dentro del pre-commit, donde git exporta GIT_DIR y GIT_INDEX_FILE: sin
// limpiarlos, los tests que lanzan git actuarían sobre el repositorio real.
export function runStep(cmd, cwd, spawn = spawnSync) {
  const res = spawn(cmd, { cwd, stdio: "inherit", shell: true, env: cleanEnv() });
  return res.status === 0;
}
