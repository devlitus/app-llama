// Validación pura de la configuración de empaquetado de Tauri: sin acceso a disco.

const EXPECTED_ICONS = [
  "icons/32x32.png",
  "icons/128x128.png",
  "icons/128x128@2x.png",
  "icons/icon.icns",
  "icons/icon.ico",
];
const PNG_SIZES = { "icons/32x32.png": 32, "icons/128x128.png": 128, "icons/128x128@2x.png": 256 };
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_HEADER_LENGTH = 24;

const IDENTIFIER = /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
const PRODUCT_NAME = /^[^/\\:*?"<>|]+$/;
const UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const MACOS_VERSION = /^\d+\.\d+$/;
const FORBIDDEN_SIGNING_KEYS = ["certificateThumbprint", "signCommand"];

const isPlainObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

// JSON Merge Patch (RFC 7396).
export function mergePatch(base, patch) {
  if (!isPlainObject(patch)) return patch;
  const result = isPlainObject(base) ? { ...base } : {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete result[key];
    else result[key] = mergePatch(result[key], value);
  }
  return result;
}

export function pngDimensions(buffer) {
  if (buffer.length < PNG_HEADER_LENGTH) throw new Error("PNG demasiado corto para leer la cabecera");
  if (!buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    throw new Error("la firma PNG no es válida");
  }
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function hasKeyDeep(value, key) {
  if (!isPlainObject(value) && !Array.isArray(value)) return false;
  return Object.entries(value).some(([name, child]) => name === key || hasKeyDeep(child, key));
}

const sameSet = (actual, expected) => {
  if (!Array.isArray(actual)) return false;
  const normalized = actual.map((item) => String(item).toLowerCase()).sort();
  return normalized.length === expected.length && normalized.every((item, i) => item === expected[i]);
};

export function parseConfigJson(name, text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`${name}: no se pudo leer como JSON (${error.message})`);
  }
  if (!isPlainObject(parsed)) throw new Error(`${name}: debe contener un objeto JSON`);
  return parsed;
}

function checkIdentifier({ base }) {
  const id = base.identifier;
  if (typeof id !== "string") return ["[identificador] falta `identifier` o no es una cadena"];
  const valid = IDENTIFIER.test(id) && id !== "com.tauri.dev" && !id.endsWith(".app");
  return valid ? [] : [`[identificador] '${id}' debe tener forma de dominio inverso, no ser com.tauri.dev ni acabar en .app`];
}

function checkName({ base }) {
  const name = base.productName;
  if (typeof name !== "string") return ["[nombre] falta `productName` o no es una cadena"];
  return PRODUCT_NAME.test(name) ? [] : [`[nombre] productName '${name}' con caracteres no válidos en un nombre de fichero`];
}

function checkVersion({ base, windows, macos }) {
  const defining = Object.entries({ base, windows, macos }).filter(([, file]) => "version" in file);
  return defining.map(([name]) => `[version] '${name}' define version; la fuente única es Cargo`);
}

function checkActive({ merged }) {
  return merged.base.bundle?.active === true ? [] : ["[activo] bundle.active debe ser true"];
}

function checkTargets({ base, merged }) {
  const errors = [];
  if (base.bundle && "targets" in base.bundle) errors.push("[targets] la config base no debe definir bundle.targets");
  if (!sameSet(merged.windows.bundle?.targets, ["msi", "nsis"])) errors.push("[targets] Windows debe tener exactamente msi y nsis");
  if (!sameSet(merged.macos.bundle?.targets, ["app", "dmg"])) errors.push("[targets] macOS debe tener exactamente app y dmg");
  return errors;
}

function checkIconList(icons) {
  const matches = Array.isArray(icons) && icons.length === EXPECTED_ICONS.length && EXPECTED_ICONS.every((icon) => icons.includes(icon));
  return matches ? [] : [`[iconos] bundle.icon debe ser exactamente: ${EXPECTED_ICONS.join(", ")}`];
}

function checkIconFile(path, { exists, readPng }) {
  if (!exists(path)) return [`[iconos] no existe ${path}`];
  const expected = PNG_SIZES[path];
  if (expected === undefined) return [];
  try {
    const { width, height } = pngDimensions(readPng(path));
    return width === expected && height === expected ? [] : [`[iconos] ${path} mide ${width}x${height}, debe ser ${expected}x${expected}`];
  } catch (error) {
    return [`[iconos] ${path} no es un PNG legible: ${error.message}`];
  }
}

function checkIcons({ merged }, io) {
  return [...checkIconList(merged.base.bundle?.icon), ...EXPECTED_ICONS.flatMap((path) => checkIconFile(path, io))];
}

function checkCategory({ merged }) {
  return merged.base.bundle?.category === "DeveloperTool" ? [] : ['[categoria] bundle.category debe ser "DeveloperTool"'];
}

function checkUpgradeCode({ merged }) {
  const code = merged.windows.bundle?.windows?.wix?.upgradeCode;
  return typeof code === "string" && UUID.test(code) ? [] : ["[upgrade-code] bundle.windows.wix.upgradeCode debe ser un UUID"];
}

function checkMacSigning({ merged }) {
  const mac = merged.macos.bundle?.macOS ?? {};
  const errors = [];
  if (mac.signingIdentity !== "-") errors.push('[firma-mac] bundle.macOS.signingIdentity debe ser "-" (firma ad hoc)');
  if (typeof mac.minimumSystemVersion !== "string" || !MACOS_VERSION.test(mac.minimumSystemVersion)) {
    errors.push("[firma-mac] bundle.macOS.minimumSystemVersion debe tener formato X.Y");
  }
  return errors;
}

function checkNoVersionedSigning({ base, windows, macos }) {
  return FORBIDDEN_SIGNING_KEYS.flatMap((key) =>
    [base, windows, macos].some((file) => hasKeyDeep(file, key)) ? [`[sin-firma-versionada] no se versiona ${key}`] : [],
  );
}

function checkNoUpdater({ merged }) {
  const flag = merged.base.bundle?.createUpdaterArtifacts;
  return flag === undefined || flag === false ? [] : ["[sin-updater] bundle.createUpdaterArtifacts debe estar ausente o ser false"];
}

const RULES = [
  checkIdentifier,
  checkName,
  checkVersion,
  checkActive,
  checkTargets,
  checkIcons,
  checkCategory,
  checkUpgradeCode,
  checkMacSigning,
  checkNoVersionedSigning,
  checkNoUpdater,
];

// Una plataforma ausente cuenta como un fichero vacío.
export function checkBundleConfig({ base, windows: windowsFile, macos: macosFile }, io) {
  const windows = windowsFile ?? {};
  const macos = macosFile ?? {};
  const files = {
    base,
    windows,
    macos,
    merged: { base, windows: mergePatch(base, windows), macos: mergePatch(base, macos) },
  };
  return RULES.flatMap((rule) => rule(files, io));
}
