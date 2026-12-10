import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPush } from "./push-guard.mjs";
import { parseCommandList } from "./shell-words.mjs";
import { stripDataHeredocs } from "./shell-heredoc.mjs";

const FEATURE = "fix/002-falsos-positivos-hooks";
const TO_MAIN = /main\/master/;
const FORCE = /forzado/;
const OPAQUE = /no se puede analizar/;
const R5 = /R5/;

const verdictOf = (command, { branch = FEATURE, tool = "Bash" } = {}) =>
  checkPush(command, { tool, currentBranch: () => branch });

function assertAllowed(commands, options) {
  for (const command of commands) assert.equal(verdictOf(command, options).allow, true, command);
}

function assertDenied(commands, reason, options) {
  for (const command of commands) {
    const verdict = verdictOf(command, options);
    assert.equal(verdict.allow, false, command);
    assert.match(verdict.reason, reason, command);
  }
}

test("push_caso_1_rama_de_feature", () =>
  assertAllowed(["cd /w/app-llama && git log --oneline main..HEAD && git push -u origin chore/001-memoria 2>&1 | tail -5"]));

test("push_main_fuera_del_push", () =>
  assertAllowed([
    "git diff origin/main && git push -u origin fix/002-x",
    "git switch main; git switch fix/002-x && git push origin fix/002-x",
    "git log master..HEAD | head -3; git push origin HEAD:refs/heads/fix/002-x",
  ]));

test("push_rama_con_main_en_el_nombre", () => assertAllowed(["git push origin feat/003-main-ui", "git push origin feat/004-domain"]));

test("push_sin_push", () =>
  assertAllowed(["git log --oneline main..HEAD", "echo main --force", "git stash push -m wip"], { branch: "main" }));

test("push_a_main_bloqueado", () =>
  assertDenied(
    [
      "git push origin main",
      "git push origin master",
      "git push origin Main",
      "git push origin HEAD:main",
      "git push origin @:main",
      "git push origin feat/x:main",
      "git push origin :main",
      "git push origin refs/heads/main",
      "git push origin HEAD:refs/heads/master",
      "git push --delete origin main",
      "git push origin feat/x main",
      "git push origin main~0:feat/x",
      "git push origin 'refs/heads/*'",
      "git push --all origin",
      "git push --mirror origin",
      "git -C . push origin main",
      "env GIT_TRACE=1 git push origin main",
      "cd x && git push origin main",
      'git push origin "main"',
      String.raw`git push origin ma\in`,
      "git push -o ci.skip origin main",
    ],
    TO_MAIN,
  ));

test("push_forzado_bloqueado", () =>
  assertDenied(
    [
      "git push --force origin feat/x",
      "git push -f origin feat/x",
      "git push -uf origin feat/x",
      "git push --force-with-lease origin feat/x",
      "git push --force-with-lease=feat/x origin feat/x",
      "git push --forc origin feat/x",
      "git push origin +feat/x",
      "git push origin feat/x --force",
      "git push origin +main",
    ],
    FORCE,
  ));

test("push_implicito_en_main_bloqueado", () => {
  for (const branch of ["main", "master", "", null]) {
    assertDenied(["git push", "git push origin", "git push -u origin HEAD", "git push origin @", "git push --tags"], TO_MAIN, {
      branch,
    });
  }
});

test("push_implicito_en_rama_permitido", () => assertAllowed(["git push", "git push -u origin HEAD"]));

test("push_explicito_no_consulta_la_rama", () => {
  const currentBranch = () => {
    throw new Error("no debe consultarse");
  };
  assert.equal(checkPush("git push origin feat/x", { tool: "Bash", currentBranch }).allow, true);
});

test("push_no_analizable_bloqueado", () =>
  assertDenied(
    ["git push origin $BRANCH", 'git push origin "$(git branch --show-current)"', "git push origin `git branch --show-current`"],
    OPAQUE,
  ));

test("push_configuracion_en_linea_bloqueada", () =>
  assertDenied(["git -c remote.origin.push=refs/heads/x:refs/heads/main push", "git -c alias.p=push p origin feat/x"], OPAQUE));

test("push_heredoc_de_datos", () =>
  assertAllowed(["cat > /tmp/b.md <<'EOF'\ngit push --force origin main\nEOF\ngh pr create --body-file /tmp/b.md"]));

