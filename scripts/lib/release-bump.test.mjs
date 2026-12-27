import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyBump,
  bumpLevel,
  checkManualTag,
  compareVersions,
  formatPlanOutput,
  highestBump,
  latestTagVersion,
  parseCommitMessage,
  parseGitLog,
  planRelease,
} from "./release-bump.mjs";

const levelOf = (message) => bumpLevel(parseCommitMessage(message));

test("commit_feat_con_ambito", () => {
  assert.deepEqual(parseCommitMessage("feat(ui): vista nueva"), {
    type: "feat",
    scope: "ui",
    breaking: false,
    description: "vista nueva",
  });
});

test("commit_sin_ambito", () => {
  assert.deepEqual(parseCommitMessage("fix: corrige el foco"), {
    type: "fix",
    scope: null,
    breaking: false,
    description: "corrige el foco",
  });
});

test("commit_con_exclamacion", () => {
  assert.deepEqual(parseCommitMessage("feat(core)!: cambia la API"), {
    type: "feat",
    scope: "core",
    breaking: true,
    description: "cambia la API",
  });
});

test("commit_breaking_change_en_pie", () => {
  assert.equal(parseCommitMessage("fix: x\n\nBREAKING CHANGE: y").breaking, true);
});

test("commit_breaking_change_con_guion", () => {
  assert.equal(parseCommitMessage("fix: x\n\nBREAKING-CHANGE: y").breaking, true);
});

test("breaking_change_en_asunto_no_cuenta", () => {
  const parsed = parseCommitMessage("docs: explica BREAKING CHANGE: x");
  assert.equal(parsed.type, "docs");
  assert.equal(parsed.breaking, false);
});

test("commit_crlf", () => {
  const parsed = parseCommitMessage("feat: x\r\n\r\nBREAKING CHANGE: y");
  assert.equal(parsed.description, "x");
  assert.equal(parsed.breaking, true);
});

test("commit_merge_ignorado", () => {
  const message = "Merge pull request #178 from devlitus/feat/014-descargas-foco-cola";
  assert.equal(parseCommitMessage(message), null);
});

test("commit_revert_de_git", () => {
  assert.deepEqual(parseCommitMessage('Revert "feat(ui): vista nueva"'), {
    type: "revert",
    scope: null,
    breaking: false,
    description: "feat(ui): vista nueva",
  });
});

test("commit_no_convencional", () => {
  assert.equal(parseCommitMessage("Actualiza cosas"), null);
});

test("tipo_desconocido", () => {
  assert.equal(parseCommitMessage("feature: x"), null);
});

test("tipo_en_mayusculas", () => {
  assert.equal(parseCommitMessage("Feat: x"), null);
});

test("nivel_feat_minor", () => {
  assert.equal(levelOf("feat: x"), "minor");
});

test("nivel_fix_perf_revert_patch", () => {
  assert.equal(levelOf("fix: x"), "patch");
  assert.equal(levelOf("perf: x"), "patch");
  assert.equal(levelOf("revert: x"), "patch");
  assert.equal(levelOf('Revert "fix: x"'), "patch");
});

test("nivel_tipos_sin_release", () => {
  for (const type of ["docs", "style", "refactor", "test", "build", "ci", "chore"]) {
    assert.equal(levelOf(`${type}: x`), null, type);
  }
});

test("nivel_breaking_cualquier_tipo", () => {
  assert.equal(levelOf("docs!: x"), "major");
  assert.equal(levelOf("chore: x\n\nBREAKING CHANGE: y"), "major");
});

test("nivel_de_null", () => {
  assert.equal(bumpLevel(null), null);
});

test("mayor_nivel_mezcla", () => {
  assert.equal(highestBump([null, "patch", "minor"]), "minor");
});

test("mayor_nivel_major_gana", () => {
  assert.equal(highestBump(["patch", "major", "minor"]), "major");
});

