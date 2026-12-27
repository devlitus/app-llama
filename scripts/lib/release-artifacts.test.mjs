import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  formatSha256Sums,
  installerFileName,
  mergeSums,
  parsePathsArg,
  parseSha256SumsLine,
  selectArtifacts,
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

test("nombre_instalador_separador_windows", () => {
  assert.equal(installerFileName("C:\\t\\msi\\A.msi"), "A.msi");
});

test("nombre_instalador_separador_posix", () => {
  assert.equal(installerFileName("/t/dmg/A.dmg"), "A.dmg");
});

test("nombre_instalador_separadores_mezclados", () => {
  assert.equal(installerFileName("C:\\t/nsis\\A-setup.exe"), "A-setup.exe");
});

test("paths_arg_array_valido", () => {
  assert.deepEqual(parsePathsArg('["a","b"]'), ["a", "b"]);
});

const NOT_PATH_ARRAY = {
  message: "--paths debe ser un array JSON de rutas",
};

test("paths_arg_cadena_rechazada", () => {
  assert.throws(() => parsePathsArg('"x"'), NOT_PATH_ARRAY);
});

test("paths_arg_objeto_rechazado", () => {
  assert.throws(() => parsePathsArg('{"a":1}'), NOT_PATH_ARRAY);
});

test("paths_arg_elemento_no_cadena", () => {
  assert.throws(() => parsePathsArg("[1]"), NOT_PATH_ARRAY);
});

test("paths_arg_json_invalido", () => {
  assert.throws(() => parsePathsArg("["), /^Error: --paths no es JSON válido \(/);
});

test("linea_sumas_valida", () => {
  assert.deepEqual(parseSha256SumsLine(`${hex("a")}  a.msi`), {
    sha256: hex("a"),
    name: "a.msi",
  });
});

test("linea_sumas_nombre_con_espacios", () => {
  assert.equal(parseSha256SumsLine(`${hex("a")}  App 1.msi`).name, "App 1.msi");
});

test("linea_sumas_un_solo_espacio_rechazada", () => {
  assert.throws(
    () => parseSha256SumsLine(`${hex("a")} a.msi`),
    /formato inválido/,
  );
});

const SHA_ABC =
  "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
const SHA_VACIO =
  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

async function makeDir(files) {
  const dir = await mkdtemp(join(workDir, "case-"));
  for (const [name, content] of Object.entries(files)) {
    await writeFile(join(dir, name), content);
  }
  return dir;
}

async function makeSelectCase(files) {
  const dir = await makeDir({});
  const src = join(dir, "src");
  await mkdir(src);
  for (const [name, content] of Object.entries(files)) {
    await writeFile(join(src, name), content);
  }
  const paths = Object.keys(files).map((name) => join(src, name));
  return { paths, out: join(dir, "out") };
}

const readMergedSums = (dir) => readFile(join(dir, "SHA256SUMS.txt"), "utf8");

test("select_copia_instaladores_y_escribe_sumas", async () => {
  const { paths, out } = await makeSelectCase({
    "App_0.1.0_x64_en-US.msi": "abc",
    "App_0.1.0_x64-setup.exe": "",
    "App.exe": "x",
  });
  await selectArtifacts({ platform: "windows", paths, out });
  assert.deepEqual((await readdir(out)).sort(), [
    "App_0.1.0_x64-setup.exe",
    "App_0.1.0_x64_en-US.msi",
    "SHA256SUMS-windows.txt",
  ]);
  assert.equal(
    await readFile(join(out, "SHA256SUMS-windows.txt"), "utf8"),
    `${SHA_VACIO}  App_0.1.0_x64-setup.exe\n${SHA_ABC}  App_0.1.0_x64_en-US.msi\n`,
  );
});

test("select_falta_instalador_no_crea_salida", async () => {
  const { paths, out } = await makeSelectCase({
    "App_0.1.0_x64_en-US.msi": "abc",
  });
  await assert.rejects(
    selectArtifacts({ platform: "windows", paths, out }),
    /-setup\.exe/,
  );
  await assert.rejects(readdir(out), { code: "ENOENT" });
});

test("merge_combina_plataformas", async () => {
  const dir = await makeDir({
    "SHA256SUMS-windows.txt": `${hex("b")}  b.msi\n`,
    "SHA256SUMS-macos.txt": `${hex("a")}  a.dmg\n`,
    "notas.txt": "x",
  });
  await mergeSums(dir);
  assert.equal(
    await readMergedSums(dir),
    `${hex("a")}  a.dmg\n${hex("b")}  b.msi\n`,
  );
});

test("merge_ignora_su_propia_salida", async () => {
  const dir = await makeDir({
    "SHA256SUMS.txt": `${hex("c")}  viejo.msi\n`,
    "SHA256SUMS-windows.txt": `${hex("b")}  b.msi\n`,
  });
  await mergeSums(dir);
  assert.equal(await readMergedSums(dir), `${hex("b")}  b.msi\n`);
});

test("merge_sin_sumas_error", async () => {
  const dir = await makeDir({});
  await assert.rejects(mergeSums(dir), /no hay SHA256SUMS-\*\.txt/);
});

test("merge_linea_invalida_error", async () => {
  const dir = await makeDir({ "SHA256SUMS-windows.txt": "basura\n" });
  await assert.rejects(mergeSums(dir), /formato inválido: basura/);
});

test("merge_nombre_repetido_entre_plataformas", async () => {
  const line = `${hex("a")}  a.msi\n`;
  const dir = await makeDir({
    "SHA256SUMS-windows.txt": line,
    "SHA256SUMS-macos.txt": line,
  });
  await assert.rejects(mergeSums(dir), /nombre repetido: a\.msi/);
});
