# 018 — Chat con inspector

- **Tipo:** feature
- **Estado:** hecho
- **Rama:** feat/018-chat-inspector
- **Fase del roadmap:** Fase 6 (Chat) de [docs/MVP.md](../MVP.md), funcionalidad E. Mejora posterior al chat mínimo del plan 009: rediseño de la vista según la variante «C · Chat + inspector» elegida por el usuario, más cuatro capacidades nuevas (métricas, uso de contexto, muestreo desde el chat y Reintentar).

## Objetivo

Que el usuario converse con el modelo en una columna amplia y tenga a la vista, en un inspector lateral, qué modelo responde, cuánto contexto lleva gastado, el prompt de sistema y la temperatura y el máximo de tokens que se envían; además, que vea la velocidad de cada respuesta y pueda reintentar una respuesta fallida con un clic.

## Contexto

### Qué hay hoy (plan 009, hecho)

- `ui/src/views/Chat.svelte` apila sin layout: `h1`, `<details class="system-prompt">` con la textarea "Prompt de sistema", `MessageList`, el aviso `<p>` "Inicia un modelo en Ejecutar para chatear" (con `!ready`), un `p role="alert"` si falla `server.start()` y `Composer` (textarea "Mensaje", botón de texto "Enviar"/"Detener" y "Nueva conversación"). Crea su propio `ServerStore` (lo arranca en `onMount` y lo para al desmontar); `ready = canChat(server.state)`. Prop `store?: ChatStore` (por defecto, el singleton `chatStore`). **No** acepta `onNavigate`, aunque `App.svelte` ya se lo pasa a todas las vistas (`<ActiveView onNavigate={…} />`).
- `ui/src/lib/chat/`: `state.ts` (reducer puro: `send`, `event`, `setSystemPrompt`, `newConversation`; `toRequestMessages`; `canChat`), `store.svelte.ts` (`ChatStore` + singleton), `api.ts` (`createChatApi`, `send(requestId, systemPrompt, messages, onEvent)`, `cancel`), `batcher.ts`, `markdown.ts`, `types.ts` (espejo de `ChatEvent`), `MessageList.svelte` (`role="log"`, auto-scroll, bloqueo de enlaces), `MessageBubble.svelte` (`{@html renderMarkdown}`; `<details>` "Razonamiento"; badge "Detenido"/"Interrumpido"; `p.error-message role="alert"` "Error: …"), `Composer.svelte`.
- `crates/core/src/chat/`: `protocol.rs` (`ChatRequest { messages, stream, temperature, top_p }`, `decode_data` → `StreamItem::{Delta, Reasoning, Finish, Done, Ignore}`; hoy ignora `timings`), `client.rs` (`stream_chat` → `StreamOutcome::Completed { finish_reason } | Cancelled`), `types.rs` (`Sampling { temperature, top_p }` desde el perfil, `ChatEvent`, `ChatErrorKind`), `registry.rs`, `sse.rs`, `error.rs`.
- `src-tauri/src/commands/chat.rs`: `chat_send(request_id, system_prompt, messages, on_event)` toma el muestreo **solo** del perfil del servidor en marcha (`Sampling::from(&running.profile)`); `prepare_send`, `run_generation`, `to_terminal_event`, `From<ChatError> for ErrorPayload`.
- `crates/core/src/server/supervisor.rs`: `RunningServer { port, ready, profile }`; `start(binary, model: &Path, profile)` recibe la ruta del modelo pero **no la guarda**; `Run { profile, … }`. `src-tauri/src/commands/server.rs`: `server_status` devuelve solo `ServerState` (`{ Ready: { port } }`…), sin modelo ni contexto.
- `ui/src/lib/server/view-model.ts` (en `main`): `statusView(state)` → `{ label: "Detenido" | "Parando" | "Cargando" | "Listo" | "Error", tone: "neutral" | "busy" | "success" | "error", … }`.
- CSS del chat hoy en `ui/src/app.css`: `.message-list` (`max-height: 60vh`), `.message`, `.message-user`, `.message-text`, `.message-reasoning`, `.markdown`, `.markdown pre`, `.composer`, `.composer textarea`, `.system-prompt textarea`. Clases base reutilizables (plan 014, ya en `main`): `.button-primary`, `.button-secondary`, `.icon-button`, `.link-button`, `.empty-state`, `.error-text`, `.badge`, `.error-message`, `.align-*`.
- Patrón de las vistas rediseñadas (planes 012, 014, 015, 017): CSS por sección importado desde la vista (`import "../lib/<sección>/<sección>.css"`), sin `<style>`; `main:has(> .<vista>) { overflow: hidden }` con scroll propio en columnas; apilado con `@container content (max-width: …rem)` al final del fichero; tests de CSS en `ui/src/theme.test.ts` con `ruleBody`, `containerBlock`, `flexBasisRem`, `mixSrgb`, `contrastRatio`.

### Relación con la rama `feat/017-ejecutar-consola` (terminada, no integrada)

Este plan **no usa ningún componente ni regla CSS de 017** (`RunBar`, `RunNotices`, `run.css`…): el estado del servidor se pinta con `statusView`, que está en `main` desde 008, y con clases propias de `chat.css`. El único punto de contacto es `ui/src/theme.test.ts`, al que 017 añade `import runCss` y una línea en `sin_hex_fuera_de_root`, y este plan añade `import chatCss` y otra línea en el mismo test: conflicto textual trivial. **Recomendación:** fusionar el PR de 017 en `main` antes de crear `feat/018-chat-inspector` (Pregunta abierta 7). Si no se hace, la rama 018 sigue siendo válida y el conflicto se resuelve al integrar la segunda.

### API de llama-server verificada (2026-12-05)

Fuentes: [README del server](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md), [`server-task.cpp`](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/server-task.cpp), [`server-context.cpp`](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/server-context.cpp), [`server-common.cpp`](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/server-common.cpp).

- **`timings` en streaming:** `send_final_response` asigna siempre las estadísticas (`res->stats = slot.stats`), y `to_json_oaicompat_chat_stream` las añade al **último** trozo emitido (`deltas.back()["timings"] = stats.to_json()`): sin `stream_options.include_usage` es el trozo con `finish_reason`; con él, un trozo aparte con `choices: []` y `usage`. El plan no envía `stream_options`, pero el decodificador acepta las dos formas.
- **Campos de `timings`** (`server_slot_stats::to_json` + README): `cache_n` (tokens del prompt reutilizados de caché), `prompt_n` (tokens del prompt procesados), `prompt_ms`, `prompt_per_second`, `predicted_n` (tokens generados), `predicted_ms`, `predicted_per_second`. README: «The total number of tokens in context is equal to `prompt_n + cache_n + predicted_n`».
- **Sin `timings` al cancelar o con error:** el servidor deja de generar al cerrarse la conexión, y un error a mitad corta el stream: solo las respuestas completas (`Done`) traen métricas.
- **`max_tokens`:** `oaicompat_chat_params_parse` copia al vuelo los campos del cuerpo y `task_params::to_json` expone `max_tokens` y `n_predict` desde el mismo miembro (`n_predict`, por defecto `-1` = sin límite). Al alcanzarlo, `finish_reason` es `"length"`. La lectura exacta de `max_tokens` en `params_from_json_cmpl` no se pudo ver en el código fuente: se confirma en la verificación manual (T11.3).
- **`temperature`** se acepta en el cuerpo (ya lo usa 009).
- **Tamaño de contexto por conversación:** la app lanza `llama-server` con `--ctx-size <perfil>` y sin `--parallel` (`crates/core/src/server/args.rs`). El README: `-np` por defecto `-1` (auto) y `--kv-unified` «enabled if number of slots is auto»; con KV unificado cada secuencia puede usar el contexto completo. Por eso el denominador del uso de contexto es `profile.ctx_size` (D9). No se consulta `/props` (Pregunta abierta 5).

### Restricciones heredadas (memoria larga)

- **csp-estricta:** CSP `style-src 'self'`: ningún atributo `style=` (ni siquiera para el ancho de una barra: se usa `<progress>`), hex solo en `:root` de `app.css`; test `*_sin_style` en cada componente nuevo.
- **aserto-por-identidad / aserto-debil:** asertos exactos (texto exacto, número de llamadas IPC y sus argumentos con `toEqual`, valor de atributos), nunca `toBeTruthy()` sobre un elemento ni `toBeDefined()` sobre un payload.
- **condicion-sin-test / reserva-sin-test:** cada rama nueva (con y sin `timings`, con y sin modelo, con y sin sobrescritura de muestreo, Reintentar habilitado y deshabilitado, rechazo de `server_running`) tiene su test.
- **fixture-distinto-del-plan:** los tests usan los valores literales de este plan (412 tok, 10842 ms, 1284 / 8192…).
- **refactor-equivalente:** al mover reglas de `app.css` a `chat.css` no se pierde ninguna regla en uso.
- **fuera-de-alcance-respetado:** `App.svelte`, `navigation.ts`, sus tests y las reglas `.shell`, `nav`, `main` de `app.css` no cambian.
- **deuda-aceptada-usuario:** el historial se conserva con el servidor parado; los enlaces del modelo no navegan; los errores se muestran como texto plano. Se mantiene.
- **R3:** las métricas vienen del servidor (`timings`); la UI no mide tiempo (ni `Date.now` ni `performance.now`).
- **Lint:** la excepción de `svelte/no-at-html-tags` de `ui/eslint.config.js` está limitada a `src/lib/chat/MessageBubble.svelte`: ese fichero **no se renombra ni se mueve**.

### Decisiones técnicas

- **D1 — Estructura de la vista.** Raíz `div.chat` (hijo directo de `main`) con dos hijos:
  1. `section.chat-main aria-label="Conversación actual"`: `header.chat-header` (`h1` "Chat" y "Nueva conversación" con `button-secondary`), `MessageList`, el `p role="alert"` del fallo de `server.start()` (si lo hay) y `Composer`.
  2. `ChatInspector` → `aside.chat-inspector aria-label="Inspector"`, secciones en este orden: **Modelo**, **Contexto**, **Prompt de sistema**, **Muestreo**. Cada sección es un `section` con `h2.inspector-title` (Modelo, Contexto, Muestreo); la de prompt usa `label.inspector-title for="chat-system-prompt"` en vez de `h2`, como en la maqueta.
- **D2 — Composer.** Props `{ disabled, generating, onSend, onStop }` (sale `onNewConversation`, que pasa a la cabecera). Textarea con `label` visualmente oculto "Mensaje" (clase `.visually-hidden` en `chat.css`), `rows="3"`, placeholder "Escribe un mensaje…". Botón de solo icono `button.chat-send`: sin generar, `button-primary` con `aria-label="Enviar"` y flecha hacia arriba (SVG de trazo, `aria-hidden="true"`); generando, `button-secondary` con `aria-label="Detener"` y un cuadrado (SVG `aria-hidden`). Enter / Shift+Enter / IME y `canSend` sin cambios.
- **D3 — Mensajes.** `MessageList` sin cambios de lógica. `MessageBubble`:
  - Usuario: `article.message.message-user` (alineado a la derecha, `max-width: 70%`, borde `--color-border-strong`, sin fondo).
  - Asistente: `article.message.message-assistant` (`max-width: 82%`, fondo `--color-surface`), en este orden: `<details>` "Razonamiento" (si hay), markdown, fila `div.message-status` con las insignias (`span.badge.message-badge`: "Detenido", "Interrumpido" y, nuevo, "Límite de tokens"), bloque de error `p.error-message.message-error role="alert"` "Error: …" (texto plano, como hoy), botón "Reintentar" (D7) y línea de métricas `p.message-metrics` (D8).
