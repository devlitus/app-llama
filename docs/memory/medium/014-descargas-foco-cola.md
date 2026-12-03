---
schema: memoria-plan/2
plan: 014-descargas-foco-cola
estado: abierto
---

# Memoria del plan 014-descargas-foco-cola

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | a628d4c5886a1aac9 | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 plan 014: tokens success-text/warning-text, .empty-state/.error-text movidos a app.css, .icon-button/.link-button y downloads.css vacío, con tests de tema.
- C1 · reviewer · T1 plan 014 revisada: tokens de estado, base compartida en app.css, icon/link-button y downloads.css vacío; gate verde y CA11 (parte T1) cubierto.

### Decisiones

- **condicion-sin-test** — Minor aceptado: los :hover de .icon-button/.link-button (D12) no tienen test; base_compartida solo mira explore.rest, como fija el plan. (C1)
- **fuera-de-alcance-respetado** — Solo CSS de app/explore, downloads.css vacío y theme.test.ts; .empty-state/.error-text movidos con el mismo cuerpo y Explorar los sigue usando. (C1)

### Errores

- (ninguno)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | a8f774f9b798cff39 | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 view-model con isFailed, isFinished, isVerifying y partitionUnits (D2) con sus tests.
- C1 · reviewer · partitionUnits y predicados de estado conformes a D2; 10 tests del plan mas uno extra, gate verde.

### Decisiones

- **refactor-equivalente** — filter + sort estable sobre copia: no muta la entrada (cubierto con Object.freeze) y conserva el orden del store por rango. (C1)

### Errores

- **aserto-debil** — minor sin issue: upcomingRank repite la regla en ejecucion de isRunning (privada en store.svelte.ts); TDD sin rojo verificado, mitigado por tests que fallan al quitar el sort o el orden de pickFocus. (C1)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | adb903882913f0a64 | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 view-model del foco (mainProgress, progressPercent, rateDetail, phaseSteps, focusEyebrow, focusSubtitle) con TDD rojo-verde
- C1 · reviewer · T3 aprobada; mainProgress, progressPercent, rateDetail, phaseSteps, focusEyebrow y focusSubtitle cumplen D3-D6 y los 15 tests de la tabla; gate verde

### Decisiones

- **refactor-equivalente** — mainProgress replica literalmente bytesOnDisk/main de DownloadItem; DownloadItem se deja intacto hasta T8 como manda el plan (C1)

### Errores

- (ninguno)

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | abbfff268068a2d9b | verde | APPROVED |

### Resúmenes

- C1 · developer · T4 view-model de cola y terminadas (queueStatus, queueProgress, upcomingHeading, finishedDetail) con TDD.
- C1 · reviewer · T4 queueStatus/queueProgress/upcomingHeading/finishedDetail conformes a D7/D8; 10 tests de la tabla presentes; gate verde; sin hallazgos.

### Decisiones

- **condicion-sin-test** — Paused sin bytes en disco da barra con value 0 y Downloading sin evento usa el snapshot vía mainProgress; coherente con el foco (T3), sin test propio pero sin riesgo. (C1)
- **fuera-de-alcance-respetado** — La rama por defecto "En cola" para estados no activos se acepta: partitionUnits nunca pasa Failed/Completed/Cancelled a la cola. (C1)

### Errores

- (ninguno)

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | af467bcd0f2c4fb7a | verde | APPROVED |

### Resúmenes

- C1 · developer · T5 unit-actions.ts (ACTION_LABELS, actionAriaLabel, runUnitCommand) con 4 tests de la tabla
- C1 · reviewer · T5 unit-actions.ts conforme a D11; 4 tests de la tabla cubren etiquetas, aria-label, comandos y error; gate verde

### Decisiones

- **refactor-equivalente** — ACTION_LABELS y COMMANDS replican DownloadItem; duplicación temporal aceptada hasta T8 según plan (C1)

### Errores

- (ninguno)

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | a922425406d4e22f3 | verde | APPROVED |

### Resúmenes

- C1 · developer · FocusedDownload con fases y barras gruesa/fina, CSS de foco y 2 tests de CSS en theme.test.ts
- C1 · reviewer · FocusedDownload cumple D3/D12 (fases, barras gruesa/fina, acciones compartidas), CA2/CA3/CA12 cubiertos y gate verde; un minor de asertos por posicion

