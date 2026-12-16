import { spawnSync } from "node:child_process";

export const NO_SHORT_NAMES =
  "sin nombres 8.3 en este volumen (o no es Windows): no se puede reproducir la ruta corta";

function shortFormOf(path) {
  const res = spawnSync("cmd", ["/d", "/c", `for %I in ("${path}") do @echo %~sI`], {
    encoding: "utf8",
    windowsVerbatimArguments: true,
  });
  return res.status === 0 ? res.stdout.trim() : "";
}

// Forma 8.3 de una ruta existente de Windows, o null si no se puede obtener una distinta de la larga.
// `shortForm` se inyecta para comprobar que fuera de Windows no se lanza ningún proceso.
export function shortPathOf(path, { platform = process.platform, shortForm = shortFormOf } = {}) {
  if (platform !== "win32") return null;
  const short = shortForm(path);
  return short === "" || short === path ? null : short;
}
