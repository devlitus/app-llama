# 037 — Menores de descargas: rutas, filtro de modelos, runner, progreso, HTTP y persistencia

- **Tipo:** chore
- **Estado:** en curso
- **Rama:** chore/037-menores-descargas
- **Fase del roadmap:** posterior al MVP ([docs/MVP.md](../MVP.md), funcionalidades A–E completas). Resuelve los hallazgos `minor` del dominio de descargas que dejaron las revisiones de los planes 006 y 007: #61, #62, #64, #66, #68, #69, #70, #71, #74, #77, #78, #80, #81, #83, #84, #86, #88 y #101.

## Objetivo

Que una descarga no falle tarde ni deje la cola atascada por casos raros: nombres que Windows no admite, ficheros que no son modelos de texto, un pánico en la ejecución, un `downloads.json` alterado o un servidor que responde `408`. De paso se corrigen el progreso (velocidad que mezcla red y hash, eventos duplicados) y los tests y comentarios que la revisión marcó como débiles. Al terminar, las 18 issues quedan cerradas.

## Contexto

### Issues revisadas

Comprobadas contra `main` (commit `f178bcd`). **Las 18 siguen abiertas en el código**: ningún plan posterior al 006/007 las resolvió. No hay ninguna de categoría (a) «ya resuelta». Todas son (b) «se corrige en este plan»; algunos puntos sueltos se descartan (c) con su motivo, y la issue se cierra igual.

| Issue | Estado en `main` | Clasificación | Tarea |
|---|---|---|---|
| #61 | `model.rs` solo prueba 6 transiciones; faltan, entre otras, `Paused→Queued`, `Downloading→Queued`, `Queued→Paused`, `Verifying→Cancelled` y `Downloading→Failed`. | (b) | T1 |
| #62 | `is_safe_component` (`paths.rs:23`) solo rechaza `""`, `.`, `..` y `:`. Acepta `CON.gguf`, `x.gguf.`, `Q8_0 /m.gguf`, tabuladores, etc. | (b) | T2 |
| #64 | `split_part` (`split.rs:26`) solo exige `.gguf`; `is_model_file_name` (`hf/files.rs:102`) es privada y `validate_parts` acepta `mmproj-*`, `*imatrix*` y `mtp*`. | (b) | T3 |
| #66 | `Throttle::force` devuelve siempre `true`; una muestra por bloque; `finish_at` emite aunque el último evento ya fuera el final. | (b); punto 4 (c) | T9, T10 |
| #68 | `classify` (`http.rs:73`): `408` cae en `Fail(Network)`; `401` de CDN sin test; `strip_prefix("bytes ")` distingue mayúsculas; 400/410 sin documentar. | (b); punto 3 se documenta | T11 |
| #69 | Precondición ausente en `error_reqwest_no_filtra_url_firmada`; rama `is_builder()` sin test; `HttpFetcher::new` no avisa del timeout total; texto de T5/T6.2 del plan 006 desalineado. | (b) | T12, T17 |
| #70 | Los tres tests de `retry.rs` no fijan las esperas. Valores reales comprobados leyendo `Attempts::record` y `delay_after`: `[1]`, `[1]`, `[1, 2, 4, 8, 1, 2, 4, 8]`. | (b); nota de duración (c) | T12 |
| #71 | `finalize_unit` (`verify.rs:136`) dice «En Windows `rename` sobreescribiría» y no documenta la carrera `try_exists`/`rename`. | (b) | T13 |
| #74 | `required_bytes(files, part_lens)` alinea por índice; la rama `unwrap_or(path)` de `Fs4DiskSpace` no tiene test. | (b) | T13 |
| #77 | `redireccion_no_filtra_token` solo cambia de puerto; sin tests de normalización de host/puerto. | (b) | T1 |
| #78 | `load` no ajusta `next_id`; `no_persiste_token_ni_url_cdn` es tautológico; `save` sin `sync_all`; fallo de `.bak` silencioso; `carga_normaliza_activos_a_paused` solo mira estados; dos bloques `impl JsonQueueStore`. | (b) | T14, T15 |
| #80 | `dest_key` sin nota NFC/NFD; `reject_repeated_destinations` sin test; `resolve_url` no rechaza `.`, `..` ni controles; `UnitRequest` con campos `pub`; `tokio::sync::Mutex` durante `save`. | (b); punto 1 se documenta; punto 5 (c) | T2, T4, T5 |
| #81 | `dest_key_sigma_final` y `dest_key_normaliza` sin claves literales; Riesgos del plan 006 con el ejemplo falso `ſ`/`s`. | (b) | T5, T17 |
| #83 | Un pánico en `execute` deja `active` ocupado; `|| **candidate` redundante (`runner.rs:308`); `.part` huérfano junto a una `Preexisting`; `unit()` usa `unit_mut`. | (b); puntos 2 y 6 (c) | T5, T6, T7 |
| #84 | Las muestras de velocidad no se vacían al cambiar de fase; no hay test unitario del limitador único. | (b) | T8, T10 |
| #86 | `doomed_paths` (`cleanup.rs:55`) borra lo que diga `downloads.json` sin revalidar; pausar una `Queued` recién lanzada emite `Queued→Downloading→Paused`. | (b) | T6, T16 |
| #88 | `quitar_cancelada_conserva_unidad_si_falla_borrado` no comprueba que el directorio bloqueante sigue en disco. | (b) | T16 |
| #101 | `ManagerDeps::models_dir` (`manager.rs:40`) sin comentario. | (b) | T5 |

### Puntos que se descartan (c) y cómo se cierran

El orchestrator copia el motivo en un comentario de la issue al cerrarla.

- **#66.4** (la velocidad mantiene la tasa anterior hasta 5 s tras un parón): la propia issue dice «sin efecto hoy; solo nota». `velocidad_cae_a_cero_tras_un_parón_largo` ya fija la caída a 0.
- **#70, nota de duración** (`conexion_rechazada_es_transitoria` y `fallo_red_agotado_no_filtra_url_firmada` tardan unos 10,6 s en Windows): la issue dice «no es defecto». Es el tiempo de rechazo de conexión del sistema, no hay esperas reales (`FakeSleeper`).
- **#80.1** (normalizar NFC/NFD en `dest_key`): limitación ya aceptada en el plan 006 para no añadir dependencias (`unicode-normalization`). Los nombres de ficheros de HF son ASCII. Se documenta en el comentario de `dest_key` (T5).
- **#80.5** (`std::sync::Mutex` en lugar de `tokio::sync::Mutex` para la cola): no hay defecto observable. Con los dos cerrojos, la E/S síncrona de `save` ocupa igual el hilo del runtime. El cambio tocaría todas las llamadas `queue.lock().await` (gestor, órdenes, limpieza, banco de pruebas y unos 15 tests) sin beneficio medible. Ver Preguntas abiertas.
- **#83.2** (`Harness::finished` usa `Instant::now()`): el reloj real solo pone un tope de seguridad (`WAIT_LIMIT`, 30 s) que se agota únicamente si el test ya ha fallado. El resultado de ningún test depende del reloj, así que R3 se cumple. Cambiar el tope por un número de vueltas haría el test dependiente de la velocidad de la máquina (el hash y la E/S corren en hilos de bloqueo). Ver Preguntas abiertas.
- **#83.6** (una parte descargada pero no persistida como `Verified` se vuelve a pedir con `Range` y se vuelve a hashear): la propia issue lo marca como «coste aceptado (solo nota)».
- **#68.3** (400/410 se muestran como «error de red»): se **documenta** en `classify` en lugar de añadir `FailureKind::UnexpectedStatus(u16)`. Una variante nueva obliga a cambiar `ui/src/lib/downloads/types.ts`, `format.ts` y sus tests, y queda fuera de un plan de menores del core. La issue admite las dos salidas.

### Decisiones del plan

