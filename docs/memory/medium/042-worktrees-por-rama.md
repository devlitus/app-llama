---
schema: memoria-plan/2
plan: 042-worktrees-por-rama
estado: cerrado
---

# Memoria del plan 042-worktrees-por-rama

## Patrones del plan

### Decisiones

- **aislamiento-entorno-git-en-tests** — con GIT_DIR del worktree de un repo temporal el fichero de test no altera config ni HEAD (T2, T3, T4, T5, T8)
- **aserto-por-identidad** — el sandbox quita NODE_TEST_CONTEXT del entorno, o el node --test anidado no lanza los ficheros hijos y el test pasa en falso (T2, T4, T8)
- **condicion-sin-test** — la desviacion de no relanzar installDeps se acepta porque worktree_existente_devuelve_ruta exige una sola llamada (T4)
- **entorno-git-heredado-en-tests** — ciclo 2: los tests de hooks deben limpiar GIT_DIR/GIT_INDEX_FILE heredados del pre-commit (#314, cerrado en el ciclo 3) (T2)
- **fixture-ampliado** — La réplica de hooks-regression con push-hook roto copia también worktree-names.mjs (T4)
- **fuente-unica-por-bloque** — real-path.mjs concentra realPath/comparablePath/samePath; lib.mjs de los hooks lleva una copia minima inline (canonicalPath) por no importar de scripts/lib (T2, T4, T5, T6, T9)
- **fuera-de-alcance-respetado** — el espaciado de scripts/lib/memory-cli-form.mjs:6 es ajeno a T9 y no se toca en este plan (T8, T9)
- **git-dir-heredado-regresion-previa** — ciclo 2: hooks-regression.test.mjs, anterior al plan, opera sobre el repo real con GIT_DIR heredado (#316), se hará en T3 (T2)
- **limitacion-documentada** — la CI windows-latest es la prueba de CA13; en local el volumen C: tiene nombres 8.3 y los tests de ruta corta se ejecutan (T2, T4, T5, T6, T8, T9)
- **limpieza-best-effort** — tras unlock + prune, create recrea el worktree; si el plan sin versionar se borró con el dir, falla con R10 y el mensaje es claro (T4)
- **refactor-equivalente** — protect-files solo añade raíces y variantes canónicas a las que ya había: lo que antes se bloqueaba se sigue bloqueando (T2, T4, T5, T9)
- **tdd-verificado-por-mutacion** — seis mutantes (canonicalPath, variante canónica, realPath, root de create, mainRoot, workDir) hacen fallar al menos un test cada uno (T2, T3, T4, T5, T8, T9)

### Errores

- **atribucion-imprecisa** — docs/worktrees.md atribuye a un hook el bloqueo del pull desde un worktree, pero es el aislamiento de Claude Code (K3); menor (T6)
- **ceiling-solo-en-subproceso** — los tests de workDir en proceso no fijan GIT_CEILING_DIRECTORIES; dependen de que el tmp no esté dentro de un repo (T2)
- **condicion-sin-test** — el test del gate ignoraba el status y pasaba vacío si el gate no llegaba a importar (#324) (T3, T5, T8 · #324)
- **entorno-git-heredado** — El test ejecutaba workDir con GIT_DIR heredado de un worktree enlazado (#314). (T2 · #314)
- **entorno-git-heredado-en-tests** — el helper git del test del gate heredaba GIT_DIR y ponía core.bare=true en el repo exterior (#323) (T2, T3, T8 · #314, #316, #323)
- **existencia-no-es-registro** — create devuelve exito ante un directorio residual o un worktree de otra rama con el mismo slug (#318) (T4 · #318)
- **flujo-sin-exitworktree-al-planificar** — CLAUDE.md no indica ExitWorktree antes de planificar un plan nuevo con el PR anterior sin fusionar #322 (T6 · #322)
- **formato-test** — espacio que falta en const MEMORY_GATE =join en hooks-worktree.test.mjs:16 (minor) (T9)
- **git-dir-heredado-regresion-previa** — ciclo 2: ejecutar hooks-regression.test.mjs con GIT_DIR del repo real movió su HEAD #316 (T2 · #316)
- **git-index-file-heredado** — tests fallaban dentro del pre-commit por GIT_INDEX_FILE heredado (#314) (T2 · #314)
- **guarda-de-test-vacua** — minor: la asercion pass 1 tambien se cumple si el patron no selecciona nada en Node 24, porque el fichero cuenta como un test; comprobar la linea ok N - hook_push_implicito_sin_repo (T3)
- **idempotencia-sobredeclarada** — docs/worktrees.md dice que relanzar create completa lo que falte, pero no repite npm ci (T6)
- **import-estatico-falla-abierto** — guard-shell importa worktree-names.mjs de forma estatica: si no carga, sale con 1 y desactiva R1/R5/R9/R10 (#317) (T4 · #317)
- **import-estatico-hook** — guard-shell con import estático de worktree-names desprotegía R1/R5/R9/R10 si el módulo fallaba; corregido (#317) (T4 · #317)
- **limitacion-documentada** — remove sin await dejaba escapar el rechazo con traza (#320); unlock sobre worktree no bloqueado fallaba (#321) (T4, T5 · #319, #320, #321)
- **mensaje-tras-borrado-parcial** — si update-ref falla tras quitar el worktree, sale el error crudo de git sin decir que el worktree ya no existe y la rama sigue (T5)
- **promesa-sin-await** — worktree.mjs remove llama a removeWorktree async sin await: imprime eliminado y el error escapa como rechazo no gestionado #320 (T5 · #320)
- **referencia-colgante** — GOVERNANCE R10 remite a docs/worktrees.md para los casos sin worktree, que no los contiene (T6)
- **test-vacuo-por-patron** — hook_entorno_git_heredado_no_afecta pasa con 0 tests si se renombra hook_push_implicito_sin_repo (T3)
- **unlock-incondicional** — removeFromGit hace git worktree unlock sin mirar registered.locked y falla con is not locked #321 (T5 · #321)
- **worktree-registrado-sin-directorio** — create sale con 0 y recrea dentro de la ruta un directorio que no es worktree si la entrada locked sigue registrada pero se borro el directorio #319 (T4 · #319)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | add93eed46f18ae19 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 2 | a6c8dee18c49e614d | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a3fdbbb4ee500b5d6 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 1 | a03c660507ab57bd7 | verde | APPROVED |
| 3 | 2026-12-16 | 1 | a46374e335781ab96 | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a7d5c323bbc5c085f | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 1 | a803d74228a674ef5 | verde | CHANGES_REQUESTED |
| 3 | 2026-12-16 | 1 | ae03e6280d0e301ad | verde | APPROVED |

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | ab7f53f411aff9f93 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 1 | a36a65127ad433e62 | verde | APPROVED |
| 3 | 2026-12-16 | 1 | acf22cd01de662cca | verde | APPROVED |

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | af644c9f99cc8486a | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 1 | a6b7fcf0210caf3d8 | verde | APPROVED |
| 3 | 2026-12-16 | 1 | a5e33e9accdaa7b22 | verde | APPROVED |

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | aeb90ede6d908d795 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 1 | ad705f13c3f375d05 | verde | CHANGES_REQUESTED |
| 3 | 2026-12-16 | 1 | aeedc0ec7660312c8 | verde | APPROVED |

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | ae310b6476fae9ede | verde | APPROVED |
| 2 | 2026-12-16 | 1 | a81b3389061d43376 | verde | APPROVED |
