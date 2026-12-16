---
schema: memoria-plan/2
plan: 041-ci-macos-y-release-tras-ci
estado: cerrado
---

# Memoria del plan 041-ci-macos-y-release-tras-ci

## Patrones del plan

### Decisiones

- **fuente-unica-por-bloque** — cada viñeta de empaquetado.md contrastada con el if/ref/env exacto de su job en release.yml; la viñeta de la puerta reformulada sigue siendo exacta (T2, T3)
- **fuera-de-alcance-respetado** — create-release, rehearse-publish, publish-assets, concurrency y los 17 paths de pull_request sin cambios en el diff (T1, T2)
- **limitacion-documentada** — actionlint no instalado; la sintaxis y la rama workflow_run se validan en el run del PR y tras el merge (CA8-CA10) (T1, T2)

### Errores

- (ninguno)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a55e90d6c29be28cf | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a27b95abea0f0a08e | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a5b16ee76237637a4 | verde | APPROVED |
