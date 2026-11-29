# 009 — Chat con streaming contra el llama-server local

- **Tipo:** feature
- **Estado:** hecho
- **Rama:** feat/009-chat-streaming
- **Fase del roadmap:** Fase 6 (Chat) de [docs/MVP.md](../MVP.md), funcionalidad E. El usuario ha confirmado que el chat entra en el MVP (decisión pendiente 2 de MVP §7).

## Objetivo

Que el usuario compruebe que el modelo que acaba de lanzar funciona sin salir de la app: escribe en una pantalla Chat, ve la respuesta aparecer token a token, puede detenerla y empezar otra conversación, con los parámetros de muestreo de su perfil.

## Contexto

### Lo que ya existe (planes 003–008, hechos y mergeados)

- Tauri 2 + Svelte 5 + TypeScript en `ui/`. Workspace Rust con `crates/core` (crate `app-llama-core`, sin Tauri) y `src-tauri/` (lib `app_llama_lib`).
- **Comandos Tauri:** un módulo por área en `src-tauri/src/commands/<area>.rs`, declarado en `src-tauri/src/commands.rs` (`pub mod …`). Se registran en `register()` de `src-tauri/src/lib.rs` (`tauri::generate_handler![…]`). El estado se crea en `.setup` con una función `production_state(…)` por área y se gestiona con `app.manage`. Los comandos devuelven `Result<T, ErrorPayload>` (`src-tauri/src/commands/error.rs`: `{ code: &'static str, message: String }`, con `code` en PascalCase, p. ej. `"AlreadyRunning"`). El test `ipc_comandos_de_servidor_y_perfil_registrados` de `lib.rs` comprueba que un comando está registrado.
- **Capabilities:** `src-tauri/capabilities/default.json` solo lista permisos de plugins (`core:default`, `dialog:…`). `build.rs` no define un *app manifest*, así que los comandos propios de la app no necesitan permisos. `tauri::ipc::Channel` no requiere ninguno más allá de `core:default`.
- **CSP** (ya definida en 003, `src-tauri/tauri.conf.json`): `default-src 'self'; connect-src ipc: http://ipc.localhost; style-src 'self'; img-src 'self'`. Es estricta (memoria `csp-estricta`, `docs/DESARROLLO.md`): sin `unsafe-inline` y sin estilos en línea. Los estilos van en `ui/src/app.css`.
- **Dependencias Rust ya presentes:** en el workspace, `reqwest 0.13` con las features `json` y `stream`, `tokio`, `tokio-util` (`CancellationToken`, ya usado en `download`), `thiserror 2`, `serde`, `serde_json` y `futures-util`. Además, `wiremock` y `tempfile` como dev-dependencies de `core`. **No hace falta añadir ninguna dependencia Rust.**
- **Tests Rust:** nombres en español y `snake_case` (`arranque_cargando_y_listo`). HTTP simple con `wiremock`. Para cortes y flujos controlados, servidores TCP propios en `127.0.0.1:0` (`download::test_support::cutting_server`, `closed_port()`), en módulos `test_support.rs` con `#[cfg(test)]`. Sin reloj real: la memoria `reloj-real-en-test` pide `now_or_never` (de `futures-util`) en vez de `tokio::time::timeout`.
- **UI:** vistas en `ui/src/views/<Nombre>.svelte`, montadas por `ui/src/App.svelte` según `SECTIONS` de `ui/src/lib/navigation.ts`, que **ya incluye `chat`**. `ui/src/views/Chat.svelte` existe como marcador ("Próximamente"). La lógica vive en `ui/src/lib/<area>/` (`api.ts`, `types.ts`, `store.svelte.ts`, `view-model.ts` y sus `*.test.ts`).
- **Dependencias UI ya presentes:** `@testing-library/svelte ^5.4.2`, `@testing-library/jest-dom`, `jsdom ^31` (entorno de vitest en `ui/vite.config.ts`) y `vitest ^5`. **Falta `markdown-it`.**
- **Tests UI:** `describe`/`it` con nombres en español y `snake_case` (`store_aplica_eventos_de_estado`). IPC simulado con `mockTauri(routes)` de `ui/src/lib/library/test-support.ts`, que registra llamadas y permite `emit` de eventos. Las propagaciones de error se comprueban por identidad, con `rejects.toBe(ipcError)` (memoria `aserto-por-identidad`).
- **Lint UI:** `eslint-plugin-svelte` `flat/recommended` activa `svelte/no-at-html-tags`, y R2 prohíbe `eslint-disable` (ver Pregunta abierta 5). `svelte-check --fail-on-warnings` convierte en error los avisos de a11y, como un `onclick` en un `<div>`.

### Integración con 008: nombres reales

| Necesidad del chat | Qué hay en el código | Uso en este plan |
|---|---|---|
| Servidor en marcha | `app_llama_core::server::RunningServer { port: u16, ready: bool, profile: ModelProfile }` (`crates/core/src/server/supervisor.rs`, reexportado en `server/mod.rs`) | Tipo de entrada de `prepare_send`. No hace falta un tipo propio. |
| Obtenerlo | `ServerSupervisor::running(&self) -> Option<RunningServer>` (async). Devuelve `Some` en `Starting` (`ready: false`) y en `Ready` (`ready: true`), y `None` en `Stopped`, `Stopping` y `Error`. | Se llama desde `chat_send`. |
| Acceso desde `src-tauri` | `commands::server::ServerAppState`, gestionado con `app.manage`. Su campo `supervisor: Arc<ServerSupervisor>` es **privado**. | **Cambio mínimo en 008 (T5.1):** se añade `pub async fn running(&self) -> Option<RunningServer>`, que delega en el supervisor. No cambia ninguna lógica. |
| Listo (health) | El supervisor sondea `/health` y pasa a `ServerState::Ready { port }`. `RunningServer.ready` lo refleja. | `ready == false` → `NotReady`. |
| URL base | `app_llama_core::server::endpoint_url(port) -> String` = `http://127.0.0.1:{port}/v1` | `stream_chat` recibe ese endpoint y hace POST a `{endpoint}/chat/completions`. No se duplica el host. |
| `temperature` / `top_p` | `app_llama_core::config::ModelProfile { temperature: f32, top_p: f32, … }`. **No son `Option`**: siempre tienen valor (por defecto 0.8 y 0.95), y 008 ya los pasa como `--temp` y `--top-p` al lanzar. | `Sampling::from(&ModelProfile)` con `f32`. Se envían siempre en el cuerpo (CA3). |
| Estado del servidor en la UI | `ServerStore` (`ui/src/lib/server/store.svelte.ts`): una clase con `state = $state<ServerState>("Stopped")`, `start()` (escucha `server://status` y `server://log` e hidrata con `server_status` y `server_logs`) y `stop()`. **No es un singleton**: `Run.svelte` crea su propia instancia (`new ServerStore()`), la arranca en `onMount` y la para al desmontar. `ServerState` está en `ui/src/lib/server/types.ts` (`{ Ready: { port } }`, `{ Starting: { port } }`…). | `Chat.svelte` crea su propia instancia igual que `Run.svelte`, sin tocar `ServerStore`. Listo = `canChat(server.state)` (T6). |

### API de llama-server verificada (2026-11-26)

