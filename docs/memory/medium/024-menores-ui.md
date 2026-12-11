---
schema: memoria-plan/2
plan: 024-menores-ui
estado: cerrado
---

# Memoria del plan 024-menores-ui

## Patrones del plan

### Decisiones

- **aserto-por-identidad** — expectRadioNames comprueba la longitud y luego el nombre exacto de cada radio por indice: desviacion de T13.1 aceptada, falla si sobra o falta un radio (T5, T7, T9, T11, T13)
- **condicion-sin-test** — No hay test de que un fallo de generación obsoleta no registre la operación fallida (T6.1); menor, el plan no lo pedía. (T2, T6)
- **fuera-de-alcance-respetado** — Mantener el fixture SOURCE D:\descargas\m.gguf en vez de C:\m\x.gguf es equivalente y evita tocar fixtures compartidos. (T1, T3, T9)
- **limitacion-documentada** — ruleSelectors no trata @keyframes ni sentencias @import previas a una regla; ningun CSS del repo las usa y el plan no lo exige (T2, T4, T8, T10, T12, T14)
- **refactor-equivalente** — align-items: stretch en .run-body era redundante; solo run.css declara .run-body y ninguna regla lo pisa. (T1, T2, T5, T7, T8, T9, T10, T11, T12, T13, T15)
- **tdd-verificado-por-mutacion** — Contraste de la píldora recalculado de forma independiente: muted 5,08, danger 5,12, success 8,07, warning 8,17, todos >= 4,5. (T3, T4, T5, T6, T8, T9, T10, T11, T12, T13, T14, T15)

### Errores

- **alerta-obsoleta** — minor: si hf_token_status falla con un guardado en curso, la alerta del fallo inicial sigue visible tras guardar con exito (T7)
- **aserto-debil** — celdas_con_clases_literales usa <td[^>]*: un => en un atributo previo a class={ escaparia al aserto (minor) (T2, T3, T8, T10, T11, T14 · #93)
- **comentario-desplazado** — minor: el JSDoc de toErrorEvent quedo sobre isChatErrorKind en api.ts:36 (T12)
- **condicion-sin-test** — minor: la guarda del fallo inicial tardio (TokenSettings.svelte:46) no la ejercita ningun test; solo se prueba la respuesta tardia con exito (T3, T7 · #57)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | aa7b6335f80d191c0 | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | a72036e78e7dc2d0d | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | ad6c0e1f966266349 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-11 | 1 | a286d9bf1ca01fc4c | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | acd255c899f8d79b1 | verde | APPROVED |

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | aa45158703fe0f142 | verde | APPROVED |

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | a1e91933ae512286e | verde | APPROVED |

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | a205416b3c4699a24 | verde | APPROVED |

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | a9d07b461653083ba | verde | CHANGES_REQUESTED |
| 2 | 2026-12-11 | 1 | a06da589fb940d3c6 | verde | APPROVED |

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | aa6925b0e42bcadb5 | verde | APPROVED |

## T10

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | aaaeccf25d0f60a54 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-11 | 1 | a06313ff6915d9865 | verde | APPROVED |

## T11

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | a351819b4eba668f6 | verde | APPROVED |

## T12

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | aa502a48b6eb48c74 | verde | APPROVED |

## T13

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | abd0a229c6b3183b3 | verde | APPROVED |

## T14

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | a0b6f4b2bb584e43f | verde | APPROVED |

## T15

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | af9fc9329ce51d822 | verde | APPROVED |
