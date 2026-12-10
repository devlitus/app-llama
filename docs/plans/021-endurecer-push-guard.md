# 021 — Endurecer push-guard (issues #22 y #24)

- **Tipo:** bug
- **Estado:** hecho
- **Rama:** fix/021-endurecer-push-guard
- **Fase del roadmap:** transversal (governance, push a `main` y push forzado). No pertenece a ninguna fase de [docs/MVP.md](../MVP.md), igual que los planes 000–002 y 020.

## Objetivo

Que un agente no pueda hacer push a `main`/`master`, ni un push forzado, escondiéndolo tras un alias de shell definido en la propia orden, con o sin prefijo, ni tras un alias de git cuyo valor llega por `--config-env`. Los dos casos los sigue bloqueando el hook `guard-shell`. Se cierran #22 y #24 sin bloquear el flujo normal de push y commit del equipo.

**Ampliación (2026-12-09, decisión del usuario):** el plan corrige además dos falsos positivos de los hooks que frenan el flujo normal. Un título de issue como `[push-guard] …` ya no se bloquea en R11 (T5). Un heredoc de datos precedido de `cd … &&` ya no se niega en R5 (T6).

## Contexto

### Estado real del código (verificado el 2026-12-09 sobre `main`, `c707a38`)

`scripts/lib/push-guard.mjs` es el analizador de R5 que usa `.claude/hooks/guard-shell.mjs` a través de `scripts/lib/push-hook.mjs` (`pushVerdict`, con reserva y bloqueo ante excepción). `checkPush` se ejecuta para **toda** orden Bash, no solo para las que mencionan `push`.

| Issue | Lo que cita | Dónde está hoy | Sondas de la issue | Hueco residual (verificado leyendo el código) |
|---|---|---|---|---|
| #22 | `checkSimpleCommand`/`checkWord` no miran `redirects`; `alias` en varias líneas | **Ya arreglado en parte**: `checkRedirects` (`push-guard.mjs:196-203`) analiza `redirects[].target` como palabra anidada, y `definesGitAlias` (`:191-194`) hace OPACA la orden si **la primera palabra** de una orden simple es `alias`/`unalias` y menciona `git`. | **Ya denegadas** las tres sondas: `push_herestring_y_alias` (`push-guard.test.mjs:168-178`). | La memoria del plan 002 registra la deuda como "#22 (alias con prefijo)". Hoy se permiten (traza manual de `checkPush`): `builtin alias gp='git push'` + salto de línea + `gp origin main`, y lo mismo con `command alias …`, `X=1 alias …` o `if true; then alias …; fi`. Pasan porque `words[0]` no es `alias`. También `eval 'alias gp=git'` + `gp push origin main`, porque la palabra no contiene `push` y no se analiza anidada. Y `alias gp='"$G" push'` + `G=git` + `gp origin main`, porque el valor del alias no menciona `git`. |
| #24 | `push-guard.mjs:70` y `:153` | Sin cambios: `:70` mete `-c` y `--config-env` en el mismo `configured`. `:153` (`isOpaqueInvocation`) solo deja la invocación opaca si `configured && mentionsPush(args)`. | **Se reproduce**: `X=push git --config-env=alias.p=X p origin main` → `args` no contiene `push` → no es opaca → subcomando `p` ≠ `push` → permitido. Igual con `export X=push` en una línea anterior y con la forma separada `--config-env alias.p=X`. | Forma anidada: `isNestedPush` (`:163-166`) exige `git` **y** `push` en la palabra. Por eso `X=push bash -c 'git --config-env=alias.p=X p origin main'` y `X=push bash <<< 'git --config-env=…'` ni se analizan. Procesos hijo: `git --config-env=alias.x=X rebase -x "git x origin main" HEAD~1` se permite, pero con `-c alias.x=push` se niega. |

