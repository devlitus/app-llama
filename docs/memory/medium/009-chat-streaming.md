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

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | abdbdaa7527c34fa1 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | ac59ee066141c6961 | verde | APPROVED |

### Resúmenes

- C1 · developer · T6 reducer puro del chat en ui/src/lib/chat (types.ts, state.ts, state.test.ts), 20 tests, gate verde
- C1 · reviewer · Reducer puro correcto y tipos espejo exactos de Rust; falta un test que fije que newConversation conserva nextRequestId (CA6 con envio inmediato)
- C2 · developer · T6 ciclo 2: test que fija que newConversation conserva nextRequestId (CA6), verificado por mutación.
- C2 · reviewer · Ciclo 2 de T6, major resuelto con test de nextRequestId tras newConversation y plan coherente con toRequestMessages y build_request

### Decisiones

- **aserto-por-identidad** — Test con envío tras newConversation y Delta tardío del id 0; espera activeRequestId 1, nextRequestId 2 y contenido vacío. (C2)
- **fuera-de-alcance-respetado** — toRequestMessages incluye el texto del turno en curso (usuario del par en streaming) para casar con el test de 5 mensajes y con chat_send, que recibe el historial completo (C1)
- **refactor-equivalente** — toRequestMessages incluye el user del turno en curso porque chat_send/build_request pasan el historial tal cual; hay que corregir T6.3 y el test de T9 del plan (C1)
- **turno-vacio-excluido** — El plan excluye turnos completos con asistente en error o vacio y del turno en curso solo envia el user, igual que state.ts y build_request (C1, C2)

### Errores

- **aserto-debil** — El reducer newConversation no tenía test sobre nextRequestId; la mutación con initialState pasaba los 20 tests. (C2)
- **condicion-sin-test** — ningun test comprueba que tras newConversation y un send nuevo los eventos del requestId anterior se ignoran; reiniciar nextRequestId a 0 pasaria todos los tests (C1)

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | ae980a6a7ca226e50 | verde | APPROVED |

### Resúmenes

- C1 · developer · T7 markdown seguro con markdown-it 15 (html off, lista blanca de esquemas, imagenes como texto, alineacion a clases) y 15 tests
- C1 · reviewer · T7 markdown seguro aprobado; 30 vectores de bypass probados a mano sobre markdown-it 15.0.3 sin hallazgos de seguridad

### Decisiones

- **analizador-null-ante-duda** — isSafeLink rechaza si decodeURIComponent falla (fail-closed); %FF legitimo queda como texto, aceptable (C1)
- **aserto-por-identidad** — los tests de T7 parsean con DOMParser y comprueban etiquetas, atributos y href (C1)
- **csp-estricta** — tablas alineadas pasan style a class align-*, sin style en linea ni en td ni en th (C1)

### Errores

- **condicion-sin-test** — rechazo de rutas // y enlaces con %20 o autolinks <javascript:> sin test propio (minor) (C1)

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a6852a7310ca60cf3 | verde | APPROVED |

### Resúmenes

- C1 · developer · T8 adaptador IPC del chat (createChatApi) y agrupador de deltas (createDeltaBatcher) con 13 tests, gate verde.
- C1 · reviewer · T8 adaptador IPC y batcher correctos; args camelCase casan con Tauri 2, un solo terminal por envio, orden conservado, tests sin reloj; gate verde

### Decisiones

- **fuera-de-alcance-respetado** — el batcher no descarta tras terminal: lo filtra el reducer por activeRequestId y descartarlo romperia un batcher compartido entre envios en T9 (C1)
- **limitacion-documentada** — el cast de code a ChatErrorKind es seguro hoy porque chat_send solo rechaza con codigos de ChatError; queda como minor validar contra la lista (C1)

### Errores

- (ninguno)

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | aba0966e8140a344c | verde | APPROVED |

### Resúmenes

- C1 · developer · ChatStore con runes y singleton chatStore, 6 tests, gate verde
- C1 · reviewer · ChatStore con batcher por envio correcto; 6 tests de la tabla presentes; gate verde; dos minor

### Decisiones

- **limitacion-documentada** — $state profundo sobre un estado inmutable funciona; $state.raw seria suficiente (minor) (C1)
- **refactor-equivalente** — Batcher por envio que fija el requestId al crearse: los deltas pendientes de una peticion anterior se descartan en el reducer por id (C1)

### Errores

- **condicion-sin-test** — El test de nueva conversacion no cubre un Delta pendiente antes de newConversation ni un envio inmediato despues (minor) (C1)

## T10

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a6682edee33a97607 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | aa8126a8babcb2762 | verde | APPROVED |

### Resúmenes

- C1 · developer · T10 pantalla Chat (Chat, MessageList, MessageBubble, Composer) con 14 tests y excepción de lint acotada a MessageBubble.
- C1 · reviewer · Pantalla Chat con gate verde; Enter mientras se genera aborta la respuesta en curso y el motivo de un error tras deltas no se ve
- C2 · developer · Ciclo 2 T10: Enter durante generación ya no envía (#142) e interrupted muestra el motivo (#143)
- C2 · reviewer · Ciclo 2 de T10: blocker #142 y major #143 resueltos con tests en rojo previos; gate verde; issues cerradas.

### Decisiones

- **aserto-por-identidad** — La guarda de send por identidad es fiable con $state: el setter reutiliza el proxy existente y el test del store lo ejercita con el proxy real. (C2)
- **csp-estricta** — sin style= en línea; {@html} solo con renderMarkdown y la excepción de lint limitada a MessageBubble.svelte (C1)
- **deuda-aceptada-usuario** — historial conservado con el servidor parado, enlaces sin navegar con preventDefault y errores como texto plano (C1)
- **fuera-de-alcance-respetado** — Enlaces interceptados con addEventListener en MessageList; errores como texto plano. (C1)
- **refactor-equivalente** — La comprobacion requestId === null queda como estrechamiento de tipos, sin efecto funcional. (C2)

### Errores

- **aserto-debil** — interrupted ocultaba msg.error; ver #143 (C2 · #143)
- **condicion-sin-test** — Enter durante la generación abortaba la respuesta; ver #142 (C1, C2 · #142)
- **reserva-sin-test** — con interrupted, MessageBubble oculta msg.error, así que un Server("X") tras deltas no muestra "X" (CA11 c) #143 (C1 · #143)
