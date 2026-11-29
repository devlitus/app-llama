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

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a05f33057266df155 | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 tipos, ChatError, build_request y decode_data del chat en core, con 22 tests nuevos y gate en verde
- C1 · reviewer · T2 revisada; tipos, ChatError, build_request y decode_data cumplen CA3, CA4, CA12 y la convención PascalCase; gate verde

### Decisiones

- **csp-estricta** — El JSON hacia la UI (ChatEvent, ChatErrorKind) queda fijado por tests de serde en Rust (C1)
- **limitacion-documentada** — decode_data solo mira choices[0] y emite Reasoning antes que Delta, coherente con el plan (C1)
- **refactor-equivalente** — ChatRequest tipado con f32 serializa 0.3 y 0.8 exactos, verificado también sobre el texto (C1)

### Errores

- **aserto-debil** — cuerpo_pone_prompt_de_sistema_primero solo comprueba messages[0] y messages[3], no el orden de los intermedios (minor) (C1)
- **error-servidor-sin-mensaje** — un error de stream sin message produce Server("") sin texto útil para la UI (minor) (C1)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | abb8ee1b0c5e8fce3 | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 GenerationRegistry (start/cancel/finish) con 9 tests en chat/registry.rs
- C1 · reviewer · GenerationRegistry correcto; 9 tests de la tabla presentes; sustitucion de la cancelada y finish por id verificados; gate verde

### Decisiones

- **aserto-por-identidad** — finish solo libera si coincide el id, por eso finish(1) tras start(2) no libera la nueva (C1)
- **refactor-equivalente** — Mutex envenenado se recupera con PoisonError::into_inner en vez de unwrap (C1)

### Errores

- **aserto-debil** — registro_admite_nueva_si_la_activa_esta_cancelada solo comprueba is_ok, no que el token nuevo este sin cancelar (minor) (C1)

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a79694b356db3f6f2 | verde | APPROVED |

### Resúmenes

- C1 · developer · T4 cliente stream_chat con cancelación y errores, servidor SSE de test y 14 tests en verde
- C1 · reviewer · T4 cliente de streaming correcto; 14 tests de la tabla presentes, gate verde; solo hallazgos minor

### Decisiones

- **aserto-por-identidad** — el test del cuerpo compara con el propio request reparseado y fija CA3 con los literales "temperature":0.3 y "top_p":0.8; la forma exacta ya la fija T2 (C1)
- **limitacion-documentada** — errores de send no de conexion y de lectura del cuerpo como Interrupted: aceptado, son cortes de transporte y no JSON/SSE invalido (C1)
- **refactor-equivalente** — SseServer separa el guard de aborto (AbortOnDrop) para poder mover los receptores oneshot fuera (C1)
- **reloj-real-en-test** — AwaitClientEof con oneshot sin timeout aceptado; verificado aparte que el socket se cierra al soltar el stream con el cliente HTTP vivo (C1)

### Errores

- **aserto-debil** — el test de cancelacion suelta el reqwest::Client dentro de run antes de esperar client_eof; no distingue cierre por soltar el stream de cierre por soltar el cliente (minor) (C1)
- **condicion-sin-test** — tras cancelar en el sink se siguen emitiendo los deltas restantes del mismo trozo de red, y http_error lee el cuerpo sin atender a la cancelacion (minor) (C1)

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a70beab7c94418677 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | af4edde58d3bf1fa8 | verde | APPROVED |

### Resúmenes

- C1 · developer · T5 chat_send/chat_cancel, ServerAppState::running, test de CSP; gate verde
- C1 · reviewer · T5 comandos chat_send/chat_cancel y test CSP; gate verde, pero el evento Error pierde el mensaje del servidor (CA11 c/d)
- C2 · developer · T5 ciclo 2: el evento Error del canal lleva el mensaje del servidor para Server y Http (#136)
- C2 · reviewer · ciclo 2 de T5; event_message lleva el mensaje de Server/Http al evento Error, #136 cerrado, gate verde

### Decisiones

- **csp-estricta** — el test de CSP fija connect-src sin http://127.0.0.1, localhost ni *, y sin 'unsafe-inline' (C1)
- **fuera-de-alcance-respetado** — Solo se corrige el blocker #136; los minor van a issues (C1, C2)
- **limitacion-documentada** — Http sin JSON propaga el cuerpo crudo sin truncar; se acepta como minor, el origen es el llama-server local (C1, C2)
- **refactor-equivalente** — PreparedSend con datos propios y ChatRequest construido en run_generation; CA3 sigue cubierto por T2/T4 más la comprobación de sampling (C1)

### Errores

- **condicion-sin-test** — El mensaje del servidor no llegaba a la UI en to_terminal_event; arreglado con event_message (#136) (C1, C2 · #136)
