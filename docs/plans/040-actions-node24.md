# 040 — Actions de GitHub en Node 24

- **Tipo:** chore
- **Estado:** hecho (aprobado por el usuario el 2026-12-16 con las opciones por defecto de P1–P3)
- **Rama:** chore/040-actions-node24
- **Fase del roadmap:** mantenimiento de CI posterior al MVP ([docs/MVP.md](../MVP.md), sección 4). No toca la app.

## Objetivo

Que los runs de CI y de release dejen de mostrar el aviso «Node.js 20 is deprecated» y no se rompan cuando GitHub retire Node 20 de los runners. Para eso se suben las actions oficiales a su versión mayor actual, que corre en Node 24, sin cambiar lo que hacen los workflows.

## Contexto

### El aviso

Los jobs «Plan de release», «Instaladores (windows)» y «Publicar release» de `release.yml` muestran:

> Node.js 20 is deprecated. The following actions target Node.js 20 but are being forced to run on Node.js 24: actions/checkout@v4, actions/setup-node@v4, actions/upload-artifact@v4 / actions/download-artifact@v4.

Referencia: <https://github.blog/changelog/2025-09-19-deprecation-of-node-20-on-github-actions-runners/>.

### Usos actuales

| Fichero | Action | Líneas | Inputs que usamos |
|---|---|---|---|
| `ci.yml` | `actions/checkout@v4` | 21 | `fetch-depth: 0` (sin `persist-credentials`) |
| `ci.yml` | `actions/setup-node@v4` | 25 | `node-version: 24` |
| `ci.yml` | `Swatinem/rust-cache@v2` | 48 | — |
| `release.yml` | `actions/checkout@v4` | 46, 93, 151, 308, 379 | `fetch-depth: 0` (46, 93), `persist-credentials: false` (todas) |
| `release.yml` | `actions/setup-node@v4` | 51, 98, 155, 312, 383 | `node-version: 24` |
| `release.yml` | `actions/upload-artifact@v4` | 128, 292 | `name`, `path` (un directorio), `if-no-files-found: error` |
| `release.yml` | `actions/download-artifact@v4` | 316, 321 (por `name`, en `publish-release`), 387 (`pattern: instaladores-*` + `merge-multiple: true`, en `publish-assets`) | `name`/`pattern`, `path`, `merge-multiple` |
| `release.yml` | `Swatinem/rust-cache@v2` | 167 | — |
| `release.yml` | `tauri-apps/tauri-action@v1` | 229 | `projectPath`, `tauriScript`, `args`, `uploadUpdaterJson` |

### Versiones verificadas (2026-12-16, `runs.using` leído del `action.yml` de cada tag mayor)

| Action | Hoy | Primera mayor en Node 24 | Mayor actual (última) | `runs.using` de la elegida | Elegida |
|---|---|---|---|---|---|
| `actions/checkout` | v4 (node20) | v5 | v7 (v7.0.1) | `node24` | **`@v7`** |
| `actions/setup-node` | v4 (node20) | v5 | v7 (v7.2.0) | `node24` | **`@v7`** |
| `actions/upload-artifact` | v4 (node20) | v6 (v5 solo «soporta» Node 24) | v7 (v7.0.2) | `node24` | **`@v7`** |
| `actions/download-artifact` | v4 (node20) | v7 (v6 solo «soporta» Node 24) | v8 (v8.0.2) | `node24` | **`@v8`** |
| `Swatinem/rust-cache` | v2 | — | v2 | `node24` (ya) | sin cambio |
| `tauri-apps/tauri-action` | v1 | — | v1 | `node24` (ya) | sin cambio |

