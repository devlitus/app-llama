---
schema: memoria-plan/2
plan: 049-guardar-durante-restablecer
estado: abierto
---

# Memoria del plan 049-guardar-durante-restablecer

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a259aff7dc5690730 | verde | APPROVED |
| 2 | 2026-12-27 | 1 | a7864f50da86fd0df | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 (#332): runReset() ocupa profileBusy dentro de la promesa resetting; 9 casos de test nuevos o sustituidos en Run.test.ts
- C1 · reviewer · T1 (#332) correcta: runReset ocupa profileBusy dentro de resetting; CA1-CA6 cubiertos y verificados por mutación en modo dev y producción
- C2 · developer · ciclo 2 de T1 (#332): test de la guarda profileBusy de useSuggestedPort con un reset que falla
- C2 · reviewer · ciclo 2 de T1 aprobado; la guarda profileBusy de useSuggestedPort ya tiene test, sin hallazgos y con el gate en verde

### Decisiones

- **condicion-sin-test** — el test con reset fallido cubre la guarda de useSuggestedPort: sin ella el borrador conservaría 8081 porque save() no lo revierte (C2)
- **limitacion-documentada** — en dev Svelte envuelve cada await (track_reactivity_loss): la mutación de T1.4 con dos then no la detectan los tests (C1)
- **tdd-verificado-por-mutacion** — al quitar la guarda profileBusy de useSuggestedPort falla solo el test nuevo (puerto 8081 en vez de 8080); mutación deshecha (C1, C2)

### Errores

- **condicion-sin-test** — Menor: quitar la guarda profileBusy de useSuggestedPort no hace fallar ningún test; falta el caso con reset fallido (C1)
- **guardar-durante-restablecer** — reset() no activaba profileBusy: se podía guardar el borrador antiguo durante el restablecimiento (#332) (C1 · #332)
