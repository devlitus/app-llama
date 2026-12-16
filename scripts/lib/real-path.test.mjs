import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { NO_SHORT_NAMES, shortPathOf } from "./path-fixtures.mjs";
import { realPath, samePath } from "./real-path.mjs";

// Prefijo de más de 8 caracteres: así existe una forma corta distinta de la larga.
function withTmp(body) {
  const tmp = realpathSync.native(mkdtempSync(join(tmpdir(), "wt-short-")));
  try {
    return body(tmp);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

test("real_path_ruta_existente_es_la_canonica", () =>
  withTmp((tmp) => {
    assert.equal(realPath(tmp), realpathSync.native(tmp));
  }));

test("real_path_ruta_inexistente_normaliza_el_padre_existente", () =>
  withTmp((tmp) => {
    assert.equal(realPath(join(tmp, "no", "existe", "x.md")), join(realpathSync.native(tmp), "no", "existe", "x.md"));
  }));

test("real_path_relativa_se_resuelve_contra_cwd", () =>
  withTmp((tmp) => {
    const previous = process.cwd();
    process.chdir(tmp);
    try {
      assert.equal(realPath("sub/x"), join(realpathSync.native(tmp), "sub", "x"));
    } finally {
      process.chdir(previous);
    }
  }));

test("real_path_con_error_de_realpath_devuelve_resolve", () => {
  const failing = () => {
    throw new Error("sin acceso");
  };
  const path = join("algun", "sitio", "x");
  assert.equal(realPath(path, { native: failing }), resolve(path));
});

test("same_path_ignora_mayusculas_en_win32_y_darwin", () =>
  withTmp((tmp) => {
    for (const platform of ["win32", "darwin"]) {
      assert.equal(samePath(join(tmp, "Abc"), join(tmp, "aBC"), { platform }), true, platform);
    }
  }));

test("same_path_distingue_mayusculas_en_linux", () =>
  withTmp((tmp) => {
    assert.equal(samePath(join(tmp, "Abc"), join(tmp, "aBC"), { platform: "linux" }), false);
  }));

test("same_path_rutas_distintas", () =>
  withTmp((tmp) => {
    assert.equal(samePath(join(tmp, "a"), join(tmp, "b")), false);
  }));

test("same_path_barras_mixtas_en_windows", (t) =>
  withTmp((tmp) => {
    if (process.platform !== "win32") return t.skip("las barras mixtas solo equivalen en Windows");
    assert.equal(samePath(`${tmp}\\x\\y`, `${tmp}/x/y`), true);
  }));

test("same_path_corta_y_larga_son_iguales", (t) =>
  withTmp((tmp) => {
    const short = shortPathOf(tmp);
    if (short === null) return t.skip(NO_SHORT_NAMES);
    assert.equal(samePath(short, tmp), true);
  }));

test("real_path_expande_la_ruta_corta", (t) =>
  withTmp((tmp) => {
    const short = shortPathOf(tmp);
    if (short === null) return t.skip(NO_SHORT_NAMES);
    assert.equal(realPath(`${short}\\no-existe`), join(realpathSync.native(tmp), "no-existe"));
  }));

test("short_path_of_fuera_de_windows_es_null", () => {
  const forbidden = () => {
    throw new Error("no debe lanzar procesos");
  };
  assert.equal(shortPathOf("/tmp/x", { platform: "linux", shortForm: forbidden }), null);
});
