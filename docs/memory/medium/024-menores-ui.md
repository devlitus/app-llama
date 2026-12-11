---
schema: memoria-plan/2
plan: 024-menores-ui
estado: abierto
---

# Memoria del plan 024-menores-ui

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | aa7b6335f80d191c0 | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 plan 024: formatCount, formatSpeed (métricas), formatParams y formatBytes comparan con el valor ya redondeado antes de subir de unidad.
- C1 · reviewer · T1 aprobada: formatCount, formatSpeed, formatParams y formatBytes suben de unidad según el valor redondeado; los 8 tests de CA1 están presentes y el gate está en verde

### Decisiones

- **fuera-de-alcance-respetado** — Solo se tocaron los 8 ficheros de T1; docs/architect no es de la tarea aunque la sesión del developer lo liste (C1)
- **refactor-equivalente** — Barrido exhaustivo con node de los cuatro umbrales: no queda ningún «1000 mil», «1000 M», «1024,0 KiB/MiB» ni «10,0 tok/s» (C1)

### Errores

- (ninguno)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | a72036e78e7dc2d0d | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 plan 024: panel de perfil con fallo de carga y Reintentar, clase profile-number con grid-column 2, selector Modelo bloqueado durante el guardado.
- C1 · reviewer · T2 plan 024 aprobada: fallo de carga con Reintentar, profile-number en columna 2 y selector bloqueado al guardar; gate verde, tres menores.

### Decisiones

- **condicion-sin-test** — la guarda de selectModel con profileBusy y el error=null de retryProfile no tienen test propio; se aceptan como menores porque el select deshabilitado ya cubre CA5. (C1)
- **limitacion-documentada** — durante el reintento el panel sigue mostrando el fallo sin feedback de carga; el plan no lo fija y se acepta. (C1)
- **refactor-equivalente** — loadProfile unifica el descarte por peticion obsoleta con return temprano al fijar draft y profileLoadFailed. (C1)

### Errores

- **aserto-debil** — perfil_que_falla_ofrece_reintentar usa toHaveTextContent("x") (subcadena) y no comprueba que la alerta desaparece tras reintentar con exito. (C1)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | ad6c0e1f966266349 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-11 | 1 | a286d9bf1ca01fc4c | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 del plan 024: validateProfile (tipo entero/número), save() no llama al backend con errores, capas e hilos con aria-describedby/invalid
- C1 · reviewer · T3 correcta y gate verde; mutaciones de ProfileForm, Run.svelte y guardas de capas/hilos detectadas, pero quitar la validacion de batch_size (listada en CA4) no rompe ningun test
- C2 · developer · T3 ciclo 2: test de batch_size, limpieza de error IPC al validar, nombres it.each del plan y toEqual completo
- C2 · reviewer · T3 C2: los 4 hallazgos de C1 resueltos (batch_size con test, error limpiado con test, nombres it.each y toEqual completo); gate verde

### Decisiones

- **fuera-de-alcance-respetado** — solo se valida tipo; rangos siguen en Rust (C1, C2)
- **tdd-verificado-por-mutacion** — quitar integerError("batch_size") o error = null en save() rompe ahora validar_entero_con_decimales y guardar_con_campo_invalido_limpia_el_error_ipc_previo (C1, C2)

### Errores

- **aserto-debil** — save() con errores locales no limpia el banner error previo; nombres it.each difieren del plan (C1)
- **condicion-sin-test** — view-model.ts validateProfile: borrar integerError("batch_size") deja la suite en verde aunque CA4 nombra batch_size (C1)

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | acd255c899f8d79b1 | verde | APPROVED |

### Resúmenes

- C1 · developer · T4 plan 024: logTone por nivel I/W/E/D con respaldo en stream, consola coloreada, filtro sin IPC verificado, tests de api.ts completados, log_hydrate_reemplaza borrado
- C1 · reviewer · T4 aprobada en ciclo 1; logTone por nivel con respaldo en stream, consola y CSS por tono, tests de api.ts y filtro sin IPC; gate verde

