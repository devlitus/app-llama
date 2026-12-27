import { test } from "node:test";
import assert from "node:assert/strict";
import { buildReleaseNotes, escapeMentions, RELEASE_NOTES_FOOTER } from "./release-notes.mjs";

const commit = (message, sha = "abcdef1234") => ({ sha, message });
const notesOf = (messages, previousTag = null, maxLength) =>
  buildReleaseNotes({ commits: messages.map((message) => commit(message)), previousTag, maxLength });

test("notas_agrupadas_en_orden", () => {
  const notes = notesOf(["revert: r", "perf: p", "fix: f", "feat(ui): n"]);
  assert.equal(
    notes,
    [
      "Primera release de app-llama.",
      "",
      "## Novedades",
      "",
      "- **ui:** n (abcdef1)",
      "",
      "## Correcciones",
      "",
      "- f (abcdef1)",
      "",
      "## Rendimiento",
      "",
      "- p (abcdef1)",
      "",
      "## Reversiones",
      "",
      "- r (abcdef1)",
      "",
      RELEASE_NOTES_FOOTER,
      "",
    ].join("\n"),
  );
});

test("notas_omiten_no_publicables", () => {
  const notes = notesOf(["docs: d", "chore: c", "Merge pull request #1 from a/b", "feat: n"]);
  assert.ok(notes.includes("- n (abcdef1)"));
  assert.ok(!notes.includes("- d "));
  assert.ok(!notes.includes("- c "));
  assert.ok(!notes.includes("Merge pull"));
});

test("notas_breaking_solo_en_incompatibles", () => {
  const notes = notesOf(["feat(core)!: api"]);
  assert.equal(notes.split("- **core:** api (abcdef1)").length, 2);
  assert.ok(notes.includes("## Cambios incompatibles\n\n- **core:** api (abcdef1)\n"));
  assert.ok(!notes.includes("## Novedades"));
});

test("notas_incompatibles_antes_que_novedades", () => {
  const notes = notesOf(["feat: n", "fix!: roto"]);
  assert.ok(notes.indexOf("## Cambios incompatibles") < notes.indexOf("## Novedades"));
});

test("notas_formato_con_ambito", () => {
  const notes = buildReleaseNotes({ commits: [commit("fix(hf): token")], previousTag: null });
  assert.ok(notes.split("\n").includes("- **hf:** token (abcdef1)"));
});

test("notas_formato_sin_ambito", () => {
  const notes = buildReleaseNotes({ commits: [commit("fix: token")], previousTag: null });
  assert.ok(notes.split("\n").includes("- token (abcdef1)"));
});

test("notas_conservan_orden_de_entrada", () => {
  const notes = notesOf(["feat: b", "feat: a"]);
  assert.ok(notes.indexOf("- b (") < notes.indexOf("- a ("));
});

test("notas_cabecera_con_previo", () => {
  assert.ok(notesOf(["feat: n"], "v0.1.0").startsWith("Cambios desde v0.1.0.\n\n"));
});

test("notas_cabecera_primera", () => {
  assert.ok(notesOf(["feat: n"], null).startsWith("Primera release de app-llama.\n\n"));
});

test("notas_pie_fijo", () => {
  const notes = notesOf(["feat: n"]);
  assert.equal(
    RELEASE_NOTES_FOOTER,
    "Instaladores de Windows (.msi y -setup.exe) sin firmar: ver docs/instalacion-sin-firma.md. El .dmg de macOS solo se publica con tags manuales (docs/empaquetado.md).",
  );
  assert.ok(notes.endsWith(`\n\n${RELEASE_NOTES_FOOTER}\n`));
});

test("notas_sin_publicables", () => {
  assert.equal(
    notesOf(["docs: d"], "v0.1.0"),
    `Cambios desde v0.1.0.\n\n${RELEASE_NOTES_FOOTER}\n`,
  );
});

test("notas_truncadas", () => {
  const messages = Array.from({ length: 50 }, (_, i) => `feat: entrada-${String(i).padStart(2, "0")}`);
  const withTen = notesOf(messages.slice(0, 10));
  const maxLength = withTen.length + 40;
  const notes = notesOf(messages, null, maxLength);
  const lines = notes.split("\n");
  const entries = lines.filter((line) => line.startsWith("- "));
  const last = entries[entries.length - 1];
  const visible = entries.length - 1;
  assert.ok(notes.length <= maxLength);
  assert.match(last, /^- … y \d+ cambios más$/);
  assert.equal(last, `- … y ${50 - visible} cambios más`);
  assert.ok(visible >= 10);
  assert.ok(notes.endsWith(`${last}\n\n${RELEASE_NOTES_FOOTER}\n`));
});

test("notas_truncado_elimina_secciones_vacias", () => {
  const messages = ["feat: aaaaaaaaaaaaaaaa", "fix: bbbbbbbbbbbbbbbb"];
  const full = notesOf(messages);
  const notes = notesOf(messages, null, full.length - 1);
  assert.ok(!notes.includes("## Correcciones"));
  assert.ok(notes.includes("- … y 1 cambios más\n"));
});

