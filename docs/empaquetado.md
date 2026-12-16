# Empaquetado

## Configuración de Tauri

- `src-tauri/tauri.conf.json` es la base. `tauri.windows.conf.json` y `tauri.macos.conf.json` se fusionan encima (JSON Merge Patch). `node scripts/check-bundle.mjs` valida los tres y forma parte del quality gate.
- La versión no se define en estos ficheros: la hereda Tauri de `[workspace.package]` del `Cargo.toml` raíz.
- **`upgradeCode` del `.msi`** (`bundle.windows.wix.upgradeCode`): se generó una sola vez y **no debe cambiar nunca**, porque si cambia se rompen las actualizaciones del `.msi`. Orden con la que se generó:

  ```
  node -p "require('crypto').randomUUID()"
  ```

## Iconos

- **Fuente:** `assets/icon/app-icon.svg`. Es un icono provisional geométrico (cuadrado redondeado con las iniciales "AL", letras como trazados, sin fuentes), cuadrado y con fondo transparente.
- **Regenerar** (desde la raíz del repo):

  ```
  npm --prefix ui run tauri -- icon assets/icon/app-icon.svg
  ```

  La salida va a `src-tauri/icons/`. Tras generar, se borran `src-tauri/icons/android/` y `src-tauri/icons/ios/`: el MVP no tiene destinos móviles y no se versionan.
- **Regla:** los ficheros de `src-tauri/icons/` nunca se editan a mano. Para cambiar el icono se modifica la fuente SVG y se regeneran.

## Workflow de release

Fichero: `.github/workflows/release.yml`.

