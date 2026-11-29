---
schema: memoria-plan/2
plan: 009-chat-streaming
estado: cerrado
---

# Memoria del plan 009-chat-streaming

## Patrones del plan

### Decisiones

- **analizador-null-ante-duda** — isSafeLink rechaza si decodeURIComponent falla (fail-closed); %FF legitimo queda como texto, aceptable (T7)
- **aserto-por-identidad** — todos los tests citados en CA1-CA13 existen en el código, comprobado por nombre (T1, T3, T4, T6, T7, T10, T11)
- **condicion-sin-test** — cr_final_de_trozo_descarta_el_lf_siguiente y evento_crlf_partido_byte_a_byte fallan si la marca no se activa (traza manual) (T1)
- **csp-estricta** — sin style= en línea; {@html} solo con renderMarkdown y la excepción de lint limitada a MessageBubble.svelte (T2, T5, T7, T10)
- **deuda-aceptada-usuario** — historial conservado con el servidor parado, enlaces sin navegar con preventDefault y errores como texto plano (T1, T10)
- **fuera-de-alcance-respetado** — Enlaces interceptados con addEventListener en MessageList; errores como texto plano. (T5, T6, T8, T10)
- **limitacion-documentada** — IME en macOS sin verificar por falta de Mac; queda en el issue #144 fuera del plan (T1, T2, T4, T5, T8, T9, T11)
- **refactor-equivalente** — La comprobacion requestId === null queda como estrechamiento de tipos, sin efecto funcional. (T1, T2, T3, T4, T5, T6, T9, T10)
- **reloj-real-en-test** — AwaitClientEof con oneshot sin timeout aceptado; verificado aparte que el socket se cierra al soltar el stream con el cliente HTTP vivo (T4)
- **turno-vacio-excluido** — El plan excluye turnos completos con asistente en error o vacio y del turno en curso solo envia el user, igual que state.ts y build_request (T6)

### Errores

- **aserto-debil** — interrupted ocultaba msg.error; ver #143 (T1, T2, T3, T4, T6, T10 · #143)
- **condicion-sin-test** — la casilla T3.2 no estaba marcada en el plan aunque estaba implementada y aprobada; la corrigió el orchestrator (T4, T5, T6, T7, T9, T10, T11 · #136, #142)
- **error-servidor-sin-mensaje** — un error de stream sin message produce Server("") sin texto útil para la UI (minor) (T2)
- **fixture-distinto-del-plan** — partido_en_cada_posicion usa una referencia solo con LF; no recorre cortes entre CR y LF (T1)
- **reserva-sin-test** — con interrupted, MessageBubble oculta msg.error, así que un Server("X") tras deltas no muestra "X" (CA11 c) #143 (T10 · #143)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a5e32c1dd60a217c9 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | aba8c4c2cd3977898 | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a05f33057266df155 | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | abb8ee1b0c5e8fce3 | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a79694b356db3f6f2 | verde | APPROVED |

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a70beab7c94418677 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | af4edde58d3bf1fa8 | verde | APPROVED |

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | abdbdaa7527c34fa1 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | ac59ee066141c6961 | verde | APPROVED |

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | ae980a6a7ca226e50 | verde | APPROVED |

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a6852a7310ca60cf3 | verde | APPROVED |

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | aba0966e8140a344c | verde | APPROVED |

## T10

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a6682edee33a97607 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | aa8126a8babcb2762 | verde | APPROVED |

## T11

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 0 | ab781a0cdbbfa6791 | verde | APPROVED |
