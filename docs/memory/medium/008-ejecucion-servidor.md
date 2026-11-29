---
schema: memoria-plan/2
plan: 008-ejecucion-servidor
estado: abierto
---

# Memoria del plan 008-ejecucion-servidor

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a2132748be68f9acf | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 perfil de modelo (tipos, defaults, validate) en config/profile.rs con 24 tests, gate verde
- C1 · reviewer · T1 perfil de modelo conforme al plan; 24 tests de la tabla presentes, gate verde; solo menores

### Decisiones

- **aritmetica-u128-sin-desborde** — block_count+1 con saturating_add y ctx máximo u32::MAX si falta context_length (C1)
- **fuera-de-alcance-respetado** — los rangos y defaults siguen T1.3 y la decisión 3 al pie de la letra; NaN e infinito en temperature/top_p dan error (C1)

### Errores

- **condicion-sin-test** — sin test los topes batch_size>65536, temperature>2.0, top_p<0 ni los límites aceptados ctx==context_length y plantilla de 64 caracteres (menor) (C1)
- **limitacion-documentada** — context_length<128 (o 0 por metadatos corruptos) produce un default_profile que validate rechaza y ningún ctx_size válido (menor, diseño del plan) (C1)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | ab01387a5ae36c17f | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 almacén de perfiles ProfileStore sobre json_file con 14 tests, gate verde
- C1 · reviewer · T2 ProfileStore sobre json_file revisado; 14 tests, gate verde, sin blocker ni major

### Decisiones

- **refactor-equivalente** — save/remove clonan el fichero, persisten y solo entonces sustituyen la copia en memoria (C1)
- **renombrado-final-atomico** — persistir antes de tocar la memoria; el test de fallo al guardar caza el orden inverso pese a no haber TDD en rojo (C1)

### Errores

- **condicion-sin-test** — minor: #[serde(default)] de ProfilesFile (profiles.rs:15) sin test que lo ejerza (C1)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a6e352bd5987ab91b | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 implementada: build_args y endpoint_url en server/args.rs con 11 tests, gate verde
- C1 · reviewer · T3 aprobada; build_args y endpoint_url fieles al plan, 11 tests de la tabla con asertos exactos, gate verde

### Decisiones

- **fuera-de-alcance-respetado** — push_pair con Into<OsString> para que la ruta del modelo sea un solo argumento sin pasar por texto (C1)
- **refactor-equivalente** — imports del modulo de tests redundantes con use super::* aceptados como minor, sin cambio de comportamiento (C1)

### Errores

- (ninguno)

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a5445bd3942f9f55a | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | aab0a73299720e0e7 | verde | APPROVED |

### Resúmenes

- C1 · developer · T4 health.rs con parse_health, trait HealthProbe y HttpHealthProbe (no_proxy, timeout 2 s, with_base para tests wiremock)
- C1 · reviewer · T4 health correcto y gate verde, pero la rama de produccion de HttpHealthProbe (URL con el puerto, no_proxy, timeout) no la ejercita ningun test
- C2 · developer · T4 ciclo 2: HttpHealthProbe sin with_base; tests de sonda ejercen la URL de produccion con server.address().port()
- C2 · reviewer · T4 ciclo 2 resuelve los hallazgos: sin with_base, las sondas usan new() contra el puerto del MockServer y ejercitan la URL de produccion; gate verde

### Decisiones

- **aserto-por-identidad** — Los tests usan HttpHealthProbe::new() contra el puerto del MockServer, asi cubren URL, no_proxy y timeout reales (C1, C2)
- **fuera-de-alcance-respetado** — with_base fija la URL base e ignora el puerto; new() construye http://127.0.0.1:{port}/health (C1)
- **refactor-equivalente** — eliminar with_base deja una sola ruta de construccion de URL, cubierta por los tests de sonda y sonda_puerto_cerrado (C2)

### Errores

- **codigo-muerto** — health.rs:65 with_base es API publica solo usada por tests y su probe ignora el argumento port (C1)
- **condicion-sin-test** — La rama de URL de produccion de la sonda no la ejecutaba ningun test (with_base la esquivaba) (C1, C2)

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | ad67c046db658eb12 | verde | APPROVED |

### Resúmenes

- C1 · developer · T5 máquina de estados pura del servidor (state.rs) con 16 tests del plan
- C1 · reviewer · T5 maquina de estados pura conforme al plan; 16 tests de la tabla, gate verde; solo menores

