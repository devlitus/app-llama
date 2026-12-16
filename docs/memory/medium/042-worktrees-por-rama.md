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
