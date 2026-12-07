---
schema: memoria-plan/2
plan: 019-ajustes-subnavegacion
estado: abierto
---

# Memoria del plan 019-ajustes-subnavegacion

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-07 | 1 | abeb349f1ce63a1e2 | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 view-model de Ajustes (apartados, runtimeDot, tokenDot) con sus tests; gate en verde.
- C1 · reviewer · view-model de Ajustes (apartados, runtimeDot, tokenDot) fiel a D2/D3 con los 6 tests de la tabla; gate verde

### Decisiones

- **aserto-por-identidad** — los tests usan toEqual exacto sobre ids, labels, descripciones y cada tono/etiqueta, incluida la precedencia de present:false sobre invalid (C1)

### Errores

- (ninguno)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-07 | 1 | a02c48b9c266d2e4b | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 view-model de llama.cpp (hardwareChips, runtimeSummary, BackendOption.hint) con tests y marcado provisional; gate verde.
- C1 · reviewer · hardwareChips, runtimeSummary y pistas de backend conformes a D5, con la tabla de tests completa; el gate está en verde y no quedan usos de describeHardware ni de describeStatus

### Decisiones

- **aserto-por-identidad** — los tests usan toEqual exacto sobre chips, title/detail y hints de cada backend, incluida la variante Metal y gestionado sin backend (C1)
- **fuera-de-alcance-respetado** — RuntimeSettings.svelte solo cambia las llamadas; el marcado final queda para T5 (C1)
- **refactor-equivalente** — las partes de los chips son las mismas que unía describeHardware, y RuntimeSettings.test.ts pasa sin cambios con el marcado provisional (C1)

### Errores

- **fixture-rigido** — resumen_gestionado_sin_backend estrecha tipos con un throw porque managed() no admite backend null (minor) (C1)
