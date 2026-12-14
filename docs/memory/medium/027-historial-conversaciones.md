---
schema: memoria-plan/2
plan: 027-historial-conversaciones
estado: abierto
---

# Memoria del plan 027-historial-conversaciones

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | af9083c7a6eb930d7 | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 plan 027: rusqlite 0.44 (bundled, cache), HistoryError, esquema v1 y migrate con user_version, fila Persistencia de MVP.md
- C1 · reviewer · T1 plan 027 aprobada; rusqlite sin ffi-sqlite-wasm-rs, HistoryError y migrate con user_version, 8 tests del plan presentes y gate verde

### Decisiones

- **fuera-de-alcance-respetado** — mod.rs solo expone error y schema; store y tipos quedan para T2 y T3 (C1)
- **limitacion-documentada** — migrate lee user_version fuera de la transaccion; carrera entre dos instancias en BD nueva acaba en Sqlite en vez de Ok, menor (C1)

### Errores

- (ninguno)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | a6b9707e0ed28d7d4 | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 del plan 027: tipos del historial, WallClock (System/Fake), auto_title y validate_title con sus tests.
- C1 · reviewer · T2 del plan 027 revisada: tipos, WallClock y títulos conformes a D4 y D13, los 15 tests de la tabla presentes y el gate en verde.

### Decisiones

- **fuera-de-alcance-respetado** — Timings solo gana Deserialize y los tipos siguen D4 al pie de la letra, sin rename_all y con flatten en el detalle. (C1)
- **limitacion-documentada** — MessageState::from_sql da Sqlite ante un estado desconocido; el plan no fija la variante y es coherente con un dato corrupto de BD. (C1)
- **refactor-equivalente** — MessageState::from_sql devuelve HistoryError::Sqlite ante un estado desconocido, porque el plan no fija la variante. (C1)
- **reloj-real-en-test** — FakeWallClock usa AtomicI64 para cumplir Send + Sync sin Mutex. (C1)

### Errores

- (ninguno)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | a140083268c54c450 | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 HistoryStore en memoria (start/finish/discard turno, list, conversation, rename, delete) con 31 tests y gate en verde
- C1 · reviewer · HistoryStore en memoria correcto: transacciones con rollback por drop, seq por COALESCE(MAX)+1, cascada con foreign_keys, sin prompt de sistema; 31 tests y gate verde

### Decisiones

- **aserto-por-identidad** — los tests comparan StoredMessage y ConversationSummary completos con assert_eq (C1)
- **fuera-de-alcance-respetado** — el esquema y NewTurn no tienen system_prompt; el prompt sigue siendo global (C1)
- **turno-vacio-excluido** — start_turn rechaza contenido vacío antes de abrir la transacción; finish_turn valida estado y predicted_ms antes de escribir (C1)

### Errores

- **condicion-sin-test** — minor: ningún test comprueba que start_turn sobre una conversación existente adelante updated_at (touch_conversation, store.rs:210) (C1)

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | a5b8484ff055bdf75 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-14 | 1 | a80844b5116208edc | verde | APPROVED |

### Resúmenes

