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
