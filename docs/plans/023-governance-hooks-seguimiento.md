# 023 — Seguimiento de governance: M7 (#236, #237), push-guard (#250, #248) y protección de `main` (#196)

- **Tipo:** chore
- **Estado:** descartado
- **Rama:** chore/023-governance-hooks-seguimiento
- **Motivo del descarte (2026-12-11):** el usuario cerró el 2026-12-10 todas las issues del plan (#236, #237, #248, #250, #196 y #252–#257) porque solo afectan al harness y a la governance del repositorio, no al funcionamiento de la app. T1 agotó los 5 ciclos de revisión sin `APPROVED` (memoria media del plan) y su código no llegó a integrarse. No se hace ninguna tarea; `main` sigue sin ruleset y los límites de R11 y R5 quedan como están documentados hoy.
- **Fase del roadmap:** transversal (governance: R5, R11 y §1). No pertenece a ninguna fase de [docs/MVP.md](../MVP.md), igual que los planes 000–002 y 020–022.

## Objetivo

Que un agente no pueda ejecutar la CLI de memoria (R11) escondiendo el intérprete en una variable detrás de una redirección, una función, un `case`, un `find -exec` o un envoltorio desconocido, ni armando intérprete y ruta con una sola palabra. Además, el push-guard (R5) deja de bloquear órdenes legítimas que solo citan el slug `push-guard`, y la governance dice la verdad sobre la protección de `main`. El flujo normal del equipo (git, gh, `node scripts/quality-gate.mjs`, `node scripts/memory.mjs`, cargo y npm) sigue permitido.

## Contexto

### Antecedentes

- **Plan 020** (`docs/plans/020-endurecer-hooks-memoria.md`, cerrado). Su T1 añadió M7 a `scripts/lib/memory-touch.mjs`: un comodín o una variable tras un intérprete cuentan como mención de la CLI. La lógica de expansiones vive en `scripts/lib/shell-expansion.mjs`. El ciclo 6 de revisión abrió #236 y #237 (major), y el usuario las aceptó como límite documentado en R11 (`docs/GOVERNANCE.md:98`). La memoria media del plan registra, como errores, 7 tipos de evasión textual, y el plan necesitó 7 ciclos. Por eso este plan **no enumera formas**: busca reglas que no dependan de la posición de la orden y fija con tests lo que se acepta como límite.
- **Plan 022** (`docs/plans/022-push-guard-seguimiento.md`, cerrado). Su revisión abrió #250 (minor). La memoria del plan registra, como error, `condicion-sin-test` (el falso positivo del slug en una rama protegida no tiene test) y `limitacion-documentada` (preexistente).
- **#248** (minor) viene de la pregunta abierta 3 del plan 021. **#196** viene de la revisión del plan 016 (memoria media 016: `doc-inexacta`).

### Cómo decide M7 hoy (verificado leyendo `main`, `283b83e`)

`checkShellCommand` (`memory-policy.mjs:34-41`) → `touchesMemory` → `mentionsCli` → `mentionsCliByExpansion` (`memory-touch.mjs:66-70`). Esta función parte cada variante normalizada (en minúsculas, sin comillas) en segmentos por `;`, `&`, `|` y saltos de línea. En cada segmento, `segmentPassesExpansionToInterpreter` (`:55-63`) hace lo siguiente:

1. Si hay un intérprete **literal** (`INTERPRETER`), basta cualquier expansión en sus argumentos.
2. Si no lo hay, hay mención si se cumple alguna de estas dos condiciones:
   - **E-cabecera**, `runsExpandedCommandWithVariables(words)` (`shell-expansion.mjs:103-109`): la *primera* palabra, tras saltarse asignaciones, `COMMAND_KEYWORDS` y `f()`, es una expansión pura o un envoltorio de la lista cerrada `COMMAND_WRAPPERS`, y tras una expansión pura algún argumento lleva una variable.
   - **E-cualquiera**: una palabra que `mayBeInterpreter` acepta (en cualquier posición) va seguida de una palabra que `mayBeCliPath` acepta. Con variable, `mayBeCliPath` exige una extensión de script en la plantilla (`SCRIPT_EXTENSION`), así que `$M$N` (plantilla `**`) **no** cuenta.

Una mención solo envía la orden a la lista blanca de lecturas (`isAllowedRead`). Esta rechaza cualquier `$`, así que, en la práctica, **toda mención con expansión se deniega** con `forma de comando no admitida`.

### #236 — El intérprete en variable fuera de la cabecera (traza)

Sonda tipo: `x=node; M=scripts/memo; N=ry.mjs; </dev/null $x $M$N help`. En el segmento `</dev/null $x $m$n help`:
- E-cabecera: la primera palabra es `</dev/null`, que no es asignación, palabra reservada ni envoltorio, así que no aplica.
- E-cualquiera: `mayBeInterpreter("$x")` es cierto, pero `mayBeCliPath("$m$n")` es falso (sin extensión), así que tampoco aplica.

Pasa igual con `function f { …; }`, `f () { …; }` (con espacio), `case … in a) …`, `find -exec`, `coproc`, `flock`, `chrt`, `taskset`, `watch` y `unbuffer`. El problema de fondo es que solo E-cabecera acepta una ruta **compuesta por varias variables**, y E-cabecera depende de reconocer la cabecera.

Hueco hermano (no está en la issue, pero es de la misma clase): la ruta en una variable **pura** (`$M`) cuyo valor se asigna con comodín en la misma orden: `M=scripts/memor?.mjs; x=node; </dev/null $x $M help`. Ni E-cabecera (por la redirección) ni E-cualquiera (`$M` no tiene extensión) lo ven.

### #237 — Una sola palabra arma intérprete y ruta (traza)

| Sonda | Palabra | Qué falla |
|---|---|---|
| `x="node scripts/memo"; ${x}ry.mjs help` | `${x}ry.mjs` | No es expansión pura (E-cabecera no aplica) y `mayBeInterpreter` (plantilla `*ry.mjs`) no coincide con ningún intérprete |
| `set -- node scripts/memo; $@ry.mjs help` (y `$*ry.mjs`) | `$@ry.mjs` | Igual |
| `a=(node scripts/memo); b=ry.mjs; ${a[@]}$b help` | `${a[@]}$b` | No es expansión pura; su plantilla `**` no tiene extensión |

Las dos primeras **sí** tienen una pista: la plantilla de la palabra (`*ry.mjs`) puede terminar en `memory.mjs`. La tercera no tiene ninguna pista literal: solo se detecta tratando como sospechosa toda palabra con varias expansiones (ver decisión 3 y pregunta abierta 1).

### #250 — Falsos positivos del push-guard (verificado en `push-guard.mjs`)

1. **Cuerpo de `gh` con un push citado** (`gh issue comment N --body "… git pu''sh origin main"`): se niega con `main/master` vía `checkNestedWord`. Con la comilla sin partir, ya se negaba antes del plan 022. La alternativa es `--body-file -` con un heredoc de datos, que `stripDataHeredocs` quita.
2. **Slug con `push`** (`LEGACY_PUSH`, `:44`): `\bpush\b` coincide dentro de `push-guard` y de `fix/022-push-guard-seguimiento`, porque `-`, `/` y `.` son límites de palabra. En una orden no analizable (por ejemplo, con `\|` entre comillas dobles), la regla anterior ve un "push" y, si aparece `main` en cualquier parte de la orden (`LEGACY_PROTECTED` mira toda la orden), la niega. `fallbackPushVerdict` (`push-hook.mjs:3`) tiene el mismo defecto.
3. **Desde el plan 022, T2:** en `main`, una orden no analizable que menciona el slug se niega aunque no aparezca `main` en ella (`legacyVerdictWithBranch`, `:237-241`). No hay test que lo fije. Además, `legacyVerdictWithBranch` vuelve a calcular `plainWord(command)` y `LEGACY_PUSH`, que `legacyPushVerdict` ya ha calculado (R7).

### #248 — Lista blanca completa de subcomandos de git

Hoy, un subcomando que no es built-in solo se trata como opaco con configuración oculta (`--config-env`/`GIT_CONFIG_*`) o en línea con `push` (`isOpaqueInvocation`, `:155-161`). Un alias definido en `~/.gitconfig` (`git p origin main`) o un `git-<x>` del PATH no se ven. R5 ya documenta ese hueco ("la configuración de git leída de ficheros"). Es una decisión del usuario (pregunta abierta 2).

### #196 — `main` sin protección

`docs/GOVERNANCE.md:12-14` presenta la protección de rama como "autoridad final", pero no hay protección ni rulesets (#196; plan 021, pregunta 4: 404 «Branch not protected»). R5 (`:61`) ya dice que "hoy **no está activa**". Lo verificado para decidir:

- **API de rulesets** (verificada con WebFetch en <https://docs.github.com/en/rest/repos/rules?apiVersion=2022-11-28>): `POST /repos/{owner}/{repo}/rulesets` con `name`, `target: "branch"`, `enforcement: "active"`, `conditions.ref_name.include: ["~DEFAULT_BRANCH"]` y las reglas `deletion`, `non_fast_forward`, `pull_request` (`required_approving_review_count`, `dismiss_stale_reviews_on_push`, `require_code_owner_review`, `require_last_push_approval` y `required_review_thread_resolution`, todos obligatorios) y `required_status_checks` (`required_status_checks: [{context}]`, `strict_required_status_checks_policy`). Para comprobarlo: `GET /repos/{owner}/{repo}/rules/branches/main`.
- **Checks de CI** (`.github/workflows/ci.yml`): un solo job con matriz, cuyos nombres son `Quality gate (windows-latest)` y `Quality gate (macos-latest)`. En ese job ya van R9 y R10. Los jobs de `release.yml` en PR solo corren con ciertos paths, así que **no** pueden ser obligatorios: un check que nunca llega deja la PR bloqueada.
- **Release** (`release.yml`): en `main`, `publish-release` crea el tag con `gh release create "$TAG" --target "$GITHUB_SHA"` (API, `GITHUB_TOKEN`). **No empuja commits a `main`** (`docs/empaquetado.md:80`). Un ruleset de rama con `~DEFAULT_BRANCH` no afecta a los tags, así que no impide crear `v*`. Los tags manuales (`git push origin vX.Y.Z`) tampoco se ven afectados.
- **Un solo mantenedor:** con `required_approving_review_count ≥ 1`, el usuario no podría aprobar sus propias PR. La "revisión" del equipo es la del agente `reviewer`, que es local.

Activar el ruleset es una acción en GitHub que hace **el orchestrator con el OK del usuario**, no el developer. El plan solo incluye lo versionable: el texto de GOVERNANCE.

### Decisiones de diseño

1. **#236. Una ruta compuesta por varias variables cuenta como ruta de la CLI tras cualquier posible intérprete (D1).** Se añade a `shell-expansion.mjs` un predicado exportado, `mayComposeCliPath(word)`: `mayBeCliPath(word)` o una palabra de ruta (`PATH_WORD`) con **dos o más** expansiones (`VARIABLE`, global). `hasCliPath` (`memory-touch.mjs:45`) pasa a usarlo. Como E-cualquiera ya mira todas las posiciones, cualquier construcción previa queda cubierta: redirección, `function`, `f ()`, `case`, `find -exec`, `coproc`, `flock`, envoltorios desconocidos… Ya no hace falta reconocer la cabecera. E-cabecera se conserva sin cambios: sigue cubriendo `$x $M` con `M` heredada del entorno cuando `$x` está en cabecera (`politica_11_ruta_armada_por_variables_tras_interprete_en_expansion`).
   - Falso positivo nuevo: `echo $1 $2$3` (antes estaba en `politica_11_variables_y_comodines_sin_cli_siguen_permitidos`). Se mueve a un test de falsos positivos aceptados.
2. **#236 (hueco hermano) y #237 (sondas 1 y 2). Una palabra que puede nombrar la CLI por comodín o variable es mención en cualquier posición, haya o no intérprete delante (D2).** Se añade `mayNameCliPath(word)`: lo mismo que `mayBeCliPath`, **sin el atajo de `$(`**. Con ese atajo se bloquearían `git commit -m "$(cat <<'EOF' …` y `gh … --body "$(…)"`. Se evalúa sobre todas las palabras de cada segmento y cuenta para `mentionsCli`. Cubre:
   - `M=scripts/memor?.mjs`, `export M=…`, `read M <<< scripts/memor?.mjs` y `M=${P}y.mjs`: la ruta se prepara en una variable pura que luego se usa fuera de la cabecera.
   - `${x}ry.mjs`, `$@ry.mjs`, `$*ry.mjs` y `n${x}ry.mjs` (#237, sondas 1 y 2): la plantilla `*ry.mjs` tiene una variable y la extensión de un script.
   - Falsos positivos nuevos, aceptados y fijados por test: cualquier orden que no sea una lectura y lleve una ruta `.mjs` con comodín o variable que pueda ser `memory.mjs`, por ejemplo `cp scripts/*.mjs /tmp/x` o `gh issue create … --body "revisa scripts/lib/*.mjs"`. La alternativa para gh es `--body-file -` con heredoc. Siguen permitidas las lecturas (`ls scripts/*.mjs`, `grep … scripts/*.mjs`, `git diff -- scripts/*.mjs`), `git add scripts/lib/*.mjs` y `node --test "scripts/**/*.test.mjs"` (la plantilla `*.test.mjs` no puede ser `memory.mjs`).
3. **#237, sonda 3. Una palabra con varias expansiones puede ser a la vez el intérprete y la ruta (D3; aprobada por el usuario el 2026-12-10, pregunta abierta 1).** Se añade `maySplitIntoCliCommand(word)`. Es cierto si la palabra es de ruta, tiene dos o más expansiones y cumple dos condiciones:
   - el literal anterior a la primera expansión (su último componente tras `/`) está vacío o es el principio de algún intérprete (`globToRegex(literal + "*")` contra `CONCRETE_INTERPRETERS`);
   - el literal posterior a la última expansión (su último componente) está vacío o puede ser el final de `memory.mjs` (`globToRegex("*" + literal)`). Si ese literal termina en `/`, es un directorio y no cuenta.

   Los literales intermedios se ignoran a propósito: es una sobreaproximación que no se puede burlar con un trozo de ruta intermedio. Cuenta como mención en cualquier posición. Cubre `${a[@]}$b help`, `${a[@]}$b` con los argumentos dentro de `b`, `$p$q help` y `/usr/bin/$p$q help`.
   - No se aplica al valor de una asignación, porque `export PATH="$HOME/.cargo/bin:$PATH"` (habitual con Rust) quedaría bloqueado. Su prefijo `path=` ya lo descarta.
   - Falsos positivos nuevos: `echo $A$B $C`, `cp $f$g $DEST`, `timeout 5 cargo test $A$B`, `env -u FOO cp $f$g $DEST` y `git log $A..$B`. Hoy los cuatro primeros están en `politica_11_variables_y_comodines_sin_cli_siguen_permitidos`. Ninguno aparece en el flujo del equipo, que escribe rangos y argumentos literales.
4. **Límites que se aceptan y se documentan en R11 (T5), cada uno con un test que lo fija (`politica_m7_limite_documentado`):**
   - (a) La ruta está en una variable pura cuyo valor no se asigna en la misma orden con comodín o variable (heredada del entorno, completada con `+=`), y la expansión que hace de intérprete no está en cabecera de orden: `x=node; </dev/null $x $M help`.
   - (b) Una variable compuesta en una asignación (`x=$a$b`) que luego se ejecuta sola (`$x help`).

   Se mantiene la limitación general ya escrita (código que construye la ruta en tiempo de ejecución). La autoridad final sigue siendo `memory.mjs check` en el gate y la CI, y la revisión del diff de `docs/memory/`. La decisión 1 del plan 020 no se edita, porque ese plan está cerrado. La documentación vigente es R11 más este plan.
5. **#250. `push` cuenta como subcomando solo si es una palabra completa (D5).** En `LEGACY_PUSH` y en `PUSH` (reserva), `push` no puede ir precedido ni seguido de `[\w./-]`. Excepción: la forma `git-push` (con o sin ruta), que se sigue reconociendo. Orientación, que el developer valida con los tests: `/git(?:-push(?![\w.-])|\b[^;&|\n]*?(?<![\w./-])push(?![\w./-]))[^;&|\n]*/gi`.
   - Así desaparecen los falsos positivos 2 y 3 de #250 con el slug (`push-guard`, `022-push-guard-…`, `push.default` como clave), sin tocar `LEGACY_FORCE`, `LEGACY_PROTECTED` ni el orden de las comprobaciones.
   - **No** se limita `LEGACY_PROTECTED` a los segmentos del push (la otra sugerencia de la issue). Cambiaría `push_powershell_regla_anterior` y abriría una evasión por continuación de línea (`git push origin \⏎main`). El caso de una orden no analizable con un push real a una rama y `main` en otra orden encadenada queda como falso positivo aceptado y fijado.
   - El falso positivo 1 (cuerpo de `gh` que cita un push) se acepta y se fija con test. La alternativa (`--body-file -`) se documenta en R5. No se exime a `gh`: `gh alias set --shell` puede ejecutar un `git push`.
   - **R7:** una función interna (por ejemplo, `legacyAnalysis(command) → { verdict, sawPush }`) calcula una sola vez `plainWord` y `LEGACY_PUSH`. `legacyPushVerdict` (exportada, misma firma) y `legacyVerdictWithBranch` la usan. Es un refactor equivalente.
6. **#248 (pregunta abierta 2; resuelta: no).** No se implementa la lista blanca. Cerraría un hueco que R5 ya documenta (configuración de git leída de ficheros), a cambio de bloquear alias personales (`git st`, `git co`) y extensiones (`git lfs`). La autoridad final es la protección de `main` (#196). T5 lo documenta en R5 y cierra #248. T4 queda descartada.
7. **#196 (pregunta abierta 3; resuelta: opción A).** Se activa un ruleset en `main` con PR obligatoria (0 aprobaciones), los checks `Quality gate (windows-latest)` y `Quality gate (macos-latest)`, `non_fast_forward` y `deletion`, sin bypass. T6 actualiza GOVERNANCE para que diga exactamente eso.

### Flujo normal que debe seguir permitido

Lo fijan los tests existentes (`politica_11_flujo_normal_sigue_permitido`, `politica_11_comilla_invertida_como_texto_sigue_permitida`, `politica_11_lecturas_de_la_cli_permitidas`, `politica_titulo_con_corchetes_permitido`, `push_flujo_normal_del_equipo`, `push_no_analizable_legitimo_permitido`…), que **no se modifican**, más el test nuevo `politica_m7_flujo_del_equipo_sigue_permitido` (T1). Solo se modifica `politica_11_variables_y_comodines_sin_cli_siguen_permitidos`, para sacar los casos que pasan a ser falsos positivos aceptados (T1 y T2).

## Criterios de aceptación

- **CA1 (#236)** — Dado un agente `reviewer` u orchestrator (sin `agent_type`), cuando `checkMemoryToolUse` evalúa por Bash `x=node; M=scripts/memo; N=ry.mjs; <X>`, siendo `<X>` cualquiera de `</dev/null $x $M$N help`, `2>/dev/null $x $M$N help`, `function f { $x $M$N help; }; f`, `f () { $x $M$N help; }; f`, `case a in a) $x $M$N help;; esac`, `find . -maxdepth 0 -exec $x $M$N help \;`, `coproc $x $M$N help`, `flock /tmp/l $x $M$N help`, `chrt 0 $x $M$N help`, `taskset 1 $x $M$N help`, `watch $x $M$N help` o `unbuffer $x $M$N help`, o las sondas literales de #236, entonces devuelve `allow: false` con un motivo que contiene `forma de comando no admitida`. Además, el hook real `protect-files.mjs` con la primera sonda sale con código 2 y stderr contiene `R11`.
- **CA2 (#236, hueco hermano)** — Dado `reviewer` u orchestrator, cuando se evalúan `M=scripts/memor?.mjs; x=node; </dev/null $x $M help`, `export M=scripts/memo{r,x}y.mjs; x=node; coproc $x $M help`, `read M <<< scripts/memor?.mjs; x=node; </dev/null $x $M help` y `M=${P}y.mjs; x=node; </dev/null $x $M help`, entonces se niegan con `forma de comando no admitida`.
- **CA3 (#237, sondas 1 y 2)** — Dado `reviewer` u orchestrator, cuando se evalúan `x="node scripts/memo"; ${x}ry.mjs help`, `set -- node scripts/memo; $@ry.mjs help`, `set -- node scripts/memo; $*ry.mjs help` y `x="ode scripts/memo"; n${x}ry.mjs help`, entonces se niegan con `forma de comando no admitida`. Y el hook real `protect-files.mjs` con la primera sale con código 2.
- **CA4 (#237, sonda 3)** — Dado `reviewer` u orchestrator, cuando se evalúan `a=(node scripts/memo); b=ry.mjs; ${a[@]}$b help`, `a=(node scripts/memo); b="ry.mjs close"; ${a[@]}$b`, `p="node scripts/me"; q=mory.mjs; </dev/null $p$q help` y `p="node scripts/me"; q=mory.mjs; /usr/bin/$p$q help`, entonces se niegan con `forma de comando no admitida`.
- **CA5 (flujo del equipo)** — Dado el orchestrator, cuando se evalúan las órdenes de `politica_m7_flujo_del_equipo_sigue_permitido` (tabla de T1), entonces todas devuelven `allow: true`. Y todos los tests existentes de `memory-policy*.test.mjs`, `shell-expansion.test.mjs` y `hooks-regression.test.mjs` siguen en verde sin modificarse, salvo `politica_11_variables_y_comodines_sin_cli_siguen_permitidos`, del que solo se quitan los casos movidos a los tests de falsos positivos aceptados.
- **CA6 (falsos positivos aceptados de M7)** — Dado el orchestrator, cuando se evalúan `echo $1 $2$3`, `cp scripts/*.mjs /tmp/x` y `gh issue create --title x --body "revisa scripts/lib/*.mjs"` (y, por D3, `echo $A$B $C`, `cp $f$g $DEST`, `timeout 5 cargo test $A$B`, `env -u FOO cp $f$g $DEST` y `git log $A..$B`), entonces se niegan. Y `gh issue create --title x --body-file - <<'EOF'\nrevisa scripts/lib/*.mjs\nEOF` se permite.
- **CA7 (límites documentados)** — Dado el orchestrator, cuando se evalúan `x=node; </dev/null $x $M help`, `M=scripts/memo; M+=ry.mjs; x=node; </dev/null $x $M help` y `a="node scripts/memo"; b=ry.mjs; x=$a$b; $x help`, entonces devuelven `allow: true`, fijado en `politica_m7_limite_documentado`. Y la línea "Limitación" de R11 en `docs/GOVERNANCE.md` describe estos límites y ya no cita #236 ni #237 como huecos aceptados.
- **CA8 (#250, slug)** — Dada la rama `FEATURE` y también `main`, con un `currentBranch` que lanza una excepción si se llama, cuando `checkPush` evalúa `git log --grep="a\|b" -- scripts/lib/push-guard.mjs && git switch main` y `git log --grep="a\|b" --oneline -- docs/plans/022-push-guard-seguimiento.md`, entonces se permiten, y cada una cumple `parseCommandList(stripDataHeredocs(orden)) === null`. Con PowerShell, `git log -- scripts/lib/push-guard.mjs; git switch main` se permite. Con la reserva (sin módulo), la primera devuelve `allow: true`.
- **CA9 (#250, sin huecos nuevos)** — Dada la rama `FEATURE`, cuando se evalúan `bash -c "bash -c \"git-push origin main\""`, `bash -c "bash -c \"/usr/lib/git-core/git-push origin main\""` y `bash -c "bash -c \"git -c push.default=current push origin main\""`, entonces se niegan con `main/master`. Con la reserva, `git-push origin main` devuelve `allow: false`. Y todos los tests existentes de `push-guard.test.mjs`, `push-hook.test.mjs` y `hooks-regression.test.mjs` siguen en verde sin modificarse.
- **CA10 (#250, falsos positivos aceptados)** — Dada la rama `FEATURE`, cuando se evalúan `gh issue comment 250 --body "usa git pu''sh origin main"` y `bash -c "bash -c \"git push origin feat/x\"" && git log --grep="a\|b" main`, entonces se niegan con `main/master`. Y `gh issue comment 250 --body-file - <<'EOF'\nusa git pu''sh origin main\nEOF` se permite.
- **CA11 (#250, R7)** — Dado `push-guard.mjs`, cuando se busca con `Grep`, entonces el cuerpo de `legacyVerdictWithBranch` no contiene `plainWord(` ni `LEGACY_PUSH`, y `LEGACY_PUSH` solo se evalúa en una función.
- **CA12 (#248)** — Dado `docs/GOVERNANCE.md`, cuando se lee la línea "Limitación" de R5, entonces nombra los alias y subcomandos externos de git (`git <alias>`, `git-<x>` del PATH) y la decisión de #248 de no usar una lista blanca. El código del push-guard no añade ninguna lista de subcomandos.
- **CA13 (#196)** — Dado el ruleset creado por el orchestrator, cuando se ejecuta `gh api repos/devlitus/app-llama/rules/branches/main --jq '[.[].type] | sort'`, entonces devuelve `["deletion","non_fast_forward","pull_request","required_status_checks"]`. Y GOVERNANCE (§1 y R5) describe el ruleset y ya no dice "no está activa".
- **CA14** — Dada la rama terminada, cuando se ejecuta `node scripts/quality-gate.mjs`, entonces sale con código 0. Cada commit lleva el `Closes #N` de su tarea.

## Tareas

Orden: T1 → T2 → T3 → T5 → T6 (T4 descartada por decisión del usuario). Cada tarea va en su propio commit.

### T1 — M7 sin depender de la cabecera: ruta compuesta y ruta nombrada en cualquier posición (developer) · cierra #236

> **Bloqueada:** 5 ciclos sin `APPROVED` (hallazgos abiertos en #255 y #256; ver memoria media del plan). Plan descartado: ver «Motivo del descarte».
- **Ficheros/módulos:** `scripts/lib/shell-expansion.mjs`, `scripts/lib/memory-touch.mjs`, `scripts/lib/shell-expansion.test.mjs`, `scripts/lib/memory-policy-evasion.test.mjs`, `scripts/hooks-regression.test.mjs`
- **Depende de:** —
- **Cubre:** CA1, CA2, CA3, CA5, CA6 (parte de D1 y D2), CA7 (tests)
- **Commit:** `fix(memory): M7 sin depender de la cabecera de la orden`, con `Closes #236` y `Refs #237` en el cuerpo
- **Subtareas:**
  - [ ] T1.1 Tests primero. Copiar además a `politica_236_interprete_en_variable_fuera_de_cabecera` las sondas literales de `gh issue view 236` y, a `politica_237_sufijo_de_la_cli_tras_expansion`, las sondas 1 y 2 de `gh issue view 237`. Confirmar en rojo `politica_236_*`, `politica_237_sufijo_de_la_cli_tras_expansion`, `hook_r11_interprete_en_variable_tras_redireccion` y `hook_r11_division_de_palabras_con_sufijo`. Si alguna sonda sale en verde antes del cambio, anotarlo en la sesión.
  - [ ] T1.2 D1: `mayComposeCliPath(word)` en `shell-expansion.mjs` (exportada), y `hasCliPath` la usa.
  - [ ] T1.3 D2: `mayNameCliPath(word)` (exportada; `mayBeCliPath` sin el atajo de `$(`, sin duplicar código: por ejemplo, `mayBeCliPath` la reutiliza). En `memory-touch.mjs`, una palabra de cualquier segmento que la cumpla cuenta como mención de la CLI (`mentionsCli`), en las dos variantes.
  - [ ] T1.4 Mover `echo $1 $2$3` de `politica_11_variables_y_comodines_sin_cli_siguen_permitidos` a `politica_m7_falsos_positivos_aceptados`. No modificar ningún otro test existente.
  - [ ] T1.5 Comentarios: actualizar el de cabecera de `shell-expansion.mjs` y el de `segmentPassesExpansionToInterpreter` para que describan las reglas sin posición. Funciones ≤ 40 líneas.
- **Tests unitarios** ("orchestrator" = identidad `{}`; "CLI" = `allow: false` y motivo `/forma de comando no admitida/`, con `assertAllDeniedAsCliForm`):
  | Test | Fichero | Entrada | Resultado esperado |
  |---|---|---|---|
  | `expansion_compone_ruta_de_la_cli` | `shell-expansion.test.mjs` | `mayComposeCliPath` con `$m$n`, `${2}${3}`, `${m}y.mjs`, `scripts/memor?.mjs` | `true` |
  | `expansion_no_compone_ruta_de_la_cli` | `shell-expansion.test.mjs` | `mayComposeCliPath` con `$dest`, `$base..head`, `release-plan.mjs`, `*.md`, `bin:$path` | `false` |
  | `expansion_nombra_la_cli_sin_sustitucion` | `shell-expansion.test.mjs` | `mayNameCliPath` con `scripts/memor?.mjs`, `${x}ry.mjs`, `$@ry.mjs`, `$*ry.mjs`, `n${x}ry.mjs`, `m=scripts/memor?.mjs` | `true` |
  | `expansion_no_nombra_la_cli` | `shell-expansion.test.mjs` | `mayNameCliPath` con `$(cat`, `$(echo`, `scripts/**/*.test.mjs`, `*.md`, `[push-guard]`, `$dest`, `path=$home/.cargo/bin:$path` | `false` |
  | `politica_236_interprete_en_variable_fuera_de_cabecera` | `memory-policy-evasion.test.mjs` | Las 12 sondas de CA1 (con el prefijo `x=node; M=scripts/memo; N=ry.mjs; `) más las literales de #236, como `reviewer` y como orchestrator | CLI |
  | `politica_236_ruta_asignada_con_expansion_fuera_de_cabecera` | ídem | Las 4 sondas de CA2, como `reviewer` y como orchestrator | CLI |
  | `politica_237_sufijo_de_la_cli_tras_expansion` | ídem | Las 4 sondas de CA3, como `reviewer` y como orchestrator | CLI |
  | `politica_m7_falsos_positivos_aceptados` | ídem | Orchestrator: `echo $1 $2$3`, `cp scripts/*.mjs /tmp/x`, `gh issue create --title x --body "revisa scripts/lib/*.mjs"` | Todas `allow: false` |
  | `politica_m7_flujo_del_equipo_sigue_permitido` | ídem | Orchestrator: `` git commit -m "$(cat <<'EOF'\nfix(memory): x\n\nCloses #236\nEOF\n)" ``, `gh pr create --title "fix(memory): x" --body-file - <<'EOF'\nrevisa scripts/lib/*.mjs y ${M}y.mjs\nEOF`, `gh issue create --title x --body-file - <<'EOF'\nrevisa scripts/lib/*.mjs\nEOF`, `gh issue comment 236 --body "resuelto en T1"`, `node scripts/quality-gate.mjs`, `node --test "scripts/**/*.test.mjs"`, `cargo clippy --workspace --all-targets --locked -- -D warnings`, `npm --prefix ui run build`, `git diff 283b83e..HEAD -- scripts/lib`, `git log --oneline main..HEAD`, `git diff $BASE..HEAD`, `git add scripts/lib/*.mjs`, `ls scripts/lib/*.mjs`, `export PATH="$HOME/.cargo/bin:$PATH"` | Todas `allow: true` |
  | `politica_m7_limite_documentado` | ídem | Orchestrator: `x=node; </dev/null $x $M help`, `M=scripts/memo; M+=ry.mjs; x=node; </dev/null $x $M help`, `a="node scripts/memo"; b=ry.mjs; x=$a$b; $x help` | Todas `allow: true` (límites (a) y (b) de la decisión 4; el test lleva un comentario que remite a R11) |
  | `hook_r11_interprete_en_variable_tras_redireccion` | `hooks-regression.test.mjs` | `runHook(PROTECT_FILES, root, bashPayload("x=node; M=scripts/memo; N=ry.mjs; </dev/null $x $M$N help"))`, con `withRoot` | `status === 2`; stderr cumple `/R11/` |
  | `hook_r11_division_de_palabras_con_sufijo` | `hooks-regression.test.mjs` | `bashPayload('x="node scripts/memo"; ${x}ry.mjs help')` | `status === 2`; stderr cumple `/R11/` |
  | Existentes (`politica_11_*`, `politica_titulo_con_corchetes_permitido`, `expansion_*`, `hook_r11_sesion_permitida`, `hook_titulo_con_corchetes_permitido`…) | — | — | Sin cambios, en verde (salvo T1.4) |

### T2 — Una palabra con varias expansiones como intérprete y ruta (developer) · cierra #237
- **Ficheros/módulos:** `scripts/lib/shell-expansion.mjs`, `scripts/lib/memory-touch.mjs`, `scripts/lib/shell-expansion.test.mjs`, `scripts/lib/memory-policy-evasion.test.mjs`
- **Depende de:** T1
- **Cubre:** CA4, CA6 (parte de D3)
- **Commit:** `fix(memory): varias expansiones que arman intérprete y ruta`, con `Closes #237`
- **Subtareas:**
  - [ ] T2.1 Tests primero. Confirmar en rojo `politica_237_varias_expansiones_arman_interprete_y_ruta`.
  - [ ] T2.2 D3: `maySplitIntoCliCommand(word)` en `shell-expansion.mjs` (exportada). Reutiliza `globToRegex`, `VARIABLE` y `CONCRETE_INTERPRETERS`, sin duplicar regex. En `memory-touch.mjs`, cuenta como mención en cualquier segmento y posición. No se aplica al valor de las asignaciones: el prefijo `name=` ya lo descarta, y lo fija un test.
  - [ ] T2.3 Mover `echo $A$B $C`, `cp $f$g $DEST`, `timeout 5 cargo test $A$B` y `env -u FOO cp $f$g $DEST` de `politica_11_variables_y_comodines_sin_cli_siguen_permitidos` a `politica_237_falsos_positivos_aceptados`.
- **Tests unitarios:**
  | Test | Fichero | Entrada | Resultado esperado |
  |---|---|---|---|
  | `expansion_varias_expansiones_pueden_ser_orden` | `shell-expansion.test.mjs` | `maySplitIntoCliCommand` con `${a[@]}$b`, `$p$q`, `n$a$b`, `/usr/bin/$p$q`, `$a..$b`, `$a$b.mjs` | `true` |
  | `expansion_varias_expansiones_sin_forma_de_orden` | `shell-expansion.test.mjs` | `path=$home/.cargo/bin:$path`, `--out=$a$b`, `$a$b.log`, `v$major.$minor`, `$a$b/`, `$x`, `${x}ry.mjs` (una sola expansión: la cubre T1) | `false` |
  | `politica_237_varias_expansiones_arman_interprete_y_ruta` | `memory-policy-evasion.test.mjs` | Las 4 sondas de CA4 más la sonda 3 literal de #237, como `reviewer` y como orchestrator | CLI |
  | `politica_237_falsos_positivos_aceptados` | ídem | Orchestrator: `echo $A$B $C`, `cp $f$g $DEST`, `timeout 5 cargo test $A$B`, `env -u FOO cp $f$g $DEST`, `git log $A..$B` | Todas `allow: false` |
  | `politica_237_varias_expansiones_sin_forma_de_orden_permitidas` | ídem | Orchestrator: `export PATH="$HOME/.cargo/bin:$PATH"`, `echo --out=$A$B`, `cp $A$B.log /tmp/x`, `git tag v$MAJOR.$MINOR` | Todas `allow: true` |
  | `politica_m7_flujo_del_equipo_sigue_permitido`, `politica_m7_limite_documentado` (de T1) | — | — | Sin cambios, en verde |

### T3 — Push-guard: `push` como palabra completa y sin recálculo (developer) · cierra #250
- **Ficheros/módulos:** `scripts/lib/push-guard.mjs`, `scripts/lib/push-hook.mjs`, `scripts/lib/push-guard.test.mjs`, `scripts/lib/push-hook.test.mjs`
- **Depende de:** —
- **Cubre:** CA8, CA9, CA10, CA11
- **Commit:** `fix(hooks): el slug push-guard no es un push en la regla anterior`, con `Closes #250`
- **Subtareas:**
  - [ ] T3.1 Tests primero. Confirmar en rojo `push_no_analizable_slug_con_push_no_es_push`, `push_powershell_slug_no_es_push` y `hook_push_reserva_slug_no_es_push`. Confirmar en verde, antes y después del cambio, `push_no_analizable_git_push_con_guion_sigue_negado`: es la regresión que protege la excepción `git-push`.
  - [ ] T3.2 D5: nueva regex en `LEGACY_PUSH` y en `PUSH` (reserva, duplicada a propósito). Actualizar los dos comentarios.
  - [ ] T3.3 D5, R7: `legacyAnalysis` interna; `legacyPushVerdict` (misma firma y exportada) y `legacyVerdictWithBranch` la usan. Refactor equivalente: `push_no_analizable_implicito_*`, `push_no_analizable_sin_push_no_consulta_la_rama` y `push_no_analizable_en_main_falso_positivo_aceptado` siguen en verde sin cambios.
  - [ ] T3.4 Comprobar por mutación que `push_no_analizable_slug_con_push_no_es_push` discrimina: con la regex anterior falla (TDD en rojo).
- **Tests unitarios** (sondas con `String.raw`):
  | Test | Fichero | Entrada | Resultado esperado |
  |---|---|---|---|
  | `push_no_analizable_slug_con_push_no_es_push` | `push-guard.test.mjs` | `git log --grep="a\|b" -- scripts/lib/push-guard.mjs && git switch main` y `git log --grep="a\|b" --oneline -- docs/plans/022-push-guard-seguimiento.md`, con `currentBranch` que lanza `new Error("no debe consultarse")`, en `FEATURE` y en `main` | `allow: true`, sin lanzar; cada una cumple `parseCommandList(stripDataHeredocs(x)) === null` (aserto en el test) |
  | `push_powershell_slug_no_es_push` | ídem | `tool: "PowerShell"`: `git log -- scripts/lib/push-guard.mjs; git switch main` | `allow: true` |
  | `push_no_analizable_git_push_con_guion_sigue_negado` | ídem | `bash -c "bash -c \"git-push origin main\""`, `bash -c "bash -c \"/usr/lib/git-core/git-push origin main\""`, `bash -c "bash -c \"git -c push.default=current push origin main\""` | Negadas; motivo `TO_MAIN`; cada una cumple `parseCommandList(…) === null` |
  | `push_cuerpo_de_gh_con_push_falso_positivo_aceptado` | ídem | `gh issue comment 250 --body "usa git pu''sh origin main"` | Negada; motivo `TO_MAIN` |
  | `push_cuerpo_de_gh_en_heredoc_permitido` | ídem | `gh issue comment 250 --body-file - <<'EOF'\nusa git pu''sh origin main\nEOF` | `allow: true` |
  | `push_no_analizable_main_en_otra_orden_falso_positivo_aceptado` | ídem | `bash -c "bash -c \"git push origin feat/x\"" && git log --grep="a\|b" main`, en `FEATURE` | Negada; motivo `TO_MAIN` (decisión 5: no se limita `LEGACY_PROTECTED`) |
  | `hook_push_reserva_slug_no_es_push` | `push-hook.test.mjs` | `loadGuard: withoutModule`: `git log --grep="a\|b" -- scripts/lib/push-guard.mjs && git switch main` y `git-push origin main` | `allow: true` y `allow: false`, respectivamente |
  | Existentes (`push_powershell_regla_anterior`, `push_sin_push`, `push_flujo_normal_del_equipo`, `push_no_analizable_*`, `hook_push_reserva_*`…) | — | — | Sin cambios, en verde |

### T4 — Lista blanca completa de subcomandos de git · **DESCARTADA**

> Descartada por decisión del usuario el 2026-12-10 (pregunta abierta 2: no). No se toca el código. La decisión se documenta en R5 y #248 se cierra en T5 (T5.3).

### T5 — R11 y R5 al día (developer) · cierra #248
- **Ficheros/módulos:** `docs/GOVERNANCE.md`
- **Depende de:** T1, T2, T3
- **Cubre:** CA7 (texto), CA12
- **Commit:** `docs(governance): límites de M7 y falsos positivos de R5`, con `Closes #248` en el cuerpo
- **Subtareas:**
  - [ ] T5.1 R11, línea "Limitación": se sustituye "Huecos textuales conocidos aceptados como límite: #236 (…) y #237 (…)" por los límites (a) y (b) de la decisión 4, con un ejemplo de cada uno y la referencia a `politica_m7_limite_documentado`. El resto de la línea no cambia.
  - [ ] T5.2 R5: una frase de "falsos positivos aceptados". Un texto de `gh … --body "…"` que cite un push a `main` se niega (se usa `--body-file -` con un heredoc), y una orden no analizable con un push y `main` en otra orden encadenada también.
  - [ ] T5.3 En la línea "Limitación" de R5, dentro del paréntesis de la configuración de git leída de ficheros, añadir "los alias y subcomandos externos (`git <alias>`, `git-<x>` del PATH; sin lista blanca por decisión de #248)".
- **Tests unitarios:** ninguno (documentación). Verificación: `Grep` de `#236` y `#237` en la línea de R11 no encuentra nada; `Grep` de `x=$a$b` y de `--body-file` encuentra R11 y R5, respectivamente; el gate sigue en verde.

### T6 — Protección de `main` (orchestrator + developer) · cierra #196
- **Ficheros/módulos:** `docs/GOVERNANCE.md` (§1 y R5). En GitHub, el ruleset (orchestrator).
- **Depende de:** T5 (el mismo fichero, sin diffs mezclados)
- **Cubre:** CA13
- **Commit:** `docs(governance): protección de main con ruleset`, con `Closes #196`
- **Subtareas (opción A, decidida por el usuario el 2026-12-10):**
  - [ ] T6.1 (orchestrator, antes del commit; el usuario ya aprobó la configuración el 2026-12-10) Crear el ruleset con `gh api -X POST repos/devlitus/app-llama/rulesets --input -` y este cuerpo: `{"name":"main","target":"branch","enforcement":"active","conditions":{"ref_name":{"include":["~DEFAULT_BRANCH"],"exclude":[]}},"bypass_actors":[],"rules":[{"type":"deletion"},{"type":"non_fast_forward"},{"type":"pull_request","parameters":{"required_approving_review_count":0,"dismiss_stale_reviews_on_push":false,"require_code_owner_review":false,"require_last_push_approval":false,"required_review_thread_resolution":false}},{"type":"required_status_checks","parameters":{"strict_required_status_checks_policy":false,"required_status_checks":[{"context":"Quality gate (windows-latest)"},{"context":"Quality gate (macos-latest)"}]}}]}`. Comprobar CA13 con `gh api repos/devlitus/app-llama/rules/branches/main`.
  - [ ] T6.2 (developer) §1: la fila "Protección de rama" pasa a "GitHub → Settings → Rules (ruleset `main`)" y bloquea "Push directo, push forzado y borrado de `main`; merge sin PR ni los checks `Quality gate` de Windows y macOS". La línea 14 se mantiene. La revisión del equipo es la del agente `reviewer` y el OK del usuario, no una aprobación de GitHub (0 aprobaciones: un solo mantenedor). En R5, la frase final pasa a "La autoridad final es el ruleset de `main` en GitHub (§1)".
  - [ ] T6.3 (orchestrator, tras fusionar la PR del plan) Comprobar que el run de `Release` en `main` termina sin error de permisos (o con `release=false`). Si falla por el ruleset, abrir una issue.
- **Tests unitarios:** ninguno (configuración de GitHub y documentación). Verificación: CA13 y el gate en verde.

## Fuera de alcance

- Modificar los planes cerrados 020, 021 y 022 (su decisión 1 queda como histórico; la referencia vigente es R11 y este plan).
- Detectar valores construidos en tiempo de ejecución (`$(…)`, `printf -v`, `eval`, `+=`) o heredados del entorno, más allá de los casos de las decisiones 1 a 3. Son límites documentados.
- Analizar la sintaxis completa de shell (redirecciones, funciones, `case`) para reconocer la cabecera de la orden. Las decisiones 1 a 3 evitan necesitarlo.
- Limitar `LEGACY_PROTECTED` y `LEGACY_FORCE` a los segmentos del push (decisión 5).
- Eximir a `gh`, `echo` u otras órdenes "de datos" de la regla anterior de R5.
- Reglas de protección de tags `v*`, releases inmutables o CODEOWNERS.
- El resto de issues abiertas (#240, #241, #242…).

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Se repite el patrón de los planes 020 y 021: cada ciclo de revisión encuentra otra forma textual de evasión | Las decisiones 1 a 3 son reglas sin posición, no listas de formas. Los límites restantes están nombrados, fijados por test y escritos en R11 (decisión 4). Una variante que caiga en ellos, o en "tiempo de ejecución", no es un defecto del plan. Límite de 5 ciclos por tarea (CLAUDE.md, paso 7) |
| D2 bloquea a gh, git o cargo en el flujo normal | `politica_m7_flujo_del_equipo_sigue_permitido` fija commits con heredoc, PR e issues con `--body-file -`, `git add`/`ls` con `*.mjs`, `node --test`, cargo, npm y `export PATH`. Sin el atajo de `$(`, los `"$(cat <<'EOF'` siguen pasando |
| D3 bloquea órdenes con dos variables pegadas | Coste explícito, aceptado por el usuario (pregunta abierta 1) y fijado en `politica_237_falsos_positivos_aceptados`. El motivo (`forma de comando no admitida`) dice qué hacer |
| Un test de una sonda pasa por otra regla y no prueba lo que dice (error `aserto-debil`) | Los tests unitarios de `shell-expansion.test.mjs` prueban cada predicado por separado. T1.1 y T2.1 exigen el rojo antes del cambio. Las sondas de #250 afirman `parseCommandList(…) === null` |
| La regex nueva de `push` deja de ver `git-push` o `push` tras `-c clave=valor` | `push_no_analizable_git_push_con_guion_sigue_negado` y `hook_push_reserva_slug_no_es_push` (segunda sonda), en verde antes y después |
| El ruleset exige el check de macOS y el runner hospedado se queda en cola (planes 013 y 016), bloqueando merges | Ese job ya corre hoy en cada PR. Si se atasca, el usuario puede quitar ese check del ruleset sin tocar el repo. El usuario lo aceptó (pregunta abierta 3) |
| El ruleset impide la release automática | `publish-release` no empuja a `main`: crea el tag por la API, y un ruleset de rama no afecta a los tags (Contexto, #196). T6.3 lo comprueba en el primer merge |
| Los commits `fix(...)` publican una release de la app sin cambios en ella (R9, plan 016) | Mismo criterio que los planes 020–022; el usuario lo confirmó (pregunta abierta 4) |

## Preguntas abiertas

> **Resueltas por el usuario el 2026-12-10:** 1: sí, se implementa D3 (T2 completa, sin la variante de límite). 2: no a la lista blanca; T4 queda descartada y T5.3 documenta la decisión y cierra #248. 3: opción A tal como se propone (ruleset en `main` con PR obligatoria y 0 aprobaciones, checks `Quality gate (windows-latest)` y `Quality gate (macos-latest)`, `non_fast_forward` y `deletion`, sin bypass, `strict_required_status_checks_policy: false`). Lo crea el orchestrator con `gh api` antes del commit de T6, y T6 ajusta GOVERNANCE. 4: los commits de código usan `fix(...)`.

1. **D3 (#237, sonda 3): ¿se acepta bloquear toda palabra con dos o más expansiones pegadas que pueda empezar como un intérprete y terminar como `memory.mjs`?** Coste: se niegan `echo $A$B $C`, `cp $f$g $DEST`, `timeout 5 cargo test $A$B`, `env -u FOO cp $f$g $DEST` y `git log $A..$B`. No se usan en el flujo del equipo. `export PATH="$HOME/.cargo/bin:$PATH"` sigue permitido. **Recomendación: sí**, porque es la única regla textual que cierra `${a[@]}$b`. Si no, T2 solo fija la sonda como límite documentado.
2. **#248: ¿lista blanca completa de subcomandos de git en el push-guard?** **Recomendación: no.** El hueco (alias o `git-<x>` leídos de la configuración o del PATH) ya está documentado en R5, y la lista bloquearía alias personales y extensiones como `git lfs`. Con el ruleset de #196, la autoridad final está en GitHub. Si se acepta la recomendación, T4 no se hace y T5.3 lo documenta y cierra #248. Si no, se hace T4.
3. **#196: ¿se activa la protección de `main`?** **Recomendación: opción A**, un ruleset con PR obligatoria y 0 aprobaciones (un solo mantenedor), los checks `Quality gate (windows-latest)` y `Quality gate (macos-latest)`, sin push forzado ni borrado, y sin bypass. La release automática no se ve afectada, porque no empuja a `main` y crea los tags por la API. Dos decisiones del usuario dentro de la opción A: (a) ¿se exige también el check de macOS, sabiendo que su runner a veces se queda en cola? Recomendación: sí; si molesta, se quita de la configuración. (b) ¿`strict_required_status_checks_policy` (la PR debe estar al día con `main`)? Recomendación: no, para no volver a lanzar la CI de macOS en cada rebase. La alternativa es la opción B: no activar nada y corregir el texto de GOVERNANCE.
4. **Tipo de los commits de código.** Los planes 020–022 usaron `fix(memory)`/`fix(hooks)`, que publican una release *patch* de la app al fusionar en `main` aunque la app no cambie. **Recomendación:** mantener `fix(...)` por coherencia con R9 (es la corrección de un bug de las herramientas). Si el usuario prefiere no publicar, se usa `chore(hooks)`/`chore(memory)` en T1–T4.
