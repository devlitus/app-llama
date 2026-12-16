import { test } from "node:test";
import assert from "node:assert/strict";
import { REPO_ENV_VARS } from "./git-env.mjs";
import { runStep } from "./gate-exec.mjs";

function withRepoEnv(body) {
  const saved = {};
  for (const name of REPO_ENV_VARS) {
    saved[name] = process.env[name];
    process.env[name] = "valor-de-prueba";
  }
  try {
    body();
  } finally {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}

test("gate_exec_hijos_sin_variables_git_de_repositorio", () =>
  withRepoEnv(() => {
    let received;
    const spawn = (_cmd, options) => {
      received = options;
      return { status: 0 };
    };
    assert.equal(runStep("x", "/tmp", spawn), true);
    for (const name of REPO_ENV_VARS) {
      assert.equal(name in received.env, false, `${name} no debe llegar al hijo`);
    }
    assert.ok("PATH" in received.env || "Path" in received.env);
  }));

test("gate_exec_estado_distinto_de_cero_es_fallo", () => {
  assert.equal(runStep("x", "/tmp", () => ({ status: 1 })), false);
});
