# 039 — Eliminar la sección de chat

- **Tipo:** chore
- **Estado:** en curso (aprobado por el usuario el 2026-12-16 con las opciones por defecto de P1–P4)
- **Rama:** chore/039-eliminar-chat
- **Fase del roadmap:** retira la funcionalidad E «Chat mínimo» y la fase 6 «Chat» de [docs/MVP.md](../MVP.md). Resuelve la decisión pendiente 2 del MVP («¿entra el chat o basta con lanzar el servidor y mostrar el endpoint?»): basta con el servidor y el endpoint.

## Objetivo

La app se centra en lo que el usuario quiere usar: buscar y descargar modelos, gestionarlos en la biblioteca, configurar llama.cpp y arrancar o parar `llama-server`. Desaparecen la sección Chat y su historial de conversaciones, y con ellos el código, los tests y las dependencias que solo servían para eso.

## Contexto

### Qué hay hoy (verificado en `main`, `c7ea3e8`)

- **Core** (`crates/core/src/`):
  - `chat/` (`client.rs`, `error.rs`, `mod.rs`, `protocol.rs`, `registry.rs`, `sse.rs`, `test_support.rs`, `types.rs`): cliente HTTP de streaming de `/v1/chat/completions`, decodificador SSE y registro de generaciones. Fuera de `chat/` solo lo usan `history/` y `src-tauri/src/commands/chat.rs`.
  - `history/` (`clock.rs`, `error.rs`, `mod.rs`, `open.rs`, `schema.rs`, `store.rs`, `title.rs`, `types.rs`): historial de conversaciones en SQLite (`history.db`). Lo usan `src-tauri/src/commands/history.rs` y `crates/core/examples/history_bench.rs`.
  - `lib.rs` declara `pub mod chat;` y `pub mod history;`.
  - `Cargo.toml` de core: dependencia `rusqlite` (solo la usa `history/`) y bloque `[[example]] name = "history_bench"`.
  - `server/supervisor.rs`: `RunningServer` y `ServerSupervisor::running()`, con los campos `profile` y `model_file` de `Run` y la función `model_file_name`. Solo los consume el comando `server_running` y, a través de `ServerAppState::running`, `commands/chat.rs` y `commands/history.rs`. El comentario de la línea 67 lo dice: «Servidor en marcha, para quien necesita su endpoint (el chat)».
  - **No son del chat y se mantienen:** `chat_template` y `FALLBACK_CHAT_TEMPLATE` en `config/profile.rs`, `--chat-template` en `server/args.rs`, `tokenizer.chat_template` en `gguf/summary.rs`, `has_chat_template` y `chat_template_included` en `hf/model.rs`, `hf/listing.rs`, `hf/sheet.rs`, `hf/hint.rs` y `hf/service.rs`. Son la plantilla de chat del modelo GGUF y del perfil de `llama-server`, que sigue haciendo falta para servir el modelo a clientes externos.
- **Tauri** (`src-tauri/src/`):
  - `commands/chat.rs` (`chat_send`, `chat_cancel`, `ChatAppState`) y `commands/history.rs` (`history_status`, `history_list`, `history_open`, `history_start_turn`, `history_finish_turn`, `history_discard_turn`, `history_rename`, `history_delete`, `HistoryAppState`, fichero `history.db` en `app_local_data_dir`).
  - `commands.rs`: `pub mod chat;` y `pub mod history;`.
  - `lib.rs`: los 10 comandos en `generate_handler!`, `app.manage(commands::chat::production_state()?)` y `app.manage(commands::history::production_state(&local_data_dir))`, y los tests `ipc_comandos_de_chat_registrados` e `ipc_comandos_de_historial_registrados`.
  - `commands/server.rs`: comando `server_running`, `RunningServerDto`, `serialize_shortest_f32` (solo la usa el DTO), `ServerAppState::running` y los tests `json_running_server_para_la_ui`, `dto_desde_running_server`, `running_sin_servidor_es_none` y `server_running_sin_servidor_es_none`.
  - `Cargo.toml`: `rusqlite` como dependencia de desarrollo (solo la usa un test de `commands/history.rs`).
  - Las menciones a `chat_template` en `commands/hf.rs`, `commands/library.rs` y `commands/profiles.rs` son de la plantilla del modelo y se mantienen.
