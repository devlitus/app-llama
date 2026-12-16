# 042 — Un git worktree por rama de plan

- **Tipo:** chore
- **Estado:** hecho (aprobado por el usuario el 2026-12-16 con las opciones por defecto de P1–P5; reabierto el 2026-12-16 para T9, CI de windows-latest en rojo en el PR #325)
- **Rama:** chore/042-worktrees-por-rama
- **Fase del roadmap:** proceso del equipo, posterior al MVP ([docs/MVP.md](../MVP.md)). No toca la app.

## Objetivo

Que cada plan se desarrolle en su propio git worktree (`.claude/worktrees/NNN-slug`, rama `tipo/NNN-slug`) en lugar de cambiar de rama en `W:\app-llama`. Así el checkout principal se queda siempre en `main` y limpio, se puede volver a un plan abierto sin `stash` ni cambios de rama, y los hooks de governance siguen aplicándose igual.

## Contexto

### Qué asume hoy una única copia de trabajo

| Pieza | Hoy | Problema en un worktree |
|---|---|---|
| `CLAUDE.md` paso 4 | `git switch main && git pull && git switch -c feat/NNN-slug` | Cambia la rama del checkout principal |
| `.claude/hooks/lib.mjs:7` | `PROJECT_DIR = CLAUDE_PROJECT_DIR ?? cwd`; `git()` se ejecuta en `PROJECT_DIR` | Claude Code **no** mueve `CLAUDE_PROJECT_DIR` al entrar en un worktree (ver «Claude Code y worktrees»), así que los hooks miran el checkout principal |
| `guard-shell.mjs:47-56` | La rama y `docs/plans/` se leen en `PROJECT_DIR` | Un commit en el worktree se evalúa con la rama del principal (`main`) y se bloquea. No es un hueco, porque falla cerrado, pero impide trabajar |
| `stop-gate.mjs:10-23` | `git status` y el gate se ejecutan en `PROJECT_DIR` | No ve los cambios del worktree: el turno termina con el gate en rojo sin bloquearse. **Es un hueco de R1** |
| `memory-gate.mjs:11,21` | `root` y `branch` salen de `PROJECT_DIR` | En `SubagentStop`, `planOfBranch("main")` es `null` y deja pasar: un developer o un reviewer terminan sin sesión ni `flush`. **Es un hueco de R11** |
| `protect-files.mjs:27` → `memory-path.mjs:15-23` | Una ruta es memoria si, relativa a `root`, empieza por `docs/memory` | Un `Write` en `W:/app-llama/.claude/worktrees/042-x/docs/memory/short/a.md` con `root` = principal da `rel` = `.claude/worktrees/…`: **se permite. Hueco de R11** |
| `memory-cli-form.mjs:4` | Forma exacta `^node scripts/memory.mjs …`, sin `cd` | Obliga a que el `cwd` del agente sea ya el worktree |
| Scripts (`quality-gate`, `memory`, `check-bundle`…) | `ROOT` sale de `import.meta.url` | Funcionan bien en un worktree si se invocan con la ruta relativa desde su `cwd` |
| `.githooks/pre-commit` y `commit-msg` | `$(git rev-parse --show-toplevel)/…` | Funcionan. `core.hooksPath = .githooks` vive en la config común y, al ser relativo, git lo resuelve desde la raíz del árbol de trabajo donde corre el hook ([githooks](https://git-scm.com/docs/githooks)). Se verifica en T1 |
| `.gitignore` | No ignora `.claude/worktrees/` | El principal vería los worktrees como ficheros sin seguimiento |
| `.claude/settings.local.json` | Está ignorado. Permite `gh run/pr/issue` y `git fetch` | No existe en un worktree nuevo, así que habría más avisos de permisos |
| `target/` y `ui/node_modules` | Ignorados | Vacíos en cada worktree nuevo: el primer gate compila todo desde cero y `npm --prefix ui run build` falla sin `npm ci` |

`quality-gate.mjs` solo recorre `crates`, `src-tauri/src`, `ui/src`, `scripts` y `docs/memory` (líneas 14 y 17), así que no entra en `.claude/worktrees/`. El `[workspace]` de cada worktree detiene la búsqueda de cargo hacia arriba, de modo que no hay mezcla con el `Cargo.toml` del principal. `rg`, y con él Grep, respetan `.gitignore`.

### Claude Code y worktrees (verificado el 2026-12-16)

Fuentes: [Worktrees](https://code.claude.com/docs/en/worktrees.md) y [Tools reference › EnterWorktree](https://code.claude.com/docs/en/tools-reference.md).

- **K1.** `EnterWorktree` con `path` entra en un worktree existente del repositorio. Si el `path` está bajo `.claude/worktrees/`, **no pide aprobación**; fuera de esa carpeta la pide siempre, sin que una regla de permisos lo evite. Desde dentro de un worktree solo se puede saltar a otro que esté bajo `.claude/worktrees/`.
- **K2.** Al entrar, `${CLAUDE_PROJECT_DIR}` **sigue apuntando al directorio inicial**. El campo `cwd` del JSON de entrada del hook pasa a ser el worktree y cambia con cada `cd`. Los hooks se siguen ejecutando desde el checkout principal, que está en `main`.
- **K3.** La sesión queda «aislada»: Claude Code bloquea los `Edit`/`Write` sobre el checkout principal y las órdenes de Bash cuyo `cwd` o redirección de git (`-C`, `cd`, `GIT_DIR`) apunte a él. Esto se extiende a **todos los subagentes que lance la sesión**.
- **K4.** El barrido periódico de Claude Code borra los worktrees que creó él mismo, pero **nunca quita un `git worktree lock` puesto a mano**.
- **K5.** `.worktreeinclude` solo se aplica a los worktrees que crea Claude Code, no a los de `git worktree add`.
- **K6.** El `--worktree`/`EnterWorktree` sin `path` crea ramas `worktree-<nombre>`, que no cumplen R10. Por eso se crean a mano con `git worktree add` y se entra con `path`.

### Decisiones

- **D1 — Ubicación:** `W:\app-llama\.claude\worktrees\NNN-slug`, ignorada en `.gitignore`. Va dentro del repo y no en una carpeta hermana por K1: sin aviso en cada entrada y con salto directo entre planes. La carpeta se llama `NNN-slug` y la rama `tipo/NNN-slug`.
- **D2 — Script único:** `node scripts/worktree.mjs create <tipo>/<NNN-slug>` y `node scripts/worktree.mjs remove <NNN-slug>`. Así es una regla automatizada y no la buena voluntad del orchestrator (GOVERNANCE §intro).
- **D3 — El plan nace en el principal y se mueve:** el planner sigue escribiendo `docs/plans/NNN-slug.md` en el principal, sin versionar, antes de la aprobación. `create` lo **mueve** al worktree: lo copia y lo borra del principal. Si el plan ya está en `origin/main`, no mueve nada.
- **D4 — Hooks por `cwd`:** `lib.mjs` expone `workDir(input)`, que es el `git rev-parse --show-toplevel` del `input.cwd` y, si no se puede resolver, `PROJECT_DIR`. La rama, el plan, `git status`, el gate y la memoria se leen en `workDir`. Por K2, el código de los hooks es el de `main`: un cambio de hooks solo tiene efecto al fusionarse.
- **D5 — `target/` por worktree** (lo que hace cargo por defecto). Ver P2 para la alternativa compartida.
- **D6 — `ui/node_modules` con `npm ci`** dentro de `create`. Se descarta enlazar el `node_modules` del principal porque el `package-lock.json` de la rama puede ser distinto.
- **D7 — Memoria R11:** `docs/memory/short/` es por worktree (está ignorado). `memory.mjs`, invocado desde el `cwd` del worktree, escribe y vuelca allí, y `medium/` viaja en la rama como hasta ahora. `remove` se niega a borrar un worktree que tenga sesiones cortas pendientes, porque `git worktree remove` borra los ficheros ignorados sin avisar.
- **D8 — Este plan se desarrolla en modo clásico** (`git switch -c` en el principal): los hooks actuales no soportan worktrees. Como el principal está en `chore/042-…`, T1 y T7 se validan con los hooks nuevos.

### Cuándo NO se usa un worktree («siempre que sea posible»)

1. Peticiones de tipo `pregunta`, o cualquier turno sin cambios en ficheros versionados.
2. Redactar el plan antes de la aprobación (D3).
3. Operaciones del principal: `git pull`, `create`/`remove`, consultas `gh`, merges vistos desde `main`.
4. **Reserva:** si `EnterWorktree` no está disponible (`permissions.blockWritesOutsideWorkingDirectories`) o `create` falla por un motivo que no se resuelve en el momento (disco, bloqueo de ficheros en Windows), se usa el modo clásico `git switch -c` y se avisa al usuario. Los hooks siguen funcionando porque `workDir` es el principal.
5. El propio plan 042 (D8).

## Criterios de aceptación

- **CA1** — Dado un repo con un worktree enlazado en la rama `chore/001-x` y con `docs/plans/001-x.md` en el worktree, cuando `guard-shell` recibe `git commit -m "chore: x"` con `cwd` = worktree y `CLAUDE_PROJECT_DIR` = principal (en `main`), entonces sale con 0. Con el plan solo en el principal sale con 2 y el mensaje contiene `R10`.
- **CA2** — Dado un cambio sin commit en `ui/` del worktree, con el principal limpio y un gate de prueba que sale con 1, cuando se ejecuta `stop-gate` con `cwd` = worktree, entonces sale con 2. Con el worktree limpio sale con 0.
- **CA3** — Dado un developer sin sesión en un worktree de la rama `chore/001-x`, con el principal en `main`, cuando se ejecuta `memory-gate` (`SubagentStop`) con `cwd` = worktree, entonces sale con 2 y pide la sesión.
- **CA4** — Dado `CLAUDE_PROJECT_DIR` = principal, cuando `protect-files` recibe un `Write` a `<principal>/.claude/worktrees/042-x/docs/memory/short/a.md`, sea cual sea el `cwd`, o un `Write` a `<principal>/docs/memory/x.md` con `cwd` = worktree, entonces sale con 2 y el mensaje contiene `R11`. Un `Write` a `<principal>/.claude/worktrees/042-x/docs/plans/a.md` sale con 0.
- **CA5** — Dados un origin local (bare) con `main` un commit por delante del `main` local y `docs/plans/042-x.md` sin versionar en el principal, cuando se ejecuta `create chore/042-x`, entonces existe `.claude/worktrees/042-x`, su `HEAD` es `origin/main` y su rama es `chore/042-x`. El plan está en el worktree y ya no en el principal, el worktree aparece como `locked` en `git worktree list --porcelain`, `settings.local.json` se ha copiado si existía y el instalador de dependencias se ha llamado una vez con `<wt>/ui`.
- **CA6** — Dado un nombre inválido (`feature/42-x`) o un plan que no está ni en el principal ni en `origin/main`, cuando se ejecuta `create`, entonces sale con un código distinto de 0, el mensaje dice el motivo y no se crea ni rama ni worktree.
- **CA7** — Dada una rama `chore/042-x` que ya existe sin worktree, o un worktree que ya existe, cuando se ejecuta `create chore/042-x`, entonces el worktree queda en la punta de esa rama sin crear otra rama, o se devuelve la ruta existente, en los dos casos con código 0.
- **CA8** — Dado un worktree cuya rama ya está en `origin/main` (merge commit), sin cambios y sin ficheros en `docs/memory/short/`, cuando se ejecuta `remove 042-x`, entonces el directorio desaparece, la rama local se borra y `git worktree list` ya no lo muestra. Si la rama no está fusionada, hay cambios sin commit o quedan sesiones cortas, sale con un código distinto de 0 y no borra nada.
- **CA9** — Dado el repo tras el plan, cuando se busca en `CLAUDE.md` y en `docs/GOVERNANCE.md`, entonces el paso 4 y R10 describen `node scripts/worktree.mjs create`, `EnterWorktree` con `path`, la limpieza con `remove`, los casos sin worktree y el traspaso con la ruta del worktree. `rg "git switch -c" CLAUDE.md` solo aparece en la reserva. `.gitignore` contiene `.claude/worktrees/`.
- **CA10** — Comprobación manual en T1 (antes del código) y en T7 (al final): en una sesión que ha hecho `EnterWorktree` a `.claude/worktrees/<x>`, un subagente lanzado desde ella informa de `git rev-parse --show-toplevel` = worktree. Un `git commit` en el worktree ejecuta el `pre-commit` del worktree, que se ve porque el gate imprime rutas del worktree, y el `node --test` del gate pasa. El resultado se anota en el plan.
- **CA11** — `node scripts/quality-gate.mjs` en verde.
- **CA12** — Dado un repo temporal cuya raíz se pasa en su forma corta 8.3 de Windows (`…\RUNNER~1\…` o equivalente) mientras git devuelve la forma larga, cuando se ejecutan `create` dos veces, `remove` de una rama fusionada, `mainRoot` desde el worktree y `workDir` con `cwd` = `<wt>/ui` en forma corta, entonces `create` reconoce el worktree existente (exit 0, misma ruta), `remove` lo elimina, `mainRoot` y `workDir` devuelven la forma larga canónica, y `protect-files` bloquea con `R11` un `Write` a la memoria escrito en una forma mientras la raíz está en la otra. Si el volumen no tiene nombres 8.3, estos tests se saltan con `t.skip` y un motivo explícito.
- **CA13** — Dado el PR #325 con T9, cuando termina la CI, entonces el job de windows-latest está en verde, con 0 tests fallidos en `scripts/hooks-worktree.test.mjs` y `scripts/worktree.test.mjs`.

## Tareas

### T1 — Comprobación previa de Claude Code y git (orchestrator, sin código)
- **Ficheros/módulos:** este plan (sección «Resultados de T1»)
- **Depende de:** —
- **Cubre:** CA10 (primera parte)
- **Subtareas:**
  - [x] T1.1 `git worktree add --detach .claude/worktrees/prueba-042 origin/main` y `EnterWorktree` con ese `path`: comprobar que no pide aprobación.
  - [x] T1.2 Lanzar un subagente genérico (no developer ni reviewer, para no activar R11) que ejecute `git rev-parse --show-toplevel` y `git config --get core.hooksPath`. Esperado: la ruta del worktree y `.githooks`.
  - [x] T1.3 Comprobar que un `Write` al principal desde la sesión aislada se rechaza (K3).
  - [x] T1.4 `ExitWorktree` conservando el worktree, y luego `git worktree remove .claude/worktrees/prueba-042`.
  - [x] T1.5 Si T1.2 falla (el subagente no hereda el `cwd`), se para el plan y se replantea P4 antes de T2.
- **Tests unitarios:** no aplica (comprobación manual; resultado anotado).

### T2 — Hooks resueltos por el `cwd` del input
- **Ficheros/módulos:** `.claude/hooks/lib.mjs`, `guard-shell.mjs`, `stop-gate.mjs`, `memory-gate.mjs`, `scripts/hooks-worktree.test.mjs` (nuevo), con ayudantes de repo temporal con worktree enlazado y `GIT_CEILING_DIRECTORIES`
- **Depende de:** T1
- **Cubre:** CA1, CA2, CA3
- **Subtareas:**
  - [x] T2.1 `workDir(input)` y `gitIn(dir, args)` en `lib.mjs`. `git()` sigue existiendo para los usos que deben mirar el principal.
  - [x] T2.2 `guard-shell`: la rama, `planFor` y `core.hooksPath` en `workDir`. `currentBranch` de `pushVerdict` también.
  - [x] T2.3 `stop-gate`: `git status` y `quality-gate.mjs` de `workDir`, con `cwd: workDir`.
  - [x] T2.4 `memory-gate`: `root` y `branch` desde `workDir` en Start y en Stop.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `work_dir_usa_toplevel_del_cwd` | `cwd` = `<wt>/ui` | `<wt>` |
  | `work_dir_sin_cwd_usa_project_dir` | input sin `cwd` | `CLAUDE_PROJECT_DIR` |
  | `work_dir_cwd_fuera_de_repo_usa_project_dir` | `cwd` = directorio temporal sin git | `CLAUDE_PROJECT_DIR` |
  | `guard_commit_en_worktree_con_plan_permitido` | CA1, plan en el wt | exit 0 |
  | `guard_commit_en_worktree_sin_plan_bloqueado` | CA1, plan solo en el principal | exit 2, `R10` |
  | `guard_commit_cwd_principal_en_main_bloqueado` | `cwd` = principal en `main` | exit 2, `no se hacen commits en 'main'` |
  | `guard_push_implicito_usa_rama_del_worktree` | `git push origin` (sin refspec); a) principal en `main`, wt en `chore/001-x`, `cwd` = wt; b) principal en `chore/001-x`, wt en `main`, `cwd` = wt | a) exit 0; b) exit 2 |
  | `stop_gate_cambio_en_worktree_gate_rojo` | CA2 con un stub `scripts/quality-gate.mjs` que hace `process.exit(1)` | exit 2 |
  | `stop_gate_worktree_limpio_sale_0` | wt limpio, principal con un cambio en `ui/` | exit 0 |
  | `memory_gate_stop_developer_sin_sesion_en_worktree` | CA3 | exit 2, mensaje de sesión |
  | `memory_gate_stop_principal_en_main_pasa` | `cwd` = principal en `main` | exit 0 |

