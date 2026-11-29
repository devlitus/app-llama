---
schema: memoria-plan/2
plan: 009-chat-streaming
estado: abierto
---

# Memoria del plan 009-chat-streaming

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a5e32c1dd60a217c9 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | aba8c4c2cd3977898 | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 parser SSE incremental en core/chat con 16 tests, gate verde
- C1 · reviewer · parser SSE correcto y desviacion del CR final valida, pero ningun test protege skip_leading_lf (mutacion sobrevive)
- C2 · developer · T1 ciclo 2: tests que protegen skip_leading_lf y variante CRLF del troceado del parser SSE
- C2 · reviewer · ciclo 2 de T1; los tres tests CRLF nuevos protegen skip_leading_lf y el plan T1.2 describe el comportamiento real del \r

### Decisiones

- **aserto-por-identidad** — Mutación (quitar skip_leading_lf=true) comprobada en rojo con 3 tests nuevos (C2)
- **condicion-sin-test** — cr_final_de_trozo_descarta_el_lf_siguiente y evento_crlf_partido_byte_a_byte fallan si la marca no se activa (traza manual) (C2)
- **deuda-aceptada-usuario** — búfer SSE sin límite de tamaño, aceptado por el orchestrator sin cambio (C2)
- **limitacion-documentada** — un CR final cierra la línea al instante y se descarta el LF siguiente (skip_leading_lf), en vez de retener el CR; así "data: a\r\r" emite sin esperar más bytes (C1)
- **refactor-equivalente** — cerrar la linea en un CR final y descartar el LF siguiente equivale a retener el CR y cumple CA2 sin esperar mas bytes (C1)

### Errores

- **aserto-debil** — crlf_partido_entre_cr_y_lf pasa aunque se elimine skip_leading_lf: la linea vacia espuria no emite al no haber data; falta un fixture con data tras el LF (C1)
- **fixture-distinto-del-plan** — partido_en_cada_posicion usa una referencia solo con LF; no recorre cortes entre CR y LF (C1)