- **UI** (`ui/src/`):
  - `lib/chat/` (api, batcher, ChatInspector, Composer, format, markdown, MessageBubble, MessageList, running-model, state, store, types, `chat.css` y sus tests), `lib/history/` (api, format, HistoryItem, list, NavChat, persister, test-support, types, `nav-history.css` y sus tests) y `views/Chat.svelte` + `views/Chat.test.ts`. `lib/chat` y `lib/history` dependen el uno del otro y nada fuera de ellos los importa salvo `App.svelte`, `App.test.ts` y `theme.test.ts`.
  - `lib/navigation.ts`: la sección `{ id: "chat", label: "Chat" }`. `INITIAL_SECTION` ya es `"explore"` y la sección activa no se persiste (no hay `localStorage` fuera de un test de HF), así que la vista por defecto no cambia.
  - `App.svelte`: rama especial `NavChat` para la sección `chat`, estado `chatExpanded` e imports de `chatStore`, `historyList` y `Chat`.
  - `App.test.ts`: `muestra_seis_botones_de_navegacion` y el bloque `describe("historial en la barra lateral")` con 7 tests.
  - `theme.test.ts`: imports `chatCss` y `navHistoryCss`, sus líneas en `sin_hex_fuera_de_root`, los bloques `desplegable de conversaciones`, `columna de chat` y `ajuste visual del chat a la maqueta`, y la aserción de `visually_hidden_en_app_css` sobre `chatCss`.
  - `app.css`: `.align-left`, `.align-center` y `.align-right` solo los usa el renderizado Markdown del chat (`lib/chat/markdown.ts`). `.badge` y `.error-message` los usan también Explorar y Ejecutar y se mantienen. `.visually-hidden` lo usa también Ajustes y se mantiene.
  - `lib/server/api.ts` (`serverRunning`), `lib/server/types.ts` (`RunningServerInfo` y su mención en el comentario de cabecera) y `lib/server/api.test.ts` (`api_server_running_invoca_el_comando`): solo los consume `lib/chat/running-model.svelte.ts`.
  - `package.json`: `markdown-it` solo lo usa `lib/chat/markdown.ts`.
  - `eslint.config.js`: excepción `svelte/no-at-html-tags` para `src/lib/chat/MessageBubble.svelte`.
  - **Se mantienen:** el chip «Texto (chat)» de Explorar (describe el tipo de modelo), «Plantilla de chat» en el detalle de la Biblioteca y el campo «Plantilla» del perfil en Ejecutar.
- **Docs:** `docs/MVP.md` (stack, funcionalidad E, árbol de la UI, fase 6 y decisión pendiente 2), `docs/DESARROLLO.md` (benchmark del historial) y `docs/checklist-prueba-mac.md` (paso 14 «Fase 6 (chat)» y paso 16, qué borrar). El diagrama de `docs/architect/` es un artefacto generado y su README ya avisa de que puede estar desfasado (ver Fuera de alcance).
- Los planes cerrados 009, 018 y 027 y su memoria no se tocan: son historia.

### Decisiones del plan

