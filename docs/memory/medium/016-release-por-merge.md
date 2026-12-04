---
schema: memoria-plan/2
plan: 016-release-por-merge
estado: abierto
---

# Memoria del plan 016-release-por-merge

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | ab0ad13121245fabc | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 release-bump.mjs con parseCommitMessage, bumpLevel, highestBump y parseGitLog; 22 tests en verde tras fase roja
- C1 · reviewer · T1 parseo Conventional Commits y nivel de versión conforme al plan; 22 tests, gate verde, parseGitLog probado contra git log real (208 commits)

### Decisiones

- **analizador-null-ante-duda** — asuntos no convencionales, tipos en mayúsculas, ámbito vacío o en mayúsculas y pies sin espacio tras los dos puntos devuelven null o no cuentan como breaking, como pide el plan (C1)
- **refactor-equivalente** — highestBump con reduce sobre rango numérico; Revert de git se reconoce antes que la regex de asunto (C1)

### Errores

- **reserva-sin-test** — minor: parseGitLog con un trozo sin \x00 produce un sha truncado (indexOf -1); inalcanzable con el formato fijado, sin test (C1)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | a37e63974f7eca5f2 | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 plan 016: compareVersions, latestTagVersion, applyBump, planRelease, checkManualTag y formatPlanOutput en release-bump.mjs con 32 tests nuevos.
- C1 · reviewer · T2 aprobada; compareVersions numérico, regla 0.x, primera release, tag manual y salida para GITHUB_OUTPUT correctos, gate verde

### Decisiones

- **formato-version-dual** — versiones y tags se validan con checkReleaseVersion antes de comparar o volcar a GITHUB_OUTPUT; solo baseVersion con release=false sale sin validar (viene de cargo, semver sin saltos de línea) (C1)
- **fuera-de-alcance-respetado** — tag="v"+version con release=false es lo que pide T2.4; el workflow debe condicionar en release (C1)

### Errores

- **validacion-nivel-por-prototipo** — applyBump usa `level in LEVEL_RANK` y acepta "toString"/"constructor" como patch; minor, no alcanzable desde planRelease (C1)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | a76c9c6e2cea07758 | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 buildReleaseNotes con agrupado por tipo, truncado y pie fijo en release-notes.mjs
- C1 · reviewer · T3 notas de release correctas; 12 tests del plan + 2 extra, gate verde; truncado mide en UTF-16 (sobrecuenta, seguro frente a los 125000 caracteres de GitHub)

### Decisiones

- **limite-incluye-elipsis** — el truncado cuenta la linea "- … y N cambios mas" y el pie; N = entradas omitidas, verificado por test (C1)

### Errores

- **reserva-sin-test** — si ni la primera entrada cabe, devuelve cabecera+pie sin la linea "y N cambios mas" (minor, sin test) (C1)

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 1 | ae6e3ca0859cd8227 | verde | APPROVED |

### Resúmenes

- C1 · developer · T4 set-version: lib pura (setWorkspaceVersion, setLockVersions) con tests y CLI fino; verificado manualmente con 0.2.0 y 0.2
- C1 · reviewer · T4 set-version revisado: edición por líneas acotada a [workspace.package] y a bloques [[package]] por nombre exacto, CRLF conservado sobre los Cargo reales, gate verde

### Decisiones

- **fuera-de-alcance-respetado** — checkTag sigue en release-version.mjs; su retirada es T5.3 (C1)
- **limitacion-documentada** — si falla la comprobación final con cargo metadata, Cargo.toml/Cargo.lock quedan modificados sin rollback; aceptable porque en CI el job falla y en local se restaura con git checkout (C1)
- **refactor-equivalente** — la primera lectura de cargo metadata usa --locked (el plan no lo pide); es más estricta y falla antes de escribir, sin cambiar el resultado (C1)

### Errores

- (ninguno)

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 1 | a1bcdec61af4260db | verde | APPROVED |

### Resúmenes

- C1 · developer · T5 CLI release-plan.mjs, check-release-tag con checkManualTag y eliminado checkTag
- C1 · reviewer · CLI release-plan y check-release-tag con checkManualTag correctos; execFileSync sin shell, sha con "-" rechazado, salidas validadas sin saltos de línea; gate verde; solo minor.

### Decisiones

- **fuera-de-alcance-respetado** — release.yml no se toca; sigue llamando a check-release-tag.mjs con el mismo uso (C1)
- **limitacion-documentada** — Entre T5 y T8 el tag manual con checkout superficial ve solo su propio tag y la validación pasa sin comparar; no se publica nada hasta T8 (fetch-depth 0). (C1)
- **refactor-equivalente** — Los 5 tests de checkTag eliminados quedan cubiertos por tag_manual_* (prerelease, sin v, excede msi, no mayor) y checkReleaseVersion. (C1)

### Errores

- **aserto-debil** — release-plan.mjs imprime el stderr de git dos veces porque error.message de execFileSync ya lo incluye (minor). (C1)
- **condicion-sin-test** — Los CLI no tienen tests: un literal roto en check-release-tag.mjs pasó el gate y solo lo vio la ejecución manual (C1)
- **reserva-sin-test** — parsePlanArgs acepta otra opción como valor de --notes-out: "--notes-out --sha HEAD" escribe las notas en un fichero llamado "--sha" y sale con 0 (minor). (C1)

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 1 | a5fbb0df909e2291f | verde | CHANGES_REQUESTED |
| 2 | 2026-12-04 | 1 | a1775ea7b16c09270 | verde | APPROVED |

