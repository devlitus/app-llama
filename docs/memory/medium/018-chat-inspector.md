---
schema: memoria-plan/2
plan: 018-chat-inspector
estado: abierto
---

# Memoria del plan 018-chat-inspector

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-05 | 1 | af55ca2346cd426fc | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 plan 018: Chat en div.chat con cabecera, Composer de icono, chat.css propio y reglas del chat fuera de app.css
- C1 · reviewer · T1 aprobada; columna de chat, compositor de icono y chat.css cumplen CA3, CA12 y la parte de CA1, gate verde

### Decisiones

- **aserto-por-identidad** — la cabecera se interpreta como h1 "Chat" mas botón hermano "Nueva conversación"; el h1 con botón dentro no tendría sentido (C1)
- **csp-estricta** — sin style= en burbuja ni compositor; .visually-hidden sin overflow para respetar chat_overflow_acotado de T2 (C1)
- **limitacion-documentada** — .system-prompt textarea pasa a chat.css de forma transitoria; T2 debe borrarla al quitar el details (C1)
- **refactor-equivalente** — .visually-hidden con clip-path sin overflow es válido y no interfiere con chat_overflow_acotado de T2 (C1)

### Errores

- (ninguno)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-05 | 1 | a3b59109917274f8d | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 inspector con Modelo y Prompt de sistema, layout de dos columnas y apilado por container query
- C1 · reviewer · T2 inspector (Modelo, Prompt de sistema) y layout de dos columnas con apilado por container query; gate verde, CA1, CA2, CA4, CA6 y CA12 cubiertos

### Decisiones

- **aserto-por-identidad** — orden de chat_overflow_acotado según sort() (errata en la tabla del plan) y lookbehind (?<![-\w])main para no confundir .chat-main con main (C1)
- **refactor-equivalente** — ruleSelectors y selectorsDeclaringOverflow subidos a ámbito de módulo sin cambio de comportamiento; se acepta (C1)

### Errores

- **aserto-debil** — chat_punto_de_apilado compara solo valores derivados: si faltan el @container y .chat-inspector a la vez, NaN contra NaN pasa (minor; conviene fijar el literal 44.25) (C1)
- **condicion-sin-test** — el botón Iniciar en Ejecutar con Stopping y Error no tiene test explícito; la implementación los cubre con !canChat (minor) (C1)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-05 | 1 | a1390d7f3b2935e82 | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 reintentar respuesta fallida: acción retry en reducer, ChatStore.retry con startRequest extraído y botón Reintentar en el último mensaje.
- C1 · reviewer · T3 reintentar revisada; reducer retry, startRequest extraído y botón en el último mensaje fallido, 13 tests del plan presentes y gate verde.

### Decisiones

- **fuera-de-alcance-respetado** — chat.css sin cambios: .message-assistant button ya da 44px; Done sin timings hasta T6/T7. (C1)
- **refactor-equivalente** — startRequest reproduce línea a línea el final de send; solo cambian los comentarios. (C1)

### Errores

- (ninguno)

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-05 | 1 | a59e5caf5b9a82f6a | verde | APPROVED |

### Resúmenes

- C1 · developer · T4 hecha: RunningServer.model_file, model_file_name, RunningServerDto y comando server_running registrado.
- C1 · reviewer · T4 aprobada; model_file en RunningServer, RunningServerDto y server_running registrado, con los tests del plan

### Decisiones

- **aserto-por-identidad** — El DTO serializa temperature (f32) con su decimal mas corto para que to_value dé 0.8 y no 0.800000011920929. (C1)
- **limitacion-documentada** — serialize_shortest_f32 solo afecta a to_value; el IPC usa to_string, que ya emite 0.8; NaN va a null; un f64 no lo arregla (C1)

### Errores

- (ninguno)

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-05 | 1 | a050886be9bc845e1 | verde | APPROVED |

### Resúmenes

- C1 · developer · T5 inspector muestra el fichero del modelo en marcha (RunningModel, serverRunning, prop model)
- C1 · reviewer · T5 aprobada; RunningModel con contador, effect sin bucle y tests que detectan las mutaciones clave; gate verde

### Decisiones

- **fuera-de-alcance-respetado** — inspector_sin_style con modelo no se exige en T5 (no cubre CA12); queda para T8/T10 (C1)
- **refactor-equivalente** — RunningModel descarta respuestas tardías con un contador de petición, como Run.svelte (C1)
- **tdd-verificado-por-mutacion** — sin guarda del contador, sin null en parada o con fetch en todo estado, los tests de running-model y Chat fallan (C1)

### Errores

- **aserto-debil** — running_model_rechazo_deja_null parte de info null: un catch vacio tambien pasaria (minor) (C1)

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-05 | 1 | a80647c314f378f8b | verde | APPROVED |

### Resúmenes

- C1 · developer · T6 timings en el Done: Timings, parse_timings tolerante, StreamItem::Timings, Completed con timings y reenvío en to_terminal_event.
- C1 · reviewer · T6 timings en Done revisado; parse_timings tolerante, tipos u32/u64 y redondeo f64::round segun D8; gate verde, todos los tests del plan presentes

### Decisiones