- **D1 — Navegación.** Quedan cinco secciones, en este orden: Explorar, Descargas, Biblioteca, Ejecutar y Ajustes. La vista inicial sigue siendo Explorar (`INITIAL_SECTION` no cambia). `App.svelte` pinta todas las secciones con el mismo botón `nav-section`, sin ramas especiales.
- **D2 — Datos de historial ya guardados.** La app deja de abrir `history.db`, pero **no borra ni migra** `history.db`, `history.db-wal`, `history.db-shm` ni las copias `.bak` que haya en el directorio local de datos del usuario. Así la retirada no destruye datos sin preguntar, y una versión anterior de la app los seguiría leyendo. El paso 16 de `docs/checklist-prueba-mac.md` y una nota en `docs/MVP.md` explican que esos ficheros pueden quedar de versiones anteriores y que se pueden borrar a mano. Ver P2.
- **D3 — `server_running` también se retira.** Su único consumidor es el chat (el inspector y el aviso de cambio de modelo). Por R7 (sin código muerto) se quitan el comando, el DTO, la API y el tipo de la UI, `RunningServer`, `ServerSupervisor::running()`, los campos `profile` y `model_file` de `Run` (quedarían sin leer y clippy fallaría con `dead_code`) y `model_file_name`. `launch` pasa a recibir solo el puerto. El estado del servidor (`server_status`), los logs y el endpoint (`server_endpoint`) no cambian. Ver P1.
- **D4 — Dependencias.** Se quitan `rusqlite` (de core, de las dependencias de desarrollo de `src-tauri` y de `[workspace.dependencies]`) y `markdown-it` (de `ui/package.json`). Se actualizan `Cargo.lock` y `ui/package-lock.json` (R3), con `npm uninstall markdown-it --prefix ui` y con un `cargo check --workspace` sin `--locked` antes de pasar el gate. `tokio-util`, `reqwest`, `futures-util`, `async-trait` y `serde_json` siguen en uso en descargas, runtime, HF y servidor, y se quedan.
- **D5 — Orden de las tareas.** Primero se quita la UI (deja de llamar a los comandos), después los comandos Tauri (dejan de usar core), luego `server_running` y por último los módulos de core y las dependencias. Así cada tarea compila y deja el gate en verde por sí misma. El límite de ~300 líneas por tarea se aplica a las líneas añadidas o modificadas: borrar ficheros enteros no cuenta.

## Criterios de aceptación

- **CA1** — Dada la app arrancada, cuando se mira la barra lateral, entonces hay exactamente 5 botones de sección, en este orden: «Explorar», «Descargas», «Biblioteca», «Ejecutar» y «Ajustes», y no hay ningún botón «Chat» ni «Mostrar conversaciones». Tests: `secciones_en_orden`, `muestra_cinco_botones_de_navegacion`, `app_sin_seccion_chat`.
- **CA2** — Dada la app recién arrancada, entonces la vista activa es Explorar (encabezado `h1` «Explorar» y su botón con `aria-current="page"`). Test: `seccion_inicial_explorar` (sin cambios).
- **CA3** — Dada la app montada, cuando se visitan todas las secciones, entonces la UI no invoca ningún comando cuyo nombre empiece por `chat_` o `history_` ni `server_running`. Test: `app_no_invoca_comandos_retirados`.
- **CA4** — Dado el backend, cuando se invoca `chat_send`, `chat_cancel`, cualquiera de los 8 `history_*` o `server_running`, entonces la respuesta es exactamente el error `"Command <nombre> not found"`. Test: `ipc_comandos_retirados_no_existen`.
- **CA5** — Dado un directorio local de datos con `history.db` y sus ficheros laterales de una versión anterior, cuando arranca la nueva versión, entonces ningún código de la app los abre, modifica ni borra. Comprobación: `rg -n "history\.db|HistoryStore|history::" crates src-tauri ui/src` no devuelve nada.
- **CA6** — Dado el resto de la app, entonces descargar y explorar modelos, la biblioteca, los perfiles (incluida la plantilla de chat del perfil y `--chat-template`), arrancar y parar `llama-server`, sus logs y su endpoint siguen como antes. Comprobación: `node scripts/quality-gate.mjs` en verde, y los tests de esas áreas solo cambian en lo que nombra este plan (la lista de `ipc_comandos_de_servidor_y_perfil_registrados` pierde `server_running`).
- **CA7** — Dado el repositorio, entonces no queda código del chat ni del historial. Comprobaciones:
  - No existen `crates/core/src/chat/`, `crates/core/src/history/`, `crates/core/examples/history_bench.rs`, `src-tauri/src/commands/chat.rs`, `src-tauri/src/commands/history.rs`, `ui/src/lib/chat/`, `ui/src/lib/history/`, `ui/src/views/Chat.svelte` ni `ui/src/views/Chat.test.ts`.
  - `rg -n "lib/chat|lib/history|app_llama_core::(chat|history)|RunningServer|serverRunning" crates src-tauri ui/src ui/eslint.config.js` no devuelve nada.