test("notas_sin_truncar_si_caben", () => {
  const notes = notesOf(["feat: a", "feat: b", "fix: c"]);
  assert.ok(!notes.includes("cambios más"));
});

const bigFeat = `feat: ${"x".repeat(500)}`;
const minimal = (header, omitted) =>
  `${header}\n\n- … y ${omitted} cambios más\n\n${RELEASE_NOTES_FOOTER}\n`;
const tooLong = (minimum, max) =>
  new Error(`las notas de release ocupan como mínimo ${minimum} caracteres y superan el máximo de ${max}`);

test("notas_truncado_extremo_solo_omitidos", () => {
  const notes = notesOf([bigFeat, "fix: y"], null, 300);
  assert.equal(notes, minimal("Primera release de app-llama.", 2));
  assert.ok(notes.length <= 300);
});

test("notas_truncado_extremo_con_previo", () => {
  assert.equal(notesOf([bigFeat], "v0.1.0", 300), minimal("Cambios desde v0.1.0.", 1));
});

test("notas_minimas_justo_en_el_maximo", () => {
  const expected = minimal("Primera release de app-llama.", 1);
  assert.equal(notesOf([bigFeat], null, expected.length), expected);
});

test("notas_minimas_no_caben_error", () => {
  const minimum = minimal("Primera release de app-llama.", 1).length;
  assert.throws(() => notesOf(["feat: a"], null, 50), tooLong(minimum, 50));
});

test("notas_sin_publicables_no_caben_error", () => {
  const minimum = `Cambios desde v0.1.0.\n\n${RELEASE_NOTES_FOOTER}\n`.length;
  assert.throws(() => notesOf(["docs: d"], "v0.1.0", 10), tooLong(minimum, 10));
});

test("mencion_entre_comillas_invertidas", () => {
  assert.equal(escapeMentions("avisar a @octocat"), "avisar a `@octocat`");
});

test("mencion_al_inicio", () => {
  assert.equal(escapeMentions("@octocat revisa"), "`@octocat` revisa");
});

test("mencion_varias", () => {
  assert.equal(escapeMentions("@a y @b-c"), "`@a` y `@b-c`");
});

test("mencion_de_paquete_con_ambito", () => {
  assert.equal(escapeMentions("subir @tauri-apps/api"), "subir `@tauri-apps/api`");
});

test("mencion_tras_parentesis", () => {
  assert.equal(escapeMentions("(@octocat)"), "(`@octocat`)");
});

test("correo_no_es_mencion", () => {
  const text = "escribir a soporte@ejemplo.com";
  assert.equal(escapeMentions(text), text);
});

test("arroba_suelta_no_es_mencion", () => {
  assert.equal(escapeMentions("a @ b"), "a @ b");
  assert.equal(escapeMentions("@-x"), "@-x");
});

test("mencion_en_codigo_intacta", () => {
  assert.equal(
    escapeMentions("usar `npm i @scope/pkg` y @otro"),
    "usar `npm i @scope/pkg` y `@otro`",
  );
});

test("referencia_issue_intacta", () => {
  assert.equal(escapeMentions("cierra #123"), "cierra #123");
});

test("notas_escapan_menciones", () => {
  const notes = notesOf(["fix(ui): avisar a @octocat"]);
  assert.ok(notes.split("\n").includes("- **ui:** avisar a `@octocat` (abcdef1)"));
});

test("mencion_tras_comilla_sin_pareja", () => {
  assert.equal(escapeMentions("usar ` y avisar a @octocat"), "usar \\` y avisar a `@octocat`");
});

test("comilla_sin_pareja_antes_de_mencion", () => {
  assert.equal(escapeMentions("a ` @b"), "a \\` `@b`");
});

test("comilla_sin_pareja_tras_mencion", () => {
  assert.equal(escapeMentions("@b y `"), "`@b` y \\`");
});

test("tramo_doble_intacto", () => {
  assert.equal(
    escapeMentions("usar ``npm i @scope/pkg`` y @otro"),
    "usar ``npm i @scope/pkg`` y `@otro`",
  );
});

test("tramo_doble_con_comilla_simple_dentro", () => {
  assert.equal(escapeMentions("``a ` @b`` y @c"), "``a ` @b`` y `@c`");
});

test("rachas_de_distinta_longitud_sin_pareja", () => {
  assert.equal(escapeMentions("`` @a `"), "\\`\\` `@a` \\`");
});

test("tramos_simples_emparejados_intactos", () => {
  assert.equal(escapeMentions("`@a` y `x` y @b"), "`@a` y `x` y `@b`");
});

test("mencion_entre_tramos_simples_escapada", () => {
  assert.equal(escapeMentions("`a` @x `b`"), "`a` `@x` `b`");
});

test("racha_mas_larga_no_cierra_tramo", () => {
  assert.equal(escapeMentions("`a`` @b` y @c"), "`a`` @b` y `@c`");
});

test("texto_sin_comillas_ni_menciones_intacto", () => {
  assert.equal(escapeMentions("cierra #12 sin cambios"), "cierra #12 sin cambios");
});