### T3 — La memoria de los worktrees anidados también está protegida
- **Ficheros/módulos:** `scripts/lib/memory-path.mjs`, `.claude/hooks/protect-files.mjs`, `scripts/lib/memory-path.test.mjs` (nuevo), `scripts/hooks-regression.test.mjs`
- **Depende de:** T2
- **Cubre:** CA4
- **Subtareas:**
  - [x] T3.1 `isMemoryPath(root, path)` también es `true` si la ruta relativa cumple `^\.claude/worktrees/[^/]+/docs/memory(/|$)`, con la misma canonicalización que ya existe (barras, mayúsculas, puntos finales).
  - [x] T3.2 `protect-files` comprueba con `workDir(input)` y con `PROJECT_DIR`: si alguno dice que es memoria, se bloquea.
  - [x] T3.3 Issue #316: `scripts/hooks-regression.test.mjs` limpia del entorno las variables `GIT_*` de repositorio (como `cleanEnv` de `hooks-worktree.test.mjs`), para que `hook_push_implicito_sin_repo` pase con un `GIT_DIR` heredado (commit desde un worktree) y ningún test pueda tocar el repo real.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `memoria_de_worktree_anidado_es_memoria` | root `W:/r`, `W:/r/.claude/worktrees/042-x/docs/memory/short/a.md` | `true` |
  | `memoria_de_worktree_con_barras_invertidas_y_mayusculas` | `W:\R\.Claude\Worktrees\042-x\Docs\Memory.\a.md` | `true` |
  | `carpeta_worktree_docs_memory_exacta` | `…/.claude/worktrees/042-x/docs/memory` | `true` |
  | `plan_de_worktree_no_es_memoria` | `…/.claude/worktrees/042-x/docs/plans/a.md` | `false` |
  | `memoria_bajo_subcarpeta_de_worktree_no_cuenta` | `…/.claude/worktrees/042-x/sub/docs/memory/a.md` | `false` |
  | `hook_write_memoria_de_worktree_desde_principal_bloqueado` | CA4, primer caso | exit 2, `R11` |
  | `hook_write_memoria_principal_desde_worktree_bloqueado` | CA4, segundo caso | exit 2, `R11` |
  | `hook_write_plan_de_worktree_permitido` | CA4, tercer caso | exit 0 |

