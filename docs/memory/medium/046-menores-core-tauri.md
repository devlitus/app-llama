---
schema: memoria-plan/2
plan: 046-menores-core-tauri
estado: abierto
---

# Memoria del plan 046-menores-core-tauri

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
