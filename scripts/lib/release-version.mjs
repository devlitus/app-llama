// Lógica pura de versión, tag y borrador de release.

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
// Límites del formato de versión de MSI.
const MAX_MAJOR = 255;
const MAX_MINOR = 255;
const MAX_PATCH = 65535;

export function appVersionFromMetadata(metadata, packageName = "app-llama") {
  const matches = metadata.packages.filter((pkg) => pkg.name === packageName);
  if (matches.length === 0) {
    throw new Error(`cargo metadata no contiene el paquete "${packageName}"`);
  }
  if (matches.length > 1) {
    throw new Error(`cargo metadata contiene varios paquetes "${packageName}"`);
  }
  return matches[0].version;
}

export function checkReleaseVersion(version) {
  const match = SEMVER.exec(version);
  if (!match) {
    return `la versión "${version}" debe ser MAJOR.MINOR.PATCH sin prerelease ni ceros iniciales`;
  }
  const [major, minor, patch] = match.slice(1).map(Number);
  if (major > MAX_MAJOR) return `major ${major} excede el máximo de MSI (${MAX_MAJOR})`;
  if (minor > MAX_MINOR) return `minor ${minor} excede el máximo de MSI (${MAX_MINOR})`;
  if (patch > MAX_PATCH) return `patch ${patch} excede el máximo de MSI (${MAX_PATCH})`;
  return null;
}

export function checkTag(tag, version) {
  const versionError = checkReleaseVersion(version);
  if (versionError) return `v${version}: ${versionError}`;
  if (tag !== `v${version}`) {
    return `el tag "${tag}" no coincide con la versión de la app; se esperaba v${version}`;
  }
  return null;
}

export function pickDraftRelease(releases, tag) {
  const sameTag = releases.filter((release) => release.tag_name === tag);
  if (sameTag.some((release) => !release.draft)) {
    throw new Error(`la release ${tag} ya publicada; no se sobrescribe`);
  }
  if (sameTag.length > 1) {
    throw new Error(`hay ${sameTag.length} borradores para ${tag}`);
  }
  return sameTag.length === 1 ? { action: "reuse", id: sameTag[0].id } : { action: "create" };
}

// `gh api --paginate` concatena un array JSON por página (`][`), que no es JSON válido.
function splitTopLevelArrays(text) {
  const chunks = [];
  let depth = 0;
  let start = 0;
  let inString = false;
  let escaped = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
    } else if (char === '"') {
      inString = true;
    } else if (char === "[" || char === "{") {
      if (depth === 0) start = index;
      depth += 1;
    } else if (char === "]" || char === "}") {
      depth -= 1;
      if (depth === 0) chunks.push(text.slice(start, index + 1));
    }
  }
  if (depth !== 0 || inString) throw new Error("JSON paginado incompleto");
  return chunks;
}

export function parsePaginatedReleases(text) {
  return splitTopLevelArrays(text).flatMap((chunk) => {
    const page = JSON.parse(chunk);
    if (!Array.isArray(page)) throw new Error("se esperaba un array de releases por página");
    return page;
  });
}
