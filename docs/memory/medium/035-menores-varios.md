---
schema: memoria-plan/2
plan: 035-menores-varios
estado: cerrado
---

# Memoria del plan 035-menores-varios

## Patrones del plan

### Decisiones

- **aritmetica-u128-sin-desborde** — el 90 % con w - w/10 y el centrado con saturating_add no desbordan; verificado con u32::MAX e i32::MAX (T2)
- **aserto-por-identidad** — los tests de restore_bounds comparan el RestoreBounds completo con assert_eq (T2)
- **condicion-sin-test** — cada rama de restore_bounds (área vacía, marco, saturación) tiene test (T2)
- **fuera-de-alcance-respetado** — el plan 005 solo gana 2 lineas en la tabla de T8; sin cambios en Estado ni otras tablas (T1)
- **limitacion-documentada** — CA6 queda como verificación manual pendiente del usuario; fit_main_window sin test por mock_runtime (T2)
- **tdd-verificado-por-mutacion** — ignorar work_area.position rompe restaurar_en_monitor_desplazado y usar + rompe restaurar_posicion_satura (pánico en debug) (T2)

### Errores

- **condicion-sin-test** — la sesión del developer no anota la comprobación por mutación ni el estado de CA6 que pedía el plan (minor) (T2)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | ab7dd3ed19020705d | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | a85d3f0ddfeeafcad | verde | APPROVED |