### Decisiones

- **csp-estricta** — barras progress con pseudo-elementos webkit y sin atributos style, verificado por foco_sin_style y barras_con_pseudo_elementos (C1)
- **fuera-de-alcance-respetado** — el panel .downloads-focus y el {#key} quedan para T8; DownloadItem intacto hasta su borrado (C1)

### Errores

- **aserto-debil** — foco_verificando_no_retrocede y foco_verificando_sin_evento identifican las barras por posicion y no por nombre accesible (minor) (C1)

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | ac92e53f36af75646 | verde | APPROVED |

### Resúmenes

- C1 · developer · T7 hecha: QueueItem, FailureNotice, CSS de cola y aviso, test de contraste del aviso; gate verde.
- C1 · reviewer · QueueItem y FailureNotice cumplen D10-D12 y los 14 tests de la tabla; gate verde; diff limitado a T7 tras el prettier restaurado

### Decisiones

- **aserto-por-identidad** — Botones de la cola y del aviso localizados por nombre accesible (aria-label con el nombre del modelo), barras por getByRole name. (C1)
- **condicion-sin-test** — rama defensiva de FailureNotice con estado no Failed (motivo vacio) aceptada sin test: el padre solo pasa fallidas (C1)
- **fuera-de-alcance-respetado** — sin role=alert anidado: el error de reintento va en p.error-text dentro del aviso, como pide D10 (C1)

### Errores

- **reserva-sin-test** — minor: QueueItem no deshabilita el boton mientras la orden esta pendiente; doble clic envia dos ordenes (mismo patron que el foco de T6) (C1)

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | af45051975c9a9a2e | verde | CHANGES_REQUESTED |
| 2 | 2026-12-03 | 2 | acdc0bb8d6d06748f | verde | APPROVED |

### Resúmenes

- C1 · developer · T8 disposición de Descargas (avisos, foco, cola), CSS de apilado D14, borrado de DownloadItem y tests de vista.
- C1 · reviewer · Vista de Descargas con avisos, foco y cola correcta y con tests; el @container no anula el flex del foco por orden de cascada
- C2 · developer · T8 ciclo 2: bloque @container movido al final de downloads.css, test de cascada y dos asertos reforzados en Downloads.test.ts
- C2 · developer · Revertido el reformateo de prettier en theme.test.ts (solo 3 tests añadidos) y reformateado Downloads.test.ts al estilo del repo (~100 cols)
- C2 · reviewer · ciclo 2 de T8; #177 resuelto (@container al final y test de cascada), minors del ciclo 1 corregidos, gate verde

### Decisiones

- **condicion-sin-test** — el orden en cascada del @container queda fijado por descargas_apilado_gana_en_la_cascada; #177 cerrado (C2)
- **fuera-de-alcance-respetado** — onNavigate sin declarar en T8 es aceptable (App.svelte lo pasa por cast a todas las vistas); se declara en T9 con su uso (C1)
- **refactor-equivalente** — Sin config de prettier en el repo: no se ejecuta; formato a mano sin cambiar tests ni asertos (C2)
- **tdd-verificado-por-mutacion** — test descargas_apilado_gana_en_la_cascada visto en rojo con el CSS previo y verde tras mover el bloque (C2)

### Errores

- **aserto-debil** — regla del foco posterior al @container anulaba el apilado, issue #177 (C1, C2 · #177)

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | a8a16e69bbcdff470 | verde | APPROVED |

### Resúmenes

- C1 · developer · T9 bloque Terminadas con Abrir (onNavigate) y Limpiar secuencial en Downloads.svelte, CSS y 7 tests.
- C1 · reviewer · T9 Terminadas con Abrir y Limpiar secuencial cumple D8, D9, D15, CA7 y CA8 con 7 tests; gate verde y T8.1 completa.

### Decisiones

- **aserto-por-identidad** — terminadas_detalle ordena los nombres de botón antes de comparar; el conjunto exacto sigue verificado. (C1)
- **condicion-sin-test** — limpiar_no_duplica_peticiones fallaría con 2 llamadas tras el segundo clic si se duplicara el bucle; la unidad Paused mantiene la vista montada. (C1)
- **limitacion-documentada** — la guarda if (clearing) return duplica a disabled porque jsdom despacha clics en botones disabled; inocua en WebView. (C1)

### Errores

- (ninguno)