### Resúmenes

- C1 · developer · T6 workflow release.yml: job plan-release, disparador main, matriz por tipo de ref e inyección de versión tras rust-cache.
- C1 · reviewer · T6 release.yml correcto en permisos, if, matriz y env, pero plan-release falla siempre por ENOENT en --notes-out
- C2 · developer · T6 ciclo 2: release-plan.mjs crea la carpeta de --notes-out antes de escribir (#191).
- C2 · reviewer · ciclo 2 de T6; el blocker #191 queda resuelto con mkdirSync recursivo, reproducido con y sin el arreglo; workflow sin cambios desde el ciclo 1; gate verde

### Decisiones

- **condicion-sin-test** — el mkdirSync del CLI no tiene test automatizado porque el CLI depende de git y cargo; se acepta con verificación manual reproducida (C1, C2)
- **fuera-de-alcance-respetado** — Arreglo en el CLI con mkdirSync recursive; sin test unitario (CLI con git/cargo), verificado a mano en directorio temporal. (C1, C2)
- **limitacion-documentada** — version_por_env da 3 líneas (2 en paths exigidas por T6.1); incoherencia del plan aceptada (C1)

### Errores

- **reserva-sin-test** — plan-release fallaba con ENOENT al no existir la carpeta de notas en runner limpio (#191). (C1, C2 · #191)

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 1 | ab8d5f80d1aaff752 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-04 | 1 | a574e6d231cd8c88e | verde | APPROVED |

### Resúmenes

- C1 · developer · T7 job publish-release en main (descarga artefactos, merge, comprobación sin dmg, limpia borrador huérfano, gh release create --latest sin draft).
- C1 · reviewer · publish-release correcto en pasos, permisos y artefactos, pero su if sin funcion de estado lo salta en main por create-release skipped como ancestro transitivo
- C2 · developer · T7 ciclo 2: if de publish-release y publish-assets con !cancelled() y result explícitos (#193, #194)
- C2 · reviewer · ciclo 2 de T7: if de publish-release y publish-assets con !cancelled() y result explícitos; #193, #194 y #192 cerrados

### Decisiones

- **condicion-sin-test** — condiciones de job verificadas por análisis de escenarios (PR, main con y sin release, tag) y comprobaciones estáticas; validación en vivo queda para CA11/CA12 (C2)
- **fuera-de-alcance-respetado** — Solo release.yml; sin lógica nueva testeable, validado con PyYAML y comprobaciones estáticas. (C1)
- **limitacion-documentada** — pick-draft falla si la release ya esta publicada: solo alcanzable con Re-run failed jobs; Re-run all da release=false; falla seguro y coincide con T7.2.4 (C1)

### Errores

- **reserva-sin-test** — success() implícito saltaba publish-release/publish-assets por ancestros skipped; corregido, ver #193 y #194 (C2 · #193, #194)
- **skip-transitivo-needs** — success() implicito evalua ancestros transitivos: publish-release se salta en main (#193) y publish-assets en tags desde T6 (#194) (C1 · #193, #194)

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 1 | aab2be5257afae7d7 | verde | APPROVED |

### Resúmenes

- C1 · developer · T8 en release.yml: create-release con fetch-depth 0, salida version y sin Rust; firma en cualquier push.
- C1 · reviewer · T8 conforme al plan; create-release sin rust ni npm ci, fetch-depth 0 da todos los tags v* y el tag se valida antes del borrador; firma en push sin secretos fuera de los dos pasos; gate verde

### Decisiones

- **fuera-de-alcance-respetado** — publish-assets intacto salvo la condicion de T7.4; npm ci antes de Resolver firma es riesgo heredado del plan 010 aceptado en la decision 9 (C1)

### Errores

- (ninguno)

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 1 | ae3ee9b2128367ef5 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-04 | 1 | a9426a5afe83c1515 | verde | APPROVED |

### Resúmenes

- C1 · developer · T9 documentación: empaquetado.md (modos, plan-release, versionado automático, publicar y relanzar) y R9 en GOVERNANCE.md
- C1 · reviewer · T9 docs contrastada con release.yml y scripts; exacta salvo dos afirmaciones de protección de main que no existe
- C2 · developer · T9 ciclo 2: eliminadas las afirmaciones falsas de main protegida en empaquetado.md
- C2 · reviewer · ciclo 2 de T9; los dos major sobre la protección de main quedan resueltos y el gate está en verde

### Decisiones

- **fuera-de-alcance-respetado** — R9 gana solo una viñeta; commit-msg no depende de su texto y sigue coherente (C1)
- **limitacion-documentada** — la doc ya no da main por protegida y justifica la exposición de secretos por el permiso de escritura, igual que con los tags (C2)

### Errores

- **aserto-debil** — empaquetado.md, viñeta «La versión vive en el tag»: cita dos veces los tests que fijan 0.1.0 (minor, redacción redundante) (C2)
- **doc-inexacta** — empaquetado.md:80 y :87 afirman que main está protegida y que solo se entra por PR con CI; la API dice Branch not protected y rulesets vacíos (C1)