### Decisiones

- **fuera-de-alcance-respetado** — tests json_*_para_la_ui se quedan en T11 como indica el plan (C1)
- **limitacion-documentada** — Error no admite Fail ni StopRequested: encaja con T10.2 (Start antes del puerto); T10 mata tras Fail sin StopRequested (C1)

### Errores

- **aserto-debil** — cargando_proceso_termina usa contains('a'), que ya cumple la cabecera "llama-server" (C1)
- **limitacion-documentada** — la doc de transition no explica desde que estados se admite Fail (C1)

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | ab4b8c978bae48560 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | a8094d1e1fd65ca47 | verde | APPROVED |

### Resúmenes

- C1 · developer · T6 LogBuffer acotado (logs.rs) con 11 tests, gate verde
- C1 · reviewer · LogBuffer correcto y gate verde, pero el test UTF-8 no ejercita el retroceso a límite de carácter
- C2 · developer · T6 ciclo 2: test de retroceso a límite de carácter (límite 10) y reexport de logs en server/mod.rs
- C2 · reviewer · ciclo 2 de T6; el nuevo test con límite 10 ejercita el retroceso a límite de carácter y los reexports están añadidos; gate verde

### Decisiones

- **aserto-por-identidad** — trunca_retrocede_a_limite_de_caracter compara con "ééé…" exacto y falla si se quita el bucle is_char_boundary (C2)
- **deuda-aceptada-usuario** — los minor max_line_bytes<3 y capacity==0 van a la issue de menores del orchestrator (C2)
- **fuera-de-alcance-respetado** — clear conserva next_seq y pone dropped a 0, sin API extra para tests (C1)
- **limite-incluye-elipsis** — Se acepta que max_line_bytes cuente los 3 bytes de la elipsis (C1)

### Errores

- **aserto-debil** — El test con límite 11 no ejercitaba el retroceso a frontera de carácter (C2)
- **condicion-sin-test** — trunca_sin_partir_utf8 con límite 11 deja end=8 (frontera válida); quitar el bucle is_char_boundary no rompe ningún test (C1)
- **limite-incumplido** — con max_line_bytes < 3 la línea truncada mide 3 bytes y supera el máximo (minor) (C1)
- **reexport-ausente** — mod.rs no reexporta LogBuffer/LogLine/Stream a diferencia de args, health y state (minor) (C1)

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a396563fc29f6fec2 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | aef0e664ca09f9773 | verde | APPROVED |

### Resúmenes