test("mayor_nivel_vacio", () => {
  assert.equal(highestBump([]), null);
  assert.equal(highestBump([null, null]), null);
});

test("git_log_dos_commits", () => {
  const text = "aaa\x00feat: x\n\ncuerpo\n\x1e\nbbb\x00fix: y\n\x1e\n";
  assert.deepEqual(parseGitLog(text), [
    { sha: "aaa", message: "feat: x\n\ncuerpo" },
    { sha: "bbb", message: "fix: y" },
  ]);
});

test("git_log_vacio", () => {
  assert.deepEqual(parseGitLog(""), []);
  assert.deepEqual(parseGitLog("\n"), []);
});

test("compara_numerico", () => {
  assert.ok(compareVersions("0.10.0", "0.9.0") > 0);
  assert.equal(compareVersions("1.0.0", "1.0.0"), 0);
  assert.ok(compareVersions("0.1.9", "0.2.0") < 0);
});

test("ultimo_tag_numerico", () => {
  assert.deepEqual(latestTagVersion(["v0.1.0", "v0.10.0", "v0.9.0"]), {
    tag: "v0.10.0",
    version: "0.10.0",
  });
});

test("ultimo_tag_ignora_invalidos", () => {
  assert.deepEqual(latestTagVersion(["v0.2.0-beta.1", "release-1", "v01.0.0", "v0.1.0"]), {
    tag: "v0.1.0",
    version: "0.1.0",
  });
});

test("ultimo_tag_sin_tags", () => {
  assert.equal(latestTagVersion([]), null);
});

test("bump_patch", () => {
  assert.equal(applyBump("0.1.0", "patch"), "0.1.1");
});

test("bump_minor_0x", () => {
  assert.equal(applyBump("0.1.3", "minor"), "0.2.0");
});

test("bump_major_0x_sube_minor", () => {
  assert.equal(applyBump("0.1.3", "major"), "0.2.0");
});

test("bump_major_1x", () => {
  assert.equal(applyBump("1.2.3", "major"), "2.0.0");
});

test("bump_minor_1x", () => {
  assert.equal(applyBump("1.2.3", "minor"), "1.3.0");
});

test("bump_excede_msi", () => {
  assert.throws(() => applyBump("0.255.0", "minor"), /255/);
});

test("bump_nivel_invalido", () => {
  for (const level of [null, "", "toString", "constructor", "__proto__", "hasOwnProperty"]) {
    assert.throws(
      () => applyBump("0.1.0", level),
      new Error(`nivel de versión desconocido: ${level}`),
    );
  }
});

const missingNulError = (fragment) => new Error(`entrada de git log sin separador NUL: "${fragment}"`);

test("git_log_trozo_sin_nul_error", () => {
  assert.throws(() => parseGitLog("sinnul\x1e"), missingNulError("sinnul"));
});

test("git_log_trozo_sin_nul_entre_validos", () => {
  assert.throws(() => parseGitLog("aaa\x00feat: x\x1e\nsinnul\n\x1e"), missingNulError("sinnul"));
});

test("git_log_trozo_sin_nul_largo_recortado", () => {
  assert.throws(() => parseGitLog(`${"x".repeat(100)}\x1e`), missingNulError("x".repeat(40)));
});

const plan = (reachableTags, allTags, messages, baseVersion = "0.1.0") =>
  planRelease({ reachableTags, allTags, baseVersion, messages });

test("primera_release_con_feat", () => {
  assert.deepEqual(plan([], [], ["feat: x"]), {
    release: true,
    version: "0.1.0",
    tag: "v0.1.0",
    previousTag: null,
    bump: "minor",
  });
});

test("primera_sin_publicables", () => {
  const result = plan([], [], ["docs: x", "Merge pull request #1 from a/b"]);
  assert.equal(result.release, false);
  assert.equal(result.version, "0.1.0");
});

test("primera_base_invalida", () => {
  assert.throws(() => plan([], [], ["feat: x"], "0.1.0-dev"), Error);
});