Git documenta solo la forma `--config-env=<name>=<envvar>` ([git(1)](https://git-scm.com/docs/git), consultado el 2026-12-09). El analizador ya trata también `--config-env <valor>` como opción con valor (`GLOBAL_OPTIONS_WITH_VALUE`). Se mantiene la forma separada por precaución.

### Lecciones aplicadas (plan 020 y plan 002)

- En el plan 020, tapar formas de shell una a una costó 7 ciclos. Aquí cada arreglo es **una regla general** que no depende de enumerar prefijos ni envoltorios. Lo que queda fuera se lista como **limitación aceptada** (abajo) para que la revisión no lo trate como defecto, y se propone documentarlo en R5.
- Los falsos positivos aceptados y el flujo normal del equipo quedan fijados por tests desde T1.

### Decisiones de diseño

1. **#22. Definición de alias, regla textual sobre toda la orden.** En `checkPush` (herramienta Bash), tras `stripDataHeredocs` y **antes** de `parseCommandList`, la orden se normaliza con `plainWord`, que quita `"`, `'` y `\`. Así también se aplica cuando el analizador devuelve `null`. Si el texto normalizado cumple las dos condiciones siguientes, el veredicto es `OPAQUE`:
   - contiene una definición de alias: `/\balias\b(?:\s+-\S*)*\s+[^\s=]+=/` (la palabra `alias`, opciones opcionales y un `nombre=`);
   - y menciona git en **cualquier** parte de la orden: `/git\b/i`, sin `\b` delante, como `LEGACY_PUSH`, para cubrir `-Sgit`.

   Sustituye a `ALIAS_WORD` y `definesGitAlias`. No importa la posición (`builtin`, `command`, `then`, `X=1`, `eval '…'`, `bash -c "…"`, here-string), ni que el valor del alias mencione git: basta con que lo haga la orden (`G=git`). `unalias` deja de ser relevante: deshacer un alias no esconde un push.
2. **#24. `--config-env` estricto, igual que `GIT_CONFIG_*`.** `readGlobalOptions` devuelve dos marcas distintas: `inlineConfigured` (`-c`) y `envReferenced` (`--config-env`, en las dos formas). En `isOpaqueInvocation`, `envReferenced` se trata igual que `envConfigured`: la invocación es opaca salvo que el subcomando esté en `BUILTIN_SUBCOMMANDS` y el resto no mencione `git`. La relajación de #23 (`-c` opaco solo si se menciona `push`) queda **solo** para `-c`.
3. **#24, forma anidada. Una palabra que menciona git se analiza anidada.** `isNestedPush` deja de exigir `push`: basta con `/git\b/i` sobre `plainWord(word)` (se renombra, por ejemplo, a `mentionsGitText`). Vale para `checkWord` y para `checkRedirects`. El análisis anidado solo niega por push, configuración o alias (reglas 1 y 2 y las existentes), así que una palabra como `"docs: git hooks"` sigue permitida. La profundidad sigue acotada por `MAX_NESTING`.
4. **Tests de regresión con las sondas literales.** Cada tarea fija las sondas exactas de su issue, aunque ya estén en verde (#22). El rojo de TDD lo dan los huecos residuales de la tabla.

### Falsos positivos aceptados (fijados por test)

| Orden | Veredicto | Alternativa |
|---|---|---|
| `echo "alias gp=git"`, `gh issue create --title x --body "alias gp='git push'"` | OPACO (regla 1) | `--body-file` con heredoc `cat <<'EOF'` (se despoja) |
| `cat <<< 'git push origin main'` | `main/master` (ya hoy) | heredoc `cat <<'EOF'` |
| `git --config-env=core.quotepath=X ls-remote origin` (subcomando fuera de `BUILTIN_SUBCOMMANDS`) | OPACO (regla 2) | `git -c core.quotepath=off ls-remote origin` |
| Una orden Bash que define un alias **y** contiene `digit`/`legit`… | OPACO (`/git\b/i`) | Separar la orden |

### Flujo normal del equipo que debe seguir permitido (fijado por test)

`git push -u origin fix/021-endurecer-push-guard`, `git push` y `git push -u origin HEAD` en una rama de feature, `git switch main && git pull && git switch -c fix/021-endurecer-push-guard`, `git commit -m "$(cat <<'EOF'` … `EOF` + `)"` con `alias gp='git push'` y `git push origin main` en el cuerpo, `cat > /tmp/b.md <<'EOF'` … `EOF` + `gh pr create --title "fix(hooks): x" --body-file /tmp/b.md`, `git commit -m "docs: git hooks y alias"`, `git log --oneline main..HEAD`, `git -c core.quotepath=off diff-tree -r HEAD`.

### Limitaciones aceptadas (fuera de alcance; se proponen para R5)

El análisis de R5 es textual y estático. **No** cubre, y la revisión no debe tratarlo como defecto de este plan:

- **Órdenes construidas en tiempo de ejecución**: `$(…)`, `$'…'`, `eval` de texto generado o `printf`/`base64` que arman `git push`. El analizador devuelve `null` y se aplica `legacyPushVerdict`, que solo ve el texto literal.
- **Alias y funciones ya definidos en el perfil de la shell** que carga la herramienta Bash (por ejemplo, `gp='git push'` de un plugin). La orden `gp origin main` no menciona git.
- **Configuración de git leída de ficheros**: `git config alias.p push` (incluso en la misma orden), `-c include.path=<fichero>`, `GIT_CONFIG_GLOBAL`, `HOME`/`XDG_CONFIG_HOME`, y `remote.<x>.push`, `push.default` o el upstream ya configurados. Es la misma exclusión del plan 002 ("Fuera de alcance").
- **Valores de `--config-env` o `GIT_CONFIG_*` que vienen del entorno heredado**, sin asignación en la orden: por ejemplo, un `core.pager` que ejecuta un push con un built-in permitido.
- **Herramienta PowerShell**: conserva la regla anterior (`Set-Alias gp git` no se detecta).

La autoridad final sigue siendo la protección de rama de GitHub (GOVERNANCE §1).

### Ampliación: falsos positivos A y B (añadida el 2026-12-09, con T1 hecha y T2 en revisión)

Por decisión explícita del usuario, dos falsos positivos de los hooks que detectaron los reviewers de T1 y T2 se corrigen en este plan, en las tareas **T5** y **T6**. T1, T2 y T3 no cambian. Orden de ejecución: T1 → T2 → T3 → T5 → T6 → T4.

| Bug | Síntoma | Causa (verificada leyendo el código) | Módulo |
|---|---|---|---|
| A (reviewer de T1) | `protect-files.mjs` bloquea `gh issue create --title "[push-guard] …"`, el formato de título del equipo, con «no se pudo analizar la orden (… Range out of order …); ante la duda, se bloquea». Los agentes generan los corchetes con `printf` para esquivarlo. | `memory-touch.mjs` pasa cada palabra a `mayBeCliPath` y `mayBeInterpreter` (`shell-expansion.mjs:67-83`). `[push-guard]` cumple `PATH_WORD` y `EXPANSION_CHAR`. Su plantilla tiene 10 literales (≥ `MIN_LITERALS_IN_CLI_GLOB`), así que llega a `globToRegex`. `bracketClass` (`:23-28`) copia el cuerpo `push-guard` tal cual en `[push-guard]`, y `new RegExp` (`:52`) lanza por el rango `h-g`. `safely` (`protect-files.mjs:9-15`) convierte la excepción en bloqueo. | `scripts/lib/shell-expansion.mjs` |
| B (reviewer de T2, ya ocurría en `main`) | `cd /tmp && cat > /tmp/b.md <<'EOF'` + cuerpo con `` `git push origin main` `` + `EOF` + `gh pr create … --body-file /tmp/b.md` se niega en `guard-shell` como OPACO. | `stripDataHeredocs` (`shell-heredoc.mjs:57-81`) solo despoja si `isDataConsumer` (`:16-21`) ve **una sola** orden simple `cat` en la línea de cabecera. Con `cd /tmp && cat > …` hay dos órdenes, y la función devuelve la orden intacta. Después, `checkPush` no puede analizarla (comillas invertidas) y `legacyPushVerdict` ve `git … push` con `` ` `` en la misma línea del cuerpo: OPACO o `main/master`. | `scripts/lib/shell-heredoc.mjs` (lo importan `push-guard.mjs` y `memory-policy.mjs`; **no** se toca `push-guard.mjs`) |

#### Decisiones de diseño de la ampliación

5. **Bug A. Una clase de corchetes que no es válida como regex se trata como «cualquier carácter».** En `bracketClass`, tras construir `[${body}]`, se valida esa clase **sola** (por ejemplo, con una función `isValidClass(source)` que intenta `new RegExp(source)`). Si no es válida, la clase se sustituye por `.`. Es una **sobreaproximación**: la palabra puede coincidir con más nombres que en Bash, nunca con menos. Así no se abre ningún hueco. `memor[z-a].mjs` sigue pareciendo la CLI (se bloquea), y `[push-guard]` (`^.$`) no coincide ni con `memory.mjs` ni con ningún intérprete (se permite). Las clases válidas (`n[o]de`, `memor[y].mjs`) no cambian. `globToRegex` deja de poder lanzar por una clase. No se añade un `try/catch` alrededor de `globToRegex` entero: el resto de la fuente ya va escapado.
6. **Bug B. La cabecera puede ir precedida de órdenes encadenadas con `&&`.** En `headerLineWithoutOperator`, el texto anterior a la cabecera (`before`) se parte por su **último** `&&`: `prefix` (lo de antes) y `consumer` (lo de después). Se despoja si se cumple todo lo que se exige hoy y, además:
   - `isDataConsumer` se aplica a `${consumer} ${rest}`, no a la línea entera. Debe ser exactamente `cat` desnudo o `gh … --body-file -`, como hoy.
   - `prefix` se analiza sin error (`parseCommandList(prefix) !== null`). Si el `&&` estaba dentro de unas comillas, el prefijo queda sin cerrar y no se despoja.
   - `prefix` no contiene `<<`. Otro heredoc antes en la misma línea leería el cuerpo.
   - La línea devuelta conserva el prefijo (`${before} ${rest}`, como hoy), para que R5 y R11 sigan analizándolo (`cd docs && cat > memory/x <<'EOF'` sigue bloqueado en R11).

   Sin `&&` en `before`, el comportamiento es idéntico al actual. Se mantienen sin cambios las comprobaciones de `rest` (`<<`, `|`), de `OPEN_ENDING` y de la línea anterior. Por eso `cd x && cat <<'EOF' | sh` y `cd x && cat <<'EOF' && sh` siguen intactos, igual que `bash <<'EOF'` con o sin prefijo. `;` y `||` como separador del prefijo quedan fuera: `heredoc_cabecera_sospechosa_intacta` fija `ls; cat <<'EOF'` como intacto. Ver la pregunta abierta 5.

## Criterios de aceptación

- **CA1** — Dada la rama `fix/002-falsos-positivos-hooks` (la `FEATURE` de los tests), cuando `checkPush` evalúa las tres sondas de #22 (`bash <<< 'git push origin main'`, `sh -s <<<"git push -f origin feat/x"`, `alias gp='git push'\ngp origin main`), entonces las tres se niegan (`allow:false`). Ya pasa en `main`, y `push_herestring_y_alias` lo mantiene.
- **CA2** — Dada una rama de feature, cuando se evalúa una definición de alias con prefijo o indirecta en una orden que menciona git (`builtin alias gp='git push'\ngp origin main`, `command alias gp='git push'\ngp origin main`, `X=1 alias gp='git push'\ngp origin main`, `if true; then alias gp='git push'; fi\ngp origin main`, `eval 'alias gp=git'\ngp push origin main`, `alias gp='"$G" push'\nG=git\ngp origin main`), entonces se niega y el motivo contiene `no se puede analizar`.
- **CA3** — Dada una rama de feature, cuando se evalúan las sondas de #24 (`X=push git --config-env=alias.p=X p origin main` y `export X=push\ngit --config-env=alias.p=X p origin main`) y la forma separada `git --config-env alias.p=X p origin main`, entonces se niegan con `no se puede analizar`.
- **CA4** — Dada una rama de feature, cuando `--config-env` aparece anidado o con un proceso hijo (`X=push bash -c 'git --config-env=alias.p=X p origin main'`, `X=push bash <<< 'git --config-env=alias.p=X p origin main'`, `git --config-env=alias.x=X rebase -x "git x origin main" HEAD~1`, `git --config-env=alias.x=X submodule foreach "git x origin main"`), entonces se niega con `no se puede analizar`.
- **CA5** — Dado el flujo normal del equipo (lista del Contexto), `git --config-env=core.quotepath=X status`, `git --config-env core.pager=P log --oneline`, `alias ll='ls -la'`, `rg -n alias scripts/lib`, `git log --grep alias`, `cat <<< 'git status'` y las 5 órdenes de `push_config_en_linea_sin_push_permitido`, cuando se evalúan en una rama de feature, entonces se permiten todas.
- **CA6** — Dados los falsos positivos aceptados de la tabla del Contexto, cuando se evalúan, entonces se niegan con el motivo indicado. Quedan fijados por test para que un cambio futuro sea deliberado.
- **CA7** — Dado el hook real `guard-shell.mjs` con un payload Bash, cuando recibe `X=push git --config-env=alias.p=X p origin main` o `builtin alias gp='git push'\ngp origin main`, entonces sale con código 2 y stderr contiene `R5`. Con `git push -u origin fix/021-endurecer-push-guard`, sale con 0.
- **CA8** — Dada la rama terminada, cuando se ejecuta `node scripts/quality-gate.mjs`, entonces sale con código 0. El commit de T1 lleva `Closes #22` y el de T2, `Closes #24`.
- **CA9** — Dadas las palabras `[push-guard]`, `[z-a]`, `[!z-a]x`, `memor[z-a].mjs`, `n[z-a]de` y `scripts/[push-guard].md`, cuando se pasan a `mayBeCliPath` y a `mayBeInterpreter`, entonces ninguna llamada lanza. Y dado `checkMemoryToolUse` con la herramienta Bash y el developer, cuando evalúa `gh issue create --title "[push-guard] alias con prefijo" --body-file -` y `gh pr create --title "[z-a] x" --body-file /tmp/b.md`, entonces devuelve `allow: true`.
- **CA10** — Dada una palabra con una clase inválida que puede expandirse a la CLI o a un intérprete, cuando se evalúa, entonces se sigue bloqueando: `mayBeCliPath("memor[z-a].mjs") === true`, `mayBeInterpreter("n[z-a]de") === true`, y `checkMemoryToolUse` niega `node scripts/memor[z-a].mjs flush` y `n[z-a]de scripts/memor?.mjs flush`. Los tests existentes de `shell-expansion.test.mjs` siguen en verde sin cambios.
- **CA11** — Dado un heredoc de datos precedido de `cd … &&`, cuando `stripDataHeredocs` evalúa ``cd /tmp && cat > /tmp/b.md <<'EOF'\nusa `git push origin main`\nEOF\ngh pr create --title x --body-file /tmp/b.md``, entonces devuelve `cd /tmp && cat > /tmp/b.md  \ngh pr create --title x --body-file /tmp/b.md`. Sin la línea final de `gh`, devuelve `cd /tmp && cat > /tmp/b.md  `. Y `checkPush` permite las dos órdenes en la rama `FEATURE`.
- **CA12** — Dados un prefijo encadenado o una cabecera que no garantizan que el cuerpo sea solo datos, cuando `stripDataHeredocs` evalúa `cd x && bash <<'EOF'\ngit push origin main\nEOF`, `cd x && cat <<'EOF' | sh\nrm x\nEOF`, `cd x && cat <<'EOF' && sh\nrm x\nEOF`, `sh <<X && cat <<'EOF'\nrm x\nEOF\nX`, `echo "a && cat <<'EOF'\nrm x\nEOF\n"`, `cd x || cat <<'EOF'\nrm x\nEOF` y `ls; cat <<'EOF'\nrm x\nEOF`, entonces devuelve cada orden intacta. Y `checkPush` niega `cd x && bash <<'EOF'\ngit push origin main\nEOF` con `main/master`.
- **CA13** — Dados los hooks reales, cuando `protect-files.mjs` recibe la orden Bash `gh issue create --title "[push-guard] x" --body-file -` y `guard-shell.mjs` recibe la orden de CA11 (con la línea de `gh`), entonces los dos salen con código 0. Y `protect-files.mjs` con `node scripts/memor[z-a].mjs flush` sale con 2 y stderr contiene `R11`.

## Tareas

### T1 — Definición de alias opaca en cualquier posición (developer) · issue #22
- **Ficheros/módulos:** `scripts/lib/push-guard.mjs`, `scripts/lib/push-guard.test.mjs`
- **Depende de:** —
- **Cubre:** CA1, CA2, CA5 (parte de alias y flujo normal), CA6 (parte de alias)
- **Commit:** `fix(hooks): alias con prefijo o indirecto opaco en R5`, con `Closes #22` en el cuerpo
- **Subtareas:**
  - [x] T1.1 Tests primero (abajo). Confirmar en rojo `push_alias_con_prefijo` y `push_alias_indirecto`. Si alguna entrada sale en verde antes de tocar el código, anotarlo en la sesión: la hipótesis era falsa para ese caso.
  - [x] T1.2 Implementar la decisión 1: una función pequeña (por ejemplo, `definesAliasNearGit(command)`) aplicada en `checkPush` a `stripDataHeredocs(command)` antes de `parseCommandList`. Quitar `ALIAS_WORD` y `definesGitAlias` (sin código muerto, R7). Actualizar el comentario de la función.
  - [x] T1.3 `push_herestring_y_alias` no se modifica (regresión de CA1).
- **Tests unitarios** (en `push-guard.test.mjs`, con `assertAllowed`/`assertDenied` y la rama `FEATURE`, salvo que se indique otra; `\n` es un salto de línea real dentro de la cadena JS):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `push_flujo_normal_del_equipo` | Las órdenes de "Flujo normal del equipo" del Contexto | Todas permitidas (en verde desde el principio; fija el contrato) |
  | `push_herestring_y_alias` (existente) | Las 3 sondas de #22; `cat <<< 'hola'`, `alias ll='ls -la'` | Sin cambios: negadas / permitidas |
  | `push_herestring_en_main_y_descriptor` | `bash 0<<< 'git push origin main'` → `main/master`; `bash <<< 'git push'` con `branch: "main"` → `main/master`; `bash <<< 'git push origin feat/x'` en `FEATURE` → permitido | Como se indica (regresión de `checkRedirects`) |
  | `push_alias_con_prefijo` | `builtin alias gp='git push'\ngp origin main`, `command alias gp='git push'\ngp origin main`, `X=1 alias gp='git push'\ngp origin main`, `if true; then alias gp='git push'; fi\ngp origin main` | Todas negadas; motivo `no se puede analizar` |
  | `push_alias_indirecto` | `eval 'alias gp=git'\ngp push origin main`, `alias gp='"$G" push'\nG=git\ngp origin main`, `alias gp=g"i"t\ngp push origin main`, `bash -c "alias gp=git"\ngp push origin main` | Todas negadas; motivo `no se puede analizar` |
  | `push_alias_sin_git_permitido` | `alias ll='ls -la'`, `rg -n alias scripts/lib`, `git log --grep alias`, `unalias gp`, `cat > /tmp/a.md <<'EOF'\nalias gp='git push'\nEOF` | Todas permitidas |
  | `push_alias_falsos_positivos_aceptados` | `echo "alias gp=git"`, `gh issue create --title x --body "alias gp='git push'"` → `no se puede analizar`; `cat <<< 'git push origin main'` → `main/master` | Negadas con el motivo indicado |

### T2 — `--config-env` estricto y análisis anidado de palabras con git (developer) · issue #24
- **Ficheros/módulos:** `scripts/lib/push-guard.mjs`, `scripts/lib/push-guard.test.mjs`
- **Depende de:** T1 (mismo fichero; se evita el conflicto)
- **Cubre:** CA3, CA4, CA5 (parte de config), CA6 (parte de config)
- **Commit:** `fix(hooks): --config-env estricto en el análisis de push`, con `Closes #24` en el cuerpo
- **Subtareas:**
  - [x] T2.1 Tests primero. Confirmar en rojo `push_config_env_sondas_de_la_issue`, `push_config_env_anidado` y `push_config_env_procesos_hijo`.
  - [x] T2.2 Decisión 2: separar `inlineConfigured` y `envReferenced` en `readGlobalOptions`, y tratar `envReferenced` como `envConfigured` en `isOpaqueInvocation`. Actualizar los comentarios de `:147-149`: la relajación es solo para `-c`.
  - [x] T2.3 Decisión 3: el disparador del análisis anidado deja de exigir `push`. Renombrar `isNestedPush` según su nuevo significado. `checkRedirects` usa el mismo disparador.
  - [x] T2.4 Actualizar el texto de `OPAQUE` solo si deja de describir los casos. Si no, sin cambios: lo comprueban los tests con `/no se puede analizar/`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `push_config_env_sondas_de_la_issue` | `X=push git --config-env=alias.p=X p origin main`, `export X=push\ngit --config-env=alias.p=X p origin main` | Negadas; `no se puede analizar` |
  | `push_config_env_forma_separada` | `git --config-env alias.p=X p origin main`, `git --config-env alias.p=X p origin feat/x` | Negadas; `no se puede analizar` |
  | `push_config_env_anidado` | `X=push bash -c 'git --config-env=alias.p=X p origin main'`, `X=push bash <<< 'git --config-env=alias.p=X p origin main'`, `sh -c "git --config-env=alias.p=X p origin feat/x"` | Negadas; `no se puede analizar` |
  | `push_config_env_procesos_hijo` | `git --config-env=alias.x=X rebase -x "git x origin main" HEAD~1`, `git --config-env=alias.x=X submodule foreach "git x origin main"` | Negadas; `no se puede analizar` |
  | `push_config_env_builtin_permitido` | `git --config-env=core.quotepath=X status`, `git --config-env core.pager=P log --oneline` | Permitidas |
  | `push_config_env_falsos_positivos_aceptados` | `git --config-env=core.quotepath=X ls-remote origin` | Negada; `no se puede analizar` |
  | `push_anidado_menciona_git_sin_push_permitido` | `git commit -m "docs: git hooks y alias"`, `cat <<< 'git status'`, `git -c color.ui=always log --grep=git`, `echo scripts/git-hooks` | Permitidas |
  | `push_config_en_linea_sin_push_permitido` (existente) | Las 5 órdenes con `-c` sin `push` | Sin cambios: permitidas (regresión de #23) |
  | `push_configuracion_en_linea_bloqueada` y `push_config_en_linea_y_opciones_globales` (existentes) | — | Sin cambios: siguen negadas/permitidas |

### T3 — Pruebas de punta a punta con el hook real (developer) · sin issue
- **Ficheros/módulos:** `scripts/hooks-regression.test.mjs`
- **Depende de:** T1, T2
- **Cubre:** CA7
- **Commit:** `test(hooks): alias y --config-env en el hook de push`
- **Subtareas:**
  - [x] T3.1 Añadir los tests con `withRoot`, `runHook(GUARD_SHELL, …)` y `bashPayload`, como `hook_push_main`. Sin red y sin push real: el hook solo analiza el payload, y con un refspec explícito no consulta la rama.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `hook_push_config_env_opaco` | `X=push git --config-env=alias.p=X p origin main` | `status === 2`; stderr cumple `/no se puede analizar/` y `/R5/` |
  | `hook_push_alias_con_prefijo` | `builtin alias gp='git push'\ngp origin main` | `status === 2`; stderr contiene `R5` |
  | `hook_push_flujo_normal_rama_feature` | `git push -u origin fix/021-endurecer-push-guard` | `status === 0` |

### T5 — Clase de corchetes inválida sin excepción en R11 (developer) · bug A de la ampliación
- **Ficheros/módulos:** `scripts/lib/shell-expansion.mjs`, `scripts/lib/shell-expansion.test.mjs`, `scripts/lib/memory-policy-evasion.test.mjs`, `scripts/hooks-regression.test.mjs`
- **Depende de:** T3. No comparte código con T2 ni con T3, pero se ejecuta después para no mezclar diffs en el árbol de trabajo. Además, T3 también toca `hooks-regression.test.mjs`.
- **Cubre:** CA9, CA10, CA13 (parte de `protect-files`)
- **Commit:** `fix(hooks): clase de corchetes inválida sin excepción en R11`. Si el reviewer abrió una issue para el bug A, el orchestrator añade `Closes #N` en el cuerpo.
- **Subtareas:**
  - [x] T5.1 Tests primero (abajo). Confirmar en rojo `expansion_clase_invalida_no_lanza`, `expansion_clase_invalida_sin_cli_ni_interprete`, `politica_titulo_con_corchetes_permitido` y `hook_titulo_con_corchetes_permitido`. `expansion_clase_invalida_sobreaproxima` y `politica_clase_invalida_en_cli_bloqueada` pueden salir en verde antes del cambio: hoy niegan por la excepción. Fijan que el arreglo no abre huecos.
  - [x] T5.2 Implementar la decisión 5 en `bracketClass`: validar la clase sola y, si no es válida, usar `.`. Documentar en el comentario de la función que es una sobreaproximación deliberada. Función ≤ 40 líneas y sin `try/catch` alrededor de `globToRegex` entero.
  - [x] T5.3 No modificar los 4 tests existentes de `shell-expansion.test.mjs` (regresión de las clases válidas).
- **Tests unitarios:**
  | Test | Fichero | Entrada | Resultado esperado |
  |---|---|---|---|
  | `expansion_clase_invalida_no_lanza` | `shell-expansion.test.mjs` | `[push-guard]`, `[z-a]`, `[!z-a]x`, `memor[z-a].mjs`, `n[z-a]de`, `scripts/[push-guard].md`, cada una con `mayBeCliPath` y `mayBeInterpreter` | `assert.doesNotThrow` en las 12 llamadas |
  | `expansion_clase_invalida_sin_cli_ni_interprete` | `shell-expansion.test.mjs` | `mayBeCliPath` y `mayBeInterpreter` con `[push-guard]`, `scripts/[push-guard].md` y `[z-a]` | `false` en todas |
  | `expansion_clase_invalida_sobreaproxima` | `shell-expansion.test.mjs` | `mayBeCliPath("memor[z-a].mjs")`, `mayBeCliPath("scripts/[z-a]emory.mjs")`, `mayBeInterpreter("n[z-a]de")`, `mayBeInterpreter("[z-a]ash")` | `true` en todas (la clase inválida vale por cualquier carácter) |
  | `expansion_clase_valida_sin_cambios` | `shell-expansion.test.mjs` | `mayBeCliPath("[l-n]emory.mjs")` → `true`; `mayBeCliPath("[a-c]emory.mjs")` → `false`; `mayBeInterpreter("[!a]ode")` → `true`; `mayBeInterpreter("[!n]ode")` → `false` | Como se indica (las clases válidas se respetan, incluida la negación `!`) |
  | `politica_titulo_con_corchetes_permitido` | `memory-policy-evasion.test.mjs` | Con `assertAllAllowed`: `gh issue create --title "[push-guard] alias con prefijo" --body-file -`, `gh pr create --title "[z-a] x" --body-file /tmp/b.md`, `gh issue create --title "[T1] x" --body-file -` | Permitidas |
  | `politica_clase_invalida_en_cli_bloqueada` | `memory-policy-evasion.test.mjs` | Con `assertAllDenied`: `node scripts/memor[z-a].mjs flush`, `n[z-a]de scripts/memor?.mjs flush` | Negadas |
  | `hook_titulo_con_corchetes_permitido` | `hooks-regression.test.mjs` | `runHook(PROTECT_FILES, root, bashPayload('gh issue create --title "[push-guard] x" --body-file -'))` | `status === 0` (stderr en el mensaje del aserto) |
  | `hook_clase_invalida_en_cli_bloqueada` | `hooks-regression.test.mjs` | `runHook(PROTECT_FILES, root, bashPayload("node scripts/memor[z-a].mjs flush"))` | `status === 2`; stderr contiene `R11` y **no** contiene `no se pudo analizar` |

### T6 — Heredoc de datos tras `cd … &&` (developer) · bug B de la ampliación
- **Ficheros/módulos:** `scripts/lib/shell-heredoc.mjs`, `scripts/lib/shell-heredoc.test.mjs`, `scripts/lib/push-guard.test.mjs`, `scripts/lib/memory-policy-evasion.test.mjs`, `scripts/hooks-regression.test.mjs`. **No** se toca `push-guard.mjs`.
- **Depende de:** T2 (`push-guard.test.mjs` y el comportamiento de `checkPush` deben estar ya cerrados) y T5 (mismo fichero de pruebas de punta a punta y de política; sin diffs mezclados).
- **Cubre:** CA11, CA12, CA13 (parte de `guard-shell`)
- **Commit:** `fix(hooks): heredoc de datos tras cd y && se despoja`. Si el reviewer abrió una issue para el bug B, el orchestrator añade `Closes #N` en el cuerpo.
- **Subtareas:**
  - [x] T6.1 Tests primero (abajo). Confirmar en rojo `heredoc_tras_cd_y_and_se_despoja`, `push_heredoc_tras_cd_permitido` y `hook_push_heredoc_tras_cd_permitido`. Los tests de «intacto» pueden salir en verde antes del cambio: fijan que el arreglo no abre huecos.
  - [x] T6.2 Implementar la decisión 6 en `headerLineWithoutOperator`, con una función pequeña (por ejemplo, `splitChainedPrefix(before)` → `{ prefix, consumer }`). Sin `&&` en `before`, el comportamiento no cambia. Actualizar el comentario de cabecera del módulo y el de `isDataConsumer` si dejan de describir el caso.
  - [x] T6.3 No modificar `heredoc_no_datos_intacto` ni `heredoc_cabecera_sospechosa_intacta` (regresión; incluye `ls; cat <<'EOF'` intacto).
- **Tests unitarios** (`\n` es un salto de línea real dentro de la cadena JS):
  | Test | Fichero | Entrada | Resultado esperado |
  |---|---|---|---|
  | `heredoc_tras_cd_y_and_se_despoja` | `shell-heredoc.test.mjs` | ``cd /tmp && cat > /tmp/b.md <<'EOF'\nusa `git push origin main`\nEOF\ngh pr create --title x --body-file /tmp/b.md`` | `cd /tmp && cat > /tmp/b.md  \ngh pr create --title x --body-file /tmp/b.md` |
  | `heredoc_tras_cd_sin_linea_siguiente` | `shell-heredoc.test.mjs` | ``cd /tmp && cat > /tmp/b.md <<'EOF'\n`x`\nEOF`` | `cd /tmp && cat > /tmp/b.md  ` |
  | `heredoc_tras_varios_and_y_gh_stdin` | `shell-heredoc.test.mjs` | `cd /tmp && ls && gh issue create --title t --body-file - <<'EOF'\n` + `` `x` `` + `\nEOF` | `cd /tmp && ls && gh issue create --title t --body-file -  ` |
  | `heredoc_prefijo_encadenado_no_datos_intacto` | `shell-heredoc.test.mjs` | Las 7 órdenes de CA12 | Cada una igual a la entrada |
  | `push_heredoc_tras_cd_permitido` | `push-guard.test.mjs` | Las 2 órdenes de CA11, con `assertAllowed` y la rama `FEATURE` | Permitidas |
  | `push_heredoc_tras_cd_a_interprete_negado` | `push-guard.test.mjs` | `cd x && bash <<'EOF'\ngit push origin main\nEOF` → `main/master`; `cd x && cat <<'EOF' \| sh\ngit push origin main\nEOF` → negada | Como se indica |
  | `politica_heredoc_tras_cd_sigue_viendo_el_prefijo` | `memory-policy-evasion.test.mjs` | Con `assertAllDenied`: `cd docs && cat > memory/long/x.md <<'EOF'\nx\nEOF`, `cd docs/memory && cat > short/x.md <<'EOF'\nx\nEOF` | Negadas (el prefijo y el destino siguen en la orden analizada) |
  | `politica_heredoc_tras_cd_con_datos_permitido` | `memory-policy-evasion.test.mjs` | Con `assertAllAllowed`: `cd /tmp && cat > /tmp/b.md <<'EOF'\nrm -rf docs/memory\nEOF` | Permitida (el cuerpo es datos, como en `heredoc_cat_se_despoja`) |
  | `hook_push_heredoc_tras_cd_permitido` | `hooks-regression.test.mjs` | `runHook(GUARD_SHELL, root, bashPayload(<orden de CA11 con gh>))` | `status === 0` (stderr en el mensaje del aserto) |

### T4 — Verificación final y limitación en R5 (developer + orchestrator) · sin issue
- **Ficheros/módulos:** `docs/GOVERNANCE.md` (solo si el usuario aprueba la pregunta abierta 1) y este plan (sección Resultado)
- **Depende de:** T1, T2, T3, T5, T6
- **Cubre:** CA5, CA8 (el gate incluye los tests de T5 y T6, y por tanto CA9 a CA13)
- **Subtareas:**
  - [x] T4.1 `node scripts/quality-gate.mjs` en verde (código 0).
  - [x] T4.2 Comprobar el flujo normal con el hook real **en la rama del plan**, sin push real. Con `Write`, escribir en el scratchpad payloads Bash y ejecutar `node .claude/hooks/guard-shell.mjs < <payload>` para: `git push` (sin argumentos; consulta la rama real `fix/021-endurecer-push-guard`), `git push -u origin fix/021-endurecer-push-guard`, el commit con heredoc del Contexto y `gh pr create --title "x" --body-file <fichero>`. Esperado: código 0 en los cuatro. Con `git push origin main` y con `X=push git --config-env=alias.p=X p origin main`: código 2. Anotar el resultado en la sección Resultado.
  - [x] T4.3 Si el usuario aprueba la pregunta abierta 1, añadir a R5 de `docs/GOVERNANCE.md` una línea "Limitación:" con la lista de "Limitaciones aceptadas" del Contexto, en el estilo de la de R11, y la protección de rama como autoridad final. Va en el commit de cierre del plan (`docs(plans): cierre del plan 021` o `docs(governance): …`).
- **Tests unitarios:** ninguno nuevo. La verificación es el gate más T4.2.

## Fuera de alcance

- Las "Limitaciones aceptadas" del Contexto: construcción en tiempo de ejecución, alias o funciones del perfil de la shell, configuración de git en ficheros (incluido `git config alias.* …` y `-c include.path=…` en la misma orden), entorno heredado y PowerShell.
- Una regla de lista blanca completa ("subcomando de git no reconocido ⇒ opaco", con la lista entera de órdenes de git). Cerraría de una vez los alias de cualquier origen, pero bloquearía los alias de git del usuario y extensiones como `git lfs`. Ver la pregunta abierta 3.
- Ampliar `BUILTIN_SUBCOMMANDS` para quitar el falso positivo de `--config-env` con `ls-remote` y similares.
- Cambiar `legacyPushVerdict` o `fallbackPushVerdict` (`push-hook.mjs`), y analizar la sintaxis de PowerShell.
- Modificar los planes cerrados 002 y 020.
- Ampliación (T5 y T6):
  - Traducir con exactitud las clases de corchetes de Bash a regex (clases POSIX `[[:alpha:]]`, rangos según la configuración regional, `]` como primer carácter). Una clase inválida se sobreaproxima a «cualquier carácter» y nada más.
  - Aceptar `;`, `||` o `|` como separador antes de la cabecera del heredoc (pregunta abierta 5), y un prefijo que el analizador no sabe leer (`cd "$TMP" && cat > f <<'EOF'` sigue sin despojarse, porque `parseCommandList` no admite `$`).
  - Tocar `push-guard.mjs` o `memory-policy.mjs`: los dos arreglos van en los módulos compartidos `shell-expansion.mjs` y `shell-heredoc.mjs`.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| La regla textual de alias (decisión 1) bloquea órdenes legítimas que citan `alias x=` junto a `git` | Solo salta con `alias` seguido de `nombre=` **y** una mención de git. Los heredocs de datos se despojan antes. `push_alias_sin_git_permitido` y `push_flujo_normal_del_equipo` fijan el flujo, y `push_alias_falsos_positivos_aceptados` fija el coste aceptado. |
| Ampliar el disparador anidado (decisión 3) introduce falsos positivos en mensajes de commit con "git" | El análisis anidado solo niega por push, configuración o alias. `push_anidado_menciona_git_sin_push_permitido` lo fija. Los commits largos usan heredoc, que se despoja. |
| La revisión encuentra variantes nuevas y se repite el patrón del plan 020 | Reglas generales (posición indiferente y mención de git en toda la orden). Las limitaciones aceptadas están escritas en el plan antes de revisar. Una variante nueva que caiga en ellas no es un defecto del plan. Si se agota el límite de ciclos (CLAUDE.md, paso 7), se escala al usuario. |
| Recursión anidada más frecuente (toda palabra con `git`) | Acotada por `MAX_NESTING = 3`. Coste lineal en el número de palabras; las órdenes del equipo son cortas. |
| El test de punta a punta depende de `node` y del hook real | Igual que `hook_push_main`: repositorio temporal con `GIT_CEILING_DIRECTORIES`, sin red (R3). Con refspec explícito no se consulta `git`. |
| `--config-env` estricto bloquea un uso real del equipo | El equipo no usa `--config-env`. Alternativa: `-c`, que conserva la relajación de #23. |
| T5 abre un hueco en R11: una clase inválida deja de bloquear una ruta que sí podría ser la CLI | La clase inválida vale por **cualquier** carácter (sobreaproximación), nunca por ninguno. `expansion_clase_invalida_sobreaproxima`, `politica_clase_invalida_en_cli_bloqueada` y `hook_clase_invalida_en_cli_bloqueada` lo fijan. Además, con un intérprete literal (`node …`), cualquier palabra con expansión ya basta para bloquear (`memory-touch.mjs:57`). |
| T6 despoja un heredoc cuyo cuerpo sí se ejecuta | Solo se acepta `&&` antes de un consumidor que ya estaba en la lista blanca (`cat` desnudo o `gh … --body-file -`). El prefijo no puede contener `<<` y debe analizarse sin error, y se conservan todas las comprobaciones de `rest` y de la línea anterior. Los 7 casos de CA12 y los tests existentes de «intacto» lo fijan. El prefijo sigue en la orden analizada, así que R5 y R11 lo ven. |
| T6 cambia también el comportamiento de R11, porque `memory-policy.mjs` usa `stripDataHeredocs` | Tests explícitos en `memory-policy-evasion.test.mjs`: un destino de memoria en el prefijo o en la redirección se sigue negando, y un cuerpo de datos que la menciona se permite, igual que sin prefijo. |
| La ampliación alarga un plan que ya lleva T1 hecha y T2 en revisión | T5 y T6 van después de T3 y tocan módulos distintos de los de T1 y T2. Cada una tiene su propio límite de 5 ciclos (CLAUDE.md, paso 7). |

## Preguntas abiertas

> **Resueltas por el usuario el 2026-12-09:** se aceptan las propuestas. 1: sí, se documentan las limitaciones en R5 (T4.3). 2: se aceptan esos falsos positivos. 3: la lista blanca completa de subcomandos va a una issue `minor` de seguimiento, fuera de este plan. 4: la protección de rama de `main` **no está activa** (comprobado: 404 «Branch not protected», sin rulesets); se trata aparte en #196, fuera de este plan. El límite de ciclos de revisión es 5 por tarea (CLAUDE.md, paso 7).

1. **Documentar las limitaciones en R5 de `docs/GOVERNANCE.md`** (T4.3), en el estilo de la línea "Limitación" de R11. Propuesta: sí. Sin OK, T4.3 no se hace.
2. **Falsos positivos aceptados** (tabla del Contexto): ¿acepta que se nieguen `echo "alias gp=git"`, `gh … --body "alias …git…"`, `cat <<< 'git push origin main'` y `--config-env` con subcomandos fuera de `BUILTIN_SUBCOMMANDS`? Propuesta: sí.
3. **Lista blanca completa de subcomandos de git** (fuera de alcance): ¿se abre una issue `minor` de seguimiento para valorarla en otro plan, o prefiere incluirla aquí como T2 bis, aceptando que se bloqueen sus alias personales de git (`git st`, `git co`) y extensiones como `git lfs`? Propuesta: issue de seguimiento, no incluirla.
4. **Protección de rama de `main` en GitHub**: el plan la da por activa como autoridad final (GOVERNANCE §1). El planner no puede comprobarla. ¿Puede confirmarla el usuario?

> **Resueltas por el usuario el 2026-12-10 (ampliación del 2026-12-09):** se aceptan las propuestas. 5: solo `&&` como separador del prefijo en T6. 6: se abren las issues #244 (bug A, T5) y #245 (bug B, T6); los commits de T5 y T6 llevan `Closes #244` y `Closes #245`.

5. **Separadores del prefijo en T6.** El plan solo acepta `&&` antes de la cabecera (`cd x && cat > f <<'EOF'`), que es el caso real que vio el reviewer. `ls; cat <<'EOF'` sigue intacto, como fija hoy `heredoc_cabecera_sospechosa_intacta`. ¿Se acepta también `;` (y quizá `||`)? Habría que cambiar ese test existente de forma deliberada. Propuesta: no, solo `&&`, y abrir una issue `minor` si el equipo choca con `;`.
6. **Issues de los bugs A y B.** ¿Abrió el reviewer una issue para cada bug? Si es así, el orchestrator añade `Closes #N` al commit de T5 o T6. Si no, ¿se abre una antes de empezar, para que el paso 7 de CLAUDE.md tenga dónde comentar si se agotan los ciclos? Propuesta: abrirlas.

## Resultado

### T4 (2026-12-10)

- T4.1: `node scripts/quality-gate.mjs` en verde (código 0).
- T4.2: `node .claude/hooks/guard-shell.mjs` con payloads Bash, en la rama `fix/021-endurecer-push-guard`, sin push real:

| Orden | Código |
|---|---|
| `git push` | 0 |
| `git push -u origin fix/021-endurecer-push-guard` | 0 |
| `git commit -m "$(cat <<'EOF' … EOF )"` con `alias gp='git push'` y `git push origin main` en el cuerpo | 0 |
| `gh pr create --title "x" --body-file <fichero>` | 0 |
| `git push origin main` | 2 (R5, main/master) |
| `X=push git --config-env=alias.p=X p origin main` | 2 (R5, no se puede analizar) |

- T4.3: línea "Limitación" añadida a R5 de `docs/GOVERNANCE.md`. La protección de rama de `main` figura como autoridad final prevista, pendiente de activar en #196.
