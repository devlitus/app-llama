import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const INSTALLER_SUFFIXES = {
  windows: [".msi", "-setup.exe"],
  macos: [".dmg"],
};

const SHA256_HEX = /^[0-9a-fA-F]{64}$/;
const PLATFORM_SUMS = /^SHA256SUMS-.+\.txt$/;
const MERGED_SUMS = "SHA256SUMS.txt";

// tauri-action devuelve rutas con el separador de su plataforma.
export function installerFileName(path) {
  return path.split(/[\\/]/).pop();
}

function pickOne(paths, suffix) {
  const matches = paths.filter((path) => installerFileName(path).endsWith(suffix));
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

export function parsePathsArg(text) {
  let paths;
  try {
    paths = JSON.parse(text);
  } catch (error) {
    throw new Error(`--paths no es JSON válido (${error.message})`);
  }
  if (!Array.isArray(paths) || !paths.every((path) => typeof path === "string")) {
    throw new Error("--paths debe ser un array JSON de rutas");
  }
  return paths;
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

export async function selectArtifacts({ platform, paths, out }) {
  const installers = selectInstallers(paths, platform);
  await mkdir(out, { recursive: true });
  const entries = [];
  for (const source of installers) {
    const name = installerFileName(source);
    await copyFile(source, join(out, name));
    entries.push({ name, sha256: await sha256File(source) });
  }
  await writeFile(join(out, `SHA256SUMS-${platform}.txt`), formatSha256Sums(entries));
}

export function parseSha256SumsLine(line) {
  const match = /^(\S+) {2}(.+)$/.exec(line);
  if (!match) throw new Error(`línea de sumas con formato inválido: ${line}`);
  return { sha256: match[1], name: match[2] };
}

export async function mergeSums(dir) {
  const files = (await readdir(dir)).filter((file) => PLATFORM_SUMS.test(file));
  if (files.length === 0) throw new Error(`no hay SHA256SUMS-*.txt en ${dir}`);
  const entries = [];
  for (const file of files) {
    const lines = (await readFile(join(dir, file), "utf8")).split("\n");
    entries.push(...lines.filter(Boolean).map(parseSha256SumsLine));
  }
  await writeFile(join(dir, MERGED_SUMS), formatSha256Sums(entries));
}