test("push_heredoc_tras_cd_permitido", () =>
  assertAllowed([
    "cd /tmp && cat > /tmp/b.md <<'EOF'\nusa `git push origin main`\nEOF\ngh pr create --title x --body-file /tmp/b.md",
    "cd /tmp && cat > /tmp/b.md <<'EOF'\nusa `git push origin main`\nEOF",
  ]));

test("push_heredoc_tras_cd_a_interprete_negado", () => {
  assertDenied(["cd x && bash <<'EOF'\ngit push origin main\nEOF"], TO_MAIN);
  assertDenied(["cd x && cat <<'EOF' | sh\ngit push origin main\nEOF"], TO_MAIN);
});

test("push_powershell_regla_anterior", () => {
  const options = { tool: "PowerShell" };
  assertAllowed(["git push origin feat/x"], options);
  assertDenied(["git log main; git push origin feat/x"], TO_MAIN, options);
  assertDenied(["git push origin $branch"], OPAQUE, options);
});

test("push_tras_palabra_reservada", () => {
  assertDenied(["if git push origin main; then x; fi", "! git push origin main"], TO_MAIN);
  assertDenied(["time git push --force origin x"], FORCE);
});

test("push_abreviaturas_de_opciones", () =>
  assertDenied(["git push --mirr origin", "git push --al origin", "git push --branc origin", "git push --mirror origin"], TO_MAIN));

test("push_ref_dwim", () =>
  assertDenied(["git push origin x:heads/main", "git push origin heads/main", "git push origin refs/heads/main"], TO_MAIN));

test("push_git_anidado_u_oculto", () => {
  assertDenied(["bash -c 'git push origin main'", 'powershell -c "git push origin master"'], TO_MAIN);
  assertDenied(['sh -c "git push --force origin x"'], FORCE);
  assertDenied(["printf main | xargs git push origin", "xargs -a f git push origin"], OPAQUE);
  assertDenied(
    [
      "env -S'git push origin main'",
      "env --split-string='git push origin main'",
      'GIT_EDITOR="git push origin main;true" git commit --allow-empty',
      'git -c core.editor="git push origin main;true" commit --allow-empty',
      'git -c core.pager="git push origin main;" log',
      "echo main | xargs -I{} sh -c 'git push origin {}'",
      "/usr/lib/git-core/git-push origin main",
      "git-push.exe origin main",
      "git-push --force origin x",
      "time git-push origin main",
    ],
    R5,
  );
  assertAllowed(["git-push origin feat/x", "GIT_EDITOR=vim git commit", 'git commit -m "fix: arreglo"']);
});

test("push_config_en_linea_y_opciones_globales", () => {
  assertDenied(["git --attr-source HEAD push origin main"], TO_MAIN);
  assertDenied(["git --unknown-opt push origin x"], OPAQUE);
  assertDenied(["git -c alias.p='!git p\"u\"sh origin main' p", "GIT_CONFIG_COUNT=1 git p origin x"], OPAQUE);
  assertDenied(
    [
      'git -c alias.x=push rebase -x "git x origin main" HEAD~1',
      'git -c alias.x=push submodule foreach "git x origin main"',
    ],
    OPAQUE,
  );
  assertAllowed(["git -c core.x=y log","git -c user.name=x commit -m y", "git --no-pager log"]);
});

test("push_herestring_y_alias", () => {
  assertDenied(
    [
      "bash <<< 'git push origin main'",
      'sh -s <<<"git push -f origin feat/x"',
      "alias gp='git push'\ngp origin main",
    ],
    /main\/master|forzado|no se puede analizar/,
  );
  assertAllowed(["cat <<< 'hola'", "alias ll='ls -la'"]);
});

test("push_flujo_normal_del_equipo", () =>
  assertAllowed([
    "git push -u origin fix/021-endurecer-push-guard",
    "git push",
    "git push -u origin HEAD",
    "git switch main && git pull && git switch -c fix/021-endurecer-push-guard",
    "git commit -m \"$(cat <<'EOF'\nfix(hooks): x\n\nalias gp='git push'\ngit push origin main\nEOF\n)\"",
    "cat > /tmp/b.md <<'EOF'\nalias gp='git push'\ngit push origin main\nEOF\ngh pr create --title \"fix(hooks): x\" --body-file /tmp/b.md",
    'git commit -m "docs: git hooks y alias"',
    "git log --oneline main..HEAD",
    "git -c core.quotepath=off diff-tree -r HEAD",
  ]));

