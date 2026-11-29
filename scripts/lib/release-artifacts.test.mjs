import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  formatSha256Sums,
  selectInstallers,
  sha256File,
} from "./release-artifacts.mjs";

const MSI = "C:\\t\\bundle\\msi\\App_0.1.0_x64_en-US.msi";
const SETUP = "C:\\t\\bundle\\nsis\\App_0.1.0_x64-setup.exe";
const DMG = "/t/bundle/dmg/App_0.1.0_universal.dmg";

test("instaladores_windows", () => {
  const paths = [MSI, SETUP, "C:\\t\\release\\App.exe"];
  assert.deepEqual(selectInstallers(paths, "windows"), [MSI, SETUP]);
});

test("instaladores_windows_con_separador_posix", () => {
  const msi = "/t/msi/App_0.1.0_x64_en-US.msi";
  const setup = "/t/nsis/App_0.1.0_x64-setup.exe";
  assert.deepEqual(selectInstallers([setup, msi], "windows"), [msi, setup]);
});

test("instaladores_macos", () => {
  const paths = [DMG, "/t/bundle/macos/App.app"];
  assert.deepEqual(selectInstallers(paths, "macos"), [DMG]);
});

test("macos_ignora_tar_gz_y_sig", () => {
  const paths = [DMG, "/t/macos/App.app.tar.gz", "/t/macos/App.app.tar.gz.sig"];
  assert.deepEqual(selectInstallers(paths, "macos"), [DMG]);
});

test("falta_msi_error", () => {
  assert.throws(() => selectInstallers([SETUP], "windows"), /\.msi/);
});

test("falta_setup_error", () => {
  assert.throws(() => selectInstallers([MSI], "windows"), /-setup\.exe/);
});

test("falta_dmg_error", () => {
  assert.throws(() => selectInstallers(["/t/App.app"], "macos"), /\.dmg/);
});

test("dmg_duplicado_error", () => {
  const paths = [DMG, "/t/bundle/dmg/Other_universal.dmg"];
  assert.throws(() => selectInstallers(paths, "macos"), /\.dmg/);
});

test("msi_duplicado_error", () => {
  const paths = [MSI, "C:\\t\\msi\\Other.msi", SETUP];
  assert.throws(() => selectInstallers(paths, "windows"), /\.msi/);
});

test("ignora_firmas_updater", () => {
  const paths = [MSI, SETUP, `${MSI}.sig`, `${SETUP}.sig`];
  assert.deepEqual(selectInstallers(paths, "windows"), [MSI, SETUP]);
});

test("ignora_directorio_con_extension_de_instalador", () => {
  const paths = [MSI, SETUP, "C:\\t\\fake.msi\\App.exe"];
  assert.deepEqual(selectInstallers(paths, "windows"), [MSI, SETUP]);
});

test("plataforma_desconocida_error", () => {
  assert.throws(() => selectInstallers([DMG], "linux"), /linux/);
});

const hex = (char) => char.repeat(64);

test("sumas_ordenadas_formato", () => {
  const entries = [
    { name: "b.dmg", sha256: hex("a") },
    { name: "a.msi", sha256: hex("b") },
  ];
  assert.equal(
    formatSha256Sums(entries),
    `${hex("b")}  a.msi\n${hex("a")}  b.dmg\n`,
  );
});

test("suma_no_muta_la_entrada", () => {
  const entries = [
    { name: "b", sha256: hex("a") },
    { name: "a", sha256: hex("b") },
  ];
  formatSha256Sums(entries);
  assert.equal(entries[0].name, "b");
});

test("suma_hash_invalido", () => {
  assert.throws(
    () => formatSha256Sums([{ name: "a.msi", sha256: "xyz" }]),
    /a\.msi/,
  );
});

test("suma_hash_63_y_65_caracteres", () => {
  for (const sha256 of ["a".repeat(63), "a".repeat(65)]) {
    assert.throws(() => formatSha256Sums([{ name: "a.msi", sha256 }]), /a\.msi/);
  }
});

test("suma_hash_no_hexadecimal_de_64", () => {
  const sha256 = `${"a".repeat(63)}g`;
  assert.throws(() => formatSha256Sums([{ name: "a.msi", sha256 }]), /a\.msi/);
});

test("suma_hash_con_salto_de_linea_final", () => {
  const sha256 = `${"a".repeat(64)}\n`;
  assert.throws(() => formatSha256Sums([{ name: "a.msi", sha256 }]), /a\.msi/);
});

test("suma_hash_mayusculas_valido", () => {
  const sha256 = "ABCDEF0123456789".repeat(4);
  assert.equal(
    formatSha256Sums([{ name: "a.msi", sha256 }]),
    `${sha256}  a.msi\n`,
  );
});

test("suma_nombre_repetido", () => {
  const entries = [
    { name: "a.msi", sha256: hex("a") },
    { name: "a.msi", sha256: hex("b") },
  ];
  assert.throws(() => formatSha256Sums(entries), /a\.msi/);
});

const workDir = await mkdtemp(join(tmpdir(), "release-artifacts-"));
after(() => rm(workDir, { recursive: true, force: true }));

test("sha256_fichero_conocido", async () => {
  const file = join(workDir, "abc.txt");
  await writeFile(file, "abc");
  assert.equal(
    await sha256File(file),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
});

test("sha256_fichero_vacio", async () => {
  const file = join(workDir, "empty.txt");
  await writeFile(file, "");
  assert.equal(
    await sha256File(file),
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  );
});