- **CA8** — Dado el árbol de dependencias, entonces `cargo tree --workspace -i rusqlite` termina con error porque el paquete no existe, `Cargo.lock` no contiene `name = "rusqlite"` ni `name = "libsqlite3-sys"`, y `ui/package.json` y `ui/package-lock.json` no contienen `markdown-it`.
- **CA9** — Dada la documentación, entonces:
  - `docs/MVP.md` no presenta el chat como funcionalidad vigente: la E y la fase 6 aparecen como retiradas en el plan 039, la fila de Persistencia no menciona SQLite y la decisión pendiente 2 aparece resuelta.
  - `docs/DESARROLLO.md` no tiene la fila del benchmark del historial.
  - El paso 14 de `docs/checklist-prueba-mac.md` prueba el endpoint con `curl` contra `/v1/chat/completions`, y el paso 16 menciona los ficheros `history.db*` que pueden quedar de versiones anteriores.
  - Comprobación: `rg -n -i "history_bench|fase 6 \(chat\)|historial del chat" docs/MVP.md docs/DESARROLLO.md docs/checklist-prueba-mac.md` no devuelve nada.
- **CA10** — Dada cada tarea terminada, entonces `node scripts/quality-gate.mjs` está en verde (R1).

## Tareas

### T1 — UI: quitar la sección Chat, su vista y el historial
- **Ficheros/módulos:** `ui/src/lib/navigation.ts`, `ui/src/lib/navigation.test.ts`, `ui/src/App.svelte`, `ui/src/App.test.ts`, `ui/src/theme.test.ts`; se borran `ui/src/views/Chat.svelte`, `ui/src/views/Chat.test.ts`, `ui/src/lib/chat/` y `ui/src/lib/history/` enteros.
- **Depende de:** —
- **Cubre:** CA1, CA2, CA3 y parte de CA7
- **Subtareas:**
  - [x] T1.1 Tests primero: actualizar `navigation.test.ts` y `App.test.ts` según la tabla (en rojo con el código actual).
  - [x] T1.2 Quitar `{ id: "chat", label: "Chat" }` de `SECTIONS`.
  - [x] T1.3 `App.svelte`: quitar los imports de `chatStore`, `NavChat`, `historyList` y `Chat`, la entrada `chat` de `VIEWS`, `chatExpanded` y la rama `{#if section.id === "chat"}`. Todas las secciones usan el mismo `<button class="nav-section">`.
  - [x] T1.4 Borrar `views/Chat.svelte`, `views/Chat.test.ts`, `lib/chat/` y `lib/history/`.
  - [x] T1.5 `App.test.ts`: borrar el bloque `describe("historial en la barra lateral")` entero y el import de `./lib/history/test-support`.
  - [x] T1.6 `theme.test.ts`: quitar los imports `chatCss` y `navHistoryCss`, sus dos líneas en `sin_hex_fuera_de_root`, los bloques `describe("desplegable de conversaciones")`, `describe("columna de chat")` y `describe("ajuste visual del chat a la maqueta")`, y la línea `expect(ruleBody(chatCss, ".visually-hidden")).toBe("")` de `visually_hidden_en_app_css`. El resto de ese test se queda.
  - [x] T1.7 Comprobar que `rg -n "lib/chat|lib/history|views/Chat" ui/src` solo encuentra `ui/eslint.config.js`, que se limpia en T2.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `secciones_en_orden` (modificado) | `SECTIONS.map(s => s.id)` | `["explore", "downloads", "library", "run", "settings"]` |
  | `secciones_con_etiqueta_en_espanol` (modificado) | `SECTIONS.map(s => s.label)` | `["Explorar", "Descargas", "Biblioteca", "Ejecutar", "Ajustes"]` |
  | `etiqueta_de_seccion` (modificado) | `sectionLabel("settings")` | `"Ajustes"` (antes usaba `"chat"`, que ya no es un `SectionId`) |
  | `ids_de_seccion_invalidos` (modificado) | se añade `"chat"` a la lista | `isSectionId("chat") === false`, y el resto sigue en `false` |
  | `seccion_inicial_es_explorar` (sin cambios) | `INITIAL_SECTION` | `"explore"` |
  | `muestra_cinco_botones_de_navegacion` (renombra `muestra_seis_botones_de_navegacion`) | `render(App)` | los botones `.nav-section` son 5 y sus textos son `["Explorar", "Descargas", "Biblioteca", "Ejecutar", "Ajustes"]` (literal, no derivado de `SECTIONS`) |
  | `app_sin_seccion_chat` | `render(App)` | dentro de `nav`, `queryByRole("button", { name: "Chat" })` y `queryByRole("button", { name: "Mostrar conversaciones" })` son `null`; `nav.textContent` no contiene `"Chat"` |
  | `app_no_invoca_comandos_retirados` | `mockTauri` con rutas `library_list: () => []`, `library_models_dir: () => ({ path: "C:\\m", is_default: true })`, `server_status: () => "Stopped"` y `server_logs: () => ({ lines: [], dropped: 0 })`; `render(App)`; clic en cada botón de sección, esperando su `h1` | `tauri.calls.filter(c => c.cmd.startsWith("chat_") \|\| c.cmd.startsWith("history_") \|\| c.cmd === "server_running")` es `[]` |
  | `seccion_inicial_explorar`, `navega_a_cada_seccion`, `click_en_la_activa_no_cambia` (sin cambios) | — | siguen en verde con 5 secciones |
  | `visually_hidden_en_app_css` (modificado) | `app.css` | sigue con `position: absolute`, `width: 1px`, `height: 1px`, `clip-path: inset(50%)` y sin `overflow`; sin la aserción sobre `chatCss` |

