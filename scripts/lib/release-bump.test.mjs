import { test } from "node:test";
import assert from "node:assert/strict";
import { bumpLevel, highestBump, parseCommitMessage, parseGitLog } from "./release-bump.mjs";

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