### T4 — `worktree.mjs create`
- **Ficheros/módulos:** `scripts/worktree.mjs` (CLI fino), `scripts/lib/worktree-create.mjs`, `scripts/lib/worktree-names.mjs`, `scripts/worktree.test.mjs` (repos temporales con un origin bare local; sin red)
- **Depende de:** T2
- **Cubre:** CA5, CA6, CA7
- **Subtareas:**
  - [x] T4.1 `parseBranch("chore/042-x")` → `{ type, slug, dir: ".claude/worktrees/042-x" }`, con la misma regex que `guard-shell` (se exporta desde un único sitio).
  - [x] T4.2 Pasos: `git fetch origin main` → comprobar el plan (sin versionar en el principal o presente en `origin/main`) → `git worktree add -b <rama> <dir> origin/main` (o sin `-b` si la rama ya existe; si el worktree existe, devuelve la ruta) → mover el plan → copiar `.claude/settings.local.json` si existe → `git worktree lock --reason "plan NNN-slug"` → `installDeps(<wt>/ui)`.
  - [x] T4.3 Las dependencias externas entran por parámetro (`installDeps`, `fetch`): la CLI usa `npm ci` y `git fetch`, y los tests usan dobles y un origin local.
  - [x] T4.4 Imprime la ruta absoluta del worktree en la última línea (la usa el orchestrator para `EnterWorktree`).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `parse_branch_valida` | `feat/007-biblioteca-gguf` | `{type:"feat", slug:"007-biblioteca-gguf", dir:".claude/worktrees/007-biblioteca-gguf"}` |
  | `parse_branch_rechaza_tipo_y_numero` | `feature/42-x`, `chore/42-x`, `chore/042-X`, `chore/042-` | error que nombra la forma `feat\|fix\|chore/NNN-slug` |
  | `crea_desde_origin_main` | CA5 | `HEAD` del wt = `origin/main` ≠ `main` local; rama `chore/042-x` |
  | `mueve_el_plan_al_worktree` | CA5 | plan en el wt y no en el principal, con el contenido intacto |
  | `plan_ya_en_origin_main_no_mueve_nada` | plan versionado en `origin/main` | exit 0, el principal sin cambios |
  | `sin_plan_falla_sin_efectos` | CA6, sin plan | error `R10`; `git branch --list chore/042-x` vacío; no existe el dir |
  | `nombre_invalido_falla_sin_efectos` | CA6, `feature/42-x` | error y ningún `git` ejecutado (doble de `fetch` sin llamar) |
  | `reabre_rama_existente` | CA7, rama con 1 commit propio | wt en la punta de la rama; ninguna rama nueva |
  | `worktree_existente_devuelve_ruta` | CA7, `create` dos veces | segunda llamada exit 0, misma ruta, `installDeps` llamado una sola vez en total |
  | `copia_settings_local_si_existe` | con y sin `.claude/settings.local.json` | copiado idéntico / sin error |
  | `deja_el_worktree_bloqueado` | CA5 | `git worktree list --porcelain` contiene `locked plan 042-x` |
  | `fallo_de_installdeps_conserva_worktree_y_avisa` | `installDeps` lanza | exit ≠ 0, mensaje con la orden a repetir (`npm --prefix ui ci`), wt conservado |