test("feat_tras_tag", () => {
  assert.deepEqual(plan(["v0.1.0"], ["v0.1.0"], ["fix: a", "feat: b"]), {
    release: true,
    version: "0.2.0",
    tag: "v0.2.0",
    previousTag: "v0.1.0",
    bump: "minor",
  });
});

test("solo_fix_tras_tag", () => {
  assert.equal(plan(["v0.1.0"], ["v0.1.0"], ["fix: a"]).version, "0.1.1");
});

test("breaking_en_0x", () => {
  assert.equal(plan(["v0.3.2"], ["v0.3.2"], ["feat(core)!: a"]).version, "0.4.0");
});

test("breaking_en_1x", () => {
  assert.equal(plan(["v1.2.3"], ["v1.2.3"], ["fix: a\n\nBREAKING CHANGE: b"]).version, "2.0.0");
});

test("sin_publicables_tras_tag", () => {
  assert.deepEqual(plan(["v0.1.0"], ["v0.1.0"], ["docs: a", "chore: b"]), {
    release: false,
    version: "0.1.0",
    tag: "v0.1.0",
    previousTag: "v0.1.0",
    bump: null,
  });
});

test("dos_merges_acumulados", () => {
  const messages = [
    "Merge pull request #3 from x/y",
    "fix: b",
    "Merge pull request #2 from x/z",
    "feat: a",
  ];
  const result = plan(["v0.1.0"], ["v0.1.0"], messages);
  assert.equal(result.version, "0.2.0");
  assert.equal(result.release, true);
});

test("version_calculada_ya_existe", () => {
  assert.throws(() => plan(["v0.1.0"], ["v0.1.0", "v0.2.0"], ["feat: x"]), /v0\.2\.0/);
});

test("version_no_supera_la_mayor", () => {
  assert.throws(() => plan(["v0.1.0"], ["v0.1.0", "v0.5.0"], ["feat: x"]), /v0\.5\.0/);
});

test("sin_publicables_no_valida_existencia", () => {
  assert.equal(plan(["v0.1.0"], ["v0.1.0", "v0.5.0"], ["docs: x"]).release, false);
});

test("toma_el_mayor_tag_alcanzable", () => {
  const result = plan(["v0.4.0", "v1.0.0"], ["v0.4.0", "v1.0.0"], ["fix: a"]);
  assert.equal(result.version, "1.0.1");
  assert.equal(result.previousTag, "v1.0.0");
});

test("tag_manual_sin_otros", () => {
  assert.equal(checkManualTag("v0.1.0", ["v0.1.0"]), null);
});

test("tag_manual_mayor", () => {
  assert.equal(checkManualTag("v1.0.0", ["v0.3.0", "v1.0.0"]), null);
});

test("tag_manual_no_mayor", () => {
  assert.match(checkManualTag("v0.2.0", ["v0.3.0", "v0.2.0"]), /v0\.3\.0/);
});

test("tag_manual_prerelease", () => {
  assert.match(checkManualTag("v0.1.0-beta.1", []), /0\.1\.0-beta\.1/);
});

test("tag_manual_sin_v", () => {
  assert.match(checkManualTag("0.1.0", []), /"0\.1\.0"/);
});

test("tag_manual_excede_msi", () => {
  assert.match(checkManualTag("v256.0.0", []), /255/);
});

test("salida_plan_formato", () => {
  assert.equal(
    formatPlanOutput({ release: true, version: "0.2.0", tag: "v0.2.0", previousTag: "v0.1.0" }),
    "release=true\nversion=0.2.0\ntag=v0.2.0\nprevious_tag=v0.1.0",
  );
});

test("salida_plan_sin_previo", () => {
  assert.equal(
    formatPlanOutput({ release: true, version: "0.1.0", tag: "v0.1.0", previousTag: null }),
    "release=true\nversion=0.1.0\ntag=v0.1.0\nprevious_tag=",
  );
});
