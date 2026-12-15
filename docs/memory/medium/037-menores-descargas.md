---
schema: memoria-plan/2
plan: 037-menores-descargas
estado: abierto
---

# Memoria del plan 037-menores-descargas

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | ad67802018f673610 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-15 | 1 | ab3f7e0055d4588ec | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 plan 037: tests de cobertura de la matriz de transiciones (49 pares) y del origen del token (localhost, host en mayusculas, puerto 443, punto final).
- C1 · reviewer · T1 solo tests; matriz 49 pares y normalizacion de origen correctas; la redireccion a localhost tambien cambia de puerto y no aisla el cambio de host (#77.1)
- C2 · developer · ciclo 2 T1, test de redireccion a localhost con un solo MockServer y rutas /hf y /f
- C2 · reviewer · T1 ciclo 2 aprobado; matriz de transiciones completa y redireccion a localhost con mismo puerto que fija la comparacion de host

### Decisiones

- **aserto-por-identidad** — la matriz compara la lista ordenada completa de 15 pares permitidos, no pares sueltos (C2)
- **condicion-sin-test** — Tests de cobertura sobre comportamiento ya correcto: pasan al primer intento, sin fase roja posible; no se hicieron mutaciones. (C1)
- **tdd-verificado-por-mutacion** — el filtrado de Authorization en redireccion es de reqwest (sin politica propia); el test con un solo MockServer y solo cambio de host fija host_str, sin codigo propio que mutar (C1, C2)

### Errores

- **condicion-sin-test** — redireccion_a_localhost_no_filtra_token cambia host y puerto a la vez; si reqwest dejara de comparar host_str seguiria en verde (minor, sin issue) (C1)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | ab54bd0880de41382 | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 safe_join rechaza finales punto/espacio, controles, caracteres de Windows y nombres reservados (D1)
- C1 · reviewer · D1 en is_safe_component con tres funciones con nombre; 6 tests de paths.rs cubren CA1 y el alta renombrada exige UnsafePath y save_count 1; gate verde

### Decisiones

- **condicion-sin-test** — cada familia de D1 (final, controles, prohibidos, reservados y numerados con superindices) tiene su test de rechazo y de aceptacion (C1)
- **tdd-verificado-por-mutacion** — mutaciones no ejecutadas por el developer pero verificadas por lectura: sin trim_end, aux .gguf se acepta y su test falla; con nombre entero, CON.gguf falla (C1)

### Errores

- (ninguno)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | ae987838c7cc02997 | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 filtro único is_model_path en hf/files.rs reutilizado por split_part; 6 tests nuevos y rechaza_no_gguf reforzado
- C1 · reviewer · is_model_path unifica el filtro de candidate_from y split_part; CA2 cubierto por tests de split.rs y files.rs; gate verde

### Decisiones

- **fuera-de-alcance-respetado** — no se añade soporte de mmproj (feature #60), solo se rechaza en el alta (C1)
- **refactor-equivalente** — candidate_from pasa a is_model_path, que es is_model_file_name(base_name(path)): mismo filtro que antes, group_gguf_files sin cambios (C1)

### Errores

- (ninguno)

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a56b16b6a347c59c7 | verde | APPROVED |

### Resúmenes

- C1 · developer · T4 hecha: UnitRequest::new con campos privados y accesores, resolve_url devuelve Option y rechaza revisión, segmentos de punto/vacíos y controles.
- C1 · reviewer · T4 aprobada: UnitRequest solo se construye validada (D3) y resolve_url devuelve Option y rechaza segmentos vacíos, de punto y controles (D4); gate verde

### Decisiones

- **condicion-sin-test** — el None de resolve_url no se alcanza desde enqueue (safe_join lo rechaza antes); se prueba solo sobre resolve_url, como fija D4 (C1)
- **refactor-equivalente** — TryFrom<DownloadRequest> delega en UnitRequest::new con los mismos mensajes; build_files calcula dest con safe_join antes de la URL y None se traduce a UnsafePath (C1)
- **tdd-verificado-por-mutacion** — sin mutaciones ejecutadas por el developer; el reviewer comprueba por lectura que quitar cada validación hace fallar su test (new_revision_invalida, segmentos_de_punto, controles) (C1)

### Errores

- (ninguno)

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a6741e8909d167eea | verde | APPROVED |

### Resúmenes

- C1 · developer · T5 plan 037: comentarios de models_dir, dest_key y reject_repeated_destinations, QueueState::unit de solo lectura y tests con claves literales
- C1 · reviewer · T5 ciclo 1 aprobado: docs de models_dir, nota NFC/NFD, comentario de defensa, QueueState::unit de solo lectura y tests con claves literales

### Decisiones

- **fuera-de-alcance-respetado** — #80.5 descartado: el cerrojo de la cola sigue siendo tokio Mutex (C1)
- **limitacion-documentada** — #80.1 NFC/NFD documentado en dest_key y #80.5 descartado; #80.3 y #80.4 cubiertos por T2/T4 commiteadas, #80 queda cerrable (C1)
- **refactor-equivalente** — unit() de solo lectura sustituye unit_mut en DownloadManager::unit y requeue sin cambiar comportamiento (C1)

### Errores

- (ninguno)

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a194b85ffe79c5364 | verde | APPROVED |

### Resúmenes

- C1 · developer · T6 hecha: catch_unwind en run_unit (D5) y start_downloading atomico con el token (D6); gate verde.
- C1 · reviewer · T6 aprobada; catch_unwind en run_unit y start_downloading atómico con el token; gate verde y mutaciones del plan verificadas por el reviewer en copia aislada

### Decisiones

- **condicion-sin-test** — token cancelado y sin cancelar de start_downloading y rama de pánico con test propio, 5 ejecuciones seguidas en verde (C1)
- **refactor-equivalente** — El pánico se traduce a Failed(Io INTERNAL_ERROR) reutilizando unit_failure y finish_run sin ramas nuevas. (C1)
- **tdd-verificado-por-mutacion** — el reviewer ejecutó las dos mutaciones de T6 (sin catch_unwind: A no termina; con transition(Downloading): [Queued, Downloading, Paused]) porque el developer no las vio en rojo (C1)

### Errores

- (ninguno)

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | ad08d7e48472f21d3 | verde | APPROVED |

### Resúmenes

- C1 · developer · T7 hecha: verify_candidates borra el .part huérfano de una Preexisting y ProgressEmitter::new sin parámetro candidates
- C1 · reviewer · T7 aprobada en C1; D7 borra el .part de la candidata verificada y el filtro de hashed queda en Pending, gate verde

### Decisiones

- **refactor-equivalente** — quitar candidates de ProgressEmitter::new es equivalente porque is_preexisting_candidate exige Pending (C1)
- **tdd-verificado-por-mutacion** — los dos tests de CA10 discriminan quitar el borrado y borrar antes de verificar (C1)

### Errores

- (ninguno)

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a1617fa82a0e90d4a | verde | APPROVED |

### Resúmenes

- C1 · developer · T8 ProgressEmitter movido a progress_emitter.rs con sink y clock inyectados y 4 tests propios; gate verde
- C1 · reviewer · T8 aprobada; ProgressEmitter movido a progress_emitter.rs sin cambios de lógica, cuatro tests del plan presentes y gate verde

### Decisiones

- **refactor-equivalente** — El cuerpo movido es idéntico salvo el constructor (sink y clock en lugar de &DownloadManager); los tests de runner.rs no se tocan (C1)
- **tdd-verificado-por-mutacion** — Con un segundo ProgressReporter para verified, un_solo_limitador_entre_fases ve dos eventos y falla, como exige el plan (C1)

### Errores

- (ninguno)

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | aefdf8a2b356acba1 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-15 | 1 | ab3cbf04560be0b76 | verde | APPROVED |

### Resúmenes

- C1 · developer · T9 progress.rs: Throttle::mark_emitted, muestras agrupadas en tramos de 100 ms y ProgressReporter::reset_speed
- C1 · reviewer · T9 correcto y gate verde, pero la mutación "anclar en la última" (get(len-1)) sobrevive a los 27 tests de progress.rs
- C2 · developer · T9 ciclo 2: añadidos muestras_a_60ms_no_se_agrupan y velocidad_tras_salir_la_primera_muestra que matan el mutante len-2 -> len-1
- C2 · reviewer · Ciclo 2 de T9: los tests muestras_a_60ms_no_se_agrupan y velocidad_tras_salir_la_primera_muestra cubren la penúltima frente a la última; gate verde

### Decisiones

- **refactor-equivalente** — force->mark_emitted y reset_speed compartido sin cambio de comportamiento; reset_speed público reexportado, lo consume T10, no es código muerto (C1)
- **tdd-verificado-por-mutacion** — La mutación .get(len - 2) -> .get(len - 1) hace fallar los dos tests nuevos (20 frente a 2 muestras; velocidad 0 cuando la muestra de 1 ms sale de la ventana) (C1, C2)

### Errores

- **condicion-sin-test** — la rama penúltima-vs-última de push_sample no tiene test que la distinga; muestras_espaciadas a 100 ms exactos no puede detectarla (C1)

## T10

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a8cf884b14bd35b76 | verde | APPROVED |

### Resúmenes

- C1 · developer · T10 emisor con fase: enter_phase vacia velocidad al cambiar de fase y finales idénticos al último no se emiten
- C1 · reviewer · T10 emisor con fase y final sin duplicar conforme a D8; 6 tests de la tabla, mutaciones M1-M3 coinciden con el plan; gate verde

### Decisiones

- **condicion-sin-test** — cambio y no cambio de fase, final duplicado y distinto cubiertos uno a uno (C1)
- **tdd-verificado-por-mutacion** — M2 (comparar solo Progress) razonada a mano: finales de descarga y verificacion son identicos salvo la fase, el test la detecta (C1)

### Errores

- (ninguno)

## T11

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a03fd2aedfeb3b443 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-15 | 1 | ad95ee2f8bd8fbda5 | verde | APPROVED |

### Resúmenes

- C1 · developer · T11 http.rs: 408 reintenta, unidad bytes sin mayusculas via strip_bytes_unit, comentario del brazo _ de classify.
- C1 · reviewer · T11 correcta y gate verde; falta una entrada con el byte 6 dentro de un caracter multibyte (p. ej. "bytesñ1-2/3"), el caso que justifica get(..6).
- C2 · developer · Ciclo 2 T11: añadidas entradas "bytesñ1-2/3" y "bytesé*/5" al test de prefijo no ASCII en http.rs.
- C2 · reviewer · T11 ciclo 2: entradas multibyte en el byte 6 añadidas; todos los CA cubiertos, gate verde

### Decisiones

- **condicion-sin-test** — "bytesñ1-2/3" y "bytesé*/5" matan la variante len()<6 + &value[..6] (pánico por frontera de carácter) (C1, C2)
- **limitacion-documentada** — classify_401_cdn_reintenta fija comportamiento ya existente (verde desde el inicio). (C1)
- **refactor-equivalente** — get(..6) + eq_ignore_ascii_case equivale al split_at_checked(6) de D10; el plan admite "o equivalente". (C1)
- **tdd-verificado-por-mutacion** — cada subtarea D10 tiene su test que falla con la mutación del plan (C1, C2)

### Errores

- **condicion-sin-test** — La mutacion "len()<6 => None; &value[..6]" sobrevive a todos los tests y paniquea con "bytesñ1-2/3" (minor: to_str() de reqwest no deja pasar no ASCII). (C1)

## T12

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a63cd77ea18f7b4c7 | verde | APPROVED |

### Resúmenes

- C1 · developer · T12: precondición de URL firmada, tests de URL inválida, esperas fijadas y doc de HttpFetcher::new.
- C1 · reviewer · T12 C1 aprobada; precondición secreto123, tests de URL inválida (rama is_builder) y esperas [1],[1],[1,2,4,8,1,2,4,8] fijadas; doc de HttpFetcher::new; gate verde

### Decisiones

- **aserto-por-identidad** — las esperas se comparan con la secuencia exacta, comprobada contra Attempts::record y delay_after (C1)
- **tdd-verificado-por-mutacion** — anular is_builder devuelve Ok(Interrupted) y rompe ambos tests de URL inválida; sin reset del contador cambian las esperas de progreso_reinicia_contador (C1)

### Errores

- (ninguno)

## T13

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 2 | ad397019f0dacfa25 | verde | APPROVED |

### Resúmenes

- C1 · developer · T13 parcial: required_bytes/ensure_space en pares y comentario de finalize_unit; omitidos 2 tests de Fs4 por premisa falsa en Windows
- C1 · developer · T13.2 hecha: probe_path extraída de Fs4DiskSpace::available con tres tests sonda_*; mutaciones verificadas.
- C1 · reviewer · T13 conforme al plan reescrito: required_bytes en pares, probe_path pura con tres tests sonda_*, comentario de finalize_unit; gate verde.

### Decisiones

- **refactor-equivalente** — probe_path extraída sin cambiar comportamiento; tests fs4 existentes intactos. (C1)
- **renombrado-final-atomico** — en finalize_unit solo cambia el comentario (rename sobreescribe en todas las plataformas y carrera try_exists/rename documentada). (C1)
- **tdd-verificado-por-mutacion** — las mutaciones del plan (pares, siempre path, last(), parent()) rompen el test esperado según el análisis de los asertos. (C1)

### Errores

- **limitacion-documentada** — fs4 en Windows resuelve el volumen con GetVolumePathNameW y available() devuelve Ok para una ruta relativa inexistente; el plan asume Err (C1)

## T14

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a03df7e086dac2958 | verde | APPROVED |

### Resúmenes

- C1 · developer · T14 store.rs: next_id saturado en load, un solo impl, tests reforzados; mutaciones verificadas y gate verde
- C1 · reviewer · T14 C1 aprobado; D12 en load con saturación, un solo impl JsonQueueStore y los dos tests reforzados como pide el plan; gate verde

### Decisiones

- **limitacion-documentada** — con un id u64::MAX persistido, next_id queda en u64::MAX (D12) y el siguiente alta desbordaría en manager.rs:350; caso absurdo, fuera de alcance (C1)
- **refactor-equivalente** — mover back_up al único impl no cambia comportamiento; los únicos asertos cambiados son los refuerzos que el plan exige (C1)
- **tdd-verificado-por-mutacion** — quitar restore_next_id rompe ajusta/cero/satura; max_id + 1 sin saturar entra en pánico en carga_next_id_satura (C1)

### Errores

- (ninguno)

## T15

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a76e9d2f52438e074 | verde | APPROVED |

### Resúmenes

- C1 · developer · T15 hecha: persist::write_atomic con sync_all en los dos save y load que propaga el fallo de la copia .bak.
- C1 · reviewer · T15 ciclo 1 aprobado; write_atomic con sync_all antes de rename y .bak fallido propagado en los dos almacenes, gate verde

### Decisiones

- **fuera-de-alcance-respetado** — config/json_file.rs conserva el patron antiguo (sin sync_all, .bak silencioso); queda fuera de T15 y se propone issue aparte (C1)
- **tdd-verificado-por-mutacion** — la mutacion let _ = back_up hace fallar los dos bak_fallido_es_error; sync_all se verifica en revision (CA6) (C1)

### Errores

- (ninguno)

## T16

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | acd98a1bf60669b24 | verde | APPROVED |

### Resúmenes

- C1 · developer · T16 hecha: is_trusted_dest en cleanup.rs acota doomed_paths a destinos coherentes; 8 tests nuevos y aserto del bloqueante en orders.rs.
- C1 · reviewer · T16 C1 aprobada; is_trusted_dest cumple D14, 9 tests de la tabla presentes y gate verde

### Decisiones

- **analizador-null-ante-duda** — is_trusted_dest no borra si dest no es base/owner/name/relative absoluta; .. en base solo cambia la base, no la cola estructural (C1)
- **limitacion-documentada** — la coherencia estructural acepta cualquier base absoluta y unidades legadas con nombres que D1 ya rechaza no se limpian; aceptado en D14 y Preguntas abiertas (C1)
- **tdd-verificado-por-mutacion** — mutaciones de absoluta, gguf, repo y filtro razonadas contra los tests: cada una rompe su caso (C1)

### Errores

- (ninguno)

## T17

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a867c23fda0a3139f | verde | APPROVED |
| 2 | 2026-12-15 | 1 | a25efb5131e73b732 | verde | APPROVED |

### Resúmenes

- C1 · developer · T17 plan 037: texto del plan 006 alineado con network_failure, is_builder y nota NFC/NFD de dest_key
- C1 · reviewer · T17 ciclo 1, texto de T5.4, tabla de T5, T6.2 y Riesgos del plan 006 cuadra con transfer.rs y manager.rs; gate verde
- C2 · developer · T17 ciclo 2: la referencia de dest_key en Riesgos del plan 006 apunta a T11.5.
- C2 · reviewer · Ciclo 2 de T17: la fila de Riesgos ya cita T11.5; T17.1 y T17.2 coinciden con transfer.rs y manager.rs; gate verde

### Decisiones

- **fuera-de-alcance-respetado** — Solo se cambió T5 por T11.5, que es donde el plan 006 define dest_key. (C1, C2)
- **limitacion-documentada** — La limitación NFC/NFD de dest_key queda descrita en Riesgos del plan 006 con un ejemplo correcto y referencia a T11.5 (C1, C2)

### Errores

- **referencia-tarea-ajena** — la fila de Riesgos remite a dest_key con «(T5)», que en el plan 006 es la transferencia; dest_key está en T11.5 (minor) (C1)

## T18

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a5a4e2af4b0419150 | verde | APPROVED |
| 2 | 2026-12-15 | 1 | ae13f774a07397f2c | verde | CHANGES_REQUESTED |
| 3 | 2026-12-15 | 1 | a3d6894c49c782be1 | verde | APPROVED |

### Resúmenes

- C1 · developer · T18.1 hecha: join_without_traversal, is_safe_component sobre is_traversal_free, remove_stale en cleanup.rs.
- C1 · reviewer · T18.1 aprobada: join_without_traversal, is_safe_component sobre is_traversal_free y remove_stale en cleanup.rs, gate verde
- C2 · developer · T18.2 hecha: previous_models_dirs en Settings (serde default), registro en set_models_dir y accesor; 7 tests nuevos.
- C2 · reviewer · T18.2 previous_models_dirs conforme a D15.1; gate verde; falta test de la rama !previous.contains(&old)
- C3 · developer · T18.2 ciclo 2: test anteriores_editadas_a_mano_no_se_duplican; mutacion verificada
- C3 · reviewer · T18.2 aprobada en C3: anteriores_editadas_a_mano_no_se_duplican cubre !previous.contains(&old); gate verde

### Decisiones

- **condicion-sin-test** — la rama de duplicados queda cubierta con settings.json editado a mano ([M, X] con efectiva X) (C1, C2, C3)
- **fuera-de-alcance-respetado** — solo settings.rs; allowed y base guardada siguen para T18.3 (C1, C2, C3)
- **refactor-equivalente** — mover ':' de has_forbidden_char a is_traversal_free deja safe_join igual; sus tests siguen sin tocar (C1)
- **tdd-verificado-por-mutacion** — traza manual: sin !contains(&old) el test nuevo da [M, X, X] y falla (C1, C2, C3)

### Errores

- **condicion-sin-test** — settings.rs:96 quitar !previous.contains(&old) no rompe ningun test (minor, sin issue) (C2)
