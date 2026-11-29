# 008 — Ejecución de modelos con llama-server

- **Tipo:** feature
- **Estado:** hecho
- **Rama:** feat/008-ejecucion-servidor
- **Fase del roadmap:** Fase 5 (Ejecución) de [docs/MVP.md](../MVP.md), funcionalidad D

## Objetivo

Que el usuario pueda configurar un perfil por modelo, arrancar y parar `llama-server` desde la pantalla Ejecutar, ver su estado (cargando, listo o error) y sus logs en vivo, y copiar el endpoint OpenAI `http://127.0.0.1:PUERTO/v1` para usarlo desde otras apps, sin que queden procesos huérfanos al cerrar la app.

## Contexto

### Contratos reales de los planes 003–007 (revisados en `main` tras el PR #111)

El plan se escribió en paralelo con 003–007 y ahora se alinea con lo que hay en `main`. **Toda ruta de este plan es real**; lo que no existe se crea en la tarea indicada.

| Pieza | Contrato real | Uso en este plan |
|---|---|---|
| Workspace (003) | `Cargo.toml` con miembros `crates/core` (crate `app-llama-core`, un solo crate con módulos) y `src-tauri` (crate `app-llama`, lib `app_llama_lib`). Edición 2024. | Módulos nuevos dentro de `crates/core/src/` |
| Módulo `server` | `crates/core/src/server/mod.rs` ya existe y está vacío (solo el comentario "Ciclo de vida de llama-server (fase 5)"); ya está declarado en `crates/core/src/lib.rs` | T3–T10 lo rellenan |
| Módulo `config` | `crates/core/src/config/{mod.rs, json_file.rs, settings.rs}` | T1–T2 añaden `profile.rs` y `profiles.rs` |
| Persistencia JSON | `config::json_file::{load, save}`: `load<T: DeserializeOwned + Default>(dir, name, schema) -> io::Result<T>` (fichero ausente → `T::default()`; ilegible, no UTF-8 o de otro `schema` → copia a `<name>.bak` y `T::default()`; otro error de E/S → `Err` sin tocar nada) y `save(dir, name, &T)` (crea el directorio, escribe `<name>.tmp` y renombra). El JSON lleva un campo `schema: u32`. No es seguro para escrituras concurrentes (temporal con nombre fijo). | T2 lo reutiliza; no se duplica la escritura atómica |
| Directorio de datos | `app.path().app_local_data_dir()` para `settings.json`, la cola de descargas y el índice de la biblioteca; `app.path().app_data_dir()/runtime` para el runtime (004) | `profiles.json` va en `app_local_data_dir`, junto a `settings.json` |
| Runtime (004) | `app_llama_core::runtime::RuntimeManager::active_server_path(&self) -> Result<Option<PathBuf>, RuntimeError>` (async). Es `Some` solo si el estado es `RuntimeStatus::Ready`; con `NotInstalled` o `Broken { path }` (binario desaparecido) es `None`. En `src-tauri`, `RuntimeAppState` guarda `manager: Arc<RuntimeManager>` en un campo **privado** (`src-tauri/src/commands/runtime.rs`). | T12 añade el accesor `RuntimeAppState::manager() -> Arc<RuntimeManager>` (mismo patrón que `DownloadsAppState::manager()`) |
| Consola oculta (004) | `crates/core/src/runtime/process.rs`: `hide_console_async(&mut tokio::process::Command)` aplica `CREATE_NO_WINDOW` en Windows. El módulo es **privado** (`mod process;` en `runtime/mod.rs`, sin reexportar). | T8 lo reexporta como `pub(crate)` y lo reutiliza; no se duplica la constante |
| HTTP (005/006) | `reqwest 0.13` (features `json`, `stream`) y `tokio 1` (features `fs`, `io-util`, `sync`, `process`, `time`, `rt`; `core` añade `macros`) en `[workspace.dependencies]`; `async-trait 0.1` para traits asíncronos usados como `dyn` | T4 y T8 no añaden dependencias |
| Infraestructura de test HTTP | `wiremock 0.6` ya es `dev-dependency` de `core` (servidor local en `127.0.0.1`, cumple R3) | T4 lo usa en lugar de un servidor TCP hecho a mano |
| Espera inyectada (006) | `app_llama_core::download::{Sleeper, TokioSleeper}` (`#[async_trait] trait Sleeper: Send + Sync { async fn sleep(&self, Duration) }`); `FakeSleeper` (`#[cfg(test)]`) registra las esperas pero **no cede el control** | T10 reutiliza `Sleeper` y `TokioSleeper`; los tests usan un `YieldingSleeper` propio (ver T10) |
| Sink de eventos (006) | Patrón `EventSink` en `core` + `TauriEventSink<R: Runtime>` en `src-tauri/src/commands/downloads.rs` que hace `let _ = app.emit(EVENT, payload)` | T10 define `ServerSink` igual; T12 hace `TauriServerSink` |
| Biblioteca (007) | `app_llama_core::library::LibraryEntry { id: String, display_name, origin, files: Vec<PathBuf>, total_bytes, shards, summary: Option<GgufSummary>, status: ModelStatus }`. `id` es la **ruta absoluta del primer shard** como texto. `files[0]` es el primer shard. `ModelStatus { Ready, Incomplete { missing }, Invalid { reason }, Missing }`. Se listan con `scan(models_dir, index)`; en `src-tauri`, `LibraryAppState` (privado, `Clone`) lo hace con `list_entries` y resuelve ids con un escaneo nuevo (`reveal_path`). | T11 añade `LibraryAppState::find_entry(id)`; solo se ejecutan modelos `Ready` y se lanza con `files[0]` |
| Metadatos GGUF (007) | `app_llama_core::gguf::GgufSummary { context_length: Option<u64>, block_count: Option<u64>, chat_template: Option<String>, … }` | T11 traduce a `ModelHints` |
| Comandos Tauri | `#[tauri::command]` en `src-tauri/src/commands/<dominio>.rs`, registrados en `register()` de `src-tauri/src/lib.rs` (`generate_handler!`). Estado con `app.manage(...)` en `setup` y `State<'_, XAppState>`. Constructor `production_state(...)`. Trabajo bloqueante con `tauri::async_runtime::spawn_blocking`. | T11 y T12 siguen el patrón |
| Errores a la UI | `src-tauri/src/commands/error.rs`: `ErrorPayload { code: &'static str, message: String }`, con `impl From<XError> for ErrorPayload` por dominio. Códigos en PascalCase (`"UnknownModel"`, `"Io"`…). Los mensajes de E/S **nunca** llevan el detalle (podría contener rutas): `"Error de acceso al disco"`. En la UI, `ui/src/lib/errors.ts` (`ErrorPayload`, `errorMessage`). | Todos los comandos nuevos devuelven `ErrorPayload` |
| Eventos | Nombres `dominio://evento` (`downloads://state`, `runtime://progress`, `library://import-progress`) | `server://status` y `server://log` |
| JSON para la UI | Serde por defecto, sin `rename_all`: variantes sin datos como `"Ready"`, con datos como `{ "Variante": { … } }`; campos en `snake_case`. Cada forma se fija con un test `json_*_para_la_ui` en `src-tauri` y se espeja en `ui/src/lib/<dominio>/types.ts`. | T11 y T12 fijan sus formas igual |
| Cierre de la app | `run()` en `src-tauri/src/lib.rs` usa hoy `.run(tauri::generate_context!())`, sin manejar `RunEvent` | T12 lo cambia a `.build(...)?.run(|app, event| …)` |
| Capabilities | `src-tauri/capabilities/default.json`: `core:default`, `dialog:allow-open`, `dialog:allow-message`. `core:default` ya permite `listen` de eventos. | No hace falta ningún permiso nuevo |
| CSP | `style-src 'self'` sin `unsafe-inline` (memoria: `csp-estricta`) | Los componentes nuevos no usan `style=` en línea |
| UI (003–007) | Vistas en `ui/src/views/*.svelte`; la vista **`ui/src/views/Run.svelte` ya existe** como marcador ("Próximamente") y la sección `run` ("Ejecutar") ya está en `ui/src/lib/navigation.ts`. `App.svelte` pasa `onNavigate(id)` a todas las vistas. Ajustes del runtime: `ui/src/views/Settings.svelte` con `RuntimeSettings`, sección `settings`. Por dominio, `ui/src/lib/<dominio>/{api.ts, types.ts, store.svelte.ts, view-model.ts, *.svelte, *.test.ts}`. Helpers de test: `mockTauri(routes)` y `settle()` en `ui/src/lib/library/test-support.ts`. Estado del runtime en la UI: `runtimeStatus()` de `ui/src/lib/runtime/api.ts` (`"NotInstalled" \| { Ready } \| { Broken }`). Lista de modelos: `libraryList()` de `ui/src/lib/library/api.ts`. | T13–T14 |

### Lecciones de la memoria del equipo que aplican

- **aserto-por-identidad / aserto-debil:** los tests de rechazo en la UI usan `rejects.toBe(payload)`, nunca `toThrow` ni `toBeDefined`.
- **reserva-sin-test / condicion-sin-test:** cada guarda de la UI (botón desactivado, reentrada, oyente liberado) lleva su test; `mockTauri` permite comprobar que los oyentes se liberan (`activeListeners`).
- **consola-visible-windows:** todo proceso hijo pasa por `hide_console_async`.
- **csp-estricta:** sin estilos en línea.
- **limitacion-documentada:** macOS solo se cubre por CI; la verificación manual es en Windows.
- **fixture-distinto-del-plan:** si el developer cambia un nombre o una forma de este plan, el plan se actualiza en la misma tarea.

### llama-server (verificado en el README de `tools/server`, rama `master`, 2026-11-29)

Fuente: <https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md>. Sin cambios respecto a la versión del 2026-11-26 en los flags que usa el plan.

| Parámetro del perfil | Flag que usamos | Valores y defecto upstream |
|---|---|---|
| Modelo | `--model FNAME` (`-m`) | — |
| Host | `--host HOST` | defecto `127.0.0.1` |
| Puerto | `--port PORT` | defecto **9931** (ya no 8080) |
| ctx-size | `--ctx-size N` (`-c`) | defecto 0 = el del modelo |
| n-gpu-layers | `--n-gpu-layers N` (alias `-ngl`, `--gpu-layers`) | número exacto, `auto` o `all`; defecto `auto` |
| threads | `--threads N` (`-t`) | defecto -1 |
| batch-size | `--batch-size N` (`-b`) | defecto 2048 |
| flash-attn | `--flash-attn on\|off\|auto` (`-fa`) | defecto `auto` |
| Plantilla de chat | `--chat-template JINJA_TEMPLATE` | defecto: la de los metadatos del modelo; `--jinja` activado por defecto. Nombres integrados aceptados, entre otros: `chatml`, `llama3`, `mistral-v7`, `gemma`, `phi4`, `deepseek3` |
| Temperatura | `--temp N` (`--temperature`) | defecto 0.80 |
| Top-p | `--top-p N` | defecto 0.95 |

