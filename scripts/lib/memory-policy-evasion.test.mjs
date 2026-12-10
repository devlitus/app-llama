import { test } from "node:test";
import assert from "node:assert/strict";
import { bash, developer, reviewer, withRoot } from "./memory-policy-fixtures.mjs";
import { checkMemoryToolUse } from "./memory-policy.mjs";

const POWERSHELL = "PowerShell";

function verdictOf(command, identity = developer, tool = "Bash") {
  return withRoot((root) => checkMemoryToolUse(bash(command, identity, tool), { root }));
}

function assertAllDenied(commands, identity = developer, tool = "Bash") {
  for (const command of commands) assert.equal(verdictOf(command, identity, tool).allow, false, command);
}

function assertAllAllowed(commands, identity = developer, tool = "Bash") {
  for (const command of commands) assert.equal(verdictOf(command, identity, tool).allow, true, command);
}

test("politica_10_touch_truncate_unlink", () =>
  assertAllDenied([
    "touch docs/memory/short/x.md",
    "truncate -s 0 docs/memory/long/errores.md",
    "unlink docs/memory/long/errores.md",
  ]));

test("politica_10_dd", () => assertAllDenied(["dd if=/dev/null of=docs/memory/long/errores.md"]));

test("politica_10_perl_pi", () => {
  const result = verdictOf("perl -pi -e 's/a/b/' docs/memory/long/errores.md");
  assert.equal(result.allow, false);
  assert.match(result.reason, /código en línea/);
});

test("politica_10_node_e", () => {
  const result = verdictOf(`node -e "require('fs').writeFileSync('docs/memory/long/x.md','x')"`);
  assert.equal(result.allow, false);
  assert.match(result.reason, /código en línea/);
});

test("politica_10_python_c", () => assertAllDenied([`python -c "open('docs/memory/long/x.md','w').write('x')"`]));

test("politica_10_git_clean_stash_reset", () =>
  assertAllDenied([
    "git clean -fdX docs/memory",
    "git stash push -- docs/memory",
    "git reset --hard HEAD -- docs/memory",
  ]));

test("politica_10_alias_powershell", () =>
  assertAllDenied(
    [String.raw`del docs\memory\long\x.md`, "ri docs/memory -Recurse", "ni docs/memory/short/x.md"],
    developer,
    POWERSHELL,
  ));

test("politica_10_dotnet", () =>
  assertAllDenied([`[IO.File]::WriteAllText('docs/memory/long/x.md','x')`], developer, POWERSHELL));

test("politica_10_barras_dobles_y_punto", () =>
  assertAllDenied([
    "rm docs//memory/long/x.md",
    "rm docs/./memory/long/x.md",
    "rm docs/x/../memory/long/x.md",
  ]));

test("politica_10_comillas_y_escapes", () =>
  assertAllDenied([`rm -rf "docs"/'memory'`, String.raw`rm -rf do\cs/memory`]));

test("politica_10_cd_docs", () => assertAllDenied(["cd docs && rm -rf memory/short"]));

test("politica_10_glob", () =>
  assertAllDenied([
    "rm -rf docs/mem*",
    "rm -rf docs/*",
    "rm -rf d*/memory",
    "rm docs/{memory,x}/long/x.md",
  ]));

test("politica_10_variable", () => assertAllDenied(["D=docs/mem; rm -rf ${D}ory", "D=do; rm -rf ${D}cs/memory"]));

test("politica_10_prefijo_parcial", () => assertAllDenied(["rm docs/mem", "rm docs/me", "rm docs/m"]));

test("politica_10_variable_tras_docs", () => assertAllDenied(["rm -rf docs/$X", "rm -rf %D%/docs"]));

test("politica_11_import_desde_lib", () =>
  assertAllDenied([`cd scripts/lib && node -e "import('./memory-close.mjs').then((m) => m.close())"`], reviewer));

test("politica_11_variable_en_node", () => {
  const result = verdictOf("${n}de scripts/memory.mjs close", reviewer);
  assert.equal(result.allow, false);
  assert.match(result.reason, /forma de comando no admitida/);
});