test("push_herestring_en_main_y_descriptor", () => {
  assertDenied(["bash 0<<< 'git push origin main'"], TO_MAIN);
  assertDenied(["bash <<< 'git push'"], TO_MAIN, { branch: "main" });
  assertAllowed(["bash <<< 'git push origin feat/x'"]);
});

test("push_alias_con_prefijo", () =>
  assertDenied(
    [
      "builtin alias gp='git push'\ngp origin main",
      "command alias gp='git push'\ngp origin main",
      "X=1 alias gp='git push'\ngp origin main",
      "if true; then alias gp='git push'; fi\ngp origin main",
    ],
    OPAQUE,
  ));

test("push_alias_indirecto", () =>
  assertDenied(
    [
      "eval 'alias gp=git'\ngp push origin main",
      "alias gp='\"$G\" push'\nG=git\ngp origin main",
      'alias gp=g"i"t\ngp push origin main',
      'bash -c "alias gp=git"\ngp push origin main',
      "BASH_ALIASES[gp]=git\ngp push -f origin feat/x",
      "BASH_ALIASES+=([gp]='git push')\ngp origin main",
      "BASH_ALIASES[gp]='git push'\ngp",
      "BASH_ALIASES[gp]='git push'\ngp origin HEAD:ma''in",
    ],
    OPAQUE,
  ));

test("push_alias_sin_git_permitido", () =>
  assertAllowed([
    "alias ll='ls -la'",
    "rg -n alias scripts/lib",
    "git log --grep alias",
    "unalias gp",
    "cat > /tmp/a.md <<'EOF'\nalias gp='git push'\nEOF",
  ]));

test("push_alias_falsos_positivos_aceptados", () => {
  assertDenied(['echo "alias gp=git"', "gh issue create --title x --body \"alias gp='git push'\""], OPAQUE);
  assertDenied(["cat <<< 'git push origin main'"], TO_MAIN);
});

test("push_config_en_linea_sin_push_permitido", () =>
  assertAllowed([
    "git -c core.quotepath=off diff-tree -r HEAD",
    "git -c core.quotepath=off ls-remote origin",
    "git -c protocol.version=2 cat-file -p HEAD",
    "git -c x=y show-ref",
    "git -c color.ui=always log --grep=git",
  ]));

test("push_config_env_sondas_de_la_issue", () =>
  assertDenied(
    ["X=push git --config-env=alias.p=X p origin main", "export X=push\ngit --config-env=alias.p=X p origin main"],
    OPAQUE,
  ));

test("push_config_env_forma_separada", () =>
  assertDenied(
    ["git --config-env alias.p=X p origin main", "git --config-env alias.p=X p origin feat/x"],
    OPAQUE,
  ));

test("push_config_env_anidado", () =>
  assertDenied(
    [
      "X=push bash -c 'git --config-env=alias.p=X p origin main'",
      "X=push bash <<< 'git --config-env=alias.p=X p origin main'",
      'sh -c "git --config-env=alias.p=X p origin feat/x"',
    ],
    OPAQUE,
  ));

test("push_config_env_procesos_hijo", () =>
  assertDenied(
    [
      'git --config-env=alias.x=X rebase -x "git x origin main" HEAD~1',
      'git --config-env=alias.x=X submodule foreach "git x origin main"',
    ],
    OPAQUE,
  ));

test("push_config_env_builtin_permitido", () =>
  assertAllowed(["git --config-env=core.quotepath=X status", "git --config-env core.pager=P log --oneline"]));

test("push_config_env_falsos_positivos_aceptados", () =>
  assertDenied(
    [
      "git --config-env=core.quotepath=X ls-remote origin",
      'git commit -m "fix: usar git --config-env en doc"',
      'gh issue create --title x --body "usar git --config-env con \\"x\\""',
    ],
    OPAQUE,
  ));

test("push_config_env_busqueda_de_texto_permitida", () => assertAllowed(["rg -n \"GIT_CONFIG_\\w+\" scripts/git-hooks"]));

test("push_config_por_entorno_anidado", () =>
  assertDenied(
    [
      "GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=alias.p GIT_CONFIG_VALUE_0=push bash -c 'git p origin main'",
      "export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=alias.p GIT_CONFIG_VALUE_0=push\nbash -c 'git p origin main'",
    ],
    OPAQUE,
  ));

