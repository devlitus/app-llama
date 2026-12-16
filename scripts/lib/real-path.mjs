import { realpathSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

const CASE_INSENSITIVE_PLATFORMS = ["win32", "darwin"];

// Sube hasta el ancestro más cercano que existe, lo canoniza y devuelve a su sitio los segmentos que faltan.
function canonical(path, native, missing = []) {
  try {
    return join(native(path), ...missing);
  } catch (error) {
    const parent = dirname(path);
    if (parent === path) throw error;
    return canonical(parent, native, [basename(path), ...missing]);
  }
}

// En Windows, `realpathSync.native` expande los nombres 8.3 (`RUNNER~1`) que git ya devuelve en forma larga.
export function realPath(path, { native = realpathSync.native } = {}) {
  const absolute = resolve(path);
  try {
    return canonical(absolute, native);
  } catch {
    return absolute;
  }
}

// Clave para comparar rutas: canónica y sin distinguir mayúsculas donde el sistema de ficheros no lo hace.
export function comparablePath(path, { platform = process.platform } = {}) {
  const real = realPath(path);
  return CASE_INSENSITIVE_PLATFORMS.includes(platform) ? real.toLowerCase() : real;
}

export function samePath(a, b, { platform = process.platform } = {}) {
  return comparablePath(a, { platform }) === comparablePath(b, { platform });
}