- C1 · developer · T7 port.rs con PortChecker, TcpPortChecker y suggest_free_port; 7 tests, gate verde
- C1 · reviewer · T7 correcto en suggest_free_port y tests; TcpPortChecker no detecta listeners en 0.0.0.0 en Windows/macOS (verificado empiricamente)
- C2 · developer · T7 ciclo 2: is_free prueba 127.0.0.1 y 0.0.0.0 (issue #117), con test rojo previo.
- C2 · reviewer · T7 ciclo 2: is_free prueba 127.0.0.1 y 0.0.0.0; #117 resuelto con test rojo previo y mutaciones verificadas; gate verde

### Decisiones

- **aritmetica-u128-sin-desborde** — rango en u32 con map_while y u16::try_from evita desbordar en 65535; cubierto por no_desborda_en_65535 (C1)
- **limitacion-documentada** — PROBED_ADDRESSES documenta por que se prueba el comodin; fila de Riesgos anadida al plan (C2)

### Errores

- **aserto-debil** — escribí la implementación junto a los tests sin ver el rojo previo; compensado con mutaciones (C1)
- **condicion-sin-test** — menor: el listen en 0.0.0.0 puede disparar el aviso del Firewall de Windows; valorar sonda sin listen o por connect (C2 · #117)
- **deteccion-puerto-incompleta** — bind solo en 127.0.0.1 da libre si otro proceso escucha en 0.0.0.0 (Windows/macOS); rompe CA7, #117 (C1 · #117)

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a3dc27c478dd48551 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | accc0dfb1d51bd376 | verde | APPROVED |

### Resúmenes

- C1 · developer · T8 ProcessSpawner/ServerProcess, TokioSpawner con lector de líneas por bytes, SpawnError y fakes en server/test_support.rs
- C1 · reviewer · T8 correcto en lo funcional y gate verde, pero un test extra usa reloj real (timeout de 50 ms) contra R3
- C2 · developer · T8 ciclo 2: test fake_ignorando_kill_no_termina sin reloj real (now_or_never).
- C2 · reviewer · Ciclo 2 de T8: el test de ignorar kill ya no usa reloj (now_or_never); gate verde, los 6 tests del plan presentes y sin regresiones

### Decisiones

- **consola-oculta-compartida** — hide_console_async reexportado pub(crate) desde runtime y reutilizado (C1)
- **fuera-de-alcance-respetado** — KillOnCloseJob en TokioSpawner queda para T9 y la tarea dueña del proceso para T10 (decisión 8) (C1)
- **limitacion-documentada** — Menores del ciclo 1 (contrapresión, SIGPIPE, carrera is_file/spawn) se dejan para una issue de menores y para T10, por decisión del orchestrator (C1, C2)
- **refactor-equivalente** — Sustituido tokio::time::timeout por FutureExt::now_or_never; mutación (kill siempre termina) hace fallar el test y se restauró. (C2)

### Errores

- **fixture-distinto-del-plan** — T8.2 del plan sigue pidiendo asignar el KillOnCloseJob y T9 no lista process.rs entre sus ficheros (C1)
- **reloj-real-en-test** — fake_ignorando_kill_no_termina usa tokio::time::timeout de 50 ms real (process.rs:210); usar now_or_never de futures-util (C1)

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a3e267f4490b34314 | verde | APPROVED |

### Resúmenes

- C1 · developer · T9 Job Object kill-on-close en Windows (windows_job.rs) integrado en TokioSpawner con nota de log si falla la asignación
- C1 · reviewer · T9 Job Object kill-on-close correcto y sondo; gate verde; cfg no-Windows revisado a mano sin restos; solo menores

### Decisiones

- **fuera-de-alcance-respetado** — assign pub(super) en vez de pub por clippy not_unsafe_ptr_arg_deref; aceptado, reduce la superficie (C1)
- **limitacion-documentada** — la carrera spawn->assign se acepta: llama-server no lanza procesos hijo; CREATE_SUSPENDED no es viable con std/tokio (C1)

### Errores

- **condicion-sin-test** — la emision de startup_note como primera linea de stderr en TokioProcess::new no tiene test (minor) (C1)
- **safety-sin-comentario** — unsafe mem::zeroed() del test job_se_crea_con_kill_on_close sin comentario SAFETY, contra T9.3 (minor) (C1)

## T10

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a6524b6fbb0550d6d | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | a3b9b88bfde851a0d | verde | APPROVED |

### Resúmenes

- C1 · developer · T10 supervisor del ciclo de vida (supervisor.rs) con tarea dueña del proceso, 27 tests y dobles en test_support, gate verde
- C1 · reviewer · Supervisor T10 sólido (sin Mutex a través de await largos, kill antes de Error, drenaje en parada) pero pierde las últimas líneas cuando el proceso sale solo
- C2 · developer · T10 ciclo 2: drenaje hasta EOF acotado tras wait, shutdown espera a la parada en curso, comentario de kill_order corregido
- C2 · reviewer · T10 ciclo 2: #121 resuelto con drenaje hasta EOF acotado (2 s); shutdown espera parada en curso; gate verde, 30 ejecuciones estables

### Decisiones

- **condicion-sin-test** — stop_in_progress se mantiene a través de await, pero solo stop lo toma y el orden es siempre stop_in_progress->inner: sin interbloqueo ni bloqueo de state/logs/running/start (C2)
- **fuera-de-alcance-respetado** — Publicar Error tras confirmar el kill (estado Starting hasta 5 s) es correcto y suficiente sin id de generación (C1)
- **limitacion-documentada** — Sin drenaje try_recv tras la salida (no testeable); líneas del hijo real aún en vuelo al salir podrían faltar en el tail (C1)
- **refactor-equivalente** — stop() serializado con un Mutex<()> (stop_in_progress); shutdown reutiliza stop y por tanto espera sin lógica extra (C1, C2)

### Errores

- **aserto-debil** — #121 salida tardía perdida tras wait(): cubierto con test de salida tardía y mutación comprobada (C2 · #121)
- **codigo-muerto** — El comentario de que kill_order se cierra si desaparece el supervisor es falso: ciclo Arc<Shared> -> Run -> Sender (C1)
- **condicion-sin-test** — minor: un stop() en cola tras otro puede parar un servidor arrancado entre ambos (ventana estrecha, sin test) (C2)
- **fixture-distinto-del-plan** — shutdown() -> () y BinaryNotFound sin ruta no se reflejan en el plan (C1)
- **reserva-sin-test** — Tras wait() no se drena el canal hasta EOF: las últimas líneas faltan en Error{Exited} y en la consola (CA6); es testeable con un fake de salida tardía, #121 (C1 · #121)

## T11

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a8cb445bb4a61bee1 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | adcea1f02effbcde8 | verde | APPROVED |

### Resúmenes

- C1 · developer · T11 perfiles en Tauri: profile_get/save/reset, ProfilesAppState, hints_from_summary y find_entry, con tests y gate verde
- C1 · reviewer · T11 perfiles en Tauri correcta y gate verde, pero ningún test detecta que get/save/reset ignoren los hints del modelo
- C2 · developer · T11 ciclo 2: tests de hints del modelo en get/save/reset con find inyectado y fixture con find_entry_in de producción
- C2 · reviewer · ciclo 2 de T11; los hints del modelo quedan probados en get/save/reset con hinted_find inyectado, fixture reutiliza find_entry_in, gate verde

### Decisiones

- **aserto-por-identidad** — hints no vacíos (ctx 32768, 32 capas, plantilla) para que sustituir &hints por default() rompa los tests (C2)
- **deuda-aceptada-usuario** — test de IPC del registro de comandos queda para la issue de menores por decisión del orchestrator (C2)
- **fuera-de-alcance-respetado** — reutilizar LibraryError en vez de ProfileCommandError es válido: el plan lo admite y Io no lleva rutas (C1)
- **limitacion-documentada** — context_length<128 se trata como ausente en hints_from_summary (#112); MIN_CTX_SIZE exportada desde core (C1)
- **refactor-equivalente** — find_entry_in extraído de reveal_path sin cambio de comportamiento y cubierto por tests propios (C1, C2)

### Errores

- **condicion-sin-test** — fixture GGUF sin metadatos: pasar ModelHints::default() en get/save/reset no rompe tests (CA1, CA3) (C1)
- **fixture-distinto-del-plan** — Fixture::find reimplementa la búsqueda con scan en vez de usar find_entry_in de producción (C1)

## T12

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | ade7b7f9fec99ebc4 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | a0c61bf6875baaaba | verde | APPROVED |

### Resúmenes

- C1 · developer · T12 integración Tauri del servidor: ServerAppState, TauriServerSink, comandos server_*, errores sin rutas y parada en RunEvent::Exit acotada a 5 s
- C1 · reviewer · T12 correcta y gate verde, pero la rama None->NoRuntime de server_start (CA8) y la reduccion RuntimeError->Io no tienen test
- C2 · developer · T12 ciclo 2: tests de start_server para NoRuntime e Io (con mutacion) y comentario de shutdown_blocking corregido
- C2 · reviewer · T12 ciclo 2: start_server cubre NoRuntime e Io con la cadena real de estados sobre mock_app y tempdir, sin procesos ni red; comentario de shutdown corregido; gate verde

### Decisiones

- **aserto-por-identidad** — los tests de start_server comprueban code y message exactos; ningun supervisor llega a arrancar porque fallan antes de start (C1, C2)
- **fuera-de-alcance-respetado** — RunEvent::Exit con block_on desde el hilo principal es correcto: no es hilo del runtime y las tareas del supervisor corren en sus workers (C1)
- **limitacion-documentada** — Job Object con caida a default() y eprintln, verificacion manual en T15.4 (C1)
- **refactor-equivalente** — comentario de shutdown_blocking: stop() envia kill() y el Job Object mata al hijo en Windows (C2)

### Errores

- **codigo-muerto** — comentario de shutdown_blocking atribuye a kill_on_drop una red que no actua al salir (el runtime estatico no se destruye) (C1)
- **condicion-sin-test** — start_server: mutar .ok_or(NoRuntime) o el map_err(RuntimeUnreadable) no rompe ningun test (CA8 en la capa Tauri) (C1)

## T13

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a6ea2ec17b2f6358f | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | a4cd799bf23357d45 | verde | APPROVED |

### Resúmenes

- C1 · developer · T13 UI del servidor (types, api, view-model, ServerStore) con 23 tests Vitest, gate verde
- C1 · reviewer · T13 tipos y view-model correctos y espejo exacto de los json_*_para_la_ui; la hidratación de ServerStore reemplaza y pisa eventos llegados antes que la respuesta del invoke (CA5, CA9)
- C2 · developer · T13 ciclo 2: la hidratación del ServerStore fusiona snapshot y eventos en vez de reemplazar (#124); comentario de profiles.rs corregido.
- C2 · reviewer · T13 ciclo 2: mergeLogs y flag statusEventReceived resuelven #124 con tests que fallaban antes; gate verde; quedan solo menores

### Decisiones

- **aserto-por-identidad** — tipos TS verificados campo a campo contra json_perfil/field_error/server_state/log_line/logs_dto; ErrorKind completo (C1)
- **limitacion-documentada** — El store vivo conserva las lineas de la ejecucion anterior tras reiniciar (el backend hace clear); se deja a T14 decidir si se vacia al recibir Starting (C1, C2)
- **refactor-equivalente** — hydrateLogs eliminado (código muerto) al introducir mergeLogs(snapshot, recibidas); los tests previos usan mergeLogs(dto, []). (C2)

### Errores

- **aserto-debil** — log_hydrate_reemplaza quedo sin contenido tras eliminar hydrateLogs (descarta el primer resultado y no comprueba nada sobre el) (C2)
- **condicion-sin-test** — La hidratación pisaba eventos de log y estado llegados antes del snapshot (#124). (C1, C2 · #124)
- **fixture-distinto-del-plan** — el comentario de profiles.rs remite a ui/src/lib/run/types.ts; el plan y el codigo usan ui/src/lib/server/types.ts (C1)
- **hidratacion-pisa-eventos** — start() sustituye state/lines con el snapshot y pierde log o estado Ready recibidos durante el invoke; fusionar como DownloadsStore #124 (C1 · #124)

## T14

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a652b8def1b601d87 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 2 | ab2f8105fd96a44a1 | verde | CHANGES_REQUESTED |
| 3 | 2026-11-29 | 1 | a544e788ee9d810d7 | verde | APPROVED |

### Resúmenes

- C1 · developer · T14 pantalla Ejecutar (Run, ProfileForm, Field, EndpointBox, LogConsole) con tests Vitest; el store vacia lineas y descartadas al recibir Starting y expone clearView
- C1 · reviewer · T14 pantalla Ejecutar casi completa; gate verde y CA cubiertos, pero el aviso de error general se oculta con el servidor en Error
- C2 · developer · T14 ciclo 2: los errores generales de Run.svelte dejan de ocultarse con el servidor en Error (#126)
- C2 · developer · T14 ciclo 2: "Usar puerto N" rellena el puerto y guarda el perfil; sin perfil cargado no se ofrece.
- C2 · reviewer · ciclo 2 de T14; #126 resuelta y "Usar puerto N" correcto, pero runCommand oculta fallos de server_start previos al supervisor con un Error antiguo (#127)
- C3 · developer · T14 ciclo 3: el mensaje de server_start solo se suprime para los códigos que el supervisor refleja en el estado Error (#127)
- C3 · reviewer · ciclo 3 de T14; #127 resuelto con lista blanca de errores de start que publican Error, verificada contra supervisor.rs y commands/server.rs; gate verde

### Decisiones

- **aserto-por-identidad** — la lista PortBusy/BinaryNotFound/SpawnFailed coincide exactamente con ensure_port_is_free y fail_spawn; AlreadyRunning, NoRuntime, ModelNotReady, UnknownModel e Io no tocan el estado (C1, C2, C3)
- **csp-estricta** — sin estilos en linea; stderr diferenciado por clase CSS (C1)
- **deuda-aceptada-usuario** — los minor previos (numericos, aria-describedby, badge, selector durante guardado) van a la issue de menores (C3)
- **fuera-de-alcance-respetado** — No se tocaron los demás minors ni el plan; el botón se oculta con draft null y se desactiva mientras se guarda. (C2)
- **limitacion-documentada** — carrera de hidratacion con Starting aceptada: el backend aplica Start y limpia el bufer bajo el mismo lock y solo afecta a lineas viejas mostradas (C1)
- **refactor-equivalente** — el store vacia la vista al recibir Starting (coherente con el clear del backend y con CA9); Limpiar vista usa clearView sin IPC (C1)

### Errores

- **condicion-sin-test** — #127 la condición serverFailure === null descartaba fallos previos al supervisor con un Error antiguo (C1, C2, C3 · #126, #127)
- **reserva-sin-test** — Usar puerto N no hace nada si no hay modelo elegido (draft null) y solo rellena el campo sin guardar (C1)