### T2 — UI: dependencias y estilos que solo usaba el chat
- **Ficheros/módulos:** `ui/package.json`, `ui/package-lock.json`, `ui/eslint.config.js`, `ui/src/app.css`, `ui/src/theme.test.ts`
- **Depende de:** T1
- **Cubre:** CA8 (parte UI) y parte de CA7
- **Subtareas:**
  - [x] T2.1 Test primero: `app_css_sin_alineaciones_de_markdown` (en rojo con el `app.css` actual).
  - [x] T2.2 Quitar `.align-left`, `.align-center` y `.align-right` de `app.css`.
  - [x] T2.3 `npm uninstall markdown-it --prefix ui`, que actualiza `package.json` y `package-lock.json`.
  - [x] T2.4 Quitar de `eslint.config.js` el bloque de la excepción `svelte/no-at-html-tags` para `src/lib/chat/MessageBubble.svelte`, con su comentario. Así ningún fichero queda con permiso para `{@html}`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `app_css_sin_alineaciones_de_markdown` | `ruleBody(appTopLevel, sel)` para `.align-left`, `.align-center` y `.align-right` | `""` en los tres; y `ruleBody(appTopLevel, ".badge")` y `ruleBody(appTopLevel, ".error-message")` no son `""` (siguen en uso) |
- **Comprobaciones:** `rg -n "markdown-it" ui/package.json ui/package-lock.json` y `rg -n "lib/chat" ui/eslint.config.js` no devuelven nada; `npm --prefix ui run lint` en verde.

### T3 — Tauri: quitar los comandos de chat e historial
- **Ficheros/módulos:** `src-tauri/src/lib.rs`, `src-tauri/src/commands.rs`, `src-tauri/Cargo.toml`, `Cargo.lock`; se borran `src-tauri/src/commands/chat.rs` y `src-tauri/src/commands/history.rs`.
- **Depende de:** T1
- **Cubre:** CA4 (chat e historial) y parte de CA5 y CA7
- **Subtareas:**
  - [x] T3.1 Test primero: `ipc_comandos_retirados_no_existen` con los 10 comandos (en rojo: hoy están registrados).
  - [x] T3.2 `lib.rs`: quitar `chat_send`, `chat_cancel` y los 8 `history_*` de `generate_handler!`, y las dos llamadas `app.manage(commands::chat::…)` y `app.manage(commands::history::…)` de `setup`.
  - [x] T3.3 Borrar los tests `ipc_comandos_de_chat_registrados` e `ipc_comandos_de_historial_registrados`.
  - [x] T3.4 `commands.rs`: quitar `pub mod chat;` y `pub mod history;`, y borrar los dos ficheros.
  - [x] T3.5 Quitar `rusqlite.workspace = true` de `[dev-dependencies]` de `src-tauri/Cargo.toml` y actualizar `Cargo.lock` (core aún lo usa hasta T5).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `ipc_comandos_retirados_no_existen` | `invoke(c)` para `c` en `chat_send`, `chat_cancel`, `history_status`, `history_list`, `history_open`, `history_start_turn`, `history_finish_turn`, `history_discard_turn`, `history_rename` y `history_delete` | `Err(json!(format!("Command {c} not found")))` en cada uno, con el nombre del comando en el mensaje del `assert_eq!` |
  | `ipc_comandos_de_servidor_y_perfil_registrados` (sin cambios en esta tarea) | — | sigue en verde |
  | `ipc_comando_desconocido_falla`, `ipc_app_info_responde`, `csp_no_permite_http_directo` (sin cambios) | — | siguen en verde |