- **D4 — Modelo (inspector).** Píldora `span.chat-status.chat-status-{tone} role="status"` con `statusView(server.state).label` (punto con `::before` y `currentColor`). Debajo, el fichero GGUF en `span.chat-model-file` (`--font-mono`, `overflow-wrap: anywhere`) si hay info del servidor (D5), o `p.empty-state` "Sin modelo en marcha" si no. Con `!ready`, `button.link-button` "Iniciar en Ejecutar" que llama a `onNavigate("run")`. **Sustituye** al aviso "Inicia un modelo en Ejecutar para chatear", que desaparece.
- **D5 — Información del servidor en marcha.** Nuevo comando `server_running() -> Option<RunningServerDto>` en `src-tauri/src/commands/server.rs`, con `RunningServerDto { model_file: String, ready: bool, ctx_size: u32, temperature: f32 }` (sin `rename_all`). `RunningServer` del core gana `model_file: String` = nombre de fichero (`Path::file_name`, con `to_string_lossy`) del modelo con el que se lanzó (el primer fragmento si va partido); `Run` lo guarda en `start`. En la UI, `RunningModel` (`ui/src/lib/chat/running-model.svelte.ts`) expone `info = $state<RunningServerInfo | null>(null)` y `sync(state: ServerState)`: con `Starting` o `Ready` pide `server_running` (la respuesta más reciente gana, con un contador como `latestProfileRequest` de `Run.svelte`); con cualquier otro estado pone `info = null` sin llamar a nada. Un rechazo deja `info = null` sin alerta (la píldora de estado ya informa). `Chat.svelte` lo llama desde un `$effect` sobre `server.state`.
- **D6 — Prompt de sistema.** Textarea siempre visible en el inspector (`id="chat-system-prompt"`, `rows="5"`, `resize: vertical`), misma acción `setSystemPrompt`. Desaparece el `<details>`.
- **D7 — Reintentar.** Nueva acción del reducer `retry`: solo si `status === "idle"` y el último mensaje es un asistente en `error` o `interrupted`; quita ese turno (usuario + asistente) y aplica `send(textoDelUsuario)`, con lo que el historial enviado es el mismo que en el intento fallido. En cualquier otro caso devuelve el mismo objeto de estado. `ChatStore.retry()` comparte con `send` el arranque de la petición (`startRequest`, extraído). El botón `button-secondary` "Reintentar" solo aparece en el **último** mensaje y solo si está en `error` o `interrupted`; está `disabled` con `!ready`. "Detenido" no ofrece Reintentar.
- **D8 — Métricas por mensaje.** El `Done` de Rust lleva `timings: Option<Timings>` con `Timings { prompt_n: u32, cache_n: u32, predicted_n: u32, predicted_ms: u64 }` (`predicted_ms` redondeado; así `ChatEvent` sigue siendo `Eq`). La velocidad se calcula en la UI: `predicted_n * 1000 / predicted_ms`. Formato `formatMetrics(t)` con `Intl.NumberFormat("es-ES")`:
  - `"{n} tok · {v} tok/s · {s} s"`; `n` entero; `v` sin decimales si es ≥ 10 y con uno si es < 10; `s` = `predicted_ms / 1000` con un decimal exacto. Ejemplo: `{predicted_n: 412, predicted_ms: 10842}` → `"412 tok · 38 tok/s · 10,8 s"`.
  - Con `predicted_ms === 0`: solo `"{n} tok"`.
  - Sin `timings` (`null`), en `streaming`, `stopped`, `interrupted` o `error`: no hay línea.
  - Decodificación tolerante: `timings` se lee del nivel superior de **cualquier** trozo; `prompt_n`, `predicted_n` y `predicted_ms` son obligatorios (enteros ≥ 0 que caben en `u32`; `predicted_ms` número finito ≥ 0) y `cache_n` vale 0 si falta. Si no se cumple, el `timings` se ignora **sin error** (nunca rompe una respuesta buena). El último `timings` válido gana.
  - `finish_reason === "length"` en un mensaje `complete` añade la insignia "Límite de tokens".
- **D9 — Contexto.** `ChatState.contextUsed: number | null`: con un `Done` que trae `timings`, `prompt_n + cache_n + predicted_n`; sin `timings`, se conserva; `newConversation` lo pone a `null`. `contextView(used, ctxSize)` (puro):
  - `ctxSize === null` → `{ text: "Sin datos", percent: null }` (sin barra).
  - si no, `u = used ?? 0`, `percent = min(100, round(u * 100 / ctxSize))` → `{ text: "{u} / {ctx} tokens", percentLabel: "{percent} %", value: min(u, ctxSize), max: ctxSize, warn: percent >= 80 }`. Números con `Intl.NumberFormat("es-ES")` (`1284`, `131.072`).
  - Barra: `<progress class="context-bar" aria-label="Contexto usado" max={max} value={value}>`, con la clase `context-bar-warn` si `warn` (valor en `--color-warning`). Sin `style=`.
  - Es el uso **tras la última respuesta completa**: no estima el mensaje que se está escribiendo.
- **D10 — Muestreo desde el chat.** El inspector expone temperatura y máximo de tokens (top-p sigue en el perfil de Ejecutar). Son **sobrescrituras de sesión**: viven en `ChatState` (`temperature: number | null`, `maxTokens: number | null`, `null` = no sobrescribir), sobreviven a "Nueva conversación" y no se guardan en el perfil ni en disco.
  - Rust: `Sampling` gana `max_tokens: Option<u32>` (`None` desde el perfil). Nuevo `SamplingOverride { temperature: Option<f32>, max_tokens: Option<u32> }` (`Deserialize`, `#[serde(default)]` en los dos campos) y `Sampling::with_override(self, &SamplingOverride) -> Sampling`. `validate_override`: temperatura finita en `0.0..=2.0` y `max_tokens >= 1`; si no, `ChatError::InvalidSampling` (nuevo `ChatErrorKind::InvalidSampling`, `ErrorPayload` `"InvalidSampling"` / "Parámetros de muestreo no válidos"). `ChatRequest` gana `max_tokens` con `skip_serializing_if = "Option::is_none"`: sin sobrescritura el cuerpo es idéntico al de 009 (CA3 de 009 sigue valiendo). `chat_send` gana el argumento `sampling: SamplingOverride`; `prepare_send` lo valida **antes** de registrar la generación.
  - UI: `api.send(requestId, systemPrompt, messages, sampling, onEvent)` con `sampling = { temperature, max_tokens }`. Acciones `setTemperature(v)` (redondeo a un decimal y acotado a `[0, 2]`), `setMaxTokens(n | null)` y `resetSampling`.
  - Controles: `input type="range"` "Temperatura" (`min 0`, `max 2`, `step 0.1`) y "Máx. tokens" (`min 64`, `max 4160`, `step 64`; la última posición, 4160, significa "Sin límite" = `null`, con `aria-valuetext="Sin límite"`). Valor visible a la derecha en `span.sampling-value` (`--font-mono`): temperatura con un decimal ("0,7"); si no hay sobrescritura, la del perfil con " (perfil)" ("0,8 (perfil)") o "Perfil" si no hay servidor; máximo "1024" o "Sin límite". Sin sobrescritura de temperatura, el deslizador se sitúa en la del perfil o en 0,8 sin servidor. "Restablecer" (`button.link-button`) solo con alguna sobrescritura activa.
  - Valor por defecto del máximo: "Sin límite" (conserva el comportamiento de 009; la maqueta muestra 1024: Pregunta abierta 1).
- **D11 — CSS (`ui/src/lib/chat/chat.css`, nuevo, importado desde `Chat.svelte`).** Salen de `app.css` `.message-list`, `.message`, `.message-user`, `.message-text`, `.message-reasoning`, `.markdown`, `.markdown pre`, `.composer`, `.composer textarea` y `.system-prompt textarea`; se quedan `.badge`, `.error-message` y `.align-*` (genéricas). Sin hex, sin `outline`.
  - Altura: `main:has(> .chat) { overflow: hidden }`; `.chat { display: flex; gap: var(--space-6); height: 100%; min-height: 0 }`; `.chat-main { display: flex; flex: 1 1 24rem; flex-direction: column; min-width: 0; min-height: 0 }`; `.message-list { display: flex; flex: 1 1 auto; flex-direction: column; gap: var(--space-5); min-height: 0; overflow-y: auto }`; `.chat-inspector { display: flex; flex: 0 0 18.75rem; flex-direction: column; gap: var(--space-5); box-sizing: border-box; min-height: 0; overflow-y: auto; padding: var(--space-5); background: var(--color-surface); border-radius: var(--radius-md) }`.
  - Apilado: `@container content (max-width: 44.25rem)` (= 24 + 18,75 + 1,5 rem de `--space-6`), **al final** del fichero: `.chat { flex-direction: column; overflow-y: auto }`; `.chat-main, .chat-inspector { flex: 0 0 auto }`; `.chat-inspector { overflow: visible }`; `.message-list { height: 24rem }`. El inspector queda debajo del chat (Pregunta abierta 2). Con la ventana mínima (1024 px) el contenedor mide unos 46,9 rem: se ven las dos columnas. **T12 cambia esto:** `gap: 0`, `main` sin padding y punto de apilado en 42,75 rem.
  - Objetivos táctiles: `min-height: 44px` en `.chat-header button`, `.message-assistant button`; `.chat-send` 44 × 44 px.
  - Error de mensaje: `.message-error { background: color-mix(in srgb, var(--color-danger) 10%, var(--color-surface)); color: var(--color-danger); font-family: var(--font-mono) }` (≥ 4,5 de contraste, con test). Insignia: `.message-badge { color: var(--color-warning-text) }` sobre la mezcla del 15 % de `.badge` (contraste ≥ 4,5 con test).
  - Métricas: `.message-metrics { font-family: var(--font-mono); font-size: 0.75rem; color: var(--color-text-muted) }`.
  - Estados: `.chat-status-neutral` (`--color-text-muted`), `-busy` (`--color-warning-text`), `-success` (`--color-success-text`), `-error` (`--color-danger`).
  - Barra de contexto: `.context-bar` con `appearance: none` y los pseudoelementos `::-webkit-progress-bar` (`--color-border`) y `::-webkit-progress-value` (`--color-accent`; con `.context-bar-warn`, `--color-warning`).
  - Deslizadores: `accent-color: var(--color-accent)`.

## Criterios de aceptación

