---
schema: memoria-plan/2
plan: 010-empaquetado
estado: abierto
---

# Memoria del plan 010-empaquetado

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | ae5ba54fd439b1398 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | a0c02902d9005e652 | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 validador puro de empaquetado (mergePatch, pngDimensions, checkBundleConfig) con 31 tests
- C1 · reviewer · validador puro de bundle-config con 28 tests normativos y gate verde; la regex de productName no excluye la barra invertida
- C2 · developer · ciclo 2 T1: regex de nombre excluye la barra invertida, con test de regresión
- C2 · reviewer · ciclo 2 de T1; corregida la barra invertida en la regla nombre (#146, cerrado) con test de regresión; gate verde

### Decisiones

- **aserto-por-identidad** — test nombre_con_barra_invertida_rechazado en rojo antes del fix (C1, C2)
- **fuera-de-alcance-respetado** — solo scripts/lib/bundle-config(.test).mjs; sin tocar config Tauri, iconos ni gate (C1)
- **refactor-equivalente** — la corrección solo amplía la clase de caracteres de PRODUCT_NAME, sin cambios en el resto de reglas (C2)

### Errores

- **condicion-sin-test** — la regla categoria no tiene test propio (el plan no lo exige); menor, sin issue (C1, C2 · #146)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a84e20113a383c358 | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 icono SVG provisional AL con trazados y iconos regenerados con tauri icon; sin android/ios
- C1 · reviewer · T2 revisada: SVG geometrico sin texto ni refs externas, 17 iconos regenerados con tamanos y alfa correctos, doc Iconos fiel a la orden real; gate verde

### Decisiones

- **fuera-de-alcance-respetado** — android/ios borrados; src-tauri/gen es previo (26-nov), ignorado por git y lo usa el build, no se toca (C1)

### Errores

- (ninguno)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a73dec33f361a60d2 | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 hecha: config Tauri (base, windows, macos), check-bundle.mjs, paso del gate vía planSteps(hasTauriConf) y fila en GOVERNANCE §2; build NSIS local OK (target/release/bundle/nsis/app-llama_0.1.0_x64-setup.exe, 4.26 MiB).
- C1 · reviewer · T3 config Tauri, CLI check-bundle y paso del gate conformes a T3.1-T3.6 y CA1/CA2; gate verde

### Decisiones

- **fuera-de-alcance-respetado** — base sin version ni targets; targets y upgradeCode solo en ficheros de plataforma (C1)
- **limitacion-documentada** — upgradeCode b35f7029-2a56-4375-a039-cc7467bebbd3 generado con node -p "require('crypto').randomUUID()" y documentado en docs/empaquetado.md. (C1)

### Errores

- **condicion-sin-test** — minor: JSON de plataforma valido pero no objeto (null) sale con 1 sin nombrar el fichero (C1)

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | af7d976dca2e2cfb5 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | afa8aaf73ab74cfe8 | verde | APPROVED |

### Resúmenes

- C1 · developer · T4 release-version.mjs (versión, tag, borrador) con 16 tests y CLI check-release-tag.mjs
- C1 · reviewer · T4 implementa la tabla del plan y el gate está verde, pero con mutaciones se ve que la rama de formato no admitido de checkTag (CA6) no la cubre ningún test
- C2 · developer · ciclo 2 T4: tests de regresión para la rama de versión inválida de checkTag (CA6)
- C2 · reviewer · ciclo 2 de T4; corregido el major de CA6 con dos tests de checkTag verificados por mutación (16/2 con la rama quitada, 18/18 restaurada), gate verde

### Decisiones

- **fuera-de-alcance-respetado** — pick-draft queda para T8.1 como dice el plan (C1)
- **tdd-verificado-por-mutacion** — repetida en el scratchpad la mutación de checkTag (quitar el return de versionError): fallan los dos tests nuevos (C1, C2)

### Errores

- **aserto-debil** — tag_con_version_prerelease_rechazado solo comprueba notEqual null, no que el mensaje contenga v0.1.0-beta.1 (minor) (C1, C2)
- **cli-depende-de-cwd** — check-release-tag.mjs no fija cwd a la raíz con node:path (minor) (C1)
- **condicion-sin-test** — sin test que rompa al quitar la validación de versión en checkTag (CA6: v256.0.0, prerelease) (major); tampoco para el límite minor 255 ni el cero inicial en minor (minor) (C1)

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | accb0dfe14230efac | verde | APPROVED |

### Resúmenes

- C1 · developer · T5 firma opcional: signing-env.mjs (resolveSigning, formatGithubEnv, windowsSigningConfig) con tests y CLI; rojo verificado (módulo ausente) antes de implementar
- C1 · reviewer · firma opcional T5 correcta; CLI sin fugas de valores ni escrituras sin GITHUB_ENV/OUTPUT; 4 mutantes supervivientes menores

### Decisiones

- **aserto-por-identidad** — tests con deepEqual de exports/errores y comprobación de que los errores nombran variables y no valores (C1)
- **fuera-de-alcance-respetado** — con firma incompleta o valor multilinea se devuelve adhoc/unsigned sin exports y con errors (C1)
- **limitacion-documentada** — error Developer ID solo con firma ausente; con firma a medias basta el error de incompleta, coherente con T5.1 y CA7 (C1)
- **tdd-verificado-por-mutacion** — mutaciones en scratchpad: cr/trim/sort/upper/espacios/exports-con-error muertas; anclas de thumbprint y URL sobreviven (C1)

### Errores

- **aserto-debil** — config_windows_thumbprint_invalido no prueba 41+ hex ni la URL un prefijo ajeno: quitar anclas ^/$ no rompe ningun test (C1)
- **reserva-sin-test** — guarda errors.length===0 de resolveWindows sin test que afirme mode unsigned con valor multilinea (C1)

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a99996c43754c3a64 | verde | APPROVED |

### Resúmenes

- C1 · developer · T6 release-artifacts: selectInstallers, formatSha256Sums, sha256File y CLI select/merge con 22 tests.
- C1 · reviewer · T6 aprobada; formato SHA256SUMS validado con sha256sum -c real, 15 mutantes probados, solo sobrevive el equivalente de baseName

### Decisiones

- **limitacion-documentada** — riesgo para T7: --paths con interpolacion directa y $RUNNER_TEMP en pwsh; usar shell bash y env ARTIFACT_PATHS (C1)
- **tdd-verificado-por-mutacion** — sort, dos espacios, salto final, anclas del regex, duplicados, length!==1 y copia de entradas mueren al mutarlos (C1)
- **validacion-hex-estricta** — Hash validado con /^[0-9a-fA-F]{64}$/ y errores que nombran el fichero. (C1)

### Errores

- **aserto-debil** — baseName de la lib es un mutante equivalente: endsWith sobre la ruta completa da lo mismo; el test de directorio .msi no lo ejercita (minor) (C1)
- **reserva-sin-test** — CLI select/merge y parseSumsLine sin test automatico; --paths no array da "paths.filter is not a function" (minor) (C1)

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a2b7074dc03e66018 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | a52b67bc45723ed55 | verde | APPROVED |

### Resúmenes

- C1 · developer · release.yml con ensayo sin firma en PR (matriz windows/macos universal, verificación lipo/codesign, upload-artifact)
- C1 · reviewer · release.yml cumple T7.1-T7.6 y CA8, pero el -- final de tauriScript rompe el build universal de macOS (CA4)
- C2 · developer · Ciclo 2 T7: tauriScript sin `--` final (#155) y sección "Workflow de release" en docs/empaquetado.md.
- C2 · reviewer · ciclo 2 de T7; #155 corregido (tauriScript sin --), doc del workflow añadida y coherente con release.yml y el plan; gate verde

### Decisiones

- **aserto-por-identidad** — entradas y salida artifactPaths verificadas contra action.yml y src de tauri-action@v1, no por suposicion (C1)
- **fuera-de-alcance-respetado** — sin create-release/checksums/firma ni secrets (T8/T9); estructura extensible (C1)
- **limitacion-documentada** — la dependencia del -- que inserta tauri-action para npm queda documentada en plan, doc y riesgos (C2)

### Errores

- **aserto-debil** — tauriScript con `--` final rompía el build universal de macOS (#155). (C2 · #155)
- **tauriscript-doble-separador** — tauri-action añade su propio -- con npm; el -- de tauriScript envia --target a cargo #155 (C1 · #155)

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a5747626b722e6c66 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | aa92b4eb47bb08dfb | verde | APPROVED |

### Resúmenes

- C1 · developer · T8 jobs create-release y checksums, build con needs, subcomando pick-draft y parsePaginatedReleases
- C1 · reviewer · T8 ciclo 1: create-release, build condicionado y checksums correctos, pero tauri-action sin GITHUB_TOKEN rompe la subida en tags
- C2 · developer · T8 ciclo 2: build sin releaseId/token con contents read, job publish-assets sube los cuatro ficheros con gh (#156)
- C2 · reviewer · T8 C2 aprobado; #156 corregido (build en contents read, publish-assets sube todo) y cerrado; gate verde y rg de T8/CA8 limpios

### Decisiones

- **aserto-por-identidad** — parsePaginatedReleases en lib con scanner de profundidad que respeta cadenas, por la salida concatenada de gh --paginate (C1)
- **fuera-de-alcance-respetado** — build sin releaseId ni token; solo create-release y publish-assets escriben, publish-assets sin npm ci ni toolchain (C2)
- **limitacion-documentada** — subida por tag con gh release upload; alternativa por release_id se decide con el log real de T11.2 (C1, C2)
- **tdd-verificado-por-mutacion** — parsePaginatedReleases: 9 de 10 mutantes muertos; el superviviente (inString final) es casi equivalente (C1)

### Errores

- **accion-sin-token** — tauri-action@v1 exige env GITHUB_TOKEN para subir con releaseId; sin él el build falla en todos los tags (#156) (C1 · #156)
- **always-impide-cancelar** — build usa always() en vez de !cancelled(): cancelar el run no detiene los builds en curso (C1)
- **aserto-debil** — docs/empaquetado.md:43 resume el if de build como pseudoexpresion (result == 'success' || 'skipped'), minor sin issue (C2 · #156)
- **token-escritura-en-pr** — build con contents write y checkout con credenciales persistidas expone un token de escritura a npm ci y build.rs, también en los PR (C1)

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | ae36648f7ee128d62 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | a1c30034eebb44307 | verde | APPROVED |

### Resúmenes

- C1 · developer · T9 firma opcional en tags: pasos Resolver firma, importar certificado Windows, verificaciones macOS y docs/empaquetado.md § Firma
- C1 · reviewer · T9 firma opcional; secretos solo en tags y gate verde, pero la seleccion del thumbprint en Windows rompe con pfx con cadena
- C2 · developer · ciclo 2 T9, el paso de certificado de Windows filtra certificados con clave privada y exige exactamente uno
- C2 · reviewer · ciclo 2 de T9: corrección de #158 verificada con argv real desde pwsh, CA8 intacto, gate verde

### Decisiones

- **aserto-por-identidad** — el thumbprint se valida por argv real de node con objetos simulados (cadena, único, cero) (C2)
- **fuera-de-alcance-respetado** — Secretos solo en Resolver firma e Importar certificado (ambos con if de tag); build sigue en contents: read (C1)
- **limitacion-documentada** — verificacion spctl -t install sobre el dmg queda como riesgo para el primer build firmado, ya cubierto por el aviso de la doc (C1)
- **refactor-equivalente** — Thumbprint pasado como escalar desde $signing[0] tras filtrar HasPrivateKey; el error solo incluye el recuento (#158) (C2)

### Errores

- **array-a-argumentos-nativos** — $certificate.Thumbprint de Import-PfxCertificate con cadena se expande en varios argumentos y desplaza la ruta de salida #158 (C1 · #158)
- **diagnostico-perdido** — codesign/spctl capturados en $() con set -e salen sin imprimir la salida cuando fallan (C1)

## T10

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a8f316bdf857705c6 | verde | APPROVED |

### Resúmenes

- C1 · developer · T10 docs de instalación sin firma, checklist de Mac y publicar una versión; corrige la condición if de build (cierra #157)
- C1 · reviewer · Docs de instalación sin firma, checklist de Mac y publicación coinciden con release.yml y scripts; gate verde; #157 cerrada; tres minor

### Decisiones

- **condicion-sin-test** — paso 8 de la checklist usa Obtener información en Finder, porque el título de la ventana no lleva versión (C1)
- **limitacion-documentada** — Paso 8 de la checklist por Finder aceptado; se sugiere añadir la versión que muestra Ajustes (app_info) (C1)

### Errores

- **doc-inexacta** — "está dañada" remite a los pasos de Ajustes, que macOS no ofrece en ese caso, y la lista del directorio de datos omite library.json (C1)
