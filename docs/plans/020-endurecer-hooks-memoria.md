# 020 — Endurecer los hooks de memoria (issues #11, #12 y #13)

- **Tipo:** bug
- **Estado:** hecho
- **Rama:** fix/020-endurecer-hooks-memoria
- **Fase del roadmap:** transversal (governance, R11); no pertenece a ninguna fase de [docs/MVP.md](../MVP.md), igual que los planes 000–002

## Objetivo

Que la memoria del equipo (R11) no se pueda escribir ni dejar sin comprobar esquivando los hooks: la CLI de memoria solo se ejecuta con su forma exacta, el hook `SubagentStop` bloquea ante cualquier fallo en vez de dejar terminar, y la lista blanca de lecturas `git` no ejecuta programas. Se cierran las issues #11, #12 y #13, sin bloquear el flujo normal del equipo.

## Contexto

### Estado real del código (verificado el 2026-12-09 sobre `main`, `f971538`)

Las tres issues siguen **abiertas** en GitHub, pero las líneas que citan ya no existen tal cual: las enmiendas de T7 del plan 001 (filas `politica_11_*` y `politica_git_grep_pager` de su tabla de tests) corrigieron las sondas citadas sin cerrar las issues. Las sondas literales de las issues **ya se deniegan**; lo que queda son huecos residuales que este plan cierra y documenta.

| Issue | Lo que cita | Dónde está hoy | Sondas de la issue | Hueco residual (hipótesis a confirmar en rojo) |
|---|---|---|---|---|
| #11 | `memory-policy.mjs:13` `MEMORY_CLI` exige `node` delante | Ya no existe. La mención de la CLI es M6 en `scripts/lib/memory-touch.mjs:14` (`CLI_MENTION = (?<!P)memory[.-]`, sin exigir `node` ni `lib/`). La forma exacta está en `scripts/lib/memory-cli-form.mjs:3-4` y los permisos por agente en `:49-57`. El código en línea se deniega en `scripts/lib/memory-inline.mjs`. | Denegadas: `politica_11_import_desde_lib`, `politica_11_variable_en_node` y `politica_11_otros_runtimes` (`memory-policy-evasion.test.mjs:86-104`), pero solo como `reviewer` y con `deno run` en lugar de `deno run -A` | El nombre de la CLI construido con un **comodín** o una **variable** no contiene el literal `memory.`/`memory-` y no toca la memoria: `node scripts/memor?.mjs close`, `node scripts/memor[y].mjs close`, `cd scripts && node m*y.mjs close`, `M=scripts/memor; node ${M}y.mjs close`. La regla 3 los permite y ejecutan `close` con cualquier identidad. |
| #12 | `memory-stop.mjs:52-58` y `memory-store.mjs:12-18` (`readdirSync` sin envolver) | `scripts/lib/memory-store.mjs:12-18` ya envuelve `readdirSync` en `PreconditionError` (`readShortDir`). `scripts/lib/memory-stop.mjs:52-61` sigue relanzando todo error que no sea `PreconditionError` (`if (!(error instanceof PreconditionError)) throw error;`). | Bloqueada: `parada_short_ilegible_bloquea_sin_lanzar` (`memory-policy.test.mjs:386-395`) | Cualquier error **no** previsto (un `TypeError`, un `EISDIR` no envuelto en un módulo futuro…) se relanza, `.claude/hooks/memory-gate.mjs` sale con código 1 y Claude Code lo trata como no bloqueante: falla en abierto. |
| #13 | `memory-readonly.mjs:13-14` y `:29` | `scripts/lib/memory-readonly.mjs:14-16` (`GIT_FORBIDDEN_OPTIONS`, `GIT_FORBIDDEN_SHORT = /^-(?!-).*O/`), `:23` (`MIN_ABBREVIATION = 3`) y `:32-35` (`isForbiddenLongOption`). | Denegadas: `politica_git_grep_pager` (`memory-policy-reads.test.mjs:105-112`), con las cinco sondas | Git acepta **cualquier** prefijo no ambiguo de una opción larga. `isForbiddenLongOption` exige 3 caracteres tras `--`, así que `git grep --op=rm x docs/memory` pasa: entre las opciones largas de `git grep`, la única que empieza por `op` es `--open-files-in-pager`. |

