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

- **Disparadores:** `pull_request` filtrado por paths (el propio workflow, `src-tauri/tauri*.conf.json`, iconos y los scripts de empaquetado, firma, artefactos y tag) y `push` de tags `v*`. En los PR es un ensayo sin firma; en los tags `v*` es el mismo job de build.
- **Job `build`** (matriz, `fail-fast: false`):
  - `windows-latest`: genera los instaladores `.msi` y `.exe` (NSIS).
  - `macos-latest`: añade los targets `aarch64-apple-darwin` y `x86_64-apple-darwin`, compila con `--target universal-apple-darwin`, comprueba con `lipo` que cada binario de la `.app` contiene `x86_64` y `arm64`, y verifica la firma con `codesign`.
  - En ambas: validación con `scripts/check-bundle.mjs`, build con `tauri-apps/tauri-action@v1`, selección de instaladores con `scripts/release-artifacts.mjs select` y subida como artefacto `instaladores-<plataforma>`.
- **`projectPath: "."`:** la raíz del repo, donde está el workspace de Cargo y `src-tauri/`.
- **`tauriScript: "npm --prefix ui run tauri"`:** el CLI de Tauri vive en `ui/`. No se termina en `--`: `tauri-action@v1` (`execTauriCommand`) ya añade su propio `--` antes de `args` cuando el binario es `npm`. Con `... tauri --` la orden quedaba `... tauri -- build -- --target universal-apple-darwin` y `--target` llegaba a `cargo build`, rompiendo el build universal de macOS (issue #155).
- **Decisiones de T7.4:**
  - El paso de selección usa `shell: bash` para que `$RUNNER_TEMP` se expanda igual en Windows y macOS.
  - `artifactPaths` se pasa por `env: ARTIFACT_PATHS` y no se interpola en el script, para que el contenido de la salida del paso anterior nunca se interprete como código de shell.
