# 016 — Release automática en cada merge a main

- **Tipo:** feature
- **Estado:** hecho
- **Rama:** feat/016-release-por-merge
- **Fase del roadmap:** 7. Empaquetado ([docs/MVP.md](../MVP.md)), evolución del workflow de los planes 010 y 013

## Objetivo

Cada merge a `main` que traiga cambios visibles para el usuario (`feat`, `fix`, `perf`, `revert` o cambios incompatibles) publica sola una release de GitHub con los instaladores de Windows, su `SHA256SUMS.txt` y notas generadas a partir de los commits. La versión sale de esos commits. Un merge que solo trae documentación, tests o mantenimiento no publica nada.

## Contexto

### Punto de partida (revisado 2026-12-03 sobre `main` en `d768a43`)

- `.github/workflows/release.yml` (planes 010 y 013) tiene tres jobs:
  - `create-release` (solo tags `v*`, `contents: write`): valida el tag con `scripts/check-release-tag.mjs`, que exige `tag === "v" + versión de cargo metadata`, y crea o reutiliza un **borrador**.
  - `build` (matriz, `contents: read`, `persist-credentials: false`, sin token ni `releaseId`): Windows en los PR; Windows y macOS universal en los tags. Matriz calculada con `fromJSON` según `github.event_name == 'pull_request'`.
  - `publish-assets` (solo tags, `contents: write`): une los `SHA256SUMS-*.txt` y sube `.msi`, `-setup.exe`, `.dmg` y `SHA256SUMS.txt` al borrador con `--clobber`.
  - Los pasos de firma («Resolver firma», «Importar certificado de Windows») tienen `if: startsWith(github.ref, 'refs/tags/v')`.
  - Concurrencia: `group: release-${{ github.ref }}`, `cancel-in-progress: false`.
