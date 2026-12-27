# 046 — Menores de core y Tauri: perfil, servidor, GGUF, ajustes, biblioteca y comandos

- **Tipo:** chore
- **Estado:** aprobado (2026-12-17; ver respuestas en Preguntas abiertas)
- **Rama:** chore/046-menores-core-tauri
- **Fase del roadmap:** posterior al MVP ([docs/MVP.md](../MVP.md), funcionalidades A–D completas). Resuelve los hallazgos `minor` antiguos de `core` (config, server, gguf, library) y de `src-tauri` que dejaron las revisiones de los planes 005, 006, 007, 008 y 018: #44, #90, #99, #100, #102, #103, #104, #107, #108, #112, #113, #114, #115, #116, #118, #119, #120, #122 y #208.

## Objetivo

Cerrar las 19 issues menores abiertas de core y Tauri para que el backlog refleje solo trabajo real. Ya no quedarán casos raros sin cubrir: un borrado que deja rastro en el índice, un shard repetido que se suma dos veces, una carpeta de modelos bloqueada por un fichero de prueba huérfano, el aviso del Firewall de Windows o una parada que corta un arranque nuevo. Tampoco quedarán tests que pasan sin comprobar nada.

## Contexto

### Cómo se ha hecho el triaje

Cada punto de cada issue se ha comprobado contra `main` (commit `f659a82`) y contra la rama del plan 044, que está en curso (`.claude/worktrees/044-perfil-valores-proveedor`, con T1 y T2 hechas). Clasificación:

- **(a) obsoleto o ya resuelto:** se cierra con un comentario que explica el motivo, sin cambiar código.
- **(b) vigente:** se corrige en una tarea de este plan.
- **(c) se descarta:** no se corrige y el motivo va en el comentario de cierre.

| Issue | Punto | Estado en `main` | Clase | Tarea |
|---|---|---|---|---|
| #112 | 1. Límites de `validate` sin test | `profile.rs`: no hay test con `batch_size` 65537, `temperature` 2.1, `top_p` negativo, `ctx_size == context_length` ni plantilla de 64 caracteres. Tampoco los añade el plan 044. | (b) | T12 |
| #112 | 2. `check_unit_range` engaña | En `main` sigue ahí (`profile.rs:156`). En el plan 044 (T1.3) se sustituye por `check_range` + `is_valid_*`. | (a) tras 044; si no, (b) | T12 |
| #112 | 3. `Deserialize` inútil en `FieldError` | `profile.rs:71`. Solo se serializa (`json_field_error_para_la_ui`); nadie lo deserializa. | (b) | T12 |
| #112 | 4. `context_length < 128` | **Resuelto**: `hints_from_summary` (`src-tauri/src/commands/profiles.rs:18-32`) trata un contexto menor que `MIN_CTX_SIZE` como ausente, y lo prueban `hints_contexto_menor_que_el_minimo_se_trata_como_ausente` y `hints_contexto_en_el_minimo_se_conserva`. | (a) | T1 |
| #113 | `#[serde(default)]` de `ProfilesFile` sin test | `profiles.rs:15`: ningún test con `{"schema":1}` sin `profiles`. | (b) | T12 |
| #114 | Imports redundantes en los tests de `args.rs` | `args.rs:61-63`. Siguen igual en la rama de 044. | (b) | T12 |
| #115 | 1. Aserto débil en `cargando_proceso_termina` | `state.rs:195`: `message.contains('a')`. | (b) | T4 |
| #115 | 2. Doc de `transition` incompleta | `state.rs:59-60`: solo habla de `Stopping` + `ProcessExited`. | (b) | T4 |
| #116 | 1. `max_line_bytes < 3` | `logs.rs:81-92`: con `max_bytes` 1 o 2 sale `"…"` (3 bytes). | (b) | T4 |
| #116 | 2. `capacity == 0` | `logs.rs:52-55`: `push` devuelve la línea, no la guarda y suma 1 a `dropped`. Sin doc ni test. | (b) | T4 |
| #118 | Aviso del Firewall de Windows | `port.rs:12,21`: `TcpListener::bind(("0.0.0.0", port))` escucha en todas las interfaces. | (b) (ver P1) | T6 |
| #119 | 1. Contrapresión sin documentar | `process.rs:39` (`take_output`) no dice que el receptor debe drenarse. | (b) | T5 |
| #119 | 2. SIGPIPE al soltar el receptor | Mitigado en el supervisor: `ProcessOwner` conserva `output` mientras vive el proceso (`supervisor.rs:322`, comentario explícito). Falta que el contrato de `take_output` lo diga. | (b) solo documentación | T5 |
| #119 | 3. Carrera `is_file()`/`spawn()` | `process.rs:90-101`: un `NotFound` del `spawn` acaba como `SpawnError::Io`. | (b) | T5 |
| #120 | 1. `unsafe` sin `// SAFETY:` | `windows_job.rs:89`. No hay `[lints]` en ningún `Cargo.toml`. | (b) | T5 |
| #120 | 2. `startup_note` sin test | `process.rs:113-119`: solo se prueba el texto (`linea_de_fallo_del_job_incluye_el_motivo`). | (b) | T5 |
| #122 | Doble `stop()` + `start()` | `supervisor.rs:236-251`: el código es el mismo que describe la issue. | (b) | T7 |
| #99 | 1. `tabla_ggml_con_literales` con 12 de 36 ids | `ggml_type.rs:76-94`. | (b) | T2 |
| #99 | 2. Builder duplicado en `relleno_mas_datos_desbordado_es_corrupt` | `summary.rs:571-578`. | (b) | T2 |
| #100 | 1. `ensure_writable` y `AlreadyExists` | `settings.rs:118-127`: cualquier fallo de `create_new` es «no se puede escribir». | (b) | T3 |
| #100 | 2. `.tmp` con nombre fijo en `SettingsStore` | **Resuelto**: `LibraryAppState.settings` va detrás de un `Mutex` y todo guardado pasa por `apply_models_dir` con el cerrojo tomado (`commands/library.rs:119-130, 187-192`). | (a) | T1 |
| #102 | 1. `split_group` no deduplica shards con el mismo índice | `group.rs:66-75`. | (b) | T8 |
| #102 | 2. `IndexStore::add` compara rutas tal cual | **Resuelto**: `import_reference` normaliza la carpeta con `normalize_reference` y descarta lo que ya está dentro de `models_dir` (`import.rs:263-285`). | (a) | T1 |
| #102 | 3. Texto del plan 007 (`new` + `load`) | Documento de un plan cerrado. | (c) (D10) | T1 |
| #103 | 1. Rama `ok_or("grupo sin ficheros")` inalcanzable | `scan.rs:170`. | (b) | T8 |
| #103 | 2. Deduplicación Local/Referenced por texto exacto | `scan.rs:78-84`. Sigue vigente cuando `models_dir` se escribe con otras mayúsculas o con `..` y apunta a la carpeta de una referencia. | (b) | T9 |
| #103 | 3. Falta el shard 1 | `scan.rs:143-178`: el resumen sale del shard 2 y, si está corrupto, `reason` no cita su nombre. | (b) | T9 |
| #103 | 4. Import redundante en los tests | `scan.rs:201`. | (b) | T8 |
| #103 | 5. Tabla de T8 del plan 007 (`orden_estable`) | Documento de un plan cerrado. | (c) (D10) | T1 |
| #104 | 1. `forget_references` reescribe `library.json` por shard | `delete.rs:38-45`. | (b) | T10 |
| #104 | 2. TOCTOU sin documentar | `delete.rs:47-56`. | (b) | T10 |
| #104 | 3. `delete_local` no quita la ruta del índice | `delete.rs:28-35`. | (b) | T10 |
| #104 | 4. Shard desaparecido entre escaneo y borrado | `ensure_within` devuelve `Io` y no borra nada. | (b) | T10 |
| #104 | 5. `MissingShards` con `{0:?}` | `error.rs:24`. | (b) | T10 |
| #104 | 6. Falta el test del escenario completo de CA5 | Hay `borra_todos_los_shards` y `borra_carpetas_vacias_resultantes` por separado. | (b) | T10 |
| #107 | 1. `link_file` pasa en silencio | `test_support.rs:17-24`. | (b) | T8 |
| #107 | 2. `.unwrap_or_else` inalcanzable en `group_with_siblings` | `scan.rs:118-121`. | (b) | T8 |
| #108 | 1. `library_models_dir` toma el `Mutex` fuera de `spawn_blocking` | `commands/library.rs:265-269`. | (b) | T11 |
| #108 | 2. `list_entries` retiene el índice durante el `scan` | `commands/library.rs:82-84`. | (b) | T11 |
| #108 | 3. Desviaciones de T11.2 en el plan 007 | Documento de un plan cerrado. | (c) (D10) | T1 |
| #44 | `json_search_item_without_hint` no compara el JSON completo | `commands/hf.rs:411-418`. | (b) | T11 |
| #90 | 1. `USER_AGENT` duplicado | `commands/downloads.rs:21` y `commands/hf.rs:21`. | (b) | T11 |
| #90 | 2. Imports redundantes en los tests | `commands/downloads.rs:199-203`. | (b) | T11 |
| #90 | 3. `TauriEventSink` sin test | Ya hay un precedente: `el_sink_emite_estado_y_logs_a_la_ui` (`commands/server.rs:474`). | (b) | T11 |
| #208 | Comentario de `serialize_shortest_f32` | **Obsoleto**: el plan 039 (T4.3) eliminó `serialize_shortest_f32` junto con `RunningServerDto`. No queda ninguna referencia en el código. | (a) | T1 |