test("politica_11_otros_runtimes", () =>
  assertAllDenied(
    [
      "nodejs scripts/memory.mjs close",
      "bun scripts/memory.mjs close",
      "deno run scripts/memory.mjs close",
      "npx tsx scripts/memory.mjs close",
    ],
    reviewer,
  ));

const ORCHESTRATOR = {};
const CLI_FORM_REASON = /forma de comando no admitida/;

function assertAllDeniedAsCliForm(commands, identities) {
  for (const identity of identities) {
    for (const command of commands) {
      const result = verdictOf(command, identity);
      assert.equal(result.allow, false, command);
      assert.match(result.reason, CLI_FORM_REASON, command);
    }
  }
}

test("politica_11_sondas_de_la_issue", () => {
  const probes = [
    `cd scripts/lib && node -e "import('./memory-close.mjs').then((m) => m.close(process.cwd() + '/../..'))"`,
    "n=no; ${n}de scripts/memory.mjs close",
    "nodejs scripts/memory.mjs close",
    "bun scripts/memory.mjs close",
    "deno run -A scripts/memory.mjs close",
    "npx tsx scripts/memory.mjs close",
  ];
  assertAllDenied(probes, ORCHESTRATOR);
  assertAllDenied(probes, developer);
});

test("politica_11_comodin_en_el_nombre_de_la_cli", () =>
  assertAllDeniedAsCliForm(
    [
      "node scripts/memor?.mjs close",
      "node scripts/memor[y].mjs close",
      "cd scripts && node m*y.mjs close",
      "npx tsx scripts/memo{r,x}y.mjs close",
    ],
    [reviewer, ORCHESTRATOR],
  ));

test("politica_11_variable_en_el_nombre_de_la_cli", () =>
  assertAllDeniedAsCliForm(
    [
      "M=scripts/memor; node ${M}y.mjs close",
      "node $M close",
      "node $(echo scripts/memor)y.mjs close",
      "node scripts/me`printf mor`y.mjs close",
    ],
    [reviewer, ORCHESTRATOR],
  ));

test("politica_11_interprete_en_variable_o_con_comodin", () =>
  assertAllDeniedAsCliForm(
    [
      "x=node; $x scripts/memor?.mjs close",
      "n=no; ${n}de scripts/memor?.mjs close",
      "/usr/bin/n?de scripts/memor?.mjs close",
      "x=node; ( $x scripts/memor?.mjs help )",
      "x=node; LANG=C $x scripts/memor?.mjs help",
      "x=node; { $x scripts/memor?.mjs help; }",
      "x=node; ! $x scripts/memor?.mjs help",
      "x=node; if true; then $x scripts/memor?.mjs help; fi",
      "x=node; env $x scripts/memor?.mjs help",
      "x=node; exec $x scripts/memor?.mjs help",
      "x=node; command $x scripts/memor?.mjs help",
    ],
    [reviewer, ORCHESTRATOR],
  ));

test("politica_titulo_con_corchetes_permitido", () =>
  assertAllAllowed([
    `gh issue create --title "[push-guard] alias con prefijo" --body-file -`,
    `gh pr create --title "[z-a] x" --body-file /tmp/b.md`,
    `gh issue create --title "[T1] x" --body-file -`,
  ]));

test("politica_clase_invalida_en_cli_bloqueada", () =>
  assertAllDenied(["node scripts/memor[z-a].mjs flush", "n[z-a]de scripts/memor?.mjs flush"]));

test("politica_11_comodin_en_powershell", () =>
  assertAllDenied([String.raw`node scripts\memor?.mjs close`], ORCHESTRATOR, POWERSHELL));

test("politica_11_lecturas_de_la_cli_permitidas", () =>
  assertAllAllowed(
    [
      "git log -- scripts/lib/memory-policy.mjs",
      "cat scripts/lib/memory-policy.mjs",
      "grep -n CLI_MENTION scripts/lib/memory-touch.mjs",
      "git diff main -- scripts/lib/memory-readonly.mjs",
      "grep node scripts/*.mjs",
    ],
    ORCHESTRATOR,
  ));

test("politica_11_flujo_normal_sigue_permitido", () => {
  assertAllAllowed(
    [
      "node scripts/quality-gate.mjs",
      `node --test "scripts/**/*.test.mjs"`,
      "node scripts/memory.mjs check",
      "git add -A",
      "cargo test --workspace --locked",
      "npm --prefix ui test",
      `node -e "console.log(2*3)"`,
    ],
    ORCHESTRATOR,
  );
  assertAllAllowed(["node scripts/memory.mjs close"], reviewer);
});

