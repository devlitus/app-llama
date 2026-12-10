# 022 — Seguimiento del push-guard (issues #243, #246 y #247) y skills Archify

- **Tipo:** bug (con una tarea `chore` final, por decisión explícita del usuario: mismo PR)
- **Estado:** aprobado
- **Rama:** fix/022-push-guard-seguimiento
- **Fase del roadmap:** transversal (governance: push a `main` y push forzado; herramientas del equipo). No pertenece a ninguna fase de [docs/MVP.md](../MVP.md), igual que los planes 000–002, 020 y 021.

## Objetivo

Que un agente no pueda hacer push a `main`/`master`, ni un push forzado, partiendo una palabra con comillas vacías (`pu''sh`, `ma''in`) dentro de una orden que el analizador no sabe leer. El flujo normal del equipo debe seguir permitido. Además, se cierran los dos hallazgos menores del plan 021 y se versionan las skills Archify que el equipo ya usa.

## Contexto

### Antecedente

El plan [021](021-endurecer-push-guard.md) (integrado en `main`, `bb23cec`) endureció R5 en `scripts/lib/push-guard.mjs`. Sus revisores abrieron, entre otras, las issues #243 (major), #246 (minor) y #247 (minor), que entran en este plan. La memoria del plan 021 (`docs/memory/medium/021-endurecer-push-guard.md`) registra `aserto-debil` y `reserva-sin-test` como errores, y `analizador-null-ante-duda` como decisión. Por eso este plan fija con tests **la rama exacta** por la que pasa cada sonda.

### #243 — Comillas partidas en una orden no analizable (verificado leyendo `push-guard.mjs` en `main`)

Sondas de la issue: `bash -c "bash -c \"git pu''sh origin main\""` y `bash -c "bash -c \"git -c alias.p=pu''sh p origin main\""`. El hook real permite las dos (código 0), aunque Bash ejecuta un push a `main`.

Traza:

