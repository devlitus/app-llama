import assert from "node:assert/strict";
import { test } from "node:test";
import { logRange, parsePlanArgs } from "./release-plan.mjs";

test("args_validos", () => {
  assert.deepEqual(parsePlanArgs(["--sha", "abc123", "--notes-out", "notas.md"]), {
    sha: "abc123",
    notesOut: "notas.md",
  });
});

test("args_en_otro_orden", () => {
  assert.deepEqual(parsePlanArgs(["--notes-out", "n.md", "--sha", "HEAD"]), {
    sha: "HEAD",
    notesOut: "n.md",
  });
});

test("args_sin_sha_error", () => {
  assert.throws(() => parsePlanArgs(["--notes-out", "n.md"]), {
    message: "uso: release-plan.mjs --sha <sha> --notes-out <fichero>",
  });
});

test("args_sin_notes_out_error", () => {
  assert.throws(() => parsePlanArgs(["--sha", "abc"]), {
    message: "uso: release-plan.mjs --sha <sha> --notes-out <fichero>",
  });
});

test("args_sha_como_opcion_de_git_error", () => {
  assert.throws(() => parsePlanArgs(["--sha", "--output=x", "--notes-out", "n.md"]), {
    message: 'el sha "--output=x" no puede empezar por "-"',
  });
});

test("args_notes_out_como_opcion_error", () => {
  assert.throws(() => parsePlanArgs(["--notes-out", "--sha", "HEAD"]), {
    message: 'el fichero de notas "--sha" no puede empezar por "-"',
  });
});

test("args_notes_out_guion_error", () => {
  assert.throws(() => parsePlanArgs(["--sha", "abc", "--notes-out", "-"]), {
    message: 'el fichero de notas "-" no puede empezar por "-"',
  });
});

test("args_notes_out_sin_valor_error", () => {
  assert.throws(() => parsePlanArgs(["--sha", "abc", "--notes-out"]), {
    message: "uso: release-plan.mjs --sha <sha> --notes-out <fichero>",
  });
});

test("args_notes_out_relativo_con_punto", () => {
  assert.deepEqual(parsePlanArgs(["--sha", "abc", "--notes-out", "./-n.md"]), {
    sha: "abc",
    notesOut: "./-n.md",
  });
});

test("rango_con_tag_previo", () => {
  assert.equal(logRange("v0.1.0", "abc"), "v0.1.0..abc");
});

test("rango_sin_tag_previo", () => {
  assert.equal(logRange(null, "abc"), "abc");
});
