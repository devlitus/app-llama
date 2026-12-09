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

test("expansion_no_ruta_de_la_cli", () => {
  for (const word of ["*", "*.md", "$b", "$dest", "scripts/*.rs", "release-plan.mjs"]) {
    assert.equal(mayBeCliPath(word), false, word);
  }
});