- **D1 — #62: componentes que Windows no admite.** `is_safe_component` rechaza además, en todas las plataformas (R3: mismo resultado en Windows y macOS):
  1. Componentes que terminan en `.` o en espacio.
  2. Caracteres de control ASCII (`U+0000`–`U+001F` y `U+007F`) y los caracteres que Windows prohíbe en nombres: `<`, `>`, `"`, `|`, `?`, `*` (`:` ya se rechazaba; `\` y `/` ya se trataban aparte).
  3. Nombres reservados de Windows, con o sin extensión y sin distinguir mayúsculas: `CON`, `PRN`, `AUX`, `NUL`, `COM0`–`COM9`, `LPT0`–`LPT9`, `COM¹`, `COM²`, `COM³`, `LPT¹`, `LPT²`, `LPT³`. Se compara la parte anterior al primer `.`, sin los espacios finales: `CON.gguf`, `con.tar.gz` y `aux .gguf` son reservados; `CONSOLE.gguf`, `COM10.gguf` y `xcon.gguf` no.
  El error sigue siendo `DownloadError::UnsafePath`. `dest_key` conserva su recorte de puntos y espacios finales como defensa para los destinos ya persistidos.
- **D2 — #64: un único filtro de exclusión.** `hf/files.rs` expone `pub(crate) fn is_model_path(path: &str) -> bool` (= `is_model_file_name(base_name(path))`). `group_gguf_files` y `split_part` la usan. En `split_part`, primero se comprueba la extensión (mensaje actual `"el fichero no es un .gguf"`) y después la exclusión, con `DownloadError::InvalidRequest("el fichero no es un modelo de texto")`. No se añade soporte de mmproj (feature #60).
- **D3 — #80.4: `UnitRequest` solo se construye validada.** Los campos de `UnitRequest` pasan a privados, con accesores `repo()`, `revision()` y `parts()`. Se añade `UnitRequest::new(repo: RepoId, revision: String, parts: Vec<PartRequest>) -> Result<Self, DownloadError>`, que valida la revisión (`is_valid_revision`) y cada parte (tamaño > 0, `sha256` válido), con los mismos mensajes que hoy. `TryFrom<DownloadRequest>` parsea el repositorio y delega en `new`. `PartRequest` conserva sus campos públicos (la validación vive en `new`), y `TryFrom<GgufPart> for PartRequest` pasa a `From` (conversión sin validar). Así `enqueue` no puede recibir una petición sin validar.
- **D4 — #80.3: `resolve_url` no descarta segmentos en silencio.** `resolve_url` pasa a devolver `Option<Url>`: `None` si la revisión no cumple `is_valid_revision` o si algún segmento de `path` (partido por `/`) es `""`, `.` o `..`, o contiene un carácter de control ASCII. `build_files` calcula primero `dest` con `safe_join` (que ya rechaza todo eso por D1) y después la URL; un `None` se traduce a `DownloadError::UnsafePath`. Con D1 y D3 ese `None` no se alcanza desde `enqueue`: es una defensa y se prueba sobre `resolve_url` directamente.
- **D5 — #83.1: un pánico no bloquea la cola.** `run_unit` envuelve `execute` en `AssertUnwindSafe(...).catch_unwind()` (`futures_util::FutureExt`, ya es dependencia). Si hay pánico, la unidad pasa a `Failed(FailureKind::Io { message: INTERNAL_ERROR })` (`"error interno inesperado de la descarga"`, la constante que ya existe) y se llama a `finish_run` igual que en los otros casos.
- **D6 — #86.2: no se emite `Downloading` si la orden ya llegó.** `DownloadManager` añade `pub(super) async fn start_downloading(&self, id, cancel: &CancellationToken) -> Result<(), DownloadError>`, que con el cerrojo de la cola tomado devuelve `Err(DownloadError::Cancelled)` si el token ya está cancelado, sin tocar el estado, y si no hace `transition_locked(Downloading)`. `stop_run` cancela el token bajo ese mismo cerrojo, así que la comprobación es atómica. `execute` la usa en lugar de `transition(id, Downloading)`.
- **D7 — #83.4: el `.part` de una candidata verificada se borra.** En `verify_candidates`, cuando una candidata verifica bien y pasa a `Preexisting`, se borra su `.part` con `remove_if_exists` (un fallo se propaga y la unidad falla con `Io`). Si la candidata no coincide (`DestinationExists`), no se toca nada.
- **D8 — #84 y #66.3: emisor de progreso con fase.** `ProgressEmitter` sale de `runner.rs` a `download/progress_emitter.rs` y recibe `sink` y `clock` en lugar de `&DownloadManager`, para poder probarlo solo (T8). Después (T10):
  - Guarda la fase del último registro. Cada método que registra o emite (`downloaded`, `rewind` y `finish_download` en `Download`; `verified` y `finish_verify` en `Verify`) llama primero a `enter_phase(fase)`, que vacía las muestras de velocidad del reporter (`ProgressReporter::reset_speed`, sin tocar los bytes hechos) si la fase cambia.
  - Guarda el último evento emitido `(Progress, ProgressPhase)`. `finish_download` y `finish_verify` no emiten si su evento es idéntico al último. `rewind` emite siempre, como hoy.
- **D9 — #66.1 y #66.2: limitador y muestras.** `Throttle::force(now) -> bool` pasa a `Throttle::mark_emitted(now)`, sin valor de retorno. `ProgressTracker::record` agrupa las muestras en tramos de 100 ms (constante `SAMPLE_INTERVAL`): si hay al menos dos muestras y la penúltima tiene menos de 100 ms, la nueva **sustituye** a la última (instante y bytes); si no, se añade. Así quedan como mucho unas 52 muestras en la ventana de 5 s y la velocidad se sigue calculando con la primera y la última muestra de la ventana.
- **D10 — #68.2 y #68.4.** `408` se reintenta como `429` y `5xx` (con origen HF o sin él). El prefijo `bytes ` de `Content-Range` (`parse_content_range` y `parse_unsatisfied_range`) se compara sin distinguir mayúsculas ASCII (RFC 9110 §14.1). Se usa `split_at_checked(6)` para no partir un carácter multibyte. El resto del formato sigue igual de estricto.
- **D11 — #74.1:** `required_bytes(files: &[(&FileSpec, u64)]) -> u64`: cada parte va con los bytes que ya tiene. `UnitRun::ensure_space` construye los pares directamente.
- **D12 — #78.1:** al cargar, `next_id = max(next_id, max_id.saturating_add(1), FIRST_ID)`, donde `max_id` es el mayor id de las unidades (sin unidades, solo cuenta `FIRST_ID`).
- **D13 — #78.3: escritura atómica y copia de seguridad visibles.**
  - Nuevo módulo `crates/core/src/persist.rs` (`pub(crate)`) con `write_atomic(dir: &Path, temp_name: &str, final_name: &str, bytes: &[u8]) -> io::Result<()>`: `create_dir_all`, crea el temporal, `write_all`, `sync_all` y `rename`. Lo usan `JsonQueueStore::save` y `runtime::state::StateStore::save`.
  - En los dos `load`, si el fichero es ilegible y **falla la copia a `.bak`**, se devuelve el error de E/S sin tocar nada, en lugar de arrancar con la cola o el estado vacíos. Es la misma regla que ya aplican a cualquier otro fallo de lectura: un `save` posterior destruiría el original sin copia. Se reescriben los comentarios que decían lo contrario. Ver Preguntas abiertas.
- **D14 — #86.1: solo se borran destinos coherentes con la unidad.** `cleanup.rs` añade `fn is_trusted_dest(unit: &DownloadUnit, file: &FileSpec) -> bool`, que exige: `dest` absoluta; `RepoId::parse(&unit.repo_id)` válido; `relative_path` con extensión `.gguf` (`strip_gguf_extension`); y que `dest` sea exactamente `safe_join(base/<owner>/<name>, relative_path)` para la `base` que resulta de quitar a `dest` sus `2 + nº de segmentos de relative_path` últimos componentes. `doomed_paths` omite (no borra, sin error) el `.part` y el final de los ficheros que no lo cumplan. No se compara con el `models_dir` vigente porque `set_models_dir` puede cambiarlo con unidades ya encoladas en el directorio anterior (ver Preguntas abiertas).
- **D15 — Observaciones de la revisión de T16: limpieza anclada a carpetas de modelos conocidas y regla mínima al borrar.** Amplía D14. El alta no cambia: sigue usando `safe_join` completo.
  1. **Carpetas anteriores en los ajustes.** `Settings` añade `previous_models_dirs: Vec<PathBuf>` con `#[serde(default)]`. `schema` sigue en 1: un `settings.json` antiguo carga con la lista vacía y no va a `.bak`, y una versión anterior de la app ignora el campo. `SettingsStore::set_models_dir(path)`, después de validar:
     - toma `old = self.models_dir()`, el efectivo (incluido el por defecto, `default_models_dir`);
     - la lista nueva es la actual sin las entradas `== path`; si `old != path` y `old` no está ya, se añade `old` al final;
     - guarda y solo después actualiza la memoria (como hoy).
     Accesor `previous_models_dirs(&self) -> &[PathBuf]`. La lista no se poda: crece como mucho una entrada por cambio de carpeta.
  2. **Base por unidad.** `DownloadUnit` añade `models_dir: Option<PathBuf>` con `#[serde(default, skip_serializing_if = "Option::is_none")]`. `enqueue` lee `self.models_dir()` **una sola vez**, se lo pasa a `build_files` (nuevo parámetro `models_dir: &Path`) y lo guarda como `Some(..)` en la unidad. Así `dest` y base salen de la misma lectura aunque `set_models_dir` corra a la vez. No se expone en `DownloadSnapshot` (la UI no cambia).
  3. **Gestor.** `ManagerDeps` añade `previous_models_dirs: Vec<PathBuf>`. El campo `models_dir: RwLock<PathBuf>` pasa a `models_dirs: RwLock<ModelsDirs>`, con `struct ModelsDirs { current: PathBuf, previous: Vec<PathBuf> }` privada de `manager.rs`. `set_models_dir(&self, current: PathBuf, previous: Vec<PathBuf>)` sustituye las dos: **los ajustes son la única fuente de la lista** y el gestor no la recalcula. `fn cleanup_dirs(&self) -> Vec<PathBuf>` devuelve `current` seguido de `previous`; cada orden que borra (`cancel`, `remove`) la lee una vez antes de llamar a `delete_unit_files`. En `src-tauri`: `lib.rs` pasa `settings.previous_models_dirs().to_vec()` a `downloads::production_state` (parámetro nuevo tras `models_dir`), y `apply_models_dir` llama a `apply(store.models_dir(), store.previous_models_dirs().to_vec())` después de guardar.
  4. **Regla de borrado.** `delete_unit_files`, `doomed_paths` e `is_trusted_dest` reciben `allowed: &[PathBuf]`. `is_trusted_dest` exige lo de D14 (`dest` absoluta, `RepoId` válido, `.gguf`) y además:
     - `base` = `unit.models_dir` si existe; si no (unidad de un `downloads.json` anterior a T18), la base inferida de D14: `dest.ancestors().nth(2 + nº de segmentos de relative_path)`;
     - `allowed.iter().any(|dir| dir == base)`;
     - `join_without_traversal(base/<owner>/<name>, relative_path) == Some(dest)`.
     **Por qué es seguro inferir la base de una unidad antigua:** la igualdad estructural fija una única base posible para cada `dest`. Si una base guardada cumple la igualdad, coincide componente a componente con la inferida. Inferir no abre nada que la base guardada no abra: la protección está en exigir que la base sea una carpeta de `allowed`. Una unidad antigua que vive en una carpeta abandonada antes de T18 (que no está registrada) no se limpia: ante la duda, no se borra.
  5. **Comparación de rutas.** Se usa `Path ==` (por componentes), sin `canonicalize` y sin pasar a minúsculas. En la práctica:
     - en Windows, `/` y `\` equivalen y la letra de unidad no distingue mayúsculas (std normaliza `Prefix::Disk`);
     - un separador final no cuenta;
     - el resto de componentes distingue mayúsculas en todas las plataformas;
     - `\\?\C:\x` y `C:\x` son distintas (prefijo `VerbatimDisk` frente a `Disk`).
     En el flujo normal no hay discrepancias: `build_files` construye `dest` con `Path::join` a partir del mismo `PathBuf` que se guarda como base, ese `PathBuf` viene de los ajustes, y ni `set_models_dir` ni `default_models_dir` canonicalizan ni producen `\\?\`. Una discrepancia solo deja el fichero sin borrar. No se usa `canonicalize` porque exige que la carpeta exista, sigue enlaces y en Windows devuelve rutas `\\?\`.
  6. **Regla mínima al borrar.** `paths.rs` añade `pub(crate) fn join_without_traversal(base: &Path, relative: &str) -> Option<PathBuf>`. Devuelve `None` si `relative` está vacía o contiene `\`, o si algún segmento (partido por `/`) es `""`, `.` o `..`, o contiene `:`. Se incluye `:` porque en Windows marca un prefijo de unidad (`Path::join("C:x")` sustituye la base) y ninguna alta anterior a D1 pudo guardarlo: ya se rechazaba. No aplica las reglas de D1 sobre finales en `.` o espacio, caracteres prohibidos o nombres reservados. `safe_join` no cambia de comportamiento: `is_safe_component` pasa a ser `is_traversal_free(component) && !ends_with_dot_or_space(..) && !has_forbidden_char(..) && !is_reserved_windows_name(..)` (refactor equivalente).
  7. **Nombres que el sistema no admite.** `cleanup.rs` borra con su propia `async fn remove_stale(path: &Path) -> Result<(), DownloadError>`, que trata `ErrorKind::NotFound` y `ErrorKind::InvalidFilename` como «no hay nada que borrar»: un fichero con un nombre que el sistema rechaza no puede existir. Sin esto, en Windows una unidad `Failed` antigua con `a?b.gguf` fallaría al borrar su `.part` (`ERROR_INVALID_NAME`) y `remove` no podría quitarla nunca, cuando T16 simplemente la saltaba. `transfer::remove_if_exists` no cambia.

### Restricciones heredadas (memoria larga)

- **aserto-debil:** se compara el valor completo (`assert_eq!` del estado, del error o de la lista entera), no `is_some`, `is_err` ni fragmentos, salvo cuando la tabla de tests diga otra cosa.
- **condicion-sin-test:** cada rama nueva tiene su test: cada familia de D1, el filtro de D2 en las tres exclusiones, `None` de D4 por revisión y por segmento, pánico de D5, token cancelado y sin cancelar en D6, candidata buena y mala en D7, cambio y no cambio de fase y final duplicado y distinto en D8, sustitución y adición de muestra en D9, fallo de `.bak` en D13 en los dos almacenes, y cada condición de D14. En D15: base guardada vigente, anterior, no permitida y distinta del `dest`; unidad sin base dentro y fuera de las permitidas; nombre que D1 rechaza y recorrido; registro, repetición y vuelta atrás de carpetas en los ajustes; `InvalidFilename` al borrar.
- **tdd-verificado-por-mutacion:** el developer comprueba las mutaciones que indica cada tarea y las anota en su sesión.
- **refactor-equivalente:** T8, la parte de `impl` de T14, la extracción de `probe_path` de T13.2 y el cambio de `|| **candidate` de T7 no cambian comportamiento. Tampoco la reescritura de `is_safe_component` de T18.1: los tests de `safe_join` siguen en verde sin tocarlos. Los tests existentes siguen en verde sin tocar sus asertos.
- **fuera-de-alcance-respetado:** cada tarea toca solo los ficheros que lista.
- **renombrado-final-atomico:** D7 no cambia el orden persistir → memoria del gestor. `finalize_unit` no se toca salvo el comentario de T13. En D15, `SettingsStore::set_models_dir` guarda antes de actualizar su memoria, `apply_models_dir` solo avisa al gestor si el guardado fue bien (como hoy), y la base de la unidad se persiste en el mismo `append_and_persist` que el alta.
- **analizador-null-ante-duda / origen-estricto-link:** D14 no borra ante la duda: si `dest` no encaja, el fichero se queda. D15 tampoco: una base que no está en las carpetas conocidas, una comparación de rutas que no coincide o una unidad antigua en una carpeta no registrada dejan el fichero en disco.
- **R3:** tests sin red externa (wiremock y servidores locales de `test_support`), con `FakeClock`/`SteppingClock`, sin aleatoriedad y con ficheros solo en `tempfile`. Excepción ya existente y documentada en #83.2: el tope `WAIT_LIMIT` del banco de pruebas. El test `sonda_relativa_sin_ancestro_es_la_ruta` de T13.2 usa una ruta relativa inexistente y solo **lee** (no crea nada fuera de `tempfile`); no consulta `fs4`, así que su resultado es el mismo en Windows y en POSIX. En T18, los tests de `doomed_paths` construyen rutas con `Path::join` sin crear ficheros (un nombre con `?` no se puede crear en Windows). Los dos tests con `#[cfg(windows)]` y `#[cfg(not(windows))]` fijan el resultado en disco de cada plataforma, que es distinto por naturaleza: en Windows no puede existir un fichero con `?`.
- **R7:** sin `unwrap()`/`expect()` fuera de tests; errores tipados; sin código muerto.

## Criterios de aceptación

- **CA1 — Rutas que Windows no admite (#62).** Dado `safe_join(base, r)` con `r` ∈ {`CON.gguf`, `con.tar.gz`, `Q8/COM1.gguf`, `aux .gguf`, `COM¹.gguf`, `x.gguf.`, `x.gguf `, `Q8_0./m.gguf`, `Q8 /m.gguf`, `a\tb.gguf`, `a\nb.gguf`, `a<b.gguf`, `a?b.gguf`, `a*b.gguf`, `a"b.gguf`, `a|b.gguf`, `a>b.gguf`}, entonces devuelve `Err(UnsafePath)`. Dado `r` ∈ {`CONSOLE.gguf`, `COM10.gguf`, `xcon.gguf`, `con-x.gguf`, `a b.gguf`, `Ñ.gguf`, `m#1.gguf`}, entonces devuelve `Ok`. Dado `enqueue` con `Q4./m.gguf`, entonces `Err(UnsafePath)` y no se guarda nada.
- **CA2 — Filtro único (#64).** Dado `validate_parts` con `mmproj-F16.gguf`, `sub/MMPROJ-x.gguf`, `imatrix.gguf`, `Model-IMatrix-Q4_0.gguf`, `mtp-x.gguf` o `MTP/mtp-Qwen-Q4_0.gguf`, entonces `Err(InvalidRequest("el fichero no es un modelo de texto"))`. `Qwen3-MTP-Q4_0.gguf` sigue siendo válido. `group_gguf_files` excluye exactamente lo mismo que hoy.
- **CA3 — Pánico (#83.1).** Dadas dos unidades A y B en cola y un pánico dentro de la ejecución de A, entonces A termina en `Failed(Io { message: "error interno inesperado de la descarga" })` y B se ejecuta y termina en `Completed`.
- **CA4 — Borrado acotado (#86.1).** Dada una unidad cuyo `dest` no es `…/<owner>/<name>/<relative_path>` (otra carpeta, ruta relativa, `relative_path` inseguro o sin `.gguf`), cuando se quita o se cancela, entonces sus ficheros siguen en disco y la orden termina en `Ok`. Con un `dest` coherente se borra como hoy.
- **CA5 — `next_id` (#78.1).** Dado un `downloads.json` con `next_id: 2` y unidades con ids 1 y 7, cuando se carga, entonces `next_id == 8`. Con `next_id: 10` e ids 1 y 2 queda en 10; con `next_id: 0` y sin unidades, en 1.
- **CA6 — Guardado robusto (#78.3).** Dado un `downloads.json` (o `runtime.json`) ilegible y un `.bak` imposible de escribir, cuando se carga, entonces devuelve error de E/S y el fichero original no cambia. `save` escribe con `sync_all` antes de `rename` (revisión de código).
- **CA7 — Alta validada (#80.3, #80.4).** `UnitRequest` no tiene campos públicos y `UnitRequest::new` rechaza una revisión `"../x"`, una parte de tamaño 0 y un `sha256` mal formado con `InvalidRequest` y los mensajes de hoy. `resolve_url` devuelve `None` para la revisión `"../x"` y para los paths `"a/../m.gguf"`, `"./m.gguf"`, `"a//m.gguf"` y `"m\t.gguf"`.
- **CA8 — Clasificación HTTP (#68).** `classify` con `408` (con y sin origen HF) da `Retry`; con `401` fuera del origen HF da `Retry`. `parse_content_range("BYTES 1-2/3")` da `Ok`; `parse_unsatisfied_range("Bytes */5")` da `Some(5)`. `"ñytes 1-2/3"` y `"bytes"` dan error sin pánico.
- **CA9 — Sin `Downloading` espurio (#86.2).** Dada una unidad `Queued` con ejecución lanzada que aún no ha empezado, cuando se pausa, entonces la secuencia de estados emitida es exactamente `[Queued, Paused]`.
- **CA10 — Sin `.part` huérfano (#83.4).** Dado un final del tamaño esperado y un `.part` de 100 bytes del mismo destino, cuando se encola y la candidata verifica bien, entonces termina `Completed`, la parte queda `Preexisting`, no hay `.part` y no se hace ninguna petición.
- **CA11 — Progreso (#66, #84).** Dado el emisor con `FakeClock`, cuando pasa de `Download` a `Verify`, entonces el primer evento de `Verify` tiene `bytes_per_sec == 0`. Un `finish_download` en el mismo instante que un evento idéntico no emite nada. Con bloques cada 1 ms durante 10 s, el tracker guarda como mucho 52 muestras y la velocidad es exacta.
- **CA12 — Tests y comentarios (#61, #69, #70, #71, #74, #77, #78.2, #78.4, #80.1, #80.2, #81, #88, #101).** Existen los tests y los comentarios listados en T1, T5, T12, T13, T14, T16 y T17, con los asertos indicados.
- **CA13 — Gate en verde.** Al final de cada tarea, `node scripts/quality-gate.mjs` termina con código 0.
- **CA14 — Limpieza anclada a carpetas conocidas (D15).**
  - Dada una unidad con base guardada `B` y `dest` coherente bajo `B`, cuando se cancela o se quita: si `B` es la carpeta de modelos vigente o una anterior registrada en los ajustes, sus ficheros se borran. Si no lo es, siguen en disco y la orden termina en `Ok`.
  - Dada una unidad sin base guardada (de un `downloads.json` anterior a T18), se aplica la misma regla con la base inferida de D14.
  - Dado `set_models_dir` de `A` a `B`, entonces `settings.json` guarda `previous_models_dirs == [A]`. Una unidad encolada en `A` y cancelada después del cambio borra su `.part`.
  - Dado un `relative_path` con un nombre que D1 rechaza (`a?b.gguf`, `CON.gguf`) bajo una base permitida, entonces `doomed_paths` lo incluye. Con `..`, `.`, un segmento vacío o `:` no lo incluye.
  - Dada en Windows una unidad `Failed` con `a?b.gguf`, cuando se quita, entonces `remove` es `Ok` y la lista queda vacía.

## Tareas

Agrupadas por fichero o módulo. Cada una indica qué issues cierra (`Closes #N`) o a cuáles contribuye (`Refs #N`); una issue repartida entre varias tareas se cierra con la última.

### T1 — Tests de la máquina de estados y del origen del token
- **Ficheros/módulos:** `crates/core/src/download/model.rs` (tests), `crates/core/src/download/auth.rs` (tests).
- **Depende de:** —
- **Cubre:** CA12, CA13
- **Issues:** Closes #61, Closes #77
- **Subtareas:**
  - [x] T1.1 Test tabular de `can_transition` con los 7 estados como origen y como destino (`Failed(FailureKind::Network)` como representante de `Failed`): 49 pares.
  - [x] T1.2 Variante de redirección a `localhost` y tests de normalización del origen.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `matriz_de_transiciones_completa` | los 49 pares `(from, to)` | el conjunto de pares con `can_transition == true` es exactamente: `Queued→{Downloading, Paused, Cancelled, Failed}`, `Downloading→{Verifying, Paused, Cancelled, Failed, Queued}`, `Verifying→{Completed, Cancelled, Failed}`, `Paused→{Queued, Cancelled}`, `Failed→{Queued}` (15 pares); los 34 restantes, `false`. Se comparan listas ordenadas completas |
  | `redireccion_a_localhost_no_filtra_token` | Un solo `MockServer` en `127.0.0.1:P`, que es el origen HF: `GET /hf` responde `302` con `Location: http://localhost:P/f` (mismo puerto, solo cambia el host); `GET /f` sirve 1 KiB | `Completed`; la petición a `/hf` lleva `authorization`; hay exactamente 1 petición a `/f` y no lleva `authorization` |
  | `cabecera_host_en_mayusculas` | `header_for("HTTPS://HuggingFace.CO/x")` | `Some` con `Bearer <token A>` |
  | `cabecera_puerto_443_explicito` | `header_for("https://huggingface.co:443/x")` | `Some` con `Bearer <token A>` |
  | `sin_cabecera_host_con_punto_final` | `header_for("https://huggingface.co./x")` | `None` |
- **Nota:** el comportamiento ya es correcto (la issue lo dice); son tests de cobertura. Si alguno falla, es un defecto y el developer se detiene y lo informa, sin cambiar el aserto.

### T2 — `safe_join`: nombres reservados, finales y caracteres de Windows
- **Ficheros/módulos:** `crates/core/src/download/paths.rs`, `crates/core/src/download/manager.rs` (solo el test `enqueue_duplicado_punto_final_rechazado`).
- **Depende de:** —
- **Cubre:** CA1, CA13
- **Issues:** Closes #62, Refs #80 (punto 3, parte de ruta)
- **Subtareas:**
  - [x] T2.1 `is_safe_component` aplica D1 con funciones pequeñas con nombre (`ends_with_dot_or_space`, `has_forbidden_char`, `is_reserved_windows_name`). El comentario explica por qué (errores tardíos de Windows y colisiones de `dest_key`).
  - [x] T2.2 `enqueue_duplicado_punto_final_rechazado` pasa a llamarse `enqueue_punto_o_espacio_final_es_ruta_insegura`: `Q4./m.gguf` y `Q4 /m.gguf` dan `Err(UnsafePath)` y `save_count() == 1` (solo el alta de `Q4/m.gguf`).
- **Tests unitarios** (en `paths.rs`; el helper `unsafe_path` ya existe):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `safe_join_rechaza_reservados_windows` | `CON.gguf`, `con.gguf`, `nul`, `Q8/COM1.gguf`, `LPT9.x.gguf`, `COM0.gguf`, `COM¹.gguf`, `lpt³.gguf`, `aux .gguf`, `PRN` | todos `Err(UnsafePath)` |
  | `safe_join_acepta_nombres_parecidos_a_reservados` | `CONSOLE.gguf`, `COM10.gguf`, `xcon.gguf`, `con-x.gguf`, `LPT.gguf`, `nul_q4.gguf` | todos `Ok` con la ruta esperada |
  | `safe_join_rechaza_punto_o_espacio_final` | `x.gguf.`, `x.gguf `, `Q8_0./m.gguf`, `Q8 /m.gguf` | todos `Err(UnsafePath)` |
  | `safe_join_rechaza_controles` | `a\tb.gguf`, `a\nb.gguf`, `a\rb.gguf`, `a\u{0}b.gguf`, `a\u{7f}b.gguf` | todos `Err(UnsafePath)` |
  | `safe_join_rechaza_caracteres_prohibidos_en_windows` | `a<b.gguf`, `a>b.gguf`, `a"b.gguf`, `a|b.gguf`, `a?b.gguf`, `a*b.gguf` | todos `Err(UnsafePath)` |
  | `safe_join_acepta_espacios_internos_y_no_ascii` | `a b.gguf`, `Ñ.gguf`, `m#1.gguf`, `Q4 K/m.gguf` | todos `Ok` con la ruta esperada |
  | Tests existentes de `paths.rs` y del alta (`enqueue_*`, salvo el renombrado en T2.2) | — | siguen en verde sin cambios |
- **TDD por mutación:** quitar cada una de las tres comprobaciones hace fallar su test; comparar el nombre entero en lugar de la parte anterior al primer `.` hace fallar `CON.gguf`; no recortar espacios del radical hace fallar `aux .gguf`.

### T3 — Un único filtro de ficheros de modelo
- **Ficheros/módulos:** `crates/core/src/hf/files.rs`, `crates/core/src/download/split.rs`.
- **Depende de:** —
- **Cubre:** CA2, CA13
- **Issues:** Closes #64
- **Subtareas:**
  - [x] T3.1 `pub(crate) fn is_model_path(path: &str) -> bool` en `hf/files.rs`, que reutiliza `base_name` e `is_model_file_name`; `candidate_from` la usa (D2).
  - [x] T3.2 `split_part` rechaza con `InvalidRequest("el fichero no es un modelo de texto")` lo que `is_model_path` excluye, después de la comprobación de extensión.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `rechaza_proyector_multimodal` | `validate_parts(&["mmproj-F16.gguf"])` y `&["sub/MMPROJ-x.gguf"]` | `Err(InvalidRequest("el fichero no es un modelo de texto"))` en los dos |
  | `rechaza_imatrix` | `&["imatrix.gguf"]` y `&["Model-IMatrix-Q4_0.gguf"]` | el mismo error en los dos |
  | `rechaza_borrador_mtp` | `&["mtp-x.gguf"]` y `&["MTP/mtp-Qwen-Q4_0.gguf"]` | el mismo error en los dos |
  | `rechaza_split_con_parte_excluida` | `["mmproj-00001-of-00002.gguf", "mmproj-00002-of-00002.gguf"]` | el mismo error |
  | `acepta_mtp_fuera_del_inicio` | `&["Qwen3-MTP-Q4_0.gguf"]` | `Ok(())` |
  | `rechaza_no_gguf` (existente, reforzado) | `&["README.md"]` | `Err(InvalidRequest("el fichero no es un .gguf"))` (mensaje exacto: la extensión se comprueba antes) |
  | `is_model_path_coincide_con_la_agrupacion` | los paths del fixture `tree_unsloth.json` | `is_model_path(p)` es `true` exactamente para los paths de las partes que devuelve `group_gguf_files` |
  | Tests existentes de `hf/files.rs` y `split.rs` | — | siguen en verde sin cambios |
- **TDD por mutación:** quitar la llamada en `split_part` hace fallar los cuatro `rechaza_*` nuevos; dejar dos copias del filtro con una diferencia (p. ej. sin `mtp`) hace fallar `is_model_path_coincide_con_la_agrupacion` o `rechaza_borrador_mtp`.

### T4 — Alta validada: `UnitRequest::new` y `resolve_url` estricta
- **Ficheros/módulos:** `crates/core/src/download/request.rs`, `crates/core/src/hf/url.rs`, `crates/core/src/download/manager.rs` (`enqueue`, `build_files` y el helper de tests `request`), `crates/core/src/download/test_harness.rs` (`Harness::enqueue`).
- **Depende de:** T2
- **Cubre:** CA7, CA13
- **Issues:** Refs #80 (puntos 3 y 4)
- **Subtareas:**
  - [x] T4.1 D3 en `request.rs`: campos privados, accesores, `UnitRequest::new`, `TryFrom<DownloadRequest>` que delega, `From<GgufPart> for PartRequest`.
  - [x] T4.2 D4 en `url.rs`: `resolve_url -> Option<Url>`; los tests existentes `resolve_url_*` pasan a `.expect(...)`.
  - [x] T4.3 `build_files`: `dest` primero, URL después, `None → UnsafePath`. `enqueue` usa los accesores. El helper `request` de los tests de `manager.rs` y `Harness::enqueue` construyen con `UnitRequest::new(...).expect(...)`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `unit_request_new_valido` | `RepoId "a/b"`, revisión `main`, dos partes válidas | `Ok`; `repo().as_str() == "a/b"`, `revision() == "main"`, `parts()` igual a las dos partes |
  | `unit_request_new_revision_invalida` | revisión `"../x"` | `Err(InvalidRequest("revisión no válida"))` |
  | `unit_request_new_tamano_cero` | una parte con `size: 0` | `Err(InvalidRequest("tamaño de parte no válido"))` |
  | `unit_request_new_sha_invalido` | una parte con `sha256: Some("a".repeat(63))` | `Err(InvalidRequest("sha256 no válido"))` |
  | Tests existentes de `request.rs` (`unit_request_*`) | — | siguen en verde sin cambiar sus entradas; `assert_invalid` se refuerza con el mensaje exacto de cada caso |
  | `resolve_url_rechaza_revision_invalida` | revisión `"../x"`, path `m.gguf` | `None` |
  | `resolve_url_rechaza_segmentos_de_punto` | paths `a/../m.gguf`, `./m.gguf`, `a/./m.gguf` | `None` en los tres |
  | `resolve_url_rechaza_segmento_vacio` | paths `a//m.gguf` y `m.gguf/` | `None` en los dos |
  | `resolve_url_rechaza_controles` | paths `m\t.gguf`, `m\n.gguf`, `m\r.gguf` | `None` en los tres |
  | `resolve_url_codifica` (existente) | `"sub dir/m#1?.gguf"`, revisión `"abc123"` → pasa a revisión `main` | `Some` con path `/a/b/resolve/main/sub%20dir/m%231%3F.gguf` (la revisión `abc123` deja de ser válida por D4) |
  | Tests existentes de `manager.rs`, `runner.rs` y `orders.rs` | — | siguen en verde |
- **TDD por mutación:** quitar la validación de revisión de `new` hace fallar `unit_request_new_revision_invalida`; quitar la comprobación de `.`/`..` en `resolve_url` hace fallar `resolve_url_rechaza_segmentos_de_punto`; quitar la de controles hace fallar `resolve_url_rechaza_controles`.
- **Nota:** `src-tauri/src/commands/downloads.rs` solo usa `UnitRequest::try_from`, que conserva su firma: no se toca.

### T5 — `manager.rs`: comentarios, claves literales y consultas de solo lectura
- **Ficheros/módulos:** `crates/core/src/download/manager.rs`, `crates/core/src/download/manager/orders.rs` (solo `requeue`, la lectura de estado).
- **Depende de:** T4
- **Cubre:** CA12, CA13
- **Issues:** Closes #80 (punto 1 documentado, punto 5 descartado), Closes #101, Refs #81 (punto 1), Refs #83 (punto 5)
- **Subtareas:**
  - [x] T5.1 #101: `///` en `ManagerDeps::models_dir`: es el directorio inicial; el vigente lo fija `DownloadManager::set_models_dir` y solo afecta a las altas posteriores.
  - [x] T5.2 #80.1: el comentario de `dest_key` añade que no normaliza NFC/NFD (limitación aceptada en el plan 006: nombres de HF en ASCII, sin dependencia nueva).
  - [x] T5.3 #80.2: comentario en `reject_repeated_destinations`: es una defensa; con `validate_parts` y `safe_join` hoy no se alcanza (las partes de un split comparten prefijo exacto y difieren en el índice).
  - [x] T5.4 #83.5: `QueueState::unit(&self, id) -> Result<&DownloadUnit, DownloadError>`; `DownloadManager::unit` y la comprobación de `requeue` la usan en lugar de `unit_mut`.
- **Tests unitarios** (en `manager.rs`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `dest_key_normaliza` (reforzado) | `a/B.gguf`, `A/b.gguf.`, `a /b.gguf ` | las tres claves son iguales **y** la primera es exactamente `"A/B.GGUF"` |
  | `dest_key_sigma_final` (reforzado) | `QΣ/m.gguf`, `qσ/m.gguf`, `qς/m.gguf` | las tres claves son exactamente `"QΣ/M.GGUF"`; `mΣ-1.gguf` y `mσ-1.gguf` siguen iguales entre sí |
  | `rechaza_destinos_repetidos_en_la_misma_unidad` | `reject_repeated_destinations` con dos `FileSpec` de destinos `x/Q4/m.gguf` y `x/q4/M.GGUF` | `Err(AlreadyQueued)` |
  | `acepta_destinos_distintos_en_la_misma_unidad` | destinos `x/m-00001-of-00002.gguf` y `x/m-00002-of-00002.gguf` | `Ok(())` |
  | `unit_de_solo_lectura` | `QueueState` con unidades 1 y 2; `unit(DownloadId(2))` y `unit(DownloadId(9))` | `Ok` con la unidad 2 completa; `Err(UnknownDownload)` |
  | Tests existentes de `manager.rs` y `orders.rs` | — | siguen en verde sin cambios |
- **TDD por mutación:** cambiar `ς` por un `to_lowercase` hace fallar `dest_key_sigma_final`; quitar el `return Err` de `reject_repeated_destinations` hace fallar `rechaza_destinos_repetidos_en_la_misma_unidad`.

### T6 — Runner: pánico contenido y sin `Downloading` espurio
- **Ficheros/módulos:** `crates/core/src/download/runner.rs`, `crates/core/src/download/manager.rs` (`start_downloading`), `crates/core/src/download/manager/orders.rs` (tests).
- **Depende de:** T5
- **Cubre:** CA3, CA9, CA13
- **Issues:** Refs #83 (punto 1), Refs #86 (punto 2)
- **Subtareas:**
  - [x] T6.1 D5 en `run_unit`.
  - [x] T6.2 D6: `start_downloading` en `manager.rs` y su uso en `execute`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `panico_en_ejecucion_no_bloquea_la_cola` (`runner.rs`) | servidor con `a.gguf` y `b.gguf` (1 MiB); hook que hace `panic!` una sola vez (`AtomicBool`) en el primer `SinkEvent::Progress` de fase `Download` de la unidad 1; se encolan A y B | `finished(A) == Failed(Io { message: "error interno inesperado de la descarga" })`; `finished(B) == Completed`; `states(B)` contiene `Downloading` |
  | `start_downloading_con_token_cancelado` (`manager.rs`) | `Harness::with_unit(&["m.gguf"], Queued)`; token cancelado | `Err(DownloadError::Cancelled)`; la unidad sigue `Queued`; `sink.states()` vacío; `save_count() == 0` |
  | `start_downloading_sin_cancelar` (`manager.rs`) | igual, token sin cancelar | `Ok(())`; estado `Downloading`; un evento de estado y un guardado |
  | `pausar_en_cola_con_ejecucion_lanzada` (`orders.rs`, reforzado) | el escenario actual | además de lo de hoy, `h.states(id) == [Queued, Paused]` |
  | Tests existentes de `runner.rs` y `orders.rs` | — | siguen en verde sin cambios |
- **TDD por mutación:** sin `catch_unwind`, `panico_en_ejecucion_no_bloquea_la_cola` falla (B no arranca); con `transition(Downloading)` en lugar de `start_downloading`, el refuerzo de `pausar_en_cola_con_ejecucion_lanzada` ve `[Queued, Downloading, Paused]`.
- **Nota:** el pánico del test se imprime en la salida de `cargo test`. Es lo esperado y no hace fallar el gate.

### T7 — Runner: `.part` huérfano y condición redundante
- **Ficheros/módulos:** `crates/core/src/download/runner.rs`.
- **Depende de:** T6
- **Cubre:** CA10, CA13
- **Issues:** Closes #83 (puntos 2 y 6 descartados; ver Contexto)
- **Subtareas:**
  - [x] T7.1 D7 en `verify_candidates`.
  - [x] T7.2 #83.3: en `ProgressEmitter::new`, el filtro de `hashed` queda en `file.status == FileStatus::Pending` (toda candidata es `Pending`; `is_preexisting_candidate` lo exige) y se quita el parámetro `candidates` si deja de usarse. Refactor equivalente.
- **Tests unitarios** (en `runner.rs`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `preexistente_con_part_huerfano_lo_borra` | `write_final("m.gguf", body)` de 1 MiB y `write_part("m.gguf", &body[..100])`; se encola `part("m.gguf", &body)` | `Completed`; `file_status(id, 0) == Preexisting`; `!part_exists("m.gguf")`; `request_count == 0`; el final sigue igual a `body` |
  | `preexistente_distinto_no_toca_el_part` | final de 1 MiB con otro contenido y `.part` de 100 bytes | `Failed(DestinationExists)`; `part_len("m.gguf") == Some(100)`; el final sin cambios |
  | Tests existentes de progreso (`progreso_verify_*`, `progreso_un_solo_limitador`) | — | siguen en verde sin cambios (T7.2 no cambia el total hasheado) |
- **TDD por mutación:** quitar el borrado hace fallar `preexistente_con_part_huerfano_lo_borra`; borrar también cuando la candidata no coincide hace fallar `preexistente_distinto_no_toca_el_part`.

### T8 — `ProgressEmitter` en su propio módulo y test del limitador único
- **Ficheros/módulos:** `crates/core/src/download/runner.rs`, `crates/core/src/download/progress_emitter.rs` (nuevo), `crates/core/src/download/mod.rs` (solo `mod progress_emitter;`).
- **Depende de:** T7
- **Cubre:** CA11, CA13
- **Issues:** Refs #84 (punto 2)
- **Subtareas:**
  - [x] T8.1 Mover `ProgressEmitter`, `EmitterState` y `lock` a `progress_emitter.rs`. Constructor `ProgressEmitter::new(sink: Arc<dyn EventSink>, clock: Arc<dyn Clock>, id, files, initial)` (y `candidates` solo si T7.2 lo mantuvo). Métodos `pub(super)`. Refactor equivalente: el comportamiento no cambia.
  - [x] T8.2 `UnitRun::new` lo construye con `deps.sink` y `deps.clock`.
- **Tests unitarios** (en `progress_emitter.rs`, con `RecordingSink` y `FakeClock`; `MIB = 1 048 576`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `un_solo_limitador_entre_fases` | una parte `Pending` de 1 MiB con `sha256`; reloj quieto; `downloaded(1024)` y después `verified(1024)` en el mismo instante | `sink.progress().len() == 1` y ese evento es de fase `Download` |
  | `rebobinar_no_pasa_por_el_limitador` | `downloaded(1024)`, luego `rewind(0)` en el mismo instante | 2 eventos; el último `Download` con `downloaded_bytes == 0` |
  | `verificacion_cuenta_partes_sin_hash` | dos partes `Pending` de 1 MiB, la 1.ª sin `sha256` y la 2.ª con él; `initial = [0, 0]`; `verified(524 288)` | un evento `Verify` con `downloaded_bytes == 1 572 864` y `total_bytes == 2 097 152` |
  | `final_de_verificacion_sin_total_no_emite` | sin partes (`total == 0`); `finish_verify()` | `sink.progress()` vacío |
  | Tests existentes de `runner.rs` | — | siguen en verde sin cambios |
- **TDD por mutación:** dar a `verified` un `ProgressReporter` propio (dos limitadores) hace fallar `un_solo_limitador_entre_fases`.

### T9 — `progress.rs`: `mark_emitted` y muestras agrupadas
- **Ficheros/módulos:** `crates/core/src/download/progress.rs`.
- **Depende de:** —
- **Cubre:** CA11, CA13
- **Issues:** Refs #66 (puntos 1 y 2; el 4 se descarta)
- **Subtareas:**
  - [x] T9.1 D9: `Throttle::mark_emitted(now)` sin retorno; `ProgressReporter` lo usa en `rewind`, `finish` y `finish_at`.
  - [x] T9.2 D9: agrupación en tramos de 100 ms en `ProgressTracker::record` (`SAMPLE_INTERVAL`).
  - [x] T9.3 `ProgressReporter::reset_speed(&mut self)`: vacía las muestras y `received` del tracker sin tocar `downloaded` ni el limitador (lo usa T10).
- **Tests unitarios** (en `progress.rs`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `throttle_mark_emitted_reinicia_el_intervalo` (sustituye a `throttle_force_siempre`) | `should_emit(0)`, `should_emit(10)`, `mark_emitted(10)`, `should_emit(200)`, `should_emit(260)` | `true`, `false`, —, `false`, `true` |
  | `throttle_tras_force_respeta_el_intervalo` (se renombra a `throttle_tras_mark_emitted_respeta_el_intervalo`) | igual que hoy con `mark_emitted(100)` | `should_emit(200) == false`, `should_emit(350) == true` |
  | `muestras_agrupadas_en_tramos_de_100ms` | `ProgressTracker::new(u64::MAX, 0)`; 10 000 bloques de 1 024 bytes, uno cada 1 ms | `samples.len() <= 52`; `snapshot(10 000 ms).bytes_per_sec == 1 024 000` |
  | `muestras_espaciadas_no_se_agrupan` | 20 bloques, uno cada 100 ms | `samples.len() == 20` |
  | `muestras_a_60ms_no_se_agrupan` | `ProgressTracker::new(u64::MAX, 0)`; 20 bloques de 1 024 bytes, uno cada 60 ms | `samples.len() == 20` |
  | `velocidad_tras_salir_la_primera_muestra` | 5 002 bloques de 1 024 bytes, uno cada 1 ms | `bytes_per_sec == 1_024_000` |
  | `muestra_dentro_del_tramo_sustituye_la_ultima` | `record(0 ms, 1)`, `record(10 ms, 1)`, `record(50 ms, 1)` | `samples` es exactamente `[(0 ms, 1), (50 ms, 3)]` |
  | `reset_speed_conserva_los_bytes_hechos` | `ProgressReporter::new(100 MiB, 0, FakeClock)`; 20 × `record(MIB)` avanzando 100 ms antes de cada uno (t = 100…2 000 ms); `reset_speed()`; avanza 300 ms y `record_at(MIB, 21 MiB)` | devuelve `Some(Progress { downloaded: 22 020 096, total: 104 857 600, bytes_per_sec: 0, eta_secs: None })` |
  | Tests existentes (`velocidad_*`, `eta_*`, `reporter_*`, `tracker_rewind_*`) | — | siguen en verde sin cambiar sus asertos |
- **TDD por mutación:** añadir siempre la muestra hace fallar `muestras_agrupadas_en_tramos_de_100ms`; sustituir sin mirar la penúltima (anclar en la última: `.get(len - 1)` en vez de `.get(len - 2)` en `push_sample`) hace fallar `muestras_a_60ms_no_se_agrupan` y `velocidad_tras_salir_la_primera_muestra`.

### T10 — Emisor con fase: velocidad por fase y final sin duplicar
- **Ficheros/módulos:** `crates/core/src/download/progress_emitter.rs`.
- **Depende de:** T8, T9
- **Cubre:** CA11, CA13
- **Issues:** Closes #66, Closes #84
- **Subtareas:**
  - [x] T10.1 D8: `phase` en `EmitterState` y `enter_phase`, que llama a `reporter.reset_speed()` al cambiar de fase.
  - [x] T10.2 D8: `last_emitted: Option<(Progress, ProgressPhase)>`; `finish_download` y `finish_verify` no emiten si su evento es idéntico al último.
- **Tests unitarios** (en `progress_emitter.rs`; `FakeClock` que avanza 100 ms antes de cada bloque salvo que se diga otra cosa; una parte `Pending` de 10 MiB con `sha256`, `initial = [0]`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `cambio_de_fase_vacia_la_velocidad` | 10 × `downloaded(MIB)` (t = 100…1 000 ms); avanza 300 ms y `verified(MIB)` (t = 1 300); avanza 100 ms y `verified(MIB)` (t = 1 400, limitado); avanza 200 ms y `verified(MIB)` (t = 1 600) | los dos eventos `Verify` emitidos tienen `bytes_per_sec` `0` y `6 990 506` (2 MiB en 300 ms), en ese orden |
  | `vuelta_a_descarga_vacia_la_velocidad` | tras el escenario anterior, avanza 300 ms y `downloaded(MIB)` | el último evento es `Download` con `bytes_per_sec == 0` |
  | `misma_fase_conserva_la_velocidad` | `downloaded(MIB)` en t = 100 y otro en t = 400 | el 2.º evento `Download` tiene `bytes_per_sec == 3 495 253` |
  | `final_duplicado_no_se_emite` | parte de 2 048 bytes; `downloaded(2048)` y `finish_download()` en el mismo instante | 1 evento |
  | `final_distinto_si_se_emite` | parte de 2 048 bytes; `downloaded(1024)` en t, `downloaded(1024)` en t + 10 ms (limitado), `finish_download()` en t + 10 ms | 2 eventos; el último con `downloaded_bytes == 2048` |
  | `final_de_verificacion_tras_final_de_descarga_se_emite` | parte de 2 048 bytes **sin** `sha256`; `downloaded(2048)`, `finish_download()` y `finish_verify()` en el mismo instante | fases emitidas exactamente `[Download, Verify]`; el evento `Verify` con `bytes_per_sec == 0` |
  | Tests existentes de `runner.rs` (`progreso_*`, `dividido_agrega_progreso`, `reinicio_*`) | — | siguen en verde sin cambios |
- **TDD por mutación:** no vaciar al cambiar de fase hace fallar `cambio_de_fase_vacia_la_velocidad`; comparar solo `Progress` sin la fase hace fallar `final_de_verificacion_tras_final_de_descarga_se_emite`; quitar la comparación hace fallar `final_duplicado_no_se_emite`.

### T11 — `http.rs`: 408, 401 de CDN, unidad sin mayúsculas y estados no previstos
- **Ficheros/módulos:** `crates/core/src/download/http.rs`.
- **Depende de:** —
- **Cubre:** CA8, CA13
- **Issues:** Closes #68
- **Subtareas:**
  - [x] T11.1 D10: `408` en el brazo de `Retry`.
  - [x] T11.2 D10: prefijo `bytes ` sin distinguir mayúsculas en `parse_content_range` y `parse_unsatisfied_range`, con una función compartida `strip_bytes_unit(value, rest_prefix)` o equivalente.
  - [x] T11.3 #68.3: comentario en el brazo `_` de `classify`: los estados no previstos (400, 410, 3xx sin redirección…) no se reintentan y se notifican como `Network` («error de red»), porque `FailureKind` no tiene variante para un estado HTTP y añadirla cambia la UI.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `classify_401_cdn_reintenta` | `info(401, None, false)` | `Retry` |
  | `classify_408_reintenta` | `info(408, None, true)` y `info(408, None, false)` | `Retry` en los dos |
  | `classify_estado_inesperado_falla_sin_reintento` (existente) | 204, 301, 400, 410 | `Fail(Network)` sin cambios |
  | `content_range_unidad_sin_distinguir_mayusculas` | `"BYTES 1-2/3"`, `"Bytes 100-199/*"` | `Ok(ContentRange { start: 1, end: 2, total: Some(3) })` y `Ok(ContentRange { start: 100, end: 199, total: None })` |
  | `unsatisfied_range_sin_distinguir_mayusculas` | `"BYTES */5"`, `"Bytes */1234"` | `Some(5)`, `Some(1234)` |
  | `content_range_prefijo_no_ascii_no_paniquea` | `"ñytes 1-2/3"`, `"bytes"`, `"bytesX1-2/3"`, `"bytesñ1-2/3"` (la `ñ` ocupa los bytes 5-6); en `parse_unsatisfied_range`: `"bÿtes */5"`, `"bytesé*/5"` (la `é` ocupa los bytes 5-6) | `Err(InvalidContentRange)` en los cuatro de `parse_content_range`; `None` en los dos de `parse_unsatisfied_range` |
  | Tests existentes (`content_range_*`, `unsatisfied_range_*`, `classify_*`) | — | siguen en verde sin cambios |
- **TDD por mutación:** quitar `408` del brazo hace fallar `classify_408_reintenta`; volver a `strip_prefix` hace fallar los dos tests de mayúsculas; indexar con `&value[..6]` hace entrar en pánico `content_range_prefijo_no_ascii_no_paniquea` con las entradas cortas (`"bytes"`) y con las que cortan un carácter multibyte en el byte 6 (`"bytesñ1-2/3"`, `"bytesé*/5"`); en `"ñytes 1-2/3"` y `"bÿtes */5"` el byte 6 cae en frontera de carácter y no hay pánico. La variante `if value.len() < 6 { return None }` + `&value[..6]` solo la detectan las entradas que cortan un carácter (`"bytesñ1-2/3"`, `"bytesé*/5"`).

### T12 — `transfer.rs` y `retry.rs`: precondición, rama de construcción y esperas
- **Ficheros/módulos:** `crates/core/src/download/transfer.rs`, `crates/core/src/download/retry.rs` (tests).
- **Depende de:** —
- **Cubre:** CA12, CA13
- **Issues:** Closes #70 (nota de duración descartada), Refs #69 (puntos 1–3)
- **Subtareas:**
  - [x] T12.1 #69.3: `///` en `HttpFetcher::new`: el `Client` no debe tener timeout total (corta descargas largas); se usan `connect_timeout` y `read_timeout`, como en `src-tauri/src/commands/downloads.rs`. El cliente de `commands/hf.rs` (timeout total de 30 s) no sirve.
  - [x] T12.2 #69.1 y #69.2: tests.
  - [x] T12.3 #70: asertos de esperas.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `error_reqwest_no_filtra_url_firmada` (reforzado) | igual que hoy | antes de convertir, `error.to_string()` contiene `secreto123` (precondición); después, lo de hoy |
  | `url_invalida_falla_sin_reintento` (`transfer.rs`) | `spec.url = "no es una url"` | `failure(run(..)) == FailureKind::Network` (no `Ok(Interrupted)`) |
  | `url_invalida_no_reintenta` (`retry.rs`) | el mismo spec por `transfer_with_retry` | `Err(Failed(Network))` y `sleeper.slept_secs()` vacío |
  | `content_range_incoherente_reinicia_una_vez` (reforzado) | igual que hoy | además, `sleeper.slept_secs() == [1]` |
  | `content_range_incoherente_dos_veces_falla` (reforzado) | igual que hoy | además, `sleeper.slept_secs() == [1]` |
  | `progreso_reinicia_contador` (reforzado) | igual que hoy | además, `sleeper.slept_secs() == [1, 2, 4, 8, 1, 2, 4, 8]` |
- **TDD por mutación:** tratar `is_builder()` como transitorio hace fallar los dos tests de URL inválida; no poner a 0 el contador con progreso hace fallar `progreso_reinicia_contador`.
- **Nota:** los valores de espera se han comprobado contra `Attempts::record` y `RetryPolicy::delay_after`. Si el valor observado fuera otro, es un defecto: el developer se detiene y lo informa, sin ajustar el aserto.

### T13 — `disk.rs` en pares y comentario de `finalize_unit`
- **Ficheros/módulos:** `crates/core/src/download/disk.rs`, `crates/core/src/download/runner.rs` (`ensure_space`), `crates/core/src/download/verify.rs` (solo comentarios).
- **Depende de:** T8
- **Cubre:** CA12, CA13
- **Issues:** Closes #71, Closes #74
- **Subtareas:**
  - [x] T13.1 D11: `required_bytes(&[(&FileSpec, u64)])` y `ensure_space` con pares.
  - [x] T13.2 #74.2: extraer la elección de ruta de `Fs4DiskSpace::available` a una función pura `fn probe_path(path: &Path) -> &Path` (privada del módulo), que devuelve el primer ancestro existente de `path` o, si no hay ninguno, la propia `path`. `available` pasa a ser `fs4::available_space(probe_path(path))`. Es un refactor equivalente: el comportamiento no cambia. La rama `unwrap_or(path)` se prueba sobre `probe_path` y no sobre `Fs4DiskSpace`, porque en Windows `fs4` resuelve el volumen con `GetVolumePathNameW`, que acepta rutas relativas inexistentes (usa el volumen del directorio actual) y devuelve `Ok`; un test de `Err` sobre `available` o `check_space` no es portable. El último ancestro de una ruta relativa es `Path::new("")`, y `Path::new("").exists()` es `false` en Windows y en POSIX (`metadata("")` falla), así que nunca se elige como ancestro existente; un test lo fija.
  - [x] T13.3 #71: el comentario de `finalize_unit` dice que la comprobación explícita existe porque `rename` sobreescribe un destino existente **en todas las plataformas** (POSIX y Windows), y documenta como limitación la carrera entre `try_exists` y `rename` (otro proceso puede crear el destino en medio); `hard_link` + borrado no sirve como alternativa porque FAT/exFAT no admiten enlaces duros.
- **Tests unitarios** (en `disk.rs`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `required_sin_parciales`, `required_descuenta_part`, `required_ignora_verificados_y_preexistentes`, `required_part_mayor_que_esperado_satura` (adaptados a pares) | los mismos datos como `(&file, bytes)` | los mismos valores de hoy |
  | `required_pares_con_estado_mixto` | `(Pending 10 GiB, 4 GiB)`, `(Verified 20 GiB, 0)`, `(Pending 5 GiB, 0)` | `11 811 160 064` |
  | `sonda_directorio_existente_es_el_mismo` | `probe_path(dir.path())`, con `dir` un `tempfile::tempdir()` | `== dir.path()` |
  | `sonda_ruta_inexistente_usa_el_ancestro` | `probe_path(&dir.path().join("a").join("b.gguf"))`, sin crear `a` | `== dir.path()` |
  | `sonda_relativa_sin_ancestro_es_la_ruta` | `probe_path(&Path::new("app-llama-037-no-existe").join("x"))`; precondición: `assert!(!Path::new("app-llama-037-no-existe").exists())` y `assert!(!Path::new("").exists())`. Solo lee, no crea nada | `== Path::new("app-llama-037-no-existe").join("x")` (la propia ruta, no `""`) |
  | Tests existentes de `runner.rs` (`sin_espacio_*`, `candidata_*`, `verificada_sin_fichero_*`) | — | siguen en verde sin cambios |
- **TDD por mutación:**
  - Desalinear los pares (sumar `expected_size` sin descontar) hace fallar `required_pares_con_estado_mixto`.
  - `probe_path` que devuelva siempre `path` hace fallar `sonda_ruta_inexistente_usa_el_ancestro`.
  - `probe_path` que tome el último ancestro (`ancestors().last()`, que es `""` en una ruta relativa) o que sustituya `unwrap_or(path)` por `unwrap_or(Path::new("."))` hace fallar `sonda_relativa_sin_ancestro_es_la_ruta`.
  - `probe_path` que devuelva el padre en lugar del primer ancestro existente (`path.parent()`) hace fallar `sonda_directorio_existente_es_el_mismo`.

### T14 — `store.rs`: `next_id`, tests reforzados y un solo `impl`
- **Ficheros/módulos:** `crates/core/src/download/store.rs`.
- **Depende de:** —
- **Cubre:** CA5, CA12, CA13
- **Issues:** Refs #78 (puntos 1, 2, 4 y 5)
- **Subtareas:**
  - [x] T14.1 D12 en `load` (dentro de la normalización, junto a `restore_as_paused`).
  - [x] T14.2 #78.5: un único bloque `impl JsonQueueStore` (refactor equivalente).
  - [x] T14.3 #78.2 y #78.4: tests reforzados.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `carga_ajusta_next_id_al_mayor_id` | `downloads.json` con `next_id: 2` y unidades con ids 1 y 7 | `load().next_id == 8` |
  | `carga_conserva_next_id_mayor` | `next_id: 10`, ids 1 y 2 | `10` |
  | `carga_next_id_cero_sin_unidades` | `next_id: 0`, sin unidades | `1` |
  | `carga_next_id_satura` | `next_id: 1`, una unidad con id `u64::MAX` | `u64::MAX` |
  | `carga_normaliza_activos_a_paused` (reforzado) | igual que hoy (`next_id: 5`, cuatro unidades) | `load()` es igual, entero, a `queue(5, [Paused, Paused, Paused, Completed])` (ficheros, ids y `next_id` incluidos) |
  | `no_persiste_token_ni_url_cdn` (reforzado) | igual que hoy | además, en el JSON parseado, las claves de `units[0].files[0]` son exactamente `{relative_path, url, dest, expected_size, sha256, status}` y `url` empieza por `https://huggingface.co/` |
  | Tests existentes de `store.rs` | — | siguen en verde |
- **TDD por mutación:** quitar el ajuste hace fallar `carga_ajusta_next_id_al_mayor_id`; usar `+ 1` sin saturar hace entrar en pánico `carga_next_id_satura` (en debug).

### T15 — Escritura atómica con `sync_all` y `.bak` que no falla en silencio
- **Ficheros/módulos:** `crates/core/src/persist.rs` (nuevo), `crates/core/src/lib.rs` (solo `pub(crate) mod persist;`), `crates/core/src/download/store.rs`, `crates/core/src/runtime/state.rs`.
- **Depende de:** T14
- **Cubre:** CA6, CA13
- **Issues:** Closes #78
- **Subtareas:**
  - [x] T15.1 D13: `persist::write_atomic` y su uso en los dos `save`.
  - [x] T15.2 D13: los dos `load` propagan el error de la copia a `.bak`; se reescriben los comentarios «La copia es un auxilio de diagnóstico…» y la doc de `load`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `escritura_atomica_crea_directorio_y_no_deja_temporal` (`persist.rs`) | `dir` inexistente dentro de `tempfile`; `write_atomic(dir, "f.tmp", "f.json", b"uno")` | `f.json` contiene `uno`; `f.tmp` no existe |
  | `escritura_atomica_reemplaza` (`persist.rs`) | dos escrituras, `b"uno"` y `b"dos"` | `f.json` contiene `dos` |
  | `escritura_atomica_falla_si_el_destino_es_directorio` (`persist.rs`) | `f.json` es un directorio no vacío | `Err(_)` y el directorio sigue existiendo con su contenido |
  | `bak_fallido_es_error` (`store.rs`) | `downloads.json` = `{no json`; `downloads.json.bak` es un directorio no vacío | `load()` es `Err(DownloadError::Io(_))`; `downloads.json` sigue siendo `{no json` |
  | `bak_fallido_es_error` (`runtime/state.rs`) | `runtime.json` = `{`; `runtime.json.bak` es un directorio no vacío | `load()` es `Err(_)` con la variante de E/S de `RuntimeError`; `runtime.json` sigue siendo `{` |
  | Tests existentes (`guardado_atomico_no_deja_tmp`, `json_corrupto_se_aparta`, `estado_guardado_atomico`, los de `.bak` de `runtime/state.rs`…) | — | siguen en verde sin cambios |
- **Nota:** `sync_all` no es observable en un test; se comprueba en revisión.
- **TDD por mutación:** volver a `let _ = fs::copy(...)` hace fallar los dos `bak_fallido_es_error`.

### T16 — Limpieza acotada a destinos coherentes y aserto pendiente
- **Ficheros/módulos:** `crates/core/src/download/manager/cleanup.rs`, `crates/core/src/download/manager/orders.rs` (tests).
- **Depende de:** T2
- **Cubre:** CA4, CA12, CA13
- **Issues:** Closes #86, Closes #88
- **Subtareas:**
  - [x] T16.1 D14: `is_trusted_dest` y su uso en `doomed_paths`.
  - [x] T16.2 #88: aserto del directorio bloqueante.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `destino_coherente_se_borra` (`cleanup.rs`) | unidad `Failed` `org/model`, `relative_path` `Q4/m.gguf`, `dest = tmp/org/model/Q4/m.gguf` con `.part` | `doomed_paths` es exactamente `[part_path(dest)]` |
  | `destino_en_otra_carpeta_no_se_borra` (`cleanup.rs`) | igual, con `dest = tmp/otra/Q4/m.gguf` | `doomed_paths` vacío |
  | `destino_relativo_no_se_borra` (`cleanup.rs`) | `dest = org/model/m.gguf` (relativa) | vacío |
  | `relativa_insegura_no_se_borra` (`cleanup.rs`) | `relative_path = "../m.gguf"`, `dest = tmp/org/model/../m.gguf` | vacío |
  | `relativa_no_gguf_no_se_borra` (`cleanup.rs`) | `relative_path = "notas.txt"`, `dest = tmp/org/model/notas.txt` con `.part` | vacío |
  | `repo_invalido_no_se_borra` (`cleanup.rs`) | `repo_id = "org/.."`, `dest` coherente con él | vacío |
  | `quitar_fallida_con_destino_fuera_no_borra` (`orders.rs`) | unidad `Failed` cuyo fichero `Verified` tiene `dest` en `tmp/otra/m.gguf`, con el final escrito y sin `.part` | `remove` es `Ok`; la lista queda vacía; el final sigue en disco con su contenido |
  | `cancelar_con_destino_fuera_no_borra` (`orders.rs`) | unidad `Paused` con `dest` en `tmp/otra/m.gguf` y `.part` de 100 bytes | `cancel` es `Ok`; estado `Cancelled`; el `.part` sigue con 100 bytes |
  | `quitar_cancelada_conserva_unidad_si_falla_borrado` (reforzado) | igual que hoy | además, `blocker.is_dir()` y `blocker.join("resto")` existe con contenido `x` |
  | Tests existentes de `cleanup.rs` y `orders.rs` | — | siguen en verde sin cambios (todos usan `env.file`, coherente con `org/model`) |
- **TDD por mutación:** quitar cada una de las cuatro condiciones de `is_trusted_dest` hace fallar su test; no llamar a `is_trusted_dest` hace fallar los dos de `orders.rs`.

### T17 — Texto del plan 006
- **Ficheros/módulos:** `docs/plans/006-gestor-descargas.md`.
- **Depende de:** T12
- **Cubre:** CA12, CA13
- **Issues:** Closes #69, Closes #81
- **Subtareas:**
  - [x] T17.1 #69.4: T5.4 describe lo implementado (`network_failure` descarta el `reqwest::Error` sin formatearlo); la tabla de T5 añade `url_invalida_falla_sin_reintento`; T6.2 precisa que los fallos de transporte se reintentan como `Interrupted` salvo los de construcción de la petición (`is_builder()`), que fallan con `Failed(Network)` por la conversión de T5.4.
  - [x] T17.2 #81.2: en Riesgos, el ejemplo `ſ`/`s` se sustituye por formas NFC/NFD (p. ej. `é` precompuesta frente a `e` + acento combinante) y se añade que ya hay nota en `dest_key` (T5).
- **Tests unitarios:** no aplica (solo documentación). El gate debe seguir en verde.

### T18 — Limpieza anclada a carpetas de modelos conocidas y regla mínima al borrar
- **Ficheros/módulos:**
  - T18.1: `crates/core/src/download/paths.rs`, `crates/core/src/download/manager/cleanup.rs`.
  - T18.2: `crates/core/src/config/settings.rs`.
  - T18.3: `crates/core/src/download/model.rs` (`DownloadUnit`), `crates/core/src/download/manager.rs`, `crates/core/src/download/manager/cleanup.rs`, `crates/core/src/download/manager/orders.rs`, `crates/core/src/download/store.rs` (tests), `crates/core/src/download/test_harness.rs` (`unit_of` y `ManagerDeps`), `src-tauri/src/lib.rs`, `src-tauri/src/commands/downloads.rs` (`production_state`), `src-tauri/src/commands/library.rs` (`apply_models_dir`, `library_set_models_dir` y su test), `src-tauri/src/commands/server.rs` (solo el test que llama a `downloads::production_state`).
- **Depende de:** T16
- **Cubre:** CA14, CA4, CA13
- **Issues:** ninguna (observaciones de la revisión de T16). El orchestrator puede citarlas en el comentario de cierre de #86.
- **Tamaño:** unas 400 líneas, la mayoría tests. Cada subtarea deja el gate en verde por sí sola, en el orden T18.1 → T18.2 → T18.3. Si el diff supera ~300 líneas, el orchestrator hace un commit por subtarea.
- **Subtareas:**
  - [x] T18.1 D15.6 y D15.7: `join_without_traversal` en `paths.rs` y `is_safe_component` reescrita sobre `is_traversal_free` (refactor equivalente). En `cleanup.rs`, `is_trusted_dest` usa `join_without_traversal` en lugar de `safe_join`, y `delete_unit_files` borra con `remove_stale`.
  - [x] T18.2 D15.1: `previous_models_dirs` en `Settings`, registro en `SettingsStore::set_models_dir` y accesor `previous_models_dirs()`.
  - [ ] T18.3 D15.2 a D15.5: `DownloadUnit::models_dir`; `enqueue` con una sola lectura de la carpeta; `ModelsDirs`, `set_models_dir(current, previous)` y `cleanup_dirs`; `allowed` en `delete_unit_files`, `doomed_paths` e `is_trusted_dest`, con la base guardada o inferida. `unit_of` y los demás constructores de tests ponen `models_dir: None`, que es el caso de unidad antigua. Cableado en `src-tauri`. Los tests existentes que llaman a `set_models_dir(dir)` pasan a `set_models_dir(dir, vec![<carpeta inicial>])` sin cambiar sus asertos.
- **Tests unitarios.** Notación: `T = tempfile::tempdir()`; `A = T.join("A")` y `B = T.join("B")` (no hace falta crearlas salvo que se diga); `R(base, rel) = base.join("org").join("model")` más cada segmento de `rel` con `Path::join`; `P(x) = part_path(x)`. Los tests de `doomed_paths` no crean ficheros. Unidad `Failed(Network)` de `org/model` con un solo fichero `Pending` salvo que se diga otra cosa; `doomed` llama a `doomed_paths(unit, &[unit], Scope::Everything, allowed)`.

  **T18.1** (`paths.rs`, `cleanup.rs`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `sin_recorrido_acepta_nombres_que_d1_rechaza` (`paths.rs`) | `join_without_traversal(Path::new("base"), rel)` con `rel` ∈ {`a?b.gguf`, `a*b.gguf`, `CON.gguf`, `x.gguf.`, `Q8 /m.gguf`, `a\tb.gguf`, `Q4/a<b.gguf`} | cada uno `Some(base` + segmentos de `rel` con `Path::join)` |
  | `sin_recorrido_rechaza_recorrido` (`paths.rs`) | `rel` ∈ {`../m.gguf`, `a/../m.gguf`, `./m.gguf`, `a/./m.gguf`, `a//m.gguf`, `m.gguf/`, `/m.gguf`, `""`, `a\\m.gguf`, `C:m.gguf`, `x/C:/m.gguf`} | todos `None` |
  | Tests existentes de `safe_join` | — | siguen en verde sin cambios (`a?b.gguf` sigue dando `Err(UnsafePath)`) |
  | `nombre_que_d1_rechaza_en_la_base_se_borra` (`cleanup.rs`) | dos casos, `rel = "Q4/a?b.gguf"` y `rel = "CON.gguf"`, con `dest = R(T, rel)`, sin base guardada y `allowed = [T]` | `doomed == [P(dest)]` en los dos |
  | `recorrido_en_la_base_no_se_borra` (`cleanup.rs`) | `rel = "Q4/../m.gguf"`, `dest = R(T, rel)`; `allowed = [T]` | `doomed` vacío |
  | `borrado_de_nombre_no_admitido_es_ok` (`cleanup.rs`) | `remove_stale(&T.join(format!("{}.gguf.part", "a".repeat(300))))` | `Ok(())`. En macOS el sistema responde `InvalidFilename` (nombre de más de 255 bytes); en Windows puede ser `NotFound` o `InvalidFilename`, y las dos dan `Ok` |
  | `borrado_de_directorio_no_vacio_es_error` (`cleanup.rs`) | `T/x.part` es un directorio con un fichero dentro; `remove_stale(&T.join("x.part"))` | `Err(DownloadError::Io(_))` y el directorio sigue con su fichero |
  | Tests existentes de `cleanup.rs` y `orders.rs` | — | siguen en verde sin cambiar sus asertos |

  **T18.2** (`settings.rs`; `M = T.join("models")`, el por defecto con `local_data_dir = T`; `X = T.join("x")` e `Y = T.join("y")`, creadas):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `cambiar_carpeta_registra_la_anterior` | ajustes nuevos; `set_models_dir(X)`; recarga | `models_dir() == X`; `previous_models_dirs() == [M]`, en memoria y tras recargar |
  | `dos_cambios_registran_las_dos` | `set_models_dir(X)`, `set_models_dir(Y)` | `previous_models_dirs() == [M, X]` |
  | `volver_a_una_anterior_la_quita_de_anteriores` | crea `M`; `set_models_dir(X)`, `set_models_dir(M)` | `models_dir() == M`; `previous_models_dirs() == [X]` |
  | `misma_carpeta_no_se_registra` | `set_models_dir(X)` dos veces | `previous_models_dirs() == [M]` |
  | `anterior_repetida_no_se_duplica` | `set_models_dir(X)`, `set_models_dir(Y)`, `set_models_dir(X)`, `set_models_dir(Y)` | `previous_models_dirs() == [M, X]` (no cubre la comprobación de duplicados: con la lógica normal la lista nunca contiene la carpeta efectiva) |
  | `anteriores_editadas_a_mano_no_se_duplican` | `settings.json` = `{"schema": 1, "models_dir": X, "previous_models_dirs": [M, X]}` (escrito con `serde_json::json!`); `set_models_dir(Y)` | `previous_models_dirs() == [M, X]` (sin la comprobación saldría `[M, X, X]`) |
  | `cambio_rechazado_no_registra` | `set_models_dir(T.join("no-existe"))` | `Err(InvalidModelsDir("no existe"))`; `previous_models_dirs()` vacío; no existe `settings.json` |
  | `ajustes_antiguos_sin_anteriores` | `settings.json` = `{"schema": 1, "models_dir": X}` (escrito con `serde_json::json!`) | `models_dir() == X`; `previous_models_dirs()` vacío; no existe `settings.json.bak` |
  | Tests existentes de `settings.rs` | — | siguen en verde sin cambios |

  **T18.3** (`cleanup.rs`, `manager.rs`, `store.rs`, `orders.rs`, `library.rs`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `base_guardada_vigente_se_borra` (`cleanup.rs`) | base `Some(A)`; `rel = "Q4/m.gguf"`, `dest = R(A, rel)`; `allowed = [A]` | `doomed == [P(dest)]` |
  | `base_guardada_anterior_se_borra` (`cleanup.rs`) | igual, con `allowed = [B, A]` | `doomed == [P(dest)]` |
  | `base_guardada_no_permitida_no_se_borra` (`cleanup.rs`) | base `Some(A)`, `dest = R(A, "m.gguf")`; `allowed = [B]` | `doomed` vacío |
  | `base_guardada_distinta_del_destino_no_se_borra` (`cleanup.rs`) | base `Some(A)`, `dest = R(B, "m.gguf")`; `allowed = [A, B]` | `doomed` vacío (la base inferida, `B`, está permitida, pero manda la guardada) |
  | `unidad_sin_base_dentro_de_las_permitidas_se_borra` (`cleanup.rs`) | base `None`, `dest = R(A, "Q4/m.gguf")`; `allowed = [A]` | `doomed == [P(dest)]` |
  | `unidad_sin_base_fuera_de_las_permitidas_no_se_borra` (`cleanup.rs`) | base `None`, `dest = R(A, "m.gguf")`; `allowed = [B]` | `doomed` vacío |
  | `sin_carpetas_permitidas_no_se_borra` (`cleanup.rs`) | base `Some(A)`, `dest = R(A, "m.gguf")`; `allowed = []` | `doomed` vacío |
  | `base_con_otras_mayusculas_no_se_borra` (`cleanup.rs`) | base `Some(T.join("Modelos"))`, `dest = R(T.join("Modelos"), "m.gguf")`; `allowed = [T.join("modelos")]` | `doomed` vacío |
  | `base_con_separador_final_equivale` (`cleanup.rs`) | base `Some(A)`, `dest = R(A, "m.gguf")`; `allowed = [A.join("")]` (con separador final) | `doomed == [P(dest)]` |
  | `base_verbatim_no_equivale` (`cleanup.rs`, `#[cfg(windows)]`) | `V` = `\\?\` seguido de `A` (`OsString` con `push`); base `Some(V)`, `dest = R(V, "m.gguf")`; `allowed = [A]` | `doomed` vacío |
  | Tests existentes de `cleanup.rs` (`destino_*`, `relativa_*`, `repo_invalido_*`) | `allowed = [T]` | los mismos asertos de hoy |
  | `enqueue_guarda_la_carpeta_base` (`manager.rs`) | `Harness::new()`; `enqueue(["m.gguf"])` | `last_saved().units[0].models_dir == Some(dir)` |
  | `enqueue_tras_cambio_guarda_la_nueva_base` (`manager.rs`) | `set_models_dir(other, vec![dir])`; `enqueue(["m.gguf"])` | `units[0].models_dir == Some(other)` y `units[0].files[0].dest == R(other, "m.gguf")` |
  | `carga_unidad_sin_carpeta_base` (`store.rs`) | `downloads.json` con una unidad sin la clave `models_dir` | `load()` es `Ok`; `units[0].models_dir == None`; no existe `downloads.json.bak` |
  | `guarda_y_carga_la_carpeta_base` (`store.rs`) | `save` de una cola con una unidad con `models_dir: Some(T.join("m"))`; `load` | la cola cargada es igual, entera, a la guardada (salvo la normalización a `Paused` si la unidad es activa: se usa una unidad `Completed`) |
  | `unidad_sin_base_no_escribe_la_clave` (`store.rs`) | `save` de una unidad con `models_dir: None` | en el JSON parseado, `units[0]` no tiene la clave `models_dir` |
  | `cancelar_tras_cambiar_de_carpeta_borra_en_la_anterior` (`orders.rs`) | unidad `Paused` con `env.file("m.gguf", ..)`, `models_dir: Some(dir)` y `.part` de 100 bytes; `other` es otro `tempdir`; `set_models_dir(other, vec![dir])`; `cancel` | `Ok`; estado `Cancelled`; el `.part` no existe |
  | `cancelar_con_carpeta_no_registrada_no_borra` (`orders.rs`) | igual, con `set_models_dir(other, vec![])` | `Ok`; estado `Cancelled`; el `.part` sigue con 100 bytes |
  | `quitar_fallida_antigua_con_interrogacion_borra_el_part` (`orders.rs`, `#[cfg(not(windows))]`) | unidad `Failed` sin base, `relative_path = "a?b.gguf"`, `dest = R(dir, "a?b.gguf")`, con su `.part` escrito | `remove` es `Ok`; lista vacía; el `.part` no existe |
  | `quitar_fallida_antigua_con_interrogacion_en_windows` (`orders.rs`, `#[cfg(windows)]`) | la misma unidad, sin ficheros en disco (Windows no puede crearlos) | `remove` es `Ok`; lista vacía |
  | `set_models_dir_valido_guarda_y_actualiza_el_gestor` (`library.rs`, reforzado) | igual que hoy; el cierre registra `(dir, previous)` | `applied == vec![(chosen, vec![base.join("models")])]` y los demás asertos de hoy |
  | `set_models_dir_invalido_no_cambia_el_gestor` (`library.rs`) | igual que hoy, con el cierre de dos argumentos | los asertos de hoy |
  | Tests existentes de `manager.rs` (`enqueue_usa_el_directorio_nuevo`, `cambiar_directorio_no_toca_unidades_existentes`), `orders.rs`, `runner.rs` y `store.rs` | — | siguen en verde sin cambiar sus asertos (todas sus unidades son antiguas, sin base, y su `dest` cuelga de la carpeta inicial) |
- **TDD por mutación:**
  - En `is_trusted_dest`, usar `safe_join` en lugar de `join_without_traversal` hace fallar `nombre_que_d1_rechaza_en_la_base_se_borra` y `quitar_fallida_antigua_con_interrogacion_borra_el_part`.
  - Que `join_without_traversal` acepte `..` o `.` hace fallar `sin_recorrido_rechaza_recorrido` y `recorrido_en_la_base_no_se_borra`; que acepte `:` hace fallar `sin_recorrido_rechaza_recorrido` (`C:m.gguf`).
  - Quitar la comprobación de `allowed` hace fallar `base_guardada_no_permitida_no_se_borra`, `unidad_sin_base_fuera_de_las_permitidas_no_se_borra`, `sin_carpetas_permitidas_no_se_borra` y `cancelar_con_carpeta_no_registrada_no_borra`.
  - Usar siempre la base inferida, sin mirar la guardada, hace fallar `base_guardada_distinta_del_destino_no_se_borra`.
  - Tratar una unidad sin base como no borrable hace fallar `unidad_sin_base_dentro_de_las_permitidas_se_borra` y los tests existentes de `orders.rs` que borran.
  - Comparar rutas como cadenas (`as_os_str()`) hace fallar `base_con_separador_final_equivale`; compararlas sin distinguir mayúsculas hace fallar `base_con_otras_mayusculas_no_se_borra`.
  - Que `cleanup_dirs` devuelva solo `current` hace fallar `cancelar_tras_cambiar_de_carpeta_borra_en_la_anterior`; que `set_models_dir` del gestor ignore `previous` hace fallar el mismo test.
  - No registrar la anterior en `set_models_dir` de los ajustes hace fallar `cambiar_carpeta_registra_la_anterior`; no quitar la nueva de la lista hace fallar `volver_a_una_anterior_la_quita_de_anteriores`; no comprobar duplicados hace fallar `anteriores_editadas_a_mano_no_se_duplican`; registrar aunque sea la misma carpeta hace fallar `misma_carpeta_no_se_registra`.
  - Que `apply_models_dir` pase una lista vacía hace fallar el refuerzo de `set_models_dir_valido_guarda_y_actualiza_el_gestor`.
  - Tratar `InvalidFilename` como error en `remove_stale` hace fallar `borrado_de_nombre_no_admitido_es_ok` en macOS y `quitar_fallida_antigua_con_interrogacion_en_windows` en Windows. Tratar todo error como éxito hace fallar `borrado_de_directorio_no_vacio_es_error`.
- **Notas:**
  - La lectura única de la carpeta en `enqueue` (D15.2) no se puede provocar de forma determinista en un test; se comprueba en revisión.
  - Si en Windows `quitar_fallida_antigua_con_interrogacion_en_windows` da un error distinto de `InvalidFilename` o `NotFound`, es un defecto del diseño: el developer se detiene y lo informa sin cambiar el aserto.

## Fuera de alcance

- Soporte de proyectores multimodales (mmproj): feature #60.
- `FailureKind::UnexpectedStatus(u16)` y su texto en la UI (#68.3, ver Contexto).
- Normalización NFC/NFD de `dest_key` (#80.1).
- Cambiar el cerrojo de la cola a `std::sync::Mutex` (#80.5).
- Quitar el reloj real del tope de seguridad de `Harness::finished`/`wait_until` (#83.2).
- Evitar el doble hash de una parte descargada y no persistida (#83.6).
- Resolver enlaces simbólicos o *junctions* dentro de la carpeta de modelos, o canonicalizar rutas, al decidir qué se borra (D15.5 compara las rutas tal cual).
- Registrar como anteriores las carpetas de modelos que se dejaron antes de T18: no constan en ningún sitio fiable (ver Preguntas abiertas).
- Podar o limitar la lista `previous_models_dirs`, o mostrarla en la UI.
- Revalidar `downloads.json` entero al cargar (solo se ajusta `next_id` y se acota el borrado).
- Aplicar `write_atomic` a otros almacenes (`config/settings.rs`, índice de la biblioteca, perfiles).
- Cambios en la UI. En `src-tauri`, solo el cableado de T18.3 (`lib.rs`, `commands/downloads.rs`, `commands/library.rs` y el test de `commands/server.rs`).

## Riesgos

| Riesgo | Mitigación |
|---|---|
| D1 rechaza un fichero real de HF con `?`, `*`, `"`, `|`, `<`, `>`, un nombre reservado o un punto final. | Windows no puede crearlo de todas formas: hoy falla tarde, a mitad de descarga. El error llega al usuario al encolar (`ruta de fichero no permitida`). Los nombres GGUF de HF siguen el patrón `nombre-Qx_y.gguf`. |
| D2 rompe la descarga de un modelo de texto cuyo nombre empiece por `mtp` o contenga `imatrix`. | Es la regla que ya aplica la ficha: esa variante ni siquiera se ofrece en la UI. Un filtro único evita que las dos reglas se separen. |
| D13 impide arrancar la app si `downloads.json` está corrupto y no se puede escribir el `.bak`. | Es la misma consecuencia que ya tiene cualquier otro fallo de lectura de ese fichero, y protege la cola del usuario de un `save` que la destruiría. Alternativa en Preguntas abiertas. |
| D14 deja ficheros sin borrar en un caso legítimo que no encaje con la estructura. | Todo `dest` creado por `build_files` es `models_dir/<owner>/<name>/<relative_path>` por construcción, y `set_models_dir` no cambia los ya persistidos. Los tests de `orders.rs` cubren cancelar y quitar en los dos sentidos. |
| D9 cambia la velocidad mostrada respecto a hoy. | La primera y la última muestra de la ventana siguen siendo instantes reales; `reporter_ca1_10mib` (±1 %) y `velocidad_*` siguen en verde sin tocar sus asertos. |
| El test de `localhost` de T1 depende de cómo resuelva el sistema (`::1` antes que `127.0.0.1`). | `reqwest` prueba las direcciones en orden y wiremock escucha en `127.0.0.1`. Si fallara en CI, el developer lo anota y se valora usar `Location` con `127.0.0.1` y otro puerto, que es lo que ya cubre el test actual. |
| El pánico provocado en T6 contamina un `Mutex` del banco de pruebas. | `HookedSink` registra el evento y suelta el cerrojo antes de llamar al hook, y `ProgressEmitter::emit` corre fuera del cerrojo de su estado. |
| D15 deja sin limpiar las unidades antiguas que viven en una carpeta abandonada antes de T18. | Es el comportamiento conservador pedido: esa carpeta no consta en los ajustes. Afecta solo a quien cambió de carpeta antes de esta versión y cancela o quita después una unidad de la carpeta vieja. Alternativa en Preguntas abiertas (P7). |
| Un `settings.json` editado a mano añade carpetas arbitrarias a `previous_models_dirs`. | `settings.json` ya es el ancla de confianza: quien lo edita puede apuntar `models_dir` a cualquier carpeta. Además se sigue exigiendo `<carpeta>/<owner>/<name>/<relative_path>.gguf` sin recorrido. |
| La regla mínima de D15.6 borra en Windows un nombre que Win32 normaliza (punto o espacio final en una carpeta) o trata como dispositivo (`CON.gguf`). | Solo puede venir de una unidad guardada antes de D1. `dest_key` recorta puntos y espacios finales, así que el destino normalizado de otra unidad viva sigue protegido. Para nombres reservados, alternativa en Preguntas abiertas (P8). |
| El sistema devuelve al borrar un error distinto de `NotFound`/`InvalidFilename` para un nombre inválido y la unidad no se puede quitar. | `quitar_fallida_antigua_con_interrogacion_en_windows` lo detecta en Windows (CI con `windows-latest`). El developer se detiene si aparece otro error. |
| Las rutas guardadas y las de los ajustes difieren solo en forma (mayúsculas, prefijo `\\?\`). | En el flujo normal salen del mismo `PathBuf` (D15.5). Una diferencia solo deja el fichero sin borrar; nunca borra de más. |

## Preguntas abiertas

> **Resueltas (2026-12-15):** el usuario aprobó el plan con las cinco propuestas por defecto.

1. **#78.3 (D13): ¿error o arranque limpio si falla la copia a `.bak`?** Propuesta por defecto: devolver el error, como ya se hace con cualquier otro fallo de lectura, para no perder la cola. Alternativa: dejar el arranque limpio como hoy y solo añadir `sync_all` (entonces se documenta y #78.3 se cierra en parte descartado).
2. **#86.1 (D14): ¿coherencia estructural o `models_dir` vigente?** Propuesta por defecto: coherencia estructural (`…/<owner>/<name>/<relative_path>`, absoluta, `.gguf`), porque `set_models_dir` puede cambiar el directorio con unidades ya encoladas en el anterior. Alternativa: exigir además que `dest` cuelgue del `models_dir` vigente; más estricto, pero cancelar o quitar una unidad encolada antes de cambiar de carpeta dejaría sus ficheros sin borrar.
3. **#62 (D1): ¿se rechazan también `< > " | ? *`?** La issue solo pide reservados y finales; D1 añade los caracteres que Windows prohíbe y los de control (estos los exige #80.3). Propuesta por defecto: sí, por la misma razón de errores tardíos. Alternativa: solo reservados, finales y controles.
4. **Descartes (c):** ¿se aceptan #80.5 (cerrojo `std`), #83.2 (reloj real como tope de seguridad del banco de pruebas) y #68.3 (documentar en lugar de una variante nueva) como descartes justificados para cerrar #80, #83 y #68? Propuesta por defecto: sí. Si no, cada punto pasa a una issue nueva y la tarea correspondiente usa `Refs` en lugar de `Closes`.
5. **#80.4 (D3):** ¿se acepta que `PartRequest` conserve campos públicos (la validación pasa a `UnitRequest::new`) para no reescribir los constructores de tests de `test_harness.rs`? Propuesta por defecto: sí.

> **Nuevas por T18 (D15), pendientes del usuario.** La P2 queda superada por D15: el borrado ya no acepta cualquier base coherente, solo las carpetas conocidas.

6. **¿Se mantiene la base guardada por unidad?** Con la inferencia de D15.4 es redundante para la seguridad: la base guardada y la inferida coinciden siempre que el borrado está permitido, y lo que protege es exigir que la base sea una carpeta conocida. La base guardada aporta trazabilidad en `downloads.json` y deja de depender de la profundidad de `relative_path` para las unidades nuevas. Propuesta por defecto: mantenerla, como decidió el usuario. Alternativa: solo inferir; T18.3 no tocaría `DownloadUnit`, `enqueue` ni los tests de `store.rs` (unas 60 líneas menos).
7. **¿La carpeta por defecto cuenta siempre como conocida?** `default_models_dir` es una carpeta propia de la app, no una ruta arbitraria. Propuesta por defecto: no; solo cuentan la vigente y las registradas. Alternativa: `cleanup_dirs` incluye siempre `default_models_dir(local_data_dir)`, y así se limpian también las unidades antiguas de quien dejó la carpeta por defecto antes de T18. Exige pasar `local_data_dir` o esa ruta al gestor.
8. **Windows y la regla mínima.** En Windows, un fichero cuyo nombre rechaza D1 no puede existir, así que no limpiarlo no pierde nada. Propuesta por defecto: la regla mínima en todas las plataformas, como decidió el usuario, más `remove_stale` (D15.7). Alternativa: en Windows (`cfg!(windows)`), la limpieza aplica además las reglas de D1. Evita tocar rutas que Win32 normaliza o trata como dispositivo, pero hace que `doomed_paths` dé un resultado distinto según la plataforma.
9. **`:` en la regla mínima (D15.6).** No está en la lista del usuario. Se añade porque en Windows es un prefijo de unidad, y no hay unidades antiguas que lo tengan: antes de D1 ya se rechazaba. Propuesta por defecto: rechazarlo. Alternativa: lista literal (`..`, `.`, separadores y segmentos vacíos).