Fuentes: `https://raw.githubusercontent.com/<repo>/<tag>/action.yml`, los README y las páginas de releases de [checkout](https://github.com/actions/checkout/releases), [setup-node](https://github.com/actions/setup-node/releases), [upload-artifact](https://github.com/actions/upload-artifact/releases) y [download-artifact](https://github.com/actions/download-artifact/releases). `rust-cache@v2` y `tauri-action@v1` ya corren en Node 24 y por eso no salen en el aviso.

Todas las versiones nuevas exigen Actions Runner ≥ 2.327.1. Los runners hospedados (`ubuntu-latest`, `windows-latest`, `macos-latest`) ya lo cumplen. No usamos runners propios.

### Cambios incompatibles de cada salto y efecto en nuestro uso

**`actions/checkout` v4 → v7**
- v5: pasa a Node 24. Sin efecto.
- v6: con `persist-credentials: true`, el token ya no se guarda en `.git/config`, sino en un fichero aparte bajo `$RUNNER_TEMP`, y `git fetch` y `git push` siguen funcionando. Solo afecta a `ci.yml`, que no pone `persist-credentials` y por tanto usa el valor por defecto, `true`. Ningún paso de `ci.yml` hace `git fetch` ni `git push`: el paso R9 solo lee `git log` del rango ya descargado con `fetch-depth: 0`. En `release.yml` todos los checkout llevan `persist-credentials: false`, así que el cambio no les afecta. `scripts/` no ejecuta `git fetch` ni `git push` en CI (`release-plan.mjs` y `check-release-tag.mjs` solo leen log y tags).
- v7: se niega a hacer checkout de PR de forks con `pull_request_target` o `workflow_run` salvo con `allow-unsafe-pr-checkout: true`. No usamos esos eventos: los dos workflows usan `pull_request` y `push`. Sin efecto. El paso a ESM es interno.
- Los inputs que usamos (`fetch-depth`, `persist-credentials`) no cambian.

**`actions/setup-node` v4 → v7**
- v5: pasa a Node 24 y activa la **caché automática** si no hay input `cache`.
- v6: la caché automática se limita a npm y solo se activa si un `package.json` declara npm en `packageManager` o en `devEngines.packageManager` (input `package-manager-cache`, por defecto `true`). Se retira `always-auth`, que no usamos.
- v7: deja de exportar un `NODE_AUTH_TOKEN` ficticio cuando hay `registry-url`. No usamos `registry-url`. Sin efecto.
- **Hoy la caché automática no se activa:** no hay `package.json` en la raíz, y `ui/package.json` no tiene `packageManager` ni `devEngines`. Pero se activaría sola si alguien añade ese campo, y el README de setup-node recomienda `package-manager-cache: false` en workflows con privilegios elevados. Ver D2.

**`actions/upload-artifact` v4 → v7**
- v5 y v6: Node 24. v7: input nuevo `archive` (por defecto `true`, comprime como hoy) y paso a ESM.
- `name`, `path` e `if-no-files-found: error` funcionan igual. Los artefactos siguen siendo inmutables, y dos subidas con el mismo nombre en un run siguen fallando, igual que en v4 (cada plataforma de la matriz sube `instaladores-<plataforma>`).
- Los ficheros ocultos siguen excluidos por defecto. `$RUNNER_TEMP/dist` y `$RUNNER_TEMP/notas` no tienen ficheros ocultos. Sin efecto.

**`actions/download-artifact` v4 → v8**
- v5: una descarga **por ID** de un único artefacto se extrae directamente en `path`. Nosotros descargamos por `name` y por `pattern`, no por ID. Por `name`, el artefacto ya se extraía directamente en `path` desde v4. Sin efecto.
- v6 y v7: Node 24.
- v8: (a) `digest-mismatch` vale por defecto `error`, así que si el hash descargado no coincide, el paso falla. Es más estricto y lo aceptamos. (b) Antes de descomprimir, mira el `Content-Type`, e input `skip-decompress` (por defecto `false`). Nuestros artefactos se suben comprimidos (`archive` por defecto), así que se descomprimen como hoy. (c) Paso a ESM.
- `pattern` + `merge-multiple: true` (`publish-assets`) funcionan igual: todos los artefactos que casan se extraen juntos en `path`.
- El README de download-artifact v8 documenta la compatibilidad con artefactos de `upload-artifact@v7`.

### Scripts o tests que validan los workflows

No hay ninguno. `rg` sobre `scripts/`, `.githooks/`, `.claude/hooks/`, `crates/`, `src-tauri/` y `ui/src/` no encuentra referencias a `.github/workflows`, `uses:` ni versiones de actions. `node scripts/check-bundle.mjs` solo valida `tauri*.conf.json`. No hay que actualizar nada de eso.

Documentación con versiones: `docs/empaquetado.md` solo nombra `Swatinem/rust-cache@v2` y `tauri-apps/tauri-action@v1`, que no cambian. Los planes cerrados (000, 003, 010…) citan `@v4`, pero no se tocan (memoria larga: **fuera-de-alcance-respetado**).

### Cómo se valida `release.yml` sin publicar

- Al tocar `.github/workflows/release.yml`, el PR dispara `release.yml` en modo PR: corren `plan-release` (checkout, setup-node, `upload-artifact` de `notas-release`) y `build` de Windows (checkout, setup-node, `upload-artifact` de `instaladores-windows`). Los jobs de escritura (`create-release`, `publish-release`, `publish-assets`) salen `skipped`, así que **nunca se ejecuta `download-artifact`** en un PR.
- Para probar `download-artifact@v8` sin publicar, el plan añade un job de solo lectura, «Ensayo de publicación», que en PR repite la parte sin escritura de `publish-release` y `publish-assets`: descarga por `name` y por `pattern` + `merge-multiple`, ejecuta `release-artifacts.mjs merge` y comprueba los ficheros. No llama a `gh` ni tiene token de escritura (T2, D3, P1).
- El merge a `main` con commits `ci:` no publica release, porque `ci` no sube versión (R9, plan 016). En `main` solo corre `plan-release` (`release=false`), y con él se comprueba también que el aviso ha desaparecido.
- Para leer las anotaciones de un job: `gh run view <run-id> --json jobs --jq '.jobs[] | [.name, .databaseId] | @tsv'` y, por cada `databaseId`, `gh api repos/{owner}/{repo}/check-runs/<databaseId>/annotations --jq '.[].message'`.

### Decisiones del plan

- **D1 — Mayor actual, no la mínima en Node 24.** Se fija la última mayor de cada action (`checkout@v7`, `setup-node@v7`, `upload-artifact@v7`, `download-artifact@v8`), por tag mayor, igual que hoy. Los cambios incompatibles entre la mínima en Node 24 y la última no afectan a nuestro uso (ver arriba), y así se evita otro salto a corto plazo. Fijar por SHA queda fuera de alcance.
- **D2 — `package-manager-cache: false` en todos los `setup-node` de `release.yml`.** `create-release`, `publish-release` y `publish-assets` tienen `contents: write`, y `build` genera los instaladores. Una caché de npm restaurada en esos jobs es un vector de envenenamiento de caché, y hoy no aporta nada porque la caché no está activa. En `ci.yml` se deja el valor por defecto: sin permisos de escritura declarados ni publicación, y hoy la caché tampoco se activa. Así no cambia el comportamiento actual de ninguno de los dos.
- **D3 — Job «Ensayo de publicación» permanente, solo en PR.** `needs: [plan-release, build]`, `if: ${{ !cancelled() && github.event_name == 'pull_request' && needs.plan-release.result == 'success' && needs.build.result == 'success' }}` (regla de `docs/empaquetado.md`: `!cancelled()` y `result == 'success'` explícitos), `runs-on: ubuntu-latest` y `permissions: contents: read`. Sin `npm ci`, toolchain de Rust ni `gh`. Así cada PR que toque el empaquetado ensaya la descarga de artefactos, también en futuras subidas de versión. Si el usuario prefiere no dejarlo, ver P1.
- **D4 — Sin `persist-credentials: false` en `ci.yml`.** Hoy no lo lleva, y añadirlo es un endurecimiento ajeno al aviso. Ver P2.

## Criterios de aceptación

- **CA1 — Sin actions en Node 20.** Dada la rama tras T1 y T2, cuando se ejecuta `rg -n "actions/(checkout|setup-node|upload-artifact|download-artifact)@v[1-6]\b" .github/workflows`, entonces no devuelve nada. Y `rg -n "uses: actions/download-artifact@v7\b" .github/workflows` tampoco.
- **CA2 — Versiones exactas.** Dados los workflows, cuando se cuentan las coincidencias de cada `uses:`, entonces:
  - `ci.yml`: 1 de `actions/checkout@v7` y 1 de `actions/setup-node@v7`;
  - `release.yml`: 6 de `actions/checkout@v7` y 6 de `actions/setup-node@v7` (5 de hoy + 1 del ensayo), 2 de `actions/upload-artifact@v7` y 6 de `actions/download-artifact@v8` (3 de hoy + 3 del ensayo);
  - `Swatinem/rust-cache@v2` (1 en cada fichero) y `tauri-apps/tauri-action@v1` (1) siguen igual.
- **CA3 — Inputs conservados.** Dado `git diff main -- .github/workflows`, entonces en los `uses:` existentes solo cambia el número de versión y, en `release.yml`, se añade `package-manager-cache: false` bajo cada `setup-node`. `fetch-depth: 0`, `persist-credentials: false`, `name`, `pattern`, `merge-multiple: true`, `path` e `if-no-files-found: error` siguen en las mismas líneas lógicas. Fuera del job nuevo y de esos cambios, no hay más líneas en el diff.
- **CA4 — Caché de npm desactivada en release.** Dado `release.yml`, cuando se ejecuta `rg -c "package-manager-cache: false" .github/workflows/release.yml`, entonces devuelve `6`, igual que el número de `actions/setup-node@v7` del fichero. Y `rg -n "package-manager-cache" .github/workflows/ci.yml` no devuelve nada.
- **CA5 — CI verde.** Dado el PR de la rama, cuando termina el workflow `CI`, entonces los jobs «Quality gate (windows-latest)» y «Quality gate (macos-latest)» terminan en `success`.
- **CA6 — Release en modo PR verde.** Dado el mismo PR, que toca `release.yml`, cuando termina el workflow `Release`, entonces «Plan de release», «Instaladores (windows)» y «Ensayo de publicación» terminan en `success`, y «Borrador de release», «Publicar release» y «Subir instaladores y SHA256SUMS» en `skipped`.
- **CA7 — El ensayo prueba la descarga.** Dado el log de «Ensayo de publicación» en el PR, entonces:
  - `dist/` contiene exactamente un `*.msi`, un `*-setup.exe` y `SHA256SUMS.txt` tras `release-artifacts.mjs merge dist`;
  - `notas/release-notes.md` existe;
  - el directorio de la descarga por `pattern: instaladores-*` con `merge-multiple: true` contiene exactamente un `*.msi` y un `*-setup.exe`.

  Si falta algo, el job falla con un mensaje que nombra lo que falta.
- **CA8 — Sin aviso de Node 20.** Dado el run de `Release` del PR (CA6) y el de `CI` (CA5), cuando se leen las anotaciones de cada job con `gh api …/check-runs/<id>/annotations`, entonces ningún mensaje contiene `Node.js 20`. Se comprueba de nuevo en el run de `Release` de `main` tras el merge («Plan de release»). Los dos resultados se anotan en el PR o en la sesión.
- **CA9 — El merge no publica.** Dados commits de tipo `ci`/`docs` en la rama, cuando se fusiona en `main`, entonces «Plan de release» informa `release=false` y no se crea ninguna release ni tag.
- **CA10 — Gate en verde.** Al final de cada tarea, `node scripts/quality-gate.mjs` termina con código 0.

## Tareas

> Los workflows no tienen tests ejecutables en el repo (no hay ningún script que los valide, ver Contexto). Las «comprobaciones» de cada tarea hacen ese papel: órdenes deterministas sobre los ficheros, sin red. La validación real es el run del PR (CA5–CA8), que hace el orchestrator tras el push.

### T1 — Subir checkout y setup-node a v7 en los dos workflows
- **Estado:** hecha
- **Ficheros/módulos:** `.github/workflows/ci.yml`, `.github/workflows/release.yml`
- **Depende de:** —
- **Cubre:** CA1 (parcial), CA2 (parcial), CA3, CA4, CA10
- **Subtareas:**
  - [ ] T1.1 `ci.yml`: `actions/checkout@v4` → `@v7` y `actions/setup-node@v4` → `@v7`. Los inputs no cambian.
  - [ ] T1.2 `release.yml`: los 5 `actions/checkout@v4` → `@v7` y los 5 `actions/setup-node@v4` → `@v7`, con los inputs actuales.
  - [ ] T1.3 `release.yml`: añadir `package-manager-cache: false` bajo `with:` de cada `setup-node` (5), tras `node-version: 24` (D2).
  - [ ] T1.4 Si `actionlint` está instalado, ejecutarlo sobre los dos ficheros y anotar el resultado en la sesión. Si no lo está, anotarlo: la validación de sintaxis queda para el run del PR.
- **Comprobaciones:**
  | Comprobación | Entrada | Resultado esperado |
  |---|---|---|
  | `checkout_v7_ci` | `rg -c "uses: actions/checkout@v7$" .github/workflows/ci.yml` | `1` |
  | `setup_node_v7_ci` | `rg -c "uses: actions/setup-node@v7$" .github/workflows/ci.yml` | `1` |
  | `checkout_v7_release` | `rg -c "uses: actions/checkout@v7$" .github/workflows/release.yml` | `5` |
  | `setup_node_v7_release` | `rg -c "uses: actions/setup-node@v7$" .github/workflows/release.yml` | `5` |
  | `sin_checkout_setup_node_viejos` | `rg -n "actions/(checkout\|setup-node)@v[1-6]\b" .github/workflows` | sin salida |
  | `cache_npm_off_release` | `rg -c "package-manager-cache: false" .github/workflows/release.yml` | `5` |
  | `cache_npm_ci_intacto` | `rg -n "package-manager-cache" .github/workflows/ci.yml` | sin salida |
  | `credenciales_no_persistidas_intactas` | `rg -c "persist-credentials: false" .github/workflows/release.yml` | `5` (igual que en `main`) |
  | `fetch_depth_intacto` | `rg -c "fetch-depth: 0" .github/workflows/ci.yml .github/workflows/release.yml` | `ci.yml:1`, `release.yml:2` |
  | `diff_solo_versiones_t1` | `git diff main --stat -- .github/workflows` y lectura del diff | solo líneas `uses:` de checkout/setup-node y las 5 de `package-manager-cache: false` |
  | `gate_verde_t1` | `node scripts/quality-gate.mjs` | código 0 |

### T2 — Subir los artefactos (upload v7, download v8) y añadir el ensayo de publicación
- **Estado:** hecha
- **Ficheros/módulos:** `.github/workflows/release.yml`
- **Depende de:** T1
- **Cubre:** CA1, CA2, CA3, CA4, CA6, CA7, CA10
- **Subtareas:**
  - [ ] T2.1 Los 2 `actions/upload-artifact@v4` → `@v7`, con `name`, `path` e `if-no-files-found: error` intactos. No se añade `archive` (se usa el valor por defecto, `true`).
  - [ ] T2.2 Los 3 `actions/download-artifact@v4` → `@v8`, con `name`/`pattern`, `merge-multiple` y `path` intactos. No se añaden `digest-mismatch` ni `skip-decompress` (se usan los valores por defecto: `error` y `false`).
  - [ ] T2.3 Job nuevo `rehearse-publish`, con `name: Ensayo de publicación`, entre `build` y `publish-release`, configurado según D3. Pasos:
    1. `actions/checkout@v7` con `persist-credentials: false`;
    2. `actions/setup-node@v7` con `node-version: 24` y `package-manager-cache: false`;
    3. `actions/download-artifact@v8` con `name: instaladores-windows` y `path: dist`;
    4. `actions/download-artifact@v8` con `name: notas-release` y `path: notas`;
    5. `actions/download-artifact@v8` con `pattern: instaladores-*`, `merge-multiple: true` y `path: dist-patron`;
    6. `node scripts/release-artifacts.mjs merge dist`;
    7. un paso bash (`set -euo pipefail`, `shopt -s nullglob`) que comprueba:
       - exactamente un `dist/*.msi` y un `dist/*-setup.exe`;
       - `dist/SHA256SUMS.txt`;
       - `notas/release-notes.md`;
       - exactamente un `dist-patron/*.msi` y un `dist-patron/*-setup.exe`.

       Cada fallo imprime `se esperaba un <patrón> en <dir>, hay N` o `falta <fichero>`, con el mismo estilo que los pasos actuales.
  - [ ] T2.4 Comentario de una línea sobre el job: «Solo en PR: ensaya la descarga de artefactos de publish-release y publish-assets, sin token de escritura ni gh».
- **Comprobaciones:**
  | Comprobación | Entrada | Resultado esperado |
  |---|---|---|
  | `upload_v7` | `rg -c "uses: actions/upload-artifact@v7$" .github/workflows/release.yml` | `2` |
  | `download_v8` | `rg -c "uses: actions/download-artifact@v8$" .github/workflows/release.yml` | `6` |
  | `checkout_setup_node_con_ensayo` | `rg -c "uses: actions/(checkout\|setup-node)@v7$" .github/workflows/release.yml` | `12` |
  | `cache_npm_off_con_ensayo` | `rg -c "package-manager-cache: false" .github/workflows/release.yml` | `6` |
  | `sin_actions_node20` | `rg -n "actions/(checkout\|setup-node\|upload-artifact\|download-artifact)@v[1-6]\b" .github/workflows` | sin salida |
  | `merge_multiple_conservado` | `rg -c "merge-multiple: true" .github/workflows/release.yml` | `2` (`publish-assets` + ensayo) |
  | `if_no_files_found_conservado` | `rg -c "if-no-files-found: error" .github/workflows/release.yml` | `2` |
  | `ensayo_sin_escritura` | leer el bloque `rehearse-publish` | `permissions: contents: read`; sin `gh `, `GH_TOKEN`, `secrets.`, `npm ci` ni `cargo` |
  | `ensayo_condicion_explicita` | leer el `if` de `rehearse-publish` | empieza por `!cancelled()`, exige `github.event_name == 'pull_request'` y `result == 'success'` de `plan-release` y `build` |
  | `ensayo_falla_si_falta` | revisión del paso de comprobación | cada uno de los 5 casos de T2.3.7 sale con `exit 1` y un mensaje que nombra el patrón o el fichero |
  | `gate_verde_t2` | `node scripts/quality-gate.mjs` | código 0 |

### T3 — Documentar el ensayo y las versiones en `docs/empaquetado.md`
- **Estado:** hecha
- **Ficheros/módulos:** `docs/empaquetado.md`
- **Depende de:** T2
- **Cubre:** CA10
- **Subtareas:**
  - [ ] T3.1 En «Workflow de release», tabla de modos, fila PR: añadir que también corre «Ensayo de publicación».
  - [ ] T3.2 En «Borrador de release y sumas de verificación», nueva viñeta **Job `rehearse-publish`** que resume D3: solo en PR, `contents: read`, sin `gh`, qué descarga y qué comprueba, y por qué existe (probar `download-artifact` sin publicar).
  - [ ] T3.3 En «Permisos», añadir `rehearse-publish` a los jobs de solo lectura y una frase: los `setup-node` de `release.yml` llevan `package-manager-cache: false` para que no se restaure una caché de npm en jobs con escritura o que generan instaladores (D2).
  - [ ] T3.4 Nota breve con las versiones mayores fijadas (`checkout@v7`, `setup-node@v7`, `upload-artifact@v7`, `download-artifact@v8`, `rust-cache@v2`, `tauri-action@v1`) y el requisito de Node 24 / runner ≥ 2.327.1.
- **Comprobaciones:**
  | Comprobación | Entrada | Resultado esperado |
  |---|---|---|
  | `doc_ensayo` | `rg -n "rehearse-publish" docs/empaquetado.md` | ≥ 2 líneas (job y permisos) |
  | `doc_cache_npm` | `rg -n "package-manager-cache" docs/empaquetado.md` | 1 línea |
  | `doc_versiones` | `rg -n "download-artifact@v8" docs/empaquetado.md` | 1 línea |
  | `gate_verde_t3` | `node scripts/quality-gate.mjs` | código 0 |

### Validación tras el push (orchestrator, no es tarea del developer)

1. Abrir el PR y esperar a `CI` y `Release`. Comprobar CA5, CA6 y CA7 con `gh pr checks` y el log del ensayo.
2. CA8: leer las anotaciones de cada job (ver Contexto) y comprobar que ninguna contiene `Node.js 20`.
3. Tras el merge, CA8 y CA9 sobre el run de `Release` en `main`.
4. Si algo falla, se abre una issue y se corrige en esta misma rama antes del merge.

## Fuera de alcance

- Fijar las actions por SHA o configurar Dependabot/Renovate para `github-actions`.
- Añadir `persist-credentials: false` al checkout de `ci.yml` (P2).
- Un script o test que valide las versiones de las actions (P3).
- Cambiar `node-version: 24` o el uso de `rust-cache`/`tauri-action`.
- Tocar planes cerrados que citan `@v4` (000, 003, 010…).
- Activar la caché de npm en CI.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| `download-artifact@v8` falla en `publish-release` o `publish-assets` (rutas, descompresión, `digest-mismatch`) y solo se descubre en una release real | El job «Ensayo de publicación» (T2) ejecuta en cada PR de empaquetado las tres formas de descarga que usan esos jobs. Si falla en una release real, el run queda en rojo **antes** de `gh release create`/`upload`, porque los pasos de comprobación van antes. Se reintenta el run sin publicar nada a medias |
| El flujo de tags (`create-release` + `publish-assets` con macOS) no se ensaya en el PR | El ensayo cubre `pattern` + `merge-multiple`, que es lo único de `publish-assets` que cambia. La matriz de macOS no cambia de actions salvo checkout, setup-node y upload. Se anota en la issue de seguimiento si el siguiente tag falla |
| `checkout@v6+` guarda las credenciales en `$RUNNER_TEMP` y algún paso de `ci.yml` dependía de `.git/config` | No hay ningún `git fetch` ni `git push` en `ci.yml` ni en los scripts que llama (comprobado con `rg`). Si falla el paso R9, se ve en CA5 |
| Una versión menor de una mayor nueva cambia el comportamiento | Se fija por tag mayor, como hoy. Ante una regresión se fija el tag menor anterior en el mismo PR |
| `setup-node` activa la caché de npm el día que alguien añada `packageManager` a `ui/package.json` | En `release.yml`, D2 la desactiva. En `ci.yml` se activaría, pero sin permisos de escritura ni publicación, y se vería en el log |
| El ensayo duplica la lista de comprobaciones de `publish-release` | Duplicación acotada (un paso bash) y documentada en T3. Extraerla a un script se puede hacer después si crece |
| El aviso persiste por otra action no listada | CA8 lee las anotaciones de todos los jobs. Si aparece otra, se identifica en el mensaje y se sube en esta rama |

## Preguntas abiertas

- **P1 — ¿Ensayo de publicación permanente?** Opciones:
  - (a) **por defecto:** job permanente solo en PR (D3);
  - (b) sin ensayo: `download-artifact@v8` se prueba por primera vez en la siguiente release real de `main`. Con (b) desaparece T2.3, CA7 y la parte de T3 sobre el ensayo, y CA2 pasa a 5/5/2/3.
- **P2 — ¿`persist-credentials: false` en `ci.yml`?** Hoy el token persiste (ahora en `$RUNNER_TEMP`) durante `npm ci` y el build, que ejecutan código de dependencias. El job no declara `permissions`, así que hereda los del repositorio. Opciones:
  - (a) **por defecto:** fuera de este plan, en una issue aparte;
  - (b) añadirlo en T1, una línea.
- **P3 — ¿Guardia automática de versiones?** Por ejemplo, un test `node:test` con una función pura que, dado el texto de un workflow, lista las actions por debajo de una mayor mínima, más un paso del gate que la aplique. Opciones:
  - (a) **por defecto:** no, Dependabot o una issue futura es mejor herramienta;
  - (b) añadirla como T4 en este plan.