**Resumen:** #208 se cierra entera sin cambios. #112.4, #100.2 y #102.2 ya están resueltos, y #112.2 lo resuelve el plan 044. #102.3, #103.5 y #108.3 se descartan. Todo lo demás es vigente.

### Solape con otros planes

| Plan | Ficheros que toca | Solape con 046 |
|---|---|---|
| 044 (en curso) | `config/profile.rs`, `config/profiles.rs`, `config/provider.rs`, `server/args.rs`, `gguf/summary.rs` (T3), `gguf/metadata.rs`, `src-tauri/src/commands/profiles.rs`, `server.rs`, `lib.rs` | **T12** (`profile.rs`, `profiles.rs`, `args.rs`, solo tests y un derive) y **T2** (`summary.rs`, solo un test) |
| 045 (previsto) | `config/json_file.rs`, `download/retry.rs`, `hf/service.rs`, `download/http.rs` | Ninguno directo. T3, T10 y T12 usan `json_file` a través de `SettingsStore`, `IndexStore` y `ProfileStore`, pero no lo modifican |

**Orden propuesto (D11):** el plan 046 puede ir en paralelo con el 045. T2 y T12 se hacen las últimas, después de integrar el 044 en `main` y de rebasar la rama 046 (`git rebase origin/main`). El resto (T1 y T3–T11) no toca ficheros del 044 y puede empezar ya.

## Decisiones del plan