Otros datos del README relevantes:
- `--log-colors [on|off|auto]`, defecto `auto`: sin terminal (stdout en `piped`) no emite colores ANSI, así que no hay que limpiar secuencias de escape.
- `--ple, --shard FNAME,...` (nuevo): permite pasar shards adicionales de un modelo dividido. No lo usamos: llama.cpp sigue cargando los shards hermanos a partir del primero (se comprueba en T15).

`GET /health` (también `/v1/health`), público:
- **503** con `{"error": {"code": 503, "message": "Loading model", "type": "unavailable_error"}}`: el modelo se está cargando.
- **200** con `{"status": "ok"}`: el modelo está cargado y el servidor está listo.
- El README no documenta otros códigos.

### Decisiones del usuario (2026-11-26)

- **Tope de `ctx-size` por defecto:** `min(context_length, 8192)`. Aceptado.
- **Puerto por defecto:** 8080. Aceptado.
- **macOS:** sin pruebas manuales por ahora; macOS se cubre solo con la CI. Recoger huérfanos tras un cuelgue de la app en macOS queda fuera de alcance.
- **Contratos de 004 y 007:** resueltos con la tabla de arriba.

### Decisiones de diseño

1. **Siempre `--host 127.0.0.1` y siempre `--port` explícito.** El endpoint nunca se expone a la red local, y el puerto no depende del defecto upstream, que ha cambiado.
2. **Valores `auto` sin flag.** `n_gpu_layers = Auto`, `flash_attn = Auto` y `threads = None` no generan argumento: es el defecto upstream y así funcionan también los binarios algo más antiguos que el usuario elija en 004, que no aceptaban `auto` ni `-fa` con valor.
3. **Valores por defecto derivados de metadatos** (`default_profile(&ModelHints)`):
   - `ctx_size = min(context_length, 8192)`; 4096 si falta `context_length`. El tope evita que un modelo de 128k contextos reserve una KV cache que no cabe en memoria.
   - `n_gpu_layers = Auto`, y si el usuario fija un número, el máximo admitido es `block_count + 1` (capas más la de salida).
   - `chat_template = None` (la del modelo) si el GGUF trae plantilla, y `Some("chatml")` si no la trae.
   - Resto: `threads = None`, `batch_size = 2048`, `port = 8080`, `flash_attn = Auto`, `temperature = 0.8`, `top_p = 0.95`.
4. **Persistencia con `config::json_file`:** `profiles.json` en `app_local_data_dir` con la forma `{ "schema": 1, "profiles": { "<model_id>": { … } } }`. Se sigue la convención del proyecto: fichero ausente → almacén vacío; fichero ilegible o de otro `schema` → se copia a `profiles.json.bak` y se arranca vacío; otro error de E/S → error sin tocar nada. Los campos que falten en un perfil toman el valor de `ModelProfile::default()` (`#[serde(default)]`). La clave es el `id` de la biblioteca (ruta absoluta del primer shard).
5. **Máquina de estados pura** (`transition(state, event)`), sin E/S, separada del supervisor que hace E/S. Estados: `Stopped`, `Starting { port }`, `Ready { port }`, `Stopping`, `Error { kind, message, suggested_port }`.
6. **Arranque:** se comprueba el puerto antes de lanzar. Mientras `/health` devuelve 503, el estado sigue en `Starting` sin límite de tiempo (los modelos grandes tardan minutos y el usuario puede parar). Si `/health` no responde durante 120 sondeos seguidos (500 ms entre sondeos, unos 60 s), pasa a `Error`. Si el proceso termina en cualquier momento antes de `Stopping`, pasa a `Error` con el código de salida y las últimas 20 líneas de log.
7. **Tiempo inyectado (R3):** el bucle de sondeo y la espera de parada reciben el trait `Sleeper` existente (`app_llama_core::download::Sleeper`) y cuentan sondeos, no miden tiempo.
8. **Proceso abstraído:** traits `ProcessSpawner`, `ServerProcess` (con `#[async_trait]`) y `HealthProbe`. La implementación real usa `tokio::process` con `kill_on_drop(true)`, `stdin` nulo, `stdout`/`stderr` en `piped` y `hide_console_async`. **Un único dueño del proceso:** una tarea vigía posee el `ServerProcess` y hace `select!` entre `wait()` y una orden de parada (`oneshot`); `stop()` envía la orden y espera la confirmación. Así `wait` y `kill` nunca compiten por el `&mut`.
9. **Parar:** `kill()` y espera de la salida con un tope de 5 s (`select!` con `biased` entre la salida y `sleeper.sleep(5 s)`). `llama-server` no guarda estado, así que no hace falta un apagado ordenado con SIGTERM. Si el proceso no confirma la salida en 5 s, se suelta su handle (`kill_on_drop`), se anota en el log y el estado pasa igualmente a `Stopped`.
10. **Sin huérfanos:**
    - **Windows:** el proceso hijo se asigna, mediante el handle que devuelve `tokio::process::Child::raw_handle()` (sin pasar por el PID, que se puede reutilizar), a un *Job Object* con `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` cuyo handle vive lo mismo que la app. Si la app muere, incluso desde el Administrador de tareas, el sistema mata al hijo.
    - **Ambos SO:** en `RunEvent::Exit` de Tauri, la app hace `block_on(supervisor.shutdown())`, acotado a 5 s por la decisión 9. `kill_on_drop` es la última red de seguridad.
    - **macOS tras un cuelgue de la app:** fuera de alcance (decisión del usuario).
11. **Logs:** cada línea de `stdout`/`stderr` se guarda en un `LogBuffer` circular en `core` (2000 líneas como máximo; cada línea se trunca a 4096 bytes) y se emite a la UI como evento `server://log` (`LogLine`). La UI tiene su propio búfer acotado al mismo tamaño. El comando `server_logs` devuelve el contenido actual del búfer, para cuando se vuelve a la pantalla.
12. **Un solo servidor:** el supervisor rechaza `start` si el estado no es `Stopped` ni `Error` (`AlreadyRunning`). Los cambios de perfil con el servidor en marcha se aplican en el siguiente arranque, y la UI lo indica.
13. **Errores de comando con `ErrorPayload`** (convención del proyecto). La sugerencia de puerto libre viaja en el estado (`Error { kind: PortBusy, suggested_port: Some(n), … }`), que la UI recibe por `server://status`. Los errores de validación del perfil no son fallos del comando: `profile_save` devuelve `Ok(Vec<FieldError>)`, vacío si se guardó y con los errores por campo si no se guardó nada.
14. **Punto de integración para el plan 009 (chat):** `ServerSupervisor::running() -> Option<RunningServer { port, ready, profile }>` da la URL base, si está listo y el perfil con `temperature` y `top_p` con el que se lanzó. En la UI, `ServerStore` (T13) expone el estado legible desde otras vistas.

## Criterios de aceptación

- **CA1** — Dado un modelo con `context_length = 32768`, `block_count = 32` y plantilla de chat, sin perfil guardado, cuando se abre su perfil en Ejecutar, entonces se ve `ctx-size 8192`, `n-gpu-layers auto`, `threads auto`, `batch-size 2048`, `puerto 8080`, `flash-attn auto`, `plantilla: la del modelo`, `temperatura 0.8` y `top-p 0.95`. Con `context_length = 2048`, `ctx-size` es 2048; sin `context_length`, 4096; sin plantilla en el GGUF, `chatml`.
- **CA2** — Dado un perfil modificado y guardado para el modelo A, cuando se cierra y se vuelve a abrir la app, entonces el perfil de A conserva los valores guardados y el modelo B sigue con sus valores por defecto.
- **CA3** — Dado un perfil con un valor fuera de rango (por ejemplo `top-p 1.5`, `puerto 80` o `n-gpu-layers 40` con `block_count = 32`), cuando se pulsa Guardar, entonces no se guarda nada y la UI muestra el error junto a ese campo.
- **CA4** — Dado el perfil del test `args_perfil_completo` (T3), cuando se construyen los argumentos, entonces el vector es exactamente el de la tabla del test, con `--host 127.0.0.1` y `--port` siempre presentes, y sin flags para los valores `auto`.
- **CA5** — Dado un runtime en estado `Ready` (004) y un modelo `Ready` de la biblioteca, cuando se pulsa Iniciar, entonces el estado pasa a **Cargando** mientras `/health` responde 503, y a **Listo** cuando responde 200. El endpoint `http://127.0.0.1:PUERTO/v1` y el botón Copiar solo aparecen en Listo.
- **CA6** — Dado el servidor en Cargando o Listo, cuando el proceso termina solo (por ejemplo, un modelo corrupto), entonces el estado pasa a **Error**, con el código de salida y las últimas 20 líneas de log visibles en la pantalla.
- **CA7** — Dado el puerto configurado ocupado por otro proceso, cuando se pulsa Iniciar, entonces no se lanza `llama-server`, el estado pasa a Error con el mensaje "El puerto N está ocupado" y se ofrece el primer puerto libre entre N+1 y N+20.
- **CA8** — Dado que `runtime_status` no es `Ready` (`NotInstalled` o `Broken`), cuando se abre Ejecutar, entonces Iniciar está desactivado y se muestra un aviso con un botón que lleva a Ajustes. Si se invoca `server_start` igualmente, devuelve `ErrorPayload` con `code = "NoRuntime"` sin lanzar ningún proceso. Si el binario desaparece entre la comprobación y el lanzamiento, devuelve `code = "BinaryNotFound"` y el estado pasa a Error.
- **CA9** — Dado el servidor arrancado, cuando escribe en `stdout` o `stderr`, entonces cada línea aparece en la consola en el orden en que se emitió dentro de cada stream. Tras 2500 líneas, la consola conserva las 2000 últimas e indica "500 líneas descartadas".
- **CA10** — Dado el servidor en Listo en el puerto 8080, cuando se pulsa Copiar, entonces el portapapeles contiene exactamente `http://127.0.0.1:8080/v1`.
- **CA11** — Dado el servidor en Cargando o en Listo, cuando se pulsa Parar, entonces el proceso termina en 5 s como máximo, el estado pasa a **Detenido** y el puerto vuelve a estar libre.
- **CA12** — Dado el servidor en Listo, cuando se cierra la app de forma normal, entonces 5 s después no queda ningún proceso `llama-server`. En Windows se comprueba a mano con `tasklist /FI "IMAGENAME eq llama-server.exe"`, también matando la app desde el Administrador de tareas. En macOS no hay verificación manual: el apagado al salir queda cubierto por los tests `shutdown_con_servidor_para` y `parar_proceso_que_no_confirma_salida` (T10), que se ejecutan en la CI de macOS.
- **CA13** — Dado un servidor en Cargando o Listo, cuando se intenta iniciar otro (desde la UI o con el comando), entonces Iniciar está desactivado en la UI y el comando `server_start` devuelve `code = "AlreadyRunning"` sin lanzar ningún proceso.
- **CA14** — `node scripts/quality-gate.mjs` en verde en Windows y macOS (CI), y todos los tests de este plan sin red externa, sin reloj real y sin aleatoriedad (R3).

## Tareas

