import { test } from "node:test";
import assert from "node:assert/strict";
import { mayBeCliPath, mayBeInterpreter } from "./shell-expansion.mjs";

test("expansion_interprete_posible", () => {
  for (const word of ["$x", "${n}de", "n?de", "/usr/bin/n?de", "n[o]de", "{node,bun}", "$(echo", "%x%.exe"]) {
    assert.equal(mayBeInterpreter(word), true, word);
  }
});

test("expansion_no_interprete", () => {
  for (const word of ["*", "dist/*", "*.rs", "src/*.js", "cp", "node", "$HOME/foo", "a?b"]) {
    assert.equal(mayBeInterpreter(word), false, word);
  }
});

test("expansion_ruta_de_la_cli_posible", () => {
  for (const word of ["scripts/memor?.mjs", "m*y.mjs", "scripts/memo{r,x}y.mjs", "${m}y.mjs", "$(echo", "memor[y].mjs", "*.mjs"]) {
    assert.equal(mayBeCliPath(word), true, word);
  }
});

const INVALID_CLASS_WORDS = ["[push-guard]", "[z-a]", "[!z-a]x", "memor[z-a].mjs", "n[z-a]de", "scripts/[push-guard].md"];

test("expansion_clase_invalida_no_lanza", () => {
  for (const word of INVALID_CLASS_WORDS) {
    assert.doesNotThrow(() => mayBeCliPath(word), word);
    assert.doesNotThrow(() => mayBeInterpreter(word), word);
  }
});

test("expansion_clase_invalida_sin_cli_ni_interprete", () => {
  for (const word of ["[push-guard]", "scripts/[push-guard].md", "[z-a]"]) {
    assert.equal(mayBeCliPath(word), false, word);
    assert.equal(mayBeInterpreter(word), false, word);
  }
});

test("expansion_clase_invalida_sobreaproxima", () => {
  for (const word of ["memor[z-a].mjs", "scripts/[z-a]emory.mjs"]) {
    assert.equal(mayBeCliPath(word), true, word);
  }
  for (const word of ["n[z-a]de", "[z-a]ash"]) {
    assert.equal(mayBeInterpreter(word), true, word);
  }
});

test("expansion_clase_valida_sin_cambios", () => {
  assert.equal(mayBeCliPath("[l-n]emory.mjs"), true);
  assert.equal(mayBeCliPath("[a-c]emory.mjs"), false);
  assert.equal(mayBeInterpreter("[!a]ode"), true);
  assert.equal(mayBeInterpreter("[!n]ode"), false);
});

test("expansion_no_ruta_de_la_cli", () => {
  for (const word of ["*", "*.md", "$b", "$dest", "scripts/*.rs", "release-plan.mjs"]) {
    assert.equal(mayBeCliPath(word), false, word);
  }
});