### Decisiones

- **limitacion-documentada** — lineas sin nivel por stderr siguen en rojo por decision del usuario (#129) (C1)
- **tdd-verificado-por-mutacion** — tests de caracterizacion de api.ts y filtro sin IPC detectan mutaciones de nombre de comando, argumentos, payload y llamadas IPC sincronas al filtrar (C1)

### Errores

- (ninguno)

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | aa45158703fe0f142 | verde | APPROVED |

### Resúmenes

- C1 · developer · T5 del plan 024: temperatura en pasos de 0,05, formatTemperature, nombres accesibles de los deslizadores y tests de #214 y #206.
- C1 · reviewer · T5 aprobada en ciclo 1: paso 0,05 en reducer e inspector, formatTemperature es-ES, aria-labelledby estable y tests de #214/#206; gate verde

### Decisiones

- **aserto-por-identidad** — Nombre accesible comprobado con getByRole name exacto antes y despues de cambiar el valor (CA8) (C1)
- **refactor-equivalente** — El perfil ya tenia step 0.05, solo cambian reducer, inspector y etiquetas. (C1)
- **tdd-verificado-por-mutacion** — Tests de #214 (maxTokens sin temperatura) y #206 (4 estados no Ready) detectan las mutaciones declaradas (C1)

### Errores

- (ninguno)

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | a1e91933ae512286e | verde | APPROVED |

### Resúmenes

- C1 · developer · T6 plan 024: ExploreState recuerda la operación fallida y retry() la repite; Explore usa retry(); tests de IPC de token.
- C1 · reviewer · T6 aprobada: retry() repite búsqueda (query/sort capturados) o página fallida; gate verde, CA9 cubierto en estado y vista.

### Decisiones

- **condicion-sin-test** — No hay test de que un fallo de generación obsoleta no registre la operación fallida (T6.1); menor, el plan no lo pedía. (C1)
- **tdd-verificado-por-mutacion** — Quitar la restauración de query o volver a explore.search() en la vista rompe los tests nuevos; la caracterización de #51 y #48 es válida. (C1)

### Errores

- (ninguno)

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | a205416b3c4699a24 | verde | APPROVED |

### Resúmenes

- C1 · developer · T7 del plan 024: token de Ajustes con fases loading/failed/ready, respuesta inicial tardía ignorada, Intro guarda y sin no-null en Settings
- C1 · reviewer · T7 aprobada: fases loading/failed/ready, respuesta inicial tardia ignorada, form con Intro y {@const} en Settings; gate verde

### Decisiones

- **aserto-por-identidad** — los tests de reactivacion de #57 nacen en verde y es correcto: la issue pedia solo cubrir el finally existente (C1)
- **refactor-equivalente** — tokenStatusLabel no nulo y {@const dot} sin cambio de comportamiento; ajustes_punto_* siguen en verde (C1)

### Errores

- **alerta-obsoleta** — minor: si hf_token_status falla con un guardado en curso, la alerta del fallo inicial sigue visible tras guardar con exito (C1)
- **condicion-sin-test** — minor: la guarda del fallo inicial tardio (TokenSettings.svelte:46) no la ejercita ningun test; solo se prueba la respuesta tardia con exito (C1 · #57)

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | a9d07b461653083ba | verde | CHANGES_REQUESTED |
| 2 | 2026-12-11 | 1 | a06da589fb940d3c6 | verde | APPROVED |

### Resúmenes

- C1 · developer · T8 plan 024: Biblioteca con tres errores separados, borrado único con guarda, foco al h1 si el modelo abierto desaparece
- C1 · reviewer · T8 bien implementada (errores separados, guarda de borrado, foco al h1); el test del fallo al escuchar no fuerza recarga
- C2 · developer · T8 ciclo 2: fallo_al_escuchar_persiste_tras_cargar ahora fuerza una segunda library_list (Borrar confirmado) y comprueba que la alerta Sin eventos persiste
- C2 · reviewer · T8 ciclo 2 aprobado; fallo_al_escuchar_persiste_tras_cargar ahora recarga y detecta la mutacion listenError->listError

### Decisiones

- **limitacion-documentada** — fallo_al_escuchar_persiste_tras_cargar usa mockIPC directo porque mockTauri intercepta plugin:event|listen (C1)
- **refactor-equivalente** — deleteAndReload extraído conserva la recarga tras borrado fallido; deletingId cubre diálogo y recarga (C1)
- **tdd-verificado-por-mutacion** — Mutacion del .catch de onDownloadState a listError hace fallar el test; hallazgo del ciclo 1 resuelto (C1, C2)

### Errores

- **aserto-debil** — El test solo miraba la alerta tras la primera carga y pasaba aunque el catch escribiera en listError (C1, C2)

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | aa6925b0e42bcadb5 | verde | APPROVED |

### Resúmenes

- C1 · developer · T9 Biblioteca: grupo accesible, progreso con nombre y cancelar explícito en ImportPanel; imports ordenados; tests de tarjeta y plantilla ajustados.
- C1 · reviewer · T9 aprobada en ciclo 1; grupo accesible, progreso con nombre, cancelar explícito, imports ordenados y tests de tarjeta reforzados; gate verde.

### Decisiones

- **aserto-por-identidad** — eleccion_agrupada busca el grupo por nombre accesible y compara los botones por identidad con within(group). (C1)
- **fuera-de-alcance-respetado** — Mantener el fixture SOURCE D:\descargas\m.gguf en vez de C:\m\x.gguf es equivalente y evita tocar fixtures compartidos. (C1)
- **refactor-equivalente** — tarjeta_seleccionar con literal y TEMPLATE desde summaryFixture fijan comportamiento existente; no requieren mutación. (C1)
- **tdd-verificado-por-mutacion** — tarjeta_iconos_ocultos comprobado quitando aria-hidden de un svg (falla); los de ImportPanel fallaron antes de implementar. (C1)

### Errores

- (ninguno)

## T10

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | aaaeccf25d0f60a54 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-11 | 1 | a06313ff6915d9865 | verde | APPROVED |

### Resúmenes

- C1 · developer · T10 hecha: error de orden ligado a unit.version, bytesOnDisk por inclusión, applyState sin copia, knownBefore sin SvelteSet y start() con allSettled.
- C1 · reviewer · T10 correcta en producción y gate verde; el test de stop() tras suscribirse no pide la lista y deja sin cubrir CA13.4 (#93)
- C2 · developer · T10 C2: el test de start/stop tras suscribirse ahora espera a que se pida la lista y falla sin la guarda de generacion.
- C2 · reviewer · C2 resuelve #93; el test espera a downloads_list antes de stop y la guarda de generacion tras la lista queda cubierta; gate verde

### Decisiones

- **limitacion-documentada** — El test start_y_stop_tras_suscribirse_descarta_la_lista ya pasaba antes del cambio: el guard de generación existía; queda como regresión. (C1)
- **refactor-equivalente** — ActionError con la versión del clic y visibleActionError en las tres vistas; applyState sin copia; allSettled libera oyentes (C1)
- **tdd-verificado-por-mutacion** — sin guarda en store.svelte.ts:135, mergeList([], [snap], {}) devuelve [snap] y el test falla; mutacion confirmada leyendo el codigo (C2)

### Errores

- **aserto-debil** — El test del ciclo 1 nunca llegaba a pedir la lista y pasaba sin la guarda (#93). (C1, C2 · #93)

## T11

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | a351819b4eba668f6 | verde | APPROVED |

### Resúmenes

- C1 · developer · T11 reducer devuelve el mismo estado sin cambios, ChatStore con $state.raw, finish tipado y tests de delta pendiente y catch de RunningModel
- C1 · reviewer · T11 aprobada; reducer conserva identidad sin cambios, $state.raw seguro porque el store solo reasigna, tests de delta y catch cubren la tabla

### Decisiones

- **aserto-por-identidad** — los tests del reducer comprueban toBe/not.toBe del estado, como pide CA14 (C1)
- **refactor-equivalente** — $state.raw sin cambio observable: dispatch es la única escritura y siempre reasigna; ninguna vista muta store.state (C1)
- **tdd-verificado-por-mutacion** — los tests de store y RunningModel ya pasaban; verificados rompiendo el guard de requestId y el catch (C1)

### Errores

- **aserto-debil** — minor: running_model_rechazo_tras_info_vuelve_a_null crea Promise.reject al construir el array; frágil ante rechazos no manejados si cambia el flush (C1)

## T12

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | aa502a48b6eb48c74 | verde | APPROVED |

### Resúmenes

- C1 · developer · T12 chat: CHAT_ERROR_KINDS, code string, cancel estricto, comentario markdown e IME keyCode 229; gate verde
- C1 · reviewer · T12 chat (CHAT_ERROR_KINDS, code string, cancel estricto, IME 229, tests de markdown) cumple CA14 y su tabla; gate verde

### Decisiones

- **limitacion-documentada** — String() en markdown.ts se acepta: markdown-it 15 tipa attrGet como string|number|null, la premisa del plan de que sobra es falsa (C1)
- **refactor-equivalente** — keyCode 229 se suma a isComposing sin tocar Enter normal (keyCode 13); los tests de envio con Enter siguen en verde (C1)
- **tdd-verificado-por-mutacion** — tests de markdown ya pasaban; mutados (// , escape invalido, validateLink) y fallan al romperlo (C1)

### Errores

- **comentario-desplazado** — minor: el JSDoc de toErrorEvent quedo sobre isChatErrorKind en api.ts:36 (C1)

## T13

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | abd0a229c6b3183b3 | verde | APPROVED |

### Resúmenes

- C1 · developer · T13 asertos exactos en tests de Ajustes/runtime, derivado card en RuntimeSettings.svelte, managed(build, null)
- C1 · reviewer · T13 aprobada: nombres y descripciones accesibles exactos con longitud y orden, progreso dentro de .settings-progress, derivado card y managed(build, null)

### Decisiones

- **aserto-por-identidad** — expectRadioNames comprueba la longitud y luego el nombre exacto de cada radio por indice: desviacion de T13.1 aceptada, falla si sobra o falta un radio (C1)
- **refactor-equivalente** — card = { status, action } equivale a {#if status && action}, porque action solo es null cuando status es null (C1)
- **tdd-verificado-por-mutacion** — mutados aria-labelledby, aria-describedby y texto fuera de .settings-progress; los tests fallan y se restauro (C1)

### Errores

- (ninguno)

## T14

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | a0b6f4b2bb584e43f | verde | APPROVED |

### Resúmenes

- C1 · developer · T14 theme.test.ts con helpers robustos (ruleSelectors entra en at-rules y sin comentarios, withoutComments, declaresToken tolerante) y test.css.include acotado a ?raw.
- C1 · reviewer · T14 aprobada; ruleSelectors entra en at-rules sin comentarios, declaresToken tolerante, celdas literales y css.include acotado a ?raw sin romper tests de componente

### Decisiones

- **limitacion-documentada** — ruleSelectors no trata @keyframes ni sentencias @import previas a una regla; ningun CSS del repo las usa y el plan no lo exige (C1)
- **tdd-verificado-por-mutacion** — los 5 tests nuevos fijan salto de cabecera de at-rule, comentarios, espacios del token y class dinamica en td (C1)

### Errores

- **aserto-debil** — celdas_con_clases_literales usa <td[^>]*: un => en un atributo previo a class={ escaparia al aserto (minor) (C1)