### T5 — `worktree.mjs remove`
- **Ficheros/módulos:** `scripts/lib/worktree-remove.mjs`, `scripts/worktree.mjs`, `scripts/worktree.test.mjs`
- **Depende de:** T4
- **Cubre:** CA8
- **Subtareas:**
  - [x] T5.1 Comprobaciones previas, todas antes de borrar: el worktree existe; `git -C <wt> status --porcelain` vacío; `<wt>/docs/memory/short/` sin `.md`; `git merge-base --is-ancestor <rama> origin/main` (tras `fetch`).
  - [x] T5.2 `git worktree unlock` → `git worktree remove <dir>` → `git branch -d <rama>` → `git worktree prune`. *Desviación aprobada en la revisión:* el `unlock` solo se hace si el worktree está bloqueado (#321), y la rama se borra con `git update-ref -d refs/heads/<rama> <sha>` usando el SHA comprobado con `merge-base` (falla si la rama avanzó), más `config --remove-section branch.<rama>`. `branch -d` compara con el `main` local, que puede ir por detrás de `origin/main`.
  - [x] T5.3 Si el principal tiene el `cwd` dentro del worktree (sesión sin `ExitWorktree`), se niega con el mensaje «ejecuta ExitWorktree primero».
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `elimina_worktree_y_rama_fusionada` | CA8, rama fusionada con merge commit en el origin local | dir ausente, rama ausente, no listado |
  | `rama_sin_fusionar_no_borra_nada` | commit propio no fusionado | exit ≠ 0, dir y rama intactos |
  | `cambios_sin_commit_no_borra_nada` | fichero modificado en el wt | exit ≠ 0, intacto |
  | `memoria_corta_pendiente_no_borra_nada` | `<wt>/docs/memory/short/s.md` | exit ≠ 0, mensaje `R11`, intacto |
  | `worktree_inexistente_falla` | `remove 099-nada` | exit ≠ 0, mensaje con `git worktree list` |
  | `cwd_dentro_del_worktree_falla` | `cwd` = `<wt>` | exit ≠ 0, `ExitWorktree` |

### T6 — Flujo, governance y configuración
- **Ficheros/módulos:** `CLAUDE.md` (pasos 4, 5, 9 y «Traspaso entre agentes»), `docs/GOVERNANCE.md` (tabla §1 y R10), `.claude/agents/developer.md` y `reviewer.md` (una línea: se trabaja en el `cwd` heredado, que es el worktree del plan, sin `cd` al principal), `.claude/settings.json` (`allow`: `Bash(node scripts/worktree.mjs:*)`, `Bash(git worktree list:*)`), `.gitignore` (`.claude/worktrees/`), `docs/worktrees.md` (nuevo, corto: costes y recuperación)
- **Depende de:** T4, T5
- **Cubre:** CA9
- **Subtareas:**
  - [x] T6.1 Paso 4 nuevo: desde el principal en `main`, `git pull --ff-only` y `node scripts/worktree.mjs create tipo/NNN-slug`, luego `EnterWorktree` con la ruta impresa. Para volver a un plan abierto: `git worktree list` y `EnterWorktree` con la ruta, o `create` si el worktree se borró y la rama existe. Incluye los casos sin worktree y la reserva clásica.
  - [x] T6.2 Paso 9: tras el merge del PR, `ExitWorktree` (conservar), `git pull --ff-only` y `node scripts/worktree.mjs remove NNN-slug`.
  - [x] T6.3 Traspaso: cada encargo incluye además «worktree: `<ruta absoluta>`». El rango del diff para el reviewer no cambia.
  - [x] T6.4 R10: añadir «La rama vive en su worktree `.claude/worktrees/NNN-slug` (`scripts/worktree.mjs`). Los hooks resuelven rama, plan y memoria desde el `cwd` de la herramienta». Tabla §1: los hooks leen el `cwd` de la herramienta.
  - [x] T6.5 `docs/worktrees.md`: el coste de `target/` y `node_modules` (D5, D6), los riesgos de Windows y qué hacer si `remove` falla por un fichero bloqueado. Incluye la limitación de D4 vista en la revisión de T2: `guard-shell` lee la rama en el `cwd` del input, no en el destino de un `git -C <otro>` o `cd <otro> && git commit`; lo cubre K3 y el `pre-commit` sigue ejecutando el gate.
- **Tests unitarios:** no aplica (documentación). Comprobación: CA9 con `rg`.

### T7 — Validación de extremo a extremo (orchestrator)
- **Ficheros/módulos:** este plan (sección «Resultados de T7»)
- **Depende de:** T6
- **Cubre:** CA10, CA11
- **Subtareas:**
  - [x] T7.1 Con el principal en `chore/042-…` (hooks nuevos), crear un plan desechable `docs/plans/999-prueba-worktree.md` sin versionar, ejecutar `create chore/999-prueba-worktree` y hacer `EnterWorktree`.
  - [x] T7.2 En el worktree: un commit vacío de prueba (`git commit --allow-empty -m "chore: prueba"`) pasa por `guard-shell` y por el `pre-commit` del worktree. Lanzar un developer con una tarea nula y comprobar que su `SubagentStop` exige la sesión, y que la sesión queda en `<wt>/docs/memory/short/`.
  - [x] T7.3 `ExitWorktree`. Comprobar que `remove 999-prueba-worktree` se niega (rama sin fusionar y memoria corta pendiente). Limpiar a mano con `git worktree unlock`, `git worktree remove --force` y `git branch -D`, y anotar el resultado.
- **Tests unitarios:** no aplica (manual).

## Resultados de T1 (2026-12-16)

- **T1.1** — Correcto: `EnterWorktree` con `path` = `.claude/worktrees/prueba-042` entró sin pedir aprobación.
- **T1.2** — Correcto: el subagente heredó el `cwd`. `pwd` = `/w/app-llama/.claude/worktrees/prueba-042` y `git rev-parse --show-toplevel` = `W:/app-llama/.claude/worktrees/prueba-042`. La forma sin `--get` (`git config core.hooksPath`) la bloquea `guard-shell.mjs:23` porque la toma por un cambio, así que el comando de T1.2 se corrigió a `--get`. El valor leído en `.git/config` (común a todos los worktrees) es `.githooks`.
- **T1.3** — Correcto: un `Edit` al plan del principal desde la sesión aislada se rechazó («This session is isolated in the worktree … Edit the worktree copy»).
- **T1.4** — Correcto: `ExitWorktree` (keep) y `git worktree remove` sin incidencias.
- **T1.5** — No aplica: el `cwd` se hereda, así que P4 no se replantea y se sigue con T2.

### T8 — El gate no hereda las variables `GIT_*` de los git hooks (hallazgo de T7)
- **Ficheros/módulos:** `scripts/quality-gate.mjs`, `scripts/lib/git-env.mjs`, `scripts/memory.test.mjs` y cualquier otro test que lance git sin `cleanEnv`, `docs/worktrees.md`
- **Depende de:** T7 (primera pasada)
- **Cubre:** CA10, CA11
- **Subtareas:**
  - [x] T8.1 `quality-gate.mjs` lanza todos sus pasos con un entorno sin las variables `GIT_*` de repositorio (`cleanEnv`). Dentro del `pre-commit` de un worktree, git exporta `GIT_DIR` y `GIT_INDEX_FILE`, y cualquier test que lance git sin limpiar el entorno actúa sobre el repo real.
  - [x] T8.2 Defensa en profundidad: `makeRealRepo` de `memory.test.mjs` y cualquier otro test que lance git (o `memory.mjs`) usan `cleanEnv`.
  - [x] T8.3 Test de regresión: con `GIT_DIR`/`GIT_INDEX_FILE` de un repo **temporal** en el entorno, el gate (o el paso de tests) no cambia el HEAD ni `core.bare` de ese repo.
  - [x] T8.4 `docs/worktrees.md`: aviso de que un worktree de una rama anterior a este plan lleva los tests antiguos, que pueden corromper la config común en su primer commit; se recomienda partir de `origin/main` actualizado.
  - [x] T8.5 `scripts/worktree.mjs`: `npm ci` se lanza sin `shell: true` con argumentos (aviso `DEP0190` de Node), de forma que funcione en Windows (`npm.cmd`).
- **Tests unitarios:** los de T8.3.

### T9 — Rutas cortas 8.3 de Windows: normalizar antes de comparar (CI del PR #325)
- **Contexto:** en windows-latest, `os.tmpdir()`/`mkdtemp` devuelven `C:\Users\RUNNER~1\…` y git (`rev-parse --show-toplevel`, `--git-common-dir`, `worktree list --porcelain`) devuelve `C:\Users\runneradmin\…`. Fallan 19 tests, y el fallo también es de producción: un usuario con el perfil o `TEMP` en forma corta ve «… existe pero no es un worktree registrado de git». `realpathSync` (la versión JS que usan hoy los tests) **no** expande 8.3; `realpathSync.native` sí.
- **Ficheros/módulos** (puntos localizados con Grep):
  - `scripts/lib/real-path.mjs` (nuevo): `realPath(path)` y `samePath(a, b, { platform })`.
  - `scripts/lib/worktree-git.mjs`: `samePath` (l. 45, hoy `resolve` + `toLowerCase`) pasa a reexportar el de `real-path.mjs`; `mainRoot` (l. 21-23) devuelve `realPath`; `findRegistered` (l. 47-50) compara con el `samePath` nuevo.
  - `scripts/lib/worktree-create.mjs`: `createWorktree` (l. 92-95) normaliza `root` al entrar; `checkExisting` (l. 62-64) e `isLiveWorktree` (l. 79-83) dependen de `findRegistered`/`samePath`.
  - `scripts/lib/worktree-remove.mjs`: `isInside` (l. 8-11, hoy `relative` sobre minúsculas sin normalizar), `requireRegistered` (l. 13-19) y `removeWorktree` (l. 90-91: `root` y `cwd` normalizados).
  - `.claude/hooks/lib.mjs`: `workDir` (l. 32-35) devuelve la forma canónica del `toplevel` o de `PROJECT_DIR`. La normalización va **en línea** en `lib.mjs` (unas líneas, con `try/catch` que devuelve la ruta sin tocar), sin importar de `scripts/lib`: si un import falla, el hook sale con 1 y eso no bloquea.
  - `.claude/hooks/protect-files.mjs` (l. 27-30): `isMemoryPath` (`scripts/lib/memory-path.mjs`) compara cadenas, así que una raíz larga y un `file_path` corto (o al revés) dan `rel` fuera de `docs/memory` y **se permite: hueco de R11**. Se evalúa también con el `file_path`/`notebook_path` normalizado y con las raíces normalizadas; basta con que una combinación diga «memoria».
  - Tests: `scripts/lib/real-path.test.mjs` (nuevo), `scripts/lib/path-fixtures.mjs` (nuevo, `shortPathOf`), `scripts/hooks-worktree.test.mjs` (`same`, l. 102; `withWorktree`, l. 24), `scripts/worktree.test.mjs` (`withRepo`, l. 28; asertos de rutas como l. 92, 156, 274-275).
- **Depende de:** T8
- **Cubre:** CA12, CA13, CA11
- **Decisión de mayúsculas:** `samePath` no distingue mayúsculas en `win32` y `darwin` (las plataformas de la app; hoy se pasa a minúsculas en todas) y sí en el resto. `platform` se inyecta para poder probarlo.
- **Memoria R11:** `docs/memory/medium/042-worktrees-por-rama.md` estaba en `estado: cerrado` y `scripts/memory.mjs` no tiene subcomando para reabrirla. Resuelto: el usuario restauró a mano con `git restore --source=dc211cb~1` los tres ficheros de memoria que tocó el cierre (el hook R11 bloquea esa orden al orchestrator), y se versionó en `be06d0e`.
- **Subtareas:**
  - [x] T9.1 `real-path.mjs`. `realPath(p)`: `resolve(p)`; sube hasta el ancestro más cercano que existe, le aplica `realpathSync.native` y vuelve a añadir los segmentos que faltan, sin tocarlos. Si `realpathSync.native` lanza un error, devuelve `resolve(p)`. La función de realpath entra como parámetro opcional (`{ native = realpathSync.native }`) para probar ese caso. `samePath(a, b, { platform = process.platform })`: compara `realPath` de los dos, sin distinguir mayúsculas en `win32`/`darwin`.
  - [x] T9.2 `worktree-git.mjs`: `samePath` reexportado desde `real-path.mjs`; `mainRoot` devuelve `realPath(...)`. Sin cambio de interfaz para quien lo importa.
  - [x] T9.3 `worktree-create.mjs`: `root = realPath(root)` al entrar en `createWorktree`. `wtDir` sale de ese `root`, así que la ruta devuelta (la última línea que lee el orchestrator para `EnterWorktree`) es la larga canónica.
  - [x] T9.4 `worktree-remove.mjs`: `root` y `cwd` normalizados con `realPath` al entrar; `isInside` compara rutas normalizadas, con las mismas reglas de mayúsculas que `samePath`.
  - [x] T9.5 Hooks: `workDir` normaliza con `realpathSync.native` en línea (si falla, devuelve la ruta sin normalizar). `protect-files` comprueba las raíces `{workDir, PROJECT_DIR, realpath.native(PROJECT_DIR)}` contra el `file_path` tal cual y contra el normalizado (padre existente más cercano, como en T9.1). Nada que hoy se bloquee deja de bloquearse.
  - [x] T9.6 Tests existentes: `withWorktree` y `withRepo` crean la base con `realpathSync.native(mkdtempSync(...))`. Las comparaciones de rutas (`same` de `hooks-worktree.test.mjs`, `mainRoot`, `path` devuelto por `create`) usan `samePath` de `real-path.mjs`.
  - [x] T9.7 Fixture `shortPathOf(path)` en `scripts/lib/path-fixtures.mjs`: en `win32`, ejecuta `cmd /d /c for %I in ("<ruta>") do @echo %~sI` (proceso local, sin red) y devuelve la ruta corta. Devuelve `null` si no es `win32`, si la orden falla o si la ruta corta es igual a la larga (volumen sin nombres 8.3). La base temporal usa un prefijo de más de 8 caracteres (`wt-short-…`) para que exista nombre corto. Los tests de regresión hacen `t.skip("sin nombres 8.3 en este volumen (o no es Windows): no se puede reproducir la ruta corta")` cuando es `null`. No dependen de la CI.
  - [x] T9.8 (orchestrator) Push a la rama del PR #325 y comprobar que el job de windows-latest queda en verde (CA13). Se anota el resultado en «Resultados de T9».
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `real_path_ruta_existente_es_la_canonica` | directorio temporal existente | `=== realpathSync.native(dir)` |
  | `real_path_ruta_inexistente_normaliza_el_padre_existente` | `<tmp>/no/existe/x.md` | `join(realpathSync.native(tmp), "no", "existe", "x.md")` |
  | `real_path_relativa_se_resuelve_contra_cwd` | `"sub/x"` con `process.cwd()` = tmp | `join(realpathSync.native(tmp), "sub", "x")` |
  | `real_path_con_error_de_realpath_devuelve_resolve` | doble de `realpathSync.native` que lanza (inyectado) | `resolve(p)`, sin excepción |
  | `same_path_ignora_mayusculas_en_win32_y_darwin` | `join(tmp, "Abc")` y `join(tmp, "aBC")`, `platform` = `win32` y luego `darwin` | `true` en los dos |
  | `same_path_distingue_mayusculas_en_linux` | las mismas rutas, `platform` = `linux` | `false` |
  | `same_path_rutas_distintas` | `join(tmp, "a")`, `join(tmp, "b")` | `false` |
  | `same_path_barras_mixtas_en_windows` | `tmp\x\y` y `tmp/x/y` (solo `win32`; en otro SO, `t.skip`) | `true` |
  | `same_path_corta_y_larga_son_iguales` | `shortPathOf(tmp)` y `tmp` (skip si `null`) | `true` |
  | `real_path_expande_la_ruta_corta` | `realPath(shortPathOf(tmp) + "\\no-existe")` (skip si `null`) | `join(realpathSync.native(tmp), "no-existe")` |
  | `work_dir_con_cwd_en_ruta_corta_devuelve_la_larga` | `cwd` = `shortPathOf(<wt>/ui)` (skip si `null`) | `=== realpathSync.native(<wt>)` |
  | `protect_files_memoria_en_ruta_corta_con_raiz_larga_bloqueada` | `Write` a `shortPathOf(<main>)\docs\memory\short\a.md`, `CLAUDE_PROJECT_DIR` = forma larga (skip si `null`) | exit 2, `R11` |
  | `protect_files_memoria_en_ruta_larga_con_raiz_corta_bloqueada` | `Write` a `<main larga>/docs/memory/x.md`, `CLAUDE_PROJECT_DIR` = forma corta (skip si `null`) | exit 2, `R11` |
  | `protect_files_plan_en_ruta_corta_permitido` | `Write` a `shortPathOf(<main>)\docs\plans\a.md` (skip si `null`) | exit 0 |
  | `create_con_root_corto_reconoce_worktree_existente` | `create chore/042-x` dos veces con `root` = `shortPathOf(root)` (skip si `null`) | segunda llamada sin error, `samePath(first.path, second.path)`, `installDeps` llamado una sola vez |
  | `create_con_root_corto_devuelve_ruta_larga` | igual, primera llamada | `path === join(realpathSync.native(root), ".claude", "worktrees", "042-x")` |
  | `remove_con_root_corto_elimina_worktree_fusionado` | CA8 con `root` = `shortPathOf(root)` (skip si `null`) | dir ausente, rama ausente, no listado |
  | `remove_cwd_corto_dentro_del_worktree_falla` | `cwd` = `shortPathOf(<wt>)` (skip si `null`) | exit ≠ 0, `ExitWorktree`, nada borrado |
  | `main_root_desde_worktree_corto_devuelve_la_larga` | `mainRoot(shortPathOf(<wt>/docs))` (skip si `null`) | `=== realpathSync.native(root)` |
  | `short_path_of_fuera_de_windows_es_null` | `platform` ≠ `win32` (inyectado) | `null`, sin lanzar procesos |

  Los 19 tests que hoy fallan en la CI (p. ej. `work_dir_usa_toplevel_del_cwd`, `elimina_worktree_y_rama_fusionada`, `rama_sin_fusionar_no_borra_nada`, `main_root_desde_un_worktree_devuelve_el_principal`) no cambian de nombre ni de intención: pasan por T9.2-T9.6.

## Resultados de T7 (2026-12-16, primera pasada)

- **T7.1** — Correcto. `create chore/999-prueba-worktree` desde `origin/main`: worktree en `0773b89`, `locked plan 999-prueba-worktree`, plan movido, principal limpio, `npm ci` ejecutado. `EnterWorktree` sin aprobación.
- **T7.2 (commit), fallo grave** — El `pre-commit` del worktree ejecutó el gate con el código de `origin/main`. Su `hooks-regression.test.mjs` (sin el arreglo de #316) heredó `GIT_DIR` y puso `core.bare = true` en la config común y movió el HEAD del worktree a `fix/020-…`. Restaurado a mano (`core.bare false` y `symbolic-ref`).
- **T7.2 (commit, segunda prueba)** — Rama 999 creada desde `chore/042-…` (desviación: así el worktree lleva el código nuevo) y `create` la reabrió en `88c44a7`. El gate salió en verde, pero `memory.test.mjs` (`makeRealRepo`, sin `cleanEnv`) volvió a poner `core.bare = true` y el HEAD en `chore/001-x`; el commit falló con 128. Restaurado a mano. Se abre T8.
- **T7.2 (developer)** — Correcto. Un developer con una tarea nula trabajó en el `cwd` del worktree (`show-toplevel` = worktree) y su sesión quedó en `<wt>/docs/memory/short/`. El bloqueo de `SubagentStop` sin sesión no se probó a mano: lo cubre CA3.
- **T7.3** — Correcto. `remove 999-prueba-worktree` se negó (cambios sin commit) sin borrar nada. Limpieza manual con `unlock`, `remove --force` y `branch -D`.
- **Aviso menor** — `create` emite `DEP0190` de Node al lanzar `npm ci` con `shell: true` y argumentos.
- **Pendiente** — Repetir T7 tras T8.

## Resultados de T7 (2026-12-16, segunda pasada, tras T8 en `268407a`)

- **T7.1** — Correcto. Rama 999 creada desde `chore/042-…` (para que el worktree lleve T8) y `create` abrió el worktree en `268407a`, `locked`, con el plan movido. `EnterWorktree` sin incidencias.
- **T7.2 (commit)** — Correcto. `git commit --allow-empty -m "chore: prueba"` dentro del worktree: gate en verde (`59c01de`). Después, `core.bare = false`, el principal sigue en `chore/042-…` y el worktree en `chore/999-…`. El incidente de la primera pasada no se reproduce. No se anotaron las rutas que imprimió el gate; la evidencia de CA10 es el commit creado en la rama del worktree con su gate, y el `show-toplevel` del developer de la primera pasada.
- **T7.2 (developer)** — No se repite: ya era correcto en la primera pasada y T8 no toca los hooks de Claude Code.
- **T7.3** — Correcto. `remove 999-prueba-worktree` se negó (cambios sin commit: el plan desechable) sin borrar nada. Limpieza manual con `unlock`, `remove --force` y `branch -D`. Estado final: un único worktree, `core.bare = false`.

## Resultados de T9 (2026-12-16)

- **CI del PR #325 antes de T9** — Rojo en `dc211cb`: 19 tests de `hooks-worktree.test.mjs` y `worktree.test.mjs` fallaban en windows-latest por la ruta corta `RUNNER~1` del temporal frente a la ruta larga que devuelve git.
- **T9.8** — Correcto. Push de `8e8b5fc` (ciclo 1 de T9): el job «Quality gate (windows-latest)» sale en verde en 5 min 59 s (CA13). El ciclo 2 solo corrige un espacio en un test.
- **Local** — El volumen `C:` tiene nombres 8.3, así que los tests de ruta corta se ejecutan (no se saltan) y fallaban antes del arreglo.

## Fuera de alcance

- Un hook que **obligue** a usar worktree (bloquear commits en el principal fuera de `main`). Ver P3.
- `sccache`, o compartir `target/` entre worktrees por defecto (P2).
- Trabajar en varios planes a la vez con varios orchestrators. El diseño lo permite, pero el flujo sigue siendo de un plan cada vez.
- Cambiar la forma exacta de `memory.mjs` para admitir `cd <wt> &&`.
- Los planes cerrados y `docs/architect/*.json` (rutas `W:\app-llama` generadas por Archify).

## Riesgos

| Riesgo | Mitigación |
|---|---|
| El subagente no hereda el `cwd` del worktree (K3 no lo dice de forma explícita) | T1 lo comprueba antes de escribir código. Si falla, se para y se decide P4 |
| Los hooks se ejecutan desde el código de `main` del principal (K2): un hook roto en una rama no se nota hasta el merge | Los tests de hooks se ejecutan en el gate de la rama (`node --test scripts/**`) y T7 valida con el principal en la rama |
| `git worktree remove` borra los ficheros ignorados (memoria corta sin volcar, `.env` copiados) | `remove` rechaza que haya `docs/memory/short/*.md`. `create` no copia `.env` |
| Windows: `remove` falla si hay ficheros bloqueados (un `.exe` en marcha, VS Code o rust-analyzer abiertos en el worktree) | Mensaje con la causa y los pasos en `docs/worktrees.md`. Se reintenta tras cerrar el proceso. No se usa `--force` en el script |
| Windows: rutas largas (`.claude\worktrees\NNN-slug\ui\node_modules\…`, `target\…`) | Prefijo de unos 45 caracteres. Si aparece «Filename too long»: `git config core.longpaths true` (anotado en `docs/worktrees.md`) |
| El barrido de Claude Code borra un worktree inactivo bajo `.claude/worktrees/` | `create` hace `git worktree lock` (K4) y `remove` hace `unlock` |
| Primer gate lento en cada worktree (compilación en frío de Tauri, unos GB de `target/` por worktree) | Se acepta (D5). `remove` libera el espacio. P2 ofrece el `target` compartido |
| `npm ci` necesita red y falla sin conexión | `create` conserva el worktree e imprime la orden a repetir (test `fallo_de_installdeps_conserva_worktree_y_avisa`) |
| Faltan los permisos de `settings.local.json` en el worktree | `create` lo copia |
| El orchestrator olvida `EnterWorktree` y trabaja en el principal | Falla cerrado: el principal está en `main` y `guard-shell` bloquea el commit |
| Windows: rutas cortas 8.3 frente a las largas de git (perfil o `TEMP` con nombre corto, runners de CI) | T9: `realPath`/`samePath` con `realpathSync.native` antes de comparar y tests de regresión que generan la ruta corta en local. Si el volumen local no tiene nombres 8.3, esos tests se saltan y CA13 (CI windows-latest) cubre el caso |
| La normalización en `protect-files` abre un hueco nuevo de R11 | T9.5 añade comprobaciones sin quitar las actuales: se bloquea si cualquier combinación de raíz y ruta dice «memoria» |

## Preguntas abiertas

- **P1 — Ubicación.** a) `.claude/worktrees/NNN-slug` dentro del repo (D1). b) Carpeta hermana `W:\app-llama-wt\NNN-slug`, que pide aprobación en cada `EnterWorktree` y no permite saltar de un worktree a otro sin salir. **Por defecto: a.**
- **P2 — `target/` de Rust.** a) Uno por worktree (D5): aislado, primer build en frío. b) Compartido con un `.cargo/config.toml` sin versionar en `W:\app-llama` (`[build] target-dir = "target"`), que cargo lee desde los directorios antecesores de cada worktree. Riesgos: los builds de dos worktrees se serializan con el cerrojo de cargo («Blocking waiting for file lock»); los binarios finales (`app-llama.exe`) se sobrescriben entre ramas y en Windows fallan si están en marcha; un `cargo clean` afecta a todos; y es un acoplamiento invisible que solo funciona con worktrees anidados. **Por defecto: a.**
- **P3 — ¿Obligar a usar worktree?** a) No: es el flujo documentado y la reserva clásica sigue siendo válida. b) `guard-shell` bloquea los commits hechos en el principal salvo que exista una marca de reserva. **Por defecto: a.**
- **P4 — Si T1 muestra que los subagentes no heredan el `cwd`.** a) Se para el plan y se vuelve al usuario. b) Se amplía la forma exacta de `memory.mjs` para admitir `cd <worktree> && node scripts/memory.mjs …` y el traspaso indica hacer `cd` en cada orden. **Por defecto: a.**
- **P5 — Plan pendiente de aprobación.** a) Se escribe en el principal y `create` lo mueve (D3). b) Se crea el worktree antes de planificar y se borra si el usuario rechaza el plan. **Por defecto: a.**