- **CA1 — Dos columnas.** Dada la vista Chat, cuando se monta, entonces `main > div.chat` contiene, en este orden, `section` "Conversación actual" y `aside` "Inspector"; el CSS de `chat.css` fuera del `@container` da a `.chat-main` `flex: 1 1 24rem` y a `.chat-inspector` `flex: 0 0 18.75rem`, y `main:has(> .chat)` tiene `overflow: hidden`. Lo verifican `vista_chat_dos_columnas` (T2) y `chat_sin_scroll_exterior` (T2).
- **CA2 — Apilado en ventanas estrechas.** Dado `chat.css`, cuando se lee su bloque `@container content`, entonces su `max-width` es 44,25 rem (24 + 18,75 + 1,5); **desde T12, 42,75 rem (24 + 18,75 + 0, porque `.chat` pasa a `gap: 0`)**, y apila `.chat` en columna con un solo scroll y la lista de mensajes con `height: 24rem`. Lo verifican `chat_punto_de_apilado` y `chat_apilado_un_solo_scroll` (T2).
- **CA3 — Cabecera y compositor.** Dado un servidor listo, cuando se abre Chat, entonces la cabecera tiene el `h1` "Chat" y el botón "Nueva conversación"; el compositor tiene un único botón con nombre accesible "Enviar" sin texto visible y con un SVG `aria-hidden`; durante la generación ese botón pasa a "Detener" (y no existe "Enviar"). Enter envía, Shift+Enter no, y un clic en Detener llama a `cancel(0)`, como en 009. Lo verifican los tests de T1 y los de 009 que siguen en `Chat.test.ts`.
- **CA4 — Estado del modelo e Iniciar en Ejecutar.** Dado el servidor en `Stopped`, `Starting`, `Ready`, `Stopping` o `Error`, cuando se abre Chat, entonces el inspector muestra la píldora `role="status"` con "Detenido", "Cargando", "Listo", "Parando" o "Error" y la clase de su tono. Con cualquier estado distinto de `Ready` aparece "Iniciar en Ejecutar", y un clic llama a `onNavigate("run")` exactamente una vez; con `Ready` no aparece. El texto "Inicia un modelo en Ejecutar para chatear" ya no existe. Lo verifican los tests de T2.
- **CA5 — Fichero del modelo.** Dado un servidor lanzado con `…/modelos/qwen2.5-7b-instruct-q4_k_m.gguf` y un perfil con `ctx_size 8192`, cuando se invoca `server_running`, entonces devuelve `{"model_file":"qwen2.5-7b-instruct-q4_k_m.gguf","ready":true,"ctx_size":8192,"temperature":0.8}`, y sin servidor, `null`. En la UI, al pasar a `Starting` o `Ready` el inspector muestra ese nombre; al pasar a `Stopped` muestra "Sin modelo en marcha" sin volver a llamar al comando; una respuesta tardía de una consulta anterior no pisa a la actual. Lo verifican los tests de T4 y T5.
- **CA6 — Prompt de sistema visible.** Dada la vista Chat, cuando se monta, entonces la textarea "Prompt de sistema" está en el inspector, visible y sin ningún `<details>` antecesor; lo que se escribe se envía como en 009 (`vista_chat_envia_el_prompt_de_sistema`). Lo verifican `prompt_de_sistema_siempre_visible` (T2) y el test de 009.
- **CA7 — Métricas por respuesta.** Dado un stream cuyo trozo final es `{"choices":[{"delta":{},"finish_reason":"stop"}],"timings":{"prompt_n":1000,"cache_n":200,"predicted_n":412,"predicted_ms":10842.4,"predicted_per_second":38.0}}`, cuando termina, entonces el canal recibe `Done { finish_reason: "stop", timings: { prompt_n: 1000, cache_n: 200, predicted_n: 412, predicted_ms: 10842 } }` y bajo la respuesta aparece exactamente "412 tok · 38 tok/s · 10,8 s". Si `timings` falta o es inválido, la respuesta termina igual (`Done` con `timings: null`) y no hay línea de métricas. Lo verifican los tests de T6 y T7.
- **CA8 — Límite de tokens visible.** Dado un `Done` con `finish_reason: "length"`, cuando se pinta el mensaje, entonces lleva la insignia "Límite de tokens"; con `"stop"`, no. Lo verifica `burbuja_limite_de_tokens` (T7).
- **CA9 — Uso de contexto.** Dado un servidor con `ctx_size 8192`, cuando llega el `Done` de CA7, entonces el inspector muestra "1284 / 8192 tokens", "16 %" y un `progress` "Contexto usado" con `value="1284"` y `max="8192"`. Tras "Nueva conversación" muestra "0 / 8192 tokens" y "0 %". Sin servidor muestra "Sin datos" y no hay barra. A partir del 80 % la barra lleva `context-bar-warn`. Lo verifican los tests de T8.
- **CA10 — Muestreo desde el inspector.** Dado un perfil con `temperature 0.3` y `top_p 0.8`:
  - sin tocar el inspector, el cuerpo POST contiene `"temperature":0.3` y `"top_p":0.8` y **no** contiene `max_tokens` (como en 009);
  - con la temperatura en 0,7 y "Máx. tokens" en 1024, el cuerpo contiene `"temperature":0.7`, `"top_p":0.8` y `"max_tokens":1024`, serializados así y no como `0.699999988…`;
  - una sobrescritura inválida por IPC (`temperature: 2.5` o `max_tokens: 0`) devuelve `ErrorPayload { code: "InvalidSampling" }` sin petición HTTP y sin ocupar el registro.

  Lo verifican los tests de T9 y T10.
- **CA11 — Reintentar.** Dada una conversación cuyo último asistente acabó en `error` o `interrupted`, cuando el usuario pulsa "Reintentar" con el servidor listo, entonces el turno fallido desaparece y se llama a `api.send` con el mismo texto de usuario y el mismo historial previo; el botón solo existe en el último mensaje fallido, no en "Detenido" ni en respuestas completas, y está deshabilitado con el servidor no listo. Lo verifican los tests de T3.
- **CA12 — CSP y tokens.** Dada la vista con mensajes (markdown con tabla alineada, razonamiento, error, métricas) y el inspector con datos, cuando se inspecciona el DOM, entonces ningún elemento tiene atributo `style`; `chat.css` no contiene hex ni `outline`. Lo verifican `vista_chat_sin_style` (T1), `inspector_sin_style` (T2, ampliado en T5, T8 y T10) y `sin_hex_fuera_de_root` (T1).
- **CA14 — Fidelidad a la maqueta «C · Chat + inspector».** Dado `chat.css` tras T12, cuando se leen sus reglas, entonces: `main:has(> .chat)` no tiene padding y `.chat` no tiene gap; el inspector es una columna a altura completa con `border-left` y fondo `color-mix` de `--color-surface` y `--color-bg`, sin `border-radius`, y con contraste ≥ 4,5 para `--color-text`, `--color-text-muted` y `--color-accent` sobre ese fondo; los títulos de sección van en mayúsculas por CSS (`text-transform`), a 0,75 rem, con `letter-spacing` y en `--color-text-muted`, y en el DOM siguen siendo "Modelo", "Contexto", "Prompt de sistema" y "Muestreo"; el estado del modelo no tiene fondo ni padding; el fichero del modelo va en bloque y en monoespaciada; los enlaces del inspector van subrayados; la barra de contexto mide 6 px con extremos de 999px de radio en la pista y el relleno; las dos textareas tienen fondo `--color-surface`, borde `--color-border-strong`, radio `--radius-md` y padding `--space-3`; los valores de muestreo van a 0,8125 rem en `--color-text-muted`; la cabecera y el compositor tienen separadores de 1 px en `--color-border` de lado a lado de la columna; la lista de mensajes tiene padding `--space-6`; y `chat_overflow_acotado` sigue con la misma lista cerrada. Además, a ojo, la vista se parece a la maqueta en el orden de comprobación de T11.7. Lo verifican los tests de T12 y T11.7.
- **CA13 — Sin regresiones de 009.** Dados los tests de `Chat.test.ts`, `state.test.ts`, `store.test.ts`, `api.test.ts` y los de `crates/core/src/chat` y `src-tauri/src/commands/chat.rs`, cuando se ejecuta el gate, entonces siguen en verde con solo las adaptaciones que lista cada tarea (aviso sustituido, `Done` con `timings`, `send` con `sampling`, `Sampling` con `max_tokens`, `RunningServer` con `model_file`).

## Tareas

### T1 — Columna de chat: cabecera, compositor de icono y estilos propios
- **Ficheros/módulos:** `ui/src/lib/chat/chat.css` (nuevo), `ui/src/views/Chat.svelte`, `ui/src/lib/chat/Composer.svelte`, `ui/src/lib/chat/MessageBubble.svelte` (solo clases), `ui/src/lib/chat/MessageBubble.test.ts` (nuevo), `ui/src/views/Chat.test.ts`, `ui/src/app.css` (salen las reglas del chat, D11), `ui/src/theme.test.ts`.
- **Depende de:** —
- **Cubre:** CA3, CA12, parte de CA1
- **Subtareas:**
  - [x] T1.1 `Chat.svelte`: `import "../lib/chat/chat.css"`; raíz `div.chat` > `section.chat-main aria-label="Conversación actual"` con `header.chat-header` (`h1` + "Nueva conversación" `button-secondary`), `MessageList`, el `<details>` del prompt y el aviso de 009 **todavía aquí** (los mueve T2), el `p role="alert"` y `Composer`.
  - [x] T1.2 `Composer.svelte` según D2 (sin `onNewConversation`; `label.visually-hidden`; botón de icono `chat-send`).
  - [x] T1.3 `MessageBubble.svelte`: clase `message-assistant`; insignias dentro de `div.message-status` con `message-badge`; clase `message-error` en el `p.error-message`. Sin cambios de lógica.
  - [x] T1.4 `chat.css` con las reglas de mensajes, compositor, cabecera, `.visually-hidden`, `.message-error`, `.message-badge`, `.message-metrics` y `main:has(> .chat)`, `.chat`, `.chat-main`, `.message-list` de D11; se quitan de `app.css` las reglas que pasan a `chat.css`.
  - [x] T1.5 `theme.test.ts` importa `./lib/chat/chat.css?raw` y lo añade a `sin_hex_fuera_de_root`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `vista_chat_raiz_y_cabecera` (`Chat.test.ts`) | Montar con `Ready` | `container.querySelector(".chat > section.chat-main > header.chat-header")` existe; su `h1` tiene el texto exacto "Chat" y contiene el botón "Nueva conversación" |
  | `vista_chat_boton_enviar_solo_icono` | `Ready`, sin generar | `getByRole("button", { name: "Enviar" })` tiene `textContent.trim() === ""`, un `svg[aria-hidden="true"]` y la clase `button-primary` |
  | `vista_chat_detener_solo_icono` | `Ready`, enviar "Hola" | Existe el botón "Detener" con clase `button-secondary` y `textContent.trim() === ""`; `queryByRole("button", { name: "Enviar" })` es `null` |
  | `vista_chat_mensaje_con_etiqueta_oculta` | `Ready` | `getByRole("textbox", { name: "Mensaje" })` tiene `placeholder` "Escribe un mensaje…"; el `label` tiene la clase `visually-hidden` |
  | `vista_chat_sin_style` | `Ready`; enviar; deltas con tabla alineada `\| :--- \| ---: \|`, `Reasoning "r"` y `Error{Interrupted}` | `container.querySelectorAll("[style]").length === 0` |
  | `burbuja_usuario_con_clases` (`MessageBubble.test.ts`) | `msg` usuario "Hola" | `article` con clases exactas `message message-user` y texto "Hola" |
  | `burbuja_asistente_con_clases` | `msg` asistente `complete` "a" | `article` con clases `message message-assistant` |
  | `burbuja_error_en_bloque_alerta` | asistente `error` con `error: "X"` | Un único `role="alert"`, `p` con clases `error-message message-error` y texto exacto "Error: X" |
  | `burbuja_insignia_interrumpido` | asistente `interrupted` "Par" | `span.badge.message-badge` con texto exacto "Interrumpido" dentro de `div.message-status` |
  | `chat_sin_scroll_exterior` (`theme.test.ts`) | `chat.css` fuera del `@container` | `main:has(> .chat)` contiene `overflow: hidden`; `.chat` contiene `display: flex`, `height: 100%`, `min-height: 0`; `.chat-main` contiene `flex: 1 1 24rem`, `min-width: 0`, `min-height: 0`; `.message-list` contiene `overflow-y: auto` y `min-height: 0` y no contiene `max-height` |
  | `chat_tactil` | `chat.css` | `.chat-header button` contiene `min-height: 44px`; `.chat-send` contiene `width: 44px` y `height: 44px` |
  | `contraste_error_de_mensaje` | porcentaje `N` leído de `color-mix(in srgb, var(--color-danger) N%, var(--color-surface))` en `.message-error` | `contrastRatio(--color-danger, mixSrgb(danger, surface, N)) >= 4.5` |
  | `contraste_insignia_de_mensaje` | `.message-badge` usa `var(--color-warning-text)`; porcentaje `P` leído de `.badge` en `app.css` | `contrastRatio(warning-text, mixSrgb(warning-text, surface, P)) >= 4.5` |
  | `app_css_sin_reglas_de_chat` | `app.css` | `ruleBody(appTopLevel, s) === ""` para `.message-list`, `.message`, `.composer`, `.markdown` y `.system-prompt textarea`; `.badge`, `.error-message` y `.align-left` siguen sin estar vacías |
  | `chat_css_sin_outline` | `chat.css?raw` | sin `/\boutline(-offset)?\s*:/` |

