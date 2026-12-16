// Git exporta GIT_INDEX_FILE, GIT_DIR... dentro de sus hooks; si los tests los heredan,
// operan sobre el repositorio ajeno en lugar de sobre el temporal.
export const REPO_ENV_VARS = new Set([
  "GIT_INDEX_FILE",
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_PREFIX",
  "GIT_COMMON_DIR",
  "GIT_OBJECT_DIRECTORY",
  "GIT_ALTERNATE_OBJECT_DIRECTORIES",
  "GIT_NAMESPACE",
  "GIT_CEILING_DIRECTORIES",
]);

export function cleanEnv(extra = {}) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !REPO_ENV_VARS.has(name.toUpperCase())),
  );
  return { ...env, ...extra };
}
