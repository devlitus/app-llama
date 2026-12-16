# 043 — Cierre del plan 042 en main

- **Tipo:** chore
- **Estado:** hecho
- **Rama:** chore/043-cierre-plan-042
- **Fase del roadmap:** proceso del equipo, posterior al MVP ([docs/MVP.md](../MVP.md)). No toca la app.

## Objetivo

Llevar a `main` el cierre del plan 042: la memoria cerrada, el plan en `hecho` y el último retoque aprobado de T9. Así `main` refleja que el plan 042 está terminado. No añade ningún cambio funcional.

## Contexto

- El PR #325 (`chore/042-worktrees-por-rama`) ya está fusionado en `main` con el merge `72da4d5`. Incluye el código de T9 hasta `8e8b5fc`, con la CI en verde.
- Después de la fusión quedaron cambios sin commit en el checkout principal `W:\app-llama`, que sigue en la rama `chore/042-worktrees-por-rama`:
  1. **Ciclo 2 de T9 del plan 042:** un espacio en `scripts/hooks-worktree.test.mjs:16` (`= join(`). El reviewer lo aprobó en la revisión final de T9.
  2. **Plan 042 actualizado** (`docs/plans/042-worktrees-por-rama.md`): T9 marcada, la sección «Resultados de T9» y `Estado: hecho`.
  3. **Memoria:** `docs/memory/medium/042-worktrees-por-rama.md` cerrada por el reviewer (`close`), más `docs/memory/long/decisiones.md` y `docs/memory/long/errores.md` regenerados. `node scripts/memory.mjs check` da 35 de 35 planes cerrados.
- R10 prohíbe reutilizar la rama de una feature ya integrada. El hook `guard-shell` (`.claude/hooks/guard-shell.mjs`, `planFor`) bloquea todo commit en una rama sin su `docs/plans/NNN-slug.md`. La CI (`.github/workflows/ci.yml`, paso R10) exige lo mismo en el PR. Por eso el cierre necesita una rama y un plan propios: este.

### Por qué esta rama no tiene worktree (reserva clásica de R10, justificada)

- Los cambios pendientes incluyen memoria (`docs/memory/`). R11 solo permite escribir la memoria con `node scripts/memory.mjs`. Llevarla a un worktree nuevo con un parche o una copia sería escribirla a mano, y la política de los hooks lo bloquea.
- Por eso la rama se crea en el checkout principal con `git switch -c`, que conserva los cambios sin commit. Es el único sitio donde existen.

### Por qué no hay developer ni reviewer

- El contenido ya lo revisó el reviewer, con `APPROVED`, en la revisión final de T9 del plan 042. Este plan solo lo traslada a otra rama.
- No hay código nuevo que revisar. El diff tiene que coincidir con lo aprobado, y CA1 lo comprueba.
- **No hace falta otra revisión.** Si el diff contuviera algo fuera de los cinco ficheros de CA1, ya no sería un traspaso: se para y se revisa (ver Riesgos).

### Memoria de este plan (R11)

- Este plan no tiene ciclos de developer ni de reviewer, así que no genera sesiones ni memoria media `docs/memory/medium/043-cierre-plan-042.md`.
- `node scripts/memory.mjs check` lo acepta. En `scripts/lib/memory-check.mjs`, `check` solo recorre los ficheros de `docs/memory/medium/`. `donePlanIssues` solo marca los planes en `hecho` **que tienen la memoria media abierta**, y un plan en `hecho` sin memoria media no da error. El test `check_plan_hecho_sin_medio` (`scripts/lib/memory-check.test.mjs:207`) cubre ese caso.
- Tampoco cambia `docs/memory/long/`, que se calcula solo a partir de los medios plazos.
- El recuento seguirá en 35 de 35: hay 43 planes, pero solo 35 tienen memoria media.

## Criterios de aceptación

- **CA1** — Dado el commit de T1, cuando se ejecuta `git diff --name-only origin/main...HEAD`, entonces la salida contiene exactamente estos seis ficheros y ninguno más:
  - `docs/memory/long/decisiones.md`
  - `docs/memory/long/errores.md`
  - `docs/memory/medium/042-worktrees-por-rama.md`
  - `docs/plans/042-worktrees-por-rama.md`
  - `docs/plans/043-cierre-plan-042.md`
  - `scripts/hooks-worktree.test.mjs`
- **CA2** — Dado el árbol de la rama, cuando se ejecuta `node scripts/quality-gate.mjs`, que es el hook pre-commit del commit de T1, entonces termina con código 0.
- **CA3** — Dado el PR de `chore/043-cierre-plan-042` contra `main`, cuando termina la CI, entonces todos los checks requeridos están en verde (`gh pr checks <n>` sin ningún `fail` ni `pending`).
- **CA4** — Dado el árbol de la rama, cuando se ejecuta `node scripts/memory.mjs check`, entonces termina con código 0, sin incidencias, y con todos los planes con memoria media cerrados (35 de 35).
- **CA5** — Dado el PR con CA3 en verde, cuando se fusiona, entonces `git log origin/main` contiene el commit de T1, y en `main` el plan 042 está en `Estado: hecho` con la memoria media en `estado: cerrado`.

## Tareas