### T4 — Quitar `server_running` y la vista del servidor en marcha
- **Ficheros/módulos:** `src-tauri/src/commands/server.rs`, `src-tauri/src/lib.rs`, `crates/core/src/server/supervisor.rs`, `crates/core/src/server/mod.rs`, `ui/src/lib/server/api.ts`, `ui/src/lib/server/api.test.ts`, `ui/src/lib/server/types.ts`
- **Depende de:** T1, T3
- **Cubre:** CA4 (`server_running`), parte de CA6 y CA7
- **Subtareas:**
  - [x] T4.1 Tests primero: añadir `server_running` a la lista de `ipc_comandos_retirados_no_existen` y quitarlo de `ipc_comandos_de_servidor_y_perfil_registrados`.
  - [x] T4.2 `lib.rs`: quitar `commands::server::server_running` de `generate_handler!`.
  - [x] T4.3 `commands/server.rs`: quitar el comando `server_running`, `RunningServerDto`, su `impl From<RunningServer>`, `serialize_shortest_f32`, `ServerAppState::running`, el import de `RunningServer` y los tests `json_running_server_para_la_ui`, `dto_desde_running_server`, `running_sin_servidor_es_none` y `server_running_sin_servidor_es_none`.
  - [x] T4.4 `supervisor.rs`: quitar `RunningServer`, `ServerSupervisor::running()`, los campos `profile` y `model_file` de `Run`, y `model_file_name`. `launch(process, port: u16)` en lugar de `launch(process, profile, model_file)`; `start` le pasa `profile.port`. Quitar los tests `running_expone_puerto_y_perfil`, `nombre_de_fichero_del_modelo` y `running_expone_el_fichero_del_modelo`. `server/mod.rs`: quitar `RunningServer` del `pub use`.
  - [x] T4.5 UI: quitar `serverRunning` de `lib/server/api.ts` (con el import de `RunningServerInfo`), `RunningServerInfo` de `lib/server/types.ts`, `json_running_server_para_la_ui` del comentario de cabecera de `types.ts`, y el test `api_server_running_invoca_el_comando` de `api.test.ts`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `ipc_comandos_retirados_no_existen` (ampliado) | además, `invoke("server_running")` | `Err(json!("Command server_running not found"))` |
  | `ipc_comandos_de_servidor_y_perfil_registrados` (modificado) | `server_start`, `server_stop`, `server_status`, `server_logs`, `server_endpoint`, `profile_get`, `profile_save` y `profile_reset` | ninguno responde `"Command … not found"` |
  | Tests existentes de `supervisor.rs` de arranque, parada, estado, sondeo de salud en el puerto del perfil y logs | sin cambios | siguen en verde: prueban que `launch` con solo el puerto sondea el mismo puerto que antes |
  | `app_no_invoca_comandos_retirados` (T1) | — | sigue en verde |

### T5 — Core: quitar los módulos `chat` e `history`, el benchmark y `rusqlite`
- **Ficheros/módulos:** `crates/core/src/lib.rs`, `crates/core/Cargo.toml`, `Cargo.toml` (workspace), `Cargo.lock`; se borran `crates/core/src/chat/`, `crates/core/src/history/` y `crates/core/examples/history_bench.rs`.
- **Depende de:** T3, T4
- **Cubre:** CA5, CA7 y CA8 (parte Rust)
- **Subtareas:**
  - [x] T5.1 `lib.rs`: quitar `pub mod chat;` y `pub mod history;`, y borrar los dos directorios.
  - [x] T5.2 Borrar `examples/history_bench.rs` y el bloque `[[example]] name = "history_bench"` de `crates/core/Cargo.toml`. Si `crates/core/examples/` queda vacío, desaparece con él.
  - [x] T5.3 Quitar `rusqlite.workspace = true` de `crates/core/Cargo.toml` y la línea `rusqlite = …` de `[workspace.dependencies]`. Actualizar `Cargo.lock` con `cargo check --workspace` (sin `--locked`) y comprobar que el gate pasa con `--locked`.
  - [x] T5.4 Comprobar que `tokio-util`, `reqwest`, `futures-util`, `async-trait` y `serde_json` siguen en uso fuera de los módulos borrados (`rg -n "tokio_util|futures_util|async_trait" crates/core/src`) y no tocarlos. Excepción: de `reqwest` se quitaron las features `json` y `stream` del workspace, porque solo las usaba el chat (`.json(request)` y `bytes_stream()`); descargas y `hf` usan `response.chunk()`.
