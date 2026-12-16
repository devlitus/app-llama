# 041 — CI sin macOS y release de `main` tras la CI en verde

- **Tipo:** chore
- **Estado:** aprobado (por el usuario el 2026-12-16 con las opciones por defecto de P1–P4)
- **Rama:** chore/041-ci-macos-y-release-tras-ci
- **Fase del roadmap:** mantenimiento de CI y release posterior al MVP ([docs/MVP.md](../MVP.md), sección 4, fases 0 y 7). No toca la app.

## Objetivo

Que la CI de los PR y de `main` termine siempre, quitando el job de macOS que se queda en cola porque no hay runner disponible, y que la release automática de `main` solo se publique cuando la CI de ese mismo commit haya terminado en verde.

## Contexto

### 1. macOS en la matriz de CI

- `.github/workflows/ci.yml` (`name: CI`) se dispara en `pull_request` y en `push` a `main`, con `concurrency: ci-${{ github.ref }}` y `cancel-in-progress: true`. Tiene un único job, `quality-gate`, con `strategy.matrix.os: [windows-latest, macos-latest]` (línea 18) y `name: Quality gate (${{ matrix.os }})`.
- Según el usuario, «Quality gate (macos-latest)» se queda en cola para siempre. Por eso todos los PR quedan en `mergeStateStatus: UNSTABLE` y el run de CI de `main` nunca termina. Ya pasó antes: en el plan 013 el job de macOS se canceló «sin runner tras 15 min», y los planes 013 y 016 sacaron macOS de los builds de `release.yml` en PR y `main` por la misma razón.
- **Protección de rama:** `main` no tiene ruleset ni protección. El plan 021 (pregunta 4) obtuvo 404 «Branch not protected», el plan 023, que la iba a activar con los checks de Windows y macOS como requeridos, se descartó (#196 cerrada), y R5 de `docs/GOVERNANCE.md` dice «hoy **no está activa**». Si es así, ningún check requerido nombra a macOS y basta con cambiar `ci.yml`. El orchestrator lo comprueba antes del merge (ver Validación).
- **Código solo de macOS:** `crates/core/src/runtime/verify.rs:386` tiene un test con `#[cfg(target_os = "macos")]` (`quarantine_real_macos_limpia_atributo`, plan 004, CA8). Sin macOS en la CI, ni ese test ni el código `cfg(target_os = "macos")` se compilan ni se ejecutan en ninguna parte salvo en el build de los tags `v*` (que compila pero no ejecuta tests). Se acepta y se documenta (ver Riesgos).
- **Referencias en `docs/`** que hay que actualizar:
  - `docs/GOVERNANCE.md:11`: la fila «CI» dice «PRs con gate en rojo en Windows o macOS».
  - `docs/checklist-prueba-mac.md:3`: dice «macOS solo se verifica en la CI (arquitecturas universales y firma ad hoc)». Eso es del build de tags de `release.yml`, no de `ci.yml`.
  - `docs/MVP.md:126`: la decisión pendiente 4 («Mac para pruebas») dice que el build de macOS puede hacerse en GitHub Actions.
  - No se cambian `docs/MVP.md:87`, que es la fase 0 histórica, ni los planes cerrados (memoria larga: **fuera-de-alcance-respetado**).
  - La memoria larga no menciona macOS ni la CI. La decisión «sin Mac» está en la memoria del orchestrator, no en `docs/memory/`.

### 2. La release de `main` no espera a la CI

- `.github/workflows/release.yml` se dispara hoy con `pull_request` (por paths), `push` a `main` y `push` de tags `v*`. En `main` corre en paralelo a `CI` y publica aunque la CI de ese commit acabe en rojo. Sus jobs son `create-release` (tags), `plan-release` (no tags), `build`, `rehearse-publish` (PR), `publish-release` (`main`) y `publish-assets` (tags).
- **Qué mira hoy cada `if`:**
  | Job / paso | Condición actual | Con `workflow_run` |
  |---|---|---|
  | `create-release` | `startsWith(github.ref, 'refs/tags/v')` | `false`: correcto, no cambia |
  | `plan-release` | `!startsWith(github.ref, 'refs/tags/v')` | `true` **aunque la CI haya fallado**: hay que cambiarla |
  | `build` | `… && (github.ref != 'refs/heads/main' \|\| needs.plan-release.outputs.release == 'true')` | funciona porque `github.ref` es `refs/heads/main`, pero de forma implícita: se hace explícita |
  | `build.matrix` | `startsWith(github.ref, 'refs/tags/v')` | solo Windows: correcto, no cambia |
  | «Resolver firma», «Importar certificado de Windows» | `github.event_name == 'push'` | **`false`: se dejaría de firmar en `main`**. Hay que cambiarla |
  | `rehearse-publish` | `github.event_name == 'pull_request'` | `false`: correcto |
  | `publish-release` | `github.ref == 'refs/heads/main' && …` | funciona, pero se hace explícita con `event_name` |
  | `publish-assets` | `startsWith(github.ref, 'refs/tags/v')` | `false`: correcto |
- **Qué usa hoy el SHA del evento:** `plan-release` ejecuta `release-plan.mjs --sha "$GITHUB_SHA"` (línea 111) y `publish-release` ejecuta `gh release create … --target "$GITHUB_SHA"` (línea 419). Los `actions/checkout` de `plan-release`, `build` y `publish-release` no llevan `ref`, así que usan `GITHUB_SHA`.
- **Scripts:** ningún script lee `GITHUB_SHA`, `GITHUB_REF` ni el evento. `rg "GITHUB_|process.env.(CI|GITHUB)" scripts` solo encuentra `GITHUB_ENV` y `GITHUB_OUTPUT` en `scripts/signing-env.mjs`. El SHA solo entra por el argumento `--sha` de `release-plan.mjs`, así que **no hay que tocar ningún script**.

### `workflow_run`: comportamiento verificado

Documentación de GitHub, [Events that trigger workflows › workflow_run](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows), consultada el 2026-12-16:

- **W1.** «This event will only trigger a workflow run if the workflow file exists on the default branch.» Se usa siempre el `release.yml` de `main`, no el de la rama.
- **W2.** `GITHUB_SHA` es el «Last commit on default branch» y `GITHUB_REF` es la rama por defecto (`refs/heads/main`). `GITHUB_SHA` **no** es necesariamente el commit que validó la CI: si entra otro push mientras corre, apunta a ese otro. El commit validado está en `github.event.workflow_run.head_sha`.
- **W3.** «A workflow run is triggered regardless of the conclusion of the previous workflow.» Hay que filtrar con `github.event.workflow_run.conclusion == 'success'`. Una CI cancelada (por ejemplo, por `cancel-in-progress` en `main`) también dispara el evento, con `conclusion == 'cancelled'`.
- **W4.** `branches` filtra por la rama en la que corrió la CI (`head_branch`). Un PR desde un fork cuya rama se llame `main` también tiene `head_branch == 'main'`. Es el caso clásico de «pwn request». Por eso se exige además `workflow_run.event == 'push'` y `workflow_run.head_repository.full_name == github.repository`.
- **W5.** El workflow disparado «is able to access secrets and write tokens, even if the previous workflow was not». Los permisos por job (`contents: read` salvo los jobs de publicación) se mantienen y el filtro de W4 impide que llegue código ajeno.
- **W6.** «You can't use `workflow_run` to chain together more than three levels». Aquí solo hay dos niveles (CI → Release).
- **W7.** `workflows: [CI]` referencia el `name:` del workflow, no el fichero. Si se renombra `CI`, Release deja de dispararse en silencio.
- **W8.** Re-runs: el run relanzado conserva el payload original, incluido `head_sha`. Si se relanza un CI de `main` y termina en verde, se emite otro `completed` y Release vuelve a correr para ese mismo `head_sha`.
- **W9.** `actions/checkout@v7` rechaza en `workflow_run` el código de PR de forks salvo con `allow-unsafe-pr-checkout: true`. Según `src/unsafe-pr-checkout-helper.ts` de v7, la comprobación vuelve sin error cuando el repositorio de cabeza coincide con el base. Con el filtro W4 siempre es así, y no hace falta ese input.

### Decisiones del plan

- **D1 — Quitar macOS de la matriz de CI (no moverlo a tags ni a otro evento).** `os: [windows-latest]`. Se conserva la matriz de un elemento para que el check siga llamándose `Quality gate (windows-latest)`, igual que hoy, y no cambie el nombre que vea cualquier regla o persona. Alternativas descartadas:
  - (a) Mantenerlo solo en tags `v*`. `ci.yml` no se dispara en tags, y aunque se dispararan, sin runner tampoco terminaría.
  - (b) `continue-on-error`, que no evita la cola, o `timeout-minutes`, que no cuenta el tiempo en cola.
  - (c) `workflow_dispatch` manual: ver P1.

  Con `workflow_run` (D2), un job de CI que nunca termina dejaría la release de `main` bloqueada para siempre. Por eso T1 va antes que T2.
- **D2 — Release de `main` por `workflow_run` sobre `CI`.** En `release.yml`, `on.push.branches: [main]` se sustituye por:
  ```yaml
  workflow_run:
    workflows: [CI]
    types: [completed]
    branches: [main]
  ```
  `push.tags: ["v*"]` y `pull_request` (paths) no cambian. Los PR siguen en modo ensayo, en paralelo a la CI, porque ensayar no publica nada y esperar a la CI solo retrasaría el feedback del PR (P3). Los tags siguen igual porque los crea una persona a mano y su resultado es un borrador que también publica una persona.
- **D3 — Una sola puerta, en `plan-release`.** Su `if` pasa a ser:
  ```
  ${{ github.event_name == 'pull_request' || (github.event_name == 'workflow_run' && github.event.workflow_run.conclusion == 'success' && github.event.workflow_run.event == 'push' && github.event.workflow_run.head_branch == 'main' && github.event.workflow_run.head_repository.full_name == github.repository) }}
  ```
  En PR y en tags equivale a la condición actual: en PR es `true` y en un `push` de tag es `false`. Con `workflow_run` que no cumple la puerta, `plan-release` sale `skipped`. Entonces `build` también sale `skipped`, porque exige `release == 'true'` en `workflow_run` (D5), y `publish-release` también, porque exige `plan-release` en `success`. El run queda en verde con todos los jobs `skipped` y no publica nada.
- **D4 — SHA validado en todo el camino de `main`.**
  - Los `actions/checkout` de `plan-release`, `build` y `publish-release` reciben `ref: ${{ github.event.workflow_run.head_sha }}`. Fuera de `workflow_run` la expresión vale `''`, que `checkout` trata como no indicado, así que PR y tags hacen checkout igual que hoy.
  - Los pasos que usan el SHA reciben `RELEASE_SHA: ${{ github.event.workflow_run.head_sha || github.sha }}` por `env`:
    - «Calcular versión y notas» pasa de `--sha "$GITHUB_SHA"` a `--sha "$RELEASE_SHA"`;
    - «Publicar» pasa de `--target "$GITHUB_SHA"` a `--target "$RELEASE_SHA"`.

    En PR, `github.sha` es el merge commit, igual que hoy.
  - «Resumen del plan» añade la línea `- sha=$RELEASE_SHA`. Con ella se verifica en el run qué commit se calculó (CA7).
  - `create-release`, `rehearse-publish` y `publish-assets` no cambian: nunca corren en `workflow_run`.
- **D5 — `if` explícitos por evento.**
  - `build`: `(github.ref != 'refs/heads/main' || needs.plan-release.outputs.release == 'true')` pasa a `(github.event_name != 'workflow_run' || needs.plan-release.outputs.release == 'true')`.
  - `publish-release`: `github.ref == 'refs/heads/main'` pasa a `github.event_name == 'workflow_run'`.
  - «Resolver firma» e «Importar certificado de Windows»: `github.event_name == 'push'` pasa a `github.event_name != 'pull_request'`, de modo que se firma en tags y en `main` como hoy.
  - Se actualizan los comentarios de `build` (líneas 139-140 y 147).
  - Se mantiene la regla de `docs/empaquetado.md`: `!cancelled()` y `result == 'success'` explícitos.
- **D6 — `concurrency` sin cambios.** En `workflow_run`, `github.ref` vale `refs/heads/main` (W2), así que todos los runs de `main` siguen en el grupo `release-refs/heads/main`, de uno en uno y sin cancelar el que está en curso, como hoy. Consecuencia aceptada: un run que no pasa la puerta (CI roja o cancelada) puede sustituir en la cola a un run pendiente con CI verde. No se pierde nada, porque `release-plan.mjs` calcula desde el último tag y el siguiente commit con CI verde acumula esos cambios. Ver Riesgos.
- **D7 — Permisos sin cambios.** El `contents: read` a nivel de workflow y los permisos por job ya son mínimos. `workflow_run` no necesita `actions: read`: no se descargan artefactos del run de CI, solo los del propio run de Release.
- **D8 — Acoplamiento al nombre `CI`.** Se añade sobre `name: CI` de `ci.yml` un comentario de una línea: «release.yml lo usa en workflow_run: no renombrar sin cambiar allí» (W7).

### Cómo se valida sin publicar

- **En el PR.** `release.yml` está en los paths del `pull_request`, así que Release corre en modo PR con el `release.yml` de la rama. Valida la nueva condición de `plan-release` en PR, la firma `skipped` y el ensayo. La rama de `workflow_run` **no se puede ejecutar en el PR** (W1).
- **En el merge.** Los commits del plan son `ci:` y `docs:`, y ninguno sube versión (R9, plan 016). El merge hace un `push` a `main`:
  - `CI` corre solo en Windows;
  - no se crea ningún run de Release por `push`, porque el `release.yml` del commit fusionado ya no tiene `push.branches`;
  - al terminar `CI`, el `release.yml` nuevo de `main` arranca por `workflow_run`. «Plan de release» informa `release=false` y `sha=<sha del merge>`, y «Instaladores (windows)» y «Publicar release» salen `skipped`.

  Ese es el ensayo real del camino positivo.
- **Camino negativo (opcional, sin riesgo).** Se relanza el run de CI del merge y se cancela. Release debe arrancar con `conclusion == 'cancelled'` y dejar los seis jobs `skipped`.
- **Sintaxis:** `actionlint` no está instalado (memoria larga: **limitacion-documentada**). La validación de sintaxis queda para el run del PR.

## Criterios de aceptación

- **CA1 — CI solo en Windows.** Dado `ci.yml` tras T1, cuando se ejecuta `rg -n "macos" .github/workflows/ci.yml`, entonces no devuelve nada. Y `rg -n "os: \[windows-latest\]$" .github/workflows/ci.yml` devuelve exactamente 1 línea.
- **CA2 — CI del PR termina.** Dado el PR de la rama, cuando termina el workflow `CI`, entonces `gh pr checks <PR>` muestra «Quality gate (windows-latest)» en `pass` y ningún check con `macos` en el nombre. Y `gh pr view <PR> --json mergeStateStatus` devuelve `CLEAN`, o `UNSTABLE` solo por checks ajenos a CI, que se anotan.
- **CA3 — Sin checks requeridos de macOS.** Dado el repositorio, cuando el orchestrator ejecuta `gh api repos/{owner}/{repo}/rules/branches/main` y `gh api repos/{owner}/{repo}/branches/main/protection`, entonces la primera no lista ningún `required_status_checks` con contexto `Quality gate (macos-latest)`, y la segunda devuelve 404 o no lo incluye. Si lo incluye, se informa al usuario antes del merge (P2).
- **CA4 — Disparadores de Release.** Dado `release.yml` tras T2, entonces:
  - `on` tiene exactamente `pull_request` (con los mismos 17 paths que hoy), `push` con solo `tags: ["v*"]`, y `workflow_run` con `workflows: [CI]`, `types: [completed]` y `branches: [main]`;
  - `rg -n "branches: \[main\]" .github/workflows/release.yml` devuelve 1 línea, la de `workflow_run`.
- **CA5 — Puerta de CI verde.** Dado el `if` de `plan-release`, entonces es exactamente la expresión de D3, que exige a la vez `conclusion == 'success'`, `event == 'push'`, `head_branch == 'main'` y `head_repository.full_name == github.repository`.
- **CA6 — Ningún uso de `GITHUB_SHA` ni de `event_name == 'push'`.** Dado `release.yml`, cuando se ejecuta `rg -n "GITHUB_SHA|github\.sha\b|event_name == 'push'|github\.ref == 'refs/heads/main'|github\.ref != 'refs/heads/main'" .github/workflows/release.yml`, entonces solo devuelve las 3 líneas de `env` con `${{ github.event.workflow_run.head_sha || github.sha }}`: dos `RELEASE_SHA` («Calcular versión y notas» y «Publicar») y un `SHA` («Resumen del plan»), según D4 y T2.4.
- **CA7 — Checkout y SHA validados.** Dado `release.yml`, entonces:
  - `rg -c "ref: \$\{\{ github.event.workflow_run.head_sha \}\}" .github/workflows/release.yml` devuelve `3` (`plan-release`, `build` y `publish-release`);
  - `release-plan.mjs` recibe `--sha "$RELEASE_SHA"` y `gh release create` recibe `--target "$RELEASE_SHA"`;
  - «Resumen del plan» escribe `- sha=$RELEASE_SHA`.
- **CA8 — Release en modo PR sin cambios.** Dado el PR, que toca `release.yml`, cuando termina el workflow `Release`, entonces:
  - «Plan de release», «Instaladores (windows)» y «Ensayo de publicación» terminan en `success`;
  - «Borrador de release», «Publicar release» y «Subir instaladores y SHA256SUMS» terminan en `skipped`;
  - en «Instaladores (windows)», «Resolver firma» e «Importar certificado de Windows» salen `skipped`;
  - el resumen de «Plan de release» incluye `sha=` con el SHA del merge commit del PR (`github.sha`).
- **CA9 — Release de `main` tras CI verde, con el SHA correcto.** Dado el merge del PR en `main` (commit `M`), entonces:
  - `gh run list --workflow Release --branch main --limit 5 --json event,headSha,createdAt,conclusion` no contiene ningún run con `event == "push"` para `M`;
  - contiene uno con `event == "workflow_run"` cuyo `createdAt` es posterior al `updatedAt` del run de CI de `M` (`gh run list --workflow CI --branch main --limit 1 --json headSha,conclusion,updatedAt`, con `conclusion == "success"` y `headSha == M`);
  - en ese run, «Plan de release» termina en `success` con `release=false` y `sha=M` en el resumen, y «Instaladores (windows)» y «Publicar release» salen `skipped`;
  - `gh release list --limit 1` no muestra ninguna release nueva y `git ls-remote --tags origin` no tiene tags nuevos.
- **CA10 — Sin puerta, sin release (opcional, el orchestrator con el OK del usuario).** Dado un re-run del CI de `M` cancelado a mano (`gh run rerun <id>` y luego `gh run cancel <id>`), cuando arranca Release por `workflow_run` con `conclusion == "cancelled"`, entonces sus seis jobs salen `skipped` y el run no publica nada. Si no se hace, se anota que el camino negativo queda verificado solo estáticamente (CA5).
- **CA11 — Documentación al día.** Dados los ficheros tras T1 y T3, entonces:
  - `rg -n "macOS" docs/GOVERNANCE.md` no devuelve la fila de CI;
  - `docs/checklist-prueba-mac.md` y `docs/MVP.md:126` dicen que la CI solo corre en Windows y que macOS solo se compila en los tags `v*`;
  - `docs/empaquetado.md` describe el disparador `workflow_run`, la puerta de D3, el `head_sha` (D4), la firma con `event_name != 'pull_request'`, el efecto en la concurrencia (D6) y cómo relanzar tras una CI roja (W8).
- **CA12 — Gate en verde.** Al final de cada tarea, `node scripts/quality-gate.mjs` termina con código 0.

## Tareas

> Los workflows no tienen tests ejecutables en el repo: ningún script ni `*.test.mjs` lee `.github/workflows` (plan 040, Contexto), y R3 impide probar la evaluación real de expresiones de GitHub sin red. Las **comprobaciones** de cada tarea hacen de tests: son órdenes deterministas sobre los ficheros y no usan red. La validación real son los runs del PR y del merge (CA2, CA8, CA9 y CA10), y la hace el orchestrator. Ver P4.

### T1 — Quitar macOS de la matriz de CI y actualizar sus referencias
- **Estado:** hecha
- **Ficheros/módulos:** `.github/workflows/ci.yml`, `docs/GOVERNANCE.md`, `docs/checklist-prueba-mac.md`, `docs/MVP.md`
- **Depende de:** —
- **Cubre:** CA1, CA2, CA11 (parcial), CA12
- **Commit previsto:** `ci: quita macOS de la matriz de la CI`
- **Subtareas:**
  - [x] T1.1 En `ci.yml`, cambiar `os: [windows-latest, macos-latest]` por `os: [windows-latest]` (D1). No se toca nada más del job.
  - [x] T1.2 En `docs/GOVERNANCE.md` §1, cambiar la fila «CI» a «PRs con gate en rojo en Windows». No se toca R3 («Mismo resultado en Windows y macOS»), que es una regla de código.
  - [x] T1.3 En `docs/checklist-prueba-mac.md:3`, cambiar «macOS solo se verifica en la CI (arquitecturas universales y firma ad hoc)» por «macOS solo se compila en el build de los tags `v*` de `release.yml` (arquitecturas universales y firma ad hoc); la CI de PR y `main` corre solo en Windows (plan 041)».
  - [x] T1.4 En `docs/MVP.md:126`, añadir al final de la decisión 4: «Sin runner de macOS disponible, la CI corre solo en Windows desde el plan 041; macOS solo se compila en los tags `v*`.»
- **Comprobaciones:**
  | Comprobación | Entrada | Resultado esperado |
  |---|---|---|
  | `ci_sin_macos` | `rg -n "macos" .github/workflows/ci.yml` | sin salida |
  | `ci_matriz_windows` | `rg -c "os: \[windows-latest\]$" .github/workflows/ci.yml` | `1` |
  | `ci_nombre_job_intacto` | `rg -c "name: Quality gate \(\$\{\{ matrix.os \}\}\)" .github/workflows/ci.yml` | `1` |
  | `ci_diff_una_linea` | `git diff main --numstat -- .github/workflows/ci.yml` | `1	1	.github/workflows/ci.yml` |
  | `governance_ci_sin_macos` | `rg -n "^\| CI \|.*macOS" docs/GOVERNANCE.md` | sin salida |
  | `checklist_sin_ci_macos` | `rg -n "solo se verifica en la CI" docs/checklist-prueba-mac.md` | sin salida |
  | `mvp_menciona_041` | `rg -n "plan 041" docs/MVP.md` | 1 línea, en la decisión 4 |
  | `gate_verde_t1` | `node scripts/quality-gate.mjs` | código 0 |

### T2 — Release de `main` por `workflow_run` tras CI verde
- **Estado:** pendiente
- **Ficheros/módulos:** `.github/workflows/release.yml`, `.github/workflows/ci.yml` (solo el comentario de D8)
- **Depende de:** T1
- **Cubre:** CA4, CA5, CA6, CA7, CA8, CA9, CA10, CA12
- **Commit previsto:** `ci(release): publica la release de main solo tras la CI en verde`
- **Subtareas:**
  - [ ] T2.1 `on`: quitar `branches: [main]` de `push` (queda `push: tags: ["v*"]`) y añadir `workflow_run` según D2. `pull_request` y sus paths no cambian.
  - [ ] T2.2 `plan-release.if`: sustituir por la expresión de D3. Añadir encima un comentario de una línea: «PR: ensayo. workflow_run: solo CI de main en verde, por push y del propio repo (no forks con rama main).»
  - [ ] T2.3 `ref: ${{ github.event.workflow_run.head_sha }}` en los `with:` del `actions/checkout@v7` de `plan-release`, `build` y `publish-release` (D4). Los demás inputs no cambian.
  - [ ] T2.4 Paso «Calcular versión y notas»: `env: RELEASE_SHA: ${{ github.event.workflow_run.head_sha || github.sha }}` y `--sha "$RELEASE_SHA"`. Paso «Resumen del plan»: añadir `SHA: ${{ github.event.workflow_run.head_sha || github.sha }}` a su `env` y la línea `echo "- sha=$SHA"` después de la de `tag`. Paso «Publicar»: `RELEASE_SHA` en su `env` (misma expresión) y `--target "$RELEASE_SHA"`.
  - [ ] T2.5 `build.if`: cambiar `github.ref != 'refs/heads/main'` por `github.event_name != 'workflow_run'` (D5). Actualizar el comentario de las líneas 139-140 («Cada needs se salta según el evento (create-release en PR y main, plan-release en tags y en main sin CI verde) …») y el de la línea 147 («En los PR y en main (workflow_run) solo Windows …»).
  - [ ] T2.6 «Resolver firma» e «Importar certificado de Windows»: `github.event_name == 'push'` pasa a `github.event_name != 'pull_request'` (D5). El resto de cada condición no cambia.
  - [ ] T2.7 `publish-release.if`: `github.ref == 'refs/heads/main'` pasa a `github.event_name == 'workflow_run'`. El resto no cambia.
  - [ ] T2.8 `ci.yml`: comentario de D8 sobre `name: CI`.
  - [ ] T2.9 Si `actionlint` está instalado, ejecutarlo sobre los dos ficheros y anotar el resultado en la sesión. Si no, anotarlo: la sintaxis se valida en el run del PR.
- **Comprobaciones:**
  | Comprobación | Entrada | Resultado esperado |
  |---|---|---|
  | `release_workflow_run` | leer `on:` | `workflow_run` con `workflows: [CI]`, `types: [completed]` y `branches: [main]` |
  | `release_push_solo_tags` | `rg -n "branches: \[main\]" .github/workflows/release.yml` | 1 línea, dentro de `workflow_run` |
  | `release_paths_intactos` | `git diff main -- .github/workflows/release.yml` y lectura del bloque `pull_request.paths` | sin cambios en los 17 paths |
  | `puerta_plan_release` | leer el `if` de `plan-release` | idéntico a D3, con las 5 condiciones de `workflow_run` |
  | `sin_github_sha_suelto` | `rg -n "GITHUB_SHA\|github\.sha\b" .github/workflows/release.yml` | solo las 3 líneas de `env` con `github.event.workflow_run.head_sha \|\| github.sha` (dos `RELEASE_SHA` y un `SHA`) |
  | `sin_event_push` | `rg -n "event_name == 'push'" .github/workflows/release.yml` | sin salida |
  | `sin_ref_main` | `rg -n "github\.ref (==\|!=) 'refs/heads/main'" .github/workflows/release.yml` | sin salida |
  | `checkout_head_sha` | `rg -c "ref: \$\{\{ github.event.workflow_run.head_sha \}\}" .github/workflows/release.yml` | `3` |
  | `release_plan_sha` | `rg -n -- "--sha \"\$RELEASE_SHA\"" .github/workflows/release.yml` | 1 línea |
  | `publicar_target_sha` | `rg -n -- "--target \"\$RELEASE_SHA\"" .github/workflows/release.yml` | 1 línea |
  | `resumen_con_sha` | `rg -n "sha=\$SHA" .github/workflows/release.yml` | 1 línea |
  | `firma_no_pr` | `rg -c "github.event_name != 'pull_request'" .github/workflows/release.yml` | `2` |
  | `build_if_explicito` | leer el `if` de `build` | contiene `github.event_name != 'workflow_run' \|\| needs.plan-release.outputs.release == 'true'` y conserva `!cancelled()` y los `result` de `create-release` y `plan-release` |
  | `publish_release_if` | leer el `if` de `publish-release` | empieza por `!cancelled() && github.event_name == 'workflow_run'` y conserva el resto |
  | `jobs_tags_intactos` | `git diff main -- .github/workflows/release.yml` en `create-release`, `rehearse-publish` y `publish-assets` | sin cambios |
  | `concurrency_intacta` | `rg -n "group: release-\$\{\{ github.ref \}\}" .github/workflows/release.yml` | 1 línea (D6) |
  | `comentario_nombre_ci` | `rg -n "workflow_run" .github/workflows/ci.yml` | 1 línea de comentario sobre `name: CI` |
  | `gate_verde_t2` | `node scripts/quality-gate.mjs` | código 0 |

### T3 — Documentar la release tras CI en `docs/empaquetado.md`
- **Estado:** pendiente
- **Ficheros/módulos:** `docs/empaquetado.md`
- **Depende de:** T2
- **Cubre:** CA11, CA12
- **Commit previsto:** `docs(empaquetado): release de main tras la CI en verde`
- **Subtareas:**
  - [ ] T3.1 «Disparadores» (línea 29): sustituir `push` a `main` por `workflow_run` sobre `CI` (`completed`, rama `main`). Explicar en una frase que el `release.yml` que corre es siempre el de `main` (W1).
  - [ ] T3.2 Tabla de modos, fila `main`: el disparo pasa a ser «CI de `main` terminada»; añadir «solo si la CI del commit terminó en `success`».
  - [ ] T3.3 Nueva viñeta **Puerta de CI** tras la tabla. Resume D3 y W3-W5: qué exige la condición, por qué exige `event == 'push'` y el repositorio propio (forks con rama `main`), y que con CI roja o cancelada el run queda con todos los jobs `skipped`. Añade el acoplamiento al nombre `CI` (W7/D8).
  - [ ] T3.4 «Job `plan-release`»: `--sha` con `github.event.workflow_run.head_sha` en `main` (`github.sha` en PR). Por qué: `GITHUB_SHA` es el último commit de `main`, no el validado (W2). Checkout con `ref` al mismo SHA y el resumen incluye `sha`.
  - [ ] T3.5 «Job `build`»: la frase «En `main`, `build` solo corre si…» pasa a nombrar `workflow_run`. Añadir que el checkout usa el `head_sha`.
  - [ ] T3.6 «Job `publish-release»`: `--target` con el `head_sha` en lugar de `"$GITHUB_SHA"`, y la condición con `event_name == 'workflow_run'`.
  - [ ] T3.7 «Firma» (línea 92): la condición pasa a ser `github.event_name != 'pull_request'` (tags `v*` y `workflow_run` de `main`).
  - [ ] T3.8 «Concurrencia» (línea 88): con `workflow_run`, `github.ref` es `refs/heads/main`, así que el grupo no cambia. Un run sin puerta puede sustituir a uno pendiente, y el siguiente commit con CI verde acumula sus cambios (D6).
  - [ ] T3.9 «Relanzar un run de `main`»: añadir «Si la CI de `main` falló por un fallo intermitente, se relanza **la CI**, no la Release. Al terminar en verde dispara la Release del mismo SHA (W8).» y que relanzar la Release conserva el `head_sha` original.
  - [ ] T3.10 «Camino normal: el merge», paso 2: «Al fusionar la PR en `main` y terminar la CI en verde, el run de `Release`…».
- **Comprobaciones:**
  | Comprobación | Entrada | Resultado esperado |
  |---|---|---|
  | `doc_workflow_run` | `rg -c "workflow_run" docs/empaquetado.md` | ≥ 4 (disparadores, puerta, plan-release, firma) |
  | `doc_head_sha` | `rg -n "head_sha" docs/empaquetado.md` | ≥ 2 líneas (`plan-release` y `publish-release`) |
  | `doc_sin_github_sha_main` | `rg -n "GITHUB_SHA" docs/empaquetado.md` | solo en la explicación de W2, nunca como valor de `--sha`/`--target` |
  | `doc_sin_push_main` | `rg -n "\`push\` a \`main\`" docs/empaquetado.md` | sin salida |
  | `doc_firma_condicion` | `rg -n "event_name != 'pull_request'" docs/empaquetado.md` | 1 línea, en «Firma» |
  | `doc_relanzar_ci` | `rg -n "se relanza \*\*la CI\*\*" docs/empaquetado.md` | 1 línea |
  | `gate_verde_t3` | `node scripts/quality-gate.mjs` | código 0 |

### Validación tras el push (orchestrator, no es tarea del developer)

1. **Antes de abrir el PR:** CA3, que comprueba si hay checks requeridos de macOS.
2. **En el PR:** CA2 y CA8 (`gh pr checks`, `gh run view <id> --json jobs` y el resumen de «Plan de release»).
3. **Tras el merge (`M`):** CA9 con los comandos indicados. Si Release no arranca a los 10 minutos de terminar la CI verde de `M`, se revisa en Actions › Release que no haya un run con error de sintaxis (W1: el error solo se ve en `main`) y se abre una issue.
4. **Opcional, con el OK del usuario:** CA10.
5. Si algo falla antes del merge, se corrige en esta rama. Si falla después, en una rama `fix/NNN-…` con su plan.

## Fuera de alcance

- Quitar o cambiar macOS en la matriz de `build` de los tags `v*` (P2): `release.yml` lo sigue pidiendo en tags, el único camino del `.dmg`.
- Que el modo PR de Release o los tags `v*` esperen a la CI (P3).
- Cambiar `concurrency` de `ci.yml` o de `release.yml` (D6).
- Un workflow manual (`workflow_dispatch`) de CI en macOS (P1).
- Un test o script que valide los workflows (P4).
- Activar la protección de rama o un ruleset en `main` (#196 está cerrada).
- `persist-credentials: false` en `ci.yml` (P2 del plan 040, sigue aparte).
- Tocar planes cerrados o `docs/MVP.md:87` (fase 0 histórica).

## Riesgos

| Riesgo | Mitigación |
|---|---|
| El código `cfg(target_os = "macos")` y el test `quarantine_real_macos_limpia_atributo` dejan de compilarse y ejecutarse en cada PR, y una rotura de macOS solo se ve en un tag `v*` | Es el coste de no tener runner. Hoy esos jobs ya no terminan, así que tampoco validan nada. Queda documentado en `checklist-prueba-mac.md` y `MVP.md` (T1). P1 ofrece una verificación manual cuando haya runner |
| Un error de sintaxis o de expresión en `workflow_run` solo se ve tras el merge, porque el `release.yml` de la rama no se ejecuta con ese evento (W1) | El modo PR valida la sintaxis del fichero entero (CA8). El merge del propio plan es un commit sin release (`ci`/`docs`), así que un fallo no publica nada. CA9 lo comprueba en el primer run, y la validación (paso 3) fija qué hacer si no arranca |
| Una CI de `main` de un fork con rama `main` dispara Release con secretos (W4/W5) | La puerta de D3 exige `event == 'push'` y `head_repository.full_name == github.repository`. Sin ella no corre ningún job, ni siquiera el checkout. `checkout@v7` también rechaza código de PR de forks en `workflow_run` (W9) |
| Se firma o publica un commit distinto del validado, porque `GITHUB_SHA` es el último commit de `main` (W2) | D4: `ref` y `RELEASE_SHA` toman el `head_sha` en los tres jobs. Lo comprueban CA6, CA7 y CA9 (`sha=M`) |
| Se deja de firmar en `main` porque `event_name` ya no es `push` | D5 cambia las dos condiciones a `!= 'pull_request'`. Lo comprueba `firma_no_pr`. Hoy no hay certificados y la ruta firmada nunca se ha probado (`docs/empaquetado.md`), así que en la práctica sigue siendo `unsigned` |
| Un run sin puerta (CI roja o cancelada) sustituye en la cola a un run pendiente con CI verde (D6), y la release se retrasa hasta el siguiente commit en verde | `release-plan.mjs` calcula desde el último tag y acumula todos los commits, así que no se pierde ninguno. Se documenta en T3.8. Si molesta, se puede separar el grupo de los runs sin puerta en otro plan |
| Alguien renombra el workflow `CI` y Release deja de dispararse en silencio (W7) | Comentario en `ci.yml` (D8) y viñeta en `empaquetado.md` (T3.3) |
| Un run antiguo de Release (re-run de una CI vieja) calcula una versión que ya existe | Ya está cubierto: `plan-release` falla con «la versión calculada … no supera el tag existente» sin publicar (`docs/empaquetado.md`, «Relanzar») |
| La release de `main` tarda más, porque espera a la CI (build de Windows) | Es el objetivo. El retraso es el tiempo de la CI, unos minutos |
| macOS sigue en la matriz de tags `v*` y un tag también se quedaría en cola | Fuera de alcance (P2). El tag lo crea una persona y puede cancelar el job. `publish-assets` exige `.dmg`, así que no se publicaría un borrador incompleto |

## Preguntas abiertas

- **P1 — ¿Verificación manual de macOS?** Un workflow `ci-macos.yml` con solo `workflow_dispatch` permitiría lanzar el quality gate en `macos-latest` a mano cuando haya runner, sin bloquear nada.
  - (a) **Por defecto:** no se hace en este plan. Se puede hacer en otro plan si algún día hay runner.
  - (b) Añadirlo como T1.5, unas 30 líneas que duplican el job de `ci.yml` con `os: macos-latest`.
- **P2 — ¿Hay checks requeridos de macOS en GitHub, y qué hacer con macOS en los tags?** Si el repo tiene un check requerido «Quality gate (macos-latest)», que no se puede ver desde el código, el usuario lo quita en Settings antes del merge (CA3). Para los tags:
  - (a) **Por defecto:** los tags `v*` siguen pidiendo macOS (único camino del `.dmg`).
  - (b) Quitar macOS también de los tags en otro plan, aceptando que no habrá `.dmg`.
- **P3 — ¿Debe esperar también el modo PR de Release a la CI?**
  - (a) **Por defecto:** no. Es un ensayo sin escritura, y esperar retrasaría el feedback del PR. `workflow_run` de un `pull_request` además corre con privilegios y obligaría a filtrar forks.
  - (b) Sí, en otro plan.
- **P4 — ¿Guardia automática sobre `release.yml`?** Por ejemplo, un `node:test` que lea el fichero y compruebe:
  - que no hay `GITHUB_SHA` fuera de `RELEASE_SHA`;
  - que no hay `event_name == 'push'`;
  - que hay tres `ref: … head_sha`.

  Opciones:
  - (a) **Por defecto:** no. Leer `.github/` desde un test choca con R3 (ficheros fuera de un temporal) y el plan 040 ya lo descartó (su P3).
  - (b) Añadirlo como T4.
