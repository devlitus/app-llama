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

- **Disparadores:** `pull_request` filtrado por paths (el propio workflow, `src-tauri/tauri*.conf.json`, iconos y los scripts de empaquetado, firma, artefactos y tag) y `push` de tags `v*`. En los PR es un ensayo sin firma solo de Windows: el runner hospedado de macOS se quedaba en cola y bloqueaba las PR, así que macOS se construye solo en los tags `v*` (plan 013). En los tags `v*` el job de build construye Windows y macOS.
- **Job `build`** (matriz, `fail-fast: false`): `strategy.matrix.include` se calcula con `fromJSON` según `github.event_name`: `pull_request` → solo `windows-latest`; cualquier otro evento (tags `v*`) → `windows-latest` y `macos-latest`. No se usa `if` porque `matrix` no está disponible en `jobs.<id>.if` y un `if` por paso no evita pedir el runner.
  - `windows-latest`: genera los instaladores `.msi` y `.exe` (NSIS).
  - `macos-latest`: añade los targets `aarch64-apple-darwin` y `x86_64-apple-darwin`, compila con `--target universal-apple-darwin`, comprueba con `lipo` que cada binario de la `.app` contiene `x86_64` y `arm64`, y verifica la firma con `codesign`.
  - En ambas: validación con `scripts/check-bundle.mjs`, build con `tauri-apps/tauri-action@v1`, selección de instaladores con `scripts/release-artifacts.mjs select` y subida como artefacto `instaladores-<plataforma>`.
- **`projectPath: "."`:** la raíz del repo, donde está el workspace de Cargo y `src-tauri/`.
- **`tauriScript: "npm --prefix ui run tauri"`:** el CLI de Tauri vive en `ui/`. No se termina en `--`: `tauri-action@v1` (`execTauriCommand`) ya añade su propio `--` antes de `args` cuando el binario es `npm`. Con `... tauri --` la orden quedaba `... tauri -- build -- --target universal-apple-darwin` y `--target` llegaba a `cargo build`, rompiendo el build universal de macOS (issue #155).
- **Decisiones de T7.4:**
  - El paso de selección usa `shell: bash` para que `$RUNNER_TEMP` se expanda igual en Windows y macOS.
  - `artifactPaths` se pasa por `env: ARTIFACT_PATHS` y no se interpola en el script, para que el contenido de la salida del paso anterior nunca se interprete como código de shell.

### Borrador de release y sumas de verificación

- **Job `create-release`** (solo en tags `v*`, `ubuntu-latest`, `contents: write`): valida el tag con `scripts/check-release-tag.mjs`, lista las releases con `gh api --paginate` y decide con `check-release-tag.mjs pick-draft <tag>` (lee el JSON por stdin; `--paginate` concatena un array por página y `parsePaginatedReleases` los une). Reutiliza el borrador existente o crea uno con `gh api -X POST`, y expone `release_id`. Falla si el tag ya está publicado o hay varios borradores.
- **Job `build`:** `needs: create-release` con `if: ${{ !cancelled() && (needs.create-release.result == 'success' || needs.create-release.result == 'skipped') }}`: corre si el run no se canceló y `create-release` terminó bien o se saltó (no `always()`: cancelar el run detiene los builds). En los PR `create-release` queda `skipped`; si falla en un tag, `build` no corre. Solo construye: tauri-action no recibe `releaseId`, `tagName` ni token, y los instaladores salen del job como artefactos `instaladores-*`.
- **Permisos de `build`:** `contents: read` siempre y checkout con `persist-credentials: false`. `build` ejecuta código de dependencias (`npm ci`, `build.rs`), así que el token con escritura nunca está a su alcance (issue #156).
- **Job `publish-assets`** (solo en tags, `needs: [create-release, build]`, `contents: write`, sin `npm ci` ni compilación): descarga los artefactos `instaladores-*` con `merge-multiple`, ejecuta `release-artifacts.mjs merge dist`, comprueba que hay exactamente un `.msi`, un `-setup.exe`, un `.dmg` y `SHA256SUMS.txt`, y sube los cuatro al borrador con `gh release upload "$GITHUB_REF_NAME" … --clobber`. Es el único job que sube instaladores. Si `gh` no encontrase el borrador por tag, la alternativa es subir con `release_id` (se decide con el log real en T11.2).
- **Publicación:** el workflow nunca publica la release; pasar de borrador a publicada es un paso manual.

## Firma

La firma es opcional y solo se intenta en los tags `v*`; en los PR los pasos de firma salen como `skipped`. Los secretos se declaran únicamente en el paso "Resolver firma" del job `build` (y, para Windows, en "Importar certificado de Windows"). Ese paso ejecuta `scripts/signing-env.mjs`, que vuelca a `$GITHUB_ENV` solo las variables de los grupos completos. `build` conserva `contents: read` aunque firme: Tauri firma y notariza al empaquetar, y `publish-assets` sube los instaladores tal como salen en los artefactos.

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

1. **Subir la versión** en un PR:
   - Edita `[workspace.package] version` en el `Cargo.toml` **raíz**. No toques `src-tauri/Cargo.toml`, que la hereda (`version.workspace = true`); `crates/core` la hereda también.
   - Actualiza `Cargo.lock` con `cargo update --workspace` (solo toca los miembros del workspace).
   - Solo se admite `X.Y.Z` numérico (X e Y ≤ 255, Z ≤ 65535), sin prerelease, por el límite del `.msi`.
   - Comprueba el tag esperado: `node scripts/check-release-tag.mjs vX.Y.Z` debe imprimir `version=X.Y.Z` y salir con 0.
2. **Tras el merge**, desde `main` actualizado: `git tag vX.Y.Z` y `git push origin vX.Y.Z`. El tag debe ser exactamente `v` + la versión del paquete `app-llama`; si no, `create-release` falla y no se construye nada.
3. **Revisar el borrador** de la release en GitHub (instaladores `.msi`, `-setup.exe`, `.dmg` y `SHA256SUMS.txt`). Si hay un Mac disponible, pasar [checklist-prueba-mac.md](checklist-prueba-mac.md); si no, indicarlo en las notas de la release.
4. **Publicar a mano.** El workflow nunca publica.

### Relanzar un tag fallido

- Borrar el borrador y el tag y empezar de nuevo, o
- **Re-run all jobs** del workflow: `create-release` reutiliza el borrador existente y `publish-assets` vuelve a subir los cuatro ficheros con `--clobber`, sobrescribiendo los de un intento anterior.
- Si solo falló `publish-assets`, basta **Re-run failed jobs**: los artefactos `instaladores-*` del run siguen disponibles.
- Si el tag ya está publicado, `create-release` falla a propósito: una release publicada no se sobrescribe.
