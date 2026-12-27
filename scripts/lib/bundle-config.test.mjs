import { test } from "node:test";
import assert from "node:assert/strict";
import { checkBundleConfig, mergePatch, parseConfigJson, pngDimensions } from "./bundle-config.mjs";

const ICONS = [
  "icons/32x32.png",
  "icons/128x128.png",
  "icons/128x128@2x.png",
  "icons/icon.icns",
  "icons/icon.ico",
];
const SIZES = { "icons/32x32.png": 32, "icons/128x128.png": 128, "icons/128x128@2x.png": 256 };

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function pngBuffer(width, height) {
  const buffer = Buffer.alloc(24);
  Buffer.from(PNG_SIGNATURE).copy(buffer, 0);
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  return buffer;
}

function validConfig() {
  return {
    base: {
      productName: "app-llama",
      identifier: "io.github.devlitus.appllama",
      bundle: { active: true, icon: [...ICONS], category: "DeveloperTool" },
    },
    windows: {
      bundle: {
        targets: ["msi", "nsis"],
        windows: { wix: { upgradeCode: "12345678-abcd-4ef0-9abc-123456789abc" } },
      },
    },
    macos: {
      bundle: {
        targets: ["app", "dmg"],
        macOS: { signingIdentity: "-", minimumSystemVersion: "13.3" },
      },
    },
  };
}

function validIo(overrides = {}) {
  return {
    exists: () => true,
    readPng: (path) => pngBuffer(SIZES[path], SIZES[path]),
    ...overrides,
  };
}

const errorsOf = (mutate, io = validIo()) => {
  const config = validConfig();
  mutate(config);
  return checkBundleConfig(config, io);
};

function assertSingleRule(errors, rule) {
  assert.equal(errors.length, 1, errors.join("\n"));
  assert.ok(errors[0].startsWith(`[${rule}]`), errors[0]);
}

test("merge_patch_fusiona_objetos", () => {
  assert.deepEqual(mergePatch({ a: { b: 1, c: 2 } }, { a: { c: 3 } }), { a: { b: 1, c: 3 } });
});

test("merge_patch_null_borra", () => {
  assert.deepEqual(mergePatch({ a: 1, b: 2 }, { b: null }), { a: 1 });
});

test("merge_patch_sustituye_arrays", () => {
  assert.deepEqual(mergePatch({ t: ["x", "y"] }, { t: ["z"] }), { t: ["z"] });
});

test("png_dimensiones_validas", () => {
  assert.deepEqual(pngDimensions(pngBuffer(32, 32)), { width: 32, height: 32 });
});

test("png_firma_invalida", () => {
  const buffer = Buffer.alloc(24);
  buffer.write("GIF8");
  assert.throws(() => pngDimensions(buffer), Error);
});

test("png_buffer_corto", () => {
  assert.throws(() => pngDimensions(Buffer.alloc(10)), Error);
});

test("config_valida_sin_errores", () => {
  assert.deepEqual(checkBundleConfig(validConfig(), validIo()), []);
});

test("identificador_por_defecto_rechazado", () => {
  assertSingleRule(errorsOf((c) => (c.base.identifier = "com.tauri.dev")), "identificador");
});

test("identificador_con_guion_bajo_rechazado", () => {
  assertSingleRule(errorsOf((c) => (c.base.identifier = "io.github.x.app_llama")), "identificador");
});

test("identificador_un_segmento_rechazado", () => {
  assertSingleRule(errorsOf((c) => (c.base.identifier = "appllama")), "identificador");
});

test("identificador_acabado_en_app_rechazado", () => {
  assertSingleRule(errorsOf((c) => (c.base.identifier = "io.github.x.app")), "identificador");
});

test("nombre_con_barra_rechazado", () => {
  assert.deepEqual(errorsOf((c) => (c.base.productName = "app/llama")), [
    "[nombre] productName 'app/llama' con caracteres no válidos en un nombre de fichero",
  ]);
});

test("nombre_con_barra_invertida_rechazado", () => {
  assertSingleRule(errorsOf((c) => (c.base.productName = "app\\llama")), "nombre");
});

test("version_definida_rechazada", () => {
  assertSingleRule(errorsOf((c) => (c.macos.version = "0.1.0")), "version");
});

test("bundle_inactivo_rechazado", () => {
  assertSingleRule(errorsOf((c) => (c.base.bundle.active = false)), "activo");
});

test("targets_en_base_rechazados", () => {
  assertSingleRule(errorsOf((c) => (c.base.bundle.targets = "all")), "targets");
});

test("targets_windows_incompletos", () => {
  assertSingleRule(errorsOf((c) => (c.windows.bundle.targets = ["nsis"])), "targets");
});

test("targets_mayusculas_aceptados", () => {
  assert.deepEqual(errorsOf((c) => (c.windows.bundle.targets = ["MSI", "nsis"])), []);
});

test("icono_inexistente_rechazado", () => {
  const io = validIo({ exists: (path) => path !== "icons/icon.icns" });
  const errors = errorsOf(() => {}, io);
  assertSingleRule(errors, "iconos");
  assert.match(errors[0], /icon\.icns/);
});