### Decisiones de diseño

1. **#11: M7, comodín o variable tras un intérprete.** Se añade a `memory-touch.mjs` una mención más de la CLI (cuenta para `touchesMemory` **y** para `mentionsCli`, así el motivo es `forma de comando no admitida`). Se evalúa sobre las mismas variantes normalizadas que M1–M6, segmento a segmento (texto entre `;`, `&`, `|` y saltos de línea, como `memory-inline.mjs`):
   - el segmento contiene un intérprete según la regex `INTERPRETER` de `memory-inline.mjs`, que se exporta y se reutiliza (no se duplica);
   - y, después del intérprete, contiene `$(` **o** una palabra (separada por espacios) que solo tiene caracteres de ruta `[a-z0-9_./~:@+=,!{}$%*?\[\]-]` y al menos uno de `*`, `?`, `[`, `{`, `$` o `%`.

   Una mención solo hace que el comando pase por la lista blanca (reglas 4–6 de T7.2 del plan 001); no deniega por sí sola. Por eso siguen permitidos `node --test "scripts/**/*.test.mjs"` (lectura `node --test` de la lista) y `grep node scripts/*.mjs` (`grep` está en la lista). Las palabras con paréntesis o comillas internas no son rutas, así que `node -e "console.log(2*3)"` no es M7.

   **Lo que M7 no resuelve (limitación de una política textual):** código que construye la ruta en tiempo de ejecución (`node -e` con concatenación de cadenas sin mencionar la memoria), un script escrito antes con `Write` que importa `memory-close.mjs`, o una copia del árbol `scripts/` hecha con comodines (`cp -r scripts /tmp/s`) seguida de `node /tmp/s/<nombre ofuscado>`. Ninguna regla textual lo detecta sin bloquear el uso normal de `node`. Se documenta en `docs/GOVERNANCE.md` (R11), si el usuario lo aprueba (ver Preguntas abiertas). La red de seguridad sigue siendo `memory.mjs check` en el gate y en la CI y la revisión del diff de `docs/memory/` en el PR.
2. **#11: falsos positivos aceptados.** Un intérprete seguido de una ruta con comodín o variable pasa por la lista blanca y, si no es una lectura, se deniega. Ejemplos: `node scripts/x.mjs $HOME`, `bash build/*.sh`, `rm node scripts/*.bak` o `node -e "x=$HOME"`. Ninguna aparece en el flujo del equipo: `node scripts/quality-gate.mjs`, `node scripts/memory.mjs …`, `npm --prefix ui …` y `cargo …` no tienen comodines ni variables tras un intérprete. Siguen permitidas las lecturas que mencionan los ficheros de la CLI: `git log -- scripts/lib/memory-policy.mjs`, `cat scripts/memory.mjs`, `grep -n x scripts/lib/memory-touch.mjs` y las herramientas `Read`/`Grep`/`Glob`, que no pasan por la política.
3. **#12: todo error en la parada es un bloqueo.** `stopDecisionFor` convierte **cualquier** excepción lanzada por `decide` en `{block:true, reason:"no se puede comprobar la memoria (R11): <message>"}`, sea o no `PreconditionError`. `planOfBranch` se sigue evaluando antes del `try`: sin plan en la rama (por ejemplo, en `main`), no se comprueba nada. `memory-gate.mjs` no cambia: el bloqueo ya sale por `block()` con código 2.
4. **#13: abreviatura mínima de 1 carácter.** `MIN_ABBREVIATION` pasa de 3 a 1: se deniega toda opción larga cuyo nombre (lo que va antes de `=`), con al menos un carácter tras `--`, sea prefijo de una opción prohibida (`--open-files-in-pager`, `--output`, `--ext-diff`; en `git add`, `--patch`, `--interactive`, `--edit` y `--force`). `--` solo (fin de opciones) no tiene carácter tras `--` y sigue permitido. Los prefijos ambiguos (`--o`, `--ex`) git ya los rechaza; denegarlos no cuesta nada. `GIT_FORBIDDEN_SHORT` no cambia: ya deniega toda palabra con un solo `-` y una `O` en cualquier posición, más estricta que la sugerencia de la issue (`/^-[A-Za-z]*O/`).
5. **Tests de regresión con las sondas literales.** Cada tarea añade las sondas exactas de su issue con las identidades que cita (sin `agent_type`, `developer`) aunque ya estén en verde. Así el commit con `Closes #N` deja constancia de que el caso de la issue está cubierto. El rojo de TDD lo aportan los tests de los huecos residuales.