### T1 — Perfil de modelo: tipos, validación y valores por defecto
- **Ficheros/módulos:** `crates/core/src/config/profile.rs` (nuevo), `crates/core/src/config/mod.rs` (declaración y reexportación)
- **Depende de:** —
- **Cubre:** CA1, CA3
- **Subtareas:**
  - [x] T1.1 `ModelProfile { ctx_size: u32, n_gpu_layers: GpuLayers, threads: Option<u32>, batch_size: u32, port: u16, flash_attn: FlashAttn, chat_template: Option<String>, temperature: f32, top_p: f32 }`, con `GpuLayers { Auto, All, Exact(u32) }` y `FlashAttn { Auto, On, Off }`, con `Serialize`/`Deserialize` por defecto (sin `rename_all`) y `#[serde(default)]` a nivel de struct. `impl Default for ModelProfile`: `ctx_size 4096`, `chat_template None` y el resto como en la decisión 3.
  - [x] T1.2 `ModelHints { context_length: Option<u32>, block_count: Option<u32>, has_chat_template: bool }` (con `Default`) y `default_profile(&ModelHints) -> ModelProfile`, según la decisión 3. `config` no depende de `gguf`: la traducción la hace T11.
  - [x] T1.3 `validate(&ModelProfile, &ModelHints) -> Result<(), Vec<FieldError>>`. `FieldError { field: &'static str, reason: String }` serializable, con `field` igual al nombre del campo del perfil (`"top_p"`, `"port"`…). Rangos: `ctx_size` entre 128 y `context_length` (sin tope superior si falta); `Exact(n)` con `n <= block_count + 1` (sin tope si falta); `threads` ≥ 1; `batch_size` entre 1 y 65536; `port` entre 1024 y 65535; `temperature` entre 0.0 y 2.0; `top_p` entre 0.0 y 1.0; `chat_template` no vacío tras `trim` y de un máximo de 64 caracteres (es un nombre de plantilla integrada). Devuelve **todos** los errores, no solo el primero.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `defecto_contexto_largo_se_limita` | `context_length = Some(32768)` | `ctx_size = 8192` |
  | `defecto_contexto_corto_se_respeta` | `context_length = Some(2048)` | `ctx_size = 2048` |
  | `defecto_sin_contexto` | `context_length = None` | `ctx_size = 4096` |
  | `defecto_con_plantilla_usa_la_del_modelo` | `has_chat_template = true` | `chat_template = None` |
  | `defecto_sin_plantilla_usa_chatml` | `has_chat_template = false` | `chat_template = Some("chatml")` |
  | `defecto_resto_de_valores` | hints cualesquiera | `Auto`, `None`, 2048, 8080, `Auto`, 0.8, 0.95 |
  | `default_del_perfil` | `ModelProfile::default()` | `ctx_size 4096`, `chat_template None`, resto como `defecto_resto_de_valores` |
  | `valida_perfil_por_defecto` | `default_profile(h)` con los mismos `h` | `Ok(())` |
  | `valida_top_p_fuera_de_rango` | `top_p = 1.5` | `Err` con un `FieldError` en `top_p` |
  | `valida_temperatura_negativa` | `temperature = -0.1` | `Err` en `temperature` |
  | `valida_puerto_privilegiado` | `port = 80` | `Err` en `port` |
  | `valida_puerto_limite_inferior` | `port = 1024` | `Ok(())` |
  | `valida_capas_gpu_sobre_bloques` | `Exact(34)`, `block_count = Some(32)` | `Err` en `n_gpu_layers` |
  | `valida_capas_gpu_en_el_limite` | `Exact(33)`, `block_count = Some(32)` | `Ok(())` |
  | `valida_capas_gpu_sin_bloques` | `Exact(500)`, `block_count = None` | `Ok(())` |
  | `valida_ctx_sobre_el_del_modelo` | `ctx_size = 4097`, `context_length = Some(4096)` | `Err` en `ctx_size` |
  | `valida_ctx_minimo` | `ctx_size = 127` | `Err` en `ctx_size` |
  | `valida_threads_cero` | `threads = Some(0)` | `Err` en `threads` |
  | `valida_batch_cero` | `batch_size = 0` | `Err` en `batch_size` |
  | `valida_plantilla_vacia` | `chat_template = Some("  ")` | `Err` en `chat_template` |
  | `valida_plantilla_demasiado_larga` | `chat_template` de 65 caracteres | `Err` en `chat_template` |
  | `valida_varios_errores_a_la_vez` | `top_p = 2.0`, `port = 1` | `Err` con 2 `FieldError` |
  | `serde_ida_y_vuelta` | perfil con `Exact(20)`, `On`, `Some("llama3")` | serializar y deserializar devuelve el mismo perfil |
  | `serde_forma_por_defecto` | perfil con `Exact(20)` y `On` | JSON con `"n_gpu_layers": {"Exact": 20}` y `"flash_attn": "On"` |

### T2 — Almacén de perfiles persistente
- **Ficheros/módulos:** `crates/core/src/config/profiles.rs` (nuevo), `crates/core/src/config/mod.rs`
- **Depende de:** T1
- **Cubre:** CA2
- **Subtareas:**
  - [x] T2.1 `ProfilesFile { schema: u32, profiles: BTreeMap<String, ModelProfile> }` con `Default` (`schema = 1`, mapa vacío).
  - [x] T2.2 `ProfileStore::load(local_data_dir: impl Into<PathBuf>) -> io::Result<Self>` con `json_file::load(dir, "profiles.json", 1)`: hereda la convención del proyecto (ausente → vacío; ilegible u otro `schema` → `profiles.json.bak` y vacío; otro error de E/S → `Err`). Mismo patrón que `SettingsStore::load` (constructor que carga).
  - [x] T2.3 `get(model_id) -> Option<ModelProfile>`, `save(model_id, profile) -> io::Result<()>` y `remove(model_id) -> io::Result<()>`, que escriben con `json_file::save` y solo actualizan la copia en memoria si la escritura fue bien. Documentar, como en `SettingsStore`, que no es seguro para escrituras concurrentes (T11 lo guarda detrás de un `Mutex`).
  - [x] T2.4 `profile_for(model_id, &ModelHints) -> ModelProfile`: el guardado, o `default_profile` si no hay.