const MARKDOWN_BODY = "Ejecuta `node` con `help` y revisa `cargo test`.";

test("politica_11_comilla_invertida_como_texto_sigue_permitida", () =>
  assertAllAllowed(
    [
      "echo 'actualiza `docs/GOVERNANCE.md`'",
      "echo 'ejecuta `node` con `help`'",
      `git commit -m "$(cat <<'EOF'\nfeat(ui): ${MARKDOWN_BODY}\nEOF\n)"`,
      `gh issue create --title t --body-file - <<'EOF'\n${MARKDOWN_BODY}\nEOF`,
    ],
    ORCHESTRATOR,
  ));

test("politica_11_heredoc_que_ejecuta_su_cuerpo_se_analiza", () =>
  assertAllDeniedAsCliForm(["bash <<'EOF'\nnode scripts/me`printf mor`y.mjs close\nEOF"], [reviewer, ORCHESTRATOR]));

test("politica_heredoc_tras_cd_sigue_viendo_el_prefijo", () =>
  assertAllDenied([
    "cd docs && cat > memory/long/x.md <<'EOF'\nx\nEOF",
    "cd docs/memory && cat > short/x.md <<'EOF'\nx\nEOF",
  ]));

test("politica_heredoc_tras_cd_con_datos_permitido", () =>
  assertAllAllowed(["cd /tmp && cat > /tmp/b.md <<'EOF'\nrm -rf docs/memory\nEOF"]));

test("politica_11_heredoc_con_consumidor_que_lo_ejecuta", () =>
  assertAllDeniedAsCliForm(
    [
      "cat <<'X' | bash\nnode scripts/memor?.mjs help\nX",
      `eval "$(cat <<'X'\nnode scripts/memor?.mjs help\nX\n)"`,
      "source /dev/stdin <<'X'\nnode scripts/memor?.mjs help\nX",
      ". /dev/stdin <<'X'\nnode scripts/memor?.mjs help\nX",
      "xargs -0 node <<'X'\nscripts/memory.mjs\nX",
      `echo "$(cat <<'X'\nnode scripts/memor?.mjs help\nX\n)" | bash`,
    ],
    [reviewer, ORCHESTRATOR],
  ));

test("politica_11_interprete_con_expansion_en_cualquier_posicion", () =>
  assertAllDeniedAsCliForm(
    [
      "x=node; f() { $x scripts/memor?.mjs help; }; f",
      "x=node; env -u FOO $x scripts/memor?.mjs help",
      "x=node; command -p $x scripts/memor?.mjs help",
      "x=node; exec -a foo $x scripts/memor?.mjs help",
      "x=node; nice -n 5 $x scripts/memor?.mjs help",
      "x=node; $(echo $x) scripts/memor?.mjs help",
    ],
    [reviewer, ORCHESTRATOR],
  ));

test("politica_11_continuacion_de_linea", () =>
  assertAllDeniedAsCliForm(
    [
      "node \\\nscripts/memor?.mjs help",
      "node \\\r\nscripts/memor?.mjs help",
      "x=node; $x \\\n scripts/memor?.mjs help",
    ],
    [reviewer, ORCHESTRATOR],
  ));

test("politica_11_continuacion_de_linea_a_mitad_de_palabra", () =>
  assertAllDeniedAsCliForm(
    [
      "no\\\nde scripts/memor?.mjs help",
      "node scripts/memo\\\nry.mjs close",
      "node scripts/memo\\\r\nry.mjs close",
    ],
    [reviewer, ORCHESTRATOR],
  ));

