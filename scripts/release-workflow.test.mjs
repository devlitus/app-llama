import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const workflow = await readFile(new URL("../.github/workflows/release.yml", import.meta.url), "utf8");

test("diagnostico_macos_no_aborta", () => {
  const assignments = workflow.split("\n").filter((line) => /="\$\((codesign|spctl) /.test(line));

  assert.ok(assignments.length >= 2, `se esperaban al menos 2 asignaciones y hay ${assignments.length}`);
  for (const line of assignments) {
    assert.ok(line.includes("|| {"), `sin diagnóstico: ${line.trim()}`);
  }
});

test("notarizacion_no_usa_tipo_install", () => {
  assert.ok(!workflow.includes("spctl -a -vv -t install"), "spctl sigue evaluando con -t install");
  assert.ok(workflow.includes("spctl -a -vv -t exec"), "spctl no evalúa la .app con -t exec");
});