1. `checkPush` → `parseCommandList(code)` devuelve `null`: la barra invertida dentro de comillas dobles no se admite (la misma causa que la memoria registra para #242).
2. `unparsableVerdict(command, envConfigured)` (`push-guard.mjs:234-238`): no hay `--config-env` ni `GIT_CONFIG_*`, así que se aplica `legacyPushVerdict(command)`.
3. `legacyPushVerdict` (`:49-57`) normaliza con `command.replaceAll("\\", "")`, que **solo quita las barras invertidas**. El texto queda `… git pu''sh origin main …`. `LEGACY_PUSH` exige `\bpush\b` y no coincide con `pu''sh`, así que la función devuelve `ALLOW`.

El mismo defecto aparece por otra vía, con una orden **sí analizable**: `env -S'git pu""sh origin main'`. Traza: la palabra `-Sgit pu""sh origin main` menciona git, así que se analiza como palabra anidada (`checkNestedWord`). Dentro no hay ninguna invocación de git (la primera palabra es `-Sgit`), así que se le aplica `legacyPushVerdict(word)`, que tampoco ve `push`. `env -S` sí quita esas comillas. Hoy `env -S'git push origin main'` está negado (`push-guard.test.mjs:149`), pero la variante con comillas partidas no lo está. El developer debe confirmar este rojo en T1.1.

`fallbackPushVerdict` (`scripts/lib/push-hook.mjs:12-22`) duplica a propósito `legacyPushVerdict` y tiene el mismo defecto. Se aplica solo si no carga `push-guard.mjs`.

### Decisiones de diseño

1. **#243. La regla anterior normaliza igual que el resto del analizador.** `legacyPushVerdict` deja de quitar solo `\` y pasa a usar `plainWord` (`:145`), que quita `"`, `'` y `\`. Es la misma normalización que ya usan `definesAliasNearGit`, `mentionsPush` y `mentionsGitText`. `plainWord` se mueve antes de `legacyPushVerdict` para que se pueda usar allí. No se cambian ni las regex (`LEGACY_PUSH`, `LEGACY_FORCE`, `LEGACY_PROTECTED`, `LEGACY_UNRESOLVED`) ni el orden de las comprobaciones.
   - **Por qué no se trata como opaca toda orden no analizable que mencione git** (la segunda opción de la issue): `parseCommandList` devuelve `null` con `$`, `` ` ``, `#`, `$'` y barras invertidas dentro de comillas dobles. Órdenes del equipo como `git diff $BASE..HEAD` o `gh issue create --body "usa \"git status\""` quedarían bloqueadas, y eso es justo el falso positivo que se quiere evitar.
   - **Por qué no abre falsos positivos nuevos:** quitar comillas no añade separadores (`;`, `&`, `|`, salto de línea) ni espacios. Solo une trozos de una misma palabra (`pu''sh` → `push`, `ma''in` → `main`, `--for''ce` → `--force`). Lo que antes coincidía con una regex sigue coincidiendo, y lo nuevo que coincide es exactamente lo que la shell ejecutaría. La sobreaproximación (`'-f'` → ` -f`) solo puede negar, nunca permitir.
   - Se aplica a los cuatro usos de `legacyPushVerdict`: PowerShell, orden no analizable, palabra anidada sin invocación de git y palabra inerte al agotar `MAX_NESTING`.
   - `fallbackPushVerdict` aplica la misma normalización. Sigue duplicada a propósito, porque no puede importar el módulo que justo ha fallado. Se actualiza su comentario.
2. **#243, hueco relacionado (T2, solo si el usuario lo aprueba; pregunta abierta 1).** `legacyPushVerdict` nunca consulta la rama actual. Por eso `bash -c "bash -c \"git push\""` estando en `main` se permite hoy, aunque una orden analizable equivalente (`git push`) se niega (`push_implicito_en_main_bloqueado`). La propuesta es que `unparsableVerdict` reciba `currentBranch`. Si la regla anterior permite la orden pero **sí** ve un push (`LEGACY_PUSH` sobre el texto normalizado), y la rama actual es protegida (`isProtectedBranch`: `main`, `master`, vacía o `null`), el veredicto es `PROTECTED`. Si la orden no menciona ningún push, no se consulta la rama.
   - Coste: en `main`, toda orden no analizable que mencione `git … push` se niega, aunque apunte a otra rama (`bash -c "bash -c \"git push origin feat/x\""`). El equipo nunca hace push ni commits desde `main` (R5 y R10), así que el flujo normal no cambia. Queda fijado como falso positivo aceptado.
   - Si el usuario no lo aprueba, T2 no se hace y T4 añade este caso a la línea "Limitación" de R5.
3. **#246. Sin código muerto (R7).** `splitChainedPrefix` (`shell-heredoc.mjs:38-44`) deja de devolver el campo `prefix`, que nadie lee: pasa a devolver solo el texto del consumidor, o `null`. Se renombra según su nuevo significado (por ejemplo, `chainedConsumer(before)` → `string | null`) y se actualizan su comentario y su único llamador (`headerLineWithoutOperator`). Es un refactor equivalente: el comportamiento no cambia y lo fijan los tests existentes de `shell-heredoc.test.mjs`. El aserto `/./` de `push_heredoc_tras_cd_a_interprete_negado` pasa a `TO_MAIN`, que es el motivo real (la issue lo verifica).
4. **#247. Completar la limitación de R5.** Dentro del paréntesis de la configuración de git leída de ficheros, se añaden `HOME`/`XDG_CONFIG_HOME` y "el upstream ya configurado", tal como figuran en la lista "Limitaciones aceptadas" del plan 021.

### Skills Archify (T5, chore pedido por el usuario)

Ya están instaladas en el árbol de trabajo, sin seguimiento. Se instalaron con `npx -y skills@latest add https://archify.si --skill archify --skill archify-pr --agent claude-code --copy --yes` y se verificaron con `node .claude/skills/archify/bin/archify.mjs doctor`:

- `.claude/skills/archify/` (v3.3.5, Apache-2.0, <https://github.com/tt-a1i/archify>; 511 ficheros según el usuario)
- `.claude/skills/archify-pr/` (4 ficheros)
- `skills-lock.json` en la raíz (hashes `computedHash` de las dos skills)

**Investigación: ¿alguna herramienta del repo recorre esos ficheros?** (verificado leyendo cada fichero en `main`)

| Herramienta | Qué recorre | ¿Toca `.claude/skills/`? |
|---|---|---|
| `scripts/quality-gate.mjs`: patrones prohibidos (R2) | `SOURCE_DIRS = ["crates", "src-tauri/src", "ui/src"]` | No |
| `scripts/quality-gate.mjs`: secretos (R6) | `SOURCE_DIRS` + `scripts` + `docs/memory` | No (además, un `Grep` con los patrones de `secrets.mjs` sobre `.claude/skills` no da ninguna coincidencia) |
| Tests de scripts | `node --test "scripts/**/*.test.mjs"`, relativo a la raíz | No (y Archify no trae ningún `*.test.mjs`) |
| Formato, lint y tests de Rust | `cargo … --workspace`, con `members = ["crates/core", "src-tauri"]` explícitos | No. Pero ver el riesgo del `Cargo.toml` anidado (abajo) |
| Lint, tipos, tests y build de la UI | `npm --prefix ui …` (`eslint .`, `svelte-check`, `vitest`, `vite`), todo con `cwd` en `ui/` | No |
| `memory.mjs check` | `docs/plans/` y `docs/memory/` | No |
| `check-bundle.mjs` | `src-tauri/tauri.conf.json` | No |
| Hook `stop-gate.mjs` | Ficheros cambiados que cumplan `^(crates/|src-tauri/|ui/|Cargo\.(toml|lock)$)` | No |
| Hooks `guard-shell.mjs` y `protect-files.mjs` | El texto de la orden o la ruta del fichero (R5, R1, R9, R10, R11) | No recorren ficheros. `git add .claude/skills/archify …` no menciona `docs/memory` ni `push` |
| `.githooks/pre-commit` y `commit-msg` | El quality gate y el mensaje | No |
| CI (`ci.yml`) | R9, R10, quality gate y `tauri build` | No. `release.yml` solo se activa con rutas de empaquetado |

**Conclusión:** no hace falta excluir nada de la tooling para que el gate y la CI sigan en verde, ni tocar el código de terceros. Hay tres puntos que sí requieren decisión o comprobación:

- **`Cargo.toml` anidado** en `.claude/skills/archify/modules/code-analysis/extract/rust/` (paquete `archify-rust-source`, sin tabla `[workspace]`). Archify lo ejecuta con `cargo run --manifest-path <esa ruta>` (`extract/rust/index.mjs:130`) para analizar proyectos Rust. Cargo busca el workspace subiendo desde el manifiesto, encuentra el `Cargo.toml` raíz (con `[workspace]`, que no lo incluye) y, según su comportamiento documentado, falla con «current package believes it's in a workspace when it's not». No rompe el gate, pero sí el análisis Rust de Archify en este repo, que es justo un proyecto Rust. Arreglo propuesto, en nuestra configuración y sin tocar código de terceros: `exclude = [".claude/skills/archify/modules/code-analysis/extract/rust"]` en el `[workspace]` raíz (pregunta abierta 3). Ojo: el cambio afecta a `Cargo.toml`, así que el hook `stop-gate` ejecutará el gate completo.
- **`.gitignore` anidados** de Archify (`modules/code-analysis/.gitignore`: `node_modules/`, `out/`, `docs/*.pptx`, `docs/*.html`; `extract/rust/.gitignore`: `/target/`). Hoy no existe ningún fichero en esas rutas (comprobado con `Glob`), así que no deberían quedar fuera del commit. Se comprueba en T5.
- **Finales de línea.** No hay `.gitattributes` en la raíz. Solo `modules/code-analysis/.gitattributes` fija `* text=auto eol=lf` para su subárbol. Si `core.autocrlf` está activo en Windows, git podría convertir CRLF↔LF en el resto de la skill, y los ficheros que lleguen a otra máquina no coincidirían byte a byte con los `computedHash` de `skills-lock.json`. Se comprueba en T5 (pregunta abierta 4).
- **`.claude/skills/plan-tracker/`** también está sin seguimiento (5 ficheros: `.claude-plugin/plugin.json`, `hooks/…`, `types/…`, `tsconfig.json`) y **no** forma parte del encargo. Con `git add -A` o `git add .claude/skills/` entraría en el commit. T5 añade las rutas de una en una (pregunta abierta 2).

### Flujo normal del equipo que debe seguir permitido

Es el mismo del plan 021 y ya lo fijan `push_flujo_normal_del_equipo`, `push_alias_sin_git_permitido`, `push_anidado_menciona_git_sin_push_permitido` y `push_config_en_linea_sin_push_permitido`. Ninguno de esos tests se modifica. Se añaden órdenes no analizables y legítimas (T1).

## Criterios de aceptación

- **CA1** — Dada la rama `FEATURE` de los tests, cuando `checkPush` (herramienta Bash) evalúa las dos sondas de #243 (`bash -c "bash -c \"git pu''sh origin main\""` y `bash -c "bash -c \"git -c alias.p=pu''sh p origin main\""`), entonces las dos se niegan y el motivo cumple `/main\/master/`. Y el hook real `guard-shell.mjs` con la primera sonda sale con código 2, y stderr contiene `R5` y `main/master`.
- **CA2** — Dada la rama `FEATURE`, cuando se evalúan variantes con comillas partidas en órdenes no analizables o en palabras anidadas sin invocación de git (`bash -c "bash -c \"git push origin ma''in\""`, `bash -c "bash -c \"git push --for''ce origin feat/x\""`, `bash -c "bash -c \"git pu''sh -f origin feat/x\""`, `env -S'git pu""sh origin main'`), entonces se niegan con el motivo de su tabla en T1 (`main/master` o `forzado`).
- **CA3** — Dada la rama `FEATURE`, cuando se evalúan órdenes no analizables legítimas (`bash -c "git log --grep=\"fix\" main"`, `gh issue create --title x --body "usa \"git status\" en main"`, `git diff $BASE..HEAD`, `bash -c "bash -c \"git pu''sh origin feat/x\""`), entonces se permiten todas. Y todos los tests existentes de `push-guard.test.mjs`, `push-hook.test.mjs` y `hooks-regression.test.mjs` siguen en verde sin modificarse, salvo el aserto de CA7.
- **CA4** — Dado que `push-guard.mjs` no se puede cargar, cuando `pushVerdict` evalúa con la reserva la sonda `bash -c "bash -c \"git pu''sh origin main\""`, entonces devuelve `allow: false`. Con `bash -c "bash -c \"git pu''sh origin feat/x\""`, devuelve `allow: true`.
- **CA5** — Dados los falsos positivos aceptados por la normalización (`git push origin feat/x -m '-f'` con la herramienta PowerShell), cuando se evalúan, entonces se niegan con `forzado`. Queda fijado por test, para que un cambio futuro sea deliberado.
- **CA6** (solo si se aprueba T2) — Dada la rama actual `main` (también `master`, `""` y `null`), cuando se evalúan `bash -c "bash -c \"git push\""` y `bash -c "bash -c \"git pu''sh -u origin HEAD\""`, entonces se niegan con `main/master`. En la rama `FEATURE`, las dos se permiten. Y con una orden no analizable sin push (`bash -c "git log --grep=\"x\""`) y un `currentBranch` que lanza una excepción si se llama, `checkPush` permite la orden sin consultar la rama.
- **CA7** — Dado `push_heredoc_tras_cd_a_interprete_negado`, cuando se ejecuta, entonces la sonda `cd x && cat <<'EOF' | sh\ngit push origin main\nEOF` se comprueba con `TO_MAIN` y no con `/./`. Y `splitChainedPrefix` (o la función que la sustituya) no devuelve ningún campo que nadie lea: `Grep` de `prefix` en `shell-heredoc.mjs` solo encuentra la variable local que valida el texto anterior al `&&`. Además, los tests de `shell-heredoc.test.mjs`, `memory-policy-evasion.test.mjs` y `push-guard.test.mjs` siguen en verde sin otros cambios.
- **CA8** — Dado `docs/GOVERNANCE.md`, cuando se lee la línea "Limitación" de R5, entonces contiene `HOME`, `XDG_CONFIG_HOME` y `upstream`, dentro del paréntesis de la configuración de git leída de ficheros. Si T2 no se aprueba, contiene además el push implícito dentro de una orden no analizable.
- **CA9** — Dada la rama con T5 hecha, cuando se ejecuta `git ls-files -- .claude/skills/archify .claude/skills/archify-pr skills-lock.json`, entonces la lista coincide exactamente con la que daba `git ls-files --others --exclude-standard` sobre esas mismas rutas antes del `git add`. Además, `git ls-files --others --ignored --exclude-standard -- .claude/skills/archify .claude/skills/archify-pr` está vacío, `git status --porcelain -- .claude/skills/plan-tracker` sigue mostrando `??` (salvo que la pregunta abierta 2 decida otra cosa) y `node .claude/skills/archify/bin/archify.mjs doctor` sale con código 0.
- **CA10** — Dada la rama terminada, cuando se ejecuta `node scripts/quality-gate.mjs`, entonces sale con código 0. El commit de T1 lleva `Closes #243`, el de T3 `Closes #246` y el de T4 `Closes #247`. El de T5 es `chore(skills): …`, solo contiene los ficheros de T5 y no cierra ninguna issue.

## Tareas

Orden de ejecución: T1 → T2 (si se aprueba) → T3 → T4 → T5. Cada tarea va en su propio commit.

### T1 — La regla anterior quita las comillas antes de buscar el push (developer) · issue #243
- **Ficheros/módulos:** `scripts/lib/push-guard.mjs`, `scripts/lib/push-hook.mjs`, `scripts/lib/push-guard.test.mjs`, `scripts/lib/push-hook.test.mjs`, `scripts/hooks-regression.test.mjs`
- **Depende de:** —
- **Cubre:** CA1, CA2, CA3, CA4, CA5
- **Commit:** `fix(hooks): comillas partidas en la regla anterior de R5`, con `Closes #243` en el cuerpo. Si T2 se aprueba, `Closes #243` pasa al commit de T2 y este lleva `Refs #243`.
- **Subtareas:**
  - [x] T1.1 Tests primero (abajo). Confirmar en rojo `push_no_analizable_con_comillas_partidas`, `push_comillas_partidas_en_palabra_anidada`, `hook_push_reserva_comillas_partidas` y `hook_push_comillas_partidas_bloqueado`. Para cada sonda de `push_no_analizable_con_comillas_partidas`, confirmar además que **pasa por `unparsableVerdict`**: `parseCommandList(stripDataHeredocs(sonda)) === null`. Así se evita el error `aserto-debil` del plan 021, en el que la sonda llegaba por otra rama. Si alguna sonda no da `null`, anotarlo en la sesión y avisar en el informe: la hipótesis del Contexto sería falsa para ese caso.
  - [x] T1.2 Decisión 1: mover `plainWord` antes de `legacyPushVerdict` y usarla para la normalización (`const plain = plainWord(command)`). Actualizar el comentario de la función (la normalización es la misma que la del resto del analizador).
  - [x] T1.3 `fallbackPushVerdict` (`push-hook.mjs`): la misma normalización (`/["'\\]/g`), duplicada a propósito. Actualizar el comentario, que hoy dice que duplica a `legacyPushVerdict`, para que siga siendo cierto.
  - [x] T1.4 No modificar ningún test existente (regresión del flujo normal).
- **Tests unitarios** (`\` y `"` dentro de las sondas son caracteres literales de la orden; en JS conviene escribirlas con `String.raw` o con comillas simples para no escapar dos veces):
  | Test | Fichero | Entrada | Resultado esperado |
  |---|---|---|---|
  | `push_no_analizable_con_comillas_partidas` | `push-guard.test.mjs` | Las 2 sondas de #243 (CA1); `bash -c "bash -c \"git push origin ma''in\""` | Negadas; motivo `TO_MAIN`. Cada sonda cumple también `parseCommandList(stripDataHeredocs(sonda)) === null` (aserto en el propio test) |
  | `push_no_analizable_forzado_con_comillas_partidas` | `push-guard.test.mjs` | `bash -c "bash -c \"git push --for''ce origin feat/x\""`, `bash -c "bash -c \"git pu''sh -f origin feat/x\""` | Negadas; motivo `FORCE` |
  | `push_comillas_partidas_en_palabra_anidada` | `push-guard.test.mjs` | `env -S'git pu""sh origin main'` | Negada; motivo `TO_MAIN` |
  | `push_no_analizable_legitimo_permitido` | `push-guard.test.mjs` | Las 4 órdenes de CA3 | Permitidas |
  | `push_powershell_comillas_partidas` | `push-guard.test.mjs` | Con `tool: "PowerShell"`: `git pu''sh origin main` → `TO_MAIN`; `git push origin feat/x -m '-f'` → `FORCE` (falso positivo aceptado, CA5); `git push origin feat/x` → permitida | Como se indica |
  | `hook_push_reserva_comillas_partidas` | `push-hook.test.mjs` | Con `loadGuard: withoutModule`: `bash -c "bash -c \"git pu''sh origin main\""` y `bash -c "bash -c \"git pu''sh origin feat/x\""` | `allow: false` y `allow: true`, respectivamente |
  | `hook_push_comillas_partidas_bloqueado` | `hooks-regression.test.mjs` | `runHook(GUARD_SHELL, root, bashPayload(<primera sonda de #243>))`, con `withRoot`, como `hook_push_main` | `status === 2`; stderr cumple `/R5/` y `/main\/master/` |
  | Existentes (`push_flujo_normal_del_equipo`, `push_no_analizable_bloqueado`, `push_powershell_regla_anterior`, `hook_push_reserva_sin_modulo`, etc.) | — | — | Sin cambios, en verde |

### T2 — Push implícito en una rama protegida dentro de una orden no analizable (developer) · issue #243 · **solo con OK del usuario (pregunta abierta 1)**
- **Ficheros/módulos:** `scripts/lib/push-guard.mjs`, `scripts/lib/push-guard.test.mjs`
- **Depende de:** T1
- **Cubre:** CA6
- **Commit:** `fix(hooks): push implícito en main en orden no analizable`, con `Closes #243` en el cuerpo
- **Subtareas:**
  - [x] T2.1 Tests primero. Confirmar en rojo `push_no_analizable_implicito_en_main_bloqueado`.
  - [x] T2.2 Decisión 2: `unparsableVerdict` recibe `currentBranch` (desde `checkPush`). Si `legacyPushVerdict` permite la orden y `LEGACY_PUSH` coincide con el texto normalizado, se consulta la rama, y si `isProtectedBranch(currentBranch())`, se devuelve `PROTECTED`. Si no hay push, no se consulta. Función ≤ 40 líneas. Se reutilizan `isProtectedBranch` y `plainWord`, sin duplicar regex.
  - [x] T2.3 `push_explicito_no_consulta_la_rama` (orden analizable) no se modifica.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `push_no_analizable_implicito_en_main_bloqueado` | Para cada rama de `["main", "master", "", null]`: `bash -c "bash -c \"git push\""`, `bash -c "bash -c \"git pu''sh -u origin HEAD\""` | Negadas; motivo `TO_MAIN` |
  | `push_no_analizable_implicito_en_rama_permitido` | Las mismas 2 órdenes en `FEATURE` | Permitidas |
  | `push_no_analizable_sin_push_no_consulta_la_rama` | `bash -c "git log --grep=\"x\""`, con un `currentBranch` que lanza `new Error("no debe consultarse")` | `allow: true` y no lanza |
  | `push_no_analizable_en_main_falso_positivo_aceptado` | `bash -c "bash -c \"git push origin feat/x\""` con la rama `main` | Negada; motivo `TO_MAIN` (coste aceptado, decisión 2) |

### T3 — Aserto preciso y campo sin uso tras T6 del plan 021 (developer) · issue #246
- **Ficheros/módulos:** `scripts/lib/push-guard.test.mjs`, `scripts/lib/shell-heredoc.mjs`
- **Depende de:** T1 (y T2 si se hace): mismo fichero de tests, sin diffs mezclados
- **Cubre:** CA7
- **Commit:** `refactor(hooks): campo sin uso y aserto débil en heredoc tras cd`, con `Closes #246` en el cuerpo
- **Subtareas:**
  - [x] T3.1 En `push_heredoc_tras_cd_a_interprete_negado`, sustituir `/./` por `TO_MAIN`. Comprobar que el test sigue en verde, y comprobar por mutación que falla si el motivo esperado fuera `FORCE` (no se deja así: solo se verifica que el aserto discrimina).
  - [x] T3.2 Decisión 3: `splitChainedPrefix` → función que devuelve solo el consumidor (`string | null`), con un nombre acorde. Actualizar su comentario y el de cabecera del módulo si dejan de describirla, y su único llamador. Sin cambios de comportamiento.
- **Tests unitarios:** refactor equivalente; ningún test nuevo.
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `push_heredoc_tras_cd_a_interprete_negado` (modificado) | Las 2 sondas actuales | Las 2 negadas con `TO_MAIN` |
  | `heredoc_tras_cd_y_and_se_despoja`, `heredoc_tras_cd_sin_linea_siguiente`, `heredoc_tras_varios_and_y_gh_stdin`, `heredoc_prefijo_encadenado_no_datos_intacto`, `heredoc_no_datos_intacto`, `heredoc_cabecera_sospechosa_intacta` (existentes, `shell-heredoc.test.mjs`) | — | Sin cambios, en verde |
  | `politica_heredoc_tras_cd_sigue_viendo_el_prefijo`, `politica_heredoc_tras_cd_con_datos_permitido` (existentes) | — | Sin cambios, en verde |

### T4 — Limitación de R5 completa (developer) · issue #247
- **Ficheros/módulos:** `docs/GOVERNANCE.md`
- **Depende de:** T1, T2 (el texto depende de si T2 se hizo)
- **Cubre:** CA8
- **Commit:** `docs(governance): completa la limitación de R5`, con `Closes #247` en el cuerpo
- **Subtareas:**
  - [x] T4.1 Decisión 4: en la línea "Limitación" de R5, el paréntesis pasa a `(`git config alias.p push`, `-c include.path=…`, `GIT_CONFIG_GLOBAL`, `HOME`/`XDG_CONFIG_HOME`, `remote.<x>.push`, `push.default` o el upstream ya configurado)`. El resto de la línea no cambia.
  - [x] T4.2 (no aplica: T2 se hizo) Solo si T2 **no** se hizo: añadir a la misma línea que, en una orden que el analizador no puede leer, el push implícito (sin rama de destino) se juzga con la regla textual y no consulta la rama actual.
- **Tests unitarios:** ninguno (documentación). Verificación: `Grep` de `XDG_CONFIG_HOME` y `upstream` en `docs/GOVERNANCE.md` encuentra la línea de R5, y el gate está en verde.

### T5 — Versionar las skills Archify (developer + orchestrator) · chore, sin issue
- **Ficheros/módulos:** `.claude/skills/archify/**`, `.claude/skills/archify-pr/**`, `skills-lock.json`. Según las preguntas abiertas 2, 3 y 4, también `Cargo.toml` (raíz), `.gitattributes` (raíz, nuevo) y `.gitignore`. **No** se modifica ningún fichero de terceros.
- **Depende de:** T4 (va al final, por petición del usuario)
- **Cubre:** CA9, CA10
- **Commit:** `chore(skills): versiona las skills Archify y archify-pr`. Sin `Closes`. Excede las ~300 líneas por commit porque es código de terceros copiado tal cual; es una excepción deliberada.
- **Subtareas:**
  - [ ] T5.1 (developer) Antes de tocar nada, guardar en el scratchpad la salida de `git ls-files --others --exclude-standard -- .claude/skills/archify .claude/skills/archify-pr skills-lock.json` (lista esperada) y de `git ls-files --others --ignored --exclude-standard -- .claude/skills/archify .claude/skills/archify-pr` (debe estar vacía; si no lo está, parar e informar: algún `.gitignore` anidado dejaría ficheros fuera). Anotar el número de ficheros.
  - [ ] T5.2 (developer) Finales de línea: anotar `git config core.autocrlf` y ejecutar `git add --dry-run -- .claude/skills/archify .claude/skills/archify-pr skills-lock.json`. Si git avisa de alguna conversión CRLF/LF, aplicar la respuesta a la pregunta abierta 4 (propuesta: `.gitattributes` en la raíz con `/.claude/skills/archify/** -text` y `/.claude/skills/archify-pr/** -text`, para guardar los bytes tal como se instalaron). Si no avisa, no se crea `.gitattributes`.
  - [ ] T5.3 (developer) `Cargo.toml` anidado: ejecutar `cargo metadata --offline --no-deps --format-version 1 --manifest-path .claude/skills/archify/modules/code-analysis/extract/rust/Cargo.toml` y anotar el código de salida y el error. Si falla por el workspace, aplicar la respuesta a la pregunta abierta 3 (propuesta: `exclude` en el `[workspace]` raíz) y repetir hasta que salga con 0. Después, `cargo metadata --offline --no-deps --format-version 1` en la raíz debe seguir listando solo `crates/core` y `src-tauri`.
  - [ ] T5.4 (developer) `.claude/skills/plan-tracker/`: aplicar la respuesta a la pregunta abierta 2 (propuesta: dejarlo sin seguimiento y sin tocar).
  - [ ] T5.5 (developer) `node scripts/quality-gate.mjs` en verde y `node .claude/skills/archify/bin/archify.mjs doctor` con código 0. Anotar las dos salidas en la sesión.
  - [ ] T5.6 (orchestrator, al hacer el commit) Añadir **con rutas explícitas**, nunca con `git add -A` ni `git add .claude/skills/`: `git add -- .claude/skills/archify .claude/skills/archify-pr skills-lock.json` y, si se tocaron, `Cargo.toml`, `.gitattributes` o `.gitignore`. Antes del commit, `git diff --cached --name-only` no debe contener ninguna ruta fuera de esa lista, y `git status --porcelain -- .claude/skills/plan-tracker` debe seguir con `??` (si se aprobó la propuesta de la pregunta 2).
  - [ ] T5.7 (reviewer) Revisar solo la configuración propia (`Cargo.toml`, `.gitattributes`, `.gitignore`) y la lista de ficheros del commit frente a la de T5.1, con `git diff --cached --stat` o `git show --stat`. El código de terceros no se revisa línea a línea. Comprobar que `skills-lock.json` es el instalado, sin editar.
- **Tests unitarios:** ninguno, porque no hay código propio. Las comprobaciones verificables son las de CA9 (listas de ficheros, `doctor`, `cargo metadata`) y el gate (CA10).

## Fuera de alcance

- #236 y #237 (límite aceptado de R11), #248 (en valoración) y el resto de issues abiertas, entre ellas #240, #241 y #242 del plan 021.
- Tratar como opaca toda orden no analizable que mencione git (decisión 1: falsos positivos en el flujo normal).
- Ampliar `parseCommandList` para que admita barras invertidas dentro de comillas dobles, `$` o sustituciones.
- Cambiar las regex de la regla anterior (`LEGACY_*`) o de la reserva (`PUSH`, `FORCE`…), más allá de la normalización de la decisión 1.
- Analizar la sintaxis de PowerShell (el acento grave como escape no se normaliza).
- Modificar el código, la configuración o los `.gitignore`/`.gitattributes` de Archify, actualizar las skills (`npx skills update`) o integrarlas en el flujo del equipo (CLAUDE.md, agentes).
- Versionar `.claude/skills/plan-tracker/` (salvo que la pregunta abierta 2 decida lo contrario, en cuyo caso iría en otro plan).
- Modificar el plan 021, que está cerrado.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| La normalización de la decisión 1 niega órdenes legítimas que antes se permitían | Quitar comillas no añade separadores ni espacios: solo une trozos de una palabra, como hace la shell. `push_no_analizable_legitimo_permitido` y los tests de flujo normal existentes (sin modificar) lo fijan. El coste conocido (`'-f'` como texto) está fijado en `push_powershell_comillas_partidas` |
| Una sonda de #243 llega a `legacyPushVerdict` por otra rama y el test no prueba lo que dice (error `aserto-debil` del plan 021) | T1.1 exige el aserto `parseCommandList(stripDataHeredocs(sonda)) === null` dentro del test, más el rojo de TDD antes del cambio |
| La revisión encuentra variantes nuevas de evasión textual y se repite el patrón de los planes 020 y 021 | La decisión 1 es una regla general (la misma normalización en todo el analizador), no una lista de casos. Las limitaciones de R5 ya están escritas. Una variante que caiga en ellas (órdenes construidas en tiempo de ejecución, entorno heredado…) no es un defecto de este plan. Límite de 5 ciclos por tarea (CLAUDE.md, paso 7) |
| T2 bloquea en `main` un push legítimo a otra rama dentro de una orden no analizable | El equipo no hace push desde `main` (R5 y R10). Fijado en `push_no_analizable_en_main_falso_positivo_aceptado`. T2 solo se hace con el OK del usuario |
| T2 consulta la rama (lanza `git`) en más órdenes | Solo si la orden no es analizable **y** la regla anterior ve un push. `push_no_analizable_sin_push_no_consulta_la_rama` lo fija |
| El refactor de T3 cambia el comportamiento de R11, porque `memory-policy.mjs` también usa `stripDataHeredocs` | Refactor equivalente, verificado con los tests existentes de `shell-heredoc` y de `memory-policy-evasion` sin modificar |
| El commit de T5 mete `plan-tracker` u otros ficheros ajenos (el orchestrator suele usar `git add -A`) | T5.6: rutas explícitas y `git diff --cached --name-only` frente a la lista de T5.1 |
| Un `.gitignore` anidado de Archify deja ficheros fuera del commit y la skill llega rota a otra máquina | T5.1: la lista de ignorados debe estar vacía; T5.5: `doctor` en verde; CA9 compara las listas |
| La conversión de finales de línea cambia los bytes y rompe la verificación de `skills-lock.json` en otra máquina | T5.2 lo detecta antes del commit; pregunta abierta 4 |
| El `Cargo.toml` anidado rompe el análisis Rust de Archify, o un `exclude` mal escrito rompe el workspace | T5.3 verifica con `cargo metadata` (sin red, `--offline`) los dos lados: la skill y el workspace raíz. El gate ejecuta `cargo fmt`, `clippy` y `test` con `--locked` |
| Vendorizar 515 ficheros de terceros en una rama `fix/` mezcla un chore con un bug (R10) | Decisión explícita del usuario (mismo PR). Va en su propio commit `chore(skills)`, el último, y se puede revertir por separado |
| La licencia Apache-2.0 exige conservar avisos | Se versionan `LICENSE`, `LICENSE-MIT`, `NOTICE` y `THIRD_PARTY_NOTICES.md` tal cual, sin editar |

## Preguntas abiertas

> **Resueltas por el usuario el 2026-12-10:** se aceptan las cinco propuestas. 1: sí, se incluye T2 (T1 lleva `Refs #243` y T2 `Closes #243`). 2: (a) `plan-tracker` se deja sin seguimiento y sin tocar; los commits añaden rutas explícitas. 3: sí al `exclude` si `cargo metadata` confirma el choque. 4: sí al `.gitattributes` con `-text` si hay conversiones. 5: el cierre del plan va después de T5.

1. **T2: push implícito en `main` dentro de una orden no analizable.** Hoy `bash -c "bash -c \"git push\""` estando en `main` se permite, porque la regla anterior no consulta la rama. No es exactamente la sonda de #243, pero es el mismo hueco (orden no analizable → regla anterior). ¿Se incluye T2, aceptando que en `main` se niegue cualquier orden no analizable con `git … push`, aunque apunte a otra rama? Propuesta: sí. Si no, T2 no se hace y T4.2 documenta el caso en R5.
2. **`.claude/skills/plan-tracker/`** está sin seguimiento junto a Archify, pero no forma parte del encargo. ¿Qué se hace con ella? Opciones: (a) dejarla sin seguimiento y sin tocar; (b) añadirla a `.gitignore`; (c) versionarla en otro plan. Propuesta: (a) en este plan. Si es local, (b) en un plan aparte. Aviso para el orchestrator: con `git add -A` entraría en cualquier commit de esta rama.
3. **`Cargo.toml` anidado de Archify.** Si `cargo metadata` en T5.3 confirma el error de workspace, ¿se añade `exclude = [".claude/skills/archify/modules/code-analysis/extract/rust"]` al `[workspace]` raíz? Es configuración propia, no código de terceros, y no cambia `Cargo.lock`. Propuesta: sí, en el commit de T5. Si no se acepta, el análisis Rust de Archify no funcionará en este repo y se documenta en el plan.
4. **Finales de línea.** Si T5.2 detecta conversiones CRLF/LF, ¿se añade un `.gitattributes` en la raíz con `-text` para las dos skills, para guardar los bytes tal como se instalaron? (El `.gitattributes` propio de `modules/code-analysis/` seguiría mandando en su subárbol). Propuesta: sí.
5. **Cierre del plan.** El usuario pidió que T5 vaya al final y en su propio commit. Como en el plan 021, el commit de cierre (`docs(plans): cierre del plan 022`, que marca las tareas y `Estado: hecho`) iría **después** del de T5. ¿Es aceptable, o prefiere que el cierre vaya antes y que T5 sea literalmente el último commit del PR? En ese caso, T5 tendría que hacerse con la memoria del plan ya cerrada. Propuesta: cierre después de T5.