- **Tests unitarios:** no se añaden. La tarea solo borra módulos con sus propios tests y una dependencia, y no hay comportamiento nuevo que probar. La protección contra regresiones son CA4 (`ipc_comandos_retirados_no_existen`) y CA3 (`app_no_invoca_comandos_retirados`), más estas comprobaciones deterministas:
  | Comprobación | Orden | Resultado esperado |
  |---|---|---|
  | `rusqlite` fuera del grafo | `cargo tree --workspace -i rusqlite` | termina con error: el paquete no existe |
  | Lock limpio | `rg -n 'name = "(rusqlite\|libsqlite3-sys)"' Cargo.lock` | sin resultados |
  | Sin restos en el código | `rg -n "app_llama_core::(chat\|history)\|crate::(chat\|history)\|history\.db" crates src-tauri` | sin resultados |
  | Plantilla de chat intacta | `cargo test -p app-llama-core` | siguen en verde los tests de `config/profile.rs`, `server/args.rs` (`--chat-template`) y `gguf/summary.rs` (`plantilla_de_chat_*`) |

### T6 — Documentación
- **Ficheros/módulos:** `docs/MVP.md`, `docs/DESARROLLO.md`, `docs/checklist-prueba-mac.md`
- **Depende de:** T5
- **Cubre:** CA9 y la documentación de D2
- **Subtareas:**
  - [ ] T6.1 `docs/MVP.md`:
    - Fila Persistencia: «TOML/JSON para ajustes, perfiles, biblioteca y descargas», sin SQLite ni el enlace al plan 027.
    - Nota de la alternativa nativa: quitar «y chat».
    - Funcionalidad E: «**E. Chat mínimo — retirado** ([plan 039](plans/039-eliminar-chat.md)). La app no incluye chat. Para probar un modelo se usa el endpoint compatible con OpenAI desde cualquier cliente externo (ver D). Las versiones anteriores guardaban el historial en `history.db` (con `-wal`, `-shm` y copias `.bak`) en el directorio local de datos. La app ya no lo lee ni lo borra, y se puede eliminar a mano.»
    - Árbol: `Explorar · Descargas · Biblioteca · Ejecutar · Ajustes`.
    - Fase 6 de la tabla: «Chat — retirada en el plan 039».
    - Decisión pendiente 2: «Resuelta (plan 039): basta con lanzar el servidor y mostrar el endpoint.»
  - [ ] T6.2 `docs/DESARROLLO.md`: quitar la fila «Benchmark del historial (fuera del gate)».
  - [ ] T6.3 `docs/checklist-prueba-mac.md`:
    - Paso 14: «**14. Fase 6 (endpoint).** Con el servidor listo, ejecutar `curl http://127.0.0.1:<puerto>/v1/chat/completions -H "Content-Type: application/json" -d '{"messages":[{"role":"user","content":"Hola"}]}'`. *Esperado:* respuesta JSON con `choices[0].message.content` no vacío.»
    - Paso 16, en «Qué borrar»: añadir que, si se usó una versión anterior con chat, el directorio puede contener `history.db`, `history.db-wal`, `history.db-shm` y sus `.bak`, que también se borran.
- **Tests unitarios:** no aplica (solo documentación). Comprobaciones:
  | Comprobación | Orden | Resultado esperado |
  |---|---|---|
  | Sin restos del chat como funcionalidad vigente | `rg -n -i "history_bench\|fase 6 \(chat\)\|historial del chat" docs/MVP.md docs/DESARROLLO.md docs/checklist-prueba-mac.md` | sin resultados |
  | Datos antiguos documentados | `rg -n "history\.db" docs/MVP.md docs/checklist-prueba-mac.md` | al menos una línea en cada fichero |
  | Gate | `node scripts/quality-gate.mjs` | verde (incluye el escaneo de patrones y secretos de `docs/`) |

