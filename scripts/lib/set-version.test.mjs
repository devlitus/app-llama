import { test } from "node:test";
import assert from "node:assert/strict";
import { setLockVersions, setWorkspaceVersion, writeAllOrRestore } from "./set-version.mjs";

const WORKSPACE = [
  "[workspace]",
  'members = ["crates/core"]',
  "",
  "[workspace.package]",
  'version = "0.1.0"',
  'edition = "2024"',
  "",
  "[workspace.dependencies]",
  'serde = { version = "1" }',
  "",
].join("\n");

test("workspace_version_reemplazada", () => {
  assert.equal(
    setWorkspaceVersion(WORKSPACE, "0.2.0"),
    WORKSPACE.replace('version = "0.1.0"', 'version = "0.2.0"'),
  );
});

test("workspace_version_fuera_de_seccion_no_cambia", () => {
  const toml = ['[package]', 'version = "9.9.9"', "", WORKSPACE].join("\n");
  assert.equal(
    setWorkspaceVersion(toml, "0.2.0"),
    ['[package]', 'version = "9.9.9"', "", WORKSPACE.replace('"0.1.0"', '"0.2.0"')].join("\n"),
  );
});

test("workspace_sin_seccion_error", () => {
  assert.throws(() => setWorkspaceVersion('[package]\nversion = "0.1.0"\n', "0.2.0"), Error);
});

test("workspace_sin_version_error", () => {
  const toml = '[workspace.package]\nedition = "2024"\n\n[workspace.dependencies]\nversion = "1"\n';
  assert.throws(() => setWorkspaceVersion(toml, "0.2.0"), Error);
});

test("workspace_conserva_crlf", () => {
  const crlf = WORKSPACE.replaceAll("\n", "\r\n");
  assert.equal(
    setWorkspaceVersion(crlf, "0.2.0"),
    crlf.replace('version = "0.1.0"', 'version = "0.2.0"'),
  );
});

test("workspace_version_invalida_error", () => {
  assert.throws(() => setWorkspaceVersion(WORKSPACE, "0.1"), /0\.1/);
});

const LOCK = [
  "version = 4",
  "",
  "[[package]]",
  'name = "app-llama"',
  'version = "0.1.0"',
  "",
  "[[package]]",
  'name = "app-llama-core"',
  'version = "0.1.0"',
  "",
  "[[package]]",
  'name = "serde"',
  'version = "1.0.200"',
  "",
].join("\n");

test("lock_versiones_de_miembros", () => {
  assert.equal(
    setLockVersions(LOCK, ["app-llama", "app-llama-core"], "0.2.0"),
    [
      "version = 4",
      "",
      "[[package]]",
      'name = "app-llama"',
      'version = "0.2.0"',
      "",
      "[[package]]",
      'name = "app-llama-core"',
      'version = "0.2.0"',
      "",
      "[[package]]",
      'name = "serde"',
      'version = "1.0.200"',
      "",
    ].join("\n"),
  );
});

test("lock_nombre_exacto", () => {
  const lock = [
    "[[package]]",
    'name = "app-llama-extra"',
    'version = "0.1.0"',
    "",
    "[[package]]",
    'name = "app-llama"',
    'version = "0.1.0"',
    "",
  ].join("\n");
  assert.equal(
    setLockVersions(lock, ["app-llama"], "0.2.0"),
    lock.replace('name = "app-llama"\nversion = "0.1.0"', 'name = "app-llama"\nversion = "0.2.0"'),
  );
});

test("lock_miembro_ausente_error", () => {
  assert.throws(() => setLockVersions(LOCK, ["no-existe"], "0.2.0"), /no-existe/);
});

test("lock_miembro_duplicado_error", () => {
  const lock = `${LOCK}\n[[package]]\nname = "app-llama"\nversion = "0.1.0"\n`;
  assert.throws(() => setLockVersions(lock, ["app-llama"], "0.2.0"), /app-llama/);
});