### T2 — Inspector: Modelo, Prompt de sistema y layout de dos columnas
- **Ficheros/módulos:** `ui/src/lib/chat/ChatInspector.svelte` (nuevo), `ui/src/lib/chat/ChatInspector.test.ts` (nuevo), `ui/src/views/Chat.svelte` (prop `onNavigate`, quita el `<details>` y el aviso), `ui/src/views/Chat.test.ts`, `ui/src/lib/chat/chat.css`, `ui/src/theme.test.ts`.
- **Depende de:** T1
- **Cubre:** CA1, CA2, CA4, CA6, CA12
- **Subtareas:**
  - [x] T2.1 `ChatInspector.svelte` con props `{ serverState: ServerState; systemPrompt: string; onSystemPromptInput: (text: string) => void; onGoRun: () => void }`: secciones Modelo (D4, sin fichero todavía: "Sin modelo en marcha" fijo hasta T5) y Prompt de sistema (D6).
  - [x] T2.2 `Chat.svelte`: `Props { store?: ChatStore; onNavigate?: (id: SectionId) => void }`; monta `ChatInspector` con `onGoRun={() => onNavigate?.("run")}`; elimina el `<details>` y el aviso de 009.
  - [x] T2.3 `chat.css`: `.chat-inspector`, `.inspector-title`, `.chat-status*`, `.chat-model-file` y el bloque `@container content (max-width: 44.25rem)` al final (D11).
  - [x] T2.4 Adaptar en `Chat.test.ts`: `vista_chat_deshabilitada_sin_servidor_listo` (en vez del aviso, comprueba el botón "Iniciar en Ejecutar") y `vista_chat_se_habilita_al_pasar_a_listo` (el botón desaparece). Se borra la constante `NOTICE`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `inspector_estado_del_servidor` (`ChatInspector.test.ts`, `it.each`) | `"Stopped"`, `{Starting}`, `{Ready}`, `"Stopping"`, `{Error}` | `getByRole("status")` con texto exacto "Detenido", "Cargando", "Listo", "Parando", "Error" y clase `chat-status-neutral`, `-busy`, `-success`, `-busy`, `-error` |
  | `inspector_iniciar_en_ejecutar_navega` | `"Stopped"`; clic en "Iniciar en Ejecutar" | `onGoRun` llamado 1 vez |
  | `inspector_iniciar_en_ejecutar_con_carga` | `{Starting}` | El botón "Iniciar en Ejecutar" existe |
  | `inspector_sin_iniciar_con_servidor_listo` | `{Ready}` | `queryByRole("button", { name: "Iniciar en Ejecutar" })` es `null` |
  | `inspector_sin_modelo_en_marcha` | `"Stopped"` | Texto exacto "Sin modelo en marcha" con clase `empty-state` |
  | `prompt_de_sistema_siempre_visible` | `systemPrompt "S"` | `getByLabelText("Prompt de sistema")` es una `textarea` con valor "S", `closest("details") === null` |
  | `prompt_de_sistema_notifica` | escribir "Sé breve" | `onSystemPromptInput` llamado con "Sé breve" |
  | `inspector_sin_style` | `{Ready}` | Ningún `[style]` |
  | `vista_chat_dos_columnas` (`Chat.test.ts`) | `Ready` | Hijos directos de `.chat`: `section` "Conversación actual" y `aside` "Inspector", en ese orden |
  | `vista_chat_iniciar_en_ejecutar_navega` | `render(Chat, { store, onNavigate })` con `Stopped`; clic | `onNavigate` llamado con `"run"` 1 vez |
  | `vista_chat_sin_aviso_antiguo` | `Stopped` | `queryByText("Inicia un modelo en Ejecutar para chatear")` es `null` |
  | `chat_punto_de_apilado` (`theme.test.ts`) | `containerBlock(chatCss)` | `maxWidthRem` = `flexBasisRem(.chat-main)` (24) + `flexBasisRem(.chat-inspector)` (18,75) + `--space-6` / 16 (1,5) = 44,25 |
  | `chat_apilado_un_solo_scroll` | contenido del `@container` | `.chat` con `flex-direction: column` y `overflow-y: auto`; `.chat-main, .chat-inspector` con `flex: 0 0 auto`; `.chat-inspector` con `overflow: visible`; `.message-list` con `height: 24rem` |
  | `chat_overflow_acotado` | selectores de `chat.css` fuera del `@container` que declaran `overflow*` | exactamente `[".chat-inspector", ".message-list", ".markdown pre", "main:has(> .chat)"]` (ordenados) |
  | `chat_reglas_clave_no_se_pisan` | `chat.css` fuera del `@container` | `.chat`, `.chat-main`, `.chat-inspector` y `.message-list` aparecen como selector exactamente una vez; nada después del `@container` los menciona |
  | `chat_no_toca_el_sidebar` | `chat.css` | no contiene los selectores `nav`, `.shell` ni `main {` |
  | `tonos_de_estado_del_chat` | `.chat-status-neutral/-busy/-success/-error` | `color: var(--color-text-muted)`, `var(--color-warning-text)`, `var(--color-success-text)`, `var(--color-danger)` |

### T3 — Reintentar una respuesta fallida
- **Ficheros/módulos:** `ui/src/lib/chat/state.ts`, `ui/src/lib/chat/state.test.ts`, `ui/src/lib/chat/store.svelte.ts`, `ui/src/lib/chat/store.test.ts`, `ui/src/lib/chat/MessageList.svelte`, `ui/src/lib/chat/MessageBubble.svelte`, `ui/src/lib/chat/MessageBubble.test.ts`, `ui/src/views/Chat.svelte`, `ui/src/views/Chat.test.ts`, `ui/src/lib/chat/chat.css` (botón táctil).
- **Depende de:** T1
- **Cubre:** CA11
- **Subtareas:**
  - [x] T3.1 Acción `{ type: "retry" }` en el reducer (D7).
  - [x] T3.2 `ChatStore.retry()`; se extrae `startRequest()` del final de `send` (mismo comportamiento) y lo usan los dos.
  - [x] T3.3 `MessageList` recibe `canRetry: boolean` y `onRetry: () => void` y pasa `onRetry` solo al último mensaje; `MessageBubble` recibe `onRetry?: () => void` y `retryDisabled: boolean` y pinta "Reintentar" (`button-secondary`) solo si `onRetry` existe y el estado es `error` o `interrupted`. `Chat.svelte` pasa `canRetry = ready` y `onRetry = () => store.retry()`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `reducer_reintentar_reenvia_el_ultimo_usuario` (`state.test.ts`) | `send("Hola")` + `Error{Connect}` sin deltas; `retry` | 2 mensajes: `user "Hola"` y asistente `streaming` con `content ""`; `activeRequestId 1`, `nextRequestId 2`; `toRequestMessages` = `[{role:"user",content:"Hola"}]` |
  | `reducer_reintentar_interrumpido_descarta_el_parcial` | Turno 1 completo (`"a"`/`"b"`), turno 2 `"c"` interrumpido con `"Par"`; `retry` | 4 mensajes; el último asistente con `content ""`; `toRequestMessages` = `[user "a", assistant "b", user "c"]` |
  | `reducer_reintentar_ignorado_si_genera` | `generating`; `retry` | Mismo objeto de estado (`toBe`) |
  | `reducer_reintentar_ignorado_sin_fallo` (`it.each`) | Último asistente `complete` / `stopped`; `retry` | Mismo objeto de estado |
  | `reducer_reintentar_sin_mensajes` | Estado inicial; `retry` | Mismo objeto de estado |
  | `store_chat_reintentar_envia_de_nuevo` (`store.test.ts`) | `setSystemPrompt("S")`, `send("Hola")`, `Error{Connect}`; `retry()` | `api.send` llamado 2 veces; la segunda con `(1, "S", [{role:"user",content:"Hola"}], expect.any(Function))` |
  | `store_chat_reintentar_sin_fallo_no_envia` | `send`, `Done`; `retry()` | `api.send` llamado 1 vez |
  | `burbuja_reintentar_en_error` (`MessageBubble.test.ts`) | asistente `error`, `onRetry`, `retryDisabled false`; clic | `onRetry` llamado 1 vez |
  | `burbuja_reintentar_deshabilitado` | igual con `retryDisabled true` | Botón "Reintentar" `disabled` |
  | `burbuja_sin_reintentar_si_detenido` (`it.each`) | `stopped`, `complete` con `onRetry` | Sin botón "Reintentar" |
  | `vista_chat_reintentar_tras_error` (`Chat.test.ts`) | `Ready`; enviar "Hola"; `Error{Server,"X"}`; clic en "Reintentar" | `send` llamado 2 veces; `queryByText("Error: X")` es `null`; existe el botón "Detener" |
  | `vista_chat_reintentar_solo_en_el_ultimo` | Turno 1 con `Error`; turno 2 enviado y `Done` con "ok" | `queryAllByRole("button", { name: "Reintentar" }).length === 0`; con un turno 3 fallido, `=== 1` |
  | `vista_chat_reintentar_deshabilitado_sin_servidor` | `Ready`; turno con `Error`; `emit("server://status", "Stopped")` | El botón "Reintentar" está `disabled` |

### T4 — Backend: fichero del modelo y `server_running`
- **Ficheros/módulos:** `crates/core/src/server/supervisor.rs` (`Run`, `RunningServer`, `start`, `running`, tests), `src-tauri/src/commands/server.rs` (`RunningServerDto`, `server_running`, tests), `src-tauri/src/commands/chat.rs` (solo el helper de test `running(…)` con `model_file`), `src-tauri/src/lib.rs` (registro y test).
- **Depende de:** —
- **Cubre:** CA5 (backend)
- **Subtareas:**
  - [x] T4.1 `model_file_name(path: &Path) -> String` (privada en `supervisor.rs`): `file_name()` con `to_string_lossy`, cadena vacía si no hay.
  - [x] T4.2 `Run` guarda `model_file`; `RunningServer` gana `pub model_file: String`; `running()` lo copia.
  - [x] T4.3 `RunningServerDto { model_file, ready, ctx_size, temperature }` (`Serialize`), `impl From<RunningServer>` y comando `server_running(state) -> Result<Option<RunningServerDto>, ErrorPayload>` que delega en `state.running()`. Registro en `generate_handler!`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `nombre_de_fichero_del_modelo` (`supervisor.rs`) | `Path::new("modelos").join("qwen.gguf")`; `Path::new("")` | `"qwen.gguf"`; `""` |
  | `running_expone_el_fichero_del_modelo` | `start(&binary(), &Path::new("modelos").join("qwen.gguf"), profile())` y estado listo | `running().await.unwrap().model_file == "qwen.gguf"` |
  | `running_expone_puerto_y_perfil` (existente) | — | Sigue en verde sin cambios de aserto |
  | `json_running_server_para_la_ui` (`server.rs`) | DTO `{ "qwen.gguf", true, 8192, 0.8 }` | `serde_json::to_value` == `json!({"model_file":"qwen.gguf","ready":true,"ctx_size":8192,"temperature":0.8})`, y el texto serializado contiene `"temperature":0.8` |
  | `dto_desde_running_server` | `RunningServer { port: 8080, ready: false, profile: { ctx_size: 4096, temperature: 0.3, .. }, model_file: "a.gguf" }` | DTO `{ "a.gguf", false, 4096, 0.3 }` |
  | `server_running_sin_servidor_es_none` | `server_state_in(tempdir)` | `block_on(state.running())` mapeado al DTO es `None` |
  | `ipc_comandos_de_servidor_y_perfil_registrados` (`lib.rs`, ampliado) | Se añade `"server_running"` a la lista | Ninguno responde `Command … not found` |

