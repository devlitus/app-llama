import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";

const INSTALLER_SUFFIXES = {
  windows: [".msi", "-setup.exe"],
  macos: [".dmg"],
};

const SHA256_HEX = /^[0-9a-fA-F]{64}$/;

// tauri-action devuelve rutas con el separador de su plataforma.
function baseName(path) {
  return path.split(/[\\/]/).pop();
}

function pickOne(paths, suffix) {
  const matches = paths.filter((path) => baseName(path).endsWith(suffix));
  if (matches.length !== 1) {
    throw new Error(
      `se esperaba exactamente un instalador ${suffix} y hay ${matches.length}`,
    );
  }
  return matches[0];
}

export function selectInstallers(paths, platform) {
  const suffixes = INSTALLER_SUFFIXES[platform];
  if (!suffixes) throw new Error(`plataforma desconocida: ${platform}`);
  return suffixes.map((suffix) => pickOne(paths, suffix));
}

function assertValidEntries(entries) {
  const seen = new Set();
  for (const { name, sha256 } of entries) {
    if (!SHA256_HEX.test(sha256)) {
      throw new Error(`hash SHA-256 inválido para ${name}`);
    }
    if (seen.has(name)) throw new Error(`nombre repetido: ${name}`);
    seen.add(name);
  }
}

export function formatSha256Sums(entries) {
  assertValidEntries(entries);
  return [...entries]
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .map(({ name, sha256 }) => `${sha256}  ${name}\n`)
    .join("");
}

export async function sha256File(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}
