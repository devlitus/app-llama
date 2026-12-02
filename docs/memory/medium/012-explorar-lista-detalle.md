---
schema: memoria-plan/2
plan: 012-explorar-lista-detalle
estado: cerrado
---

# Memoria del plan 012-explorar-lista-detalle

## Patrones del plan

### Decisiones

- **aserto-por-identidad** — ruleBody de theme.test.ts ignora comentarios en el selector, porque el comentario previo al @supports se pegaba a la regla de foco (T1, T4, T6, T8, T9)
- **condicion-sin-test** — D2 (selección conservada tras búsqueda nueva) no tiene test propio; se acepta como minor porque no es un CA (T3, T5)
- **csp-estricta** — meter con pseudo-elementos webkit en explore.css, sin atributos style (T6)
- **fuera-de-alcance-respetado** — restaurar desde maximizado en pantalla pequeña puede devolver la ventana de 1600x1000 con la barra fuera; se verifica en T7.9 (T4, T5, T8, T9)
- **limitacion-documentada** — fit_main_window sin test unitario (monitor real); la decisión pura exceeds_work_area tiene 6 tests y T7.9 cubre el resto (T1, T5, T6, T7, T9)
- **refactor-equivalente** — ruleBody quita comentarios /* */ del selector; solo amplía coincidencias, no debilita tests previos (T2, T9)
- **tdd-verificado-por-mutacion** — el test de celdas falla al reintroducir class="variant-quant" (u otra clase con display) en un td; #170 cerrado (T3, T4, T6)

### Errores

- **aserto-debil** — celdas_sin_display_propio solo detecta class="..." literal en td, no class={...} ni class: (minor, sin issue) (T2, T3, T6 · #170)
- **display-en-celda** — .variant-quant cambia el display del td a flex, la celda pierde table-cell y la tarjeta queda desalineada (#170) (T6 · #170)
- **reserva-sin-test** — enqueue sin guarda de selección: un fallo de downloads_enqueue_hf que llega tras cambiar de fila se muestra en el panel del otro modelo (minor) (T5)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-02 | 1 | aa289d9a35a0caa52 | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-02 | 1 | a57c5622af406bb1e | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-02 | 1 | a2f3f51087f8aebd1 | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-02 | 1 | a75d8ecea820985a4 | verde | APPROVED |

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-02 | 1 | ada516dd1d1dd7db5 | verde | APPROVED |

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-02 | 1 | a8a00bbfcd48fffa8 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-02 | 1 | a0912f1546d1bce2c | verde | APPROVED |

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-02 | 0 | af65c0fd05e323c57 | verde | APPROVED |

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-02 | 1 | afe546dadf0d1b658 | verde | APPROVED |

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-02 | 1 | af8fe7016fedb7704 | verde | APPROVED |
