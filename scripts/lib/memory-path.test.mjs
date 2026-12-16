import { test } from "node:test";
import assert from "node:assert/strict";
import { isMemoryPath } from "./memory-path.mjs";

const ROOT = "W:/r";

test("memoria_de_worktree_anidado_es_memoria", () => {
  assert.equal(isMemoryPath(ROOT, "W:/r/.claude/worktrees/042-x/docs/memory/short/a.md"), true);
});

test("memoria_de_worktree_con_barras_invertidas_y_mayusculas", () => {
  assert.equal(isMemoryPath("W:\\R", "W:\\R\\.Claude\\Worktrees\\042-x\\Docs\\Memory.\\a.md"), true);
});

test("carpeta_worktree_docs_memory_exacta", () => {
  assert.equal(isMemoryPath(ROOT, "W:/r/.claude/worktrees/042-x/docs/memory"), true);
});

test("plan_de_worktree_no_es_memoria", () => {
  assert.equal(isMemoryPath(ROOT, "W:/r/.claude/worktrees/042-x/docs/plans/a.md"), false);
});

test("memoria_bajo_subcarpeta_de_worktree_no_cuenta", () => {
  assert.equal(isMemoryPath(ROOT, "W:/r/.claude/worktrees/042-x/sub/docs/memory/a.md"), false);
});

test("memoria_del_proyecto_sigue_siendo_memoria", () => {
  assert.equal(isMemoryPath(ROOT, "W:/r/docs/memory/long/a.md"), true);
});
