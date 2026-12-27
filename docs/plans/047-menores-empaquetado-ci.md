# 047 — Menores de empaquetado, release y CI

- **Tipo:** chore
- **Estado:** hecho (aprobado el 2026-12-17; P1 = B)
- **Rama:** chore/047-menores-empaquetado-ci
- **Fase del roadmap:** posterior al MVP ([docs/MVP.md](../MVP.md)). Agrupa los hallazgos `minor` de los scripts de empaquetado y release que dejó la revisión del plan 010 (#147, #148, #149, #150, #151, #152, #153, #154 y, solo macOS, #159 y #160) y los de CI que dejó el plan 036 (#296, #297).

## Objetivo

Que los scripts de empaquetado y release den mensajes de error claros en vez de `TypeError` o `'undefined'`, que sus reglas importantes tengan un test que falle si alguien las rompe, y que las notas de release no notifiquen a desconocidos aunque un asunto lleve comillas invertidas sueltas. Al terminar se cierran 12 issues (P1 = B).

## Contexto

### Triaje contra `main` (commit `f659a82`)

Ninguna issue está resuelta del todo. Solo #152 y el punto 3 de #159 están resueltos en parte.

| Issue | Estado en `main` | Tarea |
|---|---|---|
| #147 | **Vigente.** `checkVersion` (`scripts/lib/bundle-config.mjs:65-68`) hace `"version" in file`; con `windows: undefined` lanza `TypeError`. Además `mergePatch(base, undefined)` devuelve `undefined` (línea 24) y `checkTargets` falla con `merged.windows.bundle`. | T2 |
| #148 | **Vigente.** `checkIdentifier` y `checkName` (`bundle-config.mjs:52-63`) interpolan `'${id}'` / `'${name}'`: si falta el campo, el mensaje dice `'undefined'`. | T2 |
| #149 | **Vigente.** `scripts/lib/bundle-config.test.mjs` no tiene ningún test que rompa la regla `[categoria]` por sí sola. | T2 |
| #150 | **Vigente.** `readJson` (`scripts/check-bundle.mjs:11-19`) acepta `null`, arrays o números. | T2 |
| #151 | **Vigente.** `scripts/lib/release-version.test.mjs` no prueba minor > 255 ni ceros iniciales en minor o patch. `version_de_metadata_sin_app` y `_duplicada` solo comprueban `Error`. No hay ningún caso `v0.1.0-rc` frente a `v0.1.0`. | T3 |
| #152 | **Resuelta en parte.** Ya no se llama a `cargo` desde `scripts/check-release-tag.mjs`, y `readAllTags` usa `cwd: ROOT` desde el plan 036 (D9). Lo que sigue: `execFileSync("git", …)` (línea 16) no fija `stdio`, así que si git falla, su stderr sale dos veces (heredado y dentro de `error.message`). | T3 |
| #153 | **Vigente.** En `scripts/lib/signing-env.test.mjs` faltan: un thumbprint de 42 hex, una URL `xhttp://`, `mode` en `valor_con_retorno_de_carro_rechazado` y el caso de firma a medias con notarización completa. | T4 |
| #154 | **Vigente.** `baseName` es privada (`scripts/lib/release-artifacts.mjs:12`), y el CLI repite la lógica con `basename(source.replaceAll("\\", "/"))` (`scripts/release-artifacts.mjs:35`). Si `--paths` vale `'"x"'`, falla con `paths.filter is not a function`. `runSelect`, `runMerge` y `parseSumsLine` no tienen tests. | T5 |
| #296 | **Vigente.** El helper `sinSeparador` sigue en `scripts/lib/release-bump.test.mjs:200` y se usa en las líneas 203, 207 y 211. | T6 |
| #297 | **Vigente.** `CODE_SPAN = /(\`[^\`]*\`)/` (`scripts/lib/release-notes.mjs:23`) sigue sin tratar las comillas sin pareja ni los tramos de varias comillas. | T6 |
| #159 | **Vigente (1 y 2).** `.github/workflows/release.yml:287` (`details="$(codesign -dv …)"`) y `:300` (`assessment="$(spctl -a -vv -t install "${dmgs[0]}" …)"`) siguen igual bajo `set -euo pipefail`. **El punto 3 está obsoleto:** era una incoherencia de texto del plan 010, que ya está cerrado e integrado, y no hay nada que cambiar. | T7 |
| #160 | **Vigente.** `docs/instalacion-sin-firma.md:40` dice «puedes seguir los pasos de arriba o la orden `xattr`». El paso 8 de `docs/checklist-prueba-mac.md:24` solo usa Finder. En la línea 43 faltan `library.json` (`crates/core/src/library/index.rs:9`) y las copias `.bak`/`.tmp` (`crates/core/src/download/store.rs:13-14`, `crates/core/src/config/json_file.rs:33,48`). | T7 |

### Decisiones del plan

- **D1 — #147: `windows`/`macos` ausentes cuentan como `{}`.** Al entrar en `checkBundleConfig`, `windows ?? {}` y `macos ?? {}`. Así `checkVersion`, `mergePatch` y las reglas que leen `merged.*` reciben siempre un objeto. `base` sigue siendo obligatorio: el CLI lo lee con `optional: false`.
- **D2 — #148: mensajes exactos.**
  - Si `identifier` no es `string`: `` [identificador] falta `identifier` o no es una cadena ``.
  - Si `productName` no es `string`: `` [nombre] falta `productName` o no es una cadena ``.
  - Si es una cadena pero no es válida, se mantienen los mensajes actuales. En `[nombre]` se quita «ausente o», que ya no aplica: `[nombre] productName '${name}' con caracteres no válidos en un nombre de fichero`.
- **D3 — #150: parseo puro y testeable.** Nueva función exportada `parseConfigJson(name, text)` en `scripts/lib/bundle-config.mjs`:
  - Si el JSON no es válido, lanza `` `${name}: no se pudo leer como JSON (${error.message})` ``.
  - Si no es un objeto plano (`null`, array, número, cadena, booleano), lanza `` `${name}: debe contener un objeto JSON` ``.
  - `readJson` de `scripts/check-bundle.mjs` la usa tras `readFileSync`. Un error de lectura del disco sale con el mensaje de `fs`, que ya incluye la ruta.
- **D4 — #152: `stdio: ["ignore", "pipe", "pipe"]`** en el `execFileSync` de `readAllTags`, igual que `run()` en `scripts/release-plan.mjs:27`. El stderr de git solo llega dentro de `error.message`, que el `catch` imprime una vez.
- **D5 — #154: un solo helper y la E/S en la lib.** En `scripts/lib/release-artifacts.mjs`:
  - `installerFileName(path)` (exportada) sustituye a `baseName`: `path.split(/[\\/]/).pop()`. La usan `pickOne` y la selección.
  - `parsePathsArg(text)` (exportada):
    - Si `JSON.parse` falla, lanza `` `--paths no es JSON válido (${error.message})` ``.
    - Si el resultado no es un array, o algún elemento no es `string`, lanza `--paths debe ser un array JSON de rutas`.
  - `parseSha256SumsLine(line)` (exportada): se mueve tal cual desde el CLI (`/^(\S+) {2}(.+)$/`), con el mismo mensaje `línea de sumas con formato inválido: ${line}`.
  - `selectArtifacts({ platform, paths, out })` y `mergeSums(dir)` (exportadas, `async`) contienen la lógica que hoy está en `runSelect` y `runMerge`, sin cambios de comportamiento. Los ficheros de salida son `SHA256SUMS-${platform}.txt` y `SHA256SUMS.txt`, y en el merge solo cuentan los que casan con `/^SHA256SUMS-.+\.txt$/`.
  - El CLI se queda en parsear los argumentos (`parseArgs`) y delegar en la lib. Desaparece la importación de `basename`.
- **D6 — #297: tramos de código según CommonMark.** `escapeMentions(text)` recorre el texto así:
  1. Una racha de *n* comillas invertidas abre un tramo de código si más adelante hay otra racha de **exactamente** *n*. El tramo, con sus delimitadores, se copia intacto.
  2. Una racha sin pareja es literal: cada una de sus comillas se emite como `` \` ``. Con la barra delante, CommonMark no la empareja con las que añade el escapado.
  3. El texto de fuera de los tramos se sigue escapando con la `MENTION` actual (`$1\`@$2\``).
  - Las barras invertidas que ya traiga el texto no se interpretan: ver Riesgos.
