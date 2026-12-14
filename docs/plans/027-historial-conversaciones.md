# 027 — Historial de conversaciones del chat (SQLite)

- **Tipo:** feature
- **Estado:** hecho
- **Rama:** feat/027-historial-conversaciones
- **Fase del roadmap:** posterior al MVP. Amplía la funcionalidad E (Chat) de [docs/MVP.md](../MVP.md) y concreta el «SQLite más adelante si hace falta» de la fila Persistencia (MVP §1). La justificación está en [Decisión de motor](#decisión-de-motor).

## Objetivo

Que el usuario no pierda sus conversaciones al cerrar la app. Cada conversación del chat se guarda sola y se puede reabrir desde la barra lateral (desplegable "Chat") para seguir donde se dejó: el modelo recibe el mismo contexto. También se puede renombrar o borrar.

## Contexto

### Qué hay hoy (planes 009 y 018, hechos)

- **Rust, `crates/core/src/chat/`:** `types.rs` (`Role` en minúsculas, `ChatMessage { role, content }`, `Timings { prompt_n, cache_n, predicted_n: u32, predicted_ms: u64 }` con solo `Serialize`, `ChatEvent`), `protocol.rs`, `client.rs` (`stream_chat`), `registry.rs`, `sse.rs`, `error.rs`. **Nada se escribe a disco**: el CA7 de 009 lo exigía y este plan lo revoca de forma explícita.
- **`src-tauri/src/commands/chat.rs`:** `chat_send(request_id, system_prompt, messages, sampling, on_event: Channel<ChatEvent>)` recibe de la UI el historial completo y lo reenvía tal cual. `chat_cancel(request_id)`. **Este plan no cambia `chat.rs`**: la persistencia va en comandos aparte.
- **`src-tauri/src/commands/server.rs`:** `ServerAppState::running() -> Option<RunningServer>`, con `RunningServer { port, ready, profile, model_file }`. `model_file` es el nombre del fichero GGUF, no la ruta.
- **`src-tauri/src/lib.rs`:** `register()` con `generate_handler!` y `setup` con `production_state(...)?` por área, sobre `app.path().app_local_data_dir()`, donde ya viven ajustes, descargas, biblioteca y perfiles. Patrón `run_blocking` + `spawn_blocking` en `commands/library.rs`. Tests `ipc_comandos_*_registrados`.
- **Persistencia actual:** `crates/core/src/config/json_file.rs`. Un JSON ilegible se conserva como `<name>.bak` y la app arranca limpia. Este plan sigue la misma política para una BD corrupta.
- **Reloj:** `crates/core/src/download/clock.rs` (`Clock`, monotónico, con `FakeClock`). Para fechas de pared hace falta un reloj nuevo, también inyectable (R3).
- **Navegación:**
  - `ui/src/lib/navigation.ts`: `SECTIONS` (`explore`, `downloads`, `library`, `run`, `chat`, `settings`), `INITIAL_SECTION = "explore"` y `sectionLabel`.
  - `ui/src/App.svelte`: `div.shell` con `nav aria-label="Secciones"`, un `button` por sección (`aria-current="page"` en la activa) y `main`, que monta la vista activa con `onNavigate`.
  - CSS de `nav` en `ui/src/app.css`: `width: 12rem`, `padding: 1rem`, flex en columna; `nav button` con `min-height: 44px` y `text-align: left`; `nav button[aria-current="page"]` resaltado.
  - `ui/src/App.test.ts`: `navigationButtons()` toma **todos** los `button` del `nav` y `muestra_seis_botones_de_navegacion` espera exactamente las 6 etiquetas.
  - `ui/src/theme.test.ts`: `chat_no_toca_el_sidebar`, `ejecutar_no_toca_el_sidebar` y `ajustes_no_toca_el_sidebar` impiden que el CSS de una sección redefina `nav`, `nav button`, `.shell` o `main`.
- **UI del chat, `ui/src/lib/chat/`:**
  - `state.ts`: reducer puro. `Msg { id, role, content, reasoning, state, timings, finishReason, error? }`, con `MsgState = complete | streaming | stopped | interrupted | error`. `ChatState { messages, status, activeRequestId, nextRequestId, systemPrompt, contextUsed, temperature, maxTokens }`. `toRequestMessages` recorre los mensajes **por pares** (user, assistant).
  - `store.svelte.ts`: `ChatStore({ api, schedule })` y el singleton `chatStore`, que sobrevive a desmontar la vista. `newConversation` cancela la generación activa y vacía el chat. El `systemPrompt` es global de la sesión y sobrevive a "Nueva conversación".
  - `running-model.svelte.ts`: `RunningModel.info` (`model_file`…), que se obtiene de `server_running`.
  - `ui/src/views/Chat.svelte`: `div.chat` con `section.chat-main` (cabecera con `h1` y "Nueva conversación", `MessageList`, alerta y `Composer`) y `ChatInspector`. Su CSS está en `ui/src/lib/chat/chat.css`, y `theme.test.ts` fija su geometría.
  - Tests de IPC: `mockTauri` y `settle` en `ui/src/lib/library/test-support.ts`, y `mockIPC` en `App.test.ts`.

### Decisión de motor

**Decisión:** SQLite embebido con el crate [`rusqlite`](https://crates.io/crates/rusqlite) **0.44.0** (verificado en crates.io el 2026-12-14; MSRV 1.89, y el repo fija 1.100). Se declara con `default-features = false, features = ["bundled", "cache"]`:
- `bundled` compila SQLite desde el código fuente, así que no se depende del SQLite del sistema y el comportamiento es igual en Windows y macOS;
- `cache` aporta `prepare_cached`;
- así no entra la feature por defecto `ffi-sqlite-wasm-rs`, que no hace falta.

El acceso a datos vive en Rust (`crates/core/src/history/`, sin Tauri) y se expone con comandos Tauri. La UI nunca escribe SQL. El resto de la persistencia (ajustes, perfiles, índice de la biblioteca y descargas) sigue en JSON y no se migra.

**Por qué hace falta una BD.** El historial del chat es el primer dato de la app que crece sin límite: cientos de conversaciones con decenas o miles de mensajes, que hay que listar por fecha, abrir por conversación y actualizar turno a turno. Con el patrón `json_file`, cada turno reescribiría el JSON entero: el coste crece con el historial y un fallo a mitad pone en riesgo el fichero completo.

**Argumento central.** El cuello de botella del chat es la inferencia del modelo (decenas de tokens por segundo), no la BD. El historial hace pocas escrituras y pequeñas: una transacción al empezar el turno y otra al terminarlo. SQLite en WAL las resuelve en microsegundos o milisegundos, y además ofrece transacciones, índices y consultas ordenadas sin código propio.

**Alternativas descartadas:**

| Alternativa | Tipo | Motivo del descarte |
|---|---|---|
| `tauri-plugin-sql` (sqlx por debajo) | SQLite expuesto al webview | El SQL viviría en TypeScript, habría que abrir permisos en `capabilities/` y la lógica no se podría probar en Rust con una BD en memoria. Contradice el MVP §3: `core` contiene la lógica y la UI solo llama a comandos. |
| `sqlx` directo | SQLite async | Es una capa async sobre un motor síncrono, sus macros comprueban las consultas contra una BD real al compilar (o piden datos *offline*) y arrastra muchas más dependencias, sin ventaja para escrituras pequeñas y locales. |
| `redb` | KV embebido en Rust puro | Solo es clave-valor. Listar conversaciones por fecha y mensajes por conversación obligaría a mantener índices secundarios a mano, en cada escritura y con su propia consistencia. |
| `sled` | KV embebido en Rust puro | Mantenimiento parado (la 1.0 lleva años en alfa) y formato en disco inestable entre versiones. |
| `heed` (LMDB) | KV embebido (C) | El mismo problema de índices a mano que `redb`, más un mapa de memoria con tamaño máximo que hay que fijar y ampliar. |
| RocksDB (`rust-rocksdb`) | KV LSM (C++) | También es KV con índices a mano, y su compilación en C++ alarga mucho el build en CI y en local para un volumen de datos que no lo justifica. |
| DuckDB | SQL columnar embebido | Está orientado a análisis (lecturas masivas por columnas), no a muchas escrituras pequeñas y transaccionales como las de un chat. Su binario es grande. |
| libSQL / Limbo (Turso) | Reescrituras o *forks* de SQLite | Aún inmaduros para guardar datos que el usuario espera conservar: la API y el formato siguen cambiando y tienen poca trayectoria en escritorio. |
| Seguir con JSON (`json_file`) | Fichero JSON | Cada turno reescribe el fichero entero (coste lineal con el historial), sin índices ni escrituras atómicas por turno. |

**Consecuencias:**
- Hace falta un compilador de C. Ya lo exigen los prerrequisitos de Tauri (MSVC Build Tools en Windows, [docs/DESARROLLO.md](../DESARROLLO.md)), y la CI ya lo tiene.
- El build en frío tarda algo más, porque compila `sqlite3.c`, pero solo una vez por caché.
- Con WAL aparecen `history.db-wal` y `history.db-shm` junto a `history.db`. La copia de seguridad que se hace ante una corrupción los incluye.
- Con `synchronous=NORMAL` en WAL, un corte de corriente puede perder la última transacción confirmada, pero no corrompe la BD. Se acepta para un historial de chat.
- El esquema se versiona con `PRAGMA user_version`. Una BD de una versión más nueva de la app no se toca.

### Diseño

#### D1 — Dónde se persiste: la UI orquesta, Rust guarda

La UI ya es la dueña del estado del chat: el reducer decide el estado final de cada mensaje y `retry` reescribe el último turno. Persistir dentro de `chat_send` obligaría a duplicar esa lógica en Rust y a cambiar un comando estable. Por eso:
- `chat_send` y `chat_cancel` **no cambian**.
- El `ChatStore` llama a comandos `history_*` en momentos fijos (D5), a través de una cola en serie (`TurnPersister`, D6).
- Toda la lógica de datos (SQL, transacciones, título y validación) está en Rust y se prueba con SQLite en memoria.

#### D2 — Fichero y ajustes de conexión

- **Ruta:** `<app_local_data_dir>/history.db`, construida con `Path::join` (R3). El directorio se crea con `create_dir_all` antes de abrir.
- **Antes de abrir**, si `history.db` existe, no está vacío y su cabecera no es `SQLite format 3\0`, se respalda sin abrirlo (D9).
- **Al abrir**, en este orden (el de `prepare_connection` en `open.rs`):
  1. `busy_timeout` configurable: 2000 ms en producción y 0 ms en los tests;
  2. `PRAGMA quick_check` (D9);
  3. comprobación de versión (`ensure_supported_version`): `user_version` mayor que `MIGRATIONS.len()` → `NewerSchema`;
  4. `PRAGMA journal_mode = WAL`;
  5. `PRAGMA synchronous = NORMAL`;
  6. `PRAGMA foreign_keys = ON`;
  7. `PRAGMA locking_mode = EXCLUSIVE` y **adquisición efectiva** del bloqueo (D2.1);
  8. migraciones (D3);
  9. reparación de los mensajes en `streaming` (D8).
- **Por qué las comprobaciones de solo lectura van antes de WAL.** `journal_mode = WAL` escribe en el fichero: cambia los bytes de versión de lectura y escritura de la cabecera (18 y 19) y crea `-wal` y `-shm`. Una BD de una versión más nueva de la app, o una corrupta que hay que respaldar, debe quedar intacta. Por eso `quick_check` y la comprobación de versión se hacen antes, sobre el modo de diario que tenga el fichero; lo comprueba `bd_de_version_mas_nueva_no_se_toca`, que compara los bytes.

#### D2.1 — Una sola instancia con acceso: `locking_mode = EXCLUSIVE` (issue #277)

**Problema.** Con WAL y el modo de bloqueo normal, una segunda instancia de la app abre `history.db` sin recibir `Busy`. Al arrancar, su reparación (D8) marca como `error` el `assistant` en `streaming` que la primera instancia sigue generando, y el `finish_turn` posterior de la primera falla con `InvalidTurn`. Además, las dos instancias podrían migrar a la vez (issue #273).

**Decisión.**
- `PRAGMA locking_mode = EXCLUSIVE` se activa **después** de `journal_mode = WAL`, de `synchronous` y de `foreign_keys`.
- El modo exclusivo no bloquea nada hasta el primer acceso que pide el bloqueo de escritura. Por eso, antes de migrar y reparar, el bloqueo se adquiere de forma efectiva con `BEGIN IMMEDIATE` + `COMMIT`. Si el test `bloqueo_se_adquiere_sin_escrituras_pendientes` demuestra que no basta, se usa una escritura inocua dentro de esa transacción, como reescribir `user_version` con su propio valor. Si el bloqueo no se consigue → `Busy`, sin migrar ni reparar.
- La conexión retiene el bloqueo durante toda la sesión, hasta que se cierra. Cualquier otra conexión, de otro proceso o del mismo, recibe `Busy` (con `busy_timeout` de 2000 ms en producción, tras esperar ese tiempo).
- **Consecuencias:**
  - una segunda instancia de la app arranca con el historial **no disponible** (D9): el chat funciona sin guardar y ve los avisos de D11, mientras la primera sigue guardando con normalidad;
  - las migraciones y la reparación solo se ejecutan con el bloqueo en mano, lo que resuelve #273;
  - con la app abierta, ninguna herramienta externa puede leer `history.db`.
- **`-shm`:** SQLite solo prescinde del `-shm` compartido si el modo exclusivo está activo **antes** del primer acceso en WAL. Aquí WAL se activa antes (paso 4), así que el `-shm` puede seguir existiendo en disco; con el bloqueo exclusivo solo lo usa esta conexión. No cambia nada del plan: el respaldo por corrupción (D9) ya trata `-wal` y `-shm` como opcionales.
- **Fuera de alcance:** una instancia única de la app (por ejemplo con `tauri-plugin-single-instance`, que llevaría al usuario a la ventana ya abierta). Queda como posible plan futuro.
- **Conexión:** una sola `Connection` por proceso, en un `Arc<Mutex<HistoryStore>>`. Los comandos son `async` y ejecutan cada operación con `tauri::async_runtime::spawn_blocking`, nunca en el hilo principal (el mismo patrón que `run_blocking` en `library.rs`).
- **Consultas:** todas usan `prepare_cached`.

#### D3 — Esquema v1 y migraciones

Las migraciones son un array ordenado `MIGRATIONS: &[&str]` en `history/schema.rs`, y `PRAGMA user_version` indica cuántas se han aplicado.
- Cada migración pendiente se aplica en **su propia transacción**, junto con `PRAGMA user_version = n`.
- Si `user_version > MIGRATIONS.len()`, la BD es de una versión más nueva de la app: devuelve `HistoryError::NewerSchema` y **no escribe nada**.

```sql
-- migración 1
CREATE TABLE conversations (
  id         INTEGER PRIMARY KEY,
  title      TEXT    NOT NULL,
  model_file TEXT,                          -- modelo del último turno iniciado; NULL si no había servidor
  created_at INTEGER NOT NULL,              -- ms desde la época Unix (UTC), del WallClock
  updated_at INTEGER NOT NULL
);
CREATE INDEX conversations_by_updated ON conversations(updated_at DESC, id DESC);

CREATE TABLE messages (
  id              INTEGER PRIMARY KEY,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  seq             INTEGER NOT NULL,         -- orden dentro de la conversación: 0, 1, 2…
  role            TEXT    NOT NULL CHECK (role IN ('user', 'assistant')),
  content         TEXT    NOT NULL,
  reasoning       TEXT    NOT NULL DEFAULT '',
  state           TEXT    NOT NULL CHECK (state IN ('complete','streaming','stopped','interrupted','error')),
  error           TEXT,
  finish_reason   TEXT,
  prompt_n        INTEGER,
  cache_n         INTEGER,
  predicted_n     INTEGER,
  predicted_ms    INTEGER,
  created_at      INTEGER NOT NULL
);
CREATE UNIQUE INDEX messages_by_conversation ON messages(conversation_id, seq);
```

- **Sin prompt de sistema en el esquema.** El prompt de sistema es **global** (el `systemPrompt` actual del chat): no se guarda por conversación y no se restaura al abrir.
- **Invariante de pares.** Los mensajes de una conversación van siempre en pares: `user` en un `seq` par y `assistant` en `seq + 1`. Solo `start_turn` inserta, y siempre de dos en dos; `discard_turn` borra también de dos en dos. `toRequestMessages` depende de este invariante.
- **`seq` del turno nuevo:** `COALESCE(MAX(seq), -1) + 1` para el `user` y `+ 1` para el `assistant`, dentro de la misma transacción.
- **Orden:** la lista se ordena por `updated_at DESC, id DESC` (el `id` desempata de forma determinista) y los mensajes por `seq ASC`.

#### D4 — API del core (`crates/core/src/history/`, sin Tauri)

```rust
pub trait WallClock: Send + Sync { fn now_ms(&self) -> i64; }   // SystemWallClock y FakeWallClock (#[cfg(test)])

pub struct OpenOptions { pub busy_timeout: Duration }
pub struct Opened { pub store: HistoryStore, pub recovered: bool }

impl HistoryStore {
    pub fn open_in_memory(clock: Box<dyn WallClock>) -> Result<Self, HistoryError>;
    pub fn open(path: &Path, options: OpenOptions, clock: Box<dyn WallClock>) -> Result<Opened, HistoryError>;
    pub fn start_turn(&mut self, turn: NewTurn) -> Result<TurnStarted, HistoryError>;
    pub fn finish_turn(&mut self, assistant_id: i64, outcome: &TurnOutcome) -> Result<(), HistoryError>;
    pub fn discard_turn(&mut self, assistant_id: i64) -> Result<(), HistoryError>;
    pub fn list(&self) -> Result<Vec<ConversationSummary>, HistoryError>;
    pub fn conversation(&self, id: i64) -> Result<ConversationDetail, HistoryError>;
    pub fn rename(&mut self, id: i64, title: &str) -> Result<ConversationSummary, HistoryError>;
    pub fn delete(&mut self, id: i64) -> Result<(), HistoryError>;
}
```

**Tipos.** Los structs se serializan sin `rename_all`. `MessageState` va en minúsculas, igual que `MsgState` de la UI, y `Role` se reutiliza de `chat`.
- `NewTurn { conversation_id: Option<i64>, model_file: Option<String>, user_content: String }`.
- `TurnStarted { conversation: ConversationSummary, user_message_id: i64, assistant_message_id: i64 }`.
- `TurnOutcome { content, reasoning, state: MessageState, error: Option<String>, finish_reason: Option<String>, timings: Option<Timings> }`, con `Deserialize`. Su `state` no puede ser `Streaming`.
- `ConversationSummary { id, title, model_file: Option<String>, created_at: i64, updated_at: i64 }`.
- `ConversationDetail { summary: ConversationSummary, messages: Vec<StoredMessage> }`, con `#[serde(flatten)]` en `summary`.
- `StoredMessage { id, role: Role, content, reasoning, state: MessageState, error, finish_reason, timings: Option<Timings> }`.
- `chat::Timings` gana `Deserialize`, sin ningún otro cambio.

**Reglas de cada operación:**
- **`start_turn`**, en una transacción:
  - Si `user_content.trim()` está vacío → `InvalidTurn`.
  - Sin `conversation_id`, crea la conversación con `title = auto_title(user_content)` y `created_at = updated_at = now`. Con un `conversation_id` que no existe → `NotFound`.
  - Inserta el `user` (`complete`) y el `assistant` (`streaming`, vacío).
  - Actualiza `updated_at = now` y `model_file`.
- **`finish_turn`**, en una transacción:
  - El id debe ser un `assistant` en `streaming`; si no → `InvalidTurn`. Si no existe → `NotFound`.
  - Si `outcome.state == Streaming` → `InvalidTurn`.
  - `predicted_ms` se convierte con `i64::try_from`; si no cabe → `InvalidTurn`.
  - Actualiza `updated_at`.
- **`discard_turn`:** solo si el id es el `assistant` con el `seq` más alto de su conversación. Borra ese mensaje y su `user` (`seq - 1`) en una transacción; si no se cumple → `InvalidTurn`. La conversación se conserva aunque quede vacía.
- **`rename`:** pasa por `validate_title` (`trim`, de 1 a 120 `char`); si no es válido → `InvalidTitle`. **No** cambia `updated_at`.
- **`delete`:** borra en cascada. Si el id no existe → `NotFound`.
- **`conversation`:** devuelve los mensajes por `seq`. Un `timings` con algún valor fuera de `u32`/`u64` o con alguna columna `NULL` se lee como `None`, sin error.

**`HistoryError`** (`thiserror`): `Busy`, `Corrupt`, `NewerSchema { found: u32, supported: u32 }`, `NotFound`, `InvalidTitle`, `InvalidTurn`, `Sqlite(String)` e `Io(String)`.

`From<rusqlite::Error>`:

| Error de `rusqlite` | `HistoryError` |
|---|---|
| `DatabaseBusy`, `DatabaseLocked` | `Busy` |
| `NotADatabase`, `DatabaseCorrupt` | `Corrupt` |
| `QueryReturnedNoRows` | `NotFound` |
| Cualquier otro | `Sqlite(msg)` |

#### D5 — Cuándo se persiste

| Momento (UI) | Comando | Efecto |
|---|---|---|
| `send` o `retry` aceptado por el reducer | `history_start_turn` | Crea la conversación la primera vez e inserta `user` + `assistant` en `streaming`. **No** retrasa `chat_send`, que sale en paralelo. |
| Evento terminal (`Done`, `Cancelled`, `Error`) aplicado por el reducer | `history_finish_turn` | Guarda el mensaje tal como lo deja el reducer: contenido, razonamiento, estado final, error, `finish_reason` y `timings`. |
| `retry` | `history_discard_turn` y luego `history_start_turn` | El turno fallido desaparece y entra el nuevo. |
| "Nueva conversación" o abrir otra mientras hay una generación activa | `history_finish_turn` con `state: "stopped"` y el contenido parcial **de ese instante** | El `Cancelled` que llegue después lo ignora el reducer (id antiguo), así que no hay doble escritura. |
| Cierre o caída de la app a mitad de respuesta | — | El `assistant` queda en `streaming` y se repara en el siguiente arranque (D8). |

No hay escrituras por cada delta.

#### D6 — `TurnPersister` (UI, cola en serie)

`ui/src/lib/history/persister.ts`, sin Svelte y con la api inyectable.
- **Orden garantizado.** Las tareas se encadenan sobre una única promesa: `finish` y `discard` de un turno se ejecutan siempre después de su `start`, aunque el stream termine antes de que `start` responda.
- **Sesiones.** Cada conversación de la UI es una *sesión* con una clave local (un contador, sin aleatoriedad) y un `conversationId: number | null`. `newSession(existingId | null)` empieza una nueva.
- **Turnos.**
  - `beginTurn(session, requestId, assistantMsgId, userText)` encola el `start` y guarda el `Promise<TurnIds | null>` del turno en un `Map` indexado por `assistantMsgId`.
  - Los turnos cargados de la BD se registran ya resueltos con `registerLoadedTurn`.
  - `finishTurn` y `discardTurn` esperan a ese `Promise` antes de llamar a la api.
- **Fallos.**
  - El primer fallo de una sesión la marca como `failed`, llama a `onFailure(message)` **una vez** y hace que se salten las tareas siguientes de esa sesión, para que no queden conversaciones con huecos.
  - Un `HistoryUnavailable` también marca la sesión como `failed`, pero **sin** `onFailure`: ese caso ya lo avisan el desplegable y la vista (D11).
  - Un `HistoryNotFound` en `finish` o `discard` (la conversación se borró mientras tanto) se ignora y no marca la sesión.
  - Una sesión nueva vuelve a intentar guardar.
- **Notificación.** `onTurnStarted(requestId, TurnStarted)` permite al store actualizar la conversación del reducer y la lista de la barra lateral (D7, D11).

#### D7 — Estado del chat

`ChatState` gana `conversation: { id: number; title: string; modelFile: string | null } | null`, donde `null` significa que la conversación aún no se ha guardado. Acciones nuevas del reducer:
- **`load(detail)`:**
  - `messages` pasan a ser los guardados, con `id` `"h{rowId}"`, sus `timings` y `finishReason`, y con `error` `null` → `undefined`;
  - `conversation` = `{ id, title, modelFile }`, `status` = `idle` y `activeRequestId` = `null`;
  - `contextUsed` = `prompt_n + cache_n + predicted_n` del **último** asistente `complete` con `timings`, o `null` si no hay;
  - no cambian `nextRequestId` (nunca se reutiliza un id), `systemPrompt` (es global), `temperature` ni `maxTokens`.
- **`conversationSaved({ requestId, summary })`:** solo se aplica si `messages` contiene `"{requestId}-user"`, para que la respuesta tardía de una conversación abandonada no pise a la nueva. Pone `conversation`.
- **`conversationRenamed(summary)`:** cambia el título solo si `conversation?.id === summary.id`.
- **`newConversation`:** además de lo actual, pone `conversation = null`. El `systemPrompt` se conserva, como hoy.

Al reanudar, `toRequestMessages` funciona sin cambios sobre los mensajes cargados, y `chat_send` recibe el prompt global actual. Eso es el «contexto recargado».

#### D8 — Reparación tras un cierre a mitad de respuesta

Al abrir la BD se ejecuta, en una transacción:
- `assistant` en `streaming` **con** contenido → `interrupted`;
- `assistant` en `streaming` **sin** contenido → `error`.

En los dos casos se guarda `error = 'La app se cerró antes de terminar la respuesta'`. Es la misma regla que aplica el reducer ante un `Error`.

La reparación solo es correcta si nadie más está generando sobre el fichero. Por eso se ejecuta **con el bloqueo exclusivo ya adquirido** (D2.1): si otra instancia tiene la BD abierta, la apertura devuelve `Busy` antes de llegar aquí.

#### D9 — BD corrupta, bloqueada, más nueva o inaccesible

- **Corrupta**, detectada de dos formas:
  - **Cabecera inválida, antes de abrir.** Si `history.db` existe, no está vacío y sus primeros 16 bytes no son `SQLite format 3\0`, se respalda **sin abrirlo**. Motivo: SQLite borra el `-wal` y el `-shm` al cerrar una conexión que falló, y se perderían de la copia. Un fichero vacío (0 bytes) no se considera corrupto: SQLite lo inicializa como BD nueva.
  - **Al abrir.** `quick_check` distinto de `ok`, o `NotADatabase`/`DatabaseCorrupt` en los pasos de D2. En este caso, primero se cierra la conexión.

  En los dos casos:
  1. se renombran `history.db`, `history.db-wal` y `history.db-shm` (los que existan) a `history.db.bak`, `history.db-wal.bak` y `history.db-shm.bak`, pisando las copias anteriores;
  2. se crea una BD nueva y se devuelve `Opened { recovered: true }`.
- **Limitación de `quick_check` con `-wal` y `-shm`:**
  - Solo valida la BD que ve SQLite: el fichero principal más las tramas del `-wal` que tienen la cabecera y las sumas de verificación correctas.
  - Un `-wal` dañado junto a un `history.db` válido **no** se detecta como corrupción: SQLite ignora las tramas inválidas y las que haya detrás, se pierden las transacciones que contenían (como mucho, las últimas desde el último *checkpoint*) y no se hace copia.
  - Un `-shm` dañado tampoco se detecta: SQLite lo reconstruye a partir del `-wal`.
  - Se acepta: el caso realista de corrupción total (fichero sobrescrito o truncado) sí se cubre, y SQLite no se corrompe por una caída en WAL.
- **Bloqueada** (`Busy`): nunca se trata como corrupta y no se toca el fichero. Con D2.1 es el caso **normal** de una segunda instancia de la app: los bloqueos ajenos se esperan (`busy_timeout`) y después la apertura devuelve `Busy`, sin reparar ni migrar.
- **Más nueva** (`NewerSchema`): no se toca el fichero.
- **No disponible:** con `Busy`, `NewerSchema`, `Io` o `Sqlite` al abrir, el historial no está disponible durante la sesión.
  - `setup` **no falla** y el chat funciona sin guardar.
  - Los comandos `history_*` (salvo `history_status`) devuelven `HistoryUnavailable`.

#### D10 — Comandos Tauri (`src-tauri/src/commands/history.rs`)

`HistoryAppState` es un enum: `Available(Arc<Mutex<HistoryStore>>, recovered: bool)` o `Unavailable(HistoryError)`. `production_state(local_data_dir) -> HistoryAppState` nunca devuelve `Err`.

| Comando (argumentos en camelCase desde JS) | Devuelve |
|---|---|
| `history_status()` | `HistoryStatusDto { available: bool, recovered: bool }` |
| `history_list()` | `Vec<ConversationSummary>` |
| `history_open(id)` | `ConversationDetail` |
| `history_start_turn(conversationId: Option<i64>, userContent: String)` | `TurnStarted`. Rust obtiene el `model_file` de `ServerAppState::running()` (`None` si no hay servidor). |
| `history_finish_turn(assistantMessageId, outcome: TurnOutcome)` | `()` |
| `history_discard_turn(assistantMessageId)` | `()` |
| `history_rename(id, title)` | `ConversationSummary` |
| `history_delete(id)` | `()` |

`From<HistoryError> for ErrorPayload`. Los mensajes van en español y **sin rutas ni detalle de SQLite**:

| Error | `code` | `message` |
|---|---|---|
| `Busy` | `"HistoryBusy"` | "El historial está en uso por otra instancia de la app" |
| `NotFound` | `"HistoryNotFound"` | "La conversación ya no existe" |
| `InvalidTitle` | `"InvalidTitle"` | "El título debe tener entre 1 y 120 caracteres" |
| `InvalidTurn` | `"InvalidTurn"` | "Operación no válida sobre el historial" |
| `NewerSchema`, `Corrupt`, `Sqlite`, `Io` | `"HistoryWrite"` | "No se pudo acceder al historial" |
| Historial no disponible | `"HistoryUnavailable"` | "El historial no está disponible" |

#### D11 — UI: "Chat" como desplegable en la barra lateral

**Estructura.** En `App.svelte`, la sección `chat` ya no se pinta con el `button` genérico, sino con el componente `NavChat.svelte` (`ui/src/lib/history/`), dentro de un `div.nav-chat`:
1. **Fila** `div.nav-chat-row`, con dos botones:
   - `button.nav-section` "Chat": `aria-current="page"` si la sección activa es `chat`. Al pulsarlo navega a la vista de chat, **despliega** la lista si estaba plegada y pide la conversación por defecto (D12).
   - `button.nav-chat-toggle` a la derecha: solo pliega o despliega. Lleva `aria-expanded`, `aria-controls="nav-conversations"` y `aria-label` "Mostrar conversaciones" u "Ocultar conversaciones", y contiene un `span aria-hidden="true"` con "▼" (plegado) o "▲" (desplegado). Mide 44px de alto y 2.75rem de ancho.
2. **Lista** (solo si está desplegada): `div#nav-conversations` con, en este orden:
   - el aviso de historial no disponible: `p.nav-history-notice role="status"` "Historial no disponible: las conversaciones no se guardarán.";
   - el aviso de recuperación: `p.nav-history-notice role="status"` "El historial estaba dañado: se guardó una copia (history.db.bak) y se empezó uno nuevo.";
   - "Cargando…" (`role="status"`);
   - el error de la lista: `p role="alert"` con el mensaje y un botón "Reintentar";
   - el estado vacío: `p.nav-history-empty` "Sin conversaciones guardadas";
   - `ul.nav-conversations` con `aria-label="Conversaciones"`. Cada `li` (`HistoryItem.svelte`) tiene:
     - un `button.history-open` con el título (recortado con `text-overflow: ellipsis`, con el título completo en el atributo `title` y en el nombre accesible) y, en una segunda línea `span.history-date`, la fecha (`formatConversationDate`). `aria-current="true"` si es la conversación abierta. Se usa `"true"` y no `"page"`, para no confundirla con la sección.
     - un `button.history-options` "⋯" con `aria-label="Opciones de {título}"` y `aria-expanded`. Despliega en línea, debajo, los botones "Renombrar" y "Borrar".
   - **Renombrar:** el botón del título se sustituye por un `input` (`aria-label="Nuevo título"`) con el valor actual y el foco. Enter guarda, Escape cancela y devuelve el foco a "⋯". Un error se muestra en `p role="alert"` dentro del propio `li`.
   - **Borrar en dos pasos:** "Borrar" se convierte en "Confirmar borrado" y "Cancelar", sin `window.confirm`.
   - **Abrir** una conversación navega a `chat` y la carga (D7). Si había una generación en curso, se cancela y su parcial se guarda (D5). Si `history_open` falla, se muestra `p role="alert"` en la lista y se refresca.

**Teclado.** Todo son `button` e `input` nativos: Tab recorre "Chat" → "▼/▲" → título → "⋯" de cada conversación → "Ajustes", y Enter o Espacio los activan. El estado plegado o desplegado sobrevive a cambiar de sección.

**Estado compartido.** Un singleton `historyList` (`HistoryList`, en `ui/src/lib/history/list.svelte.ts`) lo comparten `NavChat` y `Chat.svelte`:
- `NavChat` llama a `historyList.refresh()` al montarse, es decir, al arrancar la app, porque el `nav` siempre está montado. Así se conoce `availability` desde el inicio.
- `chatStore` recibe `onSaved: (summary) => historyList.upsert(summary)`, de modo que una conversación nueva, o una que vuelve a usarse, aparece la primera sin recargar.

**Geometría.** `nav` no cambia de ancho (12rem) y `app.css` **no** se modifica. El CSS nuevo va en `ui/src/lib/history/nav-history.css`, importado desde `NavChat.svelte`, y no redefine `nav`, `nav button`, `.shell` ni `main`: solo clases propias.
- `.nav-chat-row`: `display: flex`. `.nav-section` crece (`flex: 1 1 auto; min-width: 0`) y `.nav-chat-toggle` es fijo.
- `.nav-conversations`: `max-height: 40vh; overflow-y: auto`, para que "Ajustes" siga visible con la ventana mínima de 600px de alto. Es el **único** selector de este fichero con `overflow`, aparte del recorte de texto con `overflow: hidden` en `.history-title`.
- Los botones de las conversaciones mantienen los 44px de alto que ya da `nav button`.
- Sin `style=` y sin hex fuera de `:root` (memoria `csp-estricta`).

**En `Chat.svelte`:**
- "Nueva conversación" se mantiene en la cabecera.
- El título de la conversación guardada va en `span.chat-conversation-title`, junto al `h1`.
- Avisos, por orden, entre la cabecera y `MessageList`:
  - `p.chat-history-unavailable role="status"` **permanente** mientras `historyList.availability?.available === false`: "El historial no está disponible: las conversaciones no se guardarán.";
  - `p.chat-save-warning role="alert"` cuando falla el guardado (D6): "No se pudo guardar esta conversación en el historial: {mensaje}. Puedes seguir chateando, pero no se guardará.". Se limpia con "Nueva conversación" o al abrir otra;
  - `p.chat-model-notice role="status"` si `conversation.modelFile` no es `null` y no coincide con `runningModel.info?.model_file` (también si no hay servidor): "Esta conversación usó {model_file}. Las respuestas nuevas usarán el modelo en marcha.". No se busca el modelo en la biblioteca: que ya no exista no impide abrir la conversación ni continuarla.
- `chat.css` solo gana `.chat-conversation-title`, `.chat-history-unavailable`, `.chat-save-warning` y `.chat-model-notice`, sin `overflow` y sin tocar la geometría de las columnas.

**Fecha.** `formatConversationDate(ms, timeZone?)` usa `Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }).formatToParts` y compone `"dd/mm/aaaa hh:mm"`. Los tests usan `"UTC"`.

#### D12 — Conversación por defecto al pulsar "Chat"

`ChatStore.openDefault()`:
- **Solo se ejecuta la primera vez** que se pulsa "Chat" en la sesión de la app, y solo si el chat está **intacto**: `conversation === null`, `messages.length === 0` y `status === "idle"`.
- Llama a `history.list()` y abre (`open`) la primera conversación, la de `updated_at` más alto.
- Si la lista está vacía, el historial no está disponible o `list` falla, deja la conversación nueva vacía, sin alerta. El fallo de la lista ya lo muestra el desplegable.
- Si al llegar la respuesta el chat ya no está intacto (por ejemplo, el usuario empezó a escribir y envió), no carga nada.

Así, volver a "Chat" desde otra sección no sustituye una conversación en curso ni cancela una generación. La conversación más reciente suele ser, además, la que ya está abierta.

#### D13 — Título automático

`auto_title(text)`:
1. sustituye cada tramo de espacios en blanco (incluidos los saltos de línea) por un único espacio y aplica `trim`;
2. si el resultado supera los 60 `char`, toma los 60 primeros, quita los espacios finales y añade `…`;
3. si queda vacío, usa "Conversación".

Cuenta `char`, nunca bytes. Un clúster de grafemas compuesto (por ejemplo, un emoji con ZWJ) sí puede quedar partido, y se acepta.

### Rendimiento

- **Escrituras por turno:** una transacción en `start` (2 `INSERT` + 1 `UPDATE`) y otra en `finish` (2 `UPDATE`). Ninguna durante el streaming.
- **Lecturas:** `history_list` usa `conversations_by_updated` y `history_open` usa `messages_by_conversation`. No hay `SCAN` de `messages` ni B-tree temporal para ordenar; lo comprueban tests deterministas con `EXPLAIN QUERY PLAN` (CA16).
- **Medida reproducible fuera del gate (T13).** Medir tiempo real en un test choca con R3, así que el gate no mide tiempos. El benchmark es un comando de terminal:

  ```
  cargo run --release -p app-llama-core --example history_bench -- --messages 1000 --reps 50 --max-median-ms 50
  ```

  1. Crea una BD temporal con una conversación de 1000 mensajes de contenido determinista.
  2. En cada repetición, abre un `HistoryStore` nuevo sobre el fichero y carga la conversación.
  3. Imprime la mediana y el p95 de la apertura, de la carga y del total.
  4. Sale con código 1 si la mediana del total supera 50 ms, y con 2 si los argumentos no son válidos.

  El comando y su salida se anotan en el PR. Sus funciones puras (estadísticos y argumentos) sí se prueban en el gate.

### Restricciones heredadas (memoria larga)

- **aserto-por-identidad / aserto-debil:**
  - Las filas se comparan con `assert_eq!` sobre structs completos.
  - Las llamadas IPC se comprueban con `toEqual` sobre sus argumentos.
  - Los textos se comparan exactos, y los rechazos con `rejects.toBe(error)`.
- **condicion-sin-test / reserva-sin-test:** cada rama nueva tiene su test. Entre ellas: sesión fallida, `NotFound` ignorado, `HistoryUnavailable` silencioso, guarda de `conversationSaved`, reparación con y sin contenido, `NewerSchema`, `Busy` al abrir y al escribir, y `openDefault` intacto, no intacto, vacío y tardío.
- **fixture-distinto-del-plan:** los tests usan los literales de este plan ("Hola", "Buenas", 60/120 `char`, 1 MiB, 1000 mensajes, 412/10842).
- **csp-estricta:** cada componente nuevo tiene un test `*_sin_style`.
- **renombrado-final-atomico:** en la recuperación de una BD corrupta, la conexión se cierra **antes** de renombrar, y el test comprueba que el `.bak` conserva los bytes originales.
- **fuera-de-alcance-respetado:** no cambian `chat.rs`, `navigation.ts` (`SECTIONS` sigue igual), las reglas `nav`, `nav button`, `.shell` y `main` de `app.css`, ni la geometría de `chat.css`.
- **R3:** en los tests no hay reloj real (se usa `FakeWallClock` y la zona `"UTC"`), los ficheros van solo en `tempfile::tempdir()` y SQLite se usa en memoria siempre que no haga falta un fichero. Ningún test mide tiempo.

## Criterios de aceptación

- **CA1 — Guardado automático.**
  - **Dado** un servidor listo con `qwen.gguf` y una conversación nueva,
  - **cuando** el usuario envía "Hola" y llega `Done` con `"Buenas"`, `finish_reason "stop"` y `timings {412, 10842}`,
  - **entonces** existe una conversación titulada "Hola", con `model_file "qwen.gguf"` y dos mensajes (`user "Hola" complete` y `assistant "Buenas" complete` con `finish_reason` y `timings`), y aparece la primera en el desplegable sin recargar.
  - Lo verifican `inicio_de_turno_crea_conversacion_y_par` y `fin_de_turno_guarda_resultado` (T3), `persister_inicia_y_termina_en_orden` (T7), `store_historial_guarda_turno_completo` (T9) y `nav_chat_conversacion_nueva_aparece_primera` (T11).
- **CA2 — Reanudar con el contexto.**
  - **Dada** una conversación guardada con dos turnos completos y el prompt global "S",
  - **cuando** el usuario la abre desde el desplegable y envía "Tercero",
  - **entonces**:
    - se navega a Chat y se muestran los 4 mensajes;
    - `chat_send` recibe `systemPrompt "S"` y 5 mensajes en orden;
    - `history_start_turn` recibe el `conversationId` de esa conversación;
    - el turno nuevo queda con `seq` 4 y 5.
  - Lo verifican `reducer_carga_conversacion_guardada` (T8), `store_historial_reanuda_con_contexto` (T9), `turno_siguiente_continua_seq` (T3) y `nav_chat_abrir_conversacion_navega_y_carga` (T11).
- **CA3 — Sobrevive al reinicio.**
  - **Dada** una BD escrita por un `HistoryStore` sobre un fichero,
  - **cuando** se cierra y se abre otro sobre el mismo fichero,
  - **entonces** `list()` y `conversation(id)` devuelven exactamente los mismos datos.
  - Lo verifica `reabrir_fichero_conserva_conversaciones` (T4).
- **CA4 — Título automático.**
  - `"  Explica\n\nlos   GGUF  "` da el título `"Explica los GGUF"`.
  - 61 `char` dan los 60 primeros más `"…"`; 60 `char` quedan igual.
  - Un 🦙 en la posición 60 no se parte.
  - Lo verifican los tests de `title.rs` (T2).
- **CA5 — Renombrar.**
  - **Cuando** se renombra una conversación a `"  Nuevo  "`, **entonces** el título queda `"Nuevo"` y `updated_at` no cambia.
  - Con `""`, `"   "` o 121 `char`, devuelve `InvalidTitle` y la BD no cambia.
  - En la UI, el título nuevo aparece en el desplegable y en la cabecera del chat si es la abierta.
  - Lo verifican `renombrar_recorta_y_no_reordena` y `renombrar_rechaza_titulo_invalido` (T3), `item_renombra_en_linea` e `item_renombrar_muestra_error` (T10), y `nav_chat_renombrar_actualiza_cabecera` (T11).
- **CA6 — Borrar.**
  - **Cuando** se confirma el borrado de una conversación, **entonces** desaparecen la conversación y sus mensajes (cascada). Si era la abierta, el chat queda vacío y con `conversation = null`.
  - Sin confirmar, no se llama a `history_delete`.
  - Lo verifican `borrar_elimina_en_cascada` (T3), `item_borrar_pide_confirmacion` (T10), `store_historial_borrar_la_abierta_vacia_el_chat` (T9) y `nav_chat_borrar_la_abierta_vacia_el_chat` (T11).
- **CA7 — Respuesta detenida o en curso al cambiar.**
  - Un `Cancelled` con el parcial `"Ho"` se guarda como `stopped "Ho"`.
  - Si mientras se genera `"Ho"` el usuario pulsa "Nueva conversación" o abre otra, se guarda `stopped "Ho"` **antes** de cambiar, y el `Cancelled` posterior no escribe nada.
  - Lo verifican `store_historial_guarda_detenido` y `store_historial_cambiar_durante_generacion_guarda_parcial` (T9).
- **CA8 — Cierre a mitad de respuesta.**
  - **Dada** una BD con un `assistant` en `streaming` con `"Ho"` y otro vacío,
  - **cuando** se abre,
  - **entonces** el primero queda `interrupted` y el segundo `error`, los dos con el error "La app se cerró antes de terminar la respuesta". Al reabrir la conversación, el turno vacío no se envía al modelo y el de `"Ho"` sí.
  - Lo verifican `apertura_repara_mensajes_en_curso` (T4) y `reducer_carga_respeta_reglas_de_envio` (T8).
- **CA9 — Fallo de escritura.**
  - **Dado** que `history_start_turn` o `history_finish_turn` fallan (p. ej. con `HistoryBusy`),
  - **cuando** el usuario sigue chateando,
  - **entonces**:
    - el chat funciona igual;
    - el aviso de guardado aparece una sola vez;
    - no se hacen más llamadas `history_*` para esa conversación;
    - una conversación nueva vuelve a guardar;
    - en Rust, un fallo a mitad de `start_turn` no deja ni la conversación ni el `user`.
  - Lo verifican `inicio_de_turno_es_atomico` (T3), `escritura_con_bd_bloqueada_es_busy` (T4), `persister_fallo_detiene_la_sesion` (T7) y `vista_chat_aviso_de_guardado` (T12).
- **CA10 — BD corrupta.**
  - **Dado** un `history.db` con los bytes `"no soy sqlite"`,
  - **cuando** arranca la app,
  - **entonces**:
    - se crea `history.db.bak` con esos bytes y una BD nueva que funciona;
    - `history_status` da `{available: true, recovered: true}`;
    - el desplegable muestra el aviso de recuperación.
  - Lo verifican `bd_corrupta_se_respalda_y_se_recrea` (T4) y `nav_chat_aviso_de_recuperacion` (T10).
- **CA11 — Modelo distinto o inexistente.**
  - **Dada** una conversación con `model_file "viejo.gguf"`, que ya no está en la biblioteca, y un servidor con `nuevo.gguf` (o sin servidor),
  - **cuando** se abre,
  - **entonces** se ven todos sus mensajes y el aviso de modelo. Al enviar, la conversación pasa a `"nuevo.gguf"` y el aviso desaparece.
  - Lo verifican `inicio_de_turno_actualiza_modelo` (T3), `inicio_de_turno_sin_servidor_guarda_modelo_nulo` (T5) y `vista_chat_aviso_de_modelo_*` (T12).
- **CA12 — Mensajes largos.**
  - Un `user` de 1 MiB (1 048 576 bytes, con caracteres multibyte) y un `assistant` de 1 MiB se guardan y se leen idénticos byte a byte.
  - El título resultante tiene 61 `char` como mucho.
  - Lo verifica `mensajes_de_un_mib_se_conservan` (T3).
- **CA13 — Lista, vacío y error.**
  - Tres conversaciones con `updated_at` 1000, 3000 y 2000 se listan en el orden 3000, 2000, 1000. Si dos `updated_at` empatan, va primero el `id` mayor.
  - Sin conversaciones, el desplegable muestra "Sin conversaciones guardadas".
  - Si `history_list` falla, aparece `role="alert"` con el mensaje, y "Reintentar" vuelve a llamar.
  - Lo verifican `lista_ordenada_por_actividad` (T3), `lista_historial_*` (T7), y `nav_chat_vacio` y `nav_chat_error_y_reintento` (T10).
- **CA14 — Reintentar.**
  - **Dado** que el último turno acabó en `error`,
  - **cuando** el usuario pulsa Reintentar,
  - **entonces** se llama a `history_discard_turn` con el id de ese asistente **antes** de `history_start_turn`, y en la BD queda un solo turno con ese texto.
  - `discard_turn` sobre un asistente que no es el último devuelve `InvalidTurn`.
  - Lo verifican `descartar_turno_borra_el_par` y `descartar_turno_no_final_es_invalido` (T3), y `store_historial_reintentar_descarta_y_reinicia` (T9).
- **CA15 — Esquema versionado e historial no disponible.**
  - Una BD nueva queda con `user_version = 1`, y migrar dos veces no cambia nada.
  - Con `user_version = 99`, devuelve `NewerSchema` y los bytes del fichero no cambian.
  - Una BD bloqueada en exclusiva devuelve `Busy` sin crear `.bak`.
  - **Dos instancias de la app:** la primera retiene el bloqueo exclusivo toda la sesión (D2.1). La segunda recibe `Busy` al abrir, no repara ni migra nada, y el turno en curso de la primera termina bien con `finish_turn`.
  - En esos casos la app arranca y `history_status` devuelve `{available: false}`. El aviso aparece **en los dos sitios**: "Historial no disponible: las conversaciones no se guardarán." en el desplegable y "El historial no está disponible: las conversaciones no se guardarán." permanente en la vista de chat, que sigue enviando con normalidad.
  - Lo verifican `migraciones_*` (T1), `bd_de_version_mas_nueva_no_se_toca` y `apertura_bloqueada_es_busy_y_no_respalda`, `segunda_apertura_no_repara_turno_en_curso` y `bloqueo_se_adquiere_sin_escrituras_pendientes` (T4), `estado_no_disponible_*` (T5), `nav_chat_historial_no_disponible` (T10) y `vista_chat_historial_no_disponible_permanente` (T12).
- **CA16 — Rendimiento.**
  - Tras abrir: `journal_mode` = `wal`, `synchronous` = 1 y `foreign_keys` = 1.
  - `EXPLAIN QUERY PLAN` de los mensajes contiene `messages_by_conversation` y no `SCAN messages`.
  - El de la lista contiene `conversations_by_updated` y no `USE TEMP B-TREE`.
  - Una conversación de 1000 mensajes se abre completa y en orden.
  - El comando `history_bench` (T13) termina con código 0, con una mediana del total ≤ 50 ms en release sobre 1000 mensajes, y con código 1 si se supera el umbral.
  - Lo verifican `ajustes_de_conexion_aplicados` y `plan_de_consulta_usa_indices` (T4), `conversacion_de_mil_mensajes_en_orden` (T3), los tests de T13 y la ejecución del comando anotada en el PR.
- **CA17 — "Chat" como desplegable accesible.**
  - **Dada** la barra lateral:
    - el botón ▼/▲ tiene `aria-expanded` y `aria-controls="nav-conversations"`, y lo activan Enter y Espacio;
    - la conversación abierta tiene `aria-current="true"`;
    - "Chat" sigue con `aria-current="page"` cuando la sección está activa;
    - el estado desplegado se conserva al cambiar de sección.
  - **Cuando** el usuario pulsa "Chat" por primera vez en la sesión, **entonces** se navega a la vista de chat, se despliega la lista y se abre la conversación con el `updated_at` más alto. Si no hay ninguna, queda una conversación nueva vacía.
  - Volver a pulsar "Chat" con una conversación en curso no la sustituye.
  - Lo verifican `nav_chat_*` (T10, T11), `store_abrir_por_defecto_*` (T9) y `app_*` (T11).
- **CA18 — Sin regresión.**
  - Las suites existentes de `chat` (Rust y `ui/src/lib/chat`) y `theme.test.ts` siguen en verde sin cambiar sus asertos.
  - En `App.test.ts` solo cambia la forma de localizar los botones de sección, no lo que se comprueba.
  - `ChatStore` sin la dependencia `history` se comporta como hoy.
  - Lo verifican las suites existentes y `store_sin_historial_no_llama_a_history` (T9).

## Tareas

### T1 — Dependencia `rusqlite` y esquema con migraciones
- **Ficheros/módulos:** `Cargo.toml` (workspace: `rusqlite = { version = "0.44", default-features = false, features = ["bundled", "cache"] }`), `crates/core/Cargo.toml`, `Cargo.lock`, `crates/core/src/lib.rs` (`pub mod history;`), `crates/core/src/history/{mod,error,schema}.rs`, `docs/MVP.md` (fila Persistencia)
- **Depende de:** —
- **Cubre:** CA15 (parte del core)
- **Subtareas:**
  - [x] T1.1 Añadir `rusqlite` al workspace y a `core`. Comprobar con `cargo tree -p app-llama-core -e features` que no entra `ffi-sqlite-wasm-rs`.
  - [x] T1.2 `HistoryError` y `From<rusqlite::Error>` (D4).
  - [x] T1.3 `MIGRATIONS` (la migración 1 de D3) y `migrate(conn: &mut Connection)`.
  - [x] T1.4 En `docs/MVP.md`, la fila Persistencia pasa a decir: «TOML/JSON para ajustes, perfiles, biblioteca y descargas; SQLite (`rusqlite` con `bundled`) para el historial del chat ([plan 027, Decisión de motor](plans/027-historial-conversaciones.md#decisión-de-motor))».
- **Tests unitarios** (en `schema.rs` y `error.rs`, con `Connection::open_in_memory()`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `migraciones_desde_cero_dejan_version_1` | BD vacía, `migrate` | `user_version == 1`; `sqlite_master` contiene `conversations`, `messages`, `conversations_by_updated` y `messages_by_conversation`; `conversations` no tiene la columna `system_prompt` |
  | `migraciones_son_idempotentes` | `migrate` dos veces | Las dos dan `Ok`; `user_version == 1`; `sqlite_master` es igual antes y después de la segunda |
  | `migraciones_rechazan_version_mas_nueva` | `PRAGMA user_version = 99` y `migrate` | `Err(NewerSchema { found: 99, supported: 1 })`; `user_version` sigue en 99 y no hay tablas |
  | `esquema_rechaza_rol_de_sistema` | `INSERT` con `role = 'system'` | Error de `CHECK` |
  | `esquema_rechaza_estado_desconocido` | `state = 'pending'` | Error de `CHECK` |
  | `esquema_seq_unico_por_conversacion` | Mismo `(conversation_id, seq)` dos veces | Error de `UNIQUE` |
  | `error_desde_rusqlite_busy_y_corrupto` | `SqliteFailure` con `DatabaseBusy`, `DatabaseLocked`, `NotADatabase` y `DatabaseCorrupt`, y `QueryReturnedNoRows` | `Busy`, `Busy`, `Corrupt`, `Corrupt` y `NotFound` |
  | `error_desde_rusqlite_otro_es_sqlite` | `SqliteFailure` con `ConstraintViolation` | `Sqlite(_)` |

### T2 — Tipos, reloj de pared y títulos
- **Ficheros/módulos:** `crates/core/src/history/{types,clock,title}.rs` y `crates/core/src/chat/types.rs` (solo `Deserialize` en `Timings`)
- **Depende de:** T1
- **Cubre:** CA4 y el contrato JSON de CA1 y CA2
- **Subtareas:**
  - [x] T2.1 `MessageState` (`rename_all = "lowercase"`, con `as_sql`/`from_sql`; una cadena desconocida es un error), `NewTurn`, `TurnStarted`, `TurnOutcome`, `ConversationSummary`, `ConversationDetail` (con `flatten`) y `StoredMessage` (D4).
  - [x] T2.2 `WallClock`; `SystemWallClock`, que devuelve 0 si el reloj del sistema está antes de la época; y `FakeWallClock` (`#[cfg(test)]`) con `new`, `set` y `advance`.
  - [x] T2.3 `auto_title` y `validate_title` (D13), con `AUTO_TITLE_CHARS = 60` y `MAX_TITLE_CHARS = 120`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `titulo_colapsa_espacios_y_saltos` | `"  Explica\n\nlos   GGUF  "` | `"Explica los GGUF"` |
  | `titulo_de_60_no_se_recorta` | `"a"` × 60 | Igual, sin `…` |
  | `titulo_de_61_se_recorta_con_elipsis` | `"a"` × 61 | `"a"` × 60 + `"…"` |
  | `titulo_quita_espacio_antes_de_elipsis` | `"a"` × 59 + `" bbbb"` | `"a"` × 59 + `"…"` |
  | `titulo_no_parte_multibyte` | `"a"` × 59 + `"🦙"` + `"zz"` | `"a"` × 59 + `"🦙…"` |
  | `titulo_vacio_usa_conversacion` | `"   \n "` | `"Conversación"` |
  | `validar_titulo_recorta` | `"  Nuevo  "` | `Ok("Nuevo")` |
  | `validar_titulo_rechaza_vacio_y_blanco` | `""` y `"   "` | `Err(InvalidTitle)` en los dos casos |
  | `validar_titulo_limite_120` | `"ñ"` × 120 y × 121 | `Ok` y `Err(InvalidTitle)` |
  | `reloj_falso_avanza_a_demanda` | `FakeWallClock::new(1000)`, `advance(500)` | 1000 y después 1500 |
  | `json_resumen_para_la_ui` | `ConversationSummary { 7, "Hola", Some("qwen.gguf"), 1000, 2000 }` | `{"id":7,"title":"Hola","model_file":"qwen.gguf","created_at":1000,"updated_at":2000}` |
  | `json_detalle_para_la_ui` | Detalle con un asistente `complete` y `timings {412, 0, 412, 10842}` | Objeto plano con los campos del resumen en la raíz, **sin** `system_prompt`, y `"messages":[{"id":…,"role":"assistant","content":…,"reasoning":"","state":"complete","error":null,"finish_reason":"stop","timings":{"prompt_n":412,"cache_n":0,"predicted_n":412,"predicted_ms":10842}}]` |
  | `json_turno_iniciado_para_la_ui` | `TurnStarted` | `{"conversation":{…},"user_message_id":1,"assistant_message_id":2}` |
  | `json_resultado_de_turno_desde_la_ui` | `{"content":"Ho","reasoning":"","state":"stopped","error":null,"finish_reason":null,"timings":null}` | `TurnOutcome` con `state: Stopped`; con `"state":"paused"`, error de deserialización |
  | `json_estado_de_mensaje_en_minusculas` | Las 5 variantes | `"complete"`, `"streaming"`, `"stopped"`, `"interrupted"`, `"error"` |

### T3 — `HistoryStore`: operaciones sobre la BD (en memoria)
- **Ficheros/módulos:** `crates/core/src/history/store.rs` y `crates/core/src/history/mod.rs` (reexports)
- **Depende de:** T1, T2
- **Cubre:** CA1, CA2, CA5, CA6, CA9 (atomicidad), CA11, CA12, CA13, CA14 y CA16 (1000 mensajes)
- **Subtareas:**
  - [x] T3.1 `HistoryStore { conn, clock }` y `open_in_memory`, que activa `foreign_keys` y ejecuta `migrate`.
  - [x] T3.2 `start_turn` y `finish_turn`, con transacción y `prepare_cached` (D4).
  - [x] T3.3 `discard_turn`, `rename` y `delete`.
  - [x] T3.4 `list` y `conversation`, con la lectura tolerante de `timings`.
- **Tests unitarios** (con `FakeWallClock`; un "turno completo" es `start_turn` + `finish_turn` en `complete`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `inicio_de_turno_crea_conversacion_y_par` | Reloj en 1000; `start_turn { None, Some("qwen.gguf"), "Hola" }` | `conversation { title "Hola", model_file "qwen.gguf", created_at 1000, updated_at 1000 }`; en la BD, `user "Hola" complete seq 0` y `assistant "" streaming seq 1` |
  | `fin_de_turno_guarda_resultado` | Lo anterior; reloj en 2000; `finish_turn(asst, { "Buenas", "", Complete, None, Some("stop"), Some(412/0/412/10842) })` | `messages[1]` es igual (`assert_eq!`) al `StoredMessage` esperado; `updated_at 2000` |
  | `turno_siguiente_continua_seq` | 2 turnos completos y un 3.º con `Some(id)` | `seq` 4 y 5; el título no cambia |
  | `inicio_de_turno_actualiza_modelo` | Un turno con `"viejo.gguf"` y otro con `"nuevo.gguf"` | `model_file "nuevo.gguf"` |
  | `inicio_de_turno_vacio_es_invalido` | `user_content "  \n"` | `Err(InvalidTurn)`; `list()` vacío |
  | `inicio_de_turno_en_conversacion_inexistente` | `Some(99)` | `Err(NotFound)`; sin filas nuevas |
  | `inicio_de_turno_es_atomico` | Trigger de test `BEFORE INSERT ON messages WHEN NEW.role='assistant' BEGIN SELECT RAISE(ABORT,'x'); END`, y `start_turn { None, … }` | `Err(Sqlite(_))`; `list()` vacío y `messages` sin filas |
  | `fin_de_turno_rechaza_streaming` | `state = Streaming` | `Err(InvalidTurn)`; el mensaje sigue en `streaming` |
  | `fin_de_turno_dos_veces_es_invalido` | `finish_turn` dos veces | La 2.ª da `Err(InvalidTurn)`; queda el contenido de la 1.ª |
  | `fin_de_turno_sobre_user_es_invalido` | `finish_turn(user_id, …)` | `Err(InvalidTurn)` |
  | `fin_de_turno_inexistente_es_not_found` | `finish_turn(999, …)` | `Err(NotFound)` |
  | `fin_de_turno_predicted_ms_desbordado` | `predicted_ms = u64::MAX` | `Err(InvalidTurn)`; el mensaje sigue en `streaming` |
  | `lectura_de_timings_fuera_de_rango_es_none` | `UPDATE` directo con `prompt_n = -1` | `timings == None`, sin error |
  | `lista_ordenada_por_actividad` | `updated_at` 1000, 3000 y 2000 | Orden: 3000, 2000, 1000 |
  | `lista_desempata_por_id` | Dos conversaciones con `updated_at` 5000 | Primero la de `id` mayor |
  | `lista_vacia` | BD nueva | `Ok(vec![])` |
  | `renombrar_recorta_y_no_reordena` | Reloj en 9000; `rename(id, "  Nuevo  ")` | Resumen con `title "Nuevo"` y el `updated_at` anterior |
  | `renombrar_rechaza_titulo_invalido` | `""`, `"   "` y 121 `char` | `Err(InvalidTitle)`; el título no cambia |
  | `renombrar_inexistente_es_not_found` | `rename(99, "x")` | `Err(NotFound)` |
  | `borrar_elimina_en_cascada` | Conversación con 2 turnos; `delete` | `list()` vacío; `COUNT(*)` de `messages` = 0 |
  | `borrar_inexistente_es_not_found` | `delete(99)` | `Err(NotFound)` |
  | `borrar_no_toca_otras` | 2 conversaciones; se borra una | La otra queda igual (`assert_eq!` del detalle) |
  | `descartar_turno_borra_el_par` | 2 turnos, el último en `error`; `discard_turn` | Quedan `seq` 0 y 1; el siguiente `start_turn` usa `seq` 2 y 3 |
  | `descartar_turno_no_final_es_invalido` | `discard_turn` del primer asistente | `Err(InvalidTurn)`; siguen 4 mensajes |
  | `descartar_unico_turno_conserva_conversacion` | 1 turno; `discard_turn` | La conversación sigue en la lista, con 0 mensajes |
  | `conversacion_inexistente_es_not_found` | `conversation(99)` | `Err(NotFound)` |
  | `mensajes_de_un_mib_se_conservan` | `user` = `"ñ🦙a"` repetido hasta 1 048 576 bytes; `assistant` de 1 MiB | Contenido idéntico byte a byte; `title.chars().count() <= 61` |
  | `conversacion_de_mil_mensajes_en_orden` | 500 turnos completos (`"u{i}"` / `"a{i}"`) | 1000 mensajes en el orden `u0, a0, u1, a1…`, con roles alternos |

### T4 — Apertura desde fichero: ajustes, reparación, corrupción y bloqueo
- **Ficheros/módulos:** `crates/core/src/history/open.rs` y `crates/core/src/history/mod.rs`
- **Depende de:** T3
- **Cubre:** CA3, CA8, CA9 (`Busy` al escribir), CA10, CA15 y CA16
- **Subtareas:**
  - [x] T4.1 `HistoryStore::open`: crea el directorio padre con `create_dir_all` y aplica los ajustes de D2 en orden.
  - [x] T4.2 Corrupción (D9): cierra la conexión, renombra los ficheros a `.bak`, crea una BD nueva y devuelve `recovered: true`. `Busy` y `NewerSchema` se propagan sin tocar nada.
  - [x] T4.3 Reparación de los mensajes en `streaming` (D8).
  - [x] T4.4 Bloqueo exclusivo (D2.1, issue #277):
    - `locking_mode = EXCLUSIVE` después de WAL, `synchronous` y `foreign_keys`;
    - adquisición efectiva del bloqueo antes de migrar y reparar;
    - en `prepare_connection`, el orden de los pasos de D2.
- **Tests unitarios** (en `tempfile::tempdir()`, con `busy_timeout` de 0):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `abrir_crea_directorio_y_fichero` | `dir/sub/history.db` inexistente | `Ok(Opened { recovered: false })`; el fichero existe |
  | `ajustes_de_conexion_aplicados` | `open` | `journal_mode == "wal"`, `synchronous == 1` y `foreign_keys == 1` |
  | `fichero_vacio_es_bd_nueva` | `history.db` existe con 0 bytes | `Ok(Opened { recovered: false })`; sin `.bak`; `start_turn` funciona |
  | `reabrir_fichero_conserva_conversaciones` | Escribir 2 conversaciones, `drop` y volver a abrir | `list()` y `conversation(id)` iguales a los de antes (`assert_eq!`) |
  | `apertura_repara_mensajes_en_curso` | Un asistente `streaming "Ho"` y otro `streaming ""` (con `start_turn` y `drop` sin `finish`) | `interrupted "Ho"` y `error ""`, los dos con `error == "La app se cerró antes de terminar la respuesta"` |
  | `apertura_no_toca_mensajes_terminados` | Mensajes `complete`, `stopped` y `error` | Iguales tras reabrir |
  | `bd_corrupta_se_respalda_y_se_recrea` | `history.db` = `b"no soy sqlite"` | `recovered: true`; `.bak` con exactamente esos bytes; `list()` vacío y `start_turn` funciona |
  | `bd_corrupta_respalda_wal_y_shm` | Fichero corrupto más `-wal` y `-shm` con bytes conocidos | Los tres `.bak` con sus bytes originales; la BD nueva abre |
  | `bd_corrupta_pisa_copia_anterior` | Ya existe un `.bak` con `b"viejo"` | El `.bak` pasa a tener los bytes del fichero corrupto actual |
  | `bd_de_version_mas_nueva_no_se_toca` | `user_version = 99` | `Err(NewerSchema { found: 99, .. })`; mismos bytes; sin `.bak` |
  | `apertura_bloqueada_es_busy_y_no_respalda` | (a) Otra conexión cruda con `PRAGMA locking_mode = EXCLUSIVE` y una escritura que retiene el bloqueo. (b) Un `HistoryStore` A abierto con una conversación, y se abre B sobre el mismo fichero | (a) `Err(Busy)`; sin `.bak`; tras `COMMIT` y `drop` de la otra conexión, `open` da `Ok` con `recovered: false` y los datos intactos. (b) `Err(Busy)` para B; sin `.bak`; tras `drop(A)`, `open` da `Ok` con `recovered: false` y la conversación de A |
  | `escritura_con_bd_bloqueada_es_busy` | A abierto. Otra conexión cruda (`busy_timeout` 0) intenta `SELECT COUNT(*) FROM conversations` y `BEGIN IMMEDIATE` | Las dos dan `SQLITE_BUSY` y se traducen a `HistoryError::Busy`. El `start_turn` de A da `Ok`, porque su bloqueo no se ve afectado. Tras `drop(A)`, la conexión cruda lee sin error y ve la conversación |
  | `segunda_apertura_no_repara_turno_en_curso` | A abierto, con un `start_turn` cuyo asistente queda en `streaming` (`"Ho"` escrito con `UPDATE` por la conexión de A). Se abre B sobre el mismo fichero | B da `Err(Busy)`. Después, `A.finish_turn(asst, complete "Hola")` da `Ok` y `A.conversation` muestra el asistente `complete "Hola"` sin error. Tras `drop(A)` y reabrir, sigue `complete` (no se repara) |
  | `bloqueo_se_adquiere_sin_escrituras_pendientes` | BD ya migrada a v1, sin mensajes en `streaming` y cerrada (la apertura no tiene nada que migrar ni reparar). Se abre A y luego B | B da `Err(Busy)`: el bloqueo de A existe aunque la apertura no haya escrito nada |
  | `ajustes_incluyen_bloqueo_exclusivo` | `open` | `PRAGMA locking_mode` devuelve `"exclusive"` |
  | `plan_de_consulta_usa_indices` | `EXPLAIN QUERY PLAN` de las consultas de `conversation` y `list` (constantes `pub(crate)`) | La de mensajes incluye `messages_by_conversation` y no `SCAN messages`; la de la lista incluye `conversations_by_updated` y no `USE TEMP B-TREE` |

### T5 — Comandos Tauri `history_*` y estado tolerante a fallos
- **Ficheros/módulos:** `src-tauri/src/commands/history.rs` (nuevo), `src-tauri/src/commands.rs`, `src-tauri/src/lib.rs` (registro, `app.manage(commands::history::production_state(&local_data_dir))` **sin `?`**, y test de registro)
- **Depende de:** T4
- **Cubre:** CA9, CA11, CA15 y CA16 (`spawn_blocking`)
- **Subtareas:**
  - [x] T5.1 `HistoryAppState` (D10). `production_state(dir)` abre con 2000 ms y `SystemWallClock`; `state_in(dir, options, clock)` es para los tests.
  - [x] T5.2 `run_history`: si el estado es `Unavailable` → `HistoryUnavailable`; si no, `spawn_blocking` y `lock`. Un `Mutex` envenenado → `HistoryWrite`.
  - [x] T5.3 Los 8 comandos. `history_start_turn` lee `server.running().await` **antes** de `spawn_blocking`.
  - [x] T5.4 `From<HistoryError> for ErrorPayload` (D10).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `estado_disponible_en_directorio_nuevo` | `state_in(tempdir)` | `{ available: true, recovered: false }` |
  | `estado_recuperado_con_bd_corrupta` | `history.db` con basura | `{ available: true, recovered: true }` |
  | `estado_no_disponible_con_bd_mas_nueva` | `user_version = 99` | `{ available: false, recovered: false }`; cualquier operación da `code "HistoryUnavailable"` |
  | `estado_no_disponible_no_impide_arrancar` | `history.db` es un **directorio** | `Unavailable`, sin `Err` ni pánico |
  | `inicio_de_turno_con_servidor_guarda_su_modelo` | `start_turn_with(state, Some(RunningServer { model_file: "qwen.gguf", .. }), None, "Hola")` | `model_file == Some("qwen.gguf")` |
  | `inicio_de_turno_sin_servidor_guarda_modelo_nulo` | `running = None` | `model_file == None` |
  | `error_payload_historial_codigos` | Cada `HistoryError` | `code` y `message` exactos (D10) |
  | `error_payload_historial_sin_detalle` | `Sqlite("C:\\secreto\\history.db")` e `Io(…)` | El mensaje no contiene `secreto` ni `history.db` |
  | `json_estado_del_historial_para_la_ui` | `{ available: true, recovered: false }` | `{"available":true,"recovered":false}` |
  | `ipc_comandos_de_historial_registrados` (en `lib.rs`) | Los 8 `history_*` | Ninguno responde `Command … not found` |

### T6 — UI: tipos, api y formato del historial
- **Ficheros/módulos:** `ui/src/lib/history/{types,api,format}.ts` y sus `*.test.ts`
- **Depende de:** T5
- **Cubre:** el contrato de CA1, CA2, CA5, CA6, CA13 y CA15
- **Subtareas:**
  - [x] T6.1 Tipos espejo de Rust: `ConversationSummary`, `StoredMessage`, `ConversationDetail` (sin `system_prompt`), `TurnStarted`, `TurnOutcome` y `HistoryStatus`. La cabecera remite a los tests `json_*` de T2 y T5.
  - [x] T6.2 `createHistoryApi({ invoke })` con `status`, `list`, `open`, `startTurn(conversationId, userContent)`, `finishTurn`, `discardTurn`, `rename` y `remove`. Los rechazos se propagan sin envolver.
  - [x] T6.3 `formatConversationDate(ms, timeZone?)` (D11).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `api_historial_inicio_de_turno_args` | `startTurn(null, "Hola")` | `invoke("history_start_turn", { conversationId: null, userContent: "Hola" })` (`toEqual`) |
  | `api_historial_fin_de_turno_args` | `finishTurn(2, outcome)` | `invoke("history_finish_turn", { assistantMessageId: 2, outcome })` |
  | `api_historial_descartar_renombrar_borrar_args` | `discardTurn(2)`, `rename(7, "N")`, `remove(7)` | `{ assistantMessageId: 2 }`, `{ id: 7, title: "N" }` y `{ id: 7 }`, cada uno con su comando |
  | `api_historial_lista_y_abrir` | `list()`, `open(7)` | `history_list` con `{}` y `history_open` con `{ id: 7 }`; devuelve lo del mock (`toBe`) |
  | `api_historial_propaga_rechazo` | `invoke` rechaza con `ipcError` | `rejects.toBe(ipcError)` |
  | `fecha_de_conversacion_en_utc` | `Date.UTC(2026, 11, 14, 9, 5)`, `"UTC"` | `"14/12/2026 09:05"` |
  | `fecha_de_conversacion_medianoche` | `Date.UTC(2027, 0, 1, 0, 0)`, `"UTC"` | `"01/01/2027 00:00"` |
  | `fecha_de_conversacion_respeta_zona` | `Date.UTC(2026, 11, 14, 23, 30)`, `"Europe/Madrid"` | `"15/12/2026 00:30"` |

### T7 — UI: `TurnPersister` y `HistoryList`
- **Ficheros/módulos:** `ui/src/lib/history/persister.ts`, `ui/src/lib/history/list.svelte.ts` (clase y singleton `historyList`) y sus tests
- **Depende de:** T6
- **Cubre:** CA1, CA9, CA13 y CA14 (orden)
- **Subtareas:**
  - [x] T7.1 `TurnPersister` (D6) con `newSession`, `registerLoadedTurn`, `beginTurn`, `finishTurn`, `discardTurn`, `idle()`, `onFailure` y `onTurnStarted`.
  - [x] T7.2 `HistoryList`:
    - estado: `status` (`idle`, `loading` o `error`), `conversations`, `error` y `availability`;
    - `refresh()`: llama a `status` y a `list`; gana la respuesta más reciente (contador);
    - `upsert(summary)`: quita el id si ya estaba y lo inserta el primero;
    - `rename` y `remove`, que propagan el rechazo.
- **Tests unitarios** (api falsa con promesas diferidas, sin temporizadores):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `persister_inicia_y_termina_en_orden` | `beginTurn` y `finishTurn` con `startTurn` pendiente | `finishTurn` no llega a la api hasta que se resuelve `startTurn`; después llega con su `assistant_message_id` |
  | `persister_segundo_turno_usa_id_de_conversacion` | Dos `beginTurn` en una sesión nueva | 1.º con `conversationId: null`; 2.º con el id devuelto al 1.º |
  | `persister_sesion_abierta_usa_su_id` | `newSession(7)` y `beginTurn` | `conversationId: 7` |
  | `persister_fallo_detiene_la_sesion` | `startTurn` rechaza `{code: "HistoryBusy", message: "M"}`; después `finishTurn` y otro `beginTurn` | `onFailure("M")` exactamente una vez; nada más llega a la api |
  | `persister_no_disponible_es_silencioso` | `startTurn` rechaza `{code: "HistoryUnavailable"}`; después `finishTurn` | Sin `onFailure`; `finishTurn` no llega a la api |
  | `persister_sesion_nueva_tras_fallo_reintenta` | Fallo, `newSession(null)` y `beginTurn` | `startTurn` con `conversationId: null` |
  | `persister_not_found_se_ignora` | `finishTurn` rechaza con `HistoryNotFound` | Sin `onFailure`; el siguiente `beginTurn` llega a la api |
  | `persister_descartar_antes_de_reiniciar` | `discardTurn(a)` y `beginTurn(b)` | Orden de llamadas: `history_discard_turn`, `history_start_turn` |
  | `persister_descartar_turno_cargado` | `registerLoadedTurn("h12", {…12})` y `discardTurn("h12")` | `discardTurn(12)` |
  | `persister_notifica_turno_iniciado` | `beginTurn` con `requestId 3` resuelto | `onTurnStarted(3, turnStarted)` (`toBe`) |
  | `lista_historial_carga_estado_y_lista` | `refresh()` | `availability` y `conversations` iguales a los del mock; `status "idle"` |
  | `lista_historial_no_disponible_no_lista` | `status` devuelve `{available: false}` | No se llama a `history_list`; `conversations []` |
  | `lista_historial_error_y_reintento` | `list` rechaza y después responde | `"error"` con el mensaje; tras el 2.º `refresh`, `"idle"` con la lista |
  | `lista_historial_respuesta_tardia_no_pisa` | Dos `refresh`; la 1.ª responde la última | Queda la lista de la 2.ª |
  | `lista_historial_upsert_pone_primera` | Lista `[3, 5]`; `upsert(5 con título nuevo)` y `upsert(9)` | `[9, 5, 3]`; el 5 con el título nuevo |
  | `lista_historial_renombrar_actualiza` | `rename(7, "N")` | El 7 pasa a `"N"` y conserva su posición |
  | `lista_historial_borrar_quita` | `remove(7)` | Sin el 7; `history_delete` con `{ id: 7 }` |
  | `lista_historial_borrar_propaga_rechazo` | `history_delete` rechaza | `rejects.toBe(error)`; el 7 sigue en la lista |

### T8 — UI: reducer con conversación cargada
- **Ficheros/módulos:** `ui/src/lib/chat/state.ts` y `ui/src/lib/chat/state.test.ts`
- **Depende de:** T6
- **Cubre:** CA2, CA8 y parte de CA6 y CA11
- **Subtareas:**
  - [x] T8.1 `conversation` en `ChatState`, `null` en `initialState`. `newConversation` lo pone a `null`, y `alreadyEmpty` exige además `conversation === null`.
  - [x] T8.2 `load`, `conversationSaved` y `conversationRenamed` (D7), y `fromStored` como función pura exportada.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `reducer_carga_conversacion_guardada` | Estado con `nextRequestId 5`, `systemPrompt "S"` y `temperature 0.7`; `load` de un detalle con 2 turnos completos (id 7, "Título", "qwen.gguf") | 4 `Msg` con ids `"h1"`…`"h4"`; `conversation {7, "Título", "qwen.gguf"}`; `idle`; se conservan `nextRequestId 5`, `systemPrompt "S"` y `temperature 0.7` |
  | `reducer_carga_no_cambia_el_prompt_global` | `systemPrompt "Global"` y `load` | `systemPrompt "Global"` |
  | `reducer_carga_calcula_contexto` | Último `complete` con `timings {1000, 200, 412, …}` | `contextUsed 1612` |
  | `reducer_carga_sin_timings_contexto_nulo` | Ningún asistente con `timings` | `contextUsed null` |
  | `reducer_carga_respeta_reglas_de_envio` | Un turno `complete` y otro con el asistente `error ""`; `load` y `send("Nuevo")` | `toRequestMessages` = `[user1, asst1, user "Nuevo"]` |
  | `reducer_carga_conserva_error_y_razonamiento` | `reasoning "r"`, `interrupted`, `error "E"` | Se conservan los tres; con `error null`, la clave `error` no existe |
  | `reducer_guardado_pone_conversacion` | `send("Hola")` (id 0) y `conversationSaved({requestId: 0, summary})` | `conversation` tomada del resumen |
  | `reducer_guardado_tardio_se_ignora` | `send` (id 0), `newConversation` y `conversationSaved({requestId: 0})` | Mismo objeto de estado (`toBe`); `conversation null` |
  | `reducer_renombrado_solo_si_coincide` | `conversation.id 7`; renombrado con id 8 y después con id 7 → `"N"` | Con el 8, sin cambios (`toBe`); con el 7, `title "N"` |
  | `reducer_nueva_conversacion_quita_conversacion` | `conversation` no nula y sin mensajes | `conversation null` (objeto nuevo) |

### T9 — UI: `ChatStore` con persistencia, apertura y conversación por defecto
- **Ficheros/módulos:** `ui/src/lib/chat/store.svelte.ts` y `ui/src/lib/chat/store-history.test.ts` (nuevo; `store.test.ts` no se toca)
- **Depende de:** T7, T8
- **Cubre:** CA1, CA2, CA6, CA7, CA9, CA14, CA17 y CA18
- **Subtareas:**
  - [x] T9.1 Dependencias opcionales `history?: HistoryApi` y `onSaved?: (summary) => void`. Sin `history` no se persiste nada. El singleton `chatStore` usa `createHistoryApi()` y `onSaved: (s) => historyList.upsert(s)`. Nuevo estado `saveWarning`.
  - [x] T9.2 En `startRequest`: `beginTurn` para `send` y `retry`. En `retry`, antes, `discardTurn` del último asistente.
  - [x] T9.3 En `applyEvents`: con un evento terminal que el reducer aplica, `finishTurn` con el mensaje resultante.
  - [x] T9.4 `newConversation()` y `open(id)`:
    - si hay un asistente en `streaming`, `finishTurn` como `stopped` con el parcial **antes** de despachar;
    - después, `newSession` y `saveWarning = null`;
    - `open` despacha `load` y registra los turnos cargados;
    - si `open` es rechazado, se propaga y el estado no cambia.
  - [x] T9.5 `openDefault()` (D12), `conversationDeleted(id)` y `conversationRenamed(summary)`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `store_historial_guarda_turno_completo` | `send("Hola")`, `Delta "Buenas"` y `Done {stop, timings}` | `history_start_turn {null, "Hola"}` y después `history_finish_turn {asst, {"Buenas", "", "complete", null, "stop", timings}}` |
  | `store_historial_pone_titulo_y_avisa_a_la_lista` | `startTurn` resuelve con `title "Hola"` | `state.conversation.title === "Hola"`; `onSaved` llamado una vez con ese resumen (`toBe`) |
  | `store_historial_guarda_detenido` | `send`, `Delta "Ho"` y `Cancelled` | `finishTurn` con `stopped` y `"Ho"` |
  | `store_historial_guarda_error` | `Error {Connect, "M"}` sin deltas | `finishTurn` con `state "error"` y `error "M"` |
  | `store_historial_cambiar_durante_generacion_guarda_parcial` | `send`, `"Ho"` aplicado, `newConversation()` y después `Cancelled` del id antiguo | Exactamente 1 `finishTurn` (`stopped "Ho"`); se llama a `chat_cancel` |
  | `store_historial_reanuda_con_contexto` | `setSystemPrompt("S")`, `open(7)` con 2 turnos y `send("Tercero")` | `chat_send` con `"S"` y 5 mensajes; `history_start_turn` con `conversationId: 7` |
  | `store_historial_abrir_rechazado_no_cambia` | `history_open` rechaza | `rejects.toBe(error)`; mismo objeto de estado |
  | `store_historial_reintentar_descarta_y_reinicia` | Turno con `Error` y `retry()` | Orden: `history_discard_turn`, `history_start_turn` |
  | `store_historial_aviso_de_guardado` | `startTurn` rechaza `{HistoryBusy, "M"}`; después otro `send` | `saveWarning === "M"`; un solo `history_start_turn`; el 2.º `send` llama a `chat_send` |
  | `store_historial_nueva_conversacion_limpia_aviso` | Con `saveWarning`, `newConversation()` | `saveWarning null` |
  | `store_historial_borrar_la_abierta_vacia_el_chat` | `open(7)` y `conversationDeleted(7)` | `messages []` y `conversation null` |
  | `store_historial_borrar_otra_no_cambia` | `open(7)` y `conversationDeleted(8)` | Mismo objeto de estado |
  | `store_abrir_por_defecto_abre_la_mas_reciente` | Chat intacto; `history_list` = `[{id 9, updated_at 3000}, {id 4, updated_at 1000}]` | `history_open {id: 9}`; `conversation.id 9` |
  | `store_abrir_por_defecto_sin_conversaciones` | `history_list` = `[]` | No llama a `history_open`; el estado no cambia |
  | `store_abrir_por_defecto_no_sustituye_la_actual` | Con mensajes en el chat | No llama ni a `history_list` ni a `history_open` |
  | `store_abrir_por_defecto_solo_una_vez` | `openDefault()` dos veces con el chat intacto y la lista vacía | `history_list` una sola vez |
  | `store_abrir_por_defecto_respuesta_tardia` | `history_list` pendiente; `send("Hola")`; después la lista responde con `[9]` | No se llama a `history_open`; el chat conserva "Hola" |
  | `store_abrir_por_defecto_lista_rechazada` | `history_list` rechaza | Ningún rechazo sin capturar; el estado no cambia |
  | `store_sin_historial_no_llama_a_history` | Sin `history`: `send`, `Done` y `openDefault()` | Ninguna llamada `history_*`; el chat funciona como hoy |

### T10 — UI: componente `NavChat` (desplegable) y su CSS
- **Ficheros/módulos:** `ui/src/lib/history/NavChat.svelte`, `ui/src/lib/history/HistoryItem.svelte`, `ui/src/lib/history/nav-history.css`, `ui/src/lib/history/NavChat.test.ts`, `ui/src/lib/history/HistoryItem.test.ts` y `ui/src/theme.test.ts` (importa `nav-history.css` en `sin_hex_fuera_de_root` y tiene un `describe` propio)
- **Depende de:** T7, T9
- **Cubre:** CA5, CA6, CA10, CA13, CA15 y CA17
- **Subtareas:**
  - [x] T10.1 `NavChat`. Props: `list: HistoryList`, `chat: ChatStore`, `active: boolean`, `timeZone?: string` y `onNavigate(id: SectionId)`. El estado `expanded` lo recibe como `$bindable` para que sobreviva a los remontajes. Al montarse llama a `list.refresh()`. Fila, lista, avisos y estados según D11.
  - [x] T10.2 `HistoryItem`: abrir, "⋯", renombrar en línea y borrar en dos pasos. Al abrir llama a `chat.open(id)` y a `onNavigate("chat")`; al renombrar, a `list.rename` y `chat.conversationRenamed`; al borrar, a `list.remove` y `chat.conversationDeleted`.
  - [x] T10.3 `nav-history.css` según D11.
- **Tests unitarios** (`@testing-library/svelte` con `mockTauri`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `nav_chat_boton_y_desplegable` | Montaje plegado | Botón "Chat" y botón "Mostrar conversaciones" con `aria-expanded="false"`, `aria-controls="nav-conversations"` y el texto "▼"; no existe `#nav-conversations` |
  | `nav_chat_desplegar_con_teclado` | Foco en el toggle y Enter; después Espacio | Primero `aria-expanded="true"`, "▲", `aria-label` "Ocultar conversaciones" y aparece `#nav-conversations`; después se pliega |
  | `nav_chat_pulsar_chat_navega_despliega_y_abre_por_defecto` | Plegado, con `history_list` = `[{id 9}]`; clic en "Chat" | `onNavigate("chat")`; `aria-expanded="true"`; `history_open {id: 9}` |
  | `nav_chat_lista_conversaciones` | 2 resúmenes, `"UTC"` | 2 `li` en orden; nombre del 1.º botón con el título y `"14/12/2026 09:05"`; atributo `title` = título completo |
  | `nav_chat_marca_la_abierta` | `chat.state.conversation.id = 7` | Solo el botón del 7 tiene `aria-current="true"`; ninguno tiene `"page"` |
  | `nav_chat_vacio` | `[]` | Texto exacto "Sin conversaciones guardadas" |
  | `nav_chat_cargando` | `history_list` pendiente | `role="status"` con "Cargando…" |
  | `nav_chat_error_y_reintento` | `history_list` rechaza `{message: "M"}`; clic en "Reintentar" | `role="alert"` con "M"; 2.ª llamada a `history_list` |
  | `nav_chat_historial_no_disponible` | `history_status {available: false}` | Texto exacto "Historial no disponible: las conversaciones no se guardarán."; sin llamada a `history_list` |
  | `nav_chat_aviso_de_recuperacion` | `{available: true, recovered: true}` | Texto exacto "El historial estaba dañado: se guardó una copia (history.db.bak) y se empezó uno nuevo." |
  | `nav_chat_abrir_rechazado_muestra_error` | `history_open` rechaza `{message: "La conversación ya no existe"}` | `role="alert"` con ese texto; se vuelve a llamar a `history_list` |
  | `nav_chat_sin_style` | Montaje desplegado con lista | Ningún atributo `style` |
  | `item_abre_conversacion` | Clic en el título del 7 | `history_open {id: 7}` y `onNavigate("chat")`, una vez cada uno |
  | `item_opciones_con_aria_expanded` | Clic en "Opciones de Hola" | `aria-expanded="true"`; aparecen "Renombrar" y "Borrar" |
  | `item_renombra_en_linea` | "Renombrar", escribir "Nuevo" y Enter | `history_rename {id: 7, title: "Nuevo"}`; el título del `li` pasa a "Nuevo"; desaparece el `input` |
  | `item_renombrar_escape_cancela_y_devuelve_foco` | "Renombrar" y Escape | Ninguna llamada; vuelve el título; el foco queda en "Opciones de …" |
  | `item_renombrar_muestra_error` | `history_rename` rechaza `{InvalidTitle, "El título debe tener entre 1 y 120 caracteres"}` | `role="alert"` con ese texto; el `input` sigue abierto |
  | `item_borrar_pide_confirmacion` | "Borrar" y "Cancelar" | Ninguna llamada a `history_delete` |
  | `item_borrar_confirmado` | "Borrar" y "Confirmar borrado" | `history_delete {id: 7}`; el `li` desaparece |
  | `item_sin_style` | Montaje en modo renombrar | Ningún atributo `style` |
  | `nav_history_css_sin_hex_y_overflow_acotado` (en `theme.test.ts`) | `nav-history.css` | Sin hex; selectores con `overflow`: solo `.nav-conversations` y `.history-title` |
  | `nav_history_css_no_redefine_el_sidebar` (en `theme.test.ts`) | `ruleSelectors(navHistoryCss)` | No contiene `nav`, `nav button`, `.shell` ni `main`; tampoco contiene `width: 12rem` |
  | `nav_history_css_lista_acotada` (en `theme.test.ts`) | `.nav-conversations` | `max-height: 40vh` y `overflow-y: auto` |
  | `nav_history_css_tactil_y_recorte` (en `theme.test.ts`) | `.nav-chat-toggle` y `.history-title` | `min-height: 44px` y `width: 2.75rem`; `text-overflow: ellipsis` y `white-space: nowrap` |

### T11 — Integración en `App.svelte` y tests de navegación
- **Ficheros/módulos:** `ui/src/App.svelte` y `ui/src/App.test.ts`
- **Depende de:** T10
- **Cubre:** CA1 (lista viva), CA2, CA5, CA6, CA17 y CA18
- **Subtareas:**
  - [x] T11.1 En el `#each SECTIONS`, la sección `chat` se pinta con `<NavChat list={historyList} chat={chatStore} active={active === "chat"} bind:expanded={chatExpanded} onNavigate={(id) => (active = id)} />`. Los botones del resto de secciones solo ganan la clase `nav-section`, igual que el de "Chat", sin otros cambios. `navigation.ts` no cambia.
  - [x] T11.2 En `App.test.ts`, `navigationButtons()` pasa a ser `sectionButtons()`, que toma solo los `button.nav-section` del `nav`. Los asertos de los tests existentes no cambian. `mockIPC` responde a `history_status` y `history_list` en los tests que entran en Chat.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `muestra_seis_botones_de_navegacion` (existente, con `sectionButtons`) | Montaje | Las 6 etiquetas de `SECTIONS`, en orden |
  | `navega_a_cada_seccion` (existente, con `sectionButtons`) | Clic en cada sección | Un solo `aria-current="page"`, en la sección pulsada |
  | `app_chat_tiene_desplegable_en_la_barra` | Montaje | Dentro de `nav`, un botón "Mostrar conversaciones" con `aria-expanded="false"`, colocado justo después de "Chat" en el orden del DOM |
  | `app_desplegable_se_conserva_al_cambiar_de_seccion` | Desplegar, ir a "Biblioteca" y volver a mirar el `nav` | Sigue con `aria-expanded="true"` y la lista visible |
  | `nav_chat_abrir_conversacion_navega_y_carga` | Desde "Explorar", desplegar y pulsar la conversación 7 (`history_open` con 2 turnos) | `h1` "Chat"; se ven los 4 mensajes; `.chat-conversation-title` con su título |
  | `nav_chat_conversacion_nueva_aparece_primera` | En Chat, enviar "Hola"; `history_start_turn` resuelve con el resumen 11 | El primer `li` del desplegable es "Hola" (id 11), sin otra llamada a `history_list` |
  | `nav_chat_renombrar_actualiza_cabecera` | Conversación 7 abierta; renombrarla a "N" en el desplegable | `.chat-conversation-title` muestra "N" |
  | `nav_chat_borrar_la_abierta_vacia_el_chat` | Conversación 7 abierta; borrarla | El `log` de la conversación queda vacío; no hay título en la cabecera |
  | `app_chat_sin_conversaciones_queda_vacia` | `history_list` = `[]`; clic en "Chat" | `h1` "Chat"; sin mensajes; ninguna llamada a `history_open` |

### T12 — Avisos en `Chat.svelte` y verificación manual en Windows
- **Ficheros/módulos:** `ui/src/views/Chat.svelte`, `ui/src/views/Chat.test.ts` y `ui/src/lib/chat/chat.css` (solo las 4 reglas nuevas de D11)
- **Depende de:** T9, T11
- **Cubre:** CA9, CA11, CA15 y CA18
- **Subtareas:**
  - [x] T12.1 Prop opcional `history?: HistoryList` (por defecto, `historyList`), y `span.chat-conversation-title`, `p.chat-history-unavailable`, `p.chat-save-warning` y `p.chat-model-notice` (D11).
  - [x] T12.2 Comprobar que `chat_punto_de_apilado`, `chat_overflow_acotado` y el resto de `theme.test.ts` siguen en verde sin cambiar sus asertos.
  - [x] T12.3 Verificación manual en Windows, que se anota en el PR (hecha por el usuario el 2026-12-14: los 6 pasos OK). Los pasos:
    1. chatear, cerrar la app, reabrir y continuar;
    2. pulsar "Chat" al arrancar y comprobar que se abre la conversación más reciente;
    3. renombrar y borrar desde el desplegable, solo con el teclado;
    4. cerrar la app a mitad de una respuesta y reabrirla (CA8);
    5. sustituir `history.db` por basura y arrancar (CA10);
    6. con una respuesta en curso en la primera instancia, abrir una segunda (CA15). Esperado:
       - la segunda muestra los dos avisos de historial no disponible y chatea sin guardar;
       - la respuesta de la primera termina y se guarda como `complete`;
       - al cerrar las dos y reabrir, esa respuesta no aparece reparada como `error`.

    macOS se cubre solo con la compilación en la CI.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `vista_chat_historial_no_disponible_permanente` | `history.availability = {available: false}`; enviar "Hola" y después pulsar "Nueva conversación" | `role="status"` con el texto exacto "El historial no está disponible: las conversaciones no se guardarán.", presente antes, durante y después; `chat_send` llamado; no aparece `.chat-save-warning` |
  | `vista_chat_sin_aviso_si_disponible` | `{available: true}` | No existe `.chat-history-unavailable` |
  | `vista_chat_aviso_de_guardado` | `history_start_turn` rechaza `{message: "M"}`; enviar | `role="alert"` con el texto exacto "No se pudo guardar esta conversación en el historial: M. Puedes seguir chateando, pero no se guardará." |
  | `vista_chat_aviso_de_modelo_distinto` | Conversación con `"viejo.gguf"`; `server_running` con `"nuevo.gguf"` | `role="status"` con "Esta conversación usó viejo.gguf. Las respuestas nuevas usarán el modelo en marcha." |
  | `vista_chat_aviso_de_modelo_sin_servidor` | `"viejo.gguf"`; servidor en `Stopped` | Aparece el aviso |
  | `vista_chat_sin_aviso_si_coincide_el_modelo` | `"qwen.gguf"` en la conversación y en el servidor | No existe `.chat-model-notice` |
  | `vista_chat_titulo_de_la_conversacion` | `conversation.title "Hola"` | `.chat-conversation-title` con el texto "Hola"; sin conversación, el elemento no existe |
  | `vista_chat_sin_style` | Con los tres avisos | Ningún atributo `style` |

### T13 — Benchmark reproducible de apertura (`history_bench`)
- **Ficheros/módulos:** `crates/core/examples/history_bench.rs` y `crates/core/Cargo.toml` (`[[example]] name = "history_bench"` con `test = true`, para que `cargo test --workspace` ejecute sus tests unitarios; puede usar `tempfile`, que es dev-dependency), y `docs/DESARROLLO.md` (una fila en la tabla Comandos)
- **Depende de:** T4
- **Cubre:** CA16
- **Subtareas:**
  - [x] T13.1 `parse_args(&[String]) -> Result<BenchConfig, String>`:
    - `--messages` (por defecto 1000, par y ≥ 2), `--reps` (por defecto 50, ≥ 1) y `--max-median-ms` (por defecto 50, > 0);
    - un argumento desconocido o un valor no válido es un error.
  - [x] T13.2 `median(&mut [Duration])` y `percentile(&mut [Duration], 95)` por rango más cercano (`ceil(p/100 · n)`), más `report(...) -> String`.
  - [x] T13.3 `main() -> ExitCode`:
    1. crea un `tempdir` y una BD con una conversación de `messages / 2` turnos completos con contenido determinista (usuario de 200 bytes y asistente de 2 KiB, con texto fijo y el índice);
    2. en cada repetición mide con `Instant` `HistoryStore::open` (conexión nueva), `conversation(id)` y el total, y comprueba que se cargan `messages` mensajes. El store que crea los datos y el de cada repetición se cierran (`drop`) antes de abrir el siguiente, porque el bloqueo exclusivo (D2.1) haría fallar la siguiente apertura con `Busy`. El `drop` queda fuera de la medida;
    3. imprime la mediana y el p95 de cada serie en ms con dos decimales;
    4. devuelve `ExitCode::from(1)` si la mediana del total supera `max_median_ms`, `2` si los argumentos o la E/S fallan, y `SUCCESS` en otro caso.

    Sin `unwrap`/`expect` fuera de los tests (R7).
  - [x] T13.4 En `docs/DESARROLLO.md`, la fila «Benchmark del historial (fuera del gate)» con `cargo run --release -p app-llama-core --example history_bench -- --messages 1000 --reps 50 --max-median-ms 50`. El orchestrator pega la salida en el PR.
- **Tests unitarios** (en el propio example; sin medir tiempo):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `bench_argumentos_por_defecto` | `[]` | `BenchConfig { messages: 1000, reps: 50, max_median_ms: 50 }` |
  | `bench_argumentos_explicitos` | `["--messages", "200", "--reps", "5", "--max-median-ms", "10"]` | `{200, 5, 10}` |
  | `bench_argumentos_invalidos` | `["--messages", "999"]`, `["--reps", "0"]`, `["--max-median-ms", "x"]`, `["--otro"]` | `Err(_)` en todos |
  | `bench_mediana_impar_y_par` | `[3, 1, 2]` ms y `[4, 1, 3, 2]` ms | 2 ms y 2.5 ms |
  | `bench_p95_rango_mas_cercano` | 1..=20 ms | 19 ms |
  | `bench_p95_un_elemento` | `[7]` ms | 7 ms |
  | `bench_informe_formato` | Mediana de 12.345 ms y p95 de 20 ms | Contiene `"mediana 12.35 ms"` y `"p95 20.00 ms"` |
  | `bench_supera_umbral` | `exceeds(median = 51 ms, max = 50)` y `(50 ms, 50)` | `true` y `false` |

## Fuera de alcance

- Búsqueda en el historial (también la de texto completo con FTS5), filtros y etiquetas.
- Exportar o importar conversaciones y sincronizarlas.
- Ramas de conversación y edición de mensajes anteriores (solo Reintentar reescribe el último turno).
- Guardar el prompt de sistema o las sobrescrituras de muestreo por conversación: siguen siendo globales de la sesión.
- Persistir el prompt global entre reinicios de la app.
- Puntos de control periódicos durante el streaming: un cierre a mitad de respuesta pierde el parcial (D8).
- Paginación o carga perezosa de la lista y de los mensajes.
- `VACUUM` o compactación tras borrar, y cifrado de la BD.
- Reintentar abrir la BD durante la sesión (por ejemplo, cuando se cierra la otra instancia que tenía el bloqueo).
- Instancia única de la app (`tauri-plugin-single-instance`), que llevaría a la ventana ya abierta en lugar de arrancar una segunda instancia sin historial. Posible plan futuro (D2.1).
- Migrar a SQLite los datos que hoy se guardan en JSON.
- Cambiar `chat_send`/`chat_cancel`, `SECTIONS`, el ancho de `nav` o la geometría de columnas del chat.
- Verificación manual en macOS (solo cuenta la compilación en la CI).
- Ejecutar el benchmark en el quality gate o en la CI.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| `bundled` exige un compilador de C y alarga el build en frío | MSVC ya es un prerrequisito de Tauri y la CI lo tiene. T1.1 comprueba que solo entran las features declaradas. |
| La API de `rusqlite` 0.44 no es como se supone | La versión queda fijada en `Cargo.lock` (`--locked`). Solo se usan APIs estables (`Connection`, `Transaction`, `prepare_cached`, `pragma_update`, `params!`). |
| Las escrituras asíncronas se desordenan | Cola en serie del `TurnPersister`, con test explícito. |
| Una respuesta tardía pisa otra conversación (`start` o `openDefault`) | Guarda por `requestId` en `conversationSaved`, y comprobación de "chat intacto" al llegar la lista, con sus tests. |
| Se confunde una BD bloqueada con una corrupta | Solo una cabecera inválida, `NotADatabase`, `DatabaseCorrupt` o un `quick_check` distinto de `ok` provocan la copia. `Busy` se propaga, con su test. |
| Una segunda instancia repara (marca como `error`) el turno que la primera sigue generando, o migra a la vez que ella (#277, #273) | `locking_mode = EXCLUSIVE` con el bloqueo adquirido antes de migrar y reparar (D2.1). Lo cubren `segunda_apertura_no_repara_turno_en_curso` y `bloqueo_se_adquiere_sin_escrituras_pendientes`. |
| El modo exclusivo no bloquea de verdad si la apertura no escribe | Adquisición explícita con `BEGIN IMMEDIATE` + `COMMIT` (o una escritura inocua), verificada por `bloqueo_se_adquiere_sin_escrituras_pendientes`. |
| La segunda instancia se queda sin historial | Aceptado: arranca con el historial no disponible y los avisos de D11, y la primera sigue guardando. Una instancia única de la app (`tauri-plugin-single-instance`) queda como posible plan futuro. |
| Con la app abierta, ninguna herramienta externa puede leer `history.db` | Aceptado: el bloqueo es justo lo que protege los datos. Para inspeccionar la BD hay que cerrar la app. |
| Un `-wal` dañado junto a un `history.db` válido no se detecta y se pierden las últimas transacciones | Limitación documentada en D9: SQLite ignora las tramas inválidas sin corromper la BD. La corrupción total sí se cubre. |
| El benchmark abre un `HistoryStore` por repetición y choca con su propio bloqueo | T13.3 cierra (`drop`) el store de cada repetición antes de abrir el siguiente, y crea la BD de prueba con un store que se cierra antes de medir. |
| `quick_check` tarda con una BD grande | El benchmark mide la apertura completa, incluido `quick_check`. Si la mediana supera 50 ms, el comando falla y se ve antes del PR. |
| `synchronous=NORMAL` pierde la última transacción si se va la luz | Aceptado en [Decisión de motor](#decisión-de-motor): no corrompe la BD. |
| La lista de la barra lateral empuja "Ajustes" fuera de la ventana | `max-height: 40vh` y scroll propio en `.nav-conversations`, fijados en `theme.test.ts`. |
| La lista de 12rem es estrecha para títulos largos | Recorte con `text-overflow: ellipsis`, título completo en `title` y en el nombre accesible, y acciones agrupadas en "⋯". |
| Se rompen los tests de navegación al añadir botones al `nav` | `sectionButtons()` en T11.2, sin cambiar los asertos. |
| Se rompe el invariante de pares | Solo `start_turn` y `discard_turn` cambian el número de filas, siempre de dos en dos, con sus tests. |
| Un `Mutex` queda envenenado tras un pánico | `run_history` lo convierte en `HistoryWrite`. |
| El benchmark da resultados distintos según la máquina | Se ejecuta en release, con mediana y p95 de 50 repeticiones, y el umbral es un parámetro. El resultado se anota en el PR junto con la máquina. |