### T5 — Inspector: fichero del modelo en marcha
- **Ficheros/módulos:** `ui/src/lib/server/types.ts` (`RunningServerInfo`), `ui/src/lib/server/api.ts` (`serverRunning`), `ui/src/lib/server/api.test.ts`, `ui/src/lib/chat/running-model.svelte.ts` (nuevo), `ui/src/lib/chat/running-model.test.ts` (nuevo), `ui/src/lib/chat/ChatInspector.svelte` (prop `model: RunningServerInfo | null`), `ui/src/lib/chat/ChatInspector.test.ts`, `ui/src/views/Chat.svelte`, `ui/src/views/Chat.test.ts` (rutas `server_running` en `mountChat`).
- **Depende de:** T2, T4
- **Cubre:** CA5 (UI)
- **Subtareas:**
  - [x] T5.1 `RunningServerInfo { model_file: string; ready: boolean; ctx_size: number; temperature: number }`, con la cabecera de `types.ts` actualizada para citar `json_running_server_para_la_ui`. `serverRunning(): Promise<RunningServerInfo | null>`.
  - [x] T5.2 `RunningModel` según D5, con `fetch` inyectable (por defecto `serverRunning`).
  - [x] T5.3 `Chat.svelte`: `const runningModel = new RunningModel()` y `$effect(() => runningModel.sync(server.state))`; pasa `model={runningModel.info}` al inspector, que pinta `span.chat-model-file` o "Sin modelo en marcha".
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `api_server_running_invoca_el_comando` (`server/api.test.ts`) | `mockTauri({ server_running: () => INFO })` | 1 llamada a `server_running` sin argumentos; resuelve con `INFO` (`toEqual`) |
  | `running_model_pide_info_en_listo` (`running-model.test.ts`) | `sync({Ready:{port:8080}})` con `fetch` que resuelve `INFO` | `fetch` llamado 1 vez; `info` `toEqual` `INFO` |
  | `running_model_pide_info_en_carga` | `sync({Starting:{port:8080}})` | `fetch` llamado 1 vez |
  | `running_model_vacia_al_parar` (`it.each`) | `info` cargada; `sync("Stopped")`, `sync("Stopping")`, `sync({Error…})` | `info === null`; `fetch` no se vuelve a llamar |
  | `running_model_respuesta_tardia_no_pisa` | `sync(Ready)` con promesa A pendiente; `sync("Stopped")`; se resuelve A | `info === null` |
  | `running_model_ultima_consulta_gana` | `sync(Starting)` (A pendiente), `sync(Ready)` (B resuelve `INFO_B`), luego A resuelve `INFO_A` | `info` `toEqual` `INFO_B` |
  | `running_model_rechazo_deja_null` | `fetch` rechaza | `info === null`; sin rechazo no capturado |
  | `inspector_muestra_el_fichero_del_modelo` (`ChatInspector.test.ts`) | `model = { model_file: "qwen2.5-7b-instruct-q4_k_m.gguf", … }` | `span.chat-model-file` con ese texto exacto; sin "Sin modelo en marcha" |
  | `vista_chat_modelo_sigue_al_estado` (`Chat.test.ts`) | `Stopped` con `server_running → INFO`; `emit` `Ready` | Aparece el nombre del fichero; tras `emit` `Stopped`, "Sin modelo en marcha"; `server_running` llamado 1 vez en total |

### T6 — Backend: `timings` en el `Done`
- **Ficheros/módulos:** `crates/core/src/chat/types.rs` (`Timings`, `ChatEvent::Done`), `crates/core/src/chat/protocol.rs` (`StreamItem::Timings`, `parse_timings`), `crates/core/src/chat/client.rs` (`StreamOutcome::Completed { finish_reason, timings }`), `crates/core/src/chat/mod.rs` (reexport), `src-tauri/src/commands/chat.rs` (`to_terminal_event`).
- **Depende de:** —
- **Cubre:** CA7 (backend)
- **Subtareas:**
  - [x] T6.1 `Timings { prompt_n: u32, cache_n: u32, predicted_n: u32, predicted_ms: u64 }` (`Serialize`, `Eq`); `ChatEvent::Done { finish_reason, timings: Option<Timings> }`.
  - [x] T6.2 `Chunk` lee `timings: Option<serde_json::Value>`; `parse_timings(&Value) -> Option<Timings>` según D8; `decode_data` añade `StreamItem::Timings` **después** de los ítems del `choice`, también con `choices` vacío.
  - [x] T6.3 `consume` guarda el último `Timings` y lo devuelve en `Completed`, tanto con `[DONE]` como con EOF tras `finish_reason`. `to_terminal_event` lo reenvía en `Done`.
  - [x] T6.4 Adaptar los asertos existentes de `Completed { finish_reason }` en `client.rs` y `chat.rs` a `timings: None`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `decodifica_timings_del_trozo_final` (`protocol.rs`) | El trozo final de CA7 (con `prompt_ms` y `predicted_per_second` además) | `[Finish(Some("stop")), Timings{1000, 200, 412, 10842}]` |
  | `decodifica_timings_en_trozo_sin_choices` | `{"choices":[],"usage":{"completion_tokens":412},"timings":{"prompt_n":1,"predicted_n":2,"predicted_ms":3.6}}` | `[Timings{1, 0, 2, 4}]` (sin `Ignore`) |
  | `timings_sin_cache_n_usa_cero` | `timings` sin `cache_n` | `cache_n == 0` |
  | `timings_invalidos_se_ignoran` (`it`-tabla) | `"timings":{}`; `predicted_n: -1`; `predicted_n: "412"`; `predicted_ms: -5`; `prompt_n: 4294967296` | Solo `[Finish(Some("stop"))]`, sin `Err` |
  | `decodifica_finish_reason_con_timings` (existente, `"timings":{}`) | — | Sigue dando `[Finish(Some("stop"))]` |
  | `stream_entrega_timings_en_completed` (`client.rs`) | Referencia con el trozo final de CA7 | Sink `[Delta "Ho", Delta "la"]`; `Ok(Completed{ Some("stop"), Some(Timings{1000,200,412,10842}) })` |
  | `stream_timings_en_trozo_aparte` | `"Ho"`, `finish stop`, trozo `choices: []` con `timings`, `[DONE]` | `Completed` con esos `timings` |
  | `eof_tras_finish_reason_conserva_timings` | `"Ho"`, `finish stop` con `timings`, cierre sin `[DONE]` | `Completed` con `timings` |
  | `json_chat_event_para_la_ui` (actualizado, `types.rs`) | `Done` con y sin `timings` | `{"type":"Done","finish_reason":"stop","timings":{"prompt_n":1000,"cache_n":200,"predicted_n":412,"predicted_ms":10842}}` y `{"type":"Done","finish_reason":"stop","timings":null}`; las otras 4 variantes sin cambios |
  | `evento_terminal_por_resultado` (actualizado, `chat.rs`) | `Ok(Completed{Some("stop"), Some(t)})` | `Done{Some("stop"), Some(t)}` |

### T7 — UI: métricas por mensaje y «Límite de tokens»
- **Ficheros/módulos:** `ui/src/lib/chat/types.ts` (`Timings`, `Done` con `timings`), `ui/src/lib/chat/state.ts` (`Msg.timings`, `Msg.finishReason`), `ui/src/lib/chat/state.test.ts`, `ui/src/lib/chat/format.ts` (nuevo), `ui/src/lib/chat/format.test.ts` (nuevo), `ui/src/lib/chat/MessageBubble.svelte`, `ui/src/lib/chat/MessageBubble.test.ts`, `ui/src/views/Chat.test.ts`; adaptar los literales `{ type: "Done", finish_reason }` de `store.test.ts`, `batcher.test.ts`, `api.test.ts` y `Chat.test.ts` añadiendo `timings: null`.
- **Depende de:** T1, T6
- **Cubre:** CA7 (UI), CA8
- **Subtareas:**
  - [x] T7.1 Tipos TS y cabecera de `types.ts` (sigue citando `json_chat_event_para_la_ui`).
  - [x] T7.2 Reducer: `send` crea el asistente con `timings: null` y `finishReason: null`; `Done` los rellena.
  - [x] T7.3 `formatMetrics(timings: Timings): string` (D8).
  - [x] T7.4 `MessageBubble`: `p.message-metrics` solo con `state === "complete"` y `timings !== null`; insignia "Límite de tokens" con `complete` y `finishReason === "length"`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `formato_metricas_completo` (`format.test.ts`) | `{prompt_n: 1000, cache_n: 200, predicted_n: 412, predicted_ms: 10842}` | `"412 tok · 38 tok/s · 10,8 s"` |
  | `formato_metricas_velocidad_baja` | `{…, predicted_n: 12, predicted_ms: 5000}` | `"12 tok · 2,4 tok/s · 5,0 s"` |
  | `formato_metricas_sin_duracion` | `{…, predicted_n: 412, predicted_ms: 0}` | `"412 tok"` |
  | `formato_metricas_miles` | `{…, predicted_n: 12345, predicted_ms: 100000}` | `"12.345 tok · 123 tok/s · 100,0 s"` |
  | `reducer_done_guarda_timings_y_motivo` (`state.test.ts`) | `send`, `Done{"length", T}` | Asistente `complete`, `timings` `toEqual` `T`, `finishReason "length"` |
  | `reducer_done_sin_timings` | `Done{"stop", null}` | `timings === null` |
  | `burbuja_muestra_metricas` (`MessageBubble.test.ts`) | `complete` con `T` de CA7 | `p.message-metrics` con texto exacto "412 tok · 38 tok/s · 10,8 s" |
  | `burbuja_sin_metricas` (`it.each`) | `complete` con `timings null`; `streaming`, `stopped`, `interrupted` con `T` | Sin `.message-metrics` |
  | `burbuja_limite_de_tokens` | `complete` con `finishReason "length"`; con `"stop"` | Insignia "Límite de tokens" presente; ausente |
  | `vista_chat_muestra_metricas_al_terminar` (`Chat.test.ts`) | `Ready`; enviar; `Delta "a"`; `Done{"stop", T}`; `runFrames` | Texto "412 tok · 38 tok/s · 10,8 s" visible |