- **Tests unitarios** (todos en `tempfile::tempdir()`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `abrir_sin_fichero_da_almacen_vacio` | directorio sin `profiles.json` | `Ok`, `get("a") == None` |
  | `guardar_y_reabrir_conserva_el_perfil` | `save("a", p)`, nuevo `load` | `get("a") == Some(p)` |
  | `perfiles_independientes_por_modelo` | `save("a", p)` | `get("b") == None` |
  | `guardar_sobrescribe` | `save("a", p1)`, `save("a", p2)` | `get("a") == Some(p2)` |
  | `eliminar_vuelve_al_defecto` | `save("a", p)`, `remove("a")`, `profile_for("a", h)` | `default_profile(h)`, también tras recargar |
  | `fichero_corrupto_se_copia_a_bak` | `profiles.json` con `{no json` | `Ok` y almacén vacío; `profiles.json.bak` con el contenido original |
  | `schema_desconocido_se_copia_a_bak` | `{"schema": 99, "profiles": {}}` | `Ok` y almacén vacío; existe `profiles.json.bak` |
  | `error_de_lectura_no_es_almacen_vacio` | `profiles.json` es un directorio | `Err`; no se crea `.bak` |
  | `campo_ausente_toma_defecto` | perfil JSON sin `top_p` | `top_p = 0.95` |
  | `crea_directorio_de_datos` | directorio `tmp/x/y` inexistente | `save` crea `x/y` y el fichero |
  | `no_deja_temporales` | tras `save` | no existe `profiles.json.tmp` |
  | `fallo_al_guardar_no_cambia_la_memoria` | `save` sobre un `profiles.json.tmp` que es un directorio | `Err`; `get("a")` sigue como antes |
  | `id_ruta_absoluta_ida_y_vuelta` | id `PathBuf` con `Modelos ñ`, `org` y `m-00001-of-00002.gguf` unidos con `join` y pasado a texto | ida y vuelta correcta tras recargar |

### T3 — Construcción de argumentos y endpoint
- **Ficheros/módulos:** `crates/core/src/server/args.rs` (nuevo), `crates/core/src/server/mod.rs`
- **Depende de:** T1
- **Cubre:** CA4, CA10
- **Subtareas:**
  - [x] T3.1 `build_args(model: &Path, profile: &ModelProfile) -> Vec<OsString>`, en este orden: `--model`, `--host 127.0.0.1`, `--port`, `--ctx-size`, `[--n-gpu-layers]`, `[--threads]`, `--batch-size`, `[--flash-attn]`, `[--chat-template]`, `--temp`, `--top-p`. Los decimales se formatean con `Display` de `f32` (`0.8` → `"0.8"`, `1.0` → `"1"`). `GpuLayers::All` → `"all"`, `FlashAttn::On` → `"on"`, `Off` → `"off"`.
  - [x] T3.2 `endpoint_url(port: u16) -> String` → `http://127.0.0.1:{port}/v1`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `args_perfil_por_defecto` | `default_profile` (con plantilla y `context_length = 32768`), modelo `m.gguf` | `["--model", "m.gguf", "--host", "127.0.0.1", "--port", "8080", "--ctx-size", "8192", "--batch-size", "2048", "--temp", "0.8", "--top-p", "0.95"]` |
  | `args_perfil_completo` | `Exact(20)`, `threads Some(8)`, `batch 512`, `port 9000`, `On`, `Some("chatml")`, `ctx 4096`, `temp 0.2`, `top_p 0.9` | `["--model", "m.gguf", "--host", "127.0.0.1", "--port", "9000", "--ctx-size", "4096", "--n-gpu-layers", "20", "--threads", "8", "--batch-size", "512", "--flash-attn", "on", "--chat-template", "chatml", "--temp", "0.2", "--top-p", "0.9"]` |
  | `args_gpu_all` | `GpuLayers::All` | contiene `"--n-gpu-layers", "all"` |
  | `args_gpu_auto_sin_flag` | `GpuLayers::Auto` | no contiene `--n-gpu-layers` |
  | `args_flash_off` | `FlashAttn::Off` | contiene `"--flash-attn", "off"` |
  | `args_flash_auto_sin_flag` | `FlashAttn::Auto` | no contiene `--flash-attn` |
  | `args_threads_auto_sin_flag` | `threads None` | no contiene `--threads` |
  | `args_ruta_con_espacios_es_un_solo_argumento` | `PathBuf` con `Mis modelos` y `m.gguf` unidos con `join` | el valor de `--model` es un único `OsString` igual a esa ruta |
  | `args_temperatura_entera` | `temp 1.0` | `"--temp", "1"` |
  | `endpoint_con_puerto` | `8080` | `"http://127.0.0.1:8080/v1"` |
  | `endpoint_puerto_maximo` | `65535` | `"http://127.0.0.1:65535/v1"` |

### T4 — Health: parseo y sonda HTTP
- **Ficheros/módulos:** `crates/core/src/server/health.rs` (nuevo), `crates/core/src/server/mod.rs`
- **Depende de:** — (usa `reqwest` y `wiremock`, ya en el workspace)
- **Cubre:** CA5
- **Subtareas:**
  - [x] T4.1 `parse_health(status: u16, body: &str) -> HealthStatus { Ready, Loading, Failed(String) }`: 200 → `Ready`; 503 → `Loading`; cualquier otro código → `Failed`, con `error.message` del JSON si existe o `"HTTP <código>"` si no.
  - [x] T4.2 `#[async_trait] trait HealthProbe: Send + Sync { async fn probe(&self, port: u16) -> ProbeResult }`, con `ProbeResult { Status(HealthStatus), Unreachable }`.
  - [x] T4.3 `HttpHealthProbe::new() -> Result<Self, reqwest::Error>`: construye su propio `reqwest::Client` con `.no_proxy()` (un `HTTP_PROXY` del sistema no debe interceptar `127.0.0.1`) y `.timeout(2 s)`. Los tests de sonda usan `HttpHealthProbe::new()` contra el puerto del `MockServer` (`MockServer::address().port()`, que escucha en `127.0.0.1`), para ejecutar la misma URL que en producción. Hace `GET http://127.0.0.1:{port}/health`; un error de conexión o el timeout dan `Unreachable`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `health_200_ok` | `200`, `{"status": "ok"}` | `Ready` |
  | `health_200_cuerpo_vacio` | `200`, `""` | `Ready` |
  | `health_503_cargando` | `503`, cuerpo del README | `Loading` |
  | `health_503_sin_cuerpo` | `503`, `""` | `Loading` |
  | `health_500_con_mensaje` | `500`, `{"error":{"code":500,"message":"boom","type":"server_error"}}` | `Failed("boom")` |
  | `health_404_sin_json` | `404`, `not found` | `Failed("HTTP 404")` |
  | `sonda_contra_servidor_local_listo` | `wiremock::MockServer` que responde 200 en `GET /health` | `Status(Ready)` |
  | `sonda_contra_servidor_local_cargando` | igual, con 503 y el cuerpo del README | `Status(Loading)` |
  | `sonda_pide_la_ruta_health` | `MockServer` con `Mock::given(method("GET")).and(path("/health"))` y `.expect(1)` | la verificación del mock pasa |
  | `sonda_puerto_cerrado` | puerto de un `TcpListener` en `127.0.0.1:0` ya soltado | `Unreachable` |

  Los tests de sonda solo usan `127.0.0.1` (R3). No se prueba el timeout de 2 s, que exigiría reloj real.

### T5 — Máquina de estados del servidor
- **Ficheros/módulos:** `crates/core/src/server/state.rs` (nuevo), `crates/core/src/server/mod.rs`
- **Depende de:** —
- **Cubre:** CA5, CA6, CA7, CA11, CA13
- **Subtareas:**
  - [x] T5.1 `ServerState { Stopped, Starting { port: u16 }, Ready { port: u16 }, Stopping, Error { kind: ErrorKind, message: String, suggested_port: Option<u16> } }`, con `ErrorKind { PortBusy, BinaryNotFound, SpawnFailed, Exited, Unreachable, HealthFailed }`, serializables con serde por defecto.
  - [x] T5.2 `ServerEvent { Start { port }, HealthLoading, HealthReady, Fail { kind, message, suggested_port }, ProcessExited { code: Option<i32>, tail: Vec<String> }, StopRequested, StopCompleted }`.
  - [x] T5.3 `transition(&ServerState, ServerEvent) -> Result<ServerState, InvalidTransition>`, pura. `ProcessExited` construye el mensaje `"llama-server terminó con el código N"` (o `"… sin código de salida"` si `None`) seguido de las líneas de `tail`.
- **Tests unitarios:**
  | Test | Estado inicial | Evento | Resultado esperado |
  |---|---|---|---|
  | `parado_inicia` | `Stopped` | `Start{8080}` | `Starting{8080}` |
  | `error_reinicia` | `Error{..}` | `Start{8080}` | `Starting{8080}` |
  | `cargando_sigue_cargando` | `Starting{8080}` | `HealthLoading` | `Starting{8080}` |
  | `cargando_pasa_a_listo` | `Starting{8080}` | `HealthReady` | `Ready{8080}` |
  | `cargando_falla` | `Starting{8080}` | `Fail{Unreachable, ..}` | `Error{Unreachable, ..}` |
  | `cargando_proceso_termina` | `Starting{8080}` | `ProcessExited{Some(1), ["a", "b"]}` | `Error{Exited, ..}`; el mensaje contiene "código 1", "a" y "b" |
  | `listo_proceso_termina` | `Ready{8080}` | `ProcessExited{None, []}` | `Error{Exited, ..}`; el mensaje contiene "sin código de salida" |
  | `cargando_se_para` | `Starting{8080}` | `StopRequested` | `Stopping` |
  | `listo_se_para` | `Ready{8080}` | `StopRequested` | `Stopping` |
  | `parando_completa` | `Stopping` | `StopCompleted` | `Stopped` |
  | `parando_ignora_salida_del_proceso` | `Stopping` | `ProcessExited{Some(1), []}` | `Stopping` (salida esperada) |
  | `listo_no_reinicia` | `Ready{8080}` | `Start{9000}` | `Err(InvalidTransition)` |
  | `cargando_no_reinicia` | `Starting{8080}` | `Start{9000}` | `Err(InvalidTransition)` |
  | `parado_no_para` | `Stopped` | `StopRequested` | `Err(InvalidTransition)` |
  | `parado_ignora_health` | `Stopped` | `HealthReady` | `Err(InvalidTransition)` |
  | `fallo_antes_de_lanzar_con_sugerencia` | `Stopped` | `Fail{PortBusy, "El puerto 8080 está ocupado", Some(8081)}` | `Error{PortBusy, .., suggested_port: Some(8081)}` |

### T6 — Búfer de logs acotado
- **Ficheros/módulos:** `crates/core/src/server/logs.rs` (nuevo), `crates/core/src/server/mod.rs`
- **Depende de:** —
- **Cubre:** CA9
- **Subtareas:**
  - [x] T6.1 `LogLine { seq: u64, stream: Stream, text: String }` con `Stream { Stdout, Stderr }`, serializables con serde por defecto.
  - [x] T6.2 `LogBuffer::new(capacity, max_line_bytes)`: `push(stream, text) -> LogLine` (asigna `seq` creciente y trunca en un límite de carácter UTF-8 válido, añadiendo `…`), `snapshot() -> Vec<LogLine>`, `dropped() -> u64`, `tail(n) -> Vec<LogLine>` y `clear()`. Constantes por defecto: 2000 líneas y 4096 bytes.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `conserva_orden_de_insercion` | 3 líneas | `snapshot` en el mismo orden, `seq` 0, 1 y 2 |
  | `descarta_las_mas_antiguas` | capacidad 2000, 2500 líneas | 2000 líneas, la primera con `seq` 500, `dropped() == 500` |
  | `capacidad_exacta_no_descarta` | capacidad 3, 3 líneas | 3 líneas, `dropped() == 0` |
  | `trunca_linea_larga` | línea de 5000 bytes ASCII, límite 4096 | 4096 bytes como máximo, termina en `…` |
  | `trunca_sin_partir_utf8` | `"é"` repetido, límite impar | `String` válido, sin pánico |
  | `linea_vacia_se_guarda` | `""` | se guarda la línea vacía |
  | `tail_devuelve_las_ultimas` | 30 líneas, `tail(20)` | las 20 últimas, en orden |
  | `tail_con_menos_lineas` | 5 líneas, `tail(20)` | las 5 |
  | `clear_mantiene_la_secuencia` | 3 líneas, `clear`, 1 línea | `snapshot` con 1 línea, `seq` 3; `dropped() == 0` |
  | `distingue_streams` | `Stdout` y `Stderr` | cada `LogLine` conserva su `stream` |

### T7 — Detección de puerto ocupado
- **Ficheros/módulos:** `crates/core/src/server/port.rs` (nuevo), `crates/core/src/server/mod.rs`
- **Depende de:** —
- **Cubre:** CA7
- **Subtareas:**
  - [x] T7.1 `trait PortChecker: Send + Sync { fn is_free(&self, port: u16) -> bool }`. `TcpPortChecker` intenta `std::net::TcpListener::bind` en `("127.0.0.1", port)` y en `("0.0.0.0", port)`, soltando cada listener, y da el puerto por ocupado si falla cualquiera de los dos: en Windows y macOS el bind en `127.0.0.1` tiene éxito aunque otro proceso escuche en `0.0.0.0` (#117).
  - [x] T7.2 `suggest_free_port(start: u16, checker: &dyn PortChecker) -> Option<u16>`: el primer puerto libre entre `start + 1` y `start + 20`, sin pasar de 65535.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `puerto_ocupado_se_detecta` | `TcpListener` de test en `127.0.0.1:0`, se consulta su puerto | `is_free == false` |
  | `puerto_liberado_esta_libre` | el mismo puerto tras soltar el listener | `is_free == true` |
  | `puerto_ocupado_en_todas_las_interfaces_se_detecta` | `TcpListener` de test en `0.0.0.0:0`, se consulta su puerto | `is_free == false` |
  | `el_puerto_inicial_no_se_sugiere` | checker falso: todos libres | `suggest_free_port(8080) == Some(8081)` |
  | `el_ultimo_puerto_del_rango_es_valido` | checker falso: ocupados 8081..=8099 | `suggest_free_port(8080) == Some(8100)` |
  | `sugiere_el_siguiente_libre` | checker falso: ocupados 8081 y 8082 | `suggest_free_port(8080) == Some(8083)` |
  | `sin_puertos_libres_en_rango` | checker falso: todos ocupados | `None`; consulta exactamente 8081..=8100 |
  | `no_desborda_en_65535` | `start = 65530`, todos ocupados | `None`, sin pánico; solo consulta de 65531 a 65535 |

### T8 — Abstracción de proceso e implementación con tokio
- **Ficheros/módulos:** `crates/core/src/server/process.rs` (nuevo), `crates/core/src/server/mod.rs`, `crates/core/src/runtime/mod.rs` (una línea: `pub(crate) use process::hide_console_async;`)
- **Depende de:** T6
- **Cubre:** CA6, CA9, CA11
- **Subtareas:**
  - [x] T8.1 Traits `ProcessSpawner: Send + Sync { fn spawn(&self, program: &Path, args: &[OsString]) -> Result<Box<dyn ServerProcess>, SpawnError> }` y `#[async_trait] ServerProcess: Send { fn take_output(&mut self) -> Option<mpsc::Receiver<(Stream, String)>>; async fn wait(&mut self) -> Option<i32>; async fn kill(&mut self) -> io::Result<()> }`.
  - [x] T8.2 `TokioSpawner`: `tokio::process::Command` con `kill_on_drop(true)`, `stdin(Stdio::null())`, `stdout`/`stderr` en `piped` y `crate::runtime::hide_console_async`. Lee los dos streams línea a línea (por bytes hasta `\n`, quitando `\r\n`, y convirtiendo con `String::from_utf8_lossy` para tolerar UTF-8 inválido) y los envía al canal.
  - [x] T8.3 `SpawnError { NotFound(PathBuf), Io(io::Error) }`: si el binario no existe (`!program.is_file()`), `NotFound` antes de intentar lanzarlo.
  - [x] T8.4 `FakeProcess` y `FakeSpawner` en `crates/core/src/server/test_support.rs` (`#[cfg(test)]`, como los `test_support.rs` de `runtime`, `download` y `library`): líneas guionizadas, salida bajo control del test (también "ignorar `kill`") y registro de `kill()` y de los argumentos recibidos.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `binario_inexistente_da_not_found` | ruta `tempdir/no-existe` | `Err(SpawnError::NotFound(ruta))` |
  | `directorio_como_binario_da_not_found` | ruta de un directorio de `tempdir` | `Err(SpawnError::NotFound(ruta))` |
  | `fake_emite_lineas_en_orden` | `FakeProcess` con 3 líneas de `stdout` y 1 de `stderr` | el receptor recibe las 4, en orden dentro de cada stream |
  | `fake_take_output_solo_una_vez` | dos llamadas a `take_output` | `Some` y luego `None` |
  | `fake_kill_provoca_salida` | `kill()` | `wait()` devuelve `None` y `killed() == true` |
  | `fake_salida_con_codigo` | el test fija la salida `Some(1)` | `wait() == Some(1)` |

  `TokioSpawner` se verifica en T15 (manual, Windows) y de forma indirecta con los tests de `NotFound`. No se lanzan procesos reales en los tests.

### T9 — Job Object en Windows (sin huérfanos)
- **Ficheros/módulos:** `crates/core/src/server/windows_job.rs` (nuevo, `#[cfg(windows)]`); `crates/core/src/server/process.rs` (`KillOnCloseJob` opcional en `TokioSpawner`); `windows-sys` en `[workspace.dependencies]` y en `[target.'cfg(windows)'.dependencies]` de `crates/core/Cargo.toml`, con features `Win32_Foundation`, `Win32_System_JobObjects` y `Win32_System_Threading`. Usar la versión que ya resuelve `Cargo.lock` (0.61.2) para no añadir otra copia.
- **Depende de:** T8
- **Cubre:** CA12
- **Subtareas:**
  - [x] T9.1 `KillOnCloseJob::new() -> io::Result<Self>`: `CreateJobObjectW` + `SetInformationJobObject` con `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`. El handle se cierra en `Drop`. Es `Send + Sync`.
  - [x] T9.2 `assign(&self, process: RawHandle) -> io::Result<()>` con `AssignProcessToJobObject`, usando el handle de `tokio::process::Child::raw_handle()`. `TokioSpawner` gana un campo `KillOnCloseJob` opcional (`#[cfg(windows)]`) y, si lo tiene, asigna el hijo justo después del `spawn`. Si falla, `TokioSpawner` lo anota como línea de log del servidor y el arranque continúa (siguen `kill_on_drop` y la parada al salir).
  - [x] T9.3 Es el único `unsafe` del plan: cada bloque `unsafe` lleva un comentario `// SAFETY:` que justifica sus invariantes. Sin `#[allow(...)]` (R2).
- **Tests unitarios** (`cfg(windows)`; en macOS el módulo no se compila):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `job_se_crea_con_kill_on_close` | `KillOnCloseJob::new()` | `Ok`; `QueryInformationJobObject` devuelve `LimitFlags` con `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` |
  | `assign_handle_nulo_falla` | `assign(null_mut())` | `Err` |

  No se asigna nunca el proceso de test al job: al soltarlo, el sistema mataría al propio runner de tests.

### T10 — Supervisor del ciclo de vida
- **Ficheros/módulos:** `crates/core/src/server/supervisor.rs` (nuevo), `crates/core/src/server/test_support.rs`, `crates/core/src/server/mod.rs` (reexporta la API pública del módulo)
- **Depende de:** T3, T4, T5, T6, T7, T8
- **Cubre:** CA5, CA6, CA7, CA8, CA9, CA11, CA12, CA13
- **Subtareas:**
  - [x] T10.1 `ServerSupervisor::new(ServerDeps { spawner, probe, ports, sleeper, sink })`, todos `Arc<dyn …>`; `sleeper: Arc<dyn download::Sleeper>`; `trait ServerSink: Send + Sync { fn on_state(&self, &ServerState); fn on_log(&self, &LogLine) }`. El estado, el `LogBuffer` y el perfil en marcha están detrás de un `tokio::sync::Mutex`.
  - [x] T10.2 `start(binary: &Path, model: &Path, profile: ModelProfile) -> Result<(), StartError>`: aplica `Start` (o `AlreadyRunning`); comprueba el puerto (`PortBusy { port, suggestion }` con la sugerencia de T7, y estado `Error{PortBusy, "El puerto N está ocupado", suggested_port}`); limpia el `LogBuffer`; lanza el proceso (`NotFound` → `BinaryNotFound`, variante sin ruta para que el mensaje no la exponga, coherente con T12.5; `Io` → `SpawnFailed`); crea una tarea que pasa las líneas al `LogBuffer` y al `sink`; una tarea vigía que posee el proceso (decisión 8) y emite `ProcessExited` con `tail(20)` (tras la salida del proceso, drena stdout y stderr hasta EOF, con espera acotada por el `Sleeper`, antes de calcular las 20 últimas líneas); y una tarea que sondea `/health` cada 500 ms (`HealthLoading`/`HealthReady`; `Fail{HealthFailed}` con `Failed`; `Fail{Unreachable}` tras 120 sondeos `Unreachable` **seguidos**, el contador se reinicia con cualquier respuesta). Tras `Ready` el sondeo termina. En `Error` por sondeo, se para el proceso.
  - [x] T10.3 `stop() -> Result<(), StopError>`: `StopRequested` (o `NotRunning`) → orden de parada a la tarea vigía → `kill()` → espera con tope de 5 s (decisión 9) → `StopCompleted`; aborta la tarea de sondeo.
  - [x] T10.4 `state()`, `logs() -> (Vec<LogLine>, u64)`, `running() -> Option<RunningServer { port, ready, profile }>` (decisión 14) y `shutdown()` (devuelve `()`, no `Result`, porque no puede fallar), que para si hay algo en marcha, espera a que termine una parada en curso (cota de 5 s, decisión 9) y no hace nada si no (para la salida de la app).
  - [x] T10.5 En `test_support.rs`: `YieldingSleeper` (registra la duración pedida y hace `tokio::task::yield_now().await`; el `FakeSleeper` de `download` no cede el control y colgaría los tests `current_thread` con un bucle de sondeo infinito), `ScriptedProbe` (respuestas guionizadas y, al agotarse, repite la última; cuenta las llamadas), `FakePorts` (conjunto de puertos ocupados) y `RecordingSink`.
  - Si la tarea supera ~300 líneas, se entrega en dos commits: arranque (T10.1, T10.2, T10.5) y parada (T10.3, T10.4).
- **Tests unitarios** (`#[tokio::test]`, con `FakeSpawner`, `ScriptedProbe`, `FakePorts`, `YieldingSleeper` y `RecordingSink`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `arranque_cargando_y_listo` | sonda: `Loading`, `Loading`, `Ready` | estados del sink: `Starting{8080}`, `Ready{8080}` |
  | `arranque_pasa_args_de_build_args` | perfil por defecto | el `FakeSpawner` recibe el binario y exactamente `build_args(model, profile)` |
  | `sondeo_cada_500_ms` | sonda: `Loading` ×3, `Ready` | todas las esperas registradas por el `YieldingSleeper` son de 500 ms |
  | `arranque_tolera_unreachable_inicial` | sonda: 5 × `Unreachable`, luego `Ready` | termina en `Ready` |
  | `arranque_unreachable_persistente` | sonda: 120 × `Unreachable` | `Error{Unreachable}`; se llama a `kill()` del proceso |
  | `unreachable_se_reinicia_con_respuesta` | sonda: 119 × `Unreachable`, `Loading`, 119 × `Unreachable`, `Ready` | termina en `Ready` |
  | `carga_larga_no_caduca` | sonda: 1000 × `Loading`, luego `Ready` | termina en `Ready` |
  | `health_failed_da_error` | sonda: `Failed("boom")` | `Error{HealthFailed, "boom"}` y `kill()` |
  | `puerto_ocupado_no_lanza` | `FakePorts`: 8080 ocupado y 8081 libre | `Err(PortBusy{port: 8080, suggestion: Some(8081)})`, estado `Error{PortBusy, suggested_port: Some(8081)}` y el spawner no se llama |
  | `binario_inexistente` | spawner devuelve `NotFound` | `Err(BinaryNotFound)` y estado `Error{BinaryNotFound}` |
  | `fallo_de_spawn` | spawner devuelve `Io` | `Err(SpawnFailed)` y estado `Error{SpawnFailed}` |
  | `proceso_termina_durante_carga` | el fake sale con `Some(1)` tras emitir 30 líneas | `Error{Exited}`; el mensaje incluye "código 1" y las 20 últimas líneas, no la 10.ª |
  | `proceso_termina_estando_listo` | `Ready` y luego salida `Some(139)` | `Error{Exited}` |
  | `segundo_arranque_rechazado` | `start` en `Ready` | `Err(AlreadyRunning)`; el spawner se llamó una sola vez |
  | `parar_desde_listo` | `Ready` y `stop()` | `kill()` llamado; estados `Stopping` y `Stopped` |
  | `parar_durante_carga` | sonda siempre `Loading`, `stop()` | `Stopped`; la sonda no recibe más llamadas tras `Stopped` |
  | `parar_proceso_que_no_confirma_salida` | fake que ignora `kill()` | `stop()` devuelve `Ok`; estado `Stopped`; espera de 5 s registrada; línea de log "no confirmó la salida" |
  | `parar_sin_servidor` | `Stopped` y `stop()` | `Err(NotRunning)` |
  | `shutdown_sin_servidor_es_noop` | `Stopped` y `shutdown()` | vuelve sin efecto, ningún evento en el sink |
  | `shutdown_con_servidor_para` | `Ready` y `shutdown()` | `kill()` y `Stopped` |
  | `shutdown_espera_a_la_parada_en_curso` | `stop()` pendiente y `shutdown()` | `shutdown` no vuelve hasta que la parada termina |
  | `salida_tardia_tras_terminar_entra_en_el_error_y_en_los_logs` | el fake emite 10 líneas tempranas, sale y después emite 15 tardías antes de cerrar la salida | el mensaje de `Error{Exited}` tiene la cabecera y exactamente las 20 últimas líneas (incluidas las tardías); `logs()` y el sink reciben las 25 (issue #121, CA6) |
  | `drenaje_tras_terminar_esta_acotado_si_no_hay_eof` | el fake sale pero nunca cierra la salida (sin EOF) | el `Error{Exited}` no se publica hasta que vence la cota de drenaje (`OUTPUT_DRAIN_TIMEOUT`, por el `Sleeper`) y entonces incluye las líneas recibidas |
  | `puerto_ocupado_se_puede_reintentar_desde_error` | 8080 ocupado; `start` dos veces seguidas | ambos `Err(PortBusy{port: 8080})`; estados `Starting`, `Error{PortBusy}`, `Starting`, `Error{PortBusy}`; el spawner no se llama |
  | `arranque_no_se_acepta_mientras_el_kill_esta_pendiente` | sonda `Failed` con un fake que ignora `kill()` y `start` mientras dura la espera de 5 s | `Err(AlreadyRunning)` y sin estados nuevos; tras la espera, `Error{HealthFailed}` y un nuevo `start` se acepta |
  | `los_logs_se_drenan_mientras_se_espera_la_parada` | `stop()` y el fake emite líneas durante la espera de salida | el sink y `logs()` reciben esas líneas |
  | `logs_llegan_al_sink_y_al_buffer` | el fake emite 3 líneas | el sink recibe 3 `LogLine` y `logs()` devuelve las mismas |
  | `reinicio_tras_error` | `Error{Exited}` y nuevo `start` | `Starting` y una segunda llamada al spawner |
  | `reinicio_limpia_logs` | segundo arranque | `logs()` solo contiene las líneas del segundo proceso; `seq` sigue creciendo |
  | `running_expone_puerto_y_perfil` | `Starting{8080}` y luego `Ready` con `temperature 0.3` | `running()` da `ready: false` y luego `ready: true`, `port 8080`, `profile.temperature == 0.3`; `None` tras `stop()` |

### T11 — Integración en Tauri: perfiles
- **Ficheros/módulos:** `src-tauri/src/commands/profiles.rs` (nuevo), `src-tauri/src/commands.rs` (declaración), `src-tauri/src/commands/library.rs` (accesor `find_entry`), `src-tauri/src/lib.rs` (registro y estado)
- **Depende de:** T2
- **Cubre:** CA1, CA2, CA3
- **Subtareas:**
  - [x] T11.1 `LibraryAppState::find_entry(&self, id: &str) -> Result<LibraryEntry, LibraryError>` (`pub(crate)`), con un escaneo nuevo como `reveal_path`; `UnknownModel` si no está.
  - [x] T11.2 `hints_from_summary(Option<&GgufSummary>) -> ModelHints`: `u64` → `u32` saturando, `has_chat_template = chat_template.is_some()`. Un `context_length < MIN_CTX_SIZE` (128, exportado desde `app_llama_core::config`), incluido 0 por metadatos corruptos, se trata como ausente (`None`), porque si no ningún `ctx_size` pasaría `validate` (#112).
  - [x] T11.3 `ProfilesAppState { store: Arc<Mutex<ProfileStore>>, library: LibraryAppState }` con `production_state(local_data_dir, library)`, creado en `setup` después de la biblioteca.
  - [x] T11.4 Comandos (con `spawn_blocking`, como `library.rs`): `profile_get(model_id) -> Result<ModelProfile, ErrorPayload>` (`profile_for` con los hints del modelo), `profile_save(model_id, profile) -> Result<Vec<FieldError>, ErrorPayload>` (valida con los hints; si hay errores no guarda y los devuelve; vacío = guardado) y `profile_reset(model_id) -> Result<ModelProfile, ErrorPayload>` (`remove` y devuelve el defecto).
  - [x] T11.5 `impl From<ProfileCommandError> for ErrorPayload` (o reutilizando `From<LibraryError>`): se admite reutilizar `LibraryError` y su `From<LibraryError> for ErrorPayload` en lugar de un error propio (es lo implementado). `UnknownModel` y `Io` con el mensaje fijo `"Error de acceso al disco"`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `hints_desde_resumen_completo` | `GgufSummary` con `context_length = Some(32768)`, `block_count = Some(32)` y plantilla | `ModelHints { Some(32768), Some(32), true }` |
  | `hints_contexto_fuera_de_u32` | `context_length = Some(u64::MAX)` | `context_length = Some(u32::MAX)` (saturado) |
  | `hints_sin_resumen` | `None` | `ModelHints { None, None, false }` |
  | `hints_contexto_menor_que_el_minimo_se_trata_como_ausente` | `context_length` 0 y 127 | `context_length = None` |
  | `hints_contexto_en_el_minimo_se_conserva` | `context_length = 128` | `Some(128)` |
  | `perfil_de_modelo_sin_guardar_es_el_defecto` | modelo GGUF válido mínimo en `tempdir` (fixture de `library.rs`) | `default_profile` de sus hints |
  | `guardar_perfil_invalido_no_escribe` | `top_p = 1.5` | `Ok(vec![FieldError{field: "top_p", ..}])`; no existe `profiles.json` |
  | `guardar_perfil_valido_persiste` | perfil válido | `Ok(vec![])`; un `ProfileStore::load` nuevo lo devuelve |
  | `get_aplica_los_hints_del_modelo` | modelo con `context_length = 32768`, `block_count = 32` y plantilla, sin perfil guardado | perfil igual a `default_profile` de esos hints: `ctx_size = 8192`, `chat_template = None` (CA1) |
  | `save_valida_contra_los_hints_del_modelo` | mismo modelo; defecto de sus hints con `n_gpu_layers = Exact(40)` (`block_count = 32`) | `Ok` con un único `FieldError` en `n_gpu_layers`; no existe `profiles.json` (CA3) |
  | `reset_devuelve_el_defecto_con_los_hints_del_modelo` | mismo modelo, `profile_reset` | `default_profile` de esos hints |
  | `restablecer_borra_el_guardado_y_devuelve_el_defecto` | modelo GGUF mínimo con perfil guardado (`port = 9000`), luego reset | devuelve `default_profile` de sus hints; un `ProfileStore::load` nuevo da `None` para ese id |
  | `perfil_de_id_desconocido` | id que no está en el escaneo | `ErrorPayload` con `code = "UnknownModel"` |
  | `error_de_escritura_se_devuelve_como_io` | directorio `profiles.json.tmp` que bloquea la escritura; guardar perfil válido | `Err(LibraryError::Io(_))`; la copia en memoria no contiene el perfil |
  | `json_perfil_para_la_ui` | perfil con `Exact(20)`, `On`, `Some("chatml")` | JSON exacto fijado en el test (forma serde por defecto) |
  | `json_perfil_desde_la_ui` | JSON con `"n_gpu_layers": "All"`, `"threads": null`, `"flash_attn": "Off"`, `"chat_template": null` | deserializa a `GpuLayers::All`, `threads = None`, `FlashAttn::Off`, `chat_template = None` |
  | `json_field_error_para_la_ui` | `FieldError{field: "top_p", reason: "…"}` | `{"field":"top_p","reason":"…"}` |

### T12 — Integración en Tauri: servidor, eventos y cierre de la app
- **Ficheros/módulos:** `src-tauri/src/commands/server.rs` (nuevo), `src-tauri/src/commands.rs`, `src-tauri/src/commands/runtime.rs` (accesor `manager()`), `src-tauri/src/lib.rs` (registro, estado y `RunEvent`)
- **Depende de:** T9, T10, T11
- **Cubre:** CA5–CA9, CA11–CA13
- **Subtareas:**
  - [x] T12.1 `RuntimeAppState::manager(&self) -> Arc<RuntimeManager>`.
  - [x] T12.2 `TauriServerSink<R: Runtime>` que emite `server://status` (`ServerState`) y `server://log` (`LogLine`) con `let _ = app.emit(…)`, como `TauriEventSink` de descargas.
  - [x] T12.3 `ServerAppState { supervisor: Arc<ServerSupervisor>, runtime: Arc<RuntimeManager>, profiles: ProfilesAppState }` con `production_state(...)`: `TokioSpawner` (en Windows con `KillOnCloseJob::new()`; si falla, sin job y se sigue), `HttpHealthProbe::new()`, `TcpPortChecker`, `TokioSleeper` y el sink.
  - [x] T12.4 Comandos: `server_start(model_id)`: resuelve el binario con `active_server_path()` (`None` → `NoRuntime`), el modelo con `find_entry` (no `Ready` → `ModelNotReady`; se lanza con `files[0]`), el perfil con `profile_for` y llama a `start`. `server_stop()`, `server_status() -> ServerState`, `server_logs() -> LogsDto { lines, dropped }` y `server_endpoint() -> Option<String>` (solo en `Ready`).
  - [x] T12.5 `impl From<StartError>`/`From<StopError> for ErrorPayload` con códigos `AlreadyRunning`, `PortBusy` (mensaje "El puerto N está ocupado"), `BinaryNotFound`, `SpawnFailed`, `NoRuntime`, `ModelNotReady`, `NotRunning`, `UnknownModel` e `Io`. Ningún mensaje incluye rutas.
  - [x] T12.6 `run()` pasa de `.run(generate_context!())` a `.build(generate_context!())?.run(|app, event| …)`: en `RunEvent::Exit`, `tauri::async_runtime::block_on(app.state::<ServerAppState>().supervisor.shutdown())`. El estado de servidor se crea en `setup` tras el runtime y la biblioteca (se toma `manager()` antes de `app.manage`).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `error_payload_server_codigos` | cada variante de `StartError`, `StopError` y los errores propios del comando | el `code` de la lista de T12.5 y `message` no vacío |
  | `error_payload_puerto_ocupado_mensaje` | `StartError::PortBusy{8080, Some(8081)}` | `message == "El puerto 8080 está ocupado"` |
  | `error_payload_server_sin_detalle_de_io` | `SpawnFailed` con `io::Error::other("C:\\secreto")` | el JSON no contiene `secreto` |
  | `json_server_state_para_la_ui` | `Stopped`, `Starting{8080}`, `Ready{8080}`, `Stopping` y `Error{PortBusy, "m", Some(8081)}` | `"Stopped"`, `{"Starting":{"port":8080}}`, `{"Ready":{"port":8080}}`, `"Stopping"` y `{"Error":{"kind":"PortBusy","message":"m","suggested_port":8081}}` |
  | `json_log_line_para_la_ui` | `LogLine{seq: 3, Stderr, "x"}` | `{"seq":3,"stream":"Stderr","text":"x"}` |
  | `json_logs_dto_para_la_ui` | 1 línea y `dropped` 500 | `{"lines":[…],"dropped":500}` |
  | `ipc_comandos_de_servidor_registrados` | `invoke("server_status")` con `mock_builder` sin estado gestionado | el error no es `Command server_status not found` |

  El manejo de `RunEvent::Exit` es pegamento sin lógica propia: su efecto se comprueba con `shutdown_con_servidor_para` (T10, CI en ambos SO) y a mano en Windows (T15.4).

### T13 — UI: tipos, cliente, store y lógica de presentación
- **Ficheros/módulos:** `ui/src/lib/server/types.ts`, `ui/src/lib/server/api.ts`, `ui/src/lib/server/store.svelte.ts`, `ui/src/lib/server/view-model.ts` y sus `*.test.ts` (nuevos)
- **Depende de:** T12
- **Cubre:** CA5, CA9, CA10, CA13
- **Subtareas:**
  - [x] T13.1 `types.ts`: espejo de los JSON fijados en T11 y T12 (`ModelProfile`, `GpuLayers = "Auto" | "All" | { Exact: number }`, `FlashAttn`, `FieldError`, `ServerState`, `LogLine`, `LogsDto`), con el comentario que remite a los tests `json_*_para_la_ui`.
  - [x] T13.2 `api.ts`: wrappers de `invoke` (`profileGet`, `profileSave`, `profileReset`, `serverStart`, `serverStop`, `serverStatus`, `serverLogs`) y de `listen` (`onServerStatus`, `onServerLog`), como `ui/src/lib/library/api.ts`.
  - [x] T13.3 `view-model.ts`: `statusView(state) -> { label, tone, canStart, canStop, port }` (Detenido / Cargando / Listo / Parando / Error), `endpointUrl(port)` y `appendLog(lines, dropped, line, capacity)` / `mergeLogs(snapshot, received)` puros: búfer acotado a 2000 que descarta los `seq` ya vistos (carrera entre el snapshot y los eventos). `mergeLogs` devuelve el snapshot más las líneas recibidas por evento con `seq` mayor que la última del snapshot (todas si el snapshot está vacío), acotado a 2000 sumando el exceso a `dropped`; sustituye al antiguo `hydrateLogs`, que reemplazaba el búfer y perdía esas líneas (#124: en Tauri, eventos e `invoke` no tienen orden garantizado entre sí).
  - [x] T13.4 `store.svelte.ts`: `ServerStore` con `state`, `lines` y `dropped` en `$state`; `start()` vacía `lines` y `dropped`, se suscribe a los dos eventos y después hidrata con `server_status` y `server_logs`, con el contador `generation` de `DownloadsStore` para descartar respuestas tardías; los logs del snapshot se fusionan con `mergeLogs(snapshot, lines)` y, si llegó algún `server://status` tras suscribirse y antes de aplicar el snapshot, se ignora el estado del snapshot porque el evento es más reciente (#124); `stop()` libera los oyentes.
- **Tests unitarios (Vitest; IPC con `mockIPC` o `mockTauri` de `ui/src/lib/library/test-support.ts`):**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `server_start_invoca_el_comando` | `serverStart("C:\\m.gguf")` | llamada `["server_start", { modelId: "C:\\m.gguf" }]` |
  | `server_api_propaga_error` | `server_start` rechaza con `{code:"PortBusy",…}` | `rejects.toBe(payload)` |
  | `on_server_log_entrega_el_payload` | `emit("server://log", línea)` y luego `unlisten` | solo se recibe la primera |
  | `log_acotado` | 2500 `appendLog` | 2000 líneas, `dropped === 500` |
  | `log_ignora_seq_duplicados` | `mergeLogs` con `seq` 0..9 y sin recibidas; `appendLog(seq 5)` y `appendLog(seq 9)` | 10 líneas, `dropped === 0` |
  | `log_anade_el_siguiente_seq` | `mergeLogs` con `seq` 0 y 1 (`dropped` 3) y `appendLog(seq 2)` | `seq` [0, 1, 2], `dropped === 3` |
  | `log_acepta_la_primera_linea_aunque_el_seq_no_sea_cero` | `appendLog([], 0, seq 7)` | `seq` [7] |
  | `log_no_muta_la_entrada` | `appendLog` sobre `[seq 0]` | el array de entrada sigue siendo `[seq 0]` |
  | `log_hydrate_reemplaza` | `mergeLogs` dos veces con snapshots distintos y sin recibidas | solo el último snapshot (`seq` [5], `dropped === 9`) |
  | `log_hydrate_acota_a_la_capacidad` | `mergeLogs` con 2003 líneas (`dropped` 10) y sin recibidas | 2000 líneas desde `seq` 3, `dropped === 13` |
  | `merge_conserva_lineas_recibidas_posteriores_al_snapshot` | snapshot `seq` 0 y 1 (`dropped` 2), recibidas 2 y 3 | `seq` [0, 1, 2, 3], `dropped === 2` |
  | `merge_no_duplica_lineas_solapadas` | snapshot `seq` 0 y 1, recibidas 1 y 2 | `seq` [0, 1, 2] |
  | `merge_con_snapshot_vacio_conserva_las_recibidas` | snapshot vacío (`dropped` 5), recibidas 7 y 8 | `seq` [7, 8], `dropped === 5` |
  | `merge_acota_a_la_capacidad_sumando_el_exceso_a_dropped` | snapshot de 1999 líneas (`dropped` 1), recibidas 1999..2001 | 2000 líneas de `seq` 2 a 2001, `dropped === 3` |
  | `status_detenido` | `"Stopped"` | `canStart` true, `canStop` false, `port` null |
  | `status_cargando` | `{Starting:{port:8080}}` | label "Cargando", `canStart` false, `canStop` true, `port` null |
  | `status_listo_con_puerto` | `{Ready:{port:8080}}` | label "Listo", `port === 8080`; `endpointUrl(8080) === "http://127.0.0.1:8080/v1"` |
  | `status_error_permite_reiniciar` | `{Error:{kind:"Exited",message:"…",suggested_port:null}}` | `canStart` true, `canStop` false, `tone` "error" |
  | `status_parando` | `"Stopping"` | `canStart` false, `canStop` false |
  | `store_aplica_eventos_de_estado` | `start()` y `emit("server://status", {Ready:{port:8080}})` | `store.state` es `{Ready:{port:8080}}` |
  | `store_aplica_eventos_de_log` | `start()` y `emit("server://log")` con `seq` 0, 0 y 1 | `seq` [0, 1] |
  | `store_hidrata_estado_y_logs` | `server_status` `{Ready:{port:9000}}`, `server_logs` con `seq` 3 y 4 (`dropped` 3) | estado, líneas y `dropped` del snapshot |
  | `store_conserva_logs_recibidos_durante_la_hidratacion` | `emit("server://log", seq 10)` con `server_logs` pendiente; responde con `seq` 0..9; luego `emit(seq 11)` | `seq` 0..11 |
  | `store_no_pisa_estado_recibido_durante_la_hidratacion` | `emit("server://status", {Ready:{port:8080}})` con `server_status` pendiente; responde `{Starting:{port:8080}}` | `store.state` es `{Ready:{port:8080}}` |
  | `store_libera_oyentes_al_parar` | `start()` y `stop()` | `activeListeners("server://status") === 0` y lo mismo para `server://log` |
  | `store_descarta_hidratacion_tardia` | `stop()` antes de que responda `server_logs` | las líneas no cambian |
  | `store_descarta_estado_tardio` | `stop()` antes de que responda `server_status` con `Ready` | `store.state` sigue `"Stopped"` |
  | `start_y_stop_inmediato_no_deja_suscripciones` | `start()` y `stop()` sin esperar | 0 oyentes en ambos eventos |
  | `start_concurrente_no_pierde_suscripciones` | dos `start()` concurrentes y luego `stop()` | 1 oyente de estado tras arrancar; 0 en ambos tras `stop()` |

### T14 — UI: pantalla Ejecutar
- **Ficheros/módulos:** `ui/src/views/Run.svelte` (sustituye el marcador "Próximamente"), `ui/src/views/Run.test.ts`, `ui/src/lib/server/ProfileForm.svelte`, `ui/src/lib/server/LogConsole.svelte`, `ui/src/lib/server/EndpointBox.svelte` y sus tests (nuevos), `ui/src/lib/server/Field.svelte` (nuevo, componente auxiliar de etiqueta, control y error), `CHAT_TEMPLATES` y `droppedLabel` en `ui/src/lib/server/view-model.ts`
- **Depende de:** T13
- **Cubre:** CA1, CA3, CA5–CA10, CA13
- **Subtareas:**
  - [x] T14.1 `Run.svelte` recibe `onNavigate` (como `Explore.svelte`). Selector de modelo con `libraryList()`, solo modelos con `status === "Ready"`. Al elegir uno, `profileGet(id)`.
  - [x] T14.2 `ProfileForm` con los 9 campos. `n-gpu-layers`: `auto` / `all` / número. `threads`: `auto` / número. `flash-attn`: `auto` / `on` / `off`. Plantilla: "La del modelo" y una lista cerrada de nombres integrados (`chatml`, `llama3`, `mistral-v7`, `gemma`, `phi4`, `deepseek3`). Botones Guardar y Restablecer; los `FieldError` devueltos por `profileSave` se muestran junto a su campo.
  - [x] T14.3 Iniciar y Parar según `statusView`, con guarda de reentrada mientras el comando está en curso; insignia de estado; en Error, el mensaje y, si `kind === "PortBusy"` y hay `suggested_port`, un botón "Usar puerto N" que rellena el campo puerto **y guarda el perfil** (`profileSave`), para que el siguiente Iniciar use el puerto libre, ya que el backend arranca con el perfil guardado; no inicia el servidor, y si no hay modelo/perfil cargado el botón no se ofrece (decisión del usuario, 2026-11-29). Los `FieldError` de ese guardado se muestran junto a su campo, como en Guardar. Con `runtimeStatus()` distinto de `{ Ready }`, Iniciar desactivado y aviso con el botón "Ir a Ajustes" (`onNavigate("settings")`). Aviso "Los cambios se aplicarán al reiniciar el servidor" si se guarda el perfil con el servidor en marcha. Si `server_start` falla, su mensaje solo se suprime para los códigos que el backend ya refleja en el estado (`PortBusy`, `BinaryNotFound`, `SpawnFailed`, constante `STATE_REFLECTED_START_ERRORS`), para no duplicar la alerta; los fallos previos al supervisor (`ModelNotReady`, `NoRuntime`, `Io`…) se muestran siempre, aunque quede un `Error` de una ejecución anterior (#127).
  - [x] T14.4 `EndpointBox`: URL en un campo de solo lectura y botón Copiar (`navigator.clipboard.writeText`), con la confirmación "Copiado" hasta la siguiente acción (sin temporizadores, R3).
  - [x] T14.5 `LogConsole`: fuente monoespaciada, `stderr` diferenciado con una clase CSS (sin `style=` en línea, CSP), desplazamiento automático salvo que el usuario haya subido, contador "N líneas descartadas" y botón "Limpiar vista" (solo vacía la vista, no el búfer del backend).
- **Tests unitarios (Vitest + Testing Library, IPC con `mockTauri` y `navigator.clipboard` simulado):**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `formulario_muestra_defectos` | `profile_get` devuelve el perfil por defecto | los campos muestran 8192, auto, auto, 2048, 8080, auto, "La del modelo", 0.8 y 0.95 |
  | `formulario_muestra_error_de_campo` | `profile_save` responde `[{field:"top_p", reason:"…"}]` | mensaje de error junto a top-p |
  | `formulario_guardado_sin_errores` | `profile_save` responde `[]` | ningún error visible; `profile_save` llamado con el perfil editado |
  | `aviso_de_reinicio_con_servidor_en_marcha` | estado `{Ready:{port:8080}}`, Guardar con `[]` | texto "Los cambios se aplicarán al reiniciar el servidor" |
  | `iniciar_desactivado_sin_runtime` | `runtime_status` responde `"NotInstalled"` | botón Iniciar `disabled`, aviso visible y `server_start` no llamado |
  | `ir_a_ajustes_navega` | sin runtime, clic en "Ir a Ajustes" | `onNavigate` recibe `"settings"` |
  | `iniciar_llama_al_comando_una_vez` | runtime `Ready`, doble clic en Iniciar | `server_start` llamado una sola vez con el id elegido |
  | `iniciar_desactivado_en_marcha` | estado `{Starting:{port:8080}}` | Iniciar `disabled`, Parar habilitado |
  | `solo_modelos_listos_en_el_selector` | `library_list` con un modelo `Ready` y otro `Missing` | el selector solo ofrece el `Ready` |
  | `copiar_endpoint` | estado `{Ready:{port:8080}}`, clic en Copiar | `writeText("http://127.0.0.1:8080/v1")` y texto "Copiado" |
  | `endpoint_oculto_si_no_listo` | estado `{Starting:{port:8080}}` | no hay `EndpointBox` |
  | `error_muestra_mensaje_y_log` | estado `{Error:{kind:"Exited", message:"llama-server terminó con el código 1\n…"}}` | el mensaje es visible |
  | `error_de_inicio_no_duplica_el_del_estado` (`it.each` sobre `PortBusy`, `BinaryNotFound`, `SpawnFailed`) | estado `{Error:{kind}}` y `server_start` rechaza con ese mismo código; clic en Iniciar | exactamente 1 alerta visible |
  | `error_de_inicio_previo_al_supervisor_se_muestra_con_error_antiguo` (`it.each` sobre `ModelNotReady`, `NoRuntime`, `Io`) | estado `{Error:{kind:"Exited", …}}` y `server_start` rechaza con ese código; clic en Iniciar | se ve el mensaje del rechazo (#127) |
  | `consola_muestra_descartadas` | store con `dropped` 500 | texto "500 líneas descartadas" |
  | `consola_diferencia_stderr` | una línea `Stderr` | el elemento lleva la clase de `stderr` |
  | `limpiar_vista_no_llama_al_backend` | clic en "Limpiar vista" | la consola queda vacía y no hay ninguna llamada IPC nueva |
  | `usar_puerto_sugerido` | modelo elegido, estado `{Error:{kind:"PortBusy", …, suggested_port:8081}}`, clic | el campo puerto vale 8081, `profile_save` llamado una vez con `port = 8081` y `server_start` no llamado |
  | `usar_puerto_sugerido_sin_modelo_no_ofrece_el_boton` | sin modelo elegido, estado `{Error:{kind:"PortBusy", …, suggested_port:8081}}` | no hay botón "Usar puerto 8081" |
  | `usar_puerto_sugerido_muestra_error_de_campo_junto_al_puerto` | modelo elegido, estado `PortBusy` con `suggested_port:8081`, `profile_save` responde `[{field:"port", reason:"…"}]`, clic | mensaje de error junto al campo puerto |
  | `error_general_visible_con_el_servidor_en_error` | servidor en `Error`, `profile_save` rechaza con `{code:"Io"}` y se pulsa Guardar | se ve "Error de acceso al disco" y el mensaje del estado sigue visible (#126) |

### T15 — Verificación manual en Windows
- **Ficheros/módulos:** ninguno (el resultado se anota en la memoria del plan). macOS no se verifica a mano (decisión del usuario): queda cubierto por la CI.
- **Depende de:** T14
- **Cubre:** CA5, CA6, CA7, CA11, CA12
- **Subtareas:**
  - [x] T15.1 Con un modelo pequeño real (≤ 1 GB), arrancar y comprobar Cargando → Listo, y `curl http://127.0.0.1:8080/v1/models` desde fuera de la app.
  - [x] T15.2 Ocupar el 8080 con otro proceso y comprobar CA7.
  - [x] T15.3 Parar y comprobar con `tasklist /FI "IMAGENAME eq llama-server.exe"` que no queda ningún proceso en 5 s como máximo (CA11).
  - [x] T15.4 Cerrar la app con el servidor en Listo y comprobar CA12. Repetirlo matando la app desde el Administrador de tareas.
  - [x] T15.5 Comprobar que no se abre ninguna ventana de consola al iniciar.
  - [x] T15.6 Arrancar con la plantilla `chatml` elegida en el perfil y comprobar que el servidor llega a Listo (`--chat-template` con nombre integrado y `--jinja` activo por defecto).
  - [ ] T15.7 Si hay un modelo dividido a mano, comprobar que se carga pasando solo el primer shard. — no verificada (opcional; sin modelo dividido disponible)
- **Tests unitarios:** no aplica (verificación manual; los tests automáticos están en T1–T14).
- **Resultado (2026-11-29):** verificado por el usuario en Windows. T15.1 OK con `Qwen3.5-9B-Q6_K.gguf` (≈7,4 GB, por encima del ≤ 1 GB previsto): Cargando → Listo; `Invoke-RestMethod http://127.0.0.1:8080/v1/models` devolvió el modelo con `n_ctx: 8192` (`n_ctx_train: 262144`), lo que confirma el tope de CA1; el endpoint y Copiar solo aparecieron en Listo. T15.4 OK: tras el cierre normal no quedó ningún `llama-server.exe` ni `app-llama.exe` (`tasklist`); el caso de matar la app desde el Administrador de tareas, OK. T15.2, T15.3, T15.5 y T15.6 OK. T15.7 no verificada (opcional). Observación (menor): toda la consola de logs sale en rojo porque `llama-server` escribe todos sus logs, también los informativos, en `stderr`; es el comportamiento previsto por el plan.

## Fuera de alcance

- Varios servidores a la vez (MVP §6).
- Exponer el servidor a la red local (`--host 0.0.0.0`), API key (`--api-key`) y TLS.
- Plantilla de chat libre (texto Jinja o `--chat-template-file`): solo se ofrecen "la del modelo" y una lista cerrada de nombres integrados.
- Parámetros avanzados (`--parallel`, `--mlock`, `--cache-type-k`, `--rope-*`, `--shard`, multimodal `mmproj`, etc.).
- Reiniciar el servidor en caliente al cambiar el perfil.
- Persistir los logs en un fichero o exportarlos.
- Recoger procesos huérfanos tras un cuelgue de la app en macOS (decisión del usuario del 2026-11-26).
- Verificación manual en macOS (decisión del usuario; solo CI).
- Borrar o migrar el perfil al borrar o mover un modelo de la biblioteca: el perfil huérfano queda en `profiles.json` sin efecto.
- Ejecutar modelos que no estén en estado `Ready` (incompletos, inválidos o con la referencia perdida).
- Chat (Fase 6, plan 009).
- Estimación de VRAM para elegir `n-gpu-layers` de forma automática.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| El usuario elige en 004 un binario antiguo que no acepta `--flash-attn on\|off` ni `--n-gpu-layers all` | Los valores `auto` no generan flag (decisión 2); si el proceso termina por argumentos inválidos, CA6 muestra el log con la causa |
| Los flags de llama.cpp cambian en futuras versiones (el puerto por defecto ya pasó de 8080 a 9931) | Puerto y host siempre explícitos; flags centralizados en `build_args` con tests de tabla; README verificado el 2026-11-29 |
| Carrera entre la comprobación del puerto y el `bind` de `llama-server` | Si otro proceso lo ocupa entre medias, `llama-server` termina y CA6 lo muestra como Error con el log |
| En Windows y macOS, el bind en `127.0.0.1:P` tiene éxito aunque otro proceso escuche en `0.0.0.0:P`, y el puerto se daría por libre (#117) | `TcpPortChecker` prueba `127.0.0.1` y `0.0.0.0` y lo da por ocupado si falla cualquiera; test `puerto_ocupado_en_todas_las_interfaces_se_detecta` |
| Inundación de eventos `server://log` con logs muy verbosos | Búfer acotado en backend y UI; si en T15 se ve lentitud, agrupar las líneas en lotes en un plan posterior |
| En macOS, si la app se cuelga o muere con `kill -9`, `llama-server` queda huérfano | Fuera de alcance por decisión del usuario; el cierre normal está cubierto por `RunEvent::Exit` y los tests de T10 en la CI de macOS |
| macOS sin verificación manual: un fallo propio de macOS (p. ej. de `tokio::process` o de la lectura de pipes) solo se vería en uso real | Toda la lógica está en `core` con tests que corren en la CI de macOS; el código específico de plataforma se limita a `windows_job.rs` (`cfg(windows)`) y `hide_console_async`, que en macOS no hace nada |
| `unsafe` del Job Object en Windows | Confinado a `windows_job.rs`, con comentarios `// SAFETY:`, sin `#[allow]` y tests `cfg(windows)` en la CI de Windows; se usa el handle del `Child`, no el PID |
| Tests del supervisor colgados por un bucle de sondeo que nunca cede el control | `YieldingSleeper` con `yield_now` (T10.5); el `FakeSleeper` de `download` no se usa aquí |
| Un `HTTP_PROXY` del sistema intercepta las peticiones a `/health` | `HttpHealthProbe` construye su cliente con `.no_proxy()` (T4.3) |
| `navigator.clipboard` falla en algún webview | La URL está en un campo de solo lectura que se puede seleccionar y copiar a mano; si falla en T15, se cambia a `tauri-plugin-clipboard-manager` en un plan aparte |
| El perfil se guarda por `id` = ruta absoluta del primer shard: si el usuario cambia el directorio de modelos o mueve el fichero, el perfil vuelve a los valores por defecto | Comportamiento aceptado para el MVP (fuera de alcance); el perfil antiguo no estorba |
| `profiles.json` corrupto: con la convención del proyecto se arranca vacío y el siguiente guardado lo sustituye | Se conserva una copia en `profiles.json.bak` (test `fichero_corrupto_se_copia_a_bak`) |
| `--chat-template <nombre>` con `--jinja` activo por defecto se comporta distinto en alguna versión de llama.cpp | T15.6 lo comprueba; si falla, el log de CA6 muestra la causa y se ajusta `build_args` |
| Un modelo dividido (`-00001-of-0000N.gguf`) no se carga pasando solo el primer shard | Es el comportamiento documentado de llama.cpp y el contrato de 007 (`files[0]`); T15.7 lo comprueba si hay modelo disponible; el flag nuevo `--shard` queda como alternativa en un plan posterior |
| `RunEvent::Exit` bloquea la salida de la app si `shutdown` no termina | `shutdown` está acotado a 5 s por la decisión 9 (test `parar_proceso_que_no_confirma_salida`) |

## Preguntas abiertas

- **Plantilla de chat (no bloquea):** el plan mantiene la propuesta de "la del modelo" más una lista cerrada de nombres integrados (`chatml`, `llama3`, `mistral-v7`, `gemma`, `phi4`, `deepseek3`), con el texto libre fuera de alcance. Si queréis un campo de texto libre ya en el MVP, habría que ampliar T1.3 (validación), T3 y T14.2 antes de aprobar.