### T1 — Rama, commit, PR y fusión del cierre del plan 042
- **Ejecuta:** el orchestrator, sin developer ni reviewer (ver Contexto).
- **Ficheros/módulos:** solo los seis de CA1. No se edita ninguno, salvo este plan para marcar su estado. Los otros cinco ya están modificados en el checkout principal.
- **Depende de:** —
- **Cubre:** CA1, CA2, CA3, CA4, CA5
- **Subtareas:**
  - [x] T1.1 En `W:\app-llama`, `git fetch origin` y `git switch -c chore/043-cierre-plan-042`. Se parte del `HEAD` actual, `8e8b5fc`, que ya es ancestro de `origin/main`. Los cambios sin commit pasan a la rama nueva.
  - [x] T1.2 Comprobar que `git status --porcelain` lista exactamente los seis ficheros de CA1 (los cinco modificados y este plan sin seguimiento) y ninguno más.
  - [x] T1.3 Ejecutar `node scripts/memory.mjs check` (CA4).
  - [x] T1.4 Marcar en este plan T1.1–T1.4 hechas y `Estado: hecho`, con Edit. CA3 y CA5 se comprueban fuera del repo con `gh` (ver Preguntas abiertas).
  - [ ] T1.5 `git add -A`, sin nombrar los ficheros de memoria (aviso del hook R11), y commit con el gate (CA2). Mensaje propuesto: `chore(flujo): integra el cierre del plan 042`, sin trailers (R9).
  - [ ] T1.6 Comprobar CA1 con `git diff --name-only origin/main...HEAD`.
  - [ ] T1.7 `git push -u origin chore/043-cierre-plan-042` y abrir el PR contra `main` con la plantilla (`.github/pull_request_template.md`), enlazando este plan y el PR #325.
  - [ ] T1.8 Esperar a que la CI acabe en verde (CA3) y fusionar con el mismo método que el PR #325. El usuario ya lo ha autorizado.
  - [ ] T1.9 Tras la fusión: `git switch main`, `git pull --ff-only` y comprobar CA5. Se borra la rama remota y la local (R10: la rama se borra tras el merge). Como no hay worktree, no se ejecuta `scripts/worktree.mjs remove`. Si queda el worktree `.claude/worktrees/042-worktrees-por-rama` del plan 042, se retira con `node scripts/worktree.mjs remove 042-worktrees-por-rama`.
- **Tests unitarios:** ninguno nuevo. Es un traspaso sin código. La verificación es la de CA1–CA5, y los tests que ya existen corren dentro del gate (CA2) y de la CI (CA3).

## Fuera de alcance

- Cualquier cambio de código, de tests o de governance que no sea uno de los seis ficheros de CA1.
- Editar la memoria a mano, o crear memoria media para este plan.
- Corregir el formato de la línea `Estado` del plan 042. Hoy es `hecho (aprobado…; reabierto…)`, y la regex `DONE_RE` de `memory-check.mjs` solo reconoce `hecho` sin nada detrás. No afecta a este cierre, porque la memoria del 042 ya está cerrada. Si se quiere unificar, va en otro plan.
- Nuevas revisiones del contenido de T9, que ya está aprobado.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| `git status` muestra algún fichero más (restos de la sesión, `docs/memory/short/` mal ignorado…) | T1.2 lo detiene antes del commit. No se añade nada fuera de CA1. Si aparece algo, se informa al usuario y no se sigue. |
| `main` ha cambiado tras `72da4d5` y el PR tiene conflictos en el plan 042 o en la memoria | Ver el diff del PR en T1.6/T1.7. Con conflictos en memoria no se resuelven a mano (R11): se para y se informa al usuario. |
| La memoria larga queda desactualizada respecto a `main` si otro plan ha cerrado memoria entre medias | CA4 se vuelve a comprobar en la CI (el gate incluye `memory.mjs check`). Si falla, lo regenera el reviewer con `promote` en otra tarea, nunca el orchestrator. |
| La fusión dispara un release no deseado (`release.yml` por `workflow_run` de la CI de `main`) | El commit es de tipo `chore`. Si `plan-release` decide publicar de todos modos, se informa al usuario. No se cancela nada sin su OK. |
| El diff incluye algo que no estaba aprobado y deja de ser un traspaso | CA1 lo impide. Si hubiera que aceptar algo más, se pasa por el reviewer con el flujo normal antes de fusionar. |

## Preguntas abiertas

- **Momento de `Estado: hecho`:** el plan se marca `hecho` en el propio commit (T1.4), antes del PR y de la fusión, para no hacer un segundo commit que relance la CI. CA3 y CA5 se comprueban con `gh` y `git log` y se comunican al usuario, sin reflejarse en el fichero. Si el orchestrator prefiere un segundo commit con T1.7–T1.9 marcadas, antes de fusionar, también es válido: solo cambia este plan y CA1 se sigue cumpliendo.
- **Base de la rama:** R10 dice que la rama nace de `main` actualizado. Aquí parte de `8e8b5fc`, que ya es ancestro de `main`, porque así los cambios sin commit pasan sin conflictos. El diff del PR es el mismo. Si se prefiere cumplir R10 al pie de la letra, `git switch -c chore/043-cierre-plan-042 origin/main` también conserva los cambios mientras `main` no haya tocado esos cinco ficheros desde `8e8b5fc`. Si git se niega, se vuelve a la opción de `8e8b5fc`.