test("icono_tamano_incorrecto", () => {
  const io = validIo({
    readPng: (path) => (path === "icons/128x128@2x.png" ? pngBuffer(128, 128) : pngBuffer(SIZES[path], SIZES[path])),
  });
  assertSingleRule(errorsOf(() => {}, io), "iconos");
});

test("icono_extra_rechazado", () => {
  assertSingleRule(errorsOf((c) => c.base.bundle.icon.push("icons/extra.png")), "iconos");
});

test("upgrade_code_invalido", () => {
  assertSingleRule(errorsOf((c) => (c.windows.bundle.windows.wix.upgradeCode = "1234")), "upgrade-code");
});

test("upgrade_code_ausente", () => {
  assertSingleRule(errorsOf((c) => delete c.windows.bundle.windows), "upgrade-code");
});

test("firma_mac_identidad_real_rechazada", () => {
  assertSingleRule(
    errorsOf((c) => (c.macos.bundle.macOS.signingIdentity = "Developer ID Application: X")),
    "firma-mac",
  );
});

test("minimo_macos_invalido", () => {
  assertSingleRule(errorsOf((c) => (c.macos.bundle.macOS.minimumSystemVersion = "once")), "firma-mac");
});

test("thumbprint_versionado_rechazado", () => {
  assertSingleRule(errorsOf((c) => (c.windows.bundle.windows.certificateThumbprint = "ab")), "sin-firma-versionada");
});

test("sign_command_versionado_rechazado", () => {
  assertSingleRule(errorsOf((c) => (c.base.bundle.windows = { signCommand: "x %1" })), "sin-firma-versionada");
});

test("updater_activado_rechazado", () => {
  assertSingleRule(errorsOf((c) => (c.base.bundle.createUpdaterArtifacts = true)), "sin-updater");
});

test("varios_errores_acumulados", () => {
  const errors = errorsOf((c) => {
    c.base.identifier = "com.tauri.dev";
    c.base.version = "0.1.0";
  });
  assert.equal(errors.length, 2);
  assert.ok(errors.some((e) => e.startsWith("[identificador]")));
  assert.ok(errors.some((e) => e.startsWith("[version]")));
});

const prefixesOf = (errors) => errors.map((error) => error.slice(0, error.indexOf("]") + 1));

test("plataforma_windows_ausente_no_lanza", () => {
  const errors = errorsOf((c) => (c.windows = undefined));
  assert.deepEqual(prefixesOf(errors), ["[targets]", "[upgrade-code]"]);
  assert.match(errors[0], /Windows/);
});

test("plataforma_macos_null_no_lanza", () => {
  const errors = errorsOf((c) => (c.macos = null));
  assert.deepEqual(prefixesOf(errors), ["[targets]", "[firma-mac]", "[firma-mac]"]);
  assert.match(errors[0], /macOS/);
});

const IDENTIFIER_MISSING = "[identificador] falta `identifier` o no es una cadena";
const NAME_MISSING = "[nombre] falta `productName` o no es una cadena";

test("identificador_ausente_mensaje_explicito", () => {
  assert.deepEqual(errorsOf((c) => delete c.base.identifier), [IDENTIFIER_MISSING]);
});

test("identificador_no_cadena_mensaje_explicito", () => {
  assert.deepEqual(errorsOf((c) => (c.base.identifier = 5)), [IDENTIFIER_MISSING]);
});

test("nombre_ausente_mensaje_explicito", () => {
  assert.deepEqual(errorsOf((c) => delete c.base.productName), [NAME_MISSING]);
});

test("categoria_incorrecta_rechazada", () => {
  assertSingleRule(errorsOf((c) => (c.base.bundle.category = "Utility")), "categoria");
});

test("categoria_ausente_rechazada", () => {
  assertSingleRule(errorsOf((c) => delete c.base.bundle.category), "categoria");
});

test("parse_config_json_objeto", () => {
  assert.deepEqual(parseConfigJson("tauri.conf.json", '{"a":1}'), { a: 1 });
});

test("parse_config_json_null_nombra_fichero", () => {
  assert.throws(() => parseConfigJson("tauri.windows.conf.json", "null"), {
    message: "tauri.windows.conf.json: debe contener un objeto JSON",
  });
});

test("parse_config_json_array_rechazado", () => {
  assert.throws(() => parseConfigJson("tauri.macos.conf.json", "[]"), {
    message: "tauri.macos.conf.json: debe contener un objeto JSON",
  });
});

test("parse_config_json_numero_rechazado", () => {
  assert.throws(() => parseConfigJson("tauri.conf.json", "5"), {
    message: "tauri.conf.json: debe contener un objeto JSON",
  });
});

test("parse_config_json_invalido", () => {
  assert.throws(() => parseConfigJson("tauri.macos.conf.json", "{"), {
    message: /^tauri\.macos\.conf\.json: no se pudo leer como JSON \(/,
  });
});