- C1 · developer · T4 apertura de HistoryStore desde fichero (pragmas, reparación streaming, backup .bak de BD corrupta, Busy y NewerSchema sin tocar, planes de consulta)
- C1 · reviewer · T4 apertura desde fichero correcta en Busy/NewerSchema/corrupcion por cabecera; una segunda instancia abre sin Busy y su reparacion pisa el turno en curso de la primera
- C2 · developer · T4 ciclo 2: locking_mode=EXCLUSIVE tras WAL con BEGIN IMMEDIATE/COMMIT antes de migrar y reparar (D2.1, #277) y tests nuevos de bloqueo.
- C2 · reviewer · T4 ciclo 2 aprobado: locking_mode EXCLUSIVE con BEGIN IMMEDIATE antes de migrar y reparar resuelve #277; gate verde y tests de segunda instancia presentes

### Decisiones

- **limitacion-documentada** — BEGIN IMMEDIATE es redundante hoy porque el UPDATE de la reparacion ya toma el bloqueo; sin diferencia observable, se acepta como defensa explicita (C1, C2)
- **refactor-equivalente** — orden de pragmas distinto de D2 justificado: quick_check y version antes de WAL para no reescribir la cabecera de una BD mas nueva (C1)

### Errores

- **condicion-sin-test** — minor: ningun test distingue BEGIN IMMEDIATE de SELECT 1 en acquire_exclusive_lock (open.rs:390); falta un test directo de la funcion (C1, C2)
- **plan-tabla-mal-formada** — minor: la fila fichero_vacio_es_bd_nueva esta pegada a ajustes_de_conexion_aplicados en la tabla de tests de T4 del plan (C2)
- **segunda-instancia-sin-bloqueo** — WAL sin bloqueo exclusivo: la segunda instancia no da Busy y repair marca error el streaming de la primera, que pierde la respuesta #277 (C1 · #277)

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | a3e8936ea147c1b5e | verde | APPROVED |

### Resúmenes

- C1 · developer · T5 comandos Tauri history_* con HistoryAppState tolerante a fallos, ErrorPayload y registro IPC
- C1 · reviewer · T5 comandos history_* aprobados; gate verde, CA de T5 cubiertos, lock solo dentro de spawn_blocking y errores sin rutas

### Decisiones

- **hash-en-spawn-blocking** — El Mutex se toma y suelta dentro de spawn_blocking, nunca cruza un .await; un único store retiene el bloqueo exclusivo de T4 (C1)
- **limitacion-documentada** — Se acepta Unavailable sin HistoryError (D10): la UI solo usa available=false; la causa no se registra (menor) (C1)

### Errores

- (ninguno)

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | aa9bbf1d86ad788d4 | verde | APPROVED |

### Resúmenes

- C1 · developer · T6 del plan 027: tipos, createHistoryApi y formatConversationDate en ui/src/lib/history con sus tests.
- C1 · reviewer · T6 aprobada: tipos TS espejo exacto de serde (flatten, minúsculas, nulos), invoke con args camelCase y fechas con zona explícita; gate verde

### Decisiones

- **aserto-por-identidad** — los tests de list/open/status y del rechazo comparan con toBe el objeto del mock, sin envolver (C1)
- **refactor-equivalente** — formatConversationDate usa Intl formatToParts en es-ES con hourCycle h23 para no depender del separador del locale. (C1)
- **reloj-real-en-test** — los tests de fecha fijan timeZone UTC o Europe/Madrid y no dependen de la zona de la máquina (C1)

### Errores

- (ninguno)

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | a82065d73a11829f6 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-14 | 1 | abdd06e40fe36c6d2 | verde | APPROVED |

### Resúmenes

- C1 · developer · T7 TurnPersister (cola en serie con sesiones) y HistoryList (singleton historyList) con 18 tests
- C1 · reviewer · TurnPersister ordena bien start/finish y aísla fallos, pero finishTurn borra el turno y el discard posterior de retry se pierde
- C2 · developer · T7 ciclo 2: finishTurn ya no borra el turno; discardTurn tras finish llega a la api (#281)
- C2 · reviewer · Ciclo 2 de T7: writeTurn ya no borra el turno y discardTurn lo borra tras encolar; #281 corregido con test que falla con el código anterior; gate verde

### Decisiones

- **condicion-sin-test** — la cola en serie, el finish antes de resolver start y los fallos por sesión están bien implementados y cubiertos (C1)
- **fuera-de-alcance-respetado** — los avisos de prettier en api.ts y otros ficheros commiteados son ruido: prettier no está en el proyecto y los ficheros de T7 sí cumplen (C2)
- **refactor-equivalente** — settleTurn pasa a writeTurn; solo discardTurn elimina la entrada del Map (C1, C2)
- **tdd-verificado-por-mutacion** — persister_descartar_tras_terminar espera [start, finish, discard, start] y falla si finishTurn borra la entrada del Map (C2)

### Errores

- **condicion-sin-test** — el ciclo 1 no cubría Reintentar tras un turno terminado; descartar tras finish no llegaba a la api (#281) (C1, C2 · #281)

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | abae15f88516c9a0b | verde | APPROVED |

### Resúmenes

- C1 · developer · T8 reducer del chat con load, conversationSaved, conversationRenamed y fromStored; gate verde
- C1 · reviewer · T8 reducer con load, conversationSaved y conversationRenamed conforme a D7; 10 tests del plan presentes, gate verde, sin blocker ni major

### Decisiones

- **aserto-por-identidad** — guardado tardio y renombrado ajeno se verifican con toBe sobre el mismo estado (C1)
- **limitacion-documentada** — fromStored mapea todo rol distinto de user a assistant; aceptado porque el esquema rechaza role system con CHECK y Msg.role no lo admite (C1)
- **refactor-equivalente** — Msg.role solo admite user/assistant y Role incluye system: fromStored mapea todo lo que no es user a assistant (C1)

### Errores

- **reformateo-ajeno** — minor: el diff reenvuelve a 80 columnas lineas existentes de state.ts y state.test.ts sin cambio funcional y sin prettier configurado (C1)

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | a69a873392cc6b184 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-14 | 1 | af17fa6f2a079af8c | verde | CHANGES_REQUESTED |
| 3 | 2026-12-14 | 1 | abfdf2134b20ebd37 | verde | APPROVED |

### Resúmenes

- C1 · developer · T9 ChatStore con persistencia: guardado por turno, open, openDefault, borrado y renombrado.
- C1 · reviewer · T9 ciclo 1, gate verde; guardado, cancelación y reintento correctos, pero open/openDefault tienen carreras con respuestas tardías y con escrituras pendientes
- C2 · developer · T9 ciclo 2: token de apertura y espera a persister.idle() en open/openDefault del ChatStore (#283, #284)
- C2 · reviewer · T9 ciclo 2: token y espera a idle() resuelven #284 y casi todo #283; queda volver a la abierta con un open pendiente
- C3 · developer · T9 ciclo 3: open(id) incrementa openToken también al volver a la conversación abierta, anulando aperturas pendientes.
- C3 · reviewer · T9 ciclo 3: open incrementa openToken antes de la comprobación de la abierta; resto de #283 corregido, #284 sin regresiones, gate verde

### Decisiones

- **aserto-por-identidad** — finishTurn se llama una sola vez por turno: el reducer ignora el terminal tras leave/load y el aviso de guardado con Done previo es una desviación válida (C1)
- **condicion-sin-test** — Test store_volver_a_la_abierta_anula_apertura_pendiente en rojo antes del arreglo (#283). (C2, C3)
- **fuera-de-alcance-respetado** — No se filtra el aviso por sesión (#282): onFailure sigue sin recibir la sesión. (C1)
- **limitacion-documentada** — idle() no se cuelga: start y writeTurn capturan sus errores y la cola nunca rechaza (C2)
- **refactor-equivalente** — load compartido; si history.open falla, el estado no cambia porque leaveConversation va después (C2)
- **tdd-verificado-por-mutacion** — store_volver_a_la_abierta_anula_apertura_pendiente falla al mover ++openToken tras la comprobación de la abierta (C3)

### Errores

- **aserto-debil** — store_sin_historial_no_llama_a_history no puede observar llamadas history_* porque no hay invoke espiado (C1)
- **condicion-sin-test** — open(id) de la conversación abierta retorna sin invalidar el token, y gana un open pendiente de otra (#283) (C2 · #283)
- **lectura-antes-de-escritura** — open lee la BD antes de guardar el parcial y de vaciar la cola del persister, y carga un asistente en streaming obsoleto #284 (C1 · #284)
- **respuesta-tardia-pisa-estado** — openDefault no vuelve a comprobar isIntact tras history.open y un open tardío pisa la conversación en curso #283 (C1 · #283)

## T10

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | a8f6a8475acdd7463 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-14 | 1 | a18aa6e4029510f50 | verde | APPROVED |

### Resúmenes

- C1 · developer · T10 NavChat y HistoryItem con CSS nav-history.css, tests y gate verde
- C1 · reviewer · T10 NavChat/HistoryItem correctos en a11y y CSS, pero el error de apertura no se limpia y el fallo de borrado no tiene test
- C2 · developer · T10 ciclo 2: el error de apertura de NavChat se limpia al abrir otra con éxito y se añade el test del borrado rechazado en HistoryItem.
- C2 · reviewer · T10 ciclo 2 aprobado: openError se limpia al abrir otra con exito y el borrado rechazado tiene test; gate verde

### Decisiones

- **aserto-por-identidad** — Los botones de título se buscan con /^Título/ para no confundirlos con "Opciones de Título" (C1)
- **condicion-sin-test** — el test de limpieza de openError falla si se quita navigateAfterOpen (la alerta persiste y waitFor expira) (C2)
- **fuera-de-alcance-respetado** — menores de #288 y #273-#286 no se repiten; el boton Chat no limpia openError, queda como minor (C1, C2)
- **limitacion-documentada** — El test de teclado con keyDown+click por jsdom se acepta: son button nativos (C1)
- **refactor-equivalente** — La limpieza va en un wrapper de onNavigate (la apertura exitosa navega) sin añadir props a HistoryItem. (C2)

### Errores

- **condicion-sin-test** — La rama catch de confirmDelete (history_delete rechazado) no tiene test (C1)
- **estado-de-error-obsoleto** — openError de NavChat no vuelve a null y el alert queda toda la sesión (#287) (C1 · #287)

## T11

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | a6e8e41ccb4de1ec0 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-14 | 1 | a43a039b8a308fce5 | verde | APPROVED |

### Resúmenes

- C1 · developer · T11 integra NavChat en App.svelte con expanded elevado, nav-section en el resto y 7 tests de integracion nuevos
- C1 · reviewer · NavChat integrado en App sin tocar la geometria ni theme.test; gate verde, pero los tests de App dependen del orden por defaultAttempted
- C2 · developer · T11 ciclo 2: tests de App.test.ts aislados por test con vi.resetModules, sin tocar produccion (#289)
- C2 · reviewer · Ciclo 2 de T11: aislamiento de App.test.ts corregido con resetModules por test; verificado con -t y orden aleatorio

### Decisiones

- **aislamiento-por-resetmodules** — El bloque de historial recarga App y @testing-library/svelte por test; recargar solo App duplica el runtime de Svelte y falla (C2)
- **fuera-de-alcance-respetado** — Se acepta el span chat-conversation-title adelantado de T12.1: es minimo y los tests de T11 lo necesitan (C1)
- **refactor-equivalente** — sectionButtons filtra .nav-section; tests reinician los singletons chatStore e historyList en afterEach (C1)
- **tests-aislados-por-modulo** — Recargar App junto con testing-library en cada test evita arrastrar el estado de los singletons sin duplicar el runtime de Svelte (#289) (C2)

### Errores

- **aserto-debil** — Con estado limpio history_list se llama 2 veces (refresco y apertura por defecto) en nueva_aparece_primera; el 1 anterior dependia de la contaminacion (#289) (C2 · #289)
- **test-dependiente-de-orden** — nav_chat_conversacion_nueva_aparece_primera falla al ejecutarlo solo y app_chat_sin_conversaciones no ejercita openDefault, porque el singleton guarda defaultAttempted #289 (C1 · #289)

## T12

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | a75724d7952520f18 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-14 | 1 | ab5f74db6966896fc | verde | APPROVED |

### Resúmenes

- C1 · developer · T12.1 y T12.2: avisos de historial, guardado y modelo en Chat.svelte con prop history, 4 reglas en chat.css y 8 tests
- C1 · reviewer · T12.1/T12.2 avisos de Chat.svelte con textos, roles, orden y CSS correctos y gate verde; el aviso de modelo aparece en falso al montar la vista
- C2 · developer · T12 ciclo 2: el aviso de modelo espera a conocer el estado del servidor (serverKnown) y a info cargada (#290)
- C2 · reviewer · T12.1/T12.2 ciclo 2 aprobado: el aviso de modelo espera a server.start() y a info en Starting/Ready (#290 corregido); gate verde

### Decisiones

- **analizador-null-ante-duda** — Con estado del servidor desconocido o info pendiente no se afirma que el modelo difiera; se oculta el aviso (C2)
- **condicion-sin-test** — El aviso solo se evalua tras server.start() resuelto; con Starting/Ready exige info no nula (C2)
- **fuera-de-alcance-respetado** — solo cambian Chat.svelte, Chat.test.ts y 4 reglas de chat.css sin overflow; theme.test.ts no se toca (C1)
- **refactor-equivalente** — Las reglas nuevas van antes del bloque @container de chat.css porque chat_reglas_clave_no_se_pisan prohibe selectores .chat tras ese bloque (C1)

### Errores

- **aviso-modelo-estado-desconocido** — modelDiffers trata info null (estado aun no hidratado) como sin servidor y el aviso parpadea en cada montaje de Chat #290 (C1 · #290)
- **condicion-sin-test** — minor: la guarda serverKnown (Chat.svelte:36) no la ejercita ningun test; el test nuevo solo mira tras settle, cuando start ya resolvio (C2)
- **limitacion-documentada** — minor: si server.start() rechaza tras registrar listeners, serverKnown queda falso y el aviso no aparece aunque llegue un evento de estado (Chat.svelte:47) (C2 · #290)