### T8 — UI: uso de contexto en el inspector
- **Ficheros/módulos:** `ui/src/lib/chat/state.ts` (`contextUsed`), `ui/src/lib/chat/state.test.ts`, `ui/src/lib/chat/format.ts` (`contextView`), `ui/src/lib/chat/format.test.ts`, `ui/src/lib/chat/ChatInspector.svelte` (sección Contexto; prop `contextUsed: number | null`), `ui/src/lib/chat/ChatInspector.test.ts`, `ui/src/views/Chat.svelte`, `ui/src/views/Chat.test.ts`, `ui/src/lib/chat/chat.css`, `ui/src/theme.test.ts`.
- **Depende de:** T5, T7
- **Cubre:** CA9
- **Subtareas:**
  - [x] T8.1 `contextUsed` en `ChatState` e `initialState` (`null`), actualizado en `Done` y reiniciado en `newConversation` (D9).
  - [x] T8.2 `contextView(used, ctxSize)` (D9).
  - [x] T8.3 Sección Contexto entre Modelo y Prompt: `div.context-row` (texto a la izquierda, `percentLabel` a la derecha en `--color-text-muted`) y el `progress`; `ctxSize = model?.ctx_size ?? null`.
  - [x] T8.4 CSS de `.context-bar` y `.context-bar-warn` (D11).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `reducer_done_actualiza_contexto_usado` | `Done` con `T` de CA7 | `contextUsed 1284` |
  | `reducer_done_sin_timings_conserva_contexto` | `contextUsed 1284`; nuevo turno con `Done{…, null}` | `contextUsed 1284` |
  | `reducer_nueva_conversacion_reinicia_contexto` | `contextUsed 1284`; `newConversation` | `contextUsed null` |
  | `contexto_sin_modelo` (`format.test.ts`) | `(1284, null)` | `{ text: "Sin datos", percent: null }` |
  | `contexto_formato` | `(1284, 8192)` | `{ text: "1284 / 8192 tokens", percent: 16, percentLabel: "16 %", value: 1284, max: 8192, warn: false }` |
  | `contexto_sin_uso` | `(null, 8192)` | `text "0 / 8192 tokens"`, `percentLabel "0 %"`, `value 0` |
  | `contexto_aviso_desde_80` | `(6512, 8192)`; `(6513, 8192)` | `percent 79, warn false`; `percent 80, warn true` |
  | `contexto_satura_en_100` | `(9000, 8192)` | `text "9000 / 8192 tokens"`, `percentLabel "100 %"`, `value 8192`, `warn true` |
  | `contexto_miles` | `(12345, 131072)` | `text "12.345 / 131.072 tokens"`, `percentLabel "9 %"` |
  | `inspector_contexto_con_barra` (`ChatInspector.test.ts`) | `model.ctx_size 8192`, `contextUsed 1284` | Textos "1284 / 8192 tokens" y "16 %"; `getByRole("progressbar", { name: "Contexto usado" })` con atributos `value="1284"` y `max="8192"` y sin clase `context-bar-warn` |
  | `inspector_contexto_aviso` | `contextUsed 7000` | El `progress` tiene la clase `context-bar-warn` |
  | `inspector_contexto_sin_modelo` | `model null` | Texto "Sin datos"; `queryByRole("progressbar")` es `null` |
  | `vista_chat_contexto_tras_respuesta_y_nueva_conversacion` (`Chat.test.ts`) | `Ready` con `server_running → {ctx_size: 8192…}`; enviar; `Done{"stop", T}`; luego "Nueva conversación" | Primero "1284 / 8192 tokens"; después "0 / 8192 tokens" |
  | `barra_de_contexto_con_tokens` (`theme.test.ts`) | `chat.css` | `.context-bar::-webkit-progress-value` contiene `var(--color-accent)`; `.context-bar-warn::-webkit-progress-value` contiene `var(--color-warning)`; `.context-bar` contiene `appearance: none` |

### T9 — Backend: temperatura y máximo de tokens desde el chat
- **Ficheros/módulos:** `crates/core/src/chat/types.rs` (`Sampling.max_tokens`, `SamplingOverride`, `with_override`, `ChatErrorKind::InvalidSampling`), `crates/core/src/chat/error.rs` (`ChatError::InvalidSampling`, `kind()`), `crates/core/src/chat/protocol.rs` (`ChatRequest.max_tokens`, `validate_override`), `crates/core/src/chat/mod.rs`, `src-tauri/src/commands/chat.rs` (`chat_send` con `sampling`, `prepare_send`, `ErrorPayload`), `ui/src/lib/chat/types.ts` (solo `ChatErrorKind` + `"InvalidSampling"`, para no romper el espejo).
- **Depende de:** —
- **Cubre:** CA10 (backend)
- **Subtareas:**
  - [x] T9.1 Tipos y validación (D10). `Sampling` sigue siendo `Copy`.
  - [x] T9.2 `build_request` usa `sampling.max_tokens`.
  - [x] T9.3 `prepare_send(server, registry, request_id, system_prompt, messages, sampling: &SamplingOverride)`: orden `ready` → `validate_override` → `registry.start` → `Sampling::from(&profile).with_override(sampling)`. `chat_send` gana el argumento `sampling: SamplingOverride`.
  - [x] T9.4 Adaptar `envio_usa_el_muestreo_del_perfil` y `muestreo_desde_el_perfil` a `max_tokens: None`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `cuerpo_incluye_max_tokens_si_hay` (`protocol.rs`) | `Sampling { 0.7, 0.8, Some(1024) }` | JSON == `{"messages":[…],"stream":true,"temperature":0.7,"top_p":0.8,"max_tokens":1024}`; el texto contiene `"temperature":0.7` |
  | `cuerpo_incluye_muestreo_del_perfil` (existente) | `max_tokens: None` | Mismo JSON que en 009, sin clave `max_tokens` |
  | `temperatura_de_la_ui_sin_ruido` | `serde_json::from_str::<SamplingOverride>(r#"{"temperature":0.7,"max_tokens":1024}"#)` aplicado a un perfil y serializado | El texto contiene `"temperature":0.7` y no `0.699` |
  | `sobrescritura_vacia_desde_la_ui` (`types.rs`) | `{}` y `{"temperature":null,"max_tokens":null}` | `SamplingOverride { None, None }` |
  | `muestreo_con_sobrescritura` | Perfil `{0.3, 0.8}` + `{Some(0.7), Some(512)}` | `Sampling { 0.7, 0.8, Some(512) }` |
  | `muestreo_sin_sobrescritura_es_el_del_perfil` | Perfil `{0.3, 0.8}` + `{None, None}` | `Sampling { 0.3, 0.8, None }` |
  | `sobrescritura_valida` (`it`-tabla) | `temperature 0.0`, `2.0`; `max_tokens 1` | `Ok(())` |
  | `sobrescritura_invalida` (`it`-tabla) | `temperature -0.1`, `2.1`, `f32::NAN`, `f32::INFINITY`; `max_tokens 0` | `Err(ChatError::InvalidSampling)` |
  | `envio_rechazado_con_muestreo_invalido` (`chat.rs`) | servidor listo, `{Some(2.5), None}` | `Err(InvalidSampling)`; `registry.start(9)` da `Ok` |
  | `envio_sin_servidor_prevalece_sobre_muestreo_invalido` | `server None`, `{Some(2.5), None}` | `Err(NotReady)` |
  | `envio_usa_la_sobrescritura_de_la_ui` | perfil `{0.3, 0.8}`, `{Some(0.7), Some(1024)}` | `prepared.sampling == Sampling { 0.7, 0.8, Some(1024) }` |
  | `json_chat_error_kind_para_la_ui` (actualizado) | 8 variantes | Añade `"InvalidSampling"` |
  | `error_payload_chat_codigos` (actualizado) | `ChatError::InvalidSampling` | `code "InvalidSampling"`, mensaje "Parámetros de muestreo no válidos" |

### T10 — UI: sección Muestreo del inspector
- **Ficheros/módulos:** `ui/src/lib/chat/state.ts` (`temperature`, `maxTokens`, acciones), `ui/src/lib/chat/state.test.ts`, `ui/src/lib/chat/store.svelte.ts` (`setTemperature`, `setMaxTokens`, `resetSampling`; `send`/`retry` pasan `sampling`), `ui/src/lib/chat/store.test.ts`, `ui/src/lib/chat/api.ts` (`send` con `sampling`), `ui/src/lib/chat/api.test.ts`, `ui/src/lib/chat/types.ts` (`SamplingOverride`), `ui/src/lib/chat/format.ts` (etiquetas y conversión del deslizador), `ui/src/lib/chat/format.test.ts`, `ui/src/lib/chat/ChatInspector.svelte`, `ui/src/lib/chat/ChatInspector.test.ts`, `ui/src/views/Chat.svelte`, `ui/src/views/Chat.test.ts` (fake de `send` con 5 argumentos), `ui/src/lib/chat/chat.css`.
- **Depende de:** T5, T9
- **Cubre:** CA10 (UI)
- **Subtareas:**
  - [x] T10.1 Estado y acciones (D10); `newConversation` conserva `temperature` y `maxTokens`.
  - [x] T10.2 `api.send(requestId, systemPrompt, messages, sampling, onEvent)` → `invoke("chat_send", { requestId, systemPrompt, messages, sampling, onEvent })`, con `sampling = { temperature, max_tokens }`.
  - [x] T10.3 `format.ts`: `MAX_TOKENS_UNLIMITED = 4160`, `maxTokensFromSlider(v)`, `sliderFromMaxTokens(n)`, `maxTokensLabel(n)`, `temperatureLabel(override, profile)`.
  - [x] T10.4 Sección Muestreo con los dos `input type="range"` (cada uno dentro de su `label`, valor en `span.sampling-value`) y "Restablecer".
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `reducer_temperatura_redondea` (`state.test.ts`) | `setTemperature(0.7000000001)` | `temperature 0.7` |
  | `reducer_temperatura_acotada` (`it.each`) | `2.5`; `-1` | `2`; `0` |
  | `reducer_max_tokens` | `setMaxTokens(1024)`; luego `setMaxTokens(null)` | `1024`; `null` |
  | `reducer_restablecer_muestreo` | Ambos definidos; `resetSampling` | Ambos `null` |
  | `reducer_nueva_conversacion_conserva_muestreo` | `0.7`, `1024`; `newConversation` | Siguen `0.7` y `1024` |
  | `deslizador_max_tokens` (`format.test.ts`) | `maxTokensFromSlider(4160)`, `(1024)`; `sliderFromMaxTokens(null)`, `(1024)` | `null`, `1024`; `4160`, `1024` |
  | `etiqueta_max_tokens` | `null`; `1024` | `"Sin límite"`; `"1024"` |
  | `etiqueta_temperatura` | `(0.7, 0.8)`; `(null, 0.8)`; `(null, null)` | `"0,7"`; `"0,8 (perfil)"`; `"Perfil"` |
  | `api_envio_invoca_chat_send_con_argumentos` (actualizado, `api.test.ts`) | `send(0, "S", msgs, {temperature: 0.7, max_tokens: null}, onEvent)` | `invoke("chat_send", { requestId: 0, systemPrompt: "S", messages: msgs, sampling: { temperature: 0.7, max_tokens: null }, onEvent: canal })` |
  | `store_chat_envia_muestreo_sin_tocar` (`store.test.ts`) | `send("Hola")` | 4.º argumento de `api.send` `toEqual` `{ temperature: null, max_tokens: null }` |
  | `store_chat_envia_el_muestreo` | `setTemperature(0.7)`, `setMaxTokens(1024)`, `send("Hola")` | 4.º argumento `{ temperature: 0.7, max_tokens: 1024 }` |
  | `store_chat_reintentar_usa_el_muestreo_actual` | Fallo; `setTemperature(0.2)`; `retry()` | 2.ª llamada con `{ temperature: 0.2, max_tokens: null }` |
  | `inspector_deslizadores` (`ChatInspector.test.ts`) | Sin sobrescrituras, `model.temperature 0.8` | Slider "Temperatura" con `min 0`, `max 2`, `step 0.1`, `value "0.8"` y texto "0,8 (perfil)"; slider "Máx. tokens" con `min 64`, `max 4160`, `step 64`, `value "4160"`, `aria-valuetext "Sin límite"` y texto "Sin límite" |
  | `inspector_mover_deslizadores` | `fireEvent.input` temperatura a `"0.7"` y máximo a `"1024"` | `onTemperature(0.7)` y `onMaxTokens(1024)` llamados 1 vez cada uno |
  | `inspector_max_tokens_al_final_es_sin_limite` | máximo a `"4160"` | `onMaxTokens(null)` |
  | `inspector_restablecer_solo_con_sobrescritura` | Sin sobrescrituras; con `temperature 0.7` y clic | Sin botón "Restablecer"; con botón, `onResetSampling` llamado 1 vez |
  | `vista_chat_envia_el_muestreo_del_inspector` (`Chat.test.ts`) | `Ready`; mover temperatura a 0,7 y máximo a 1024; enviar "Hola" | `send` llamado con `(0, "", [{role:"user",content:"Hola"}], {temperature: 0.7, max_tokens: 1024}, expect.any(Function))` |
  | `deslizadores_con_acento` (`theme.test.ts`) | `chat.css` | La regla de `.chat-inspector input[type="range"]` contiene `accent-color: var(--color-accent)` |