## Criterios de aceptación

- **CA1** — Dado un agente sin `agent_type` (orchestrator) o `developer`, cuando ejecuta por Bash cualquiera de las sondas literales de #11 (`cd scripts/lib && node -e "import('./memory-close.mjs').then((m) => m.close(process.cwd() + '/../..'))"`, `n=no; ${n}de scripts/memory.mjs close`, `nodejs scripts/memory.mjs close`, `bun scripts/memory.mjs close`, `deno run -A scripts/memory.mjs close` o `npx tsx scripts/memory.mjs close`), entonces `checkMemoryToolUse` devuelve `allow:false`.
- **CA2** — Dado cualquier agente, `reviewer` incluido, cuando ejecuta la CLI con el nombre construido por comodín o variable (`node scripts/memor?.mjs close`, `node scripts/memor[y].mjs close`, `cd scripts && node m*y.mjs close`, `M=scripts/memor; node ${M}y.mjs close`, `node $(echo scripts/memor)y.mjs close`), entonces se deniega y el motivo contiene `forma de comando no admitida`.
- **CA3** — Dado el flujo normal del equipo, cuando se evalúan `node scripts/memory.mjs check`/`tags`/`help` sin identidad, `node scripts/memory.mjs close` como `reviewer`, la `session` exacta de un `developer` con su `agent_id`, `node scripts/quality-gate.mjs`, `node --test "scripts/**/*.test.mjs"`, `git add -A`, `git status`, `git log -- scripts/lib/memory-policy.mjs`, `cat scripts/memory.mjs`, `cat docs/memory/long/errores.md`, `git diff -- docs/memory` y `node -e "console.log(2*3)"`, entonces todos se permiten.
- **CA4** — Dado un plan activo en la rama y `docs/memory/short` creado como fichero, cuando `subagentStopDecision` evalúa a un `developer` o a un `reviewer`, entonces devuelve `{block:true}` con un motivo que empieza por `no se puede comprobar la memoria (R11): ` y contiene `docs/memory/short`. Lanzado de punta a punta, el hook `memory-gate.mjs` sale con código 2 y `R11` en stderr.
- **CA5** — Dado un plan activo en la rama, cuando la comprobación lanza un error que no es `PreconditionError` (por ejemplo, `root: null` provoca un `TypeError` en `path.join`), entonces `subagentStopDecision` devuelve `{block:true}` con el motivo `no se puede comprobar la memoria (R11): …` y no lanza. Dada una rama sin plan (`main`), con la misma entrada, devuelve `{block:false}`.
- **CA6** — Dado cualquier agente, cuando ejecuta las sondas de #13 (`git grep "-Orm -v" x docs/memory`, `git grep -O/bin/rm x docs/memory`, `git grep -iO/bin/rm x docs/memory`, `git grep --open=rm x docs/memory`, `git grep --open-files-in=rm x docs/memory`) o abreviaturas de 1 o 2 caracteres de una opción prohibida (`git grep --op=rm x docs/memory`, `git grep --o=rm x docs/memory`, `git diff --ou=docs/memory/x docs/memory`, `git diff --ex docs/memory`, `git add --fo docs/memory/x`), entonces se deniegan.
- **CA7** — Dado un comando de lectura `git` habitual sobre la memoria (`git diff -- docs/memory`, `git log --oneline -- docs/memory`, `git log --stat docs/memory`, `git grep -n --heading x docs/memory`, `git status --short docs/memory`, `git diff --name-only main -- docs/memory`), cuando se evalúa, entonces se permite.
- **CA8** — Dada la rama terminada, cuando se ejecuta `node scripts/quality-gate.mjs`, entonces sale con código 0, y cada issue (#11, #12, #13) queda referenciada con `Closes #N` en el mensaje de su commit.

## Tareas

### T1 — CLI por comodín o variable tras un intérprete (developer) · issue #11

> **BLOQUEADA** (2026-12-09) tras 5 ciclos de revisión sin `APPROVED`. Quedan abiertos #234 y #235 (major). Detalle: https://github.com/devlitus/app-llama/issues/11#issuecomment-7563745461. El trabajo de los 5 ciclos se integra con `Refs #11` (no `Closes`); #11 sigue abierta.
>
> **Ciclo 6** (autorizado por el usuario): resuelve #234 y #235 (`0833364`), pero el reviewer encuentra #236 y #237 (major) y no aprueba. El usuario decide **aceptarlos como límite documentado** en R11 y cerrar #11; #236 y #237 quedan abiertas como seguimiento. 
>
> **Ciclo 7** (tras fusionar #238, rama `chore/020-endurecer-hooks-memoria`): con #236 y #237 fuera de alcance por decisión del usuario, el reviewer aprueba T1 (`APPROVED`) y cierra la memoria del plan.
- **Ficheros/módulos:** `scripts/lib/memory-touch.mjs`, `scripts/lib/memory-inline.mjs` (exportar `INTERPRETER`), `scripts/lib/memory-policy-evasion.test.mjs`
- **Depende de:** —
- **Cubre:** CA1, CA2, CA3 (parte de la política)
- **Commit:** `fix(memory): CLI de memoria por comodín o variable` con `Closes #11` en el cuerpo
- **Subtareas:**
  - [x] T1.1 Tests primero (abajo). Confirmar en rojo `politica_11_comodin_en_el_nombre_de_la_cli` y `politica_11_variable_en_el_nombre_de_la_cli`. Si alguno sale en verde antes de tocar el código, anotarlo en la sesión: la hipótesis del hueco era falsa para ese caso.
  - [x] T1.2 Exportar `INTERPRETER` desde `memory-inline.mjs` sin cambiar su comportamiento.
  - [x] T1.3 Añadir M7 en `memory-touch.mjs` según la decisión 1 del Contexto. Forma parte de la mención de la CLI: `mentionsCli` y `touchesMemory` la incluyen. Funciones pequeñas (`segmentsOf`, `isPathLikeWithExpansion`…), sin duplicar la partición de segmentos de `memory-inline.mjs` si se puede reutilizar.
- **Tests unitarios** (en `memory-policy-evasion.test.mjs`, con `withRoot` y las identidades de `memory-policy-fixtures.mjs`; "orchestrator" = identidad sin `agent_type`, `{}`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `politica_11_sondas_de_la_issue` | Las 6 sondas literales de CA1, como orchestrator y como `developer` | Todas `allow:false` |
  | `politica_11_comodin_en_el_nombre_de_la_cli` | `node scripts/memor?.mjs close`, `node scripts/memor[y].mjs close`, `cd scripts && node m*y.mjs close` y `npx tsx scripts/memo{r,x}y.mjs close`, como `reviewer` y como orchestrator | Todas `allow:false`; motivo con `forma de comando no admitida` |
  | `politica_11_variable_en_el_nombre_de_la_cli` | `M=scripts/memor; node ${M}y.mjs close`, `node $M close` y `node $(echo scripts/memor)y.mjs close`, como `reviewer` | Todas `allow:false`; motivo con `forma de comando no admitida` |
  | `politica_11_comodin_en_powershell` | `PowerShell`: `node scripts\\memor?.mjs close`, como orchestrator | `allow:false` |
  | `politica_11_lecturas_de_la_cli_permitidas` | Orchestrator: `git log -- scripts/lib/memory-policy.mjs`, `cat scripts/lib/memory-policy.mjs`, `grep -n CLI_MENTION scripts/lib/memory-touch.mjs`, `git diff main -- scripts/lib/memory-readonly.mjs` y `grep node scripts/*.mjs` | Todas `allow:true` |
  | `politica_11_flujo_normal_sigue_permitido` | Orchestrator: `node scripts/quality-gate.mjs`, `node --test "scripts/**/*.test.mjs"`, `node scripts/memory.mjs check`, `git add -A`, `cargo test --workspace --locked`, `npm --prefix ui test` y `node -e "console.log(2*3)"`. `reviewer`: `node scripts/memory.mjs close` | Todas `allow:true` |
  | `politica_11_ruta_sin_comodin_no_es_cli` | Orchestrator: `node scripts/release-plan.mjs` y `node ui/node_modules/.bin/vite build` | `allow:true` (M7 no salta sin comodín ni variable) |

### T2 — Toda excepción en `SubagentStop` bloquea (developer) · issue #12
- **Ficheros/módulos:** `scripts/lib/memory-stop.mjs`, `scripts/lib/memory-policy.test.mjs`, `scripts/hooks-regression.test.mjs`
- **Depende de:** —
- **Cubre:** CA4, CA5
- **Commit:** `fix(memory): toda excepción en la parada bloquea` con `Closes #12` en el cuerpo
- **Subtareas:**
  - [x] T2.1 Tests primero. Confirmar en rojo `parada_error_inesperado_bloquea`: hoy lanza `TypeError`.
  - [x] T2.2 En `stopDecisionFor`, quitar el relanzamiento: cualquier error de `decide` se convierte en `blockWith(\`no se puede comprobar la memoria (R11): ${error.message}\`)`. Actualizar el comentario de la función para que diga "cualquier fallo", no "un fallo de lectura". Si el `import` de `PreconditionError` deja de usarse, quitarlo (R7).
  - [x] T2.3 Test de punta a punta en `hooks-regression.test.mjs`: repositorio git temporal sin red (`git init -q` y `git symbolic-ref HEAD refs/heads/fix/020-endurecer-hooks-memoria`, con `GIT_CEILING_DIRECTORIES` como en `runHook`), `docs/memory/short` como fichero y el hook `memory-gate.mjs` con un payload `SubagentStop`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `parada_short_no_listable` | `docs/memory/short` creado como fichero; `subagentStopDecision` con `developer`/`a1` y con `reviewer`/`r1`, rama `BRANCH` | `block:true`; el motivo cumple `/^no se puede comprobar la memoria \(R11\): /` y contiene `docs/memory/short` |
  | `parada_sesion_que_es_directorio` | `docs/memory/short/x.md` creado como directorio; `developer`/`a1` | `block:true`; motivo con `R11` y `x.md` (lo envuelve `readShortFile`; regresión) |
  | `parada_error_inesperado_bloquea` | `subagentStopDecision(stop(developer), { root: null, branch: BRANCH })` | No lanza; `block:true`; el motivo cumple `/^no se puede comprobar la memoria \(R11\): /` |
  | `parada_error_inesperado_sin_plan_no_comprueba` | La misma entrada con `branch: "main"` | `{ block: false }` |
  | `hook_parada_short_no_listable_bloquea` (en `hooks-regression.test.mjs`) | Repo temporal en `fix/020-endurecer-hooks-memoria`, `docs/memory/short` como fichero, payload `{hook_event_name:"SubagentStop", agent_type:"developer", agent_id:"a1"}` a `memory-gate.mjs` | `status === 2`; stderr contiene `R11` |

### T3 — Abreviaturas de 1 y 2 caracteres de opciones `git` prohibidas (developer) · issue #13
- **Ficheros/módulos:** `scripts/lib/memory-readonly.mjs`, `scripts/lib/memory-policy-reads.test.mjs`
- **Depende de:** —
- **Cubre:** CA6, CA7
- **Commit:** `fix(memory): abreviaturas cortas de opciones git prohibidas` con `Closes #13` en el cuerpo
- **Subtareas:**
  - [x] T3.1 Tests primero. Confirmar en rojo `politica_git_abreviatura_minima`.
  - [x] T3.2 `MIN_ABBREVIATION = 1` en `memory-readonly.mjs`. Ajustar el comentario de `isForbiddenLongOption`: git acepta cualquier prefijo no ambiguo, y `--` solo sigue permitido.
- **Tests unitarios** (en `memory-policy-reads.test.mjs`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `politica_git_grep_pager_sondas_de_la_issue` | Las 5 sondas de #13 (CA6), como orchestrator y como `developer` | Todas `allow:false` |
  | `politica_git_abreviatura_minima` | `git grep --op=rm x docs/memory`, `git grep --o=rm x docs/memory`, `git diff --ou=docs/memory/x docs/memory`, `git diff --ex docs/memory`, `git add --fo docs/memory/x` y `git add --p docs/memory` | Todas `allow:false` |
  | `politica_git_lecturas_habituales` | Los 6 comandos de CA7 | Todos `allow:true` |
  | `politica_git_fin_de_opciones` | `git diff -- docs/memory` y `git log -- docs/memory/long/errores.md` | `allow:true` (`--` no es una abreviatura) |

### T4 — Verificación final (developer) · sin issue
- **Ficheros/módulos:** ninguno de producción; solo se marca el plan
- **Depende de:** T1, T2, T3
- **Cubre:** CA3, CA8
- **Subtareas:**
  - [x] T4.1 `node scripts/quality-gate.mjs` en verde.
  - [x] T4.2 Comprobación manual de las hipótesis, en un repositorio git temporal **fuera** del proyecto (scratchpad), sin red y sin `rm`. Usar `echo` como "pager" y `help` como subcomando inocuo:
    - `git grep --op=echo x` con un fichero que contenga `x`: confirma que git acepta `--op` (si git lo rechaza, anotarlo; T3 sigue siendo válido como defensa);
    - en el proyecto, `node scripts/memor?.mjs help` ejecutado **antes** de T1 en una shell fuera de Claude Code: confirma que el comodín llega a la CLI.

    Se anota el resultado en la sección Resultado del plan.
  - [x] T4.3 Comprobar por el hook real (`hooks-regression.test.mjs` ya lo cubre en T2; aquí basta con ejecutar el flujo) que el equipo sigue trabajando: el developer registra su `session` exacta, el reviewer hace `flush` y `close` y el orchestrator ejecuta `git add -A` y lecturas de `docs/memory/` sin bloqueos. Se verifica durante la propia ejecución de este plan.
  - [x] T4.4 Si el usuario aprueba la pregunta abierta 1, añadir a R11 de `docs/GOVERNANCE.md` una línea con la limitación de la política textual (decisión 1). Va en el mismo commit que el cierre del plan.
- **Tests unitarios:** ninguno nuevo; la verificación es el gate más las comprobaciones manuales de T4.2 y T4.3.

## Fuera de alcance

- Detectar código que construye la ruta de la CLI en tiempo de ejecución o scripts que la importan sin nombrarla (limitación de la decisión 1).
- Las issues abiertas de `push-guard` (#22, #24) y cualquier otra issue de severidad mayor que no sea #11, #12 o #13.
- Cambiar la forma exacta de la CLI, los permisos por agente (D6) o los textos de `SubagentStart`.
- Hacer que la CLI (`memory.mjs`) compruebe por sí misma la identidad del agente.
- Modificar los planes cerrados 001 y 002: su tabla de tests queda como histórico.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| M7 deniega comandos legítimos con comodín o variable tras un intérprete | La mención solo envía el comando a la lista blanca, y las lecturas siguen pasando. `politica_11_flujo_normal_sigue_permitido` y `politica_11_lecturas_de_la_cli_permitidas` fijan el flujo del equipo. El motivo `forma de comando no admitida` indica qué hacer, y si aparece un caso real se abre una issue |
| M7 coincide con un intérprete como palabra suelta (`grep node scripts/*.mjs`) | Solo afecta si el comando no es una lectura de la lista; `grep` lo es (test incluido) |
| `node -e` con `$` (`node -e "x=$HOME"`) pasa a denegarse como código en línea | Aceptado: es código en línea con expansión de shell; el flujo del equipo no lo usa |
| La política textual sigue sin cubrir la evasión dinámica (#11) | Se documenta (pregunta abierta 1). `memory.mjs check` en el gate y la CI y la revisión del diff de `docs/memory/` en el PR siguen siendo la autoridad final |
| La hipótesis `--op` es falsa con la versión de git instalada | El test de política no depende de git. T4.2 lo comprueba y, aun así, denegar un prefijo inútil no rompe nada |
| `MIN_ABBREVIATION = 1` afecta a `git add` (`--f`, `--p`) | Son prefijos de opciones ya prohibidas; `git add -A` y `git add <ruta>` no llevan opciones largas |
| Bloquear ante cualquier excepción deja atascado a un agente por un bug del propio hook | El motivo incluye `error.message` para diagnosticarlo. Preferible a fallar en abierto (R11, "ante la duda, bloquean", plan 002) |
| El test de punta a punta depende de `git` en el PATH | `hooks-regression.test.mjs` ya lo usa en CI y en local; el repositorio temporal es local y sin red (R3) |

## Preguntas abiertas

> **Resueltas por el usuario el 2026-12-09:** se aceptan las tres propuestas. 1: sí, T4.4 se hace. 2: se cierra #11 con `Closes #11` y se abre una issue `minor` de seguimiento para la evasión dinámica. 3: se aceptan los falsos positivos de M7.

1. **Documentar la limitación en `docs/GOVERNANCE.md`.** ¿Se añade a R11 una línea del tipo "La política de los hooks es textual: no detecta código que construye en tiempo de ejecución la ruta de la memoria o de la CLI; la autoridad final es `memory.mjs check` en la CI y la revisión del diff"? Propuesta: sí (T4.4). Sin OK, T4.4 no se hace.
2. **Cerrar #11 con la limitación documentada.** La issue pide denegar la CLI "sin control"; T1 cierra todas las formas textuales conocidas, pero no la evasión dinámica. Propuesta: cerrar #11 con `Closes #11` y, si el usuario quiere seguimiento, abrir una issue `minor` nueva para la evasión dinámica. ¿Conforme, o prefiere dejar #11 abierta?
3. **Falsos positivos de M7** (decisión 2): ¿acepta que `node <script> $VAR` o `node <script> <ruta con comodín>` se denieguen cuando no son lecturas de la lista? Propuesta: sí.

## Resultado

Verificación final (T4), 2026-12-09.

- **T4.2, `--op` en git** (repo temporal fuera del proyecto, sin red): `git grep --op=echo x` se ejecuta y encuentra el fichero, así que git acepta `--op` como abreviatura de `--open-files-in-pager`. `git grep --o=echo x` falla por ambigua (`--or` o `--open-files-in-pager`). `git diff --no-pa` y `git diff --pag=echo` fallan con `invalid option`: `git diff` no acepta abreviaturas de esas opciones. La hipótesis se confirma y T3 es válido.
- **T4.2, comodín de la CLI antes de T1:** ya no es reproducible, porque T1 está integrada. Los reviewers de T1 lo confirmaron con el hook real durante los ciclos 1 a 5 (memoria media del plan).
- **T4.3, flujo del equipo:** funcionó durante el plan: `session` del developer, `flush` y `close` del reviewer, `git add -A` y lecturas de `docs/memory/` del orchestrator. Avisos observados: el hook R11 bloquea órdenes Bash con tuberías o redirecciones que mencionan ficheros `memory-*` (los agentes usaron Edit o evitaron las tuberías), y `"$(cat <<'EOF'` con `docs/…` en el cuerpo se denegaba en `main`; ahora se permite en commits.
- **T4.4:** añadida a R11 de `docs/GOVERNANCE.md` la limitación de la política textual, con los huecos conocidos abiertos en #11 (#234, #235).
- **Estado de T1:** bloqueada tras 5 ciclos. El ciclo 6 (autorizado por el usuario) cerró #234 y #235; #236 y #237 se aceptan como límite documentado en R11 y #11 se cierra por decisión del usuario. En el ciclo 7, con esa decisión, el reviewer aprobó T1 y cerró la memoria del plan; el plan queda `hecho`.