- **analizador-null-ante-duda** — parse_timings descarta timings invalidos (negativo, string, >u32, ms negativo/no finito) sin Err; cache_n presente pero no entero descarta el bloque entero, aceptable (C1)
- **aritmetica-u128-sin-desborde** — predicted_ms se redondea con f64::round a u64 tras filtrar finito y >= 0; los enteros se validan con u32::try_from. (C1)
- **limitacion-documentada** — entre T6 y T7 la UI recibe Done con timings no declarado en TS; el reducer ignora el campo, sin rotura en runtime (C1)

### Errores

- (ninguno)

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-05 | 1 | a56f0e5fe0e834715 | verde | APPROVED |

### Resúmenes

- C1 · developer · T7 métricas por mensaje (formatMetrics, Msg.timings/finishReason) e insignia "Límite de tokens" en la burbuja.
- C1 · reviewer · T7 aprobada; formatMetrics cumple D8 (es-ES explícito, umbral 10, ms=0) y los CA7 UI y CA8 tienen test; gate verde

### Decisiones

- **limitacion-documentada** — velocidades en [9,95, 10) salen como "10,0 tok/s" por la regla literal de D8; se acepta como minor (C1)
- **refactor-equivalente** — finish del reducer acepta Partial<Msg> para que Done rellene timings y finishReason. (C1)

### Errores

- **tipo-amplio** — finish acepta Partial<Msg>, que deja sobrescribir id/role/content o poner timings undefined sin error de tipos (minor, sin caso actual) (C1)

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-05 | 1 | a4a277dc3e1bf58c7 | verde | APPROVED |

### Resúmenes

- C1 · developer · T8 uso de contexto en el inspector (contextUsed, contextView, seccion Contexto, CSS de barra) y test inspector_sin_style con datos.
- C1 · reviewer · T8 contexto usado en el inspector conforme a D9 (formula, umbral 80, saturacion 100), CA9 cubierto y inspector_sin_style ampliado con modelo y barra; gate verde

### Decisiones

- **aserto-por-identidad** — inspector_sin_style comprueba que existe .context-bar antes de contar [style], cerrando el hallazgo de T5 sobre CA12 (C1)
- **fuera-de-alcance-respetado** — contextUsed solo se reinicia con newConversation; un cambio de servidor conserva el uso y satura al 100 por cien, como fija D9 (C1)

### Errores

- **estilo-webkit-sin-radio** — minor: border-radius de .context-bar no se aplica en WebView2 porque ::-webkit-progress-bar pinta su propio fondo sin radio ni overflow hidden (C1)

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-05 | 1 | a2eb5f410de82111f | verde | APPROVED |

### Resúmenes

- C1 · developer · T9 backend de muestreo: SamplingOverride, max_tokens, validate_override, InvalidSampling y chat_send con sampling.
- C1 · reviewer · T9 conforme a D10: SamplingOverride, max_tokens opcional, validate_override antes de registry.start, ErrorPayload InvalidSampling; gate verde.

### Decisiones

- **deuda-aceptada-usuario** — chat_send exige sampling (firma de D10/T9.3); la UI no lo envía hasta T10.2, ventana aceptada por estar en la misma rama. (C1)
- **fuera-de-alcance-respetado** — La UI solo gana "InvalidSampling" en ChatErrorKind; api.send sin sampling queda para T10. (C1)
- **refactor-equivalente** — Sin sobrescritura el cuerpo es idéntico al de 009 por skip_serializing_if; cuerpo_incluye_muestreo_del_perfil sigue exigiendo JSON exacto. (C1)
- **tdd-verificado-por-mutacion** — Tests escritos primero; rojo por no compilar (faltaban SamplingOverride, validate_override, InvalidSampling, max_tokens). (C1)

### Errores

- (ninguno)

## T10

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-05 | 1 | aecdb4cff0e7ed1c0 | verde | APPROVED |

### Resúmenes

- C1 · developer · T10 sección Muestreo del inspector: estado, store, api.send con sampling, format y UI con deslizadores
- C1 · reviewer · T10 sección Muestreo aprobada; sampling siempre enviado con forma {temperature,max_tokens}, null aceptado por serde (test en types.rs), gate verde

### Decisiones

- **condicion-sin-test** — Restablecer visible solo con maxTokens no tiene test; minor (C1)
- **fuera-de-alcance-respetado** — NaN no alcanzable desde input range; validate_override del backend es la red de seguridad (C1)
- **limitacion-documentada** — El perfil admite step 0.05 y la etiqueta/deslizador redondean a un decimal (0.75 se ve "0,8 (perfil)"); sigue D10, minor (C1)

### Errores

- (ninguno)

## T12

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-05 | 1 | a21838d57620cd693 | verde | APPROVED |

### Resúmenes

- C1 · developer · T12 ajuste visual del chat a la maqueta: chat.css, clase chat-alert y 17 tests de CSS/DOM, gate verde.
- C1 · reviewer · T12 ajuste visual del chat a la maqueta revisado; CSS y alerta conformes al plan, 16 tests nuevos o actualizados, gate verde

### Decisiones

- **aserto-por-identidad** — la alerta de arranque se comprueba con clase exacta "error-text chat-alert" y texto exacto del rechazo (C1)
- **condicion-sin-test** — contraste_sobre_el_inspector falla si desaparece el color-mix (NaN); los tonos de estado sobre el nuevo fondo no se prueban pero superan 4,5 con holgura (C1)
- **fuera-de-alcance-respetado** — app.css, nav y marcado de ChatInspector/Composer/MessageBubble intactos; solo chat.css y la clase de la alerta en Chat.svelte (C1)

### Errores

- (ninguno)