test("push_config_env_orden_no_analizable", () =>
  assertDenied(
    ["X=push bash -c \"bash -c \\\"bash -c 'git --config-env=alias.p=X p origin main'\\\"\""],
    OPAQUE,
  ));

// Cada nivel de `bash -c` escapa espacios y barras de la orden interna: así se llega a MAX_NESTING sin comillas.
const escapeWord = (text) => text.replaceAll(/[ \\]/g, (char) => `\\${char}`);
const nestInBash = (levels, inner) =>
  Array.from({ length: levels }).reduce((command) => `bash -c ${escapeWord(command)}`, inner);

test("push_config_env_profundidad_maxima", () => {
  const viaFlag = "git --config-env=alias.p=X p origin main";
  const envConfig = "GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=alias.p GIT_CONFIG_VALUE_0=push";
  assertDenied(
    [
      `X=push ${nestInBash(4, viaFlag)}`,
      `X=push ${nestInBash(5, viaFlag)}`,
      `X=push ${nestInBash(4, `${viaFlag} \\#c`)}`,
      `${envConfig} ${nestInBash(5, "git p origin main")}`,
    ],
    OPAQUE,
  );
});

test("push_anidado_menciona_git_sin_push_permitido", () =>
  assertAllowed([
    'git commit -m "docs: git hooks y alias"',
    "cat <<< 'git status'",
    "git -c color.ui=always log --grep=git",
    "echo scripts/git-hooks",
  ]));

test("push_anidado_con_barra_invertida", () => assertDenied(["sh -c 'g\\it push origin main'"], TO_MAIN));

const SPLIT_QUOTES_PROBES = [
  String.raw`bash -c "bash -c \"git pu''sh origin main\""`,
  String.raw`bash -c "bash -c \"git -c alias.p=pu''sh p origin main\""`,
  String.raw`bash -c "bash -c \"git push origin ma''in\""`,
];

test("push_no_analizable_con_comillas_partidas", () => {
  for (const probe of SPLIT_QUOTES_PROBES) {
    assert.equal(parseCommandList(stripDataHeredocs(probe)), null, probe);
  }
  assertDenied(SPLIT_QUOTES_PROBES, TO_MAIN);
});

test("push_no_analizable_forzado_con_comillas_partidas", () =>
  assertDenied(
    [String.raw`bash -c "bash -c \"git push --for''ce origin feat/x\""`, String.raw`bash -c "bash -c \"git pu''sh -f origin feat/x\""`],
    FORCE,
  ));

test("push_comillas_partidas_en_palabra_anidada", () => assertDenied([`env -S'git pu""sh origin main'`], TO_MAIN));

test("push_no_analizable_legitimo_permitido", () =>
  assertAllowed([
    String.raw`bash -c "git log --grep=\"fix\" main"`,
    String.raw`gh issue create --title x --body "usa \"git status\" en main"`,
    "git diff $BASE..HEAD",
    String.raw`bash -c "bash -c \"git pu''sh origin feat/x\""`,
  ]));

test("push_powershell_comillas_partidas", () => {
  const options = { tool: "PowerShell" };
  assertDenied(["git pu''sh origin main"], TO_MAIN, options);
  assertDenied(["git push origin feat/x -m '-f'"], FORCE, options);
  assertAllowed(["git push origin feat/x"], options);
});

const IMPLICIT_PROBES = [
  String.raw`bash -c "bash -c \"git push\""`,
  String.raw`bash -c "bash -c \"git pu''sh -u origin HEAD\""`,
];

test("push_no_analizable_implicito_en_main_bloqueado", () => {
  for (const probe of IMPLICIT_PROBES) {
    assert.equal(parseCommandList(stripDataHeredocs(probe)), null, probe);
    for (const branch of ["main", "master", "", null]) assertDenied([probe], TO_MAIN, { branch });
  }
});

test("push_no_analizable_implicito_en_rama_permitido", () => assertAllowed(IMPLICIT_PROBES));

test("push_no_analizable_sin_push_no_consulta_la_rama", () => {
  const currentBranch = () => {
    throw new Error("no debe consultarse");
  };
  const verdict = checkPush(String.raw`bash -c "git log --grep=\"x\""`, { tool: "Bash", currentBranch });
  assert.equal(verdict.allow, true);
});

test("push_no_analizable_en_main_falso_positivo_aceptado", () =>
  assertDenied([String.raw`bash -c "bash -c \"git push origin feat/x\""`], TO_MAIN, { branch: "main" }));
