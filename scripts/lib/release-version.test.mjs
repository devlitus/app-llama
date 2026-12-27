import { test } from "node:test";
import assert from "node:assert/strict";
import {
  appVersionFromMetadata,
  checkReleaseVersion,
  parsePaginatedReleases,
  pickDraftRelease,
} from "./release-version.mjs";

const metadataOf = (...packages) => ({ packages });

test("version_de_metadata_por_nombre", () => {
  const metadata = metadataOf({ name: "app-llama", version: "0.1.0" });
  assert.equal(appVersionFromMetadata(metadata), "0.1.0");
});

test("version_de_metadata_ignora_core", () => {
  const metadata = metadataOf(
    { name: "app-llama-core", version: "0.9.0" },
    { name: "app-llama", version: "0.1.0" },
  );
  assert.equal(appVersionFromMetadata(metadata), "0.1.0");
});

test("version_de_metadata_sin_app", () => {
  const metadata = metadataOf({ name: "app-llama-core", version: "0.9.0" });
  assert.throws(() => appVersionFromMetadata(metadata), /no contiene el paquete "app-llama"/);
});

test("version_de_metadata_duplicada", () => {
  const metadata = metadataOf(
    { name: "app-llama", version: "0.1.0" },
    { name: "app-llama", version: "0.2.0" },
  );
  assert.throws(() => appVersionFromMetadata(metadata), /varios paquetes "app-llama"/);
});

test("version_valida", () => {
  assert.equal(checkReleaseVersion("0.1.0"), null);
  assert.equal(checkReleaseVersion("255.255.65535"), null);
});

test("version_prerelease_rechazada", () => {
  assert.equal(typeof checkReleaseVersion("0.1.0-beta.1"), "string");
});

test("version_major_excede_msi", () => {
  assert.match(checkReleaseVersion("256.0.0"), /255/);
});

test("version_patch_excede_msi", () => {
  assert.match(checkReleaseVersion("1.0.65536"), /65535/);
});

test("version_cero_inicial_rechazada", () => {
  assert.equal(typeof checkReleaseVersion("01.0.0"), "string");
});

test("version_minor_excede_msi", () => {
  assert.equal(checkReleaseVersion("0.256.0"), "minor 256 excede el máximo de MSI (255)");
});

test("version_cero_inicial_en_minor_rechazada", () => {
  const result = checkReleaseVersion("1.01.0");
  assert.equal(typeof result, "string");
  assert.match(result, /ceros iniciales/);
});

test("version_cero_inicial_en_patch_rechazada", () => {
  const result = checkReleaseVersion("1.0.01");
  assert.equal(typeof result, "string");
  assert.match(result, /ceros iniciales/);
});

test("borrador_reutilizado", () => {
  const releases = [{ id: 7, tag_name: "v0.1.0", draft: true }];
  assert.deepEqual(pickDraftRelease(releases, "v0.1.0"), { action: "reuse", id: 7 });
});

test("borrador_creado_si_no_existe", () => {
  const releases = [{ id: 1, tag_name: "v0.0.9", draft: false }];
  assert.deepEqual(pickDraftRelease(releases, "v0.1.0"), { action: "create" });
});

test("borrador_no_confunde_tag_con_prefijo", () => {
  const releases = [{ id: 9, tag_name: "v0.1.0-rc", draft: false }];
  assert.deepEqual(pickDraftRelease(releases, "v0.1.0"), { action: "create" });
});

test("borrador_con_prefijo_no_se_reutiliza", () => {
  const releases = [{ id: 8, tag_name: "v0.1.0-rc", draft: true }];
  assert.deepEqual(pickDraftRelease(releases, "v0.1.0"), { action: "create" });
});

test("release_publicada_no_se_sobrescribe", () => {
  const releases = [{ id: 3, tag_name: "v0.1.0", draft: false }];
  assert.throws(() => pickDraftRelease(releases, "v0.1.0"), /ya publicada/);
});

test("varios_borradores_rechazados", () => {
  const releases = [
    { id: 4, tag_name: "v0.1.0", draft: true },
    { id: 5, tag_name: "v0.1.0", draft: true },
  ];
  assert.throws(() => pickDraftRelease(releases, "v0.1.0"), Error);
});

test("paginado_un_solo_array", () => {
  assert.deepEqual(parsePaginatedReleases('[{"id":1}]'), [{ id: 1 }]);
});

test("paginado_arrays_concatenados", () => {
  const text = '[{"id":1}][{"id":2}]\n[{"id":3}]';
  assert.deepEqual(parsePaginatedReleases(text), [{ id: 1 }, { id: 2 }, { id: 3 }]);
});

test("paginado_ignora_corchetes_dentro_de_cadenas", () => {
  const text = '[{"body":"a ][ \\" ] b"}][{"id":2}]';
  assert.deepEqual(parsePaginatedReleases(text), [{ body: 'a ][ " ] b' }, { id: 2 }]);
});

test("paginado_vacio_es_sin_releases", () => {
  assert.deepEqual(parsePaginatedReleases(""), []);
  assert.deepEqual(parsePaginatedReleases("[]\n[]"), []);
});

test("paginado_rechaza_json_que_no_es_array", () => {
  assert.throws(() => parsePaginatedReleases('{"message":"Not Found"}'), /array/);
});

test("paginado_rechaza_array_sin_cerrar", () => {
  assert.throws(() => parsePaginatedReleases('[{"id":1}'), /incompleto/);
});
