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