- Versión: `[workspace.package] version = "0.1.0"` en el `Cargo.toml` raíz, heredada por `src-tauri` y `crates/core`. `tauri.conf.json` no define `version` (la regla `version` de `check-bundle.mjs` lo prohíbe), así que Tauri la toma de Cargo. `ui/package.json` también dice `0.1.0`, pero Tauri no lo lee.
- La versión llega a la app compilada por `env!("CARGO_PKG_VERSION")` (`crates/core/src/about.rs`, que se muestra en Ajustes, y el `USER_AGENT` de `src-tauri/src/commands/{hf,downloads}.rs`).
- **Hay tests que fijan el literal `"0.1.0"`**: `crates/core/src/about.rs` (líneas 31 y 39) y `src-tauri/src/lib.rs` (`ipc_app_info_responde`, línea 142). Cualquier commit que cambie la versión del workspace rompe esos tests.
- Lógica pura existente en `scripts/lib/release-version.mjs`: `appVersionFromMetadata`, `checkReleaseVersion` (`X.Y.Z` sin prerelease; major y minor ≤ 255, patch ≤ 65535 por MSI), `checkTag`, `pickDraftRelease` y `parsePaginatedReleases`. Los tests están en `release-version.test.mjs`.
- `.githooks/commit-msg.mjs` valida R9 con una regex de asunto y exime solo los asuntos que genera git (`Merge pull request …`, `Revert "…"`). No exporta nada reutilizable.
- No existe ningún tag ni ninguna release en el repo. El `v0.1.0` de prueba del plan 010 (T11.2) se borró.
- Los merges a `main` son merge commits (`Merge pull request #N from …`) con los commits de la rama debajo, todos en Conventional Commits en español (R9).
- El plan 015 (`feat/015-biblioteca-tarjetas`, PR #185) no está en `main`. Este plan no depende de él.

### Comportamiento de GitHub verificado (2026-12-03)

- **`GITHUB_TOKEN` no dispara workflows**: «events triggered by the `GITHUB_TOKEN` will not create a new workflow run», salvo `workflow_dispatch` y `repository_dispatch` (<https://docs.github.com/en/actions/concepts/security/github_token>). El tag que cree la release automática no lanza el flujo de tags `v*`, así que no hay bucle.
- **Concurrencia**: con `cancel-in-progress: false`, un run en curso termina. Al encolar uno nuevo, «any existing pending job or workflow in the same concurrency group will be canceled» y el nuevo ocupa su lugar (<https://docs.github.com/en/actions/writing-workflows/choosing-what-your-workflow-does/control-the-concurrency-of-workflows-and-jobs>).
- **`gh release create` con ficheros**: «creates a draft release, uploads each asset, and then publishes the release». Son peticiones separadas, «do not form a single atomic operation». Si el tag no existe, lo crea sobre `--target` (rama o SHA completo). Admite `--notes-file` y `--latest` (<https://cli.github.com/manual/gh_release_create>).
- **Releases inmutables** (opcionales por repo): una vez publicada, el tag y los ficheros no se pueden cambiar. Se recomienda crear un borrador, adjuntar los ficheros y luego publicar (<https://docs.github.com/en/code-security/supply-chain-security/understanding-your-software-supply-chain/immutable-releases>). `gh release create` ya sigue ese orden.
- **Cuerpo de una release**: la API rechaza más de 125 000 caracteres («body is too long (maximum is 125000 characters)»). No está en la doc oficial; lo confirman issues de herramientas que truncan las notas, como release-it#965 e intuit/auto#2418.
- `actions/checkout` con `fetch-depth: 0` trae todo el historial y todos los tags.
- **`success()` implícito en `if:` de job** (añadido en la revisión de T7, ciclo 1; issues #193 y #194): si la condición de un job no incluye una función de estado (`success()`, `always()`, `cancelled()`, `failure()`), GitHub antepone `success()`, y un job con un `needs` `skipped` se salta aunque su condición sea verdadera (<https://github.com/actions/runner/issues/491>). Según el reviewer, ese `success()` mira también los ancestros indirectos. Este workflow tiene siempre un ancestro `skipped` (`create-release` en PR y `main`; `plan-release` en tags), así que **todo job con `needs` debe empezar por `!cancelled()` y comprobar explícitamente `needs.<job>.result == 'success'`** de los jobs de los que depende. Así el resultado no depende de cómo trate GitHub a los ancestros indirectos.

### Decisiones de diseño

1. **La versión publicada vive en el tag, no en un commit.** La siguiente versión se calcula en CI a partir del último tag `v*` alcanzable y de los commits posteriores. Se inyecta **solo en la copia de trabajo del job `build`**, reescribiendo `[workspace.package] version` del `Cargo.toml` y las entradas de los miembros del workspace en `Cargo.lock`. Ese cambio no se commitea. En `main`, `Cargo.toml` se queda en `0.1.0`, que pasa a ser la **versión base**: la de la primera release y la de los builds de desarrollo.
   - **Alternativa descartada: el workflow commitea el bump a `Cargo.toml`, `Cargo.lock` y `ui/package.json` en `main`.**
     - Haría falta escribir en una rama protegida, que exige PR y CI. `GITHUB_TOKEN` no se salta la protección clásica, así que habría que añadir un bypass o un PAT con más privilegios.
     - Rompería en cada release los tests que fijan `"0.1.0"` (`about.rs`, `lib.rs`), o habría que reescribirlos.
     - El commit del bot saltaría el hook `commit-msg` y el quality gate local. Como lo empuja `GITHUB_TOKEN`, tampoco dispararía `CI`: en `main` habría commits sin gate.
     - Contradice R5/R10 («nunca se trabaja en `main`») y añade una carrera entre el push del bump y el siguiente merge.
   - **Alternativa descartada: `tauri build --config '{"version":"X"}'`.** Cambia el nombre del instalador y la versión del `.msi`, pero no `CARGO_PKG_VERSION`. Ajustes y el `User-Agent` seguirían diciendo `0.1.0`. Además choca con la regla `version` de `check-bundle.mjs`, que hace de Cargo la fuente única.
   - Consecuencia: la decisión 3 del plan 010 («el tag debe ser exactamente `v<versión de Cargo>`») queda sustituida. Ahora el tag manda y el build adapta Cargo a él. `node scripts/set-version.mjs` comprueba la coherencia después de inyectar la versión (T4).
2. **Cálculo de la versión (Conventional Commits).**
   - Se mira cada commit del rango `<último tag alcanzable>..<sha>`, incluidos los de las ramas fusionadas (sin `--first-parent`). El nivel del merge es el **mayor** de esos commits.
   - Nivel por commit:
     - cambio incompatible (`!` en el asunto, o pie `BREAKING CHANGE:` / `BREAKING-CHANGE:` en el cuerpo), sea cual sea el tipo: `major`;
     - `feat`: `minor`;
     - `fix`, `perf` o `revert` (incluido el `Revert "…"` que genera git): `patch`;
     - `docs`, `style`, `refactor`, `test`, `build`, `ci` o `chore`: sin release;
     - asuntos no convencionales (`Merge pull request …`, texto libre): se ignoran.
   - **`revert` → `patch`** (decisión del planner): deshacer un `feat` o un `fix` cambia lo que recibe el usuario, así que debe publicarse. No es un cambio incompatible por sí mismo.
   - **En `0.x`, un cambio incompatible sube el minor, no el major** (decisión del planner, como el `bump-minor-pre-major` de release-please). Motivos:
     - SemVer §4 dice que en `0.y.z` «anything MAY change at any time»; el minor ya señala que hay cambios fuertes;
     - pasar a `1.0.0` comunica estabilidad, y eso debe decidirlo una persona, no un `!` en un commit;
     - `1.0.0` se publica con un tag manual `v1.0.0` (decisión 6). Desde ahí rige la regla normal (`!` → major).
   - Resumen en `0.y.z`: incompatible → `0.(y+1).0`; feat → `0.(y+1).0`; patch → `0.y.(z+1)`. En `x.y.z` con x ≥ 1: incompatible → `(x+1).0.0`; feat → `x.(y+1).0`; patch → `x.y.(z+1)`.
   - Los límites de MSI (`checkReleaseVersion`) se aplican a la versión calculada. Si se superan, el job falla con el mensaje existente y no se publica nada.
3. **Primera release: `v0.1.0` tal cual, sin bump.**
   - Si no hay ningún tag `v*` alcanzable, la versión es la base de Cargo (`0.1.0`, que nunca se ha publicado) y el rango es todo el historial.
   - Solo se publica si hay algún commit publicable, y el historial actual tiene muchos `feat`.
   - Consecuencia: **el merge de este plan a `main` publica `v0.1.0`** (T10.4).
   - Alternativa descartada: calcular desde `0.1.0` (daría `0.2.0`). Se saltaría una versión que nunca existió.
4. **Disparador, concurrencia e idempotencia.**
   - Nuevo disparador `push: branches: [main]`, sin filtro de `paths`: los commits deciden si hay release.
   - Se mantiene `concurrency: release-${{ github.ref }}` sin `cancel-in-progress`. Todos los runs de `main` comparten el grupo `release-refs/heads/main` y se ejecutan **de uno en uno**. Cuando un run termina, el siguiente ya ve el tag recién creado.
   - Si llegan tres merges seguidos, GitHub cancela el run pendiente intermedio. **No se pierde nada**: el run que queda calcula desde el último tag hasta **su** SHA, que contiene los commits del run cancelado. El resultado es una única release que los acumula, nunca dos con la misma versión.
   - Cada tag manual tiene su propio grupo, para que un merge no cancele un tag manual pendiente. Si un tag manual y un merge apuntan a la misma versión, `planRelease` falla porque la versión ya existe (decisión 6 y T2).
   - **Idempotencia**:
     - Relanzar un run que ya publicó: el tag está en ese SHA, el rango queda vacío y sale `release=false`, sin hacer nada.
     - Relanzar un run que falló a medias: el job de publicación borra antes el borrador huérfano de ese tag (`pick-draft` → `reuse` → `DELETE`) y vuelve a crear la release.
     - Relanzar un run antiguo cuando ya hay tags posteriores: la versión calculada no supera la mayor existente y `planRelease` lanza un error. Falla de forma segura.
5. **Permisos mínimos (principio de la decisión 6 del plan 010 y del issue #156).**
   - `plan-release` (nuevo): `contents: read`, checkout con `persist-credentials: false`. Solo ejecuta `git`, `cargo metadata --no-deps` (no compila ni ejecuta `build.rs`) y scripts propios.
   - `build`: sigue en `contents: read`, sin token. Ahí corren `npm ci` y los `build.rs`, y ahí se inyecta la versión, sin nada que empujar.
   - `publish-release` (nuevo, solo en `main`): es el **único** job con `contents: write` en el camino de `main`. No ejecuta `npm ci` ni toolchain de Rust. Solo descarga artefactos, ejecuta scripts propios y `gh`.
   - `create-release` (tags) deja de necesitar la toolchain de Rust (decisión 6): pierde los pasos de toolchain.
6. **Tag manual `v*`: se conserva el flujo actual (borrador, Windows y macOS) con un solo cambio de validación.**
   - Hoy el tag tiene que coincidir con Cargo. Con la decisión 1, Cargo se queda en `0.1.0`, así que la regla pasa a ser: el tag cumple `checkReleaseVersion` y es **estrictamente mayor** que cualquier otro tag `v*` válido del repo (`checkManualTag`).
   - El build inyecta la versión del tag igual que en `main`. Sigue saliendo un borrador que publica una persona, como en el plan 010.
   - Es la opción más simple: no hay disparador nuevo, `publish-assets` solo cambia su condición `if:` (T7.4, para que no se salte al depender `build` de `plan-release`) y es la única vía para el `.dmg`.
   - Sirve para lo que la automática no hace: macOS y saltos decididos a mano (`v1.0.0`).
   - La siguiente release automática parte del tag manual si es alcanzable desde `main`, porque se toma el mayor tag alcanzable.
   - Alternativa descartada: `workflow_dispatch` que añada el `.dmg` a una release ya publicada. Es más trabajo y choca con las releases inmutables. Ver Preguntas abiertas.
7. **Solo Windows en la release automática.**
   - La matriz pasa a depender del tipo de ref, no del evento: `startsWith(github.ref, 'refs/tags/v')` da Windows y macOS; cualquier otra ref (PR o `main`) da solo Windows.
   - `publish-release` exige exactamente un `.msi`, un `-setup.exe` y `SHA256SUMS.txt`, sin `.dmg`.
8. **Release publicada directamente, en un solo paso no atómico pero repetible.**
   - Orden: limpiar el borrador huérfano y después `gh release create "$TAG" <3 ficheros> --target "$GITHUB_SHA" --title "app-llama $TAG" --notes-file <notas> --latest`. `gh` crea un borrador, sube los ficheros y publica. Así se respeta el orden que piden las releases inmutables.
   - El tag lo crea GitHub al publicar, sobre el SHA del merge, y no dispara ningún workflow (verificado arriba).
9. **Firma también en `main`.**
   - Los pasos de firma pasan de `if: startsWith(github.ref, 'refs/tags/v')` a `if: github.event_name == 'push'` (tags o `main`). Una release publicada debe ir firmada en cuanto existan certificados.
   - En `main` solo se llega por PR revisada y con CI (protección de rama). La exposición de los secretos es la misma que con los tags, que puede empujar cualquiera con escritura.
   - En el MVP no hay certificados, así que el resultado real no cambia: `unsigned`.
10. **Notas de release** generadas por una función pura a partir de los commits del rango:
    - secciones en este orden: «Cambios incompatibles», «Novedades» (`feat`), «Correcciones» (`fix`), «Rendimiento» (`perf`), «Reversiones» (`revert`). Una sección sin entradas se omite;
    - cada entrada: `- **ámbito:** descripción (sha7)`, o `- descripción (sha7)` si no hay ámbito, en el orden de `git log`;
    - un commit incompatible aparece solo en «Cambios incompatibles»;
    - cabecera `Cambios desde vX.Y.Z.`, o `Primera release de app-llama.` si no hay tag previo;
    - pie fijo: instaladores de Windows sin firmar, enlace a `docs/instalacion-sin-firma.md`, y que el `.dmg` de macOS solo sale con tags manuales;
    - si el texto supera 125 000 caracteres, se quitan entradas del final y se añade `- … y N cambios más`.
    - Alternativa descartada: `gh release create --generate-notes`. Agrupa por PR y no por tipo de commit, y no se puede probar en local.

## Criterios de aceptación

- **CA1** — Dada una lista de mensajes de commit, cuando se calcula el nivel con `bumpLevel`/`highestBump`, entonces `feat` → `minor`; `fix`, `perf`, `revert` y `Revert "…"` → `patch`; cualquier commit con `!` o pie `BREAKING CHANGE:`/`BREAKING-CHANGE:` → `major`; `docs`, `style`, `refactor`, `test`, `build`, `ci` y `chore` → `null`; `Merge pull request …` y los asuntos no convencionales se ignoran (tests de T1).
- **CA2** — Dado un último tag `v0.y.z`, cuando el nivel es `major` o `minor`, entonces la versión es `0.(y+1).0`. Dado `vX.y.z` con X ≥ 1 y nivel `major`, entonces es `(X+1).0.0`. Dada una versión que superaría los límites de MSI (por ejemplo minor 256), entonces se lanza un error que menciona `255` (tests de T2).
- **CA3** — Dado un repo sin tags `v*` alcanzables, versión base `0.1.0` y al menos un commit publicable, cuando se ejecuta `planRelease`, entonces devuelve `{release: true, version: "0.1.0", tag: "v0.1.0", previousTag: null}`. Si no hay commits publicables, devuelve `release: false` (tests de T2).
- **CA4** — Dado un rango con commits publicables cuya versión calculada ya existe como tag o no supera el mayor tag `v*` del repo, cuando se ejecuta `planRelease`, entonces lanza un error que nombra ese tag. Así, dos runs no pueden publicar la misma versión (tests de T2).
- **CA5** — Dados commits `feat`, `fix`, `perf`, `revert`, `docs` e incompatibles, cuando se generan las notas, entonces aparecen las secciones de la decisión 10 en ese orden, sin los `docs` ni los merges, con `sha` de 7 caracteres. Las notas no superan `maxLength` y, si se truncan, acaban en `- … y N cambios más` con el N correcto (tests de T3).
- **CA6** — Dados el `Cargo.toml` y el `Cargo.lock` del repo, cuando se ejecuta `node scripts/set-version.mjs 0.2.0`, entonces:
  - `cargo metadata --no-deps --format-version 1 --locked` informa `0.2.0` para `app-llama` y `app-llama-core`;
  - `git diff --stat` muestra solo `Cargo.toml` (1 línea) y `Cargo.lock` (2 líneas);
  - con `node scripts/set-version.mjs 0.2` sale con 1 sin tocar nada.
- **CA7** — Dado un tag manual, cuando se valida con `node scripts/check-release-tag.mjs <tag>`, entonces:
  - sale con 0 e imprime `version=X.Y.Z` si el tag es `vX.Y.Z` válido y mayor que cualquier otro tag `v*`;
  - sale con 1 si es menor o igual (el mensaje nombra el tag mayor) o tiene un formato no admitido (`v0.1.0-beta.1`, `0.1.0`, `v256.0.0`).
- **CA8** — Dado `release.yml`, cuando se revisa estáticamente (tabla de T6–T8), entonces:
  - solo `create-release`, `publish-assets` y `publish-release` declaran `contents: write`;
  - `plan-release` y `build` declaran `contents: read` y su checkout lleva `persist-credentials: false`;
  - `publish-release` no contiene `npm ci`, `rustup` ni `cargo`;
  - `rg -n "releaseId|GITHUB_TOKEN" .github/workflows/release.yml` no devuelve líneas dentro de `build`;
  - todas las líneas `secrets.(APPLE|WINDOWS)` están en pasos con `if: github.event_name == 'push'`;
  - el `if:` de cada job con `needs` (`build`, `publish-release`, `publish-assets`) empieza por `!cancelled()` y comprueba `needs.<job>.result` de forma explícita.
- **CA9** — Dado `release.yml`, cuando se extraen los literales de la matriz, entonces la rama de `startsWith(github.ref, 'refs/tags/v')` es la matriz completa (Windows y macOS), la otra es solo Windows, y `macos-latest` aparece en una sola línea.
- **CA10** — Dada la PR de esta rama (toca `release.yml`), cuando corre `Release`, entonces:
  - `plan-release` termina en verde y su resumen muestra `release=true`, `version=0.1.0`, `tag=v0.1.0` y las notas;
  - «Instaladores (windows)» termina en verde con un `.msi` y un `-setup.exe` que llevan `0.1.0` en el nombre;
  - «Borrador de release», «Subir instaladores y SHA256SUMS» y «Publicar release» salen `skipped`;
  - `gh release list` sigue vacío.
- **CA11** — Dado un tag de prueba `v0.0.1` empujado sobre el último commit de la rama, con el OK del usuario, cuando corre `Release`, entonces:
  - se crea **un borrador** con `.msi`, `-setup.exe`, `.dmg` y `SHA256SUMS.txt`, cuyos nombres llevan `0.0.1`;
  - `sha256sum -c SHA256SUMS.txt` sale con 0;
  - después se borra con `gh release delete v0.0.1 --cleanup-tag --yes` y `gh release list` vuelve a estar vacío.
- **CA12** — Dado el merge de esta rama a `main`, cuando corre `Release` en `main`, entonces:
  - existe la release `v0.1.0` **publicada** (no borrador) y marcada como *Latest*, con exactamente `.msi`, `-setup.exe` y `SHA256SUMS.txt`;
  - `sha256sum -c SHA256SUMS.txt` sale con 0;
  - `git rev-parse v0.1.0^{commit}` es el SHA del merge;
  - el cuerpo empieza por `Primera release de app-llama.` y tiene al menos la sección «Novedades»;
  - en Actions no aparece ningún run de `Release` disparado por el tag `v0.1.0`;
  - instalada en Windows, Ajustes muestra «Versión 0.1.0».
- **CA13** — Dado el plan aplicado, cuando se ejecutan `node scripts/quality-gate.mjs` y `node scripts/check-bundle.mjs`, entonces los dos terminan en verde. `git diff main -- Cargo.toml Cargo.lock ui/package.json src-tauri/tauri.conf.json` no devuelve nada.
- **CA14** — Dado `docs/empaquetado.md`, cuando se lee, entonces:
  - describe los tres modos (PR, `main` y tag manual), la regla de versionado (con `0.x` y `revert`), que la versión base de `Cargo.toml` no se toca y cómo relanzar un run;
  - `docs/GOVERNANCE.md` R9 dice que el tipo de commit decide la release.

## Tareas

> Las tareas **(developer)** con lógica siguen TDD: primero los tests de la tabla, en rojo, y después el código. Los nombres de los tests son normativos. **(O)** = orchestrator con el usuario.
>
> Los CLI (`scripts/*.mjs`) son envoltorios finos que ejecutan `git`/`cargo`, leen y escriben ficheros y llaman a funciones puras de `scripts/lib/`. Solo se testean las funciones puras, que no usan red, reloj, git ni disco (R3). Los fixtures son textos literales en el test.

### T1 — Parseo de commits y nivel de versión (developer)
- **Ficheros/módulos:** `scripts/lib/release-bump.mjs` (nuevo), `scripts/lib/release-bump.test.mjs` (nuevo)
- **Depende de:** —
- **Cubre:** CA1
- **Subtareas:**
  - [x] T1.1 `parseCommitMessage(message)` → `{ type, scope, breaking, description }` o `null`.
    - Normaliza `\r\n` a `\n`.
    - Asunto = primera línea. Regex de asunto: `^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\(([a-z0-9][a-z0-9-]*)\))?(!)?: (\S.*)$`, los mismos tipos y ámbito que R9, sin límite de longitud.
    - `Revert "X"` (asunto exacto que genera git) → `{ type: "revert", scope: null, breaking: false, description: "X" }`.
    - `breaking` es `true` si hay `!` o si alguna línea **del cuerpo** (después de la primera) empieza por `BREAKING CHANGE: ` o `BREAKING-CHANGE: `.
    - Cualquier otro asunto (`Merge …`, texto libre, tipo desconocido o en mayúsculas) → `null`.
  - [x] T1.2 `bumpLevel(parsed)` → `"major" | "minor" | "patch" | null`, según la decisión 2. `null` de entrada → `null`.
  - [x] T1.3 `highestBump(levels)` → el mayor de la lista (`major` > `minor` > `patch`), ignorando los `null`. Lista vacía o solo `null` → `null`.
  - [x] T1.4 `parseGitLog(text)` → `[{ sha, message }]`, a partir de la salida de `git log --format=%H%x00%B%x1e`: separa por `\x1e`, descarta los trozos vacíos tras `trim()` y parte cada uno por el primer `\x00`. El mensaje conserva sus saltos de línea internos y se le quita el espacio sobrante al final.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `commit_feat_con_ambito` | `"feat(ui): vista nueva"` | `{type:"feat",scope:"ui",breaking:false,description:"vista nueva"}` |
  | `commit_sin_ambito` | `"fix: corrige el foco"` | `scope: null`, `type:"fix"` |
  | `commit_con_exclamacion` | `"feat(core)!: cambia la API"` | `breaking: true` |
  | `commit_breaking_change_en_pie` | `"fix: x\n\nBREAKING CHANGE: y"` | `breaking: true` |
  | `commit_breaking_change_con_guion` | `"fix: x\n\nBREAKING-CHANGE: y"` | `breaking: true` |
  | `breaking_change_en_asunto_no_cuenta` | `"docs: explica BREAKING CHANGE: x"` | `type:"docs"`, `breaking: false` |
  | `commit_crlf` | `"feat: x\r\n\r\nBREAKING CHANGE: y"` | `description:"x"`, `breaking: true` |
  | `commit_merge_ignorado` | `"Merge pull request #178 from devlitus/feat/014-descargas-foco-cola"` | `null` |
  | `commit_revert_de_git` | `"Revert \"feat(ui): vista nueva\""` | `{type:"revert",scope:null,breaking:false,description:"feat(ui): vista nueva"}` |
  | `commit_no_convencional` | `"Actualiza cosas"` | `null` |
  | `tipo_desconocido` | `"feature: x"` | `null` |
  | `tipo_en_mayusculas` | `"Feat: x"` | `null` |
  | `nivel_feat_minor` | `parseCommitMessage("feat: x")` | `"minor"` |
  | `nivel_fix_perf_revert_patch` | `fix: x`, `perf: x`, `revert: x`, `Revert "fix: x"` | `"patch"` en los cuatro |
  | `nivel_tipos_sin_release` | `docs`, `style`, `refactor`, `test`, `build`, `ci`, `chore` | `null` en los siete |
  | `nivel_breaking_cualquier_tipo` | `"docs!: x"` y `"chore: x\n\nBREAKING CHANGE: y"` | `"major"` en los dos |
  | `nivel_de_null` | `null` | `null` |
  | `mayor_nivel_mezcla` | `[null,"patch","minor"]` | `"minor"` |
  | `mayor_nivel_major_gana` | `["patch","major","minor"]` | `"major"` |
  | `mayor_nivel_vacio` | `[]` y `[null,null]` | `null` en los dos |
  | `git_log_dos_commits` | `"aaa\x00feat: x\n\ncuerpo\n\x1e\nbbb\x00fix: y\n\x1e\n"` | `[{sha:"aaa",message:"feat: x\n\ncuerpo"},{sha:"bbb",message:"fix: y"}]` |
  | `git_log_vacio` | `""` y `"\n"` | `[]` |

### T2 — Versiones, decisión de release y validación del tag manual (developer)
- **Ficheros/módulos:** `scripts/lib/release-bump.mjs`, `scripts/lib/release-bump.test.mjs`
- **Depende de:** T1
- **Cubre:** CA2, CA3, CA4, CA7 (lógica)
- **Subtareas:**
  - [x] T2.1 `compareVersions(a, b)` → negativo, 0 o positivo, comparando numéricamente major, minor y patch.
  - [x] T2.2 `latestTagVersion(tags)` → `{ tag, version }` del mayor tag de la forma `v` + versión que acepte `checkReleaseVersion` (importada de `release-version.mjs`), o `null`. Ignora el resto (`v0.2.0-beta.1`, `release-1`, `v01.0.0`).
  - [x] T2.3 `applyBump(version, level)` según la decisión 2 (regla `0.x`). Lanza un `Error` si `level` no es `major`/`minor`/`patch` o si el resultado no pasa `checkReleaseVersion` (con su mensaje).
  - [x] T2.4 `planRelease({ reachableTags, allTags, baseVersion, messages })` → `{ release, version, tag, previousTag, bump }`:
    - `previous = latestTagVersion(reachableTags)`;
    - `bump = highestBump(messages.map(m => bumpLevel(parseCommitMessage(m))))`;
    - si `bump` es `null`: `release: false`, `version = previous?.version ?? baseVersion`, sin más comprobaciones;
    - si no, `version = previous ? applyBump(previous.version, bump) : baseVersion` (primera release, decisión 3). `baseVersion` debe pasar `checkReleaseVersion`; si no, `Error`;
    - si `release`, la versión debe ser **estrictamente mayor** que `latestTagVersion(allTags)`. Si no, `Error` que nombra el tag existente (por ejemplo `"la versión calculada v0.2.0 no supera el tag existente v0.5.0"`);
    - `tag = "v" + version`, `previousTag = previous?.tag ?? null`.
  - [x] T2.5 `checkManualTag(tag, allTags)` → `null` o mensaje:
    - el tag debe empezar por `v` y el resto debe pasar `checkReleaseVersion`;
    - debe ser estrictamente mayor que `latestTagVersion(allTags sin el propio tag)`. Si no, el mensaje nombra ese tag mayor.
  - [x] T2.6 `formatPlanOutput(plan)` → `"release=<bool>\nversion=<v>\ntag=<t>\nprevious_tag=<t o vacío>"`, para `$GITHUB_OUTPUT`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `compara_numerico` | `("0.10.0","0.9.0")` | positivo; `("1.0.0","1.0.0")` → `0` |
  | `ultimo_tag_numerico` | `["v0.1.0","v0.10.0","v0.9.0"]` | `{tag:"v0.10.0",version:"0.10.0"}` |
  | `ultimo_tag_ignora_invalidos` | `["v0.2.0-beta.1","release-1","v01.0.0","v0.1.0"]` | `{tag:"v0.1.0",…}` |
  | `ultimo_tag_sin_tags` | `[]` | `null` |
  | `bump_patch` | `("0.1.0","patch")` | `"0.1.1"` |
  | `bump_minor_0x` | `("0.1.3","minor")` | `"0.2.0"` |
  | `bump_major_0x_sube_minor` | `("0.1.3","major")` | `"0.2.0"` |
  | `bump_major_1x` | `("1.2.3","major")` | `"2.0.0"` |
  | `bump_minor_1x` | `("1.2.3","minor")` | `"1.3.0"` |
  | `bump_excede_msi` | `("0.255.0","minor")` | lanza `Error` que menciona `255` |
  | `bump_nivel_invalido` | `("0.1.0", null)` | lanza `Error` |
  | `primera_release_con_feat` | sin tags, base `"0.1.0"`, `["feat: x"]` | `{release:true,version:"0.1.0",tag:"v0.1.0",previousTag:null,bump:"minor"}` |
  | `primera_sin_publicables` | sin tags, `["docs: x","Merge pull request #1 from a/b"]` | `release:false`, `version:"0.1.0"` |
  | `primera_base_invalida` | sin tags, base `"0.1.0-dev"`, `["feat: x"]` | lanza `Error` |
  | `feat_tras_tag` | reachable y all `["v0.1.0"]`, `["fix: a","feat: b"]` | `version:"0.2.0"`, `previousTag:"v0.1.0"`, `bump:"minor"` |
  | `solo_fix_tras_tag` | `["v0.1.0"]`, `["fix: a"]` | `"0.1.1"` |
  | `breaking_en_0x` | `["v0.3.2"]`, `["feat(core)!: a"]` | `"0.4.0"` |
  | `breaking_en_1x` | `["v1.2.3"]`, `["fix: a\n\nBREAKING CHANGE: b"]` | `"2.0.0"` |
  | `sin_publicables_tras_tag` | `["v0.1.0"]`, `["docs: a","chore: b"]` | `release:false`, `version:"0.1.0"`, `tag:"v0.1.0"` |
  | `dos_merges_acumulados` | `["v0.1.0"]`, `["Merge pull request #3 from x/y","fix: b","Merge pull request #2 from x/z","feat: a"]` | una sola release `"0.2.0"` |
  | `version_calculada_ya_existe` | reachable `["v0.1.0"]`, all `["v0.1.0","v0.2.0"]`, `["feat: x"]` | lanza `Error` que contiene `v0.2.0` |
  | `version_no_supera_la_mayor` | reachable `["v0.1.0"]`, all `["v0.1.0","v0.5.0"]`, `["feat: x"]` | lanza `Error` que contiene `v0.5.0` |
  | `sin_publicables_no_valida_existencia` | reachable `["v0.1.0"]`, all `["v0.1.0","v0.5.0"]`, `["docs: x"]` | `release:false`, sin error |
  | `toma_el_mayor_tag_alcanzable` | reachable `["v0.4.0","v1.0.0"]` (mismo commit), `["fix: a"]` | `"1.0.1"`, `previousTag:"v1.0.0"` |
  | `tag_manual_sin_otros` | `("v0.1.0", ["v0.1.0"])` | `null` |
  | `tag_manual_mayor` | `("v1.0.0", ["v0.3.0","v1.0.0"])` | `null` |
  | `tag_manual_no_mayor` | `("v0.2.0", ["v0.3.0","v0.2.0"])` | mensaje que contiene `v0.3.0` |
  | `tag_manual_prerelease` | `("v0.1.0-beta.1", [])` | mensaje |
  | `tag_manual_sin_v` | `("0.1.0", [])` | mensaje |
  | `tag_manual_excede_msi` | `("v256.0.0", [])` | mensaje que menciona `255` |
  | `salida_plan_formato` | `{release:true,version:"0.2.0",tag:"v0.2.0",previousTag:"v0.1.0"}` | `"release=true\nversion=0.2.0\ntag=v0.2.0\nprevious_tag=v0.1.0"` |
  | `salida_plan_sin_previo` | `previousTag: null` | última línea `previous_tag=` |

### T3 — Notas de release (developer)
- **Ficheros/módulos:** `scripts/lib/release-notes.mjs` (nuevo), `scripts/lib/release-notes.test.mjs` (nuevo)
- **Depende de:** T1
- **Cubre:** CA5
- **Subtareas:**
  - [x] T3.1 `buildReleaseNotes({ commits, previousTag, maxLength = 125000 })`, con `commits = [{ sha, message }]` en el orden de `git log`. Usa `parseCommitMessage` y `bumpLevel` de T1. Formato exacto de la decisión 10:
    - cabecera;
    - línea en blanco;
    - secciones `## Cambios incompatibles`, `## Novedades`, `## Correcciones`, `## Rendimiento` y `## Reversiones`, cada una con sus entradas y separadas por una línea en blanco;
    - pie.
    - El texto del pie es una constante exportada, `RELEASE_NOTES_FOOTER`: `"Instaladores de Windows (.msi y -setup.exe) sin firmar: ver docs/instalacion-sin-firma.md. El .dmg de macOS solo se publica con tags manuales (docs/empaquetado.md)."`.
    - Termina con `\n`.
  - [x] T3.2 Truncado: si el resultado supera `maxLength`, quita entradas del final (la última sección primero; las secciones que se vacían desaparecen) hasta que el texto, con la línea `- … y N cambios más` añadida al final de la última sección que quede, no supere `maxLength`. N es el número de entradas quitadas.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `notas_agrupadas_en_orden` | commits `revert: r`, `perf: p`, `fix: f`, `feat(ui): n` | las cabeceras aparecen en el orden Novedades, Correcciones, Rendimiento, Reversiones |
  | `notas_omiten_no_publicables` | `docs: d`, `chore: c`, `Merge pull request #1 from a/b`, `feat: n` | solo aparece `n`; no aparecen `d`, `c` ni `Merge` |
  | `notas_breaking_solo_en_incompatibles` | `feat(core)!: api` | `api` aparece una vez, bajo `## Cambios incompatibles`; no hay `## Novedades` |
  | `notas_formato_con_ambito` | `{sha:"abcdef1234",message:"fix(hf): token"}` | línea `- **hf:** token (abcdef1)` |
  | `notas_formato_sin_ambito` | `{sha:"abcdef1234",message:"fix: token"}` | línea `- token (abcdef1)` |
  | `notas_conservan_orden_de_entrada` | `feat: b`, `feat: a` | `b` antes que `a` |
  | `notas_cabecera_con_previo` | `previousTag:"v0.1.0"` | empieza por `Cambios desde v0.1.0.` |
  | `notas_cabecera_primera` | `previousTag: null` | empieza por `Primera release de app-llama.` |
  | `notas_pie_fijo` | cualquiera | contiene `RELEASE_NOTES_FOOTER` y acaba en `\n` |
  | `notas_sin_publicables` | solo `docs: d` | cabecera + pie, sin ninguna línea `## ` |
  | `notas_truncadas` | 50 commits `feat: entrada-NN`, `maxLength` = longitud con 10 entradas + 40 | longitud ≤ `maxLength`, la última entrada es `- … y N cambios más` y N + entradas visibles = 50 |
  | `notas_sin_truncar_si_caben` | 3 commits, `maxLength` por defecto | no contiene `cambios más` |

### T4 — Inyección de la versión en Cargo (developer)
- **Ficheros/módulos:** `scripts/lib/set-version.mjs` (nuevo), `scripts/lib/set-version.test.mjs` (nuevo), `scripts/set-version.mjs` (nuevo)
- **Depende de:** —
- **Cubre:** CA6
- **Subtareas:**
  - [x] T4.1 `setWorkspaceVersion(cargoToml, version)`:
    - valida `version` con `checkReleaseVersion` (lanza `Error` con su mensaje);
    - sustituye el valor de la primera línea `version = "…"` que esté **dentro** de la sección `[workspace.package]`, hasta la siguiente cabecera `[…]`;
    - conserva el resto del texto byte a byte, incluidos los finales de línea `\r\n`;
    - lanza `Error` si falta la sección o la clave.
  - [x] T4.2 `setLockVersions(lockText, packageNames, version)`:
    - en cada bloque `[[package]]` cuyo `name = "…"` coincide **exactamente** con un nombre de la lista, sustituye su línea `version = "…"`;
    - lanza `Error` si un nombre no aparece en exactamente un bloque;
    - no toca nada más (por ejemplo, la línea `version = 4` de cabecera del lock).
  - [x] T4.3 CLI `node scripts/set-version.mjs <X.Y.Z>`:
    - lee `cargo metadata --no-deps --format-version 1`: los `packages[].name` son los miembros del workspace;
    - reescribe `Cargo.toml` y `Cargo.lock` de la raíz (rutas con `node:path`);
    - vuelve a ejecutar `cargo metadata --no-deps --format-version 1 --locked` y comprueba con `appVersionFromMetadata` que `app-llama` vale `<X.Y.Z>`;
    - imprime `version=<X.Y.Z>` y sale con 0, o imprime el error y sale con 1. Con una versión inválida sale con 1 **antes** de escribir.
  - [x] T4.4 Verificación manual del developer (anotada en su entrada de memoria): `node scripts/set-version.mjs 0.2.0`, `cargo metadata --no-deps --format-version 1 --locked` (las dos versiones valen `0.2.0`), `git diff --stat` (solo `Cargo.toml` y `Cargo.lock`) y `git checkout -- Cargo.toml Cargo.lock`. Después, `node scripts/set-version.mjs 0.2` → código 1 y `git status` limpio.
- **Tests unitarios** (fixtures literales, sin disco):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `workspace_version_reemplazada` | TOML con `[workspace]`, `[workspace.package] version = "0.1.0"` y `[workspace.dependencies] serde = { version = "1" }`, versión `0.2.0` | solo cambia la línea del paquete; `serde = { version = "1" }` queda igual |
  | `workspace_version_fuera_de_seccion_no_cambia` | TOML con `version = "9.9.9"` en `[package]` antes de `[workspace.package]` | `9.9.9` intacto; cambia la del workspace |
  | `workspace_sin_seccion_error` | TOML sin `[workspace.package]` | lanza `Error` |
  | `workspace_sin_version_error` | `[workspace.package]` solo con `edition` | lanza `Error` |
  | `workspace_conserva_crlf` | fixture con `\r\n` | el resultado tiene `\r\n` en todas las líneas y solo cambia la versión |
  | `workspace_version_invalida_error` | versión `"0.1"` | lanza `Error` |
  | `lock_versiones_de_miembros` | lock con `version = 4`, `app-llama 0.1.0`, `app-llama-core 0.1.0` y `serde 1.0.200`, nombres `["app-llama","app-llama-core"]` | los dos miembros pasan a `0.2.0`; `serde` y `version = 4` intactos |
  | `lock_nombre_exacto` | lock con `app-llama-extra 0.1.0` y `app-llama 0.1.0`, nombres `["app-llama"]` | `app-llama-extra` intacto |
  | `lock_miembro_ausente_error` | nombres `["no-existe"]` | lanza `Error` que lo nombra |
  | `lock_miembro_duplicado_error` | dos bloques `app-llama` | lanza `Error` |

### T5 — CLI del plan de release y nueva validación del tag manual (developer)
- **Ficheros/módulos:** `scripts/release-plan.mjs` (nuevo), `scripts/check-release-tag.mjs`, `scripts/lib/release-version.mjs`, `scripts/lib/release-version.test.mjs`
- **Depende de:** T2, T3
- **Cubre:** CA3, CA4, CA7
- **Subtareas:**
  - [x] T5.1 `node scripts/release-plan.mjs --sha <sha> --notes-out <fichero>`:
    - `allTags` = `git tag --list "v*"`; `reachableTags` = `git tag --merged <sha> --list "v*"`;
    - base = `appVersionFromMetadata(cargo metadata --no-deps --format-version 1 --locked)`;
    - `previous = latestTagVersion(reachableTags)`; rango = `<previous.tag>..<sha>`, o `<sha>` si no hay previo;
    - commits = `parseGitLog(git log --format=%H%x00%B%x1e <rango>)`;
    - ejecuta `planRelease` y escribe las notas de `buildReleaseNotes` en `--notes-out`;
    - imprime `formatPlanOutput` por stdout y sale con 0, o imprime el error por stderr y sale con 1;
    - si `git` falla (por ejemplo, un clon superficial sin el tag), sale con 1 y muestra el stderr de git.
  - [x] T5.2 `scripts/check-release-tag.mjs <tag>` cambia de semántica (decisión 6):
    - lee `git tag --list "v*"` y aplica `checkManualTag`;
    - imprime `version=<X.Y.Z>` y sale con 0, o el error y sale con 1;
    - ya no ejecuta `cargo metadata`;
    - el subcomando `pick-draft` no cambia;
    - se actualiza el comentario de uso de la cabecera.
  - [x] T5.3 `checkTag` queda sin uso: se elimina de `release-version.mjs` con sus tests `tag_coincide`, `tag_no_coincide` y `tag_sin_v_rechazado` (R7, sin código muerto). Su papel lo cubren `checkManualTag` (T2) y la comprobación final de `set-version.mjs` (T4.3). `appVersionFromMetadata` sigue en uso (T4.3, T5.1).
  - [x] T5.4 Verificación manual del developer (en memoria):
    - `node scripts/release-plan.mjs --sha HEAD --notes-out <tmp>/notas.md` en la rama imprime `release=true`, `version=0.1.0`, `tag=v0.1.0` y `previous_tag=`, y las notas contienen `## Novedades`;
    - `node scripts/check-release-tag.mjs v0.1.0` → código 0; `node scripts/check-release-tag.mjs v0.1.0-beta.1` → código 1.
- **Tests unitarios:** la lógica está en T1–T3. Se eliminan los tres tests de `checkTag` (T5.3) y el resto de `release-version.test.mjs` no cambia.

### T6 — Workflow: job `plan-release`, matriz por tipo de ref e inyección de versión (developer)
- **Ficheros/módulos:** `.github/workflows/release.yml`
- **Depende de:** T4, T5
- **Cubre:** CA8, CA9, CA10
- **Subtareas:**
  - [x] T6.1 Disparadores:
    - se añade `push.branches: [main]` junto a `push.tags: ["v*"]`;
    - en `pull_request.paths` se añaden `scripts/release-plan.mjs`, `scripts/set-version.mjs`, `scripts/lib/release-bump.mjs`, `scripts/lib/release-notes.mjs` y `scripts/lib/set-version.mjs`;
    - `concurrency` y `permissions: contents: read` de nivel de workflow **no cambian**.
  - [x] T6.2 Job `plan-release` («Plan de release»):
    - `if: ${{ !startsWith(github.ref, 'refs/tags/v') }}`, `runs-on: ubuntu-latest`, `permissions: contents: read`;
    - `actions/checkout@v4` con `fetch-depth: 0` y `persist-credentials: false`, `setup-node@v4` (24) y toolchain (`rustup show active-toolchain || rustup toolchain install`, solo para `cargo metadata`). Sin `npm ci` ni `rust-cache`;
    - paso `id: plan`: `node scripts/release-plan.mjs --sha "$GITHUB_SHA" --notes-out "$RUNNER_TEMP/notas/release-notes.md" >> "$GITHUB_OUTPUT"` con `set -euo pipefail`;
    - paso de resumen: escribe en `$GITHUB_STEP_SUMMARY` las salidas y el contenido de las notas;
    - `actions/upload-artifact@v4` con `name: notas-release`, la carpeta `$RUNNER_TEMP/notas` e `if-no-files-found: error`;
    - `outputs`: `release`, `version` y `tag` desde `steps.plan.outputs`.
  - [x] T6.3 Job `build`:
    - `needs: [create-release, plan-release]`;
    - `if:` = `!cancelled()` y cada uno de los dos `needs` en `success` o `skipped`, y además `(github.ref != 'refs/heads/main' || needs.plan-release.outputs.release == 'true')`. En `main` sin release, `build` sale `skipped`;
    - la matriz se calcula con `startsWith(github.ref, 'refs/tags/v')` en lugar de `github.event_name == 'pull_request'`, con los literales **intercambiados** (la rama verdadera es la completa). Forma exacta, en una sola línea:
      ```yaml
              include: ${{ fromJSON(startsWith(github.ref, 'refs/tags/v') && '[{"os":"windows-latest","platform":"windows","args":""},{"os":"macos-latest","platform":"macos","args":"--target universal-apple-darwin"}]' || '[{"os":"windows-latest","platform":"windows","args":""}]') }}
      ```
    - se actualizan los dos comentarios de encima: PR y `main`, solo Windows (planes 013 y 016); tags `v*`, las dos plataformas.
  - [x] T6.4 Paso «Inyectar versión», en `build`, **justo después** de `Swatinem/rust-cache@v2`. Así la clave de caché se calcula con el `Cargo.lock` versionado y no cambia en cada release:
    - `if: ${{ needs.create-release.outputs.version != '' || needs.plan-release.outputs.version != '' }}`, `shell: bash`;
    - `env: VERSION: ${{ needs.create-release.outputs.version || needs.plan-release.outputs.version }}`;
    - `run: node scripts/set-version.mjs "$VERSION"`. La versión entra por variable de entorno, nunca interpolada en el script.
  - [x] T6.5 Comprobaciones estáticas de la tabla.
- **Tests unitarios:** no aplica (YAML; mismo criterio que el plan 010 T7 y el plan 013 T1). Comprobaciones estáticas, que el developer pega en su informe y el reviewer repite:
  | Comprobación | Entrada | Resultado esperado |
  |---|---|---|
  | `literales_matriz_validos` | la orden `node -e` de `literales_matriz_validos` del plan 013 | imprime exactamente `[[{"os":"windows-latest","platform":"windows","args":""},{"os":"macos-latest","platform":"macos","args":"--target universal-apple-darwin"}],[{"os":"windows-latest","platform":"windows","args":""}]]` y sale con 0 |
  | `matriz_por_tag` | `rg -n "include: \$\{\{ fromJSON\(startsWith\(github.ref, 'refs/tags/v'\)" .github/workflows/release.yml` | una línea |
  | `macos_una_linea` | `rg -c "macos-latest" .github/workflows/release.yml` | `1` |
  | `push_main` | `rg -n "branches: \[main\]" .github/workflows/release.yml` | una línea dentro de `on.push` |
  | `plan_solo_lectura` | bloque `plan-release` | `contents: read`, `fetch-depth: 0`, `persist-credentials: false`; sin `npm ci` |
  | `version_por_env` | `rg -n 'set-version.mjs "\$VERSION"' .github/workflows/release.yml` | una línea, `run: node scripts/set-version.mjs "$VERSION"` (las otras dos apariciones de `set-version.mjs` son las rutas de `pull_request.paths` que exige T6.1; corregido en la revisión de T7, issue #192) |
  | `gate_verde` | `node scripts/quality-gate.mjs` | código 0 |

### T7 — Workflow: job `publish-release` en `main` (developer)
- **Ficheros/módulos:** `.github/workflows/release.yml`
- **Depende de:** T6
- **Cubre:** CA8, CA11 (condición de `publish-assets`), CA12
- **Subtareas:**
  - [x] T7.1 Job `publish-release` («Publicar release»):
    - `needs: [plan-release, build]`;
    - `if:` exacto, en una sola línea (corregido en la revisión de T7, issue #193):
      ```yaml
          if: ${{ !cancelled() && github.ref == 'refs/heads/main' && needs.plan-release.result == 'success' && needs.build.result == 'success' && needs.plan-release.outputs.release == 'true' }}
      ```
      Motivo: sin función de estado GitHub antepone `success()`, y en `main` `create-release` sale `skipped` y es ancestro a través de `build`, así que el job se saltaría y el run acabaría en verde sin publicar (ver «Comportamiento de GitHub verificado»). Con `!cancelled()` y los dos `result == 'success'` explícitos, el job no corre si `build` (cualquier plataforma de la matriz) o `plan-release` fallan, se cancelan o se saltan;
    - el comentario de encima del `if:` explica esa razón; se elimina el actual («Sin función de estado: implica success()…»), que es incorrecto;
    - `runs-on: ubuntu-latest`, `permissions: contents: write`;
    - checkout con `persist-credentials: false` (solo para `scripts/`), `setup-node@v4`. **Sin** `npm ci`, toolchain de Rust ni `cargo`.
  - [x] T7.2 Pasos:
    1. `actions/download-artifact@v4` de `instaladores-windows` a `dist/` y de `notas-release` a `notas/`.
    2. `node scripts/release-artifacts.mjs merge dist`.
    3. Comprobar que en `dist/` hay exactamente un `*.msi`, un `*-setup.exe`, **ningún** `*.dmg` y `SHA256SUMS.txt` (mismo estilo `bash` que `publish-assets`).
    4. «Limpiar borrador huérfano»: `gh api "repos/$GITHUB_REPOSITORY/releases" --paginate | node scripts/check-release-tag.mjs pick-draft "$TAG"`. Si devuelve `action=reuse`, se borra con `gh api -X DELETE "repos/$GITHUB_REPOSITORY/releases/<id>"`. Si hay una release publicada con ese tag, `pick-draft` falla y el job también.
    5. «Publicar»: `gh release create "$TAG" dist/*.msi dist/*-setup.exe dist/SHA256SUMS.txt --repo "$GITHUB_REPOSITORY" --target "$GITHUB_SHA" --title "app-llama $TAG" --notes-file notas/release-notes.md --latest`.
    - `TAG` llega por `env: TAG: ${{ needs.plan-release.outputs.tag }}` y `GH_TOKEN: ${{ github.token }}`, solo en los pasos 4 y 5.
  - [x] T7.3 El job no añade `--draft`: la release automática se publica (decisión del usuario 2). `publish-assets` (tags) sigue sin publicar: solo cambia su condición (T7.4).
  - [x] T7.4 Condición de `publish-assets` (corrige una regresión de T6, issue #194). Desde T6.3 `build` depende de `plan-release`, que en un tag `v*` sale `skipped`; con el `if: startsWith(github.ref, 'refs/tags/v')` actual (sin función de estado) `publish-assets` se saltaría y el borrador quedaría sin ficheros. Se va en T7 y no en T8 porque es el mismo patrón y el mismo fichero, y así ningún commit posterior a T7 deja roto el camino del tag:
    - `if:` exacto, en una sola línea:
      ```yaml
          if: ${{ !cancelled() && startsWith(github.ref, 'refs/tags/v') && needs.create-release.result == 'success' && needs.build.result == 'success' }}
      ```
    - un comentario de una línea encima, con el mismo motivo que en T7.1;
    - `needs`, permisos y pasos de `publish-assets` **no cambian**.
  - [x] T7.5 Revisión de las demás condiciones de job: `create-release` y `plan-release` no tienen `needs` y no cambian; `build` ya usa `!cancelled()` con los dos `result` explícitos (T6.3) y no cambia.
- **Tests unitarios:** no aplica (YAML; la lógica está en `pickDraftRelease` (plan 010), `formatSha256Sums` (plan 010) y T2–T3). Comprobaciones estáticas:
  | Comprobación | Entrada | Resultado esperado |
  |---|---|---|
  | `escritura_solo_en_tres_jobs` | `rg -n "contents: write" .github/workflows/release.yml` | tres líneas: `create-release`, `publish-assets` y `publish-release` |
  | `publish_release_sin_dependencias` | bloque `publish-release` | no contiene `npm ci`, `rustup`, `cargo` ni `rust-cache` |
  | `publica_sin_draft` | `rg -n "gh release create" .github/workflows/release.yml` | una línea, con `--target "$GITHUB_SHA"` y `--latest`, sin `--draft` |
  | `sin_dmg_en_main` | bloque `publish-release` | el bucle de comprobación exige 0 `*.dmg` |
  | `build_sin_token` | `rg -n "releaseId\|GITHUB_TOKEN\|GH_TOKEN" .github/workflows/release.yml` | ninguna línea dentro de `build` |
  | `publish_release_condicion` | línea `if:` del bloque `publish-release` | contiene `!cancelled()`, `github.ref == 'refs/heads/main'`, `needs.plan-release.result == 'success'`, `needs.build.result == 'success'` y `needs.plan-release.outputs.release == 'true'` |
  | `publish_assets_condicion` | línea `if:` del bloque `publish-assets` | contiene `!cancelled()`, `startsWith(github.ref, 'refs/tags/v')`, `needs.create-release.result == 'success'` y `needs.build.result == 'success'` |
  | `jobs_con_needs_sin_success_implicito` | `rg -n "^    if:" .github/workflows/release.yml` | 5 líneas (una por job); las de `build`, `publish-release` y `publish-assets` contienen `!cancelled()`; las de `create-release` y `plan-release` no tienen `needs` |
  | `gate_verde` | `node scripts/quality-gate.mjs` | código 0 |

### T8 — Workflow: camino del tag manual y firma en `push` (developer)
- **Ficheros/módulos:** `.github/workflows/release.yml`
- **Depende de:** T5, T6
- **Cubre:** CA7, CA8, CA11
- **Subtareas:**
  - [x] T8.1 `create-release`:
    - checkout con `fetch-depth: 0` y `persist-credentials: false` (necesita todos los tags para `checkManualTag`);
    - se quita el paso de toolchain de Rust (decisión 5);
    - el paso de validación pasa a tener `id: tag` y `node scripts/check-release-tag.mjs "$GITHUB_REF_NAME" >> "$GITHUB_OUTPUT"`, con `set -euo pipefail`;
    - nueva salida `version: ${{ steps.tag.outputs.version }}`, que consume T6.4;
    - el resto (crear o reutilizar el borrador y el cuerpo) no cambia.
  - [x] T8.2 Pasos «Resolver firma» e «Importar certificado de Windows»: `startsWith(github.ref, 'refs/tags/v')` pasa a `github.event_name == 'push'` (decisión 9). La segunda condición conserva `&& matrix.platform == 'windows' && steps.signing.outputs.mode == 'signed'`.
  - [x] T8.3 `publish-assets` no cambia en T8: su condición `if:` ya se corrigió en T7.4 y el resto del job se mantiene. Los cambios de T8 en `create-release` (salida `version`, sin toolchain) no alteran su `result`, así que la condición de T7.4 sigue siendo válida.
- **Tests unitarios:** no aplica (YAML). Comprobaciones estáticas:
  | Comprobación | Entrada | Resultado esperado |
  |---|---|---|
  | `secretos_solo_en_push` | `rg -n "secrets\.(APPLE\|WINDOWS)" .github/workflows/release.yml` | las mismas 10 líneas que en `main`, todas en los dos pasos con `if: github.event_name == 'push'…` |
  | `sin_condicion_de_tag_en_firma` | `rg -n "if: startsWith\(github.ref, 'refs/tags/v'\) && matrix" .github/workflows/release.yml` | ninguna línea |
  | `create_release_sin_rust` | bloque `create-release` | no contiene `rustup` |
  | `create_release_salida_version` | bloque `create-release` | `outputs` contiene `version:` y el checkout `fetch-depth: 0` |
  | `publish_assets_solo_condicion` | `git diff main -- .github/workflows/release.yml` | dentro de `publish-assets` solo cambian la línea `if:` de T7.4 y su comentario; `needs`, `permissions` y pasos, idénticos a `main` |
  | `gate_verde` | `node scripts/quality-gate.mjs` | código 0 |

### T9 — Documentación (developer)
- **Ficheros/módulos:** `docs/empaquetado.md`, `docs/GOVERNANCE.md` (R9)
- **Depende de:** T6, T7, T8
- **Cubre:** CA14
- **Subtareas:**
  - [x] T9.1 `docs/empaquetado.md` § «Workflow de release»:
    - los tres modos (PR: ensayo de Windows con la versión que se publicaría; `main`: release automática de Windows; tag `v*`: borrador de Windows y macOS);
    - la matriz por tipo de ref;
    - el job `plan-release` y sus salidas;
    - la inyección de versión y por qué va después de `rust-cache`.
  - [x] T9.2 Sección nueva «Versionado automático»: la tabla de tipo → nivel (con `revert`), la regla `0.x` y cómo pasar a `1.0.0` (tag manual), la primera release (`0.1.0` desde la base), que la versión publicada vive en el tag y que `[workspace.package] version` en `main` es la versión base y no se toca (motivo: los tests que fijan `0.1.0` y la protección de `main`), y las notas.
  - [x] T9.3 Sección «Publicar una versión», reescrita:
    - el camino normal es el merge;
    - el tag manual sirve para el `.dmg` o para un salto a mano, debe ser mayor que todos los tags y produce un borrador que se publica a mano;
    - se elimina el paso «subir la versión en `Cargo.toml` por PR».
  - [x] T9.4 «Relanzar un run», para el camino de `main`:
    - se relanza siempre con **«Re-run all jobs»** y **no** con «Re-run failed jobs». Con «all jobs», `plan-release` vuelve a calcular, ve el tag si ya se creó y sale `release=false` (decisión 4). Con «failed jobs» se reutilizan las salidas antiguas de `plan-release` (`release=true` y el mismo tag) y `publish-release` intentaría publicar otra vez sobre una release que puede existir ya;
    - *Re-run all jobs* es seguro (rango vacío si ya publicó; si falló a medias, borra el borrador huérfano);
    - qué significa el error «no supera el tag existente».
    - Se mantienen las instrucciones del tag manual.
  - [x] T9.5 Párrafo de permisos y firma: `publish-release` es el único job con escritura en `main`; la firma se activa en `push` (tags y `main`).
  - [x] T9.6 `docs/GOVERNANCE.md` R9: una viñeta más: «El tipo decide la release automática al fusionar en `main` (plan 016): `feat` → minor, `fix`/`perf`/`revert` → patch, `!` o `BREAKING CHANGE` → major (minor mientras la versión sea `0.x`); el resto no publica.»
- **Tests unitarios:** no aplica (documentación). **Verificación:** `rg -n "^## " docs/empaquetado.md` incluye `Versionado automático`. El reviewer comprueba que cada orden y cada nombre de job, salida o script de la doc coinciden con `release.yml` y `scripts/`.

### T10 — Verificación en vivo (O, con el usuario)
- **Depende de:** T1–T9
- **Cubre:** CA10, CA11, CA12, CA13
- **Subtareas:**
  - [x] T10.1 `node scripts/quality-gate.mjs` y `node scripts/check-bundle.mjs` en verde, y `git diff main -- Cargo.toml Cargo.lock ui/package.json src-tauri/tauri.conf.json` vacío (CA13).
  - [x] T10.2 Con el OK del usuario, push de la rama y PR. Comprobar CA10 en el run de `Release` (resumen de `plan-release`, artefacto `instaladores-windows` con `0.1.0`, jobs de escritura `skipped`) y que `gh release list` está vacío. Anotar el número de run.
    - **Resultado (2026-12-04):** PR #197, run de `Release` 47399174752 en `success`. `Plan de release` y `Instaladores (windows)` en `success`; `Borrador de release`, `Publicar release` y `Subir instaladores y SHA256SUMS` en `skipped`. Artefacto `instaladores-windows` con `app-llama_0.1.0_x64-setup.exe`, `app-llama_0.1.0_x64_en-US.msi` y `SHA256SUMS-windows.txt`; artefacto `notas-release` que empieza por «Primera release de app-llama.». `gh release list` vacío y ningún tag en `origin`.
  - [x] T10.3 *(Opcional, con el OK del usuario; el runner de macOS puede tardar, ver plan 013)* Tag de prueba `v0.0.1` sobre el último commit de la rama (`git tag v0.0.1 && git push origin v0.0.1`). Comprobar CA11. Después, `gh release delete v0.0.1 --cleanup-tag --yes` y `git tag -d v0.0.1`, y comprobar que `gh release list` y `git ls-remote --tags origin` están vacíos. Si el usuario no lo hace, se anota que el camino del tag manual queda verificado solo estáticamente (T8).
    - **Resultado (2026-12-04):** el usuario eligió no hacer el tag de prueba. El camino del tag manual (CA11) queda verificado solo estáticamente (T7.4 y T8).
  - [ ] T10.4 Tras el merge de la PR (lo hace el usuario), comprobar CA12 en el run de `Release` de `main`. Como la rama ya está integrada, el resultado se anota en un comentario de la PR, no en este plan. Si falla, se abre un issue y se corrige en un plan `fix/NNN-…` aparte, nunca en esta rama (R10).
    - **Pendiente tras el merge:** el resultado de CA12 se anota en un comentario de la PR #197.
- **Tests unitarios:** no aplica (verificación manual en GitHub).

## Fuera de alcance

- Commitear el bump de versión en `main` o cambiar `[workspace.package] version`, `Cargo.lock`, `ui/package.json` o los tests que fijan `"0.1.0"` (decisión 1).
- macOS en las releases automáticas. El `.dmg` solo sale con tag manual (decisión del usuario 3).
- Un `workflow_dispatch` que añada el `.dmg` a una release ya publicada (ver Preguntas abiertas).
- Versiones prerelease (`-beta.N`), CHANGELOG versionado en el repo y auto-update de la app (MVP §6).
- Publicar automáticamente el borrador de un tag manual: lo sigue publicando una persona.
- Cambiar `ci.yml`, `publish-assets` (salvo su condición `if:`, T7.4), la firma en sí (`signing-env.mjs`) o las verificaciones de macOS.
- Activar las releases inmutables o reglas de protección de tags en el repo. Es configuración de GitHub del usuario; el flujo es compatible con ellas (decisión 8).
- Releases de PR de forks: `push` a `main` solo ocurre tras un merge.
- Reutilizar la regex de `.githooks/commit-msg.mjs`: no exporta nada, y unificarla sería un refactor aparte.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Dos merges seguidos publican la misma versión o se pisan | Un solo grupo de concurrencia para `main`, sin `cancel-in-progress` (runs en serie). El run superviviente acumula los commits del pendiente cancelado (`dos_merges_acumulados`). `planRelease` exige superar el mayor tag existente (`version_calculada_ya_existe`, `version_no_supera_la_mayor`) |
| El tag creado por la release dispara el flujo de tags y genera un borrador duplicado | Los eventos de `GITHUB_TOKEN` no crean runs (verificado). CA12 lo comprueba en Actions |
| `gh release create` falla a medias y deja un borrador huérfano | Paso «Limpiar borrador huérfano» antes de crear (T7.2.4). *Re-run* es idempotente (decisión 4) |
| El token con escritura queda al alcance de `npm ci` o de los `build.rs` | Escritura solo en `create-release`, `publish-assets` y `publish-release`, ninguno de los cuales instala dependencias ni compila. `plan-release` y `build` en `contents: read` con `persist-credentials: false` (CA8) |
| La app instalada muestra una versión distinta de la del instalador | La versión se inyecta en `Cargo.toml` y `Cargo.lock` (no en `--config` de Tauri), así que `CARGO_PKG_VERSION` coincide. `set-version.mjs` lo comprueba con `cargo metadata --locked`. CA12 lo verifica en Ajustes |
| Inyectar la versión invalida la caché de Rust en cada release | El paso va después de `rust-cache` (T6.4): la clave se calcula con el `Cargo.lock` versionado |
| Clon superficial: `git tag --merged`/`git log` no ven el historial y la versión sale mal | `fetch-depth: 0` en `plan-release` y `create-release`. `release-plan.mjs` falla si `git` falla (T5.1) |
| Un commit mal tipado (`chore` que en realidad es una corrección) no publica | Es la regla elegida por el usuario. Queda documentada en R9 (T9.6) y en `docs/empaquetado.md`. El siguiente `fix` o `feat` lo acumula |
| La primera release, con todo el historial, tiene notas muy largas | Truncado a 125 000 caracteres (T3.2) con `- … y N cambios más` |
| Una regla de protección de tags `v*` impide que `GITHUB_TOKEN` cree el tag | Hoy no consta ninguna (ver Preguntas abiertas). Si existe, `gh release create` falla sin publicar y se añade el bypass para GitHub Actions |
| El minor llega a 255 en `0.x` (límite de MSI) | `applyBump` falla con el mensaje de `checkReleaseVersion` sin publicar nada (`bump_excede_msi`). Pasar a `1.0.0` con tag manual lo resuelve |
| El camino del tag manual cambia (validación, inyección, firma) y no se prueba en la PR | T10.3 opcional con `v0.0.1`. Si no se hace, comprobaciones estáticas de T8; el siguiente tag manual lo ejercitará |
| La verificación del camino de `main` solo es posible tras el merge | Dry-run real en la PR (CA10: cálculo, notas e instalador con la versión). CA12 tras el merge, con issue y plan de fix si falla (T10.4) |
| Un job con `needs` se salta en silencio por el `success()` implícito (un ancestro, directo o indirecto, sale `skipped` según el tipo de ref) y el run acaba en verde sin publicar | Todo job con `needs` empieza por `!cancelled()` y comprueba `needs.<job>.result == 'success'` explícitamente (T6.3, T7.1, T7.4). Comprobaciones `publish_release_condicion`, `publish_assets_condicion` y `jobs_con_needs_sin_success_implicito`. CA12 (publicada) y CA11 (borrador con cuatro ficheros) lo verifican en vivo |
| Firmar en `main` amplía el uso de los secretos | En `main` solo se entra por PR revisada con CI. Exposición equivalente a la de los tags (decisión 9). Sin certificados en el MVP, nada cambia |

## Preguntas abiertas

- **Primera release al fusionar este plan.** El merge publicará `v0.1.0` en `main`, con notas de todo el historial (decisión 3). ¿Te parece bien, o prefieres que la primera release tenga un texto fijo corto, sin la lista? Por defecto: se publica con la lista completa.
- **Reglas de protección de tags.** ¿Hay alguna regla o *ruleset* en el repo que restrinja crear tags `v*`? Si la hay, hay que permitir a GitHub Actions crearlos. Por defecto se supone que no hay ninguna.
- **`.dmg` para una release ya publicada.** Con este plan, el `.dmg` solo sale con un tag manual de versión **nueva** (decisión 6). ¿Quieres, en un plan posterior, un `workflow_dispatch` que construya macOS para un tag existente y lo añada a su release? Por defecto: no.