test("lock_conserva_crlf", () => {
  const crlf = LOCK.replaceAll("\n", "\r\n");
  assert.equal(
    setLockVersions(crlf, ["app-llama"], "0.2.0"),
    crlf.replace('name = "app-llama"\r\nversion = "0.1.0"', 'name = "app-llama"\r\nversion = "0.2.0"'),
  );
});

function fakeDisk() {
  const disk = new Map([
    ["Cargo.toml", "t0"],
    ["Cargo.lock", "l0"],
  ]);
  const calls = [];
  const write = (path, text) => {
    calls.push([path, text]);
    disk.set(path, text);
  };
  return { disk, calls, write };
}

const FILES = [
  { path: "Cargo.toml", original: "t0", updated: "t1" },
  { path: "Cargo.lock", original: "l0", updated: "l1" },
];

function diskState(disk) {
  return { toml: disk.get("Cargo.toml"), lock: disk.get("Cargo.lock") };
}

test("escritura_completa_sin_restaurar", () => {
  const { disk, calls, write } = fakeDisk();
  let verified = 0;
  writeAllOrRestore(FILES, { write, verify: () => (verified += 1) });
  assert.deepEqual(diskState(disk), { toml: "t1", lock: "l1" });
  assert.deepEqual(calls, [
    ["Cargo.toml", "t1"],
    ["Cargo.lock", "l1"],
  ]);
  assert.equal(verified, 1);
});

test("fallo_en_verificacion_restaura_todo", () => {
  const { disk, calls, write } = fakeDisk();
  const e = new Error("versión distinta");
  assert.throws(
    () => writeAllOrRestore(FILES, { write, verify: () => { throw e; } }),
    (error) => error === e,
  );
  assert.deepEqual(diskState(disk), { toml: "t0", lock: "l0" });
  assert.deepEqual(calls, [
    ["Cargo.toml", "t1"],
    ["Cargo.lock", "l1"],
    ["Cargo.toml", "t0"],
    ["Cargo.lock", "l0"],
  ]);
});

function failingWriteOnce(fake, failingPath, error) {
  let failed = false;
  return (path, text) => {
    if (path === failingPath && !failed) {
      failed = true;
      fake.disk.set(path, "parcial");
      throw error;
    }
    fake.write(path, text);
  };
}

test("fallo_en_segunda_escritura_restaura_las_dos", () => {
  const fake = fakeDisk();
  const e = new Error("disco lleno");
  let verified = 0;
  assert.throws(
    () =>
      writeAllOrRestore(FILES, {
        write: failingWriteOnce(fake, "Cargo.lock", e),
        verify: () => (verified += 1),
      }),
    (error) => error === e,
  );
  assert.deepEqual(diskState(fake.disk), { toml: "t0", lock: "l0" });
  assert.equal(verified, 0);
});

test("fallo_en_primera_escritura_no_verifica", () => {
  const fake = fakeDisk();
  const e = new Error("disco lleno");
  let verified = 0;
  assert.throws(
    () =>
      writeAllOrRestore(FILES, {
        write: failingWriteOnce(fake, "Cargo.toml", e),
        verify: () => (verified += 1),
      }),
    (error) => error === e,
  );
  assert.deepEqual(diskState(fake.disk), { toml: "t0", lock: "l0" });
  assert.equal(fake.calls.some(([, text]) => text === "l1"), false);
  assert.equal(verified, 0);
});

test("fallo_al_restaurar_lo_informa", () => {
  const fake = fakeDisk();
  const e = new Error("versión distinta");
  const write = (path, text) => {
    if (path === "Cargo.toml" && text === "t0") throw new Error("sin permisos");
    fake.write(path, text);
  };
  assert.throws(
    () => writeAllOrRestore(FILES, { write, verify: () => { throw e; } }),
    (error) =>
      error.message === "versión distinta; no se pudo restaurar: Cargo.toml" && error.cause === e,
  );
  assert.equal(fake.disk.get("Cargo.lock"), "l0");
});
