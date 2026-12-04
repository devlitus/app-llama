import { test } from "node:test";
import assert from "node:assert/strict";
import { setLockVersions, setWorkspaceVersion } from "./set-version.mjs";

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