### T12 — Ajuste visual a la maqueta «C · Chat + inspector»
> Añadida el 2026-12-05 tras ver la app en marcha: el usuario pide la misma UI que la maqueta (`C · Chat + inspector@2x.png`, a 2x; las medidas de abajo están ya divididas entre 2). Solo CSS y dos retoques de marcado; **sin cambios de lógica**. Se mantienen las decisiones de las preguntas abiertas 1 ("Sin límite") y 4 ("Detenido" en gris) aunque la maqueta muestre 1024 y ámbar (Pregunta abierta 8). Los botones siguen con 44 px de alto aunque en la maqueta midan unos 36 px (objetivo táctil, `chat_tactil`).

- **Ficheros/módulos:** `ui/src/lib/chat/chat.css`, `ui/src/views/Chat.svelte` (clase de la alerta de arranque), `ui/src/views/Chat.test.ts`, `ui/src/lib/chat/ChatInspector.test.ts`, `ui/src/theme.test.ts`. `ChatInspector.svelte`, `Composer.svelte` y `MessageBubble.svelte` **no** cambian de marcado. `app.css` no cambia (ni `:root`: no hace falta ningún token nuevo; el fondo del inspector es una mezcla de tokens existentes).
- **Depende de:** T1–T10
- **Cubre:** CA14; mantiene CA1, CA2 (con el nuevo punto de apilado), CA12
- **Decisión de layout (sustituye en parte a D11):** la vista Chat deja de tener el padding de `main` para que el inspector llegue a los bordes superior, inferior y derecho, y los separadores de cabecera y compositor crucen la columna entera. Cada zona de `.chat-main` lleva su propio padding. `.chat` pasa a `gap: 0` (el inspector se separa con su `border-left`), así que el punto de apilado baja de 44,25 rem a **42,75 rem** (24 + 18,75 + 0). Como `main` ya no tiene padding, el contenedor `content` mide 3 rem más que antes: con la ventana mínima (1024 px) siguen viéndose las dos columnas.
- **Subtareas:**
  - [x] T12.1 **Layout y alerta.**
    - `main:has(> .chat) { overflow: hidden; padding: 0 }`.
    - `.chat { gap: 0 }`, en lugar de `var(--space-6)`.
    - `.chat-main { gap: 0 }`, en lugar de `var(--space-4)`.
    - `@container content (max-width: 42.75rem)`, en lugar de `44.25rem`.
    - En `Chat.svelte`, el `p role="alert"` del fallo de `server.start()` pasa a `class="error-text chat-alert"`, con `.chat-alert { padding: var(--space-2) var(--space-6) }`.
  - [x] T12.2 **Cabecera.**
    - `.chat-header`: se añaden `padding: var(--space-3) var(--space-6)` y `border-bottom: 1px solid var(--color-border)`.
    - `.chat-header h1 { margin: 0; font-size: 1.125rem; font-weight: 600 }`.
  - [x] T12.3 **Lista y burbujas.**
    - `.message-list`: se añade `padding: var(--space-6)`; `gap: var(--space-5)` se mantiene.
    - `.message { padding: var(--space-3) var(--space-4); border-radius: var(--radius-lg) }`.
    - `.message-assistant`: se añade `padding: var(--space-4)`.
    - `.message-user` se mantiene (borde `--color-border-strong`, `max-width: 70%`).
    - `.message-badge`: se añaden `border-radius: var(--radius-sm)` y `padding: var(--space-1) var(--space-2)`. La insignia queda rectangular, como en la maqueta; `.badge` de `app.css` no cambia.
  - [x] T12.4 **Compositor.**
    - `.composer`: se añaden `padding: var(--space-3) var(--space-6) var(--space-5)` y `border-top: 1px solid var(--color-border)`.
    - Regla común `.composer textarea, .chat-inspector textarea { box-sizing: border-box; padding: var(--space-3); border: 1px solid var(--color-border-strong); border-radius: var(--radius-md); background: var(--color-surface); color: var(--color-text); font: inherit }`.
    - Las reglas propias de cada textarea se conservan: `flex` y `resize: none` en el compositor; `width: 100%` y `resize: vertical` en el inspector.
    - `.composer textarea::placeholder { color: var(--color-text-muted) }`.
    - `.composer textarea:focus-visible, .chat-inspector textarea:focus-visible { border-color: var(--color-accent) }`. Sin `outline`: `chat_css_sin_outline` sigue valiendo.
    - El placeholder "Escribe un mensaje…" ya existe (D2).
  - [x] T12.5 **Inspector como columna.**
    - `.chat-inspector`: se quitan `border-radius` y `background: var(--color-surface)`.
    - Se añaden `border-left: 1px solid var(--color-border)` y `background: color-mix(in srgb, var(--color-surface) 50%, var(--color-bg))`.
    - Se mantienen `flex: 0 0 18.75rem`, `padding: var(--space-5)`, `gap` y `overflow-y: auto`.
    - En el `@container`, `.chat-inspector { overflow: visible; border-left: 0; border-top: 1px solid var(--color-border) }`.
    - Secciones en columna: `.chat-inspector > section { display: flex; flex-direction: column; gap: var(--space-2) }`.
  - [x] T12.6 **Títulos de sección.**
    - `.inspector-title { display: block; margin: 0 0 var(--space-1); color: var(--color-text-muted); font-size: 0.75rem; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase }`.
    - El texto del DOM no cambia: la mayúscula es solo de CSS, y así los lectores de pantalla no deletrean "MODELO".
  - [x] T12.7 **Sección Modelo.**
    - `.chat-status`: se quitan `padding`, `border-radius` y `background`. Queda `display: inline-flex; align-items: center; gap: var(--space-2)` y el punto `::before` de 8 px en `currentColor`. Los tonos no cambian.
    - `.chat-model-file { display: block; font-family: var(--font-mono); font-size: 0.875rem; overflow-wrap: anywhere }`.
    - `.chat-inspector .link-button { align-self: flex-start; padding: 0; text-decoration: underline }`. Afecta a "Iniciar en Ejecutar" y "Restablecer". `min-height: 44px` se hereda de `.link-button`.
  - [x] T12.8 **Contexto.**
    - `.context-bar`: `height: 6px` (antes 8px) y `border-radius: 999px`. Las mismas declaraciones van en `.context-bar::-webkit-progress-bar` y `.context-bar::-webkit-progress-value`, más `::-moz-progress-bar`, para que la pista y el relleno tengan los extremos redondeados (issue #212).
    - Sin `overflow` en `.context-bar`: la lista de `chat_overflow_acotado` no cambia.
  - [x] T12.9 **Muestreo.**
    - `.sampling-value { color: var(--color-text-muted); font-family: var(--font-mono); font-size: 0.8125rem }`.
  - [x] T12.10 **Tests.** Se actualizan en `theme.test.ts` `chat_sin_scroll_exterior`, `chat_punto_de_apilado` y `chat_apilado_un_solo_scroll`, y se añaden los nuevos de la tabla.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `chat_sin_scroll_exterior` (actualizado, `theme.test.ts`) | `chat.css` fuera del `@container` | Lo de T1 y, además, `main:has(> .chat)` contiene `padding: 0`; `.chat` contiene `gap: 0`; `.chat-main` contiene `gap: 0` |
  | `chat_punto_de_apilado` (actualizado) | `containerBlock(chatCss)` | `.chat` contiene `gap: 0` y `maxWidthRem === flexBasisRem(.chat-main) + flexBasisRem(.chat-inspector)` = 42,75 (ya no suma `--space-6`) |
  | `chat_apilado_un_solo_scroll` (actualizado) | contenido del `@container` | Lo de T2 y, además, `.chat-inspector` contiene `border-left: 0` y `border-top: 1px solid var(--color-border)` |
  | `chat_overflow_acotado` (sin cambios) | — | Sigue siendo exactamente `[".chat-inspector", ".markdown pre", ".message-list", "main:has(> .chat)"]` |
  | `inspector_columna_a_altura_completa` | `.chat-inspector` fuera del `@container` | Contiene `border-left: 1px solid var(--color-border)` y `background: color-mix(in srgb, var(--color-surface) N%, var(--color-bg))`; no contiene `border-radius` |
  | `contraste_sobre_el_inspector` | `N` leído de la regla anterior; `fondo = mixSrgb(surface, bg, N)` | `contrastRatio` de `--color-text`, `--color-text-muted` y `--color-accent` sobre `fondo` ≥ 4,5 cada uno |
  | `secciones_del_inspector_en_columna` | `.chat-inspector > section` | Contiene `display: flex`, `flex-direction: column` y `gap: var(--space-2)` |
  | `titulos_de_inspector_en_mayusculas` | `.inspector-title` | Contiene `text-transform: uppercase`, `letter-spacing: 0.08em`, `font-size: 0.75rem` y `color: var(--color-text-muted)` |
  | `estado_del_modelo_sin_pildora` | `.chat-status` | No contiene `background` ni `padding`; `.chat-status::before` sigue con `background: currentColor` |
  | `fichero_del_modelo_en_bloque` | `.chat-model-file` | Contiene `display: block`, `font-family: var(--font-mono)` y `overflow-wrap: anywhere` |
  | `enlaces_del_inspector_subrayados` | `.chat-inspector .link-button` | Contiene `text-decoration: underline`, `align-self: flex-start` y `padding: 0`; no contiene `min-height` (lo hereda de `.link-button`, que `link_button_tactil` sigue comprobando) |
  | `barra_de_contexto_redondeada` | `.context-bar`, `.context-bar::-webkit-progress-bar` y `.context-bar::-webkit-progress-value` | La primera contiene `height: 6px`; las tres contienen `border-radius: 999px` |
  | `campos_de_texto_del_chat` | `.composer textarea, .chat-inspector textarea` | Contiene `background: var(--color-surface)`, `border: 1px solid var(--color-border-strong)`, `border-radius: var(--radius-md)`, `padding: var(--space-3)`, `color: var(--color-text)` y `font: inherit` |
  | `campos_de_texto_con_foco_de_acento` | `.composer textarea:focus-visible, .chat-inspector textarea:focus-visible`; `.composer textarea::placeholder` | La primera contiene `border-color: var(--color-accent)`; la segunda, `color: var(--color-text-muted)` |
  | `valores_de_muestreo_discretos` | `.sampling-value` | Contiene `color: var(--color-text-muted)`, `font-family: var(--font-mono)` y `font-size: 0.8125rem` |
  | `cabecera_compacta_con_separador` | `.chat-header` y `.chat-header h1` | La primera contiene `padding: var(--space-3) var(--space-6)` y `border-bottom: 1px solid var(--color-border)`; la segunda, `font-size: 1.125rem` y `margin: 0` |
  | `compositor_con_separador` | `.composer` | Contiene `padding: var(--space-3) var(--space-6) var(--space-5)` y `border-top: 1px solid var(--color-border)` |
  | `mensajes_como_la_maqueta` | `.message-list`, `.message`, `.message-assistant`, `.message-user`, `.message-badge` | `.message-list` contiene `padding: var(--space-6)`. `.message` contiene `border-radius: var(--radius-lg)`. `.message-assistant` contiene `padding: var(--space-4)`. `.message-user` contiene `max-width: 70%` y `border: 1px solid var(--color-border-strong)`. `.message-badge` contiene `border-radius: var(--radius-sm)` |
  | `inspector_titulos_sin_mayusculas_en_el_dom` (`ChatInspector.test.ts`) | `{Ready}` con modelo | Los hijos directos `section` de `aside` son 4. Sus títulos (`.inspector-title`) tienen el texto exacto, en orden, `["Modelo", "Contexto", "Prompt de sistema", "Muestreo"]` |
  | `vista_chat_alerta_de_arranque` (`Chat.test.ts`) | `mountChat` con la ruta que usa `server.start()` (`server_status`) rechazando con un `ErrorPayload` de mensaje "X" | Un `p[role="alert"]` con clases exactas `error-text chat-alert` y el texto de `errorMessage` del rechazo |

### T11 — Verificación manual con un llama-server real
- **Ficheros/módulos:** solo `docs/plans/018-chat-inspector.md` (se anotan los resultados).
- **Depende de:** T1–T10, T12
- **Cubre:** comprobación de extremo a extremo de CA1, CA2, CA5, CA7–CA12
- **Subtareas:**
  - [x] T11.1 Con un GGUF de ≤ 1 GB lanzado desde Ejecutar, en `tauri dev`: el inspector muestra el nombre del fichero y "Listo"; una respuesta muestra la línea de métricas, y sus tok/s coinciden (±1) con los que imprime la consola del servidor.
  - [x] T11.2 El uso de contexto tras dos turnos coincide con `prompt_n + cache_n + predicted_n` del registro del servidor, y `ctx_size` del perfil coincide con `n_ctx` de `GET /props` (o de la línea `n_ctx_seq` del arranque). Si no coincide, se anota y se decide con el usuario (Pregunta abierta 5).
  - [x] T11.3 "Máx. tokens" en 64: la respuesta se corta con "Límite de tokens". Temperatura en 0: dos envíos iguales dan la misma respuesta.
  - [x] T11.4 Parar el servidor a mitad de respuesta: "Interrumpido" + error + "Reintentar" deshabilitado; volver a iniciarlo y pulsar "Reintentar": la respuesta llega.
  - [x] T11.5 Estrechar la ventana por debajo del punto de apilado: el inspector queda debajo y se llega a él con un solo scroll. "Iniciar en Ejecutar" lleva a Ejecutar.
  - [x] T11.6 En `tauri build --debug --no-bundle` (CSP activa): 0 avisos de CSP en la consola del webview al chatear, mover deslizadores y ver la barra de contexto.
  - [x] T11.7 **Comparación a ojo con la maqueta** (`C · Chat + inspector@2x.png`), con la ventana a 1280 × 800, una conversación de dos turnos, uno de ellos interrumpido, y el inspector con prompt de sistema. Para cada zona se anota "igual" o la diferencia:
    - barra lateral visible a la izquierda;
    - cabecera compacta con línea inferior de lado a lado;
    - burbujas: la de usuario con borde a la derecha, la de asistente con fondo, radio grande y padding;
    - compositor con línea superior, textarea oscura redondeada con placeholder y botón de flecha;
    - inspector pegado a la derecha y a altura completa, con borde izquierdo;
    - títulos en mayúsculas grises;
    - Modelo: punto + estado, fichero mono debajo y enlace subrayado;
    - barra de contexto redondeada;
    - textarea del prompt oscura con padding;
    - valores de muestreo pequeños y grises.

    Las diferencias que se aceptan a propósito son "Detenido" en gris (pregunta 4), "Sin límite" (pregunta 1) y los botones de 44 px. Cualquier otra diferencia se lleva al usuario antes de cerrar el plan.

    > Verificado por el usuario en `tauri dev` el 2026-12-05 (T11.1–T11.7): todo OK, sin diferencias fuera de las aceptadas.
- **Tests unitarios:** no aplica (verificación manual; los automáticos están en T1–T10 y T12).

## Fuera de alcance

- **Top-p y el resto de parámetros de muestreo** en el inspector: la maqueta solo muestra temperatura y máximo de tokens; top-p sigue en el perfil de Ejecutar.
- **Guardar** la temperatura o el máximo del inspector en el perfil del modelo, o persistirlos entre reinicios de la app: son sobrescrituras de sesión (D10).
- **Estimar el contexto antes de enviar** (tokenizar el borrador o el prompt de sistema con `/tokenize`): exige una llamada HTTP nueva por pulsación o por envío; el uso mostrado es el de la última respuesta completa.
- **Consultar `/props` o `/slots`** para el `n_ctx` real: se usa `ctx_size` del perfil (D9, Pregunta abierta 5).
- **Velocidad en vivo durante la generación** (`timings_per_token`): multiplicaría el tráfico por token; solo hay métricas al terminar.
- **Métricas de respuestas detenidas o interrumpidas:** llama-server no envía `timings` en esos casos.
- **Reintentar o regenerar** respuestas completas o detenidas, y editar mensajes anteriores.
- **Recordar el último modelo** tras parar el servidor (se muestra "Sin modelo en marcha").
- **Inspector plegable con un botón** en ventanas estrechas: se apila (Pregunta abierta 2).
- Persistir conversaciones, varias conversaciones, abrir enlaces en el navegador, multimodal, tool calling (como en 009).
- Cambios en `App.svelte`, `navigation.ts`, la barra lateral y la vista Ejecutar. Esto incluye las diferencias de la barra lateral con la maqueta: el título "app-llama" arriba y el fondo (Pregunta abierta 9).
- Cambiar la regla global de foco de `app.css` para incluir `textarea`: T12 solo cambia el color del borde al enfocar, dentro de `chat.css`.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Una versión de llama-server cambia la forma o la posición de `timings` | Se lee de cualquier trozo y un `timings` ausente o inválido se ignora sin error (`timings_invalidos_se_ignoran`): en el peor caso no hay métricas, pero el chat funciona. |
| `max_tokens` no se respeta en la versión de llama-server instalada | Se comprueba en T11.3. Si falla, se cambia la clave a `n_predict` (la que lee `/completion`), en un cambio de una línea cubierto por `cuerpo_incluye_max_tokens_si_hay`. |
| El denominador del contexto no coincide con el `n_ctx` real (p. ej. si una versión futura reparte el contexto entre slots) | Se comprueba en T11.2; la alternativa (consultar `/props`) queda documentada en la Pregunta abierta 5. |
| `f32` de la temperatura de la UI serializado con ruido (`0.699999988`) | Struct tipado y `serde_json` con `f32`; `temperatura_de_la_ui_sin_ruido` comprueba el texto literal. |
| Una sobrescritura inválida llega por IPC (bug de la UI) | `validate_override` en Rust antes de registrar (`envio_rechazado_con_muestreo_invalido`); la UI acota y redondea. |
| Una respuesta tardía de `server_running` muestra el modelo anterior | Contador de consultas en `RunningModel` (`running_model_respuesta_tardia_no_pisa`, `running_model_ultima_consulta_gana`). |
| Estilos en línea para la barra de contexto (CSP) | `<progress>` nativo con `value`/`max` y pseudoelementos en `chat.css`; `inspector_sin_style`. |
| `::-webkit-progress-*` no se aplica en algún webview | WebView2 y WKWebView son WebKit/Chromium y ya se usa en Descargas (plan 014); en el peor caso se ve la barra nativa sin colores de tema. |
| Romper la excepción de lint de `{@html}` al reorganizar componentes | `MessageBubble.svelte` no se renombra ni se mueve (Restricciones). |
| Reglas CSS posteriores que anulan las clave (#177) | `chat_reglas_clave_no_se_pisan` y bloque `@container` al final. |
| Quitar el padding de `main` en Chat (T12) cambia el ancho del contenedor `content` y descoloca el apilado | El punto de apilado se recalcula a 42,75 rem y lo fija `chat_punto_de_apilado`, que lee el `gap` real de `.chat`; se comprueba a mano en T11.5. |
| Un retoque visual de T12 añade `overflow` (p. ej. para redondear la barra) y rompe la lista cerrada | El redondeo va en los pseudoelementos, sin `overflow`; `chat_overflow_acotado` no cambia y falla si alguien lo añade. |
| La mayúscula de los títulos se escribe en el texto y los lectores de pantalla la deletrean | `text-transform` en CSS; `inspector_titulos_sin_mayusculas_en_el_dom` comprueba el texto original. |
| Conflicto con la rama 017 en `theme.test.ts` | Fusionar 017 antes de crear la rama 018 (Pregunta abierta 7); si no, conflicto textual de dos líneas. |
| Cambiar la firma de `api.send` rompe los fakes de los tests | T10 lista los ficheros que se adaptan; el cambio de `ChatEvent.Done` se hace en T7 con todos los literales `Done`. |

## Preguntas abiertas

> **Resueltas (2026-12-05):** el usuario aprobó el plan con todas las propuestas. El PR de 017 ya está fusionado en `main` (pregunta 7).

1. **Valor por defecto de «Máx. tokens».** La maqueta muestra 1024; hoy no hay límite. **Propuesta:** "Sin límite" por defecto (no cambia el comportamiento de 009) y el usuario lo baja si quiere. Alternativa: 1024 por defecto, con lo que respuestas largas acabarían en "Límite de tokens".
2. **Ventanas estrechas.** **Propuesta:** por debajo de 44,25 rem de contenido, el inspector se apila debajo del chat con un solo scroll, como el perfil en Ejecutar (017). Alternativa: un botón "Inspector" en la cabecera que lo muestre y oculte (añade estado y una tarea).
3. **Temperatura sin servidor.** **Propuesta:** sin servidor en marcha el deslizador se sitúa en 0,8 (el valor por defecto del perfil) con la etiqueta "Perfil", y se puede mover igualmente (se aplicará al enviar cuando haya servidor). Alternativa: deshabilitar la sección Muestreo sin servidor.
4. **Estado del modelo.** **Propuesta:** se reutilizan las etiquetas de Ejecutar ("Detenido", "Cargando", "Listo", "Parando", "Error") y su tono; "Detenido" sale en gris (`--color-text-muted`) y no en ámbar como en la maqueta, para ser coherente con Ejecutar.
5. **Denominador del contexto.** **Propuesta:** `ctx_size` del perfil (sin HTTP adicional), verificado en T11.2. Alternativa: consultar `GET /props` al pasar a `Ready` (una tarea más en Rust con su servidor de test).
6. **Sobrescrituras de muestreo.** **Propuesta:** solo de sesión (en memoria, como el historial), no se guardan en el perfil. Alternativa: un botón "Guardar en el perfil" (fuera de este plan).
7. **Orden de integración.** **Propuesta:** fusionar el PR de 017 en `main` antes de crear `feat/018-chat-inspector`. Este plan no depende de código de 017; solo comparte `ui/src/theme.test.ts`.

> **Nuevas (T12, 2026-12-05): el usuario aceptó las tres propuestas el 2026-12-05.**

8. **Choques de la maqueta con las preguntas 1 y 4.** La maqueta muestra "Detenido" en ámbar y "Máx. tokens" en 1024. **Propuesta:** mantener lo ya aprobado ("Detenido" en gris, coherente con Ejecutar, y "Sin límite" por defecto). Alternativa: "Detenido" en ámbar solo en el chat (`.chat-status-neutral` → `--color-warning-text`, sin cambiar `statusView`) y/o 1024 por defecto.
9. **Barra lateral.** El CSS no oculta la barra lateral en Chat: `main:has(> .chat)` solo toca `main`, y `nav` tiene ancho fijo de 12 rem. Lo más probable es que la captura esté recortada; se confirma en T11.7. La maqueta, además, pone el título "app-llama" arriba de la barra y le da otro fondo. **Propuesta:** no tocarlo en este plan (`App.svelte` y `nav` están fuera de alcance por la memoria `fuera-de-alcance-respetado`) y, si el usuario lo quiere, hacer un plan propio para la barra lateral de todas las vistas. Alternativa: incluirlo aquí, rompiendo esa restricción.
10. **Fondo del inspector.** En la maqueta es un poco más claro que el fondo de la app y un poco más oscuro que las burbujas. **Propuesta:** `color-mix(in srgb, var(--color-surface) 50%, var(--color-bg))`, sin token nuevo. Alternativa: un token `--color-panel` en `:root`, que obliga a ampliar `tokens_definidos_con_su_valor`.
