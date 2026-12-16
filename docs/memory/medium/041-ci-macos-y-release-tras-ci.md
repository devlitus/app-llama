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
