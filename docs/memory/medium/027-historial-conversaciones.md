---
schema: memoria-plan/2
plan: 027-historial-conversaciones
estado: cerrado
---

# Memoria del plan 027-historial-conversaciones

## Patrones del plan

### Decisiones

- **aislamiento-por-resetmodules** — El bloque de historial recarga App y @testing-library/svelte por test; recargar solo App duplica el runtime de Svelte y falla (T11)
- **analizador-null-ante-duda** — Con estado del servidor desconocido o info pendiente no se afirma que el modelo difiera; se oculta el aviso (T12)
- **aserto-por-identidad** — Los botones de título se buscan con /^Título/ para no confundirlos con "Opciones de Título" (T3, T6, T8, T9, T10)
- **condicion-sin-test** — El aviso solo se evalua tras server.start() resuelto; con Starting/Ready exige info no nula (T7, T9, T10, T12)
- **fuera-de-alcance-respetado** — solo cambian Chat.svelte, Chat.test.ts y 4 reglas de chat.css sin overflow; theme.test.ts no se toca (T1, T2, T3, T7, T9, T10, T11, T12)
- **hash-en-spawn-blocking** — El Mutex se toma y suelta dentro de spawn_blocking, nunca cruza un .await; un único store retiene el bloqueo exclusivo de T4 (T5)
- **limitacion-documentada** — drop del store de datos y de cada repeticion fuera de la medida evita Busy por el bloqueo exclusivo (T1, T2, T4, T5, T8, T9, T10, T13)
- **refactor-equivalente** — Las reglas nuevas van antes del bloque @container de chat.css porque chat_reglas_clave_no_se_pisan prohibe selectores .chat tras ese bloque (T2, T4, T6, T7, T8, T9, T10, T11, T12)
- **reloj-real-en-test** — los tests de fecha fijan timeZone UTC o Europe/Madrid y no dependen de la zona de la máquina (T2, T6)
- **tdd-verificado-por-mutacion** — se acepta el rojo comprobado por mutacion porque los tests puros cubren la tabla del plan (T7, T9, T13)
- **tests-aislados-por-modulo** — Recargar App junto con testing-library en cada test evita arrastrar el estado de los singletons sin duplicar el runtime de Svelte (#289) (T11)
- **turno-vacio-excluido** — start_turn rechaza contenido vacío antes de abrir la transacción; finish_turn valida estado y predicted_ms antes de escribir (T3)

### Errores

- **aserto-debil** — Con estado limpio history_list se llama 2 veces (refresco y apertura por defecto) en nueva_aparece_primera; el 1 anterior dependia de la contaminacion (#289) (T9, T11 · #289)
- **aviso-modelo-estado-desconocido** — modelDiffers trata info null (estado aun no hidratado) como sin servidor y el aviso parpadea en cada montaje de Chat #290 (T12 · #290)
- **condicion-sin-test** — minor: la guarda serverKnown (Chat.svelte:36) no la ejercita ningun test; el test nuevo solo mira tras settle, cuando start ya resolvio (T3, T4, T7, T9, T10, T12 · #281, #283)
- **estado-de-error-obsoleto** — openError de NavChat no vuelve a null y el alert queda toda la sesión (#287) (T10 · #287)
- **lectura-antes-de-escritura** — open lee la BD antes de guardar el parcial y de vaciar la cola del persister, y carga un asistente en streaming obsoleto #284 (T9 · #284)
- **limitacion-documentada** — minor: si server.start() rechaza tras registrar listeners, serverKnown queda falso y el aviso no aparece aunque llegue un evento de estado (Chat.svelte:47) (T12 · #290)
- **ninguno** — sin hallazgos blocker ni major; la sesion del developer lista ficheros de docs/architect ajenos a T13 (menor) (T13)
- **plan-tabla-mal-formada** — minor: la fila fichero_vacio_es_bd_nueva esta pegada a ajustes_de_conexion_aplicados en la tabla de tests de T4 del plan (T4)
- **reformateo-ajeno** — minor: el diff reenvuelve a 80 columnas lineas existentes de state.ts y state.test.ts sin cambio funcional y sin prettier configurado (T8)
- **respuesta-tardia-pisa-estado** — openDefault no vuelve a comprobar isIntact tras history.open y un open tardío pisa la conversación en curso #283 (T9 · #283)
- **segunda-instancia-sin-bloqueo** — WAL sin bloqueo exclusivo: la segunda instancia no da Busy y repair marca error el streaming de la primera, que pierde la respuesta #277 (T4 · #277)
- **test-dependiente-de-orden** — nav_chat_conversacion_nueva_aparece_primera falla al ejecutarlo solo y app_chat_sin_conversaciones no ejercita openDefault, porque el singleton guarda defaultAttempted #289 (T11 · #289)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | af9083c7a6eb930d7 | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | a6b9707e0ed28d7d4 | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | a140083268c54c450 | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | a5b8484ff055bdf75 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-14 | 1 | a80844b5116208edc | verde | APPROVED |

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | a3e8936ea147c1b5e | verde | APPROVED |

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | aa9bbf1d86ad788d4 | verde | APPROVED |

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | a82065d73a11829f6 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-14 | 1 | abdd06e40fe36c6d2 | verde | APPROVED |

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | abae15f88516c9a0b | verde | APPROVED |

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | a69a873392cc6b184 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-14 | 1 | af17fa6f2a079af8c | verde | CHANGES_REQUESTED |
| 3 | 2026-12-14 | 1 | abfdf2134b20ebd37 | verde | APPROVED |

## T10

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | a8f6a8475acdd7463 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-14 | 1 | a18aa6e4029510f50 | verde | APPROVED |

## T11

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | a6e8e41ccb4de1ec0 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-14 | 1 | a43a039b8a308fce5 | verde | APPROVED |

## T12

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | a75724d7952520f18 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-14 | 1 | ab5f74db6966896fc | verde | APPROVED |

## T13

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | a540612af28cbab72 | verde | APPROVED |
