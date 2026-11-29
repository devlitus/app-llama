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
