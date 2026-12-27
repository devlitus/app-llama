import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatGithubEnv,
  resolveSigning,
  windowsSigningConfig,
} from "./signing-env.mjs";

const SIGN = {
  APPLE_CERTIFICATE: "cert-falso",
  APPLE_CERTIFICATE_PASSWORD: "clave-falsa",
  APPLE_SIGNING_IDENTITY: "id-falsa",
};
const NOTARIZE = {
  APPLE_ID: "correo-falso",
  APPLE_PASSWORD: "pass-falsa",
  APPLE_TEAM_ID: "equipo-falso",
};
const WINDOWS = {
  WINDOWS_CERTIFICATE: "cert-falso",
  WINDOWS_CERTIFICATE_PASSWORD: "clave-falsa",
};

test("mac_sin_secretos_adhoc", () => {
  assert.deepEqual(resolveSigning({}, "macos"), {
    mode: "adhoc",
    notarize: false,
    exports: {},
    errors: [],
  });
});

test("mac_vacios_cuentan_como_ausentes", () => {
  const blanks = Object.fromEntries(
    [...Object.keys(SIGN), ...Object.keys(NOTARIZE)].map((k) => [k, "  "]),
  );
  const result = resolveSigning(blanks, "macos");
  assert.equal(result.mode, "adhoc");
  assert.equal(result.notarize, false);
  assert.deepEqual(result.exports, {});
  assert.deepEqual(result.errors, []);
});

test("mac_firma_completa", () => {
  const result = resolveSigning(SIGN, "macos");
  assert.equal(result.mode, "signed");
  assert.equal(result.notarize, false);
  assert.deepEqual(result.exports, SIGN);
  assert.deepEqual(result.errors, []);
});

test("mac_firma_incompleta_error", () => {
  const result = resolveSigning({ APPLE_CERTIFICATE: "cert-falso" }, "macos");
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /APPLE_CERTIFICATE_PASSWORD/);
  assert.match(result.errors[0], /APPLE_SIGNING_IDENTITY/);
  assert.deepEqual(result.exports, {});
});

test("mac_firma_y_notarizacion", () => {
  const result = resolveSigning({ ...SIGN, ...NOTARIZE }, "macos");
  assert.equal(result.mode, "signed");
  assert.equal(result.notarize, true);
  assert.deepEqual(result.exports, { ...SIGN, ...NOTARIZE });
  assert.equal(Object.keys(result.exports).length, 6);
  assert.deepEqual(result.errors, []);
});

test("mac_notarizacion_sin_firma_error", () => {
  const result = resolveSigning(NOTARIZE, "macos");
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /Developer ID/);
  assert.equal(result.notarize, false);
});

test("mac_notarizacion_incompleta_error", () => {
  const result = resolveSigning({ ...SIGN, APPLE_ID: "correo-falso" }, "macos");
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /APPLE_PASSWORD/);
  assert.match(result.errors[0], /APPLE_TEAM_ID/);
  assert.equal(result.notarize, false);
});

test("mac_firma_a_medias_con_notarizacion_completa", () => {
  const env = { APPLE_CERTIFICATE: "cert-falso", ...NOTARIZE };
  assert.deepEqual(resolveSigning(env, "macos"), {
    mode: "adhoc",
    notarize: false,
    exports: {},
    errors: [
      "firma de macOS: faltan APPLE_CERTIFICATE_PASSWORD, APPLE_SIGNING_IDENTITY",
    ],
  });
});

test("error_no_revela_valores", () => {
  const result = resolveSigning({ APPLE_CERTIFICATE: "cert-falso" }, "macos");
  assert.ok(result.errors.length > 0);
  for (const error of result.errors) assert.ok(!error.includes("cert-falso"));
});

test("valor_multilinea_rechazado", () => {
  const env = { ...SIGN, APPLE_SIGNING_IDENTITY: "a\nB=c" };
  const result = resolveSigning(env, "macos");
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /APPLE_SIGNING_IDENTITY/);
  assert.ok(!result.errors[0].includes("B=c"));
  assert.deepEqual(result.exports, {});
});

test("valor_con_retorno_de_carro_rechazado", () => {
  const env = { ...WINDOWS, WINDOWS_CERTIFICATE: "x\ry" };
  const result = resolveSigning(env, "windows");
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /WINDOWS_CERTIFICATE\b/);
  assert.equal(result.mode, "unsigned");
});

test("windows_sin_secretos_unsigned", () => {
  assert.deepEqual(resolveSigning({}, "windows"), {
    mode: "unsigned",
    notarize: false,
    exports: {},
    errors: [],
  });
});

test("windows_completo_signed", () => {
  const result = resolveSigning(WINDOWS, "windows");
  assert.equal(result.mode, "signed");
  assert.deepEqual(result.exports, {});
  assert.deepEqual(result.errors, []);
});

test("windows_incompleto_error", () => {
  const result = resolveSigning(
    { WINDOWS_CERTIFICATE: "cert-falso" },
    "windows",
  );
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /WINDOWS_CERTIFICATE_PASSWORD/);
  assert.ok(!result.errors[0].includes("cert-falso"));
});

test("windows_ignora_secretos_apple", () => {
  const result = resolveSigning(SIGN, "windows");
  assert.equal(result.mode, "unsigned");
  assert.deepEqual(result.exports, {});
  assert.deepEqual(result.errors, []);
});

test("plataforma_desconocida_lanza", () => {
  assert.throws(() => resolveSigning({}, "linux"), Error);
});

test("github_env_ordenado", () => {
  assert.equal(formatGithubEnv({ B: "2", A: "1" }), "A=1\nB=2");
});

const THUMBPRINT = "ab".repeat(20);
const THUMBPRINT_ERROR = {
  message: "el thumbprint debe tener 40 caracteres hexadecimales",
};

test("config_windows_valida", () => {
  const spaced = THUMBPRINT.match(/.{1,4}/g).join(" ");
  assert.deepEqual(windowsSigningConfig(spaced), {
    bundle: {
      windows: {
        certificateThumbprint: THUMBPRINT.toUpperCase(),
        digestAlgorithm: "sha256",
        timestampUrl: "http://timestamp.digicert.com",
      },
    },
  });
});

test("config_windows_url_propia", () => {
  const config = windowsSigningConfig(THUMBPRINT, "https://ts.example/x");
  assert.equal(config.bundle.windows.timestampUrl, "https://ts.example/x");
});

test("config_windows_thumbprint_invalido", () => {
  assert.throws(() => windowsSigningConfig("abc"), Error);
  assert.throws(() => windowsSigningConfig("zz".repeat(20)), Error);
});

test("config_windows_url_invalida", () => {
  assert.throws(() => windowsSigningConfig(THUMBPRINT, "ftp://x"), Error);
});

test("config_windows_thumbprint_demasiado_largo", () => {
  assert.throws(
    () => windowsSigningConfig("ab".repeat(21)),
    THUMBPRINT_ERROR,
  );
});

test("config_windows_thumbprint_con_prefijo", () => {
  assert.throws(
    () => windowsSigningConfig(`zz${THUMBPRINT}`),
    THUMBPRINT_ERROR,
  );
});

test("config_windows_url_con_prefijo_rechazada", () => {
  assert.throws(() => windowsSigningConfig(THUMBPRINT, "xhttp://a"), {
    message: "timestampUrl debe empezar por http:// o https://",
  });
});
