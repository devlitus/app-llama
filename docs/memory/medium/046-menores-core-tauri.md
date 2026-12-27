---
schema: memoria-plan/2
plan: 046-menores-core-tauri
estado: abierto
---

# Memoria del plan 046-menores-core-tauri

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | aa8f1232013816da5 | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 (#99) la tabla GGML comprueba con literales los 36 ids Known y el builder desbordado se define una sola vez
- C1 · reviewer · T2 (#99) aprobada; los 36 ids Known quedan fijados con literales y el builder desbordado se define una vez

### Decisiones

- **fuera-de-alcance-respetado** — PTQ1_0 (id 143) confirmado en ggml master; va a la issue #350 y no a esta tarea (C1)
- **limitacion-documentada** — ggml master ya tiene PTQ1_0 (id 143, COUNT 144); la tabla llega al 43 y lo da como Unknown (C1)
- **tdd-verificado-por-mutacion** — 72 mutaciones en copia externa (bloque y tamaño de los 36 ids) y el id 10 a 85 hacen fallar tabla_ggml_con_literales (C1)

### Errores

- (ninguno)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a56ff2099ed874c80 | verde | APPROVED |
| 2 | 2026-12-27 | 1 | a173d85ad6f91ef1b | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 (#100) la prueba de escritura huérfana ya no bloquea la carpeta de modelos: se borra y se reintenta una vez
- C1 · reviewer · T3 (#100) cumple D13 y CA12; gate verde; un minor en un comentario de test
- C2 · developer · corregido el comentario inexacto del test de la prueba de escritura que es carpeta (minor del ciclo 1)
- C2 · reviewer · T3 (#100) ciclo 2: comentario del test de la carpeta corregido y exacto; gate verde; sin hallazgos

### Decisiones

- **limitacion-documentada** — el comentario del test describe ya el fallo real: remove_file no borra un directorio y su error se traduce a "no se puede escribir" (C2)
- **limpieza-best-effort** — La prueba de escritura huérfana se borra y se reintenta una sola vez, solo con AlreadyExists (C1)
- **reintento-unico-acotado** — solo AlreadyExists borra la prueba y reintenta; cualquier otro fallo sigue siendo "no se puede escribir" (C1)
- **test-sustituido-por-plan** — el test del fichero que bloquea se reemplazó porque D13 contradice su escenario (C1)

### Errores

- **comentario-inexacto** — El comentario del test de la carpeta dice que el reintento vuelve a fallar, pero falla remove_file y no hay reintento; ver #100 (C1 · #100)

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | ab669fc44d80cf0ff | verde | APPROVED |

### Resúmenes

- C1 · developer · T4 (#115, #116) LogBuffer eleva sus mínimos, transition documentada y asertos de estado exactos
- C1 · reviewer · T4 aprobada sin hallazgos: mínimos de LogBuffer según D1, doc de transition fiel al match y aserto completo del mensaje

### Decisiones

- **aserto-por-identidad** — el mensaje de salida del proceso se compara entero y no por caracteres sueltos (C1)
- **limitacion-documentada** — LogBuffer::new eleva capacity a 1 y max_line_bytes a la elipsis en vez de rechazarlos (D1) (C1)
- **valor-degenerado-elevado** — LogBuffer::new eleva capacity a 1 y max_line_bytes a los 3 bytes de la elipsis en lugar de rechazarlos (D1, #116) (C1)

### Errores

- (ninguno)

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a28e20e986da63331 | verde | APPROVED |

### Resúmenes

- C1 · developer · T5 (#119, #120): spawn_error, output_channel testeable, contrato de take_output y lint undocumented_unsafe_blocks
- C1 · reviewer · T5 aprobada en el ciclo 1: spawn_error, output_channel, contrato de take_output y lint de unsafe cumplen D2-D4, CA6 y CA7

### Decisiones

- **condicion-sin-test** — CA7 verificado por mutacion: sin el SAFETY de CreateJobObjectW clippy falla en windows_job.rs:27 y restaurado queda en verde (C1)
- **limitacion-documentada** — el uso de spawn_error dentro de TokioSpawner::spawn no tiene test: la carrera is_file/spawn no se reproduce de forma determinista (C1)
- **tdd-verificado-por-mutacion** — en una copia temporal, quitar cualquiera de los 9 comentarios SAFETY de windows_job.rs hace fallar clippy con -D warnings (C1)

### Errores

- (ninguno)

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | ad61282a0eaf5398a | verde | CHANGES_REQUESTED |
| 2 | 2026-12-27 | 1 | abcf40c2a591ad02c | verde | APPROVED |

### Resúmenes

- C1 · developer · T6 (#118) T6.1 y T6.2: el puerto se comprueba en 0.0.0.0 con un bind sin listen (socket2), sin disparar el Firewall
- C1 · reviewer · T6.1 y T6.2 cumplen D5 y sus tests, pero el bind sin SO_REUSEADDR es una regresión en macOS con TIME_WAIT
- C2 · developer · Ciclo 2 de T6, SO_REUSEADDR solo en Unix en el bind sin listen, con test de TIME_WAIT verificado en WSL
- C2 · reviewer · SO_REUSEADDR solo en Unix resuelve #340, con test que falla sin el arreglo en Linux; gate verde y D5 y Riesgos coherentes

### Decisiones

- **fuera-de-alcance-respetado** — CA8 (T6.3) queda como comprobación manual del usuario en la build instalada (C1)
- **limitacion-documentada** — la rama Unix se comprueba en Linux (WSL), no en un Mac; CA8 sigue como comprobación manual (T6.3) (C1, C2)
- **tdd-verificado-por-mutacion** — al quitar set_reuse_address en una copia en WSL solo falla puerto_con_conexiones_en_time_wait_esta_libre (C2)

### Errores

- **paridad-std-socket** — sustituir TcpListener::bind por socket2 perdió el SO_REUSEADDR de std en Unix, #340 (C2 · #340)
- **reuseaddr-perdido-en-unix** — bound_without_listening no activa SO_REUSEADDR en Unix y un puerto en TIME_WAIT sale ocupado al reiniciar (#340) (C1 · #340)

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a24b5e7ddf74a7557 | verde | APPROVED |
| 2 | 2026-12-27 | 1 | a14dc03051d59ddca | verde | APPROVED |

### Resúmenes

- C1 · developer · T7 (#122): run_id de ejecución para que una parada en espera no corte un arranque posterior
- C1 · reviewer · CA9 y D6 cumplidos; la parada tardía devuelve NotRunning y el arranque nuevo sigue en Starting (issue #122); solo menores
- C2 · developer · Ciclo 2 de T7: el test de parada en espera cede el control antes de comprobar que no se mató el arranque posterior
- C2 · reviewer · El minor del ciclo 1 queda resuelto; el test cede el control con settle() antes de mirar killed() y sigue siendo determinista (issue #122)

### Decisiones

- **limitacion-documentada** — shutdown trata como nada que hacer el NotRunning por cambio de run_id, según D6; un arranque colado justo al salir no se para (C1)
- **tdd-verificado-por-mutacion** — settle() solo usa yield_now y el sondeo guionizado repite loading, así que el estado Starting es estable; 25 repeticiones en verde (C1, C2)

### Errores

- **aserto-sin-ceder-control** — el test de CA9 comprueba killed() sin settle() previo: una orden de kill enviada pero aún no procesada no se detectaría (minor) (C1)

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a9b90622e29544d8a | verde | APPROVED |

### Resúmenes

- C1 · developer · T8 (#102, #107) group_of y shards repetidos como grupo propio, summarize(first, rest) y enlaces que fallan en CI
- C1 · reviewer · T8 aprobada en el ciclo 1: agrupación sin índices repetidos, group_of sin rama muerta y link_file con panic en CI; gate en verde

### Decisiones

- **condicion-sin-test** — se añade test de group_of con la referencia repetida, que devuelve su propio grupo y no el del modelo (C1)
- **fuera-de-alcance-respetado** — una referencia cuya extensión cambió de caja en disco (.gguf a .GGUF) sale como repetida e incompleta; se deriva de D7 y queda como observación minor (C1)
- **limitacion-documentada** — con CI=true en un Windows sin privilegio de enlaces fallan 5 tests de library; es lo que pide D14 y el runner de GitHub corre como runneradmin, a confirmar en la CI del PR (C1)

### Errores

- (ninguno)

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a2b9050c9d298d234 | verde | APPROVED |

### Resúmenes

- C1 · developer · T9 (#103) deduplica referencias por ruta canónica y el split sin shard 1 cita el nombre del shard en los errores
- C1 · reviewer · T9 aprobada: deduplicación Local/Referenced por ruta canónica y split sin shard 1 según P2, sin hallazgos

### Decisiones

- **fuera-de-alcance-respetado** — El borrado Local compara el índice por ruta exacta: se avisa para T10 (#104), no se exige en T9 (C1)
- **limitacion-documentada** — Si canonicalize falla se compara por id, como fija D8 (C1)
- **respuesta-usuario-sobre-plan** — P2 sustituye a D9: se conserva el resumen del primer shard presente, no summary None (C1)
- **ruta-canonica-para-identidad** — una referencia cuyo primer fichero es un fichero Local (canonicalize) se descarta; si falla, se compara por id (C1)

### Errores

- (ninguno)

## T10

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | ad50bf1e274ccd6f8 | verde | APPROVED |
| 2 | 2026-12-27 | 1 | ae04db5f1250f88cb | verde | APPROVED |

### Resúmenes

- C1 · developer · borrar un modelo local quita sus referencias del índice, tolera shards ya borrados y MissingShards se lee bien
- C1 · reviewer · T10 aprobada: borrado coherente con el índice, NotFound como ya borrado y mensaje de shards según P4; un menor de test (issue #104)
- C2 · developer · ciclo 2: test de fallo al escribir el índice tras borrar en delete_model; producción sin cambios
- C2 · reviewer · ciclo 2 de T10 aprobado: el fallo del índice tras borrar ya tiene test y producción no cambia

### Decisiones

- **condicion-sin-test** — result.and(forgotten) queda cubierto: library.json.tmp como carpeta fuerza el Err(Io) (C1, C2)
- **fuera-de-alcance-respetado** — la tarjeta de la UI dice "2 y 3" y core "2, 3" como fija P4; no se toca la UI (C1)
- **limitacion-documentada** — con borrado parcial y fallo del índice gana PartialDelete: la referencia sobrante sale como Missing y se puede quitar (C1)
- **refactor-equivalente** — canonical_paths y resolves_to_any de scan.rs se reutilizan en delete.rs; IndexStore::remove se sustituye por remove_all (C1)
- **ruta-canonica-para-identidad** — delete_local reutiliza resolves_to_any de scan; las otras mayúsculas ya las cubre referencia_con_otras_mayusculas_sale_como_local (C1)
- **tdd-verificado-por-mutacion** — en una copia fuera del repo, descartar forgotten rompe solo el test nuevo (123 ok, 1 fallo) (C1, C2)

### Errores

- **condicion-sin-test** — nada prueba que un fallo al escribir el índice tras borrar llegue como Io: tragarse el error deja los tests en verde (minor, #104) (C1 · #104)

## T11

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a8c230d73884a9bd6 | verde | APPROVED |

### Resúmenes

- C1 · developer · T11 de 046: comandos de biblioteca sin trabajo en el hilo async ni cerrojo durante el escaneo, USER_AGENT único y tests de sink y JSON
- C1 · reviewer · T11 aprobada sin hallazgos; CA13 cubierto y gate en verde

### Decisiones

- **refactor-equivalente** — library_models_dir en run_blocking y list_entries sin cerrojo durante el escaneo, comprobados leyendo el diff como prevé el plan (C1)
- **tdd-verificado-por-mutacion** — Los tests de sink y JSON cubren código previo; fallan al mutar el nombre del evento y un campo del modelo (C1)

### Errores

- (ninguno)