- **D7 — #296:** `sinSeparador` pasa a llamarse `missingNulError`. No cambia nada más.
- **D8 — #159.3** se cierra sin cambios (lo comenta el orchestrator en T1).
- **D9 — P1 = B (usuario, 2026-12-17):** #159 y #160 se resuelven con T7 sin verificación en un Mac.

### Restricciones heredadas (memoria larga)

- **aserto-debil:** los tests nuevos comparan mensajes exactos o regex específicas, nunca solo `Error`.
- **fixture-distinto-del-plan:** las entradas de las tablas de tests se copian literalmente.
- **condicion-sin-test:** en las tareas que solo añaden tests (T3 en parte, T4), el reviewer comprueba con una mutación que cada test nuevo falla con la mutación indicada.

## Criterios de aceptación

- **CA1** — Dado `checkBundleConfig` con `windows: undefined` o `macos: null`, cuando se valida, entonces no lanza y devuelve solo los errores de reglas (`[targets]`, `[upgrade-code]`, `[firma-mac]`).
- **CA2** — Dada una config sin `identifier` o sin `productName`, cuando se valida, entonces el único error es el mensaje exacto de D2 y no contiene `undefined`.
- **CA3** — Dada `bundle.category: "Utility"`, cuando se valida, entonces hay un único error y empieza por `[categoria]`.
- **CA4** — Dado un fichero de plataforma cuyo contenido es `null`, `[]` o `5`, cuando se parsea con `parseConfigJson`, entonces lanza un error que empieza por el nombre del fichero. Además, `node scripts/check-bundle.mjs` sobre el repo sigue imprimiendo `config de empaquetado OK` y sale con 0.
- **CA5** — Dados `"0.256.0"`, `"1.01.0"` y `"1.0.01"`, cuando se llama a `checkReleaseVersion`, entonces devuelve un mensaje: para el primero, exactamente `minor 256 excede el máximo de MSI (255)`.
- **CA6** — Dada una release `v0.1.0-rc` (borrador o publicada) y el tag `v0.1.0`, cuando se llama a `pickDraftRelease`, entonces devuelve `{ action: "create" }`.
- **CA7** — Dado `scripts/check-release-tag.mjs`, cuando se inspecciona `readAllTags`, entonces el `execFileSync` de git lleva `stdio: ["ignore", "pipe", "pipe"]` y `cwd: ROOT`.
- **CA8** — Dados los cuatro huecos de #153, cuando se aplica la mutación de cada uno (quitar `$` de `THUMBPRINT_PATTERN`, quitar `^` de `TIMESTAMP_URL_PATTERN`, quitar `&& errors.length === 0` en `resolveWindows`, cambiar el orden o la condición de los errores de macOS), entonces falla al menos un test.
- **CA9** — Dado `parsePathsArg('"x"')`, cuando se llama, entonces lanza `--paths debe ser un array JSON de rutas`. Además, `rg -n "basename" scripts/release-artifacts.mjs` no devuelve nada.
- **CA10** — Dado un directorio temporal con dos instaladores de Windows, cuando se llama a `selectArtifacts` y después a `mergeSums`, entonces se copian los ficheros y `SHA256SUMS.txt` contiene los hashes SHA-256 reales, ordenados por nombre.
- **CA11** — Dado ``escapeMentions("usar ` y avisar a @octocat")``, cuando se escapa, entonces la comilla suelta sale como `` \` `` y `@octocat` queda entre comillas invertidas (salida exacta en la tabla de T6). Dado ``usar ``npm i @scope/pkg`` y @otro``, devuelve el tramo doble intacto y solo `@otro` escapado.
- **CA12** — Dado el repo tras T6, cuando se ejecuta `rg -n "sinSeparador" scripts`, entonces no devuelve nada.
- **CA13** — Dado el plan terminado, cuando se ejecuta `node scripts/quality-gate.mjs`, entonces sale con 0.
- **CA14** — Dado `.github/workflows/release.yml`, cuando se ejecutan los tests de T7, entonces ninguna asignación `="$(codesign` o `="$(spctl` queda sin `|| {` en la misma línea, y no aparece `-t install`.

## Tareas

Las tareas T2 a T7 no dependen entre sí. Se ejecutan en orden en el worktree del plan.

### T1 — Triaje y cierres sin cambios (orchestrator)
- **Ficheros/módulos:** ninguno (solo `gh`).
- **Depende de:** —
- **Cubre:** —
- **Subtareas:**
  - [x] T1.1 Comentar en #152 que la parte del `cwd` y de `cargo` quedó resuelta en el plan 036 (D9) y que T3 corrige el stderr duplicado. Se cierra con el commit de T3.
  - [x] T1.2 Comentar en #159 que el punto 3 es una incoherencia de texto del plan 010, ya cerrado, y no requiere cambios (D8).
  - [x] T1.3 P1 = B: no se cierra nada aquí; #159 y #160 se cierran con T7.
- **Tests unitarios:** no aplica.

### T2 — bundle-config y check-bundle: tolerancia, mensajes y parseo
- **Ficheros/módulos:** `scripts/lib/bundle-config.mjs`, `scripts/lib/bundle-config.test.mjs`, `scripts/check-bundle.mjs`
- **Depende de:** —
- **Cubre:** CA1, CA2, CA3, CA4. Cierra #147, #148, #149 y #150 (`Closes #147`, `Closes #148`, `Closes #149`, `Closes #150`).
- **Subtareas:**
  - [x] T2.1 Tests rojos de D1 y normalización `windows ?? {}` / `macos ?? {}` en `checkBundleConfig`.
  - [x] T2.2 Tests rojos de D2 y nuevos mensajes en `checkIdentifier` y `checkName`.
  - [x] T2.3 Tests de `[categoria]` (#149).
  - [x] T2.4 Tests rojos de `parseConfigJson` (D3), implementarla y usarla en `readJson` de `check-bundle.mjs`.
  - [x] T2.5 Ejecutar `node scripts/check-bundle.mjs` en el repo: tiene que imprimir `config de empaquetado OK` y salir con 0.
- **Tests unitarios** (en `bundle-config.test.mjs`, con `validConfig()` y `validIo()` actuales):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `plataforma_windows_ausente_no_lanza` | `validConfig()` con `windows = undefined` | No lanza; los prefijos de los errores son exactamente `["[targets]", "[upgrade-code]"]` y el de `[targets]` menciona `Windows` |
  | `plataforma_macos_null_no_lanza` | `validConfig()` con `macos = null` | No lanza; prefijos exactamente `["[targets]", "[firma-mac]", "[firma-mac]"]` y el de `[targets]` menciona `macOS` |
  | `identificador_ausente_mensaje_explicito` | `delete c.base.identifier` | Un único error, igual a `` [identificador] falta `identifier` o no es una cadena `` |
  | `identificador_no_cadena_mensaje_explicito` | `c.base.identifier = 5` | El mismo error único y exacto |
  | `nombre_ausente_mensaje_explicito` | `delete c.base.productName` | Un único error, igual a `` [nombre] falta `productName` o no es una cadena `` |
  | `nombre_con_barra_rechazado` (ampliado) | `productName = "app/llama"` | Un único `[nombre]`, igual a `[nombre] productName 'app/llama' con caracteres no válidos en un nombre de fichero` |
  | `categoria_incorrecta_rechazada` | `c.base.bundle.category = "Utility"` | `assertSingleRule(…, "categoria")` |
  | `categoria_ausente_rechazada` | `delete c.base.bundle.category` | `assertSingleRule(…, "categoria")` |
  | `parse_config_json_objeto` | `("tauri.conf.json", '{"a":1}')` | `{ a: 1 }` |
  | `parse_config_json_null_nombra_fichero` | `("tauri.windows.conf.json", "null")` | Lanza con el mensaje exacto `tauri.windows.conf.json: debe contener un objeto JSON` |
  | `parse_config_json_array_rechazado` | `("tauri.macos.conf.json", "[]")` | Lanza con el mensaje exacto `tauri.macos.conf.json: debe contener un objeto JSON` |
  | `parse_config_json_numero_rechazado` | `("tauri.conf.json", "5")` | Lanza con el mensaje exacto `tauri.conf.json: debe contener un objeto JSON` |
  | `parse_config_json_invalido` | `("tauri.macos.conf.json", "{")` | Lanza; el mensaje casa con `/^tauri\.macos\.conf\.json: no se pudo leer como JSON \(/` |

### T3 — release-version y check-release-tag: huecos de test y stderr
- **Ficheros/módulos:** `scripts/lib/release-version.test.mjs`, `scripts/check-release-tag.mjs`
- **Depende de:** —
- **Cubre:** CA5, CA6, CA7. Cierra #151 y #152 (`Closes #151`, `Closes #152`).
- **Subtareas:**
  - [x] T3.1 Añadir y ajustar los tests de la tabla. El código de `release-version.mjs` no cambia: ya se comporta bien. El reviewer verifica cada test con su mutación.
  - [x] T3.2 Añadir `stdio: ["ignore", "pipe", "pipe"]` al `execFileSync` de `readAllTags` (D4). Para comprobarlo: `rg -n 'stdio' scripts/check-release-tag.mjs` devuelve la línea, y `node scripts/check-release-tag.mjs v0.0.0` lanzado desde otro directorio sigue validando contra los tags del repo.
- **Tests unitarios** (en `release-version.test.mjs`):
  | Test | Entrada | Resultado esperado (mutación que detecta) |
  |---|---|---|
  | `version_minor_excede_msi` | `checkReleaseVersion("0.256.0")` | Exactamente `minor 256 excede el máximo de MSI (255)` (quitar la comprobación de `MAX_MINOR`) |
  | `version_cero_inicial_en_minor_rechazada` | `checkReleaseVersion("1.01.0")` | `typeof` es `"string"` y casa con `/ceros iniciales/` (cambiar el grupo minor a `(\d+)`) |
  | `version_cero_inicial_en_patch_rechazada` | `checkReleaseVersion("1.0.01")` | `typeof` es `"string"` y casa con `/ceros iniciales/` (cambiar el grupo patch a `(\d+)`) |
  | `version_de_metadata_sin_app` (ajustado) | metadata solo con `app-llama-core` | Lanza y casa con `/no contiene el paquete "app-llama"/` |
  | `version_de_metadata_duplicada` (ajustado) | dos paquetes `app-llama` | Lanza y casa con `/varios paquetes "app-llama"/` |
  | `borrador_no_confunde_tag_con_prefijo` | `[{ id: 9, tag_name: "v0.1.0-rc", draft: false }]`, tag `"v0.1.0"` | `{ action: "create" }` (`tag_name === tag` → `tag_name.includes(tag)`) |
  | `borrador_con_prefijo_no_se_reutiliza` | `[{ id: 8, tag_name: "v0.1.0-rc", draft: true }]`, tag `"v0.1.0"` | `{ action: "create" }` (la misma mutación) |

### T4 — signing-env: huecos de test
- **Ficheros/módulos:** `scripts/lib/signing-env.test.mjs`
- **Depende de:** —
- **Cubre:** CA8. Cierra #153 (`Closes #153`).
- **Subtareas:**
  - [x] T4.1 Añadir y ajustar los tests de la tabla. `signing-env.mjs` no cambia. El reviewer aplica cada mutación y comprueba que falla al menos un test.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado (mutación que detecta) |
  |---|---|---|
  | `config_windows_thumbprint_demasiado_largo` | `windowsSigningConfig("ab".repeat(21))` | Lanza con el mensaje exacto `el thumbprint debe tener 40 caracteres hexadecimales` (quitar `$` de `THUMBPRINT_PATTERN`) |
  | `config_windows_thumbprint_con_prefijo` | `windowsSigningConfig("zz" + "ab".repeat(20))` | Lanza con el mismo mensaje (quitar `^`) |
  | `config_windows_url_con_prefijo_rechazada` | `windowsSigningConfig(THUMBPRINT, "xhttp://a")` | Lanza con el mensaje exacto `timestampUrl debe empezar por http:// o https://` (quitar `^` de `TIMESTAMP_URL_PATTERN`) |
  | `valor_con_retorno_de_carro_rechazado` (ampliado) | `{ ...WINDOWS, WINDOWS_CERTIFICATE: "x\ry" }`, `"windows"` | Lo de hoy, más `result.mode === "unsigned"` (quitar `&& errors.length === 0`) |
  | `mac_firma_a_medias_con_notarizacion_completa` | `{ APPLE_CERTIFICATE: "cert-falso", ...NOTARIZE }`, `"macos"` | `errors` es un único elemento, igual a `firma de macOS: faltan APPLE_CERTIFICATE_PASSWORD, APPLE_SIGNING_IDENTITY`; `mode` vale `"adhoc"`, `notarize` vale `false` y `exports` vale `{}` (cambiar `sign === "none"` por `sign !== "complete"` en la regla de Developer ID añade un segundo error) |

### T5 — release-artifacts: helper único, `--paths` y tests de select/merge
- **Ficheros/módulos:** `scripts/lib/release-artifacts.mjs`, `scripts/lib/release-artifacts.test.mjs`, `scripts/release-artifacts.mjs`
- **Depende de:** —
- **Cubre:** CA9, CA10. Cierra #154 (`Closes #154`).
- **Subtareas:**
  - [x] T5.1 Tests rojos y `installerFileName` exportada (D5). `pickOne` la usa.
  - [x] T5.2 Tests rojos y `parsePathsArg`.
  - [x] T5.3 Mover `parseSumsLine` a la lib como `parseSha256SumsLine`, con sus tests.
  - [x] T5.4 Tests rojos y `selectArtifacts` / `mergeSums` en la lib. El CLI pasa a delegar y deja de importar `basename`.
  - [x] T5.5 `release.yml` no cambia: la interfaz del CLI (`select --platform --paths --out`, `merge <dir>`) sigue igual. Para comprobarlo: `rg -n "release-artifacts.mjs" .github/workflows/release.yml` muestra las mismas invocaciones que antes.
- **Tests unitarios** (en `release-artifacts.test.mjs`, con el `workDir` temporal que ya existe, `mkdtemp` y un subdirectorio por test; `hex(c) = c.repeat(64)`; `SHA_ABC = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"`, `SHA_VACIO = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `nombre_instalador_separador_windows` | `installerFileName("C:\\t\\msi\\A.msi")` | `"A.msi"` |
  | `nombre_instalador_separador_posix` | `installerFileName("/t/dmg/A.dmg")` | `"A.dmg"` |
  | `nombre_instalador_separadores_mezclados` | `installerFileName("C:\\t/nsis\\A-setup.exe")` | `"A-setup.exe"` |
  | `paths_arg_array_valido` | `parsePathsArg('["a","b"]')` | `["a", "b"]` |
  | `paths_arg_cadena_rechazada` | `parsePathsArg('"x"')` | Lanza con el mensaje exacto `--paths debe ser un array JSON de rutas` |
  | `paths_arg_objeto_rechazado` | `parsePathsArg('{"a":1}')` | El mismo mensaje exacto |
  | `paths_arg_elemento_no_cadena` | `parsePathsArg("[1]")` | El mismo mensaje exacto |
  | `paths_arg_json_invalido` | `parsePathsArg("[")` | Lanza; casa con `/^--paths no es JSON válido \(/` |
  | `linea_sumas_valida` | `` parseSha256SumsLine(`${hex("a")}  a.msi`) `` | `{ sha256: hex("a"), name: "a.msi" }` |
  | `linea_sumas_nombre_con_espacios` | `` parseSha256SumsLine(`${hex("a")}  App 1.msi`) `` | `name === "App 1.msi"` |
  | `linea_sumas_un_solo_espacio_rechazada` | `` parseSha256SumsLine(`${hex("a")} a.msi`) `` | Lanza; casa con `/formato inválido/` |
  | `select_copia_instaladores_y_escribe_sumas` | En `src/`: `App_0.1.0_x64_en-US.msi` (contenido `"abc"`), `App_0.1.0_x64-setup.exe` (contenido `""`) y `App.exe` (`"x"`). `selectArtifacts({ platform: "windows", paths: [las 3 rutas], out: <dir>/out })` | `out/` contiene exactamente `App_0.1.0_x64-setup.exe`, `App_0.1.0_x64_en-US.msi` y `SHA256SUMS-windows.txt`; este último vale `` `${SHA_VACIO}  App_0.1.0_x64-setup.exe\n${SHA_ABC}  App_0.1.0_x64_en-US.msi\n` `` |
  | `select_falta_instalador_no_crea_salida` | Solo `App_0.1.0_x64_en-US.msi` en `src/`; `platform: "windows"` | Rechaza y casa con `/-setup\.exe/`; `out/` no existe |
  | `merge_combina_plataformas` | `SHA256SUMS-windows.txt` = `` `${hex("b")}  b.msi\n` ``, `SHA256SUMS-macos.txt` = `` `${hex("a")}  a.dmg\n` ``, `notas.txt` = `"x"` | `SHA256SUMS.txt` = `` `${hex("a")}  a.dmg\n${hex("b")}  b.msi\n` `` |
  | `merge_ignora_su_propia_salida` | `SHA256SUMS.txt` previo = `` `${hex("c")}  viejo.msi\n` `` y `SHA256SUMS-windows.txt` = `` `${hex("b")}  b.msi\n` `` | `SHA256SUMS.txt` = `` `${hex("b")}  b.msi\n` `` |
  | `merge_sin_sumas_error` | Directorio vacío | Rechaza; casa con `/no hay SHA256SUMS-\*\.txt/` |
  | `merge_linea_invalida_error` | `SHA256SUMS-windows.txt` = `"basura\n"` | Rechaza; casa con `/formato inválido: basura/` |
  | `merge_nombre_repetido_entre_plataformas` | `SHA256SUMS-windows.txt` y `SHA256SUMS-macos.txt`, los dos con `` `${hex("a")}  a.msi\n` `` | Rechaza; casa con `/nombre repetido: a\.msi/` |

  Para el orden de `select_falta_instalador_no_crea_salida`: `selectInstallers` se ejecuta antes del `mkdir`, como hoy en `runSelect`.

### T6 — release-notes y release-bump: menciones tras comillas sueltas y helper en inglés
- **Ficheros/módulos:** `scripts/lib/release-notes.mjs`, `scripts/lib/release-notes.test.mjs`, `scripts/lib/release-bump.test.mjs`
- **Depende de:** —
- **Cubre:** CA11, CA12. Cierra #296 y #297 (`Closes #296`, `Closes #297`).
- **Subtareas:**
  - [x] T6.1 Renombrar `sinSeparador` a `missingNulError` (D7). Los tres tests que lo usan siguen en verde.
  - [x] T6.2 Tests rojos de D6 y reescritura de `escapeMentions` (sustituye a `CODE_SPAN` + `split`). Los tests de `mencion_*`, `correo_no_es_mencion`, `arroba_suelta_no_es_mencion`, `mencion_en_codigo_intacta`, `referencia_issue_intacta` y `notas_escapan_menciones` siguen en verde sin cambios.
- **Tests unitarios** (en `release-notes.test.mjs`). Convención de la tabla: `` ` `` es una comilla invertida y `\` una barra invertida **literal** del texto (en el código JS de los tests la barra se escribe `\\`):
  | Test | Texto de entrada | Texto de salida esperado |
  |---|---|---|
  | `mencion_tras_comilla_sin_pareja` | ``usar ` y avisar a @octocat`` | ``usar \` y avisar a `@octocat` `` |
  | `comilla_sin_pareja_antes_de_mencion` | ``a ` @b`` | ``a \` `@b` `` |
  | `comilla_sin_pareja_tras_mencion` | ``@b y ` `` | ``` `@b` y \` ``` |
  | `tramo_doble_intacto` | ```usar ``npm i @scope/pkg`` y @otro``` | ```usar ``npm i @scope/pkg`` y `@otro` ``` |
  | `tramo_doble_con_comilla_simple_dentro` | ```` ``a ` @b`` y @c ```` | ```` ``a ` @b`` y `@c` ```` |
  | `rachas_de_distinta_longitud_sin_pareja` | ```` `` @a ` ```` | ```` \`\` `@a` \` ```` |
  | `tramos_simples_emparejados_intactos` | ```` `@a` y `x` y @b ```` | ```` `@a` y `x` y `@b` ```` |
  | `texto_sin_comillas_ni_menciones_intacto` | `cierra #12 sin cambios` | El mismo texto |

### T7 — Verificación de firma de macOS y docs de Mac (P1 = B)
- **Ficheros/módulos:** `.github/workflows/release.yml`, `docs/instalacion-sin-firma.md`, `docs/checklist-prueba-mac.md`, `scripts/release-workflow.test.mjs` (nuevo)
- **Depende de:** —
- **Cubre:** CA14. Cierra #159 y #160 (`Closes #159`, `Closes #160`).
- **Subtareas:**
  - [x] T7.1 Tests rojos de la tabla. Después, en `release.yml`:
    - `details="$(codesign -dv "${apps[0]}" 2>&1)" || { echo "$details"; echo "codesign no pudo leer la firma de la .app"; exit 1; }`.
    - El paso «Verificar notarización (macOS)» evalúa la `.app` en vez del `.dmg`: misma búsqueda de la `.app` que en el paso anterior y `assessment="$(spctl -a -vv -t exec "${apps[0]}" 2>&1)" || { echo "$assessment"; echo "spctl rechaza la .app"; exit 1; }`. Las comprobaciones `accepted` y `source=Notarized Developer ID` se mantienen, con el texto de error «la .app no está …».
    - Los dos pasos siguen ejecutándose solo con `mode == 'signed'`. Las releases actuales, sin secretos de Apple, no los ejecutan.
  - [x] T7.2 En `docs/instalacion-sin-firma.md:40`, con el aviso «dañada» la única salida es la orden `xattr`, tras verificar el SHA256; Privacidad y seguridad no ofrece «Abrir igualmente».
  - [x] T7.3 En `docs/checklist-prueba-mac.md`:
    - El paso 8 añade «y en Ajustes la app muestra `Versión X.Y.Z` igual a la del tag».
    - La línea 43 enumera `settings.json`, `profiles.json`, `downloads.json`, `library.json` y sus copias `.bak` / `.tmp`.
- **Tests unitarios** (`scripts/release-workflow.test.mjs`: lee `.github/workflows/release.yml` con ruta calculada desde `import.meta.url`, sin red):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `diagnostico_macos_no_aborta` | Líneas de `release.yml` que casan con `/="\$\((codesign\|spctl) /` | Hay al menos 2 y todas contienen `\|\| {` |
  | `notarizacion_no_usa_tipo_install` | Texto completo de `release.yml` | No contiene `spctl -a -vv -t install` y contiene `spctl -a -vv -t exec` |

## Fuera de alcance

- Cualquier issue que no esté en la lista #147–#154, #159, #160, #296 y #297.
- El stderr duplicado de `cargo` en `scripts/set-version.mjs` (`readCargoMetadata` sin `stdio`). Es la misma clase de fallo que #152, pero no está en ninguna issue: si se quiere arreglar, issue nueva.
- Interpretar barras invertidas ya presentes en las descripciones de commit dentro de `escapeMentions` (ver Riesgos).
- Validar la forma de las líneas de sumas (hash hexadecimal) en `parseSha256SumsLine`: ya lo hace `formatSha256Sums` al escribir.
- Probar en un Mac real la ruta firmada o notarizada, o la checklist.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| D6 no reproduce CommonMark del todo: una descripción con `` \` `` ya escapada se trata como racha de comillas. | Ningún asunto del historial lleva comillas invertidas (#297). El caso queda documentado aquí. Si aparece, la consecuencia es como mucho una mención sin escapar en la página de la release, no un fallo del workflow. |
| Mover `runSelect`/`runMerge` a la lib cambia, sin querer, la interfaz del CLI que usa `release.yml`. | T5.5: las invocaciones de `release.yml` no se tocan; los tests de la lib reproducen la salida exacta; el CLI solo parsea y delega. |
| T7: `spctl -t exec` sobre la `.app` podría no comportarse como se espera en el primer tag firmado. | Los pasos solo corren con secretos de Apple, que hoy no existen. El diagnóstico nuevo imprime la salida de `spctl` antes de fallar, así que el primer intento real deja en el log qué pasó. |
| Tests que solo se añaden (T3, T4) y pasan a la primera sin demostrar nada (memoria: `condicion-sin-test`). | Cada fila indica su mutación; el reviewer la aplica y comprueba que el test falla. |
| `select_falta_instalador_no_crea_salida` depende del orden selección → `mkdir`. | D5 lo fija: `selectInstallers` va antes de `mkdir`, como hoy. |

## Preguntas abiertas

- ~~**P1 — #159 y #160 (solo macOS).**~~ Resuelta por el usuario el 2026-12-17: **opción B** (D9). Se hace T7 sin verificación en un Mac.
