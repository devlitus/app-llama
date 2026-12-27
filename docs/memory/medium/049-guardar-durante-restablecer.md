---
schema: memoria-plan/2
plan: 049-guardar-durante-restablecer
estado: cerrado
---

# Memoria del plan 049-guardar-durante-restablecer

## Patrones del plan

### Decisiones

- **aserto-por-identidad** — fireEvent invoca el manejador de un botón desactivado en Svelte; el test usa HTMLElement.click() (T2)
- **condicion-sin-test** — el test con reset fallido cubre la guarda de useSuggestedPort: sin ella el borrador conservaría 8081 porque save() no lo revierte (T1)
- **limitacion-documentada** — onStart no necesita guarda propia: solo se llega por el botón, que se desactiva antes del siguiente clic real; fireEvent sobre un botón desactivado no equivale a un usuario (T1, T2)
- **tdd-verificado-por-mutacion** — sin !profileBusy en canStart fallan los dos casos de iniciar_desactivado_durante; con !profileBusy en canStop falla parar_disponible_durante_restablecer (T1, T2)

### Errores

- **condicion-sin-test** — Menor: quitar la guarda profileBusy de useSuggestedPort no hace fallar ningún test; falta el caso con reset fallido (T1)
- **guardar-durante-restablecer** — reset() no activaba profileBusy: se podía guardar el borrador antiguo durante el restablecimiento (#332) (T1 · #332)
- **respuesta-tardia-pisa-estado** — Iniciar arrancaba con el perfil anterior durante un guardado o reset; #332 (T2 · #332)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a259aff7dc5690730 | verde | APPROVED |
| 2 | 2026-12-27 | 1 | a7864f50da86fd0df | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a7f07ab396343484c | verde | APPROVED |