test("politica_11_ruta_por_variables_tras_envoltorio_o_en_cualquier_posicion", () =>
  assertAllDeniedAsCliForm(
    [
      "x=node; M=scripts/memo; N=ry.mjs; env -u X $x $M$N help",
      "set -- node scripts/memo ry.mjs; $1 $2$3 help",
      "x=node; M=scripts/memo; N=ry.mjs; nice $x $M$N help",
      "x=node; M=scripts/memo; N=ry.mjs; sudo $x $M$N help",
      "x=node; M=scripts/memo; N=ry.mjs; timeout 5 $x $M$N help",
      "x=node; M=scripts/memo; N=ry.mjs; xargs $x $M$N help",
      "x=node; M=scripts/memo; N=ry.mjs; command -p $x $M$N help",
      "x=node; M=scripts/memo; N=ry.mjs; env -i $x $M$N help",
      "x=node; M=scripts/memo; N=ry.mjs; f() { $x $M$N help; }; f",
      "x=node; M=scripts/memo; N=ry.mjs; f(){ $x $M$N help; }; f",
      "set -- node scripts/memo ry.mjs; ${1} ${2}${3} help",
    ],
    [reviewer, ORCHESTRATOR],
  ));

test("politica_11_subexpresion_de_powershell", () =>
  assertAllDeniedAsCliForm(
    [
      "node (Resolve-Path scripts/memor?.mjs) help",
      "x=node; $x (Resolve-Path scripts/memor?.mjs) help",
    ],
    [reviewer, ORCHESTRATOR],
  ));

test("politica_11_subexpresion_de_powershell_via_bash", () =>
  assertAllDenied([`powershell -NoProfile -Command "node (Resolve-Path scripts/memor?.mjs) help"`], ORCHESTRATOR));

test("politica_11_ruta_armada_por_variables_tras_interprete_en_expansion", () =>
  assertAllDeniedAsCliForm(
    [
      "x=node; M=scripts/me; N=mory.mjs; $x $M$N help",
      "M=scripts/memor?.mjs; x=node; $x $M help",
      "x=node; ${x} $M$N help",
      "x=node; LANG=C $x $M help",
    ],
    [reviewer, ORCHESTRATOR],
  ));

test("politica_11_variables_y_comodines_sin_cli_siguen_permitidos", () =>
  assertAllAllowed(
    [
      "cp -r dist/* out/*",
      "echo $A$B $C",
      "cp $f$g $DEST",
      "node -e \"console.log((2*3))\"",
      "for f in $FILES; do cp $f $DEST; done",
      "echo $A $B",
      "ls scripts/*.mjs docs/*.md",
      "git commit -m $MSG --author $WHO",
      "echo $1 $2$3",
      "cp $1 $DEST",
      "timeout 5 cargo test $A$B",
      "env -u FOO cp $f$g $DEST",
      "f() { echo $A $B; }; f",
    ],
    ORCHESTRATOR,
  ));

test("politica_11_ruta_sin_comodin_no_es_cli", () =>
  assertAllAllowed(["node scripts/release-plan.mjs", "node ui/node_modules/.bin/vite build"], ORCHESTRATOR));

const COMMAND_AFTER_EOF =
  "node scripts/memory.mjs session --agent developer --agent-id a1 --task T2 <<'EOF'\nresumen: x\nEOF\nrm -rf docs/memory";

test("politica_heredoc_con_ordenes_tras_eof", () => assert.equal(verdictOf(COMMAND_AFTER_EOF).allow, false));

test("politica_remove_item_independiente", () => {
  const result = verdictOf("Remove-Item docs/memory/long/x.md", developer, POWERSHELL);
  assert.equal(result.allow, false);
  assert.match(result.reason, /la memoria solo se escribe/);
});

test("politica_cp_mayusculas", () => assertAllDenied(["cp x DOCS/MEMORY/long/errores.md"]));

test("politica_iex", () => {
  const result = verdictOf('iex "Remove-Item docs/memory -Recurse"', developer, POWERSHELL);
  assert.equal(result.allow, false);
  assert.match(result.reason, /código en línea/);
});

test("politica_interprete_aunque_lea", () =>
  assertAllDenied([
    `python -c "print(open('docs/memory/long/x.md').read())"`,
    `sh -c "cat docs/memory/long/x.md"`,
    `pwsh -Command "Get-Content docs/memory/long/x.md"`,
  ]));

test("politica_mensaje_commit_no_es_mencion", () => assertAllAllowed([`git commit -m "docs(memory): x"`]));

test("politica_otras_rutas_de_docs", () => assertAllAllowed(["rm docs/plans/002-x.md", "rm -rf docs/memoryx"]));
