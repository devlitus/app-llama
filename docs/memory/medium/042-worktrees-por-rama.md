---
schema: memoria-plan/2
plan: 042-worktrees-por-rama
estado: abierto
---

# Memoria del plan 042-worktrees-por-rama

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | add93eed46f18ae19 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 2 | a6c8dee18c49e614d | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 hooks resueltos por el cwd del input (workDir/gitIn) en guard-shell, stop-gate y memory-gate, con 11 tests en repos temporales con worktree.
- C1 · reviewer · hooks por workDir correctos y CA1-CA3 cubiertos, pero los tests nuevos fallan dentro del pre-commit por GIT_INDEX_FILE heredado
- C2 · developer · T2 ciclo 2: tests de hooks con entorno git limpio y workDir acotado por GIT_CEILING_DIRECTORIES
- C2 · developer · Ciclo 3 de T2: workDir del test aislado de GIT_DIR/GIT_INDEX_FILE heredados (#314) y test de regresión reubicado.
- C2 · reviewer · ciclo 3 de T2: #314 resuelto (loadWorkDir retira las variables GIT_* heredadas), 13/13 con y sin GIT_DIR, gate verde; ciclo 2 reconstruido aquí

### Decisiones

- **aislamiento-entorno-git-en-tests** — cleanEnv quita GIT_* de repo (incl. GIT_INDEX_FILE) en git() y runHook; loadWorkDir fija el ceiling (C2)
- **aserto-por-identidad** — loadWorkDir retira las REPO_ENV_VARS de process.env (delete, no undefined) mientras dura workDir y las restaura. (C2)
- **entorno-git-heredado-en-tests** — ciclo 2: los tests de hooks deben limpiar GIT_DIR/GIT_INDEX_FILE heredados del pre-commit (#314, cerrado en el ciclo 3) (C2)
- **fuente-unica-por-bloque** — workDir(input) en lib.mjs es la única fuente de la raíz; git() sigue existiendo para el principal. (C1)
- **git-dir-heredado-regresion-previa** — ciclo 2: hooks-regression.test.mjs, anterior al plan, opera sobre el repo real con GIT_DIR heredado (#316), se hará en T3 (C2)
- **limitacion-documentada** — guard-shell evalúa la rama del cwd del input y no la de git -C o cd en el comando; lo cubre K3 y lo asume D4 (C2)
- **refactor-equivalente** — git() delega en gitIn(PROJECT_DIR) y los hooks pasan a workDir(input) sin cambiar el contrato fuera de worktrees (C1)
- **tdd-verificado-por-mutacion** — el test work_dir_ignora_git_dir_y_git_index_file_absolutos_heredados falla si loadWorkDir no borra REPO_ENV_VARS (C2)

### Errores

- **ceiling-solo-en-subproceso** — los tests de workDir en proceso no fijan GIT_CEILING_DIRECTORIES; dependen de que el tmp no esté dentro de un repo (C1)
- **entorno-git-heredado** — El test ejecutaba workDir con GIT_DIR heredado de un worktree enlazado (#314). (C1, C2 · #314)
- **entorno-git-heredado-en-tests** — ciclo 2: loadWorkDir heredaba GIT_DIR y GIT_INDEX_FILE absolutos y resolvía el repo ajeno #314 (C2 · #314)
- **git-dir-heredado-regresion-previa** — ciclo 2: ejecutar hooks-regression.test.mjs con GIT_DIR del repo real movió su HEAD #316 (C2 · #316)
- **git-index-file-heredado** — tests fallaban dentro del pre-commit por GIT_INDEX_FILE heredado (#314) (C2 · #314)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a3fdbbb4ee500b5d6 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 1 | a03c660507ab57bd7 | verde | APPROVED |
| 3 | 2026-12-16 | 1 | a46374e335781ab96 | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 completa: memoria de worktrees anidados protegida y tests de hooks aislados del entorno git heredado (#316)
- C1 · reviewer · T3 C1 implementacion correcta y gate verde, pero el test del segundo caso de CA4 no usa un worktree real y no detecta la mutacion solo-workDir
- C2 · developer · Ciclo 2 de T3: el test de memoria principal desde worktree usa un worktree git real y el test de entorno git heredado exige pass 1.
- C2 · reviewer · ciclo 2 de T3; worktree real en el test de CA4 verificado por mutacion, #316 cubierto y cerrada; gate verde
- C3 · developer · T3 ciclo 3: la aserción del test de entorno git heredado comprueba el nombre del test, no el contador
- C3 · reviewer · Ciclo 3 de T3: la aserción de hook_entorno_git_heredado_no_afecta ahora exige la línea TAP ok del test esperado; gate verde

### Decisiones

- **aislamiento-entorno-git-en-tests** — aserción por nombre ok N - test, porque node --test cuenta el fichero como test y pass 1 no detecta un patrón vacío (C1, C2, C3)
- **tdd-verificado-por-mutacion** — Con --test-name-pattern=no_existe_xyz en copia del scratchpad el test falla ("el patrón no seleccionó el test esperado"), pese a que el TAP interno da "# pass 1" (C1, C2, C3)

### Errores

- **condicion-sin-test** — hook_write_memoria_principal_desde_worktree_bloqueado usa una carpeta sin git como worktree, workDir cae en PROJECT_DIR y CA4 caso 2 queda sin cubrir (C1)
- **entorno-git-heredado-en-tests** — el node --test interno heredaba NODE_TEST_CONTEXT y devolvía 0 siempre, ocultando el rojo (#316) (C1 · #316)
- **guarda-de-test-vacua** — minor: la asercion pass 1 tambien se cumple si el patron no selecciona nada en Node 24, porque el fichero cuenta como un test; comprobar la linea ok N - hook_push_implicito_sin_repo (C2)
- **test-vacuo-por-patron** — hook_entorno_git_heredado_no_afecta pasa con 0 tests si se renombra hook_push_implicito_sin_repo (C1)

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a7d5c323bbc5c085f | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 1 | a803d74228a674ef5 | verde | CHANGES_REQUESTED |
| 3 | 2026-12-16 | 1 | ae03e6280d0e301ad | verde | APPROVED |

### Resúmenes

- C1 · developer · T4 worktree.mjs create con parseBranch, createWorktree con fetch/installDeps inyectables y 12 tests con origin bare local
- C1 · reviewer · T4 ciclo 1, gate verde y CA5-CA7 con test, pero guard-shell falla abierto con el import estatico y create acepta cualquier directorio residual
- C2 · developer · T4 ciclo 2: import dinámico de worktree-names en guard-shell, create idempotente y verificado contra worktree list, mainRoot, git-env.mjs neutro
- C2 · reviewer · T4 ciclo 2; resueltos #317 y #318 (caso original) y los minor, pero el arreglo de #318 da por bueno un worktree registrado sin directorio
- C3 · developer · T4 ciclo 3: checkExisting exige directorio existente y toplevel igual a wtDir; si no, error con recuperación y sin recrear nada (#319).
- C3 · reviewer · ciclo 3 de T4; #319 resuelto con isLiveWorktree, reproducido en repo temporal, camino sano y recuperación correctos; gate verde

### Decisiones

- **aislamiento-entorno-git-en-tests** — worktree-create ejecuta git con cleanEnv para no heredar GIT_* de un hook (C1)
- **aserto-por-identidad** — Se compara git rev-parse --show-toplevel con wtDir (rutas normalizadas) para detectar un directorio que no es el worktree. (C3)
- **condicion-sin-test** — la desviacion de no relanzar installDeps se acepta porque worktree_existente_devuelve_ruta exige una sola llamada (C2)
- **fixture-ampliado** — La réplica de hooks-regression con push-hook roto copia también worktree-names.mjs (C1)
- **fuente-unica-por-bloque** — la regex BRANCH se exporta desde worktree-names.mjs; se acepta admitir el plan presente en una rama existente (C1)
- **limitacion-documentada** — En el camino de reanudación create no relanza installDeps; el aviso del primer fallo indica npm ci manual (C2)
- **limpieza-best-effort** — tras unlock + prune, create recrea el worktree; si el plan sin versionar se borró con el dir, falla con R10 y el mensaje es claro (C3)
- **refactor-equivalente** — git-test-env.mjs renombrado a git-env.mjs porque lo usa código de producción (C2)
- **tdd-verificado-por-mutacion** — el test de registrado sin directorio falla si se quita isLiveWorktree, porque copySettingsLocal recrearía el dir (C3)

### Errores

- **existencia-no-es-registro** — create devuelve exito ante un directorio residual o un worktree de otra rama con el mismo slug (#318) (C1 · #318)
- **import-estatico-falla-abierto** — guard-shell importa worktree-names.mjs de forma estatica: si no carga, sale con 1 y desactiva R1/R5/R9/R10 (#317) (C1 · #317)
- **import-estatico-hook** — guard-shell con import estático de worktree-names desprotegía R1/R5/R9/R10 si el módulo fallaba; corregido (#317) (C2 · #317)
- **limitacion-documentada** — worktree registrado sin directorio daba exit 0 con ruta ajena (#319). (C3 · #319)
- **worktree-registrado-sin-directorio** — create sale con 0 y recrea dentro de la ruta un directorio que no es worktree si la entrada locked sigue registrada pero se borro el directorio #319 (C2 · #319)

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | ab7f53f411aff9f93 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 1 | a36a65127ad433e62 | verde | APPROVED |
| 3 | 2026-12-16 | 1 | acf22cd01de662cca | verde | APPROVED |

### Resúmenes

- C1 · developer · T5 worktree.mjs remove con comprobaciones previas, extraccion de worktree-git.mjs y 7 tests
- C1 · reviewer · T5 remove con comprobaciones previas correctas y gate verde, pero el CLI no espera la promesa y unlock falla sin lock
- C2 · developer · T5 ciclo 2: await en remove, unlock condicional, lock best-effort, borrado de rama con update-ref y SHA, mensaje de slug, tests de CLI
- C2 · reviewer · T5 remove ciclo 2 aprobado; #320 y #321 verificados por mutacion y cerrados; quedan dos minor
- C3 · developer · Ciclo 3 de T5: test de limpieza de branch.<rama> en config, error claro si update-ref falla tras borrar el worktree y comentario sobre exec inyectable.
- C3 · reviewer · ciclo 3 de T5 corrige los tres menores del ciclo 2 (test de remove-section, mensaje de update-ref, comentario de exec); gate verde

### Decisiones

- **aislamiento-entorno-git-en-tests** — los tests de CLI copian el script a un repo temporal para que mainRoot no apunte al repo real (C2)
- **fuente-unica-por-bloque** — Ayudantes de git (run, git, mainRoot, findRegistered, samePath) movidos a scripts/lib/worktree-git.mjs y compartidos por create y remove (C1)
- **limitacion-documentada** — El mensaje de update-ref fallido indica que el worktree ya se borró, que la rama se conserva y cómo borrarla a mano. (C1, C3)
- **refactor-equivalente** — extraccion de worktree-git.mjs sin cambio de comportamiento en create (C1, C2)
- **tdd-verificado-por-mutacion** — quitar remove-section y cambiar el mensaje de deleteBranchIfUnchanged en una copia del scratchpad hace fallar sus tests (C2, C3)

### Errores

- **condicion-sin-test** — borrado de branch.<rama> en config sin test; create deja upstream origin/main, asi que la seccion existe (C2)
- **limitacion-documentada** — remove sin await dejaba escapar el rechazo con traza (#320); unlock sobre worktree no bloqueado fallaba (#321) (C2 · #320, #321)
- **mensaje-tras-borrado-parcial** — si update-ref falla tras quitar el worktree, sale el error crudo de git sin decir que el worktree ya no existe y la rama sigue (C2)
- **promesa-sin-await** — worktree.mjs remove llama a removeWorktree async sin await: imprime eliminado y el error escapa como rechazo no gestionado #320 (C1 · #320)
- **unlock-incondicional** — removeFromGit hace git worktree unlock sin mirar registered.locked y falla con is not locked #321 (C1 · #321)

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | af644c9f99cc8486a | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 1 | a6b7fcf0210caf3d8 | verde | APPROVED |
| 3 | 2026-12-16 | 1 | a5e33e9accdaa7b22 | verde | APPROVED |

### Resúmenes

- C1 · developer · T6 documenta el flujo con worktrees en CLAUDE.md, GOVERNANCE (R10, tabla 1), agentes, settings, gitignore y docs/worktrees.md
- C1 · reviewer · T6 documenta create, EnterWorktree, remove y traspaso; CA9 y settings correctos, pero el flujo no sale del worktree antes de planificar el siguiente plan
- C2 · developer · T6 ciclo 2: ExitWorktree antes de planificar y crear, reserva clásica acotada, enlace R10 y matiz de idempotencia corregidos
- C2 · reviewer · T6 C2 resuelve #322 y los tres menores; flujo coherente en tanda con PR abierto, CA9 y gate verdes
- C3 · developer · Corregida en docs/worktrees.md la atribución del bloqueo del pull (Claude Code K3) y el alcance de la búsqueda del plan en create.
- C3 · reviewer · ciclo 3 de T6; la viñeta de docs/worktrees.md atribuye ahora el bloqueo del pull a K3 y describe bien planIsReachable; gate verde

### Decisiones

- **fuente-unica-por-bloque** — CLAUDE.md no repetía las afirmaciones; solo se tocó docs/worktrees.md. (C1, C2, C3)
- **limitacion-documentada** — el texto coincide con mainRoot + planIsReachable: el plan sin versionar solo se busca en el principal, y ningún hook bloquea el pull (C1, C3)

### Errores

- **atribucion-imprecisa** — docs/worktrees.md atribuye a un hook el bloqueo del pull desde un worktree, pero es el aislamiento de Claude Code (K3); menor (C2)
- **flujo-sin-exitworktree-al-planificar** — CLAUDE.md no indica ExitWorktree antes de planificar un plan nuevo con el PR anterior sin fusionar #322 (C1 · #322)
- **idempotencia-sobredeclarada** — docs/worktrees.md dice que relanzar create completa lo que falte, pero no repite npm ci (C1)
- **referencia-colgante** — GOVERNANCE R10 remite a docs/worktrees.md para los casos sin worktree, que no los contiene (C1)

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | aeb90ede6d908d795 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 1 | ad705f13c3f375d05 | verde | CHANGES_REQUESTED |
| 3 | 2026-12-16 | 1 | aeedc0ec7660312c8 | verde | APPROVED |

### Resúmenes

- C1 · developer · T8 el gate y los tests de memoria lanzan hijos sin variables GIT_* (cleanEnv); npm ci sin DEP0190; aviso en worktrees.md
- C1 · reviewer · T8 ciclo 1; arreglo correcto (e2e en worktree temporal y gate verde con GIT_DIR ajeno sin corromper), pero ningún test cubre que quality-gate.mjs use runStep
- C2 · developer · T8 ciclo 2: test de regresión del gate con GIT_DIR en el entorno (repo temporal), rojo con spawnSync antiguo y verde con runStep
- C2 · reviewer · ciclo 2 T8: la mutación del gate ya rompe el test de regresión, pero el test lanza git sin cleanEnv y puede pasar en falso
- C3 · developer · ciclo 3 de T8; el helper git del test del gate usa cleanEnv, el gate del sandbox exige status 0 y un marcador del hijo, se copia scripts/lib sin tests y el hijo trabaja en el sandbox
- C3 · reviewer · T8 ciclo 3: quality-gate.test.mjs con cleanEnv en el helper, control positivo y test de autoaislamiento; mutaciones detectadas; gate verde; cierra #323 y #324

### Decisiones

- **aislamiento-entorno-git-en-tests** — con GIT_DIR del worktree de un repo temporal el fichero de test no altera config ni HEAD (C1, C2, C3)
- **aserto-por-identidad** — el sandbox quita NODE_TEST_CONTEXT del entorno, o el node --test anidado no lanza los ficheros hijos y el test pasa en falso (C2)
- **fuera-de-alcance-respetado** — memory.mjs hereda GIT_* con razón: ningún git hook ni paso del gate lo lanza con git (check no usa git) (C1)
- **limitacion-documentada** — npm ci como un unico comando fijo con shell:true (npm.cmd sin shell da EINVAL en Windows) (C1)
- **tdd-verificado-por-mutacion** — quitar cleanEnv del helper, volver al spawnSync antiguo y añadir un import roto hacen fallar los tests (C1, C2, C3)

### Errores

- **condicion-sin-test** — el test del gate ignoraba el status y pasaba vacío si el gate no llegaba a importar (#324) (C1, C2, C3 · #324)
- **entorno-git-heredado-en-tests** — el helper git del test del gate heredaba GIT_DIR y ponía core.bare=true en el repo exterior (#323) (C2, C3 · #323)

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | ae310b6476fae9ede | verde | APPROVED |

### Resúmenes

- C1 · developer · T9 rutas cortas 8.3: realPath/samePath con realpathSync.native en scripts, hooks y protect-files; tests de regresion con shortPathOf
- C1 · reviewer · T9 rutas 8.3 aprobada; gate verde, 65/65 tests sin skips en volumen con 8.3, 6 mutaciones matadas y protect-files sin huecos en 10 combinaciones reales

### Decisiones

- **fuente-unica-por-bloque** — real-path.mjs concentra realPath/comparablePath/samePath; lib.mjs de los hooks lleva una copia minima inline (canonicalPath) por no importar de scripts/lib (C1)
- **refactor-equivalente** — protect-files solo añade raíces y variantes canónicas a las que ya había: lo que antes se bloqueaba se sigue bloqueando (C1)
- **tdd-verificado-por-mutacion** — seis mutantes (canonicalPath, variante canónica, realPath, root de create, mainRoot, workDir) hacen fallar al menos un test cada uno (C1)

### Errores

- **formato-test** — espacio que falta en const MEMORY_GATE =join en hooks-worktree.test.mjs:16 (minor) (C1)