## Fuera de alcance

- Borrar, migrar o exportar los `history.db*` que ya existan en disco (D2). Si se quiere una opción «borrar datos del chat antiguo» en Ajustes, irá en otro plan (P2).
- Regenerar el diagrama de `docs/architect/` (componente «Cliente de chat», conexiones `tauri-chat` y `chat-llama`). Es un artefacto generado con la skill `archify` y su README ya avisa de que puede estar desfasado. Se propone una issue o un plan aparte (P3).
- Editar los planes cerrados 009, 018 y 027 o su memoria en `docs/memory/`.
- Cambiar los perfiles: `chat_template`, temperatura y top_p se quedan porque configuran `llama-server` para los clientes externos.
- Cambiar el filtro «Texto (chat)» de Explorar o el criterio de modelos de chat de HF (`TEXT_PIPELINE_TAGS`, `has_chat_template`).
- Aplicar los ajustes recomendados al perfil o soportar imágenes (#60).

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Se borra algo compartido que usaba otra sección (p. ej. `.badge`, `.error-message`, `.visually-hidden` o `ServerStore`). | Se ha comprobado uso por uso (ver Contexto). `app_css_sin_alineaciones_de_markdown` fija que `.badge` y `.error-message` siguen, y `visually_hidden_en_app_css` que `.visually-hidden` sigue. svelte-check y clippy con `-D warnings` fallan si queda un import roto o un campo sin leer. |
| Se confunde la plantilla de chat del modelo con el chat de la app y se rompe el perfil o `--chat-template`. | El Contexto separa explícitamente lo que se mantiene, y T5 incluye como comprobación los tests de `profile.rs`, `args.rs` y `summary.rs`. |
| `Cargo.lock` o `package-lock.json` sin actualizar: el gate usa `--locked` y `npm ci`, y fallaría en CI. | T2.3 usa `npm uninstall`; T3.5 y T5.3 regeneran el lock y comprueban `cargo tree --workspace -i rusqlite`. |
| El usuario pierde de vista sus conversaciones antiguas. | No se borran (D2); la nota de MVP y la checklist dicen dónde están. Una versión anterior de la app las sigue leyendo. |
| Los tests de `App.test.ts` con singletons de módulo (`vi.resetModules`) dependían del chat. | Se borra el bloque entero que los necesitaba; los tests que quedan no usan singletons del chat. |
| Al quitar `Run.profile`, el sondeo de salud deja de usar el puerto correcto. | `launch` recibe `profile.port` explícito; los tests existentes del sondeo y del arranque en `supervisor.rs` lo cubren sin cambios. |
| Commits de tipo `chore` o `refactor` no publican release (R9), así que la retirada no llegaría a los usuarios hasta el siguiente `feat`. | P4. |

## Preguntas abiertas

- **P1 — `server_running`.** Solo lo usaba el chat. Por defecto se elimina en T4 (R7, sin código muerto). Si se quiere conservar para un uso futuro (p. ej. mostrar en Ejecutar con qué modelo está arrancado el servidor), T4 se reduce a quitar el comentario «(el chat)» de `supervisor.rs` y la API de la UI queda sin consumidor, lo que choca con R7.
- **P2 — Historial antiguo en disco.** Por defecto no se borra ni se migra, solo se deja de usar y se documenta (D2). ¿Se prefiere que la app lo borre al arrancar o un botón en Ajustes para borrarlo? Cualquiera de las dos sería otro plan.
- **P3 — Diagrama de arquitectura.** Por defecto se abre una issue para regenerarlo con `archify` en otro cambio. ¿Se prefiere incluirlo en este plan como T7?
- **P4 — Tipo de commit y release.** La rama es `chore/039-eliminar-chat`, pero quitar una sección visible cambia la app para el usuario. Propuesta por defecto: commit de T1 como `feat(ui)!: retira la sección de chat` (mientras la versión sea `0.x`, publica una minor con la retirada señalada), T2 y T5 como `build`/`refactor`, T3 y T4 como `refactor`, y T6 como `docs`. Alternativa: todo `chore`/`refactor`, sin release hasta el siguiente `feat`.