- **D1 — #116: parámetros degenerados de `LogBuffer`.** `LogBuffer::new` los eleva a un mínimo en lugar de rechazarlos (no cambia la firma ni las llamadas): `capacity` al menos 1 y `max_line_bytes` al menos `ELLIPSIS.len()` (3). El doc-comment de `new` lo dice. Con `max_line_bytes = 3`, una línea larga queda en `"…"`, que cumple el máximo.
- **D2 — #119.3: `NotFound` del `spawn`.** Una función pura `spawn_error(program: &Path, error: io::Error) -> SpawnError` traduce `io::ErrorKind::NotFound` a `SpawnError::NotFound(program)` y cualquier otro error a `SpawnError::Io`. `TokioSpawner::spawn` la usa en el `map_err`. La comprobación `is_file()` se mantiene (también da `NotFound` para un directorio).
- **D3 — #119.1, #119.2 y #120.2: canal de salida testeable.** `TokioProcess::new` delega en `fn output_channel<O, E>(startup_note: Option<String>, stdout: Option<O>, stderr: Option<E>) -> mpsc::Receiver<(Stream, String)>`, genérica sobre `AsyncRead + Unpin + Send + 'static`. Así se prueba con *slices* de bytes que la nota sale la primera. El doc-comment de `ServerProcess::take_output` fija el contrato: el receptor debe **drenarse de forma continua** (si se llena, `llama-server` se bloquea al escribir) y **conservarse mientras viva el proceso** (si se suelta, `pump_lines` deja de leer y en macOS el hijo recibiría SIGPIPE). Cita a `ProcessOwner` como el consumidor que cumple ambas cosas. No se cambia `pump_lines`.
- **D4 — #120.1: lint obligatorio.** Se añade al `Cargo.toml` del workspace `[workspace.lints.clippy] undocumented_unsafe_blocks = "warn"`, y `[lints] workspace = true` a `crates/core/Cargo.toml` y a `src-tauri/Cargo.toml`. Con `-D warnings` del gate, un `unsafe` sin `// SAFETY:` hace fallar `clippy` (también en tests, por `--all-targets`). Se añade el comentario que falta en `windows_job.rs:89`.
- **D5 — #118: comprobar el puerto sin escuchar fuera del bucle local (propuesta por defecto, ver P1).** `TcpPortChecker::is_free(port)` hace dos comprobaciones:
  - `TcpListener::bind(("127.0.0.1", port))`, como hoy (escuchar en el bucle local no dispara el Firewall);
  - un `bind` **sin `listen`** a `0.0.0.0:port` con `socket2` (`Socket::new(Domain::IPV4, Type::STREAM, None)`; `SO_REUSEADDR` solo en Unix, como hace `std`, para no dar por ocupado un puerto en TIME_WAIT, #340; en Windows no, porque permitiría compartir un puerto en uso), que detecta a quien ya escucha en el comodín.

  `socket2` 0.6 ya está en `Cargo.lock` como dependencia transitiva: se declara en `[workspace.dependencies]` con `"0.6"` y no se descarga nada nuevo. La prueba final es manual (CA8).
- **D6 — #122: identificador de ejecución.** `Inner` gana `run_id: u64`, que se incrementa en cada `Start` aceptado. `stop()` lee el `run_id` **antes** de esperar el turno de `stop_in_progress`. Si, con el turno ya obtenido, el `run_id` es otro, devuelve `Err(StopError::NotRunning)` sin tocar el estado. `shutdown` no cambia: trata `NotRunning` como «nada que hacer».
- **D7 — #102.1 y #107.2: agrupación sin rama muerta.**
  - `split_group` deduplica por índice. Los shards se ordenan por `(índice, ruta)`. El primero de cada índice se queda en el grupo, y cada repetido sale como **grupo propio** de un fichero, con `missing` = el resto de índices de `1..=total`. Así sigue visible en la biblioteca y se puede borrar, pero no se suma al modelo.
  - `group.rs` expone `pub(crate) fn group_of(reference: &Path, candidates: &[PathBuf]) -> FileGroup`, que construye directamente el grupo de `reference` sin buscarlo en una lista:
    - si no es un shard, `FileGroup { files: [reference], missing: [] }`;
    - si lo es, junta los candidatos con la misma clave (más `reference`) y les aplica `split_group`.

    `group_with_siblings` la usa, y desaparece el `.unwrap_or_else`.
- **D8 — #103.2: deduplicación por ruta canónica.** `scan` construye el conjunto de rutas canónicas (`fs::canonicalize`) de los ficheros de las entradas `Local`. Una entrada `Referenced` cuyo primer fichero tiene la misma ruta canónica que alguno de ese conjunto no se añade. Si `canonicalize` falla (referencia `Missing`), se sigue comparando por `id` como hoy. Los enlaces de la caché de HF se resuelven a su blob, que nunca está entre los ficheros `Local` (`Links::Skip`), así que no hay falsos positivos.
- **D9 — #103.3: split sin el shard 1.** Si `group.missing` contiene el 1:
  - el `id` y el nombre siguen saliendo del primer fichero presente, como hoy;
  - el estado es `Incomplete { missing }` y se conserva el resumen del primer shard presente (P2, sustituye a la propuesta inicial `summary: None`);
  - los ficheros se siguen leyendo para detectar corrupción, y el `reason` de `Invalid` cita el nombre de **cualquier** shard que no sea el 1, incluido el primero presente.

  `summarize` recibe el primer fichero y el resto por separado (#103.1).
- **D10 — Planes cerrados no se reescriben.** #102.3, #103.5 y #108.3 piden alinear el texto del plan 007, que está en `Estado: hecho`. Los planes cerrados son el registro histórico de lo que se aprobó. El comentario de cierre de cada issue deja constancia de la desviación (constructor `load(dir)`, orden `a, B, c` y `LibraryAppState` sin `importing` en T11.2) y enlaza al código vigente.
- **D11 — Orden respecto al plan 044.** T2 y T12 tocan ficheros que el 044 está cambiando. Se hacen al final y después de rebasar sobre un `main` que ya incluya el 044. Si el 044 todavía no se ha integrado cuando llegue T2, se marca como bloqueada hasta entonces y se sigue con las demás.
- **D12 — #104: borrado.**
  - `IndexStore::remove_all(&[PathBuf])` quita varias rutas con **una sola escritura**, y ninguna si no hay cambios. `forget_references` la usa.
  - `delete_local` recibe también el `IndexStore` y, tras borrar, quita del índice las rutas borradas que estuvieran en él (con `remove_all`).
  - `ensure_within` y `remove_files` tratan un fichero que ya no existe (`io::ErrorKind::NotFound`) como ya borrado: no aborta el borrado de los demás ni cuenta en `PartialDelete`.
  - El doc-comment de `ensure_within` documenta la carrera TOCTOU (cambiar una subcarpeta por una *junction* entre la comprobación y el borrado) como limitación aceptada.
  - `MissingShards` se formatea como `falta el shard 2` (uno) o `faltan los shards 2, 3` (varios), con un `Display` propio en lugar de `{0:?}`.
- **D13 — #100.1: prueba de escritura huérfana.** Si `create_new` falla con `AlreadyExists`, `ensure_writable` borra el `.app-llama-write-test` que quedó y lo intenta **una vez** más. Cualquier otro fallo, o un segundo `AlreadyExists`, sigue siendo `InvalidModelsDir("no se puede escribir")`.
- **D14 — #107.1: enlaces en CI.** `link_file` delega en `fn link_or_skip(result: io::Result<()>, in_ci: bool) -> bool`, que hace `panic!` con el error si `in_ci` es cierto y devuelve `false` si no. `link_file` pasa `std::env::var_os("CI").is_some()`. Los runners de GitHub fijan `CI=true`.

## Criterios de aceptación

- **CA1 — Triaje.** Dado el triaje de este plan, cuando el orchestrator ejecuta T1, entonces #208 queda cerrada con un comentario que cita el plan 039. #100, #102, #103, #108 y #112 reciben un comentario que lista los puntos (a) y (c) con su motivo, y siguen abiertas hasta su tarea.
- **CA2 — Cierre total.** Dado el plan terminado, cuando se integra el PR, entonces las 19 issues de la cabecera están cerradas: #208 por T1 y las otras 18 por un `Closes #N` en el commit o en el PR de su tarea.
- **CA3 — Validación del perfil (#112).** Dado un perfil válido, cuando se valida con `batch_size` 65537, `temperature` 2.1 o `top_p` -0.01, entonces `validate` devuelve exactamente `Err(["batch_size"])`, `Err(["temperature"])` o `Err(["top_p"])`. Con `batch_size` 65536, `temperature` 2.0, `ctx_size == context_length` (4096) o una plantilla de 64 caracteres devuelve `Ok(())`.
- **CA4 — `profiles.json` sin perfiles (#113).** Dado un `profiles.json` con `{"schema":1}`, cuando se carga, entonces el almacén está vacío y no se crea `profiles.json.bak`.
- **CA5 — Búfer de logs (#116).** Dado `LogBuffer::new(0, 1)`, cuando se añaden `"abcdef"` y `"b"`, entonces el búfer conserva solo la última línea, con texto `"…"` para la primera y `dropped() == 1` tras la segunda. Ninguna línea guardada supera `max(max_line_bytes, 3)` bytes.
- **CA6 — Binario que desaparece (#119).** Dado un error del sistema `NotFound` al lanzar, cuando se traduce, entonces es `SpawnError::NotFound(ruta)`, y el supervisor lo publica como `ErrorKind::BinaryNotFound`. Cualquier otro error es `SpawnError::Io`.
- **CA7 — `unsafe` documentado (#120).** Dado el workspace, cuando se quita cualquier comentario `// SAFETY:` de `windows_job.rs`, entonces `cargo clippy --workspace --all-targets --locked -- -D warnings` falla en Windows con `undocumented_unsafe_blocks`. Con los comentarios, el gate está en verde.
- **CA8 — Firewall (#118).** Dada la build instalada en una máquina Windows donde la app nunca ha abierto el diálogo del Firewall, cuando se inicia un modelo por primera vez, entonces no aparece «Permitir acceso» de Windows Defender Firewall para `app-llama.exe`. Es una comprobación manual, anotada en el plan. Además, los tests `puerto_ocupado_se_detecta`, `puerto_ocupado_en_todas_las_interfaces_se_detecta` y `puerto_liberado_esta_libre` siguen en verde.
- **CA9 — Parada tardía (#122).** Dado un servidor parándose (parada A) y una segunda parada B esperando su turno, cuando A termina y se llama a `start()` antes de que B continúe, entonces B devuelve `Err(NotRunning)` y el servidor nuevo sigue en `Starting`, con 0 órdenes de `kill`.
- **CA10 — Biblioteca (#102, #103, #107).**
  - Con `m-00001-of-00002.gguf`, `m-00001-of-00002.GGUF` y `m-00002-of-00002.gguf` en la misma carpeta, `group_files` da 2 grupos y ninguno tiene dos ficheros con el mismo índice.
  - Con una referencia a `models/x/../m.gguf` y `models/m.gguf`, `scan` da 1 entrada `Local`.
  - Con solo `m-00002-of-00003.gguf` y `m-00003-of-00003.gguf`, la entrada es `Incomplete { missing: [1] }` con el resumen del shard 2 (P2).
- **CA11 — Borrado (#104).**
  - Dado `models/m.gguf` que también está en `library.json`, cuando se borra, entonces el fichero desaparece y `library.json` queda sin la ruta.
  - Dado un shard que ya no existe, cuando se borra el modelo, entonces los demás shards se borran y el resultado es `Ok(())`.
  - Dados 3 shards en `models/org/repo`, cuando se borra el modelo, entonces no queda ningún shard, ni `org/repo` ni `org`, y `models` sigue existiendo.
- **CA12 — Prueba de escritura huérfana (#100).** Dada una carpeta con un `.app-llama-write-test` olvidado, cuando se elige como directorio de modelos, entonces `set_models_dir` devuelve `Ok(())` y el fichero de prueba ya no existe.
- **CA13 — Comandos Tauri (#44, #90, #108).**
  - `json_search_item_without_hint` compara el JSON completo con `assert_eq!`.
  - `TauriEventSink` emite `downloads://state` y `downloads://progress` con su payload exacto en un `mock_app`.
  - Solo hay una constante `USER_AGENT` en `src-tauri`.
  - `library_models_dir` corre en `run_blocking`.
- **CA14 — Tabla GGML (#99).** Dada la tabla de `ggml_type_layout`, cuando se cambia cualquiera de los 36 `known(...)`, entonces `tabla_ggml_con_literales` falla.
- **CA15 — Gate.** En cada tarea, `node scripts/quality-gate.mjs` está en verde.

## Tareas

### T1 — Cierre de lo obsoleto y comentarios del triaje (orchestrator)
- **Ficheros/módulos:** ninguno (solo `gh`).
- **Depende de:** —
- **Cubre:** CA1
- **Subtareas:**
  - [x] T1.1 Cerrar #208 con un comentario: «`serialize_shortest_f32` se eliminó en el plan 039 (T4.3) junto con `RunningServerDto`; no queda código al que aplicar el cambio».
  - [x] T1.2 Comentar los puntos (a) y (c), sin cerrar la issue: #112.4 (`hints_from_summary`, con los dos tests que lo fijan) y #112.2 (lo sustituye el plan 044, T1.3), #100.2 (`Mutex` en `LibraryAppState` y `apply_models_dir`), #102.2 (`normalize_reference` en `import_reference`) y #102.3, #103.5 y #108.3 (D10, con la desviación concreta de cada uno).
- **Tests unitarios:** ninguno (no hay código). Se comprueba con `gh issue view 208 --json state` → `CLOSED`.

### T2 — GGUF: tabla GGML completa y builder sin duplicar (#99)
> **Bloqueada (D11)** hasta que el plan 044 esté integrado en `main` y la rama se rebase. Se hace junto a T12, al final.
- **Ficheros/módulos:** `crates/core/src/gguf/ggml_type.rs`, `crates/core/src/gguf/summary.rs` (solo tests).
- **Depende de:** integración del plan 044 en `main` (D11: su T3 toca `summary.rs`).
- **Cubre:** CA14
- **Subtareas:**
  - [ ] T2.1 `tabla_ggml_con_literales` comprueba con literales los 36 ids `Known` (0–3, 6–30, 34, 35 y 39–43), con el tamaño de bloque y de tipo escritos como números, sin la constante `QK_K`.
  - [ ] T2.2 `relleno_mas_datos_desbordado_es_corrupt` construye el builder una sola vez, con una función local `overflowing_builder()` que se llama dos veces.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `tabla_ggml_con_literales` (ampliado) | los 36 ids `Known` | cada uno igual a su `known(bloque, tipo)` literal; p. ej. `10 → known(256, 84)`, `42 → known(64, 18)` |
  | `relleno_mas_datos_desbordado_es_corrupt` (refactor) | `overflowing_builder()` | posición tras los infos `% 32 != 0` y `summary_of` da `Corrupt`, como hoy |

  Comprobación de mutación (reviewer): cambiar `10 => known(QK_K, 84)` por `85` hace fallar `tabla_ggml_con_literales`.

### T3 — Ajustes: prueba de escritura huérfana (#100)
- **Ficheros/módulos:** `crates/core/src/config/settings.rs`.
- **Depende de:** —
- **Cubre:** CA12
- **Subtareas:**
  - [x] T3.1 `ensure_writable` según D13 (borra la prueba huérfana y reintenta una vez solo con `AlreadyExists`).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `prueba_de_escritura_huerfana_no_bloquea_la_carpeta` | carpeta con `.app-llama-write-test` ya creado | `set_models_dir` → `Ok(())`; `.app-llama-write-test` no existe; `models_dir()` es la carpeta |
  | `prueba_de_escritura_que_es_carpeta_no_se_puede_escribir` | `.app-llama-write-test` es un **directorio** (no se puede borrar con `remove_file`) | `Err(InvalidModelsDir("no se puede escribir"))`; el directorio sigue existiendo |
  | tests existentes de `settings.rs` | — | en verde, sin cambios |

### T4 — Servidor: máquina de estados y búfer de logs (#115, #116)
- **Ficheros/módulos:** `crates/core/src/server/state.rs`, `crates/core/src/server/logs.rs`.
- **Depende de:** —
- **Cubre:** CA5
- **Subtareas:**
  - [x] T4.1 `cargando_proceso_termina` compara el mensaje entero.
  - [x] T4.2 Doc de `transition`:
    - `Start` se admite desde `Stopped` y `Error`;
    - `Fail` solo desde `Stopped`, `Starting` y `Ready`;
    - `ProcessExited` durante `Stopping` deja el estado igual;
    - en `Error` se rechazan `Fail`, `StopRequested` y `ProcessExited`.
  - [x] T4.3 `LogBuffer::new` según D1, con doc-comment.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `cargando_proceso_termina` (corregido) | `Starting` + `ProcessExited { code: Some(1), tail: ["a","b"] }` | mensaje `== "llama-server terminó con el código 1\na\nb"` |
  | `error_rechaza_fail_parada_y_salida` | `Error{..}` con `Fail`, `StopRequested` y `ProcessExited` | los tres `Err(InvalidTransition)` |
  | `parando_rechaza_fail` | `Stopping` + `Fail` | `Err(InvalidTransition)` |
  | `capacidad_cero_guarda_la_ultima` | `new(0, 100)`; push `"a"` y `"b"` | tras `"a"`: `snapshot == ["a"]`, `dropped 0`; tras `"b"`: `["b"]`, `dropped 1` |
  | `maximo_menor_que_la_elipsis_se_eleva` | `new(10, 1)`; push `"abcdef"` | texto `"…"` (3 bytes); `"ab"` → `"ab"` sin truncar |
  | `maximo_de_tres_bytes` | `new(10, 3)`; push `"abcd"` | `"…"` |

### T5 — Servidor: proceso, canal de salida y `unsafe` documentado (#119, #120)
- **Ficheros/módulos:** `crates/core/src/server/process.rs`, `crates/core/src/server/windows_job.rs`, `Cargo.toml` (workspace), `crates/core/Cargo.toml`, `src-tauri/Cargo.toml`.
- **Depende de:** —
- **Cubre:** CA6, CA7
- **Subtareas:**
  - [x] T5.1 `spawn_error` (D2) y su uso en `TokioSpawner::spawn`.
  - [x] T5.2 `output_channel` (D3). `TokioProcess::new` la usa con `child.stdout.take()` y `child.stderr.take()`.
  - [x] T5.3 Doc del contrato de `take_output` (D3).
  - [x] T5.4 `// SAFETY:` en `windows_job.rs:89` y lint `undocumented_unsafe_blocks` (D4). Si el lint marca otros bloques del workspace, se documentan en esta tarea. Hoy no hay más `unsafe` que los de `windows_job.rs`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `error_not_found_del_spawn_es_not_found` | `spawn_error(Path::new("srv"), io::Error::from(ErrorKind::NotFound))` | `SpawnError::NotFound("srv")` |
  | `otro_error_del_spawn_es_io` | `ErrorKind::PermissionDenied` | `SpawnError::Io(_)` con ese `kind` |
  | `nota_de_arranque_sale_la_primera` | `output_channel(Some("nota"), Some(b"x\n"), Some(b"e\n"))` | el primer elemento recibido es `(Stderr, "nota")`; después llegan `(Stdout,"x")` y `(Stderr,"e")`, y el canal se cierra |
  | `sin_nota_solo_salida_del_proceso` | `output_channel(None, Some(b"x\n"), None::<&[u8]>)` | `[(Stdout, "x")]` y fin |
  | `sin_flujos_el_canal_se_cierra` | `output_channel(Some("n"), None, None)` | `[(Stderr, "n")]` y fin |
  | `job_se_crea_con_kill_on_close` (sin cambios) | — | en verde, ahora con `// SAFETY:` |

  Comprobación de mutación (reviewer, en Windows): quitar el `// SAFETY:` de la línea 89 hace fallar `cargo clippy ... -D warnings`.

### T6 — Servidor: comprobación de puerto sin escuchar en todas las interfaces (#118)
- **Ficheros/módulos:** `crates/core/src/server/port.rs`, `Cargo.toml` (workspace: `socket2 = "0.6"`), `crates/core/Cargo.toml`, `Cargo.lock` (solo la nueva arista directa).
- **Depende de:** P1 (si se elige «solo comprobación manual», la tarea se reduce a T6.3).
- **Cubre:** CA8
- **Subtareas:**
  - [x] T6.1 `fn bound_without_listening(address: Ipv4Addr, port: u16) -> io::Result<Socket>` con `socket2` (D5).
  - [x] T6.2 `TcpPortChecker::is_free` = `TcpListener::bind(127.0.0.1:port).is_ok() && bound_without_listening(0.0.0.0, port).is_ok()`. Se actualiza el comentario de `PROBED_ADDRESSES` (o se sustituye la constante).
  - [x] T6.3 Comprobación manual de CA8 en la build instalada de Windows. El resultado (fecha, versión y si apareció el diálogo) se anota en esta tarea.
    - Resultado: el usuario la da por correcta el 2026-12-27. No indicó la versión probada.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `puerto_ocupado_se_detecta` (sin cambios) | listener en `127.0.0.1:0` | `is_free == false` |
  | `puerto_ocupado_en_todas_las_interfaces_se_detecta` (sin cambios) | listener en `0.0.0.0:0` | `is_free == false` |
  | `puerto_liberado_esta_libre` (sin cambios) | listener soltado | `is_free == true` |
  | `reserva_sin_escuchar_no_acepta_conexiones` | `bound_without_listening(0.0.0.0, p)` vivo; `TcpStream::connect(127.0.0.1:p)` | `connect` falla (no hay nadie escuchando) |
  | `reserva_sin_escuchar_choca_con_un_oyente` | listener en `0.0.0.0:p`; `bound_without_listening(0.0.0.0, p)` | `Err` con `kind == AddrInUse` |

  Todos usan solo el bucle local (sin red externa), como los tests actuales de `port.rs`.

### T7 — Servidor: parada tardía que no corta un arranque nuevo (#122)
- **Ficheros/módulos:** `crates/core/src/server/supervisor.rs`.
- **Depende de:** —
- **Cubre:** CA9
- **Subtareas:**
  - [x] T7.1 `run_id` en `Inner` y comprobación en `stop()` (D6).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `parada_en_espera_no_para_un_arranque_posterior` | `FakeSpawner` con dos `FakeProcess`, el primero `ignoring_kill`. Se lanza la parada A, que queda esperando la salida, y la parada B, que queda esperando el turno. El primer proceso sale (`control.exit`). Se llama a `start()` antes de que B continúe y después se deja correr B. Todo con los dobles de `test_support` y el `settle()` de los tests, sin reloj real | B → `Err(StopError::NotRunning)`; `state()` del segundo arranque es `Starting { port }`; el segundo `FakeProcess` tiene `killed() == false` |
  | `shutdown_espera_a_la_parada_en_curso` (sin cambios) | — | en verde |
  | `parar_sin_servidor` (sin cambios) | — | `Err(NotRunning)` |

### T8 — Biblioteca: agrupación sin duplicados ni ramas muertas (#102, #107)
- **Ficheros/módulos:** `crates/core/src/library/group.rs`, `crates/core/src/library/scan.rs`, `crates/core/src/library/test_support.rs`.
- **Depende de:** —
- **Cubre:** CA10 (primer punto)
- **Subtareas:**
  - [x] T8.1 `split_group` deduplica por índice y crea `group_of` (D7).
  - [x] T8.2 `group_with_siblings` usa `group_of`, sin `.unwrap_or_else` (#107.2).
  - [x] T8.3 `summarize(first: &Path, rest: &[PathBuf])`. `build_entry` hace el `split_first` y desaparece `ok_or("grupo sin ficheros")` (#103.1).
  - [x] T8.4 Quitar `use crate::library::entry::{ModelStatus, Origin};` de los tests de `scan.rs` (#103.4).
  - [x] T8.5 `link_or_skip` (D14) en `test_support.rs`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `shard_repetido_sale_como_grupo_propio` | `d/m-00001-of-00002.gguf`, `d/m-00001-of-00002.GGUF`, `d/m-00002-of-00002.gguf` | `[{files:[…-00001-of-00002.GGUF, …-00002-of-00002.gguf], missing:[]}, {files:[…-00001-of-00002.gguf], missing:[2]}]` |
  | `grupo_de_un_fichero_suelto` | `group_of("d/m.gguf", ["d/m.gguf","d/otro.gguf"])` | `{files:["d/m.gguf"], missing:[]}` |
  | `grupo_de_un_shard_con_sus_hermanos` | `group_of("d/m-00002-of-00002.gguf", ["d/m-00001-of-00002.gguf","d/a.gguf"])` | `{files:[…00001…, …00002…], missing:[]}` |
  | `grupo_de_un_shard_no_listado` | `group_of("d/m-00002-of-00003.gguf", [])` | `{files:[…00002…], missing:[1,3]}` |
  | `fallo_de_enlace_fuera_de_ci_se_omite` | `link_or_skip(Err(io::Error::other("1314")), false)` | `false` |
  | `fallo_de_enlace_en_ci_hace_panic` (`#[should_panic]`) | `link_or_skip(Err(..), true)` | pánico |
  | `enlace_creado` | `link_or_skip(Ok(()), true)` | `true` |
  | tests existentes de `group.rs` y `scan.rs` | — | en verde (`shard_sin_hermanos_visibles_sale_incompleto` incluido) |

### T9 — Biblioteca: deduplicación canónica y split sin shard 1 (#103)
- **Ficheros/módulos:** `crates/core/src/library/scan.rs`.
- **Depende de:** T8
- **Cubre:** CA10 (puntos segundo y tercero)
- **Subtareas:**
  - [x] T9.1 Deduplicación Local/Referenced por ruta canónica (D8).
  - [x] T9.2 Split sin shard 1: resumen del primer shard presente (P2) y `reason` con el nombre del shard (D9).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `referencia_escrita_con_dotdot_sale_como_local` | `models/m.gguf`, carpeta `models/x`, índice con `models/x/../m.gguf` | 1 entrada, `origin Local`, `id` = `models/m.gguf` |
  | `referencia_con_otras_mayusculas_sale_como_local` (`#[cfg(windows)]`) | `models/m.gguf`, índice con la misma ruta en mayúsculas | 1 entrada `Local` |
  | `referencia_desaparecida` (sin cambios) | ruta inexistente | sigue saliendo como `Missing` |
  | `split_sin_primer_shard_resume_el_primero_presente` | `m-00002-of-00003.gguf` y `m-00003-of-00003.gguf` válidos | `Incomplete { missing: [1] }`, resumen del shard 2 con los parámetros sumados, `shards 2` |
  | `split_sin_primer_shard_corrupto_cita_el_nombre` | `m-00002-of-00003.gguf` truncado y `m-00003…` válido | `Invalid { reason }` con `reason` que contiene `"m-00002-of-00003.gguf"` |
  | `primer_shard_corrupto_no_cita_el_nombre` (sin cambios) | shard 1 truncado | `reason` sin `"m-0000"` |

### T10 — Biblioteca: borrado coherente con el índice (#104)
- **Ficheros/módulos:** `crates/core/src/library/delete.rs`, `crates/core/src/library/index.rs`, `crates/core/src/library/error.rs`.
- **Depende de:** —
- **Cubre:** CA11
- **Subtareas:**
  - [x] T10.1 `IndexStore::remove_all` y su uso en `forget_references` (D12).
  - [x] T10.2 `delete_local` quita del índice las rutas borradas, también si el índice las guarda escritas de otra forma (`..`, otras mayúsculas en Windows): se comparan por ruta canónica, calculada antes de borrar (hallazgo de la revisión de T9).
  - [x] T10.3 `NotFound` como ya borrado en `ensure_within` y `remove_files`.
  - [x] T10.4 Doc TOCTOU en `ensure_within`.
  - [x] T10.5 `Display` de `MissingShards`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `quitar_varias_referencias_de_una_vez` | índice `[p, q, r]`; `remove_all([p, q])` | `[r]` en memoria y al recargar |
  | `remove_all_sin_cambios_no_escribe` | índice `[p]`; `library.json.tmp` creado como **directorio** (fuerza el fallo de cualquier escritura); `remove_all([otro])` | `Ok(())` |
  | `remove_all_con_fallo_no_cambia_la_memoria` | ídem, `remove_all([p])` | `Err`; `index().references == [p]` |
  | `borrar_local_que_estaba_referenciado_lo_quita_del_indice` | `models/m.gguf` con `store.add(models/m.gguf)` | borrado `Ok`; fichero inexistente; índice recargado vacío |
  | `borrar_local_quita_su_referencia_escrita_de_otra_forma` | `models/m.gguf`, carpeta `models/x`, índice con `models/x/../m.gguf` | borrado `Ok`; índice recargado vacío |
  | `shard_desaparecido_no_impide_borrar_los_demas` | `delete_local([models/a.gguf (existe), models/b.gguf (no existe)], models, store)` | `Ok(())`; `a.gguf` borrado |
  | `borra_split_en_org_repo_y_poda_carpetas` | 3 shards en `models/org/repo` | `Ok`; ningún shard; ni `org/repo` ni `org`; `models` existe |
  | `fuera_de_models_dir_se_rechaza_con_un_dotdot` (sin cambios) | — | `OutsideModelsDir` |
  | `mensaje_de_un_shard_que_falta` | `MissingShards(vec![2])` | `"falta el shard 2"` |
  | `mensaje_de_varios_shards_que_faltan` | `MissingShards(vec![2, 3])` | `"faltan los shards 2, 3"` |

### T11 — Comandos Tauri: biblioteca, HF y descargas (#44, #90, #108)
- **Ficheros/módulos:** `src-tauri/src/commands/library.rs`, `src-tauri/src/commands/hf.rs`, `src-tauri/src/commands/downloads.rs`.
- **Depende de:** —
- **Cubre:** CA13
- **Subtareas:**
  - [x] T11.1 `library_models_dir` con `run_blocking` (#108.1).
  - [x] T11.2 `list_entries` clona el `LibraryIndex` con el cerrojo tomado, lo suelta y después escanea (#108.2).
  - [x] T11.3 `USER_AGENT` como `pub(super) const` en `commands/hf.rs`, junto a `HF_BASE_URL`, y `downloads.rs` lo importa (#90.1).
  - [x] T11.4 Quitar de los tests de `downloads.rs` los imports que ya llegan con `use super::*` (`DownloadId`, `DownloadProgress`, `DownloadSnapshot`, `FailureKind` y `DownloadRequest`) (#90.2).
  - [x] T11.5 `json_search_item_without_hint` con `assert_eq!` sobre el JSON completo (#44).
  - [x] T11.6 Test de `TauriEventSink` (#90.3).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `json_search_item_without_hint` (reescrito) | `SearchItem { model: llama_summary() sin gguf, hint: None }` | `assert_eq!(value, json!({ "model": { …todos los campos de llama_summary…, "gguf": null }, "hint": null }))` |
  | `el_sink_de_descargas_emite_estado_y_progreso` | `mock_app`, oyentes de `downloads://state` y `downloads://progress`; `sink.state(&snapshot)` y `sink.progress(&progress)` | dos eventos, en ese orden, con el payload igual a `serde_json::to_string` de cada valor |
  | tests existentes de `commands/library.rs`, `hf.rs` y `downloads.rs` | — | en verde |

  T11.1 y T11.2 son refactors equivalentes, sin cambio observable de forma determinista. Los cubren los tests existentes y el reviewer los comprueba leyendo el diff.

### T12 — Perfil y argumentos: límites, `FieldError` y tests (#112, #113, #114)
- **Ficheros/módulos:** `crates/core/src/config/profile.rs`, `crates/core/src/config/profiles.rs` (tests), `crates/core/src/server/args.rs` (tests).
- **Depende de:** integración del plan 044 en `main` y rebase de la rama (D11).
- **Cubre:** CA3, CA4
- **Subtareas:**
  - [ ] T12.1 Tests de límites de `validate` (#112.1).
  - [ ] T12.2 Comprobar que no queda `check_unit_range`. Si queda (044 sin integrar o con otro diseño), renombrarla a `check_float_range` (#112.2).
  - [ ] T12.3 Quitar `Deserialize` del derive de `FieldError` (#112.3).
  - [ ] T12.4 Test de `ProfilesFile` sin `profiles` (#113).
  - [ ] T12.5 El módulo de tests de `args.rs` importa solo lo que no llega con `use super::*`: `ModelHints`, `default_profile` y `PathBuf` (más lo que añada el 044 y no esté en `super`) (#114).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `valida_batch_sobre_el_maximo` | `batch_size` 65537 / 65536 | `Err(["batch_size"])` / `Ok(())` |
  | `valida_temperatura_sobre_el_maximo` | `temperature` 2.1 / 2.0 | `Err(["temperature"])` / `Ok(())` |
  | `valida_top_p_negativo` | `top_p` -0.01 | `Err(["top_p"])` |
  | `valida_ctx_igual_al_del_modelo` | `ctx_size` 4096, `context_length` `Some(4096)` | `Ok(())` |
  | `valida_plantilla_de_64_caracteres` | `chat_template` `"a".repeat(64)` | `Ok(())` |
  | `json_field_error_para_la_ui` (sin cambios) | — | sigue serializando `{"field":…,"reason":…}` |
  | `fichero_sin_perfiles_es_almacen_vacio` | `profiles.json` = `{"schema":1}` | `get("a") == None`; `profiles.json.bak` no existe |

## Fuera de alcance

- Cualquier issue que no esté en la lista de la cabecera, aunque toque los mismos ficheros.
- Editar los planes cerrados (007 y 008) para alinear su texto (D10).
- Cambiar `pump_lines` para que siga leyendo con el receptor soltado: el supervisor ya lo conserva (D3).
- Normalizar Unicode (NFC/NFD) en la deduplicación de rutas de la biblioteca.
- `IPv6` en la comprobación de puerto: `llama-server` escucha solo en `127.0.0.1` (`args.rs`).
- Cambios en `config/json_file.rs` (plan 045) y en el perfil del proveedor (plan 044).

## Riesgos

| Riesgo | Mitigación |
|---|---|
| T2 y T12 chocan con el plan 044 (`summary.rs`, `profile.rs`, `profiles.rs` y `args.rs`). | D11: se hacen al final, tras integrar el 044 y rebasar. Si llegan antes, se bloquean y se sigue con las demás. |
| El `bind` sin `listen` también dispara el diálogo del Firewall, o no detecta a un oyente en el comodín en macOS. | `reserva_sin_escuchar_choca_con_un_oyente` lo prueba en la CI de Windows; la CI de PR no ejecuta macOS, y la parte de Unix se comprueba a mano en Linux (WSL). CA8 es manual. Si el diálogo sigue apareciendo, se anota en T6.3 y se abre una issue con el resultado en lugar de alargar el plan. |
| `reserva_sin_escuchar_no_acepta_conexiones` tarda en Windows (un `connect` rechazado en el bucle local tarda ~1–2 s por los reintentos de SYN). | Es un solo test. Ya hay precedente de tests de rechazo de conexión más largos (plan 037, #70). |
| `link_or_skip` con `CI` hace fallar la CI de Windows si el runner no puede crear enlaces simbólicos. | Es justo lo que pide #107: que no pase en silencio. Los runners de GitHub se ejecutan con privilegios de administrador. Si fallara, se ve en la CI del PR y se decide con el usuario (no se silencia). |
| El lint `undocumented_unsafe_blocks` marca código que no es de este plan. | Hoy solo hay `unsafe` en `windows_job.rs`, y todo lo demás ya lleva `// SAFETY:`. T5.4 documenta lo que aparezca. |
| La deduplicación canónica oculta una referencia legítima. | Solo se oculta si la ruta canónica coincide con un fichero `Local`, es decir, si es el mismo fichero. Las referencias a la caché de HF se resuelven a su blob, que nunca es `Local`. |
| ~~`summary: None` en un split sin shard 1 cambia lo que muestra la Biblioteca para ese caso.~~ | Ya no aplica: P2 conserva el resumen. |
| El `run_id` de T7 cambia el resultado de una parada que hoy «funciona por casualidad». | Solo cambia el caso de la carrera. Los tests `parar_*` y `shutdown_*` existentes deben seguir en verde. |

## Preguntas abiertas

Resueltas por el usuario el 2026-12-17, al aprobar el plan:

- ~~**P1 — #118, Firewall.**~~ → se implementa ya el `bind` sin `listen` con `socket2` (D5) y después se comprueba a mano.
- ~~**P2 — #103.3, split sin shard 1.**~~ → **se conserva el resumen del primer shard presente** y solo se cita su nombre en los errores. **Esto sustituye a la propuesta `summary: None` de D9**: el developer de T9 aplica esta alternativa y ajusta los tests de D9 en consecuencia (el reviewer lo comprueba).
- ~~**P3 — Planes cerrados (D10).**~~ → #102.3, #103.5 y #108.3 se cierran con un comentario; el plan 007 no se edita.
- ~~**P4 — Formato de `MissingShards` (D12).**~~ → vale `falta el shard 2` / `faltan los shards 2, 3`.
