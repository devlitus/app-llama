---
schema: memoria-plan/2
plan: 041-ci-macos-y-release-tras-ci
estado: abierto
---

# Memoria del plan 041-ci-macos-y-release-tras-ci

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a55e90d6c29be28cf | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 plan 041: macOS fuera de la matriz de ci.yml y referencias en GOVERNANCE, checklist-prueba-mac y MVP actualizadas.
- C1 · reviewer · T1 quita macos-latest de la matriz de ci.yml (diff de 1 línea) y actualiza GOVERNANCE, checklist-prueba-mac y MVP:126; las 8 comprobaciones y el gate en verde

### Decisiones

- **fuera-de-alcance-respetado** — MVP.md:87 (fase 0 histórica), R3 de GOVERNANCE y release.yml quedan intactos según el plan (C1)
- **limitacion-documentada** — el job de CI no tiene test ejecutable; CA2 lo valida el orchestrator en el run del PR (C1)

### Errores

- (ninguno)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a27b95abea0f0a08e | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 del plan 041: release.yml dispara main por workflow_run tras CI verde, con head_sha validado y firma por event_name != pull_request.
- C1 · reviewer · release.yml pasa a workflow_run sobre CI con puerta D3 exacta, head_sha en 3 checkouts y RELEASE_SHA/SHA, firma con != pull_request; jobs de tags y paths intactos; gate verde

### Decisiones

- **fuente-unica-por-bloque** — Una sola puerta de CI en plan-release; build y publish-release la heredan por needs. (C1)
- **fuera-de-alcance-respetado** — create-release, rehearse-publish, publish-assets, concurrency y los 17 paths de pull_request sin cambios en el diff (C1)
- **limitacion-documentada** — actionlint no instalado; la sintaxis y la rama workflow_run se validan en el run del PR y tras el merge (CA8-CA10) (C1)

### Errores

- (ninguno)