Fuentes: [README del server](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md), [`server-common.cpp`](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/server-common.cpp), [`server-context.cpp`](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/server-context.cpp), [issue #15443](https://github.com/ggml-org/llama.cpp/issues/15443).

- `POST /v1/chat/completions` con `"stream": true` responde en SSE. `format_oai_sse` escribe cada evento como `data: <json>\n\n`.
- Al terminar se envía `data: [DONE]\n\n`.
- Trozos (`chat.completion.chunk`): `choices[0].delta.content` (texto), `choices[0].delta.reasoning_content` (razonamiento de modelos tipo DeepSeek/Qwen3, según `--reasoning-format`), un primer delta con solo `role`, y un trozo final con `delta` vacío, `finish_reason` (`"stop"`, `"length"`…) y `timings`/`usage`.
- **Error a mitad de stream:** `data: {"error": {"code", "message", "type"}}` y el stream se cierra **sin** `[DONE]`. **Error antes de empezar** (p. ej. contexto excedido, JSON inválido): respuesta HTTP no 2xx con el cuerpo `{"error": {...}}` en formato OpenAI.
- **Cancelación:** el bucle de streaming consulta `should_stop()` (conexión cerrada por el cliente) y deja de generar. Cerrar la conexión HTTP es, por tanto, la forma de detener la generación. `POST /v1/chat/completions/control` solo admite `reasoning_end` y no sirve para parar.
- Pueden llegar líneas de comentario SSE (`:` …) como keep-alive; el parser las ignora.
- `temperature` y `top_p` se aceptan en el cuerpo (OpenAI compatible).
- CORS: por defecto el server refleja cualquier `Origin` (`--cors-origins`, por defecto `*`), pero cambia a `localhost` con `--tools`/`--agent`.

### `markdown-it` verificado (2026-11-29)

[npm `markdown-it/latest`](https://registry.npmjs.org/markdown-it/latest) es la **15.0.3** e incluye sus propios tipos (`"types"` en `package.json`), así que **no se añade `@types/markdown-it`**. Según el [CHANGELOG](https://github.com/markdown-it/markdown-it/blob/master/CHANGELOG.md), en la 15 `validateLink` pasa a ser un método del prototipo y desaparecen las rutas `markdown-it/lib/*`. Sobrescribirlo en la instancia (`md.validateLink = …`) sigue funcionando. Las tablas alineadas (`:---`) generan `style="text-align:…"` en `th`/`td`, que la CSP bloquea: T7 lo sustituye por una clase.

### Decisión: el streaming pasa por Rust (comando + `tauri::ipc::Channel`), no por `fetch` desde el webview

| Criterio | Rust (`reqwest` en `core` + Channel) | `fetch` desde el webview |
|---|---|---|
| CSP de Tauri 2 | `connect-src` se queda en `ipc: http://ipc.localhost`. No se abre ningún origen HTTP. | Habría que añadir `http://127.0.0.1:*` a `connect-src`. Cualquier XSS que se colase en el markdown podría hablar con el servidor local. |
| Origen y CORS | No aplica (petición nativa). | El origen del webview es `http://tauri.localhost` (Windows) o `tauri://localhost` (macOS). Depende de la política CORS del server, que cambia con sus flags. |
| Testabilidad (R3) | Parser SSE y cliente probados en Rust con un servidor TCP local de test, sin red. | Habría que simular `ReadableStream` en jsdom. |
| Cancelación | Se suelta la respuesta → se cierra el socket → `should_stop()` en el server. Comprobable en un test (el servidor de test ve EOF). | `AbortController`: equivalente, pero se prueba peor. |
| Arquitectura del MVP | Coherente con MVP §3: `core` hace la lógica y la UI recibe streams por IPC, igual que el progreso de descargas y los logs. | Lógica de red repartida entre Rust y TS. |
| Coste | Un salto IPC por lote de deltas. Los Channels están pensados para streams ordenados y rápidos ([docs Tauri 2](https://v2.tauri.app/develop/calling-frontend/)). | Ninguno. |

Se usa `Channel<ChatEvent>` y no eventos globales: los eventos de Tauri no garantizan el orden con listeners asíncronos y no están pensados para alto caudal.

### Diseño

**Convención de serialización** (como en 004–008, memoria `csp-estricta`: el JSON que recibe la UI se fija en un test de Rust). Sin `rename_all`: las variantes van en PascalCase y los campos en `snake_case`. La única excepción es `Role`, en minúsculas, porque es el formato OpenAI que espera llama-server.

**Rust, `crates/core/src/chat/`** (sin Tauri; se declara `pub mod chat;` en `crates/core/src/lib.rs`):
- `sse.rs`: `SseDecoder`, un parser incremental. `push(&[u8]) -> Result<Vec<SseEvent>, SseError>` acepta bytes partidos en cualquier punto, incluso a mitad de un carácter UTF-8 o de un `\r\n`. `finish() -> Result<(), SseError>` informa si queda un evento a medias. Implementa la parte de la especificación SSE que se necesita: `data:` (con espacio opcional, varias líneas unidas con `\n`), finales de línea `\n`, `\r\n` y `\r`, comentarios `:`, y se ignoran `event:`, `id:`, `retry:` y los campos desconocidos.
- `types.rs`:
  - `Role` (`#[serde(rename_all = "lowercase")]`: `system|user|assistant`).
  - `ChatMessage { role, content }`.
  - `Sampling { temperature: f32, top_p: f32 }`, con `impl From<&ModelProfile>`.
  - `ChatEvent` (`#[serde(tag = "type")]`):
    - `Delta { content }` → `{"type":"Delta","content":"…"}`
    - `Reasoning { content }`
    - `Done { finish_reason: Option<String> }`
    - `Cancelled`
    - `Error { kind: ChatErrorKind, message }`
  - `ChatErrorKind`: `NotReady | AlreadyGenerating | Connect | Http | Server | Interrupted | Protocol` (PascalCase, los mismos textos que los `code` de `ErrorPayload`).
- `protocol.rs`:
  - `ChatRequest<'a>` (`Serialize`): `messages`, `stream: true`, `temperature` y `top_p`. Es un struct tipado y no un `serde_json::Value`, para que `f32` se serialice como `0.3` y no como `0.30000001192092896` (lo que pasaría con `json!`/`to_value`).
  - `build_request(system_prompt: Option<&str>, history: &[ChatMessage], sampling: Sampling) -> ChatRequest`.
  - `decode_data(data: &str) -> Result<Vec<StreamItem>, ChatError>`, con `StreamItem` = `Delta | Reasoning | Finish(Option<String>) | Done | Ignore`.
- `client.rs`:
  - `build_http_client() -> Result<reqwest::Client, reqwest::Error>`: `no_proxy()` (como `HttpHealthProbe`, para que un proxy del sistema no intercepte `127.0.0.1`), `connect_timeout` de 5 s y sin timeout total.
  - `stream_chat(http: &reqwest::Client, endpoint: &str, request: &ChatRequest<'_>, cancel: &CancellationToken, sink: impl FnMut(ChatEvent)) -> Result<StreamOutcome, ChatError>`, con `StreamOutcome = Completed { finish_reason } | Cancelled`.
- `error.rs`: `ChatError` (`thiserror`):
  - `NotReady`
  - `AlreadyGenerating`
  - `Connect(String)`
  - `Http { status: u16, message: String }`
  - `Server(String)` (error dentro del stream)
  - `Interrupted` (el stream se corta sin `[DONE]` ni `finish_reason`)
  - `Protocol(String)` (JSON o SSE inválido)

  Lleva además `ChatError::kind() -> ChatErrorKind`.
- `registry.rs`: `GenerationRegistry`, con una generación activa como mucho. `start(id) -> Result<CancellationToken, ChatError>`, `cancel(id) -> bool` y `finish(id)`. Una generación activa con el token ya cancelado no bloquea a la siguiente: así, Nueva conversación + enviar enseguida no choca con `AlreadyGenerating` mientras la tarea anterior termina.
- `test_support.rs` (`#[cfg(test)]`): servidor SSE de test (T4.1).

**`src-tauri`:**
- `src-tauri/src/commands/server.rs`: se añade `ServerAppState::running()` (el cambio mínimo en 008).
- `src-tauri/src/commands/chat.rs`, con `ChatAppState { http: reqwest::Client, registry: Arc<GenerationRegistry> }` y `production_state() -> Result<ChatAppState, reqwest::Error>`:
  - `chat_send(server: State<ServerAppState>, chat: State<ChatAppState>, request_id: u64, system_prompt: Option<String>, messages: Vec<ChatMessage>, on_event: Channel<ChatEvent>) -> Result<(), ErrorPayload>`:
    1. Lee `server.running().await`. Si devuelve `None` o `ready == false`, devuelve `NotReady`.
    2. Registra la generación (`AlreadyGenerating` si ya hay una activa).
    3. Construye la petición con `Sampling::from(&running.profile)`.
    4. Lanza `stream_chat` contra `endpoint_url(running.port)` en `tauri::async_runtime::spawn`.
    5. Reenvía cada `ChatEvent` al canal y termina siempre con exactamente un evento terminal (`Done`, `Cancelled` o `Error`).
  - `chat_cancel(chat: State<ChatAppState>, request_id: u64) -> bool`.
  - **No** se pasa ningún parámetro de muestreo desde la UI: los pone Rust a partir del perfil del servidor en marcha (CA3).
  - Desde JS, los argumentos van en camelCase (`requestId`, `systemPrompt`, `onEvent`), igual que `modelId` en `server_start`.

**UI, `ui/src/lib/chat/`:**
- `types.ts`: espejo de `ChatEvent`, `ChatErrorKind` y `ChatMessage`, con el comentario de cabecera que remite a los tests de JSON de Rust, como `ui/src/lib/server/types.ts`. `ChatErrorKind` en TS añade `"Ipc"`, solo para rechazos de `invoke` que no son un `ErrorPayload`.
- `state.ts`: un reducer puro `reduce(state, action)` con este estado:

  ```
  {
    messages: Msg[],
    status: 'idle' | 'generating',
    activeRequestId: number | null,
    nextRequestId: number,
    systemPrompt: string,
  }
  ```

  Cada `Msg` tiene `{ id, role, content, reasoning, state: 'complete' | 'streaming' | 'stopped' | 'interrupted' | 'error', error? }`. Se añaden `toRequestMessages(state)` y `canChat(server: ServerState): boolean`, que es `true` solo con `{ Ready }`.
- `batcher.ts`: agrupa los deltas que llegan en el mismo frame (planificador inyectable) para no volver a renderizar el markdown por cada token.
- `markdown.ts`: `renderMarkdown(src): string` con `markdown-it` y `html: false` (el HTML crudo se escapa). Usa `validateLink` (lista blanca `http:`, `https:`, `mailto:`) y la regla de render de los enlaces añade `rel="noopener noreferrer"`. Las imágenes no se renderizan (se muestran como texto). La alineación de las tablas va como clase y no como `style`.
- `api.ts`: `createChatApi({ invoke, createChannel })`, con `send` y `cancel` sobre `invoke` y `Channel` de `@tauri-apps/api/core`. Las dos dependencias son inyectables.
- `store.svelte.ts`: la clase `ChatStore` (el estado del reducer en `$state`, con la api y el planificador inyectables) y un singleton de módulo `chatStore`, que vive lo que dure la sesión de la app. Es el primer store que sobrevive a desmontar la vista. Los de 005–008 son por instancia de vista, y ese patrón se sigue usando para el `ServerStore`.
- `MessageBubble.svelte`, `MessageList.svelte` y `Composer.svelte`.
- `ui/src/views/Chat.svelte`: sustituye al marcador. Recibe `store?: ChatStore` (por defecto, `chatStore`) y crea su propio `ServerStore`.

**Historial que se envía al servidor:** el prompt de sistema (si `trim()` no está vacío) va primero y después los mensajes `user` y `assistant`. La UI construye la lista completa, incluido el `user` del turno en curso; `chat_send` y `build_request` la usan tal cual y solo anteponen el `system`:
- Se recorre por turnos (un `user` y su `assistant`). Entran los turnos completos cuyo asistente tiene contenido y está en `complete`, `stopped` o `interrupted`.
- Se excluyen los **turnos completos** (user + assistant) cuyo asistente acabó en `error` o con contenido vacío, sea cual sea su estado (`stopped`, `interrupted` o `complete`). Motivo: enviar un `user` sin respuesta deja dos `user` seguidos, y las plantillas de chat con alternancia estricta lo rechazan.
- Del turno en curso (asistente en `streaming`) entra solo el `user`, como último mensaje; su asistente nunca se envía.
- Nunca se envía `reasoning`.

**Enlaces en el markdown:** un clic en un `<a>` dentro de un mensaje hace `preventDefault()`, para que el webview no navegue fuera de la app. Abrirlos en el navegador del sistema queda fuera de alcance (Pregunta abierta 4). `tauri-plugin-opener` ya es una dependencia de `src-tauri`, pero solo se usa para `reveal_item_in_dir` en la biblioteca.

## Criterios de aceptación

- **CA1 — Streaming visible.** Dado un servidor listo, cuando el usuario escribe "Hola" y pulsa Enviar (o Enter), entonces su mensaje aparece en el historial y la respuesta del asistente crece con cada `Delta` en el orden de llegada. Al recibir `Done` el mensaje pasa a `complete` y el estado vuelve a `idle`. Lo verifican `stream_emite_deltas_en_orden_y_termina` (T4), `reducer_acumula_deltas_en_el_mensaje` (T6), `store_chat_envia_y_acumula_deltas` (T9) y `vista_chat_muestra_texto_en_streaming` (T10).
- **CA2 — Parser SSE robusto a la fragmentación.** Dada una respuesta SSE válida, cuando llega partida en trozos arbitrarios (1 byte, a mitad de un carácter UTF-8 de 4 bytes, entre `\r` y `\n`), entonces la secuencia de eventos decodificados es idéntica a la que sale de procesarla de una sola vez. Lo verifican los tests de T1.
- **CA3 — Muestreo del perfil.** Dado un servidor lanzado con un perfil de `temperature = 0.3` y `top_p = 0.8`, cuando se envía un mensaje, entonces el cuerpo POST contiene `"stream": true`, `"temperature": 0.3` y `"top_p": 0.8`, serializados exactamente así y no como `0.30000001…`. Lo verifican `cuerpo_incluye_muestreo_del_perfil`, `muestreo_desde_el_perfil` (T2), `servidor_recibe_el_cuerpo_esperado` (T4) y `envio_usa_el_muestreo_del_perfil` (T5).
- **CA4 — Prompt de sistema opcional.** Dado un prompt de sistema "Responde en catalán", cuando se envía un mensaje, entonces `messages[0]` es `{role: "system", content: "Responde en catalán"}`. Con el prompt vacío o solo con espacios, no hay mensaje `system`. Lo verifican `cuerpo_pone_prompt_de_sistema_primero` y `cuerpo_omite_prompt_de_sistema_en_blanco` (T2).
- **CA5 — Detener generación.** Dado un mensaje en `streaming`, cuando el usuario pulsa Detener, entonces:
  - el cliente cierra la conexión HTTP: el servidor de test lee EOF sin haber enviado `[DONE]`;
  - el canal recibe exactamente un `Cancelled`;
  - el mensaje conserva el texto parcial en estado `stopped`;
  - la entrada vuelve a estar habilitada.

  Lo verifican `cancelar_cierra_la_conexion_y_devuelve_cancelled` (T4), `reducer_cancelled_marca_detenido_y_conserva_texto` (T6), `store_chat_detener_llama_a_cancel` (T9) y `vista_chat_detener_llama_a_cancel` (T10).
- **CA6 — Nueva conversación.** Dado un historial con mensajes (con o sin una generación activa), cuando el usuario pulsa Nueva conversación, entonces:
  - se cancela la generación activa si la hay;
  - el historial queda vacío y el prompt de sistema se conserva;
  - los eventos que lleguen después con el `request_id` anterior se ignoran;
  - un envío inmediato no falla con `AlreadyGenerating` mientras la generación cancelada termina.

  Lo verifican `reducer_nueva_conversacion_vacia_y_conserva_prompt`, `reducer_ignora_eventos_de_peticion_antigua`, `reducer_nueva_conversacion_no_reutiliza_ids_de_peticion` (T6), `registro_admite_nueva_si_la_activa_esta_cancelada` (T3) y `store_chat_nueva_conversacion_cancela_la_activa` (T9).
- **CA7 — Historial en memoria de la sesión.** Dada una conversación de dos turnos, cuando se envía el tercer mensaje, entonces la petición incluye los cuatro mensajes previos más el nuevo, en orden. Al cambiar de pantalla y volver, el historial sigue ahí. Al reiniciar la app, está vacío: no se escribe ningún fichero. Lo verifican `mensajes_peticion_incluyen_historial_completo` (T6) y `vista_chat_conserva_historial_al_volver` (T10). Que no se persista se comprueba en la revisión: no hay escritura a disco en `chat/`.
- **CA8 — Markdown seguro.** Dado un contenido del asistente con `<script>`, `<img onerror>`, `[x](javascript:alert(1))`, `[x](data:text/html,…)` o `<a href="vbscript:…">`, cuando se renderiza, entonces el HTML resultante no contiene ninguna etiqueta `<script>`, `<img>` ni `<iframe>`, ningún atributo `on*` ni `style` y ningún `href` cuyo esquema no sea `http`, `https` o `mailto`. Los bloques de código, listas, negritas y tablas se renderizan. Lo verifican los tests de T7.
- **CA9 — Deshabilitado si el servidor no está listo.** Dado que no hay servidor (`Stopped`, `Stopping`, `Error`) o que está cargando (`Starting`), cuando el usuario abre Chat, entonces el campo de texto y Enviar están deshabilitados y se muestra "Inicia un modelo en Ejecutar para chatear". Al llegar `server://status` con `Ready`, se habilitan sin recargar la vista. Si se invoca `chat_send` igualmente, devuelve `ErrorPayload { code: "NotReady" }` sin hacer ninguna petición HTTP. Lo verifican `vista_chat_deshabilitada_sin_servidor_listo`, `vista_chat_se_habilita_al_pasar_a_listo` (T10), `puede_chatear_solo_con_servidor_listo` (T6), `envio_rechazado_sin_servidor` y `envio_rechazado_si_no_esta_listo` (T5).
- **CA10 — Una generación a la vez.** Dada una generación activa, cuando se intenta enviar otra, entonces Enviar está deshabilitado en la UI y `chat_send` devuelve `AlreadyGenerating`. Lo verifican `registro_rechaza_segunda_generacion` (T3), `envio_rechazado_si_ya_genera` (T5) y `reducer_envio_ignorado_mientras_genera` (T6).
- **CA11 — Errores.** Dado:
  - (a) un servidor que rechaza la conexión;
  - (b) un servidor que corta el stream tras dos deltas sin `[DONE]`;
  - (c) un `data: {"error":{...,"message":"X"}}` a mitad de stream;
  - (d) una respuesta HTTP 400 con `{"error":{"message":"exceeds context"}}`,

  cuando se envía un mensaje, entonces el canal recibe exactamente un `Error` con `kind` = `Connect`, `Interrupted`, `Server` (mensaje "X") o `Http` (mensaje "exceeds context"), respectivamente. En (b) el texto parcial se conserva en estado `interrupted`, y en todos los casos se puede volver a enviar. Lo verifican los tests de error de T4, `generacion_emite_un_unico_terminal_y_libera_el_registro` (T5) y `reducer_error_tras_deltas_marca_interrumpido` (T6).
- **CA12 — Razonamiento separado.** Dado un stream con `delta.reasoning_content`, cuando se recibe, entonces se acumula en `reasoning` (no en `content`), se muestra en un bloque plegado "Razonamiento" y no se envía en el historial de las peticiones siguientes. Lo verifican `decodifica_reasoning_content` (T2), `reducer_acumula_razonamiento_aparte`, `mensajes_peticion_excluyen_razonamiento` (T6) y `vista_chat_razonamiento_plegado` (T10).
- **CA13 — CSP sin acceso HTTP directo.** Dado `src-tauri/tauri.conf.json`, cuando se inspecciona `app.security.csp`, entonces existe, su `connect-src` no contiene `http://127.0.0.1`, `http://localhost` ni `*`, y ninguna directiva contiene `'unsafe-inline'`. Lo verifica `csp_no_permite_http_directo` (T5).

## Tareas

### T1 — Parser SSE incremental en `core`
- **Ficheros/módulos:** `crates/core/src/chat/mod.rs`, `crates/core/src/chat/sse.rs`, `crates/core/src/lib.rs` (`pub mod chat;`)
- **Depende de:** —
- **Cubre:** CA2
- **Subtareas:**
  - [x] T1.1 `SseEvent { data: String }` y `SseError` (`thiserror`): `InvalidUtf8` y `IncompleteEvent`.
  - [x] T1.2 `SseDecoder::push(&mut self, bytes: &[u8]) -> Result<Vec<SseEvent>, SseError>`: búfer de bytes, corte por líneas en bytes (`\n`, `\r\n`, `\r`, un `\r` cierra la línea al momento y activa una marca que descarta el `\n` inmediatamente posterior, aunque llegue en el siguiente `push`), y UTF-8 validado por línea completa.
  - [x] T1.3 `finish(self) -> Result<(), SseError>`: error si hay datos acumulados sin la línea en blanco que cierra el evento.
- **Tests unitarios** (`#[cfg(test)] mod tests` en `sse.rs`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `un_evento_en_un_trozo` | `b"data: {\"a\":1}\n\n"` | 1 evento con `data = {"a":1}` |
  | `dos_eventos_en_un_trozo` | `b"data: a\n\ndata: b\n\n"` | `["a", "b"]` |
  | `evento_partido_byte_a_byte` | La respuesta de referencia (3 deltas + `[DONE]`) troceada de 1 en 1 byte | Los mismos eventos que en un solo trozo |
  | `partido_en_cada_posicion` | Para cada `i` en `0..len`, `push(&r[..i])` y luego `push(&r[i..])` | Siempre iguales a la referencia |
  | `utf8_multibyte_partido` | `"data: 🦙ñ\n\n"` partido dentro de los 4 bytes de 🦙 | 1 evento con `data = "🦙ñ"` |
  | `finales_de_linea_crlf` | `b"data: a\r\n\r\n"` | `["a"]` |
  | `crlf_partido_entre_cr_y_lf` | `b"data: a\r"` y luego `b"\n\r\n"` | `["a"]`, sin evento vacío extra |
  | `finales_de_linea_solo_cr` | `b"data: a\r\r"` | `["a"]` |
  | `comentarios_ignorados` | `b": ping\n\ndata: a\n\n"` | `["a"]` |
  | `data_multilinea_se_une` | `b"data: a\ndata: b\n\n"` | `["a\nb"]` |
  | `data_sin_espacio` | `b"data:a\n\n"` | `["a"]` |
  | `otros_campos_ignorados` | `b"event: x\nid: 1\nretry: 5\ndata: a\n\n"` | `["a"]` |
  | `linea_en_blanco_sin_data_no_emite` | `b"\n\n"` | `[]` |
  | `utf8_invalido_es_error` | `b"data: \xff\n\n"` | `Err(SseError::InvalidUtf8)` |
  | `finish_con_evento_pendiente_es_error` | `push(b"data: a\n")` y `finish()` | `Err(SseError::IncompleteEvent)` |
  | `finish_limpio_es_ok` | `push(b"data: a\n\n")` y `finish()` | `Ok(())` |

### T2 — Tipos, petición y decodificación de trozos
- **Ficheros/módulos:** `crates/core/src/chat/types.rs`, `crates/core/src/chat/protocol.rs`, `crates/core/src/chat/error.rs`, `crates/core/src/chat/mod.rs` (reexports)
- **Depende de:** —
- **Cubre:** CA3, CA4, CA12, parte de CA11
- **Subtareas:**
  - [x] T2.1 `Role`, `ChatMessage`, `Sampling` (`f32`), `ChatEvent` y `ChatErrorKind` con serde, según la convención del Diseño (`tag = "type"`, PascalCase, `Role` en minúsculas). `impl From<&ModelProfile> for Sampling` (de `crate::config::ModelProfile`).
  - [x] T2.2 `ChatError` (`thiserror`) y `ChatError::kind()`.
  - [x] T2.3 `ChatRequest` y `build_request`: `{"messages": [...], "stream": true, "temperature": t, "top_p": p}`. Sin `model` (llama-server sirve un solo modelo). Struct tipado, no `Value`.
  - [x] T2.4 `decode_data(&str) -> Result<Vec<StreamItem>, ChatError>`, que reconoce:
    - `[DONE]`;
    - el objeto `error`;
    - `choices[0].delta.content` y `reasoning_content` (como `String` no vacío);
    - `finish_reason` no nulo;
    - todo lo demás, como `Ignore`.

    Si en un mismo trozo vienen contenido y `finish_reason`, devuelve los dos.
- **Tests unitarios** (en los ficheros de la tarea; los de JSON se comparan contra `serde_json::from_str` de lo serializado con `serde_json::to_string`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `cuerpo_incluye_muestreo_del_perfil` | Historial `[user "Hola"]`, `Sampling{0.3, 0.8}` | El JSON serializado, parseado, es igual a `json!({"messages":[{"role":"user","content":"Hola"}],"stream":true,"temperature":0.3,"top_p":0.8})` |
  | `muestreo_desde_el_perfil` | `ModelProfile { temperature: 0.3, top_p: 0.8, ..Default::default() }` | `Sampling { temperature: 0.3, top_p: 0.8 }` |
  | `cuerpo_pone_prompt_de_sistema_primero` | system `"Responde en catalán"`, historial `[user, assistant, user]` | `messages[0] == {"role":"system","content":"Responde en catalán"}` y 4 mensajes en orden |
  | `cuerpo_omite_prompt_de_sistema_en_blanco` | system `"  \n"` y `None` | Ningún mensaje `system` en ninguno de los dos casos |
  | `cuerpo_sin_campo_model` | Cualquiera | Sin clave `model` |
  | `decodifica_marca_done` | `"[DONE]"` | `[Done]` |
  | `decodifica_delta_de_contenido` | `{"choices":[{"delta":{"content":"Ho"}}]}` | `[Delta("Ho")]` |
  | `ignora_delta_solo_con_rol` | `{"choices":[{"delta":{"role":"assistant"}}]}` | `[Ignore]` |
  | `decodifica_reasoning_content` | `{"choices":[{"delta":{"reasoning_content":"pienso"}}]}` | `[Reasoning("pienso")]` |
  | `decodifica_finish_reason_con_timings` | `{"choices":[{"delta":{},"finish_reason":"stop"}],"timings":{}}` | `[Finish(Some("stop"))]` |
  | `decodifica_contenido_y_finish_en_el_mismo_trozo` | `delta.content "a"` + `finish_reason "length"` | `[Delta("a"), Finish(Some("length"))]` |
  | `ignora_choices_vacio` | `{"choices":[],"usage":{}}` | `[Ignore]` |
  | `objeto_error_en_stream_es_error_de_servidor` | `{"error":{"code":500,"message":"X","type":"server_error"}}` | `Err(ChatError::Server("X"))` |
  | `json_invalido_es_error_de_protocolo` | `"{no json"` | `Err(ChatError::Protocol(_))` |
  | `json_chat_event_para_la_ui` | Las 5 variantes de `ChatEvent` | `{"type":"Delta","content":"a"}`, `{"type":"Reasoning","content":"r"}`, `{"type":"Done","finish_reason":"stop"}`, `{"type":"Cancelled"}` y `{"type":"Error","kind":"Interrupted","message":"m"}` |
  | `json_chat_error_kind_para_la_ui` | Las 7 variantes de `ChatErrorKind` | `"NotReady"`, `"AlreadyGenerating"`, `"Connect"`, `"Http"`, `"Server"`, `"Interrupted"`, `"Protocol"` |
  | `json_chat_message_desde_la_ui` | `{"role":"assistant","content":"x"}` | Se deserializa como `ChatMessage { role: Assistant, content: "x" }`; `{"role":"Robot",…}` da error |

### T3 — Registro de la generación activa
- **Ficheros/módulos:** `crates/core/src/chat/registry.rs` (`tokio-util` ya es una dependencia de `core`)
- **Depende de:** T2
- **Cubre:** CA10, parte de CA5 y CA6
- **Subtareas:**
  - [x] T3.1 `GenerationRegistry` con `std::sync::Mutex<Option<(u64, CancellationToken)>>` (nunca se mantiene tomado a través de un `await`): `start(id)`, `cancel(id) -> bool` y `finish(id)` (solo limpia si coincide el id).
  - [x] T3.2 `start` admite una generación nueva si la activa tiene el token cancelado. La sustituye, y el `finish` posterior del id antiguo no libera la nueva.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `registro_arranca_si_esta_libre` | `start(1)` | `Ok(token)` sin cancelar |
  | `registro_rechaza_segunda_generacion` | `start(1)`, `start(2)` | Segundo: `Err(AlreadyGenerating)` |
  | `registro_cancela_id_coincidente` | `start(1)`, `cancel(1)` | `true` y token cancelado |
  | `registro_cancelar_otro_id_no_hace_nada` | `start(1)`, `cancel(2)` | `false` y token no cancelado |
  | `registro_finish_libera_el_hueco` | `start(1)`, `finish(1)`, `start(2)` | `Ok` |
  | `registro_finish_de_id_antiguo_mantiene_la_activa` | `start(1)`, `finish(9)`, `start(2)` | `Err(AlreadyGenerating)` |
  | `registro_cancelar_sin_activa` | `cancel(1)` | `false` |
  | `registro_admite_nueva_si_la_activa_esta_cancelada` | `start(1)`, `cancel(1)`, `start(2)` | `Ok` |
  | `registro_finish_de_la_cancelada_no_libera_la_nueva` | `start(1)`, `cancel(1)`, `start(2)`, `finish(1)`, `start(3)` | `start(3)`: `Err(AlreadyGenerating)` |

### T4 — Cliente de streaming con cancelación y errores
- **Ficheros/módulos:** `crates/core/src/chat/client.rs`, `crates/core/src/chat/test_support.rs` (`#[cfg(test)] mod test_support;` en `chat/mod.rs`, como en `server/mod.rs`). Sin cambios en `Cargo.toml`: `reqwest` ya tiene `stream`, y `tokio::net` ya se usa en los tests de `download`.
- **Depende de:** T1, T2
- **Cubre:** CA1, CA3, CA5, CA11
- **Subtareas:**
  - [x] T4.1 Servidor de test `sse_server(script)`, siguiendo el patrón de `download::test_support::cutting_server`:
    - un `tokio::net::TcpListener` en `127.0.0.1:0` que lee la petición (cabeceras + cuerpo por `Content-Length`) y la devuelve al test por un `oneshot`;
    - escribe una respuesta HTTP/1.1 `Transfer-Encoding: chunked` (o con estado y cuerpo fijos para los casos HTTP) con un guion de trozos;
    - la secuencia se marca con canales (`mpsc`), **sin `sleep` ni `timeout`** (R3; memoria `reloj-real-en-test`: lo que no debe haber pasado se comprueba con `now_or_never`/`try_recv`);
    - al terminar informa si leyó EOF del cliente.

    Para el puerto cerrado se reutiliza `crate::download::test_support::closed_port()`.
  - [x] T4.2 `build_http_client()`: `no_proxy()` y `connect_timeout(5 s)`, sin timeout total.
  - [x] T4.3 `stream_chat`:
    1. hace el POST a `{endpoint}/chat/completions` (`endpoint` = `endpoint_url(port)`, que ya termina en `/v1`) con `.json(request)`;
    2. si el estado no es 2xx, lee el cuerpo y extrae `error.message` (o usa el cuerpo en crudo) → `Http{status, message}`;
    3. si es 2xx, consume `bytes_stream()` con `SseDecoder` y `decode_data`, y emite `Delta` y `Reasoning`;
    4. guarda `finish_reason`;
    5. termina con `Ok(Completed)` ante `[DONE]`, o al llegar al EOF con un `finish_reason` ya visto;
    6. con EOF sin `[DONE]` ni `finish_reason` → `Err(Interrupted)`.
  - [x] T4.4 Cancelación: `tokio::select!` entre el siguiente trozo y `cancel.cancelled()`. Al cancelar se suelta el stream (se cierra el socket) y se devuelve `Ok(Cancelled)`. La comprobación también se hace antes de enviar.
  - [x] T4.5 Errores de conexión (`reqwest::Error::is_connect`) → `Connect(msg)`.
- **Tests unitarios** (`#[tokio::test]` en `client.rs`; endpoint `http://127.0.0.1:{port}/v1`; respuesta de referencia: `role`, `"Ho"`, `"la"`, `finish stop`, `[DONE]`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `stream_emite_deltas_en_orden_y_termina` | Respuesta de referencia | Sink: `[Delta "Ho", Delta "la"]`; `Ok(Completed{Some("stop")})` |
  | `stream_tolera_cortes_a_mitad_de_evento` | Referencia escrita en trozos HTTP de 3 bytes | El mismo resultado que el anterior |
  | `servidor_recibe_el_cuerpo_esperado` | `Sampling{0.3,0.8}`, system + user | El servidor recibe `POST /v1/chat/completions`, `Content-Type: application/json` y un cuerpo cuyo texto contiene `"temperature":0.3` y `"top_p":0.8` y que, parseado, es igual al de T2 |
  | `stream_reenvia_razonamiento` | Trozo con `reasoning_content "r"` y luego `content "a"` | `[Reasoning "r", Delta "a"]` |
  | `stream_ignora_comentarios_sse` | `: ping\n\n` intercalado | Los mismos deltas, sin error |
  | `cancelar_cierra_la_conexion_y_devuelve_cancelled` | El servidor envía `"Ho"` y espera su señal. El sink cancela el token al recibir el primer `Delta` | `Ok(Cancelled)`; el servidor lee EOF; no hay más deltas |
  | `cancelar_antes_de_enviar_no_hace_peticion` | Token ya cancelado | `Ok(Cancelled)`; el servidor no recibe ninguna conexión (el `oneshot` de la petición sigue vacío: `try_recv` da `Empty`) |
  | `stream_cortado_sin_done_es_interrumpido` | `"Ho"`, `"la"` y cierre del socket | Sink con 2 deltas; `Err(Interrupted)` |
  | `eof_tras_finish_reason_es_completado` | `"Ho"`, `finish stop` y cierre sin `[DONE]` | `Ok(Completed{Some("stop")})` |
  | `evento_error_es_error_de_servidor` | `"Ho"` y luego `data: {"error":{"message":"X"}}` | `Err(Server("X"))` |
  | `http_400_es_error_http` | `400` + `{"error":{"code":400,"message":"exceeds context","type":"invalid_request_error"}}` | `Err(Http{400, "exceeds context"})` |
  | `http_500_sin_json` | `500` + cuerpo `oops` | `Err(Http{500, "oops"})` |
  | `conexion_rechazada_es_error_de_conexion` | Endpoint en `closed_port()` | `Err(Connect(_))` |
  | `trozo_json_mal_formado_es_error_de_protocolo` | `data: {roto\n\n` | `Err(Protocol(_))` |

### T5 — Comandos Tauri `chat_send` / `chat_cancel`, acceso al servidor y CSP
- **Ficheros/módulos:**
  - `src-tauri/src/commands/chat.rs` (nuevo);
  - `src-tauri/src/commands.rs` (`pub mod chat;`);
  - `src-tauri/src/commands/server.rs` (solo `ServerAppState::running()`);
  - `src-tauri/src/lib.rs` (registro en `generate_handler!`, `app.manage(commands::chat::production_state()?)` en `setup`, y tests de registro y CSP).

  Sin cambios en `tauri.conf.json`, `capabilities/` ni `Cargo.toml`.
- **Depende de:** T3, T4
- **Cubre:** CA9, CA10, CA13, y el cableado de CA1, CA3, CA5 y CA11
- **Subtareas:**
  - [x] T5.1 En `server.rs`: `impl ServerAppState { pub async fn running(&self) -> Option<RunningServer> { self.supervisor.running().await } }`. Es el único cambio en código de 008.
  - [x] T5.2 `ChatAppState { http: reqwest::Client, registry: Arc<GenerationRegistry> }` y `production_state()` con `build_http_client()`.
  - [x] T5.3 Una función pura y testeable `prepare_send(server: Option<RunningServer>, registry: &GenerationRegistry, request_id, system_prompt: Option<&str>, messages: &[ChatMessage]) -> Result<PreparedSend, ChatError>`, con `PreparedSend { endpoint: String, request: …, cancel: CancellationToken }`. Comprueba `ready` **antes** de registrar, para que un `NotReady` no ocupe el registro.
  - [x] T5.4 `run_generation(http, prepared, registry, request_id, sink: impl FnMut(ChatEvent))`: ejecuta `stream_chat` y emite el terminal con `to_terminal_event(Result<StreamOutcome, ChatError>) -> ChatEvent`. Llama a `registry.finish(id)` desde un guard `Drop`, para que se libere aunque haya pánico. `chat_send` la lanza con `tauri::async_runtime::spawn` y un sink `move |event| { let _ = on_event.send(event); }` (si el webview ya no escucha, el envío falla y se ignora, como en `TauriServerSink`). El comando devuelve `Ok(())` en cuanto arranca la tarea, o `Err(ErrorPayload)` si `prepare_send` falla.
  - [x] T5.5 `impl From<ChatError> for ErrorPayload`: `code` = el texto de `ChatErrorKind` (`"NotReady"`, `"AlreadyGenerating"`…), con un mensaje en español (`"El servidor no está listo"`, `"Ya hay una respuesta en curso"`). Sin detalle de E/S.
  - [x] T5.6 `chat_cancel(request_id) -> bool`.
  - [x] T5.7 La CSP ya existe (003) y no se modifica: solo se añade el test que la fija.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `envio_rechazado_sin_servidor` | `server = None` | `Err(NotReady)`; registro libre (`start(9)` da `Ok`) |
  | `envio_rechazado_si_no_esta_listo` | `RunningServer{ready:false, ..}` | `Err(NotReady)`; registro libre |
  | `envio_rechazado_si_ya_genera` | Registro con el id 1 activo; `prepare_send(id 2)` | `Err(AlreadyGenerating)` |
  | `envio_usa_el_muestreo_del_perfil` | Perfil con `temperature 0.3` y `top_p 0.8` | Petición con `temperature 0.3` y `top_p 0.8` |
  | `envio_construye_la_url_del_servidor` | `port 8081` | `endpoint == "http://127.0.0.1:8081/v1"` |
  | `evento_terminal_por_resultado` | `Ok(Completed{stop})`, `Ok(Cancelled)`, `Err(Interrupted)` → `to_terminal_event` | `Done{Some("stop")}`, `Cancelled`, `Error{kind: Interrupted, ..}` |
  | `generacion_emite_un_unico_terminal_y_libera_el_registro` | `run_generation` contra un `closed_port()` (`std::net::TcpListener` liberado, como en `download::test_support`) | El sink recibe exactamente `[Error{kind: Connect, ..}]` y después `registry.start(2)` da `Ok` |
  | `error_payload_chat_codigos` | Cada `ChatError` | `code` igual al texto de su `ChatErrorKind` y `message` no vacío |
  | `running_sin_servidor_es_none` (en `server.rs`, con el helper `server_state_in` ya existente) | Estado recién creado | `running().await == None` |
  | `ipc_comandos_de_chat_registrados` (en `lib.rs`, con el patrón de `ipc_comandos_de_servidor_y_perfil_registrados`) | `chat_send`, `chat_cancel` | Ninguno responde `Command … not found` |
  | `csp_no_permite_http_directo` (en `lib.rs`) | `include_str!("../tauri.conf.json")` parseado con `serde_json` | `app.security.csp` existe; `connect-src` no contiene `http://127.0.0.1`, `http://localhost` ni `*`; no aparece `'unsafe-inline'` |

### T6 — Estado del chat en la UI (reducer puro)
- **Ficheros/módulos:** `ui/src/lib/chat/types.ts`, `ui/src/lib/chat/state.ts`, `ui/src/lib/chat/state.test.ts`
- **Depende de:** T2 (contrato de `ChatEvent` y `ChatErrorKind`)
- **Cubre:** CA1, CA5, CA6, CA7, CA9, CA10, CA11, CA12
- **Subtareas:**
  - [x] T6.1 Tipos TS espejo de `ChatEvent` (`{ type: "Delta"; content } | { type: "Done"; finish_reason: string | null } | …`), `ChatErrorKind` (más `"Ipc"`) y `ChatMessage` (`role: "system" | "user" | "assistant"`). La cabecera remite a `json_chat_event_para_la_ui`, `json_chat_error_kind_para_la_ui` y `json_chat_message_desde_la_ui`.
  - [x] T6.2 Acciones:
    - `send(text)`: ignora el texto vacío o el estado `generating`. Asigna `requestId = nextRequestId++` (contador, sin aleatoriedad) y añade un `user` y un `assistant` en `streaming`.
    - `event(requestId, ChatEvent)`: ignora los ids que no son `activeRequestId`. Los rechazos de `invoke` llegan aquí como un `Error` sintético (T8), así que no hace falta una acción aparte.
    - `setSystemPrompt`.
    - `newConversation`.
  - [x] T6.3 `toRequestMessages(state)` según las reglas de historial del Diseño. Del turno en curso (asistente en `streaming`) incluye solo el `user`, como último mensaje, y excluye su asistente. `chat_send` y `build_request` no añaden el texto nuevo, usan `messages` tal cual.
  - [x] T6.4 `canChat(state: ServerState)`: `true` solo con `{ Ready }` (importa el tipo de `../server/types`).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `reducer_envio_anade_usuario_y_asistente_en_streaming` | Estado vacío, `send("Hola")` | 2 mensajes, `status generating`, `activeRequestId 0`, `nextRequestId 1` |
  | `reducer_envio_recorta_e_ignora_vacio` | `send("   ")` | Estado sin cambios (`toBe` el mismo objeto) |
  | `reducer_envio_ignorado_mientras_genera` | `generating`, `send("x")` | Estado sin cambios |
  | `reducer_acumula_deltas_en_el_mensaje` | `Delta "Ho"`, `Delta "la"` | `content "Hola"` |
  | `reducer_done_marca_completo_e_idle` | `Done` | Mensaje `complete`, `idle`, `activeRequestId null` |
  | `reducer_cancelled_marca_detenido_y_conserva_texto` | `"Ho"` y `Cancelled` | `stopped`, `content "Ho"`, `idle` |
  | `reducer_error_sin_tokens_marca_error` | `Error{Connect}` sin deltas | Asistente `error` con el mensaje, `idle` |
  | `reducer_error_tras_deltas_marca_interrumpido` | `"Ho"` y `Error{Interrupted}` | `interrupted`, `content "Ho"`, error visible |
  | `reducer_error_not_ready_marca_error` | `Error{NotReady}` sin deltas | Asistente `error`, `idle` |
  | `reducer_acumula_razonamiento_aparte` | `Reasoning "a"`, `Reasoning "b"`, `Delta "c"` | `reasoning "ab"`, `content "c"` |
  | `reducer_ignora_eventos_de_peticion_antigua` | `newConversation` durante `generating` (id 0) y luego `event(0, Delta)` | Sin mensajes |
  | `reducer_nueva_conversacion_no_reutiliza_ids_de_peticion` | `send("a")`, `newConversation`, `send("b")` y luego `event(0, Delta "tarde")` | `activeRequestId 1`, `nextRequestId 2` y el asistente nuevo sigue con `content ""` (el `Delta` del id 0 se ignora) |
  | `reducer_nueva_conversacion_vacia_y_conserva_prompt` | Historial + `systemPrompt "S"` | `messages []`, `systemPrompt "S"`, `idle` |
  | `mensajes_peticion_incluyen_historial_completo` | 2 turnos completos + un `send` nuevo | 5 mensajes `user`/`assistant` en orden; el último es el `user` del turno en curso, sin su asistente en `streaming` |
  | `mensajes_peticion_excluyen_turnos_fallidos` | Turno con asistente `error` sin contenido | Ni ese asistente ni su `user` |
  | `mensajes_peticion_excluyen_turnos_con_respuesta_vacia` | `send("x")` y `Cancelled` sin deltas (asistente `stopped` vacío) | `[]`: ni el asistente ni su `user` |
  | `mensajes_peticion_conservan_parcial_detenido` | Asistente `stopped` `"Ho"` | Incluido como `assistant "Ho"` |
  | `mensajes_peticion_excluyen_razonamiento` | Asistente con `reasoning` | El objeto solo tiene `role` y `content` |
  | `puede_chatear_solo_con_servidor_listo` | `"Stopped"`, `{Starting}`, `{Ready}`, `"Stopping"`, `{Error}` | Solo `{Ready}` da `true` |

### T7 — Renderizado de markdown seguro
- **Ficheros/módulos:** `ui/src/lib/chat/markdown.ts`, `ui/src/lib/chat/markdown.test.ts`, `ui/package.json` + `ui/package-lock.json` (`markdown-it ^15.0.3` en `dependencies`, sin `@types/markdown-it` porque trae sus tipos)
- **Depende de:** —
- **Cubre:** CA8
- **Subtareas:**
  - [x] T7.1 Instancia de `markdown-it` con `html: false`, `linkify: false` y `typographer: false`.
  - [x] T7.2 `md.validateLink` (en la instancia) con lista blanca de esquemas `http:`, `https:` y `mailto:`, más rutas relativas y anclas `#`.
  - [x] T7.3 Reglas del renderer:
    - `image` → se renderiza como texto `[imagen: alt]`, sin `<img>`;
    - `link_open` → añade `rel="noopener noreferrer"`;
    - `th_open`/`td_open` → si el token trae `style="text-align:X"`, se quita y se añade `class="align-X"`. Las clases `align-left`, `align-center` y `align-right` van en `ui/src/app.css` (CSP `style-src 'self'`).
- **Tests unitarios** (vitest/jsdom; las aserciones se hacen sobre el HTML parseado con `DOMParser`: etiquetas, atributos y `href`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `escapa_etiqueta_script` | `<script>alert(1)</script>` | No hay ningún `<script>`; el texto aparece escapado |
  | `escapa_img_onerror` | `<img src=x onerror=alert(1)>` | Ningún `<img>` ni atributo `on*` |
  | `bloquea_enlace_javascript` | `[x](javascript:alert(1))` | No hay `<a>` con `href` que empiece por `javascript:` |
  | `bloquea_enlace_javascript_ofuscado` | `[x](JaVaScRiPt:alert(1))`, `[x](java&#x09;script:alert(1))` | Ningún `href` peligroso |
  | `bloquea_enlaces_data_y_vbscript` | `[x](data:text/html,<b>)`, `[x](vbscript:msgbox)` | Ningún `href` con esos esquemas |
  | `bloquea_enlace_file` | `[x](file:///etc/passwd)` | Ningún `href` `file:` |
  | `no_renderiza_imagenes` | `![a](https://e.com/i.png)` | Ningún `<img>`; aparece `imagen: a` |
  | `escapa_iframe_crudo` | `<iframe src="https://e.com">` | Ningún `<iframe>` |
  | `permite_enlace_https_con_rel` | `[x](https://e.com)` | `<a href="https://e.com" rel="noopener noreferrer">` |
  | `renderiza_bloque_de_codigo` | ```` ```rust\nfn a(){}\n``` ```` | `<pre><code class="language-rust">` con el contenido escapado |
  | `renderiza_formato_y_listas` | `**a** _b_\n\n- c\n- d` | `<strong>`, `<em>`, `<ul>` con 2 `<li>` |
  | `renderiza_tabla` | Tabla GFM 2x2 | `<table>` con 2 `<th>` |
  | `tabla_alineada_sin_style_en_linea` | Tabla con `\| :--- \| ---: \|` | Ningún elemento con atributo `style`; `th` con `class="align-left"` y `class="align-right"` |
  | `bloque_de_codigo_sin_cerrar_mientras_llega` | ```` ```py\nprint( ```` | `<pre><code>` sin lanzar ninguna excepción |
  | `entrada_vacia` | `""` | `""` |

### T8 — Adaptador IPC y agrupador de deltas
- **Ficheros/módulos:** `ui/src/lib/chat/api.ts`, `ui/src/lib/chat/batcher.ts`, `ui/src/lib/chat/api.test.ts`, `ui/src/lib/chat/batcher.test.ts`, `ui/src/lib/errors.ts` (solo se exporta `isErrorPayload`)
- **Depende de:** T6
- **Cubre:** CA1, CA5, CA9 (cableado UI ↔ Rust)
- **Subtareas:**
  - [x] T8.1 `createChatApi({ invoke, createChannel })`, con `invoke` y `() => new Channel<ChatEvent>()` de `@tauri-apps/api/core` por defecto:
    - `send(requestId, systemPrompt, messages, onEvent)` crea el `Channel`, asigna `onmessage` y llama a `invoke("chat_send", { requestId, systemPrompt, messages, onEvent: channel })`;
    - si `invoke` rechaza con un `ErrorPayload` (`isErrorPayload` de `ui/src/lib/errors.ts`, que se exporta en esta tarea), llama a `onEvent({ type: "Error", kind: code, message })`;
    - con cualquier otro rechazo, `kind: "Ipc"` y `errorMessage(failure)`.
    - `cancel(requestId)` devuelve `invoke<boolean>("chat_cancel", { requestId })` y propaga el rechazo tal cual.
  - [x] T8.2 `createDeltaBatcher(schedule: (cb) => void, flush: (events) => void)`:
    - acumula los `Delta` y `Reasoning` consecutivos y los fusiona en un solo evento por frame;
    - un evento terminal se entrega inmediatamente, después de vaciar lo pendiente y conservando el orden.

    En producción, `schedule` es `requestAnimationFrame`.
- **Tests unitarios** (con `invoke` y canal falsos; sin `mockIPC`, porque el canal es inyectable):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `api_envio_invoca_chat_send_con_argumentos` | Un `invoke` falso | Una llamada `("chat_send", {requestId: 0, systemPrompt: "S", messages: [...], onEvent: canal})` con el mismo objeto canal (`toBe`) |
  | `api_reenvia_mensajes_del_canal` | El canal falso emite `Delta` | `onEvent` recibe ese `Delta` |
  | `api_rechazo_de_invoke_es_evento_error` | `invoke` rechaza con `{code: "NotReady", message: "El servidor no está listo"}` | `onEvent` llamado una vez con `{type: "Error", kind: "NotReady", message: "El servidor no está listo"}` (`toEqual` exacto, no `toBeDefined`: memoria `aserto-debil`) |
  | `api_rechazo_desconocido_es_evento_error_ipc` | `invoke` rechaza con `new Error("x")` | `{type: "Error", kind: "Ipc", message: "Ha ocurrido un error inesperado."}` |
  | `api_cancel_invoca_chat_cancel` | `cancel(3)` | `("chat_cancel", {requestId: 3})` y devuelve el booleano del `invoke` |
  | `api_cancel_propaga_el_rechazo` | `invoke` rechaza con `ipcError` | `rejects.toBe(ipcError)` (memoria `aserto-por-identidad`) |
  | `agrupador_fusiona_deltas_de_un_frame` | 3 `Delta` antes de que corra `schedule` | 1 `flush` con `Delta "abc"` |
  | `agrupador_respeta_orden_razonamiento_contenido` | `Reasoning "r"`, `Delta "a"`, `Reasoning "s"` | 3 eventos en ese orden (solo se fusionan los consecutivos del mismo tipo) |
  | `agrupador_vacia_pendientes_antes_del_terminal` | `Delta "a"` y `Done` | `flush([Delta "a", Done])` síncrono, sin esperar a `schedule` |
  | `agrupador_programa_una_vez_por_frame` | 5 deltas | `schedule` llamado 1 vez |

### T9 — Store del chat para la sesión
- **Ficheros/módulos:** `ui/src/lib/chat/store.svelte.ts`, `ui/src/lib/chat/store.test.ts`
- **Depende de:** T6, T8
- **Cubre:** CA1, CA5, CA6, CA7
- **Subtareas:**
  - [x] T9.1 La clase `ChatStore({ api, schedule })`, que expone `state` (`$state` con el estado del reducer) y los métodos `send(text)`, `stop()`, `newConversation()` y `setSystemPrompt(text)`:
    - `send` encadena reducer → `api.send` → batcher → `reduce(event)`;
    - `stop` llama a `api.cancel(activeRequestId)` y no cambia el estado: lo cambia el `Cancelled` que llega por el canal;
    - `newConversation` llama a `cancel` si hay una generación activa y después aplica `newConversation`.

    Un rechazo de `cancel` no se propaga como excepción no capturada: se ignora y el estado sigue el ciclo de los eventos.
  - [x] T9.2 `export const chatStore = new ChatStore({ api: createChatApi(), schedule: requestAnimationFrame })`: el singleton de módulo de la sesión.
- **Tests unitarios** (api falsa que guarda el `onEvent` de cada `send`; `schedule` falso que se vacía a mano):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `store_chat_envia_y_acumula_deltas` | `send("Hola")`; `onEvent` de `Delta "Ho"` y `Delta "la"`; se vacía `schedule`; `Done` | Asistente `complete` con `content "Hola"`, `status idle` |
  | `store_chat_envia_prompt_e_historial` | `setSystemPrompt("S")` y `send("Hola")`; después `Done` con `"Buenas"` y `send("Otra")` | Primero `api.send(0, "S", [{role:"user", content:"Hola"}], onEvent)`; en el segundo turno, `api.send(1, "S", [user "Hola", assistant "Buenas", user "Otra"], onEvent)` |
  | `store_chat_detener_llama_a_cancel` | Durante `generating`, `stop()` | `api.cancel(0)` llamado y estado todavía `generating` hasta el `Cancelled` |
  | `store_chat_detener_sin_generacion_no_llama_a_cancel` | `idle`, `stop()` | `api.cancel` no llamado |
  | `store_chat_nueva_conversacion_cancela_la_activa` | `generating` (id 0), `newConversation()` | `api.cancel(0)` llamado, `messages []`; un `Delta` posterior del id 0 no cambia nada |
  | `store_chat_cancel_rechazado_no_rompe` | `api.cancel` rechaza; `stop()` | No hay rechazo no capturado; un `Cancelled` posterior deja el mensaje `stopped` |

### T10 — Pantalla Chat
- **Ficheros/módulos:**
  - `ui/src/views/Chat.svelte` (sustituye al marcador);
  - `ui/src/lib/chat/MessageList.svelte`, `ui/src/lib/chat/MessageBubble.svelte`, `ui/src/lib/chat/Composer.svelte`;
  - `ui/src/views/Chat.test.ts`;
  - `ui/src/app.css` (estilos del chat y clases `align-*`);
  - `ui/eslint.config.js` (excepción acotada de `svelte/no-at-html-tags`, solo si el usuario la aprueba: Pregunta abierta 5).

  La navegación no cambia: `chat` ya está en `SECTIONS` y en `VIEWS`.
- **Depende de:** T7, T9
- **Cubre:** CA1, CA5, CA6, CA7, CA9, CA12 (y CA11 visible)
- **Subtareas:**
  - [x] T10.1 `Chat.svelte`: prop `store?: ChatStore` (por defecto, `chatStore`). Crea `const server = new ServerStore()` y lo arranca en `onMount` (y lo para al desmontar), igual que `Run.svelte`. Se deriva `ready = canChat(server.state)`.
  - [x] T10.2 La vista:
    - campo opcional "Prompt de sistema", plegable;
    - lista de mensajes: usuario como texto plano y asistente con `{@html renderMarkdown(content)}` en `MessageBubble.svelte`;
    - bloque `<details>` "Razonamiento" cuando `reasoning` no está vacío;
    - etiquetas de estado "Detenido", "Interrumpido" y "Error: …";
    - auto-scroll mientras llegan deltas (`scrollTop = scrollHeight` en un `$effect`).

    Sin atributos `style=`: todo va en `app.css` (CSP).
  - [x] T10.3 Compositor: Enter envía y Shift+Enter hace un salto de línea. Mientras `generating`, el botón es Detener. Botón Nueva conversación.
  - [x] T10.4 Deshabilitado con `!ready`, con el aviso "Inicia un modelo en Ejecutar para chatear". Los clics en `a` dentro de los mensajes se interceptan (`preventDefault`) con un `addEventListener("click", …)` sobre el contenedor (vía `bind:this` y `$effect`), no con `onclick` en un `<div>`: así se evitan los avisos de a11y de `svelte-check --fail-on-warnings`.
- **Tests unitarios** (`@testing-library/svelte` + vitest/jsdom. Estado del servidor con `mockTauri({ server_status, server_logs })` y `emit("server://status", …)`, como en `Run.test.ts`. `ChatStore` con la api y el `schedule` falsos de T9):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `vista_chat_deshabilitada_sin_servidor_listo` | `server_status` = `"Stopped"` y luego `{Starting}` | Textarea y Enviar `disabled`; aviso visible |
  | `vista_chat_se_habilita_al_pasar_a_listo` | `"Stopped"` y luego `emit` de `{Ready: {port: 8080}}` | Textarea habilitada y aviso oculto |
  | `vista_chat_muestra_texto_en_streaming` | Listo; enviar "Hola"; la api falsa emite `Delta "**Ho**"`, `Delta "la"` y `Done`; se vacía `schedule` | Burbuja del asistente con `<strong>Ho</strong>la` |
  | `vista_chat_enter_envia_shift_enter_salto` | Enter / Shift+Enter en la textarea | Enter llama a `api.send`; Shift+Enter no |
  | `vista_chat_detener_llama_a_cancel` | Durante `generating`, clic en Detener | `api.cancel(0)` llamado |
  | `vista_chat_nueva_conversacion_vacia` | Historial con 2 mensajes y clic en Nueva conversación | Lista vacía |
  | `vista_chat_muestra_error_y_rehabilita` | La api emite `Error{Interrupted}` tras un delta | Etiqueta "Interrumpido" y textarea habilitada |
  | `vista_chat_razonamiento_plegado` | `Reasoning "pienso"` y `Delta "a"` | `<details>` sin `open` que contiene "pienso" |
  | `vista_chat_clic_en_enlace_no_navega` | Mensaje con `[x](https://e.com)` y clic en el enlace | Evento con `defaultPrevented = true` |
  | `vista_chat_conserva_historial_al_volver` | Montar con un store, enviar, desmontar y volver a montar con el mismo store | Los mensajes siguen ahí |
  | `vista_chat_para_el_server_store_al_desmontar` | Montar y desmontar | `activeListeners("server://status") === 0` |

### T11 — Verificación manual con un llama-server real
- **Ficheros/módulos:** solo `docs/plans/009-chat-streaming.md` (se anotan los resultados)
- **Depende de:** T5, T10
- **Cubre:** comprobación de extremo a extremo de CA1, CA3, CA5, CA9 y CA11 (d)
- **Subtareas:**
  - [x] T11.1 Con un modelo GGUF de **≤ 1 GB** (memoria `fixture-distinto-del-plan`) lanzado desde Ejecutar, en `tauri dev`: enviar "Hola" y ver el streaming; comprobar en la consola de logs del servidor que llega `temperature` del perfil.
  - [x] T11.2 Detener a mitad de respuesta: el texto parcial queda "Detenido" y la consola del servidor deja de generar.
  - [x] T11.3 Parar el servidor desde Ejecutar y volver a Chat: entrada deshabilitada con el aviso; el historial se conserva (o no, según la Pregunta abierta 3).
  - [x] T11.4 Con `ctx-size` 128 y un mensaje largo: se ve el error HTTP del servidor y se puede volver a enviar.
  - [x] T11.5 En `tauri build --debug --no-bundle` (CSP activa): una respuesta con tabla alineada y un enlace no genera avisos de CSP en la consola del webview, y el clic en el enlace no navega.
- **Tests unitarios:** no aplica (tarea de verificación manual; los automáticos están en T1–T10).
- **Resultado (2026-11-29):** el usuario ejecutó la verificación manual en Windows con `tauri dev` y la dio por buena ("todo ok"). Pendiente fuera de este plan: comprobar el IME en macOS (issue #144).

## Fuera de alcance

- Persistir conversaciones en disco, exportarlas o tener varias conversaciones en paralelo.
- Abrir enlaces en el navegador del sistema (`tauri-plugin-opener` con scope `https:`; Pregunta abierta 4).
- Resaltado de sintaxis, botón de copiar en los bloques de código y renderizado LaTeX.
- Editar o regenerar mensajes anteriores.
- Mostrar métricas (`timings`: tokens/s) o el uso de contexto.
- Truncar automáticamente el historial cuando excede `ctx-size`: el error del servidor se muestra tal cual (CA11 d).
- Ajustar `temperature` y `top_p` desde la pantalla Chat (se hace en el perfil de Ejecutar, plan 008).
- Convertir `ServerStore` en un singleton compartido entre Ejecutar y Chat: cada vista crea su instancia.
- Multimodal (`mmproj`), tool calling y varios servidores (MVP §6).
- Usar `POST /v1/chat/completions/control` (`reasoning_end`).

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Cambia el formato de streaming de llama-server (campos del delta, posición de `timings`) | `decode_data` ignora lo desconocido (`Ignore`) y solo depende de `delta.content`, `delta.reasoning_content`, `finish_reason`, `error` y `[DONE]`. Los tests fijan esos contratos. |
| `f32` del perfil serializado con ruido (`0.30000001192092896`) | `ChatRequest` es un struct tipado serializado directamente con `serde_json`, no un `Value`. `servidor_recibe_el_cuerpo_esperado` comprueba el texto literal `"temperature":0.3`. |
| Un proxy del sistema intercepta `127.0.0.1` | `build_http_client()` usa `no_proxy()`, como `HttpHealthProbe` de 008. |
| El servidor se cuelga sin cerrar el socket (no llega ningún trozo y no hay EOF) | Detener siempre funciona (`select!` con el token) y Nueva conversación cancela. No se pone timeout de inactividad porque el procesado del prompt puede tardar minutos legítimamente. |
| El usuario para el servidor a mitad de respuesta | El proceso muere, la conexión se corta y llega `Interrupted` con el texto parcial; la vista se deshabilita al recibir `server://status`. |
| Carrera Nueva conversación → envío inmediato mientras la tarea cancelada aún no ha llamado a `finish` | El registro admite una nueva generación si la activa está cancelada (T3.2), y el `finish` del id antiguo no libera la nueva. |
| Rendimiento: re-renderizar el markdown completo por cada token en respuestas largas | El batcher (T8) limita el render a 1 por frame. Si no basta, se evalúa un render incremental en un plan posterior. |
| XSS por `{@html}` | `html: false` + lista blanca de esquemas + imágenes desactivadas + CSP sin orígenes HTTP ni `unsafe-inline` (CA13). Los tests de T7 incluyen vectores ofuscados. |
| `svelte/no-at-html-tags` rompe el lint y R2 prohíbe `eslint-disable` | Excepción configurada en `eslint.config.js` solo para `MessageBubble.svelte`, con su justificación, si el usuario la aprueba (Pregunta abierta 5). Si no, se aplica la alternativa descrita allí. |
| Avisos de CSP por `style` en las tablas alineadas de markdown-it | Regla `th_open`/`td_open` → clase, cubierta por `tabla_alineada_sin_style_en_linea`. |
| Fuga del registro (una generación que se queda "activa" para siempre si la tarea entra en pánico) | `finish(id)` en un guard `Drop` dentro de `run_generation`; además, `generacion_emite_un_unico_terminal_y_libera_el_registro`. |
| Orden de los eventos entre Channel y la respuesta del `invoke` | La UI no depende de la respuesta de `invoke` para el estado: el ciclo de vida lo marcan solo los eventos del canal, y el `invoke` rechazado se traduce a un `Error` (T8). |
| Tests de red flakys | Servidor TCP en `127.0.0.1:0`, secuenciado con canales y sin `sleep` ni `timeout` (R3; `now_or_never`/`try_recv` para lo que no debe ocurrir). |

## Preguntas abiertas

Las dos primeras de la versión anterior del borrador ya están resueltas en el Contexto ("Integración con 008: nombres reales" y "Lo que ya existe": CSP ya definida, testing-library ya instalada, `markdown-it` 15 con tipos propios).

**Resueltas por el usuario (2026-11-29):** se aprueban las propuestas por defecto de las preguntas 3, 4 y 5 (conservar historial, enlaces que no navegan y excepción de lint en `ui/eslint.config.js` limitada a `MessageBubble.svelte`, aprobada según R2), así como la verificación manual T11.

3. **Conversación al cambiar de modelo:** si el usuario para el servidor y lanza otro modelo, ¿se conserva el historial o se vacía automáticamente? **Propuesta por defecto:** se conserva, con el envío deshabilitado mientras el servidor no esté listo. Es lo que implementa el plan; vaciarlo añadiría una suscripción a `server://status` en `ChatStore`.
4. **Enlaces:** ¿basta con que no naveguen o se quiere abrirlos en el navegador del sistema dentro del MVP? **Propuesta por defecto:** que no naveguen. Abrirlos supondría registrar `tauri_plugin_opener::init()` (la crate ya es una dependencia), añadir `opener:allow-open-url` con scope `https:` a `capabilities/default.json` y una tarea más.
5. **Excepción de lint para `{@html}`:** `svelte/no-at-html-tags` (en `flat/recommended`) marca como error el `{@html}` de `MessageBubble.svelte`, y R2 solo admite excepciones configuradas en la config de ESLint con justificación y aprobación del usuario. **Propuesta por defecto:** un bloque en `ui/eslint.config.js` con `files: ["src/lib/chat/MessageBubble.svelte"]` y `rules: { "svelte/no-at-html-tags": "off" }`, justificado porque el HTML sale de `renderMarkdown` (`html: false`, lista blanca de esquemas, cubierto por T7). Si no se aprueba, la alternativa es asignar `innerHTML` desde un `$effect` sobre un `bind:this`: la seguridad es la misma, pero la excepción queda menos visible.
