// Resolución de la firma opcional de los instaladores. Los mensajes de error
// nombran variables, nunca sus valores.

const MAC_SIGN = [
  "APPLE_CERTIFICATE",
  "APPLE_CERTIFICATE_PASSWORD",
  "APPLE_SIGNING_IDENTITY",
];
const MAC_NOTARIZE = ["APPLE_ID", "APPLE_PASSWORD", "APPLE_TEAM_ID"];
const WINDOWS_GROUP = ["WINDOWS_CERTIFICATE", "WINDOWS_CERTIFICATE_PASSWORD"];

const DEFAULT_TIMESTAMP_URL = "http://timestamp.digicert.com";
const THUMBPRINT_PATTERN = /^[0-9A-F]{40}$/;
const TIMESTAMP_URL_PATTERN = /^https?:\/\//;

const isPresent = (value) => typeof value === "string" && value.trim() !== "";

function presentNames(env, names) {
  return names.filter((name) => isPresent(env[name]));
}

// "none" | "complete" | { missing } para un grupo todo-o-nada.
function groupState(env, names) {
  const present = presentNames(env, names);
  if (present.length === 0) return "none";
  if (present.length === names.length) return "complete";
  return { missing: names.filter((name) => !present.includes(name)) };
}

function incompleteError(group, missing) {
  return `${group}: faltan ${missing.join(", ")}`;
}

function multilineErrors(env, names) {
  return presentNames(env, names)
    .filter((name) => /[\r\n]/.test(env[name]))
    .map((name) => `${name} contiene saltos de línea`);
}

function pick(env, names) {
  return Object.fromEntries(names.map((name) => [name, env[name]]));
}

function resolveMac(env) {
  const errors = multilineErrors(env, [...MAC_SIGN, ...MAC_NOTARIZE]);
  const sign = groupState(env, MAC_SIGN);
  const notarize = groupState(env, MAC_NOTARIZE);

  if (sign.missing) errors.push(incompleteError("firma de macOS", sign.missing));
  if (notarize.missing) {
    errors.push(incompleteError("notarización de macOS", notarize.missing));
  }
  if (notarize === "complete" && sign === "none") {
    errors.push("la notarización requiere certificado Developer ID");
  }
  if (errors.length > 0) {
    return { mode: "adhoc", notarize: false, exports: {}, errors };
  }

  const signed = sign === "complete";
  const doNotarize = signed && notarize === "complete";
  const names = [...(signed ? MAC_SIGN : []), ...(doNotarize ? MAC_NOTARIZE : [])];
  return {
    mode: signed ? "signed" : "adhoc",
    notarize: doNotarize,
    exports: pick(env, names),
    errors: [],
  };
}

function resolveWindows(env) {
  const errors = multilineErrors(env, WINDOWS_GROUP);
  const group = groupState(env, WINDOWS_GROUP);
  if (group.missing) {
    errors.push(incompleteError("firma de Windows", group.missing));
  }
  const signed = group === "complete" && errors.length === 0;
  return {
    mode: signed ? "signed" : "unsigned",
    notarize: false,
    exports: {},
    errors,
  };
}

export function resolveSigning(env, platform) {
  if (platform === "macos") return resolveMac(env);
  if (platform === "windows") return resolveWindows(env);
  throw new Error(`plataforma desconocida: ${platform}`);
}

export function formatGithubEnv(exports) {
  return Object.keys(exports)
    .sort()
    .map((name) => `${name}=${exports[name]}`)
    .join("\n");
}

export function windowsSigningConfig(
  thumbprint,
  timestampUrl = DEFAULT_TIMESTAMP_URL,
) {
  const normalized = String(thumbprint).replace(/\s+/g, "").toUpperCase();
  if (!THUMBPRINT_PATTERN.test(normalized)) {
    throw new Error("el thumbprint debe tener 40 caracteres hexadecimales");
  }
  if (!TIMESTAMP_URL_PATTERN.test(timestampUrl)) {
    throw new Error("timestampUrl debe empezar por http:// o https://");
  }
  return {
    bundle: {
      windows: {
        certificateThumbprint: normalized,
        digestAlgorithm: "sha256",
        timestampUrl,
      },
    },
  };
}