- **Disparadores:** `pull_request` filtrado por paths (el propio workflow, `src-tauri/tauri*.conf.json`, iconos y los scripts de empaquetado, firma, artefactos, tag, plan de release e inyección de versión), `workflow_run` sobre el workflow `CI` (tipo `completed`, rama `main`) y `push` de tags `v*`. Con `workflow_run` corre siempre el `release.yml` de `main`, no el de la rama que lo dispara.
- **Tres modos**, según la ref:

  | Modo | Disparo | Qué hace |
  |---|---|---|
  | PR | `pull_request` | Ensayo solo de Windows, sin firma ni publicación. `plan-release` calcula la versión que se publicaría y se construye con ella. Corre también «Ensayo de publicación» (`rehearse-publish`). Los jobs de escritura salen `skipped` |
  | `main` | `workflow_run`: CI de `main` terminada | Release automática, solo si la CI del commit terminó en `success`: si algún commit nuevo lo merece, publica una release con los instaladores de Windows (ver [Versionado automático](#versionado-automático)) |
  | Tag `v*` | tag manual | Borrador de release con Windows y macOS (único camino del `.dmg`) que publica una persona |

- **Puerta de CI:** `plan-release` solo corre en `workflow_run` si la CI terminó con `conclusion == 'success'` (GitHub dispara el evento con cualquier resultado, también `cancelled`), salió de un evento `push` en la rama `main` y su `head_repository` es este repositorio. Las dos últimas condiciones evitan que la CI de un PR desde un fork con una rama llamada `main` dispare la release con secretos. Con la CI en rojo o cancelada, `plan-release` sale `skipped`, `build` y `publish-release` también, y el run termina en verde sin publicar nada. Los PR y los tags no esperan a la CI. El filtro `workflows: [CI]` usa el `name:` de `ci.yml`: si se renombra, la release deja de dispararse sin avisar (`ci.yml` lo recuerda en un comentario).
- **Job `plan-release`** (PR y `workflow_run`, no en tags; `ubuntu-latest`, `contents: read`, checkout con `fetch-depth: 0` y `persist-credentials: false`): ejecuta `scripts/release-plan.mjs --sha "$RELEASE_SHA"`, que calcula la versión y escribe las notas. `RELEASE_SHA` es `github.event.workflow_run.head_sha` en `main` y `github.sha` en PR. Se usa el `head_sha` porque con `workflow_run` `GITHUB_SHA` es el último commit de `main`, que no es necesariamente el que validó la CI si entró otro push mientras corría. El checkout lleva `ref: ${{ github.event.workflow_run.head_sha }}` (vacío fuera de `workflow_run`) y el resumen del run incluye `sha`. Solo usa `git`, `cargo metadata --no-deps` (no compila ni ejecuta `build.rs`) y scripts propios. Salidas: `release` (`true` si hay algo que publicar), `version` y `tag`. Vuelca las salidas y las notas en el resumen del run y sube las notas como artefacto `notas-release`.
- **Job `build`** (matriz, `fail-fast: false`): `strategy.matrix.include` se calcula con `fromJSON` según el tipo de ref: `startsWith(github.ref, 'refs/tags/v')` → `windows-latest` y `macos-latest`; cualquier otra ref (PR o `main`) → solo `windows-latest`. El runner hospedado de macOS se quedaba en cola y bloqueaba las PR, así que macOS se construye solo en los tags (planes 013 y 016). No se usa `if` porque `matrix` no está disponible en `jobs.<id>.if` y un `if` por paso no evita pedir el runner. En `workflow_run`, `build` solo corre si `plan-release` informa `release=true`, y su checkout usa el mismo `head_sha`.
  - **Inyección de versión:** el paso «Inyectar versión» ejecuta `node scripts/set-version.mjs "$VERSION"`, con la versión del tag manual (`create-release`) o la calculada (`plan-release`), pasada por variable de entorno. Reescribe `[workspace.package] version` de `Cargo.toml` y los miembros del workspace en `Cargo.lock` solo en la copia de trabajo del job, y lo comprueba con `cargo metadata --locked`. Va **después** de `Swatinem/rust-cache@v2` para que la clave de caché se calcule con el `Cargo.lock` versionado y no cambie en cada release. Así el instalador, Ajustes y el `User-Agent` llevan la versión publicada.
  - `windows-latest`: genera los instaladores `.msi` y `.exe` (NSIS).
  - `macos-latest`: añade los targets `aarch64-apple-darwin` y `x86_64-apple-darwin`, compila con `--target universal-apple-darwin`, comprueba con `lipo` que cada binario de la `.app` contiene `x86_64` y `arm64`, y verifica la firma con `codesign`.
  - En ambas: validación con `scripts/check-bundle.mjs`, build con `tauri-apps/tauri-action@v1`, selección de instaladores con `scripts/release-artifacts.mjs select` y subida como artefacto `instaladores-<plataforma>`.
- **`projectPath: "."`:** la raíz del repo, donde está el workspace de Cargo y `src-tauri/`.
- **`tauriScript: "npm --prefix ui run tauri"`:** el CLI de Tauri vive en `ui/`. No se termina en `--`: `tauri-action@v1` (`execTauriCommand`) ya añade su propio `--` antes de `args` cuando el binario es `npm`. Con `... tauri --` la orden quedaba `... tauri -- build -- --target universal-apple-darwin` y `--target` llegaba a `cargo build`, rompiendo el build universal de macOS (issue #155).
- **Decisiones de T7.4:**
  - El paso de selección usa `shell: bash` para que `$RUNNER_TEMP` se expanda igual en Windows y macOS.
  - `artifactPaths` se pasa por `env: ARTIFACT_PATHS` y no se interpola en el script, para que el contenido de la salida del paso anterior nunca se interprete como código de shell.

### Borrador de release y sumas de verificación

- **Job `create-release`** (solo en tags `v*`, `ubuntu-latest`, `contents: write`): hace checkout con `fetch-depth: 0` para ver todos los tags, valida el tag con `scripts/check-release-tag.mjs` (formato `vX.Y.Z` y estrictamente mayor que cualquier otro tag `v*`; expone `version`), lista las releases con `gh api --paginate` y decide con `check-release-tag.mjs pick-draft <tag>` (lee el JSON por stdin; `--paginate` concatena un array por página y `parsePaginatedReleases` los une). Reutiliza el borrador existente o crea uno con `gh api -X POST`, y expone `release_id`. Falla si el tag ya está publicado o hay varios borradores.
- **Job `build`:** `needs: [create-release, plan-release]` con un `if` que empieza por `!cancelled()` y acepta `success` o `skipped` en cada uno (no `always()`: cancelar el run detiene los builds). Cada `needs` se salta según el evento (`create-release` en PR y `workflow_run`, `plan-release` en tags y en `workflow_run` sin CI verde); si falla uno, `build` no corre. Solo construye: tauri-action no recibe `releaseId`, `tagName` ni token, y los instaladores salen del job como artefactos `instaladores-*`.
- **Permisos de `build`:** `contents: read` siempre y checkout con `persist-credentials: false`. `build` ejecuta código de dependencias (`npm ci`, `build.rs`), así que el token con escritura nunca está a su alcance (issue #156).
- **Job `publish-assets`** (solo en tags, `needs: [create-release, build]`, `if` con `!cancelled()` y `result == 'success'` de ambos, `contents: write`, sin `npm ci` ni compilación): descarga los artefactos `instaladores-*` con `merge-multiple`, ejecuta `release-artifacts.mjs merge dist`, comprueba que hay exactamente un `.msi`, un `-setup.exe`, un `.dmg` y `SHA256SUMS.txt`, y sube los cuatro al borrador con `gh release upload "$GITHUB_REF_NAME" … --clobber`. Es el único job que sube instaladores. Si `gh` no encontrase el borrador por tag, la alternativa es subir con `release_id` (se decide con el log real en T11.2).
- **Job `publish-release`** (solo con `workflow_run`, `if` con `github.event_name == 'workflow_run'`, `needs: [plan-release, build]`, `contents: write`, sin `npm ci`, toolchain de Rust ni `cargo`): corre solo si `plan-release` y `build` terminaron en `success` y `release=true`. Descarga `instaladores-windows` y `notas-release`, une las sumas con `release-artifacts.mjs merge`, comprueba que hay exactamente un `.msi`, un `-setup.exe`, ningún `.dmg` y `SHA256SUMS.txt`, borra un borrador huérfano del mismo tag (`pick-draft` → `action=reuse`) y publica con `gh release create "$TAG" … --target "$RELEASE_SHA" --notes-file notas/release-notes.md --latest`. `gh` crea un borrador, sube los ficheros y publica, en ese orden (compatible con las releases inmutables). El checkout y `RELEASE_SHA` toman el `head_sha` validado por la CI. El tag lo crea GitHub sobre ese SHA y, como lo hace `GITHUB_TOKEN`, no dispara el flujo de tags.
- **Job `rehearse-publish`** («Ensayo de publicación»; solo en PR, `needs: [plan-release, build]`, `ubuntu-latest`, `contents: read`, sin `gh`): existe para probar `actions/download-artifact` en cada PR sin publicar nada, porque de otro modo solo se ejercitaría en la release real de `main`. Descarga `instaladores-windows`, `notas-release` y, con `pattern: instaladores-*` y `merge-multiple`, todos los instaladores en `dist-patron`. Une las sumas con `release-artifacts.mjs merge` y comprueba que hay exactamente un `.msi` y un `-setup.exe` en `dist` y `dist-patron`, y que existen `dist/SHA256SUMS.txt` y `notas/release-notes.md`. Duplica de forma acotada las comprobaciones de `publish-release`.
- **Condiciones de job:** todo job con `needs` empieza por `!cancelled()` y comprueba `needs.<job>.result == 'success'` de forma explícita. Sin función de estado, GitHub antepone `success()`, que cuenta los ancestros `skipped` (siempre hay uno según la ref), y el job se saltaría en silencio con el run en verde.
- **Publicación:** el borrador de un tag manual nunca se publica solo: pasar a publicada es un paso manual. La release de `main` se publica directamente.

### Permisos

Solo `create-release`, `publish-assets` y `publish-release` declaran `contents: write`; ninguno instala dependencias ni compila. `plan-release` y `build` van con `contents: read` y checkout con `persist-credentials: false`, y `build` no recibe token ni `releaseId`. En `main`, el único job con escritura es `publish-release`. `rehearse-publish` también es de solo lectura (`contents: read`). Los `setup-node` de `release.yml` llevan `package-manager-cache: false` para que no se restaure una caché de npm en jobs con escritura o que generan instaladores.

### Versiones de las actions

Versiones mayores fijadas: `actions/checkout@v7`, `actions/setup-node@v7`, `actions/upload-artifact@v7`, `actions/download-artifact@v8`, `Swatinem/rust-cache@v2` y `tauri-apps/tauri-action@v1`. Las de `actions/*` corren en Node 24, que exige un runner ≥ 2.327.1 (los hospedados por GitHub ya lo cumplen).

## Versionado automático

La versión publicada sale de los commits (Conventional Commits, [R9](GOVERNANCE.md)). Cada merge a `main` se compara con el último tag `v*` alcanzable, y el nivel es el **mayor** de todos los commits del rango, incluidos los de la rama fusionada.

| Commit | Nivel |
|---|---|
| `!` en el asunto o pie `BREAKING CHANGE:` / `BREAKING-CHANGE:`, sea cual sea el tipo | major (minor en `0.x`) |
| `feat` | minor |
| `fix`, `perf`, `revert` (incluido el `Revert "…"` de git) | patch |
| `docs`, `style`, `refactor`, `test`, `build`, `ci`, `chore` | sin release |
| `Merge pull request …` y asuntos no convencionales | se ignoran |

- **Regla `0.x`:** mientras la versión sea `0.y.z`, un cambio incompatible o un `feat` suben el minor (`0.(y+1).0`) y un patch sube `0.y.(z+1)`. Desde `x.y.z` con x ≥ 1, un cambio incompatible sube `(x+1).0.0`. Pasar a `1.0.0` lo decide una persona con un tag manual `v1.0.0`; desde ahí rige la regla normal.
- **Sin release:** un merge cuyos commits no tienen ningún tipo publicable (solo `docs`, `chore`, `test`…) no publica nada. Un commit mal tipado (un `chore` que en realidad corrige algo) no publica; el siguiente `fix` o `feat` lo acumula.
- **Primera release:** si no hay ningún tag `v*` alcanzable, la versión es la base de `Cargo.toml` (`0.1.0`) tal cual, sin bump, y se publica si hay algún commit publicable.
- **Límites del `.msi`:** la versión calculada debe ser `X.Y.Z` numérica (X e Y ≤ 255, Z ≤ 65535). Si se supera, `plan-release` falla sin publicar.
- **La versión vive en el tag.** `[workspace.package] version` del `Cargo.toml` raíz es la **versión base** y en `main` se queda en `0.1.0`: no se toca ni se commitea ningún bump. Motivos: hay tests que fijan `0.1.0` (`about.rs`, `ipc_app_info_responde`) y, con un bump commiteado, dejarían de pasar (`crates/core/src/about.rs` y `ipc_app_info_responde` en `src-tauri/src/lib.rs`). Además, ese commit lo empujaría el workflow directamente a `main`, sin pasar por el hook `commit-msg`, el quality gate ni la CI de una PR. El build inyecta la versión del tag solo en su copia de trabajo.
- **Notas de release:** se generan con los commits del rango, agrupados en «Cambios incompatibles», «Novedades», «Correcciones», «Rendimiento» y «Reversiones» (las secciones vacías se omiten y `docs`, `chore`, etc. no aparecen), con la cabecera `Cambios desde vX.Y.Z.` o `Primera release de app-llama.` y un pie fijo sobre la firma y el `.dmg`. Se truncan a 125 000 caracteres, el máximo que admite GitHub; si ni una entrada cabe, se publica solo la línea de cambios omitidos. Las menciones `@usuario` se muestran como código para no notificar a nadie.
- **Vista previa:** `node scripts/release-plan.mjs --sha HEAD --notes-out <fichero>` imprime `release`, `version`, `tag` y `previous_tag` y escribe las notas, sin tocar el repo. En un PR, el resumen del job `plan-release` muestra lo mismo.
- **Concurrencia:** los runs de `main` comparten grupo y se ejecutan de uno en uno. Si llegan varios merges seguidos, GitHub cancela los pendientes intermedios y el run que queda acumula sus commits en una sola release; nunca salen dos con la misma versión. Con `workflow_run`, `github.ref` sigue siendo `refs/heads/main`, así que el grupo no cambia. Un run sin puerta (CI roja o cancelada) puede sustituir a uno pendiente con CI verde; no se pierde nada, porque el siguiente commit con CI verde acumula esos cambios.

## Firma

La firma es opcional y se intenta fuera de los PR (tags `v*` y `workflow_run` de `main`, con `if: github.event_name != 'pull_request'`); en los PR los pasos de firma salen como `skipped`. Una release publicada debe ir firmada en cuanto existan certificados. Cualquiera con permiso de escritura puede empujar a `main` igual que puede crear un tag `v*`, así que la exposición de los secretos es la misma que con los tags; el flujo del equipo (R10) solo entra en `main` por PR. Los secretos se declaran únicamente en el paso "Resolver firma" del job `build` (y, para Windows, en "Importar certificado de Windows"). Ese paso ejecuta `scripts/signing-env.mjs`, que vuelca a `$GITHUB_ENV` solo las variables de los grupos completos. `build` conserva `contents: read` aunque firme: Tauri firma y notariza al empaquetar, y `publish-assets` y `publish-release` suben los instaladores tal como salen en los artefactos.

| Secreto | Plataforma | Grupo | Cómo obtenerlo |
|---|---|---|---|
| `APPLE_CERTIFICATE` | macOS | firma | Certificado "Developer ID Application" exportado como `.p12` y codificado en base64 en una sola línea |
| `APPLE_CERTIFICATE_PASSWORD` | macOS | firma | Contraseña elegida al exportar el `.p12` |
| `APPLE_SIGNING_IDENTITY` | macOS | firma | Nombre del certificado, p. ej. `Developer ID Application: Nombre (TEAMID)` (`security find-identity -v -p codesigning`) |
| `APPLE_ID` | macOS | notarización | Apple ID de la cuenta de desarrollador |
| `APPLE_PASSWORD` | macOS | notarización | Contraseña específica de aplicación creada en appleid.apple.com |
| `APPLE_TEAM_ID` | macOS | notarización | Team ID de la cuenta (developer.apple.com, Membership) |
| `WINDOWS_CERTIFICATE` | Windows | firma | Certificado de firma de código `.pfx` codificado en base64 en una sola línea |
| `WINDOWS_CERTIFICATE_PASSWORD` | Windows | firma | Contraseña del `.pfx` |

`WINDOWS_TIMESTAMP_URL` es una variable de repositorio (no un secreto) y es opcional; por defecto se usa `http://timestamp.digicert.com`.

**Regla de grupos completos:** cada grupo es todo o nada. Un grupo a medias hace fallar el job con un mensaje que nombra las variables que faltan, nunca sus valores. La notarización exige además el grupo de firma de macOS. Los valores no pueden contener saltos de línea.

| Combinación | macOS | Windows |
|---|---|---|
| Sin secretos | `mode=adhoc` (firma ad-hoc `-`) | `mode=unsigned` |
| Firma completa | `mode=signed` (Developer ID) | `mode=signed` (certificado importado y `--config` con el thumbprint) |
| Firma + notarización completa | `mode=signed`, notarizado | no aplica |
| Grupo incompleto | el job falla | el job falla |

En macOS firmado, el job comprueba `Authority=Developer ID Application` con `codesign -dv`. Si además hay notarización, comprueba con `spctl -a -vv -t install` que el `.dmg` es `accepted` con `source=Notarized Developer ID`.

**Aviso:** la ruta firmada no se ha podido probar sin certificados reales. El build de macOS (universal, `lipo`, `codesign` ad hoc) solo se verifica en los tags `v*`; el ensayo de PR cubre solo Windows. El primer build firmado puede requerir ajustes; si `APPLE_SIGNING_IDENTITY` del entorno no sustituye al `"-"` de `tauri.macos.conf.json`, el plan alternativo es generar un `--config` con la identidad, como ya se hace en Windows.

## Publicar una versión

### Camino normal: el merge

1. Trabaja en tu rama con commits convencionales (R9): el tipo decide la release (ver [Versionado automático](#versionado-automático)).
2. Al fusionar la PR en `main` y terminar la CI en verde, el run de `Release` calcula la versión y, si hay algún commit publicable, publica sola una release con `.msi`, `-setup.exe` y `SHA256SUMS.txt`, marcada como *Latest*. No hay que tocar `Cargo.toml` ni crear tags.
3. Comprueba en Actions que el job «Publicar release» terminó y que la release tiene los tres ficheros.

### Tag manual (`.dmg` o salto a mano)

Sirve para lo que la release automática no hace: el `.dmg` de macOS o una versión decidida a mano (por ejemplo `v1.0.0`).

1. Elige una versión `vX.Y.Z` **estrictamente mayor** que todos los tags `v*` existentes. Solo se admite `X.Y.Z` numérico (X e Y ≤ 255, Z ≤ 65535), sin prerelease, por el límite del `.msi`. Compruébalo: `node scripts/check-release-tag.mjs vX.Y.Z` debe imprimir `version=X.Y.Z` y salir con 0.
2. Desde `main` actualizado: `git tag vX.Y.Z` y `git push origin vX.Y.Z`. El build inyecta esa versión; `Cargo.toml` no cambia.
3. **Revisar el borrador** de la release en GitHub (instaladores `.msi`, `-setup.exe`, `.dmg` y `SHA256SUMS.txt`). Si hay un Mac disponible, pasar [checklist-prueba-mac.md](checklist-prueba-mac.md); si no, indicarlo en las notas de la release.
4. **Publicar a mano.** El workflow no publica los borradores de los tags manuales.

La siguiente release automática parte del mayor tag alcanzable desde `main`, también si es manual.

### Relanzar un run de `main`

- Si la CI de `main` falló por un fallo intermitente, se relanza **la CI**, no la Release. Al terminar en verde dispara la Release del mismo SHA. Relanzar la Release conserva el `head_sha` original del evento.
- La Release se relanza siempre con **«Re-run all jobs»**, **no** con «Re-run failed jobs». Con «all jobs», `plan-release` vuelve a calcular: si el tag ya se creó, el rango queda vacío y sale `release=false`, sin hacer nada. Con «failed jobs» se reutilizarían las salidas antiguas de `plan-release` (`release=true` y el mismo tag) y `publish-release` intentaría publicar otra vez sobre una release que puede existir ya.
- *Re-run all jobs* es seguro: si ya publicó, no hace nada; si falló a medias, `publish-release` borra el borrador huérfano de ese tag y vuelve a crear la release.
- Error **«la versión calculada vX.Y.Z no supera el tag existente vA.B.C»**: se relanzó un run antiguo cuando ya hay tags posteriores, o un tag manual ocupa esa versión. Falla de forma segura y no publica nada; el último run de `main` ya acumula esos commits.

### Relanzar un tag manual fallido

- Borrar el borrador y el tag y empezar de nuevo, o
- **Re-run all jobs** del workflow: `create-release` reutiliza el borrador existente y `publish-assets` vuelve a subir los cuatro ficheros con `--clobber`, sobrescribiendo los de un intento anterior.
- Si solo falló `publish-assets`, basta **Re-run failed jobs**: los artefactos `instaladores-*` del run siguen disponibles.
- Si el tag ya está publicado, `create-release` falla a propósito: una release publicada no se sobrescribe.
