---
schema: memoria-plan/2
plan: 014-descargas-foco-cola
estado: cerrado
---

# Memoria del plan 014-descargas-foco-cola

## Patrones del plan

### Decisiones

- **aserto-por-identidad** — terminadas_detalle ordena los nombres de botón antes de comparar; el conjunto exacto sigue verificado. (T7, T9)
- **condicion-sin-test** — limpiar_no_duplica_peticiones fallaría con 2 llamadas tras el segundo clic si se duplicara el bucle; la unidad Paused mantiene la vista montada. (T1, T4, T7, T8, T9)
- **csp-estricta** — barras progress con pseudo-elementos webkit y sin atributos style, verificado por foco_sin_style y barras_con_pseudo_elementos (T6)
- **fuera-de-alcance-respetado** — onNavigate sin declarar en T8 es aceptable (App.svelte lo pasa por cast a todas las vistas); se declara en T9 con su uso (T1, T4, T6, T7, T8)
- **limitacion-documentada** — CA12 (parte CSP en runtime) y CA13 se aceptan por comprobacion manual del usuario registrada en el plan, sin test automatico posible (T9, T10)
- **refactor-equivalente** — Sin config de prettier en el repo: no se ejecuta; formato a mano sin cambiar tests ni asertos (T2, T3, T5, T8)
- **tdd-verificado-por-mutacion** — test descargas_apilado_gana_en_la_cascada visto en rojo con el CSS previo y verde tras mover el bloque (T8)

### Errores

- **aserto-debil** — regla del foco posterior al @container anulaba el apilado, issue #177 (T2, T6, T8 · #177)
- **reserva-sin-test** — minor: QueueItem no deshabilita el boton mientras la orden esta pendiente; doble clic envia dos ordenes (mismo patron que el foco de T6) (T7)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | a628d4c5886a1aac9 | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | a8f774f9b798cff39 | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | adb903882913f0a64 | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | abbfff268068a2d9b | verde | APPROVED |

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | af467bcd0f2c4fb7a | verde | APPROVED |

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | a922425406d4e22f3 | verde | APPROVED |

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | ac92e53f36af75646 | verde | APPROVED |

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | af45051975c9a9a2e | verde | CHANGES_REQUESTED |
| 2 | 2026-12-03 | 2 | acdc0bb8d6d06748f | verde | APPROVED |

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | a8a16e69bbcdff470 | verde | APPROVED |

## T10

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 0 | a4bab194e25cd0d8d | verde | APPROVED |
