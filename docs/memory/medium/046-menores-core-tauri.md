---
schema: memoria-plan/2
plan: 046-menores-core-tauri
estado: cerrado
---

# Memoria del plan 046-menores-core-tauri

## Patrones del plan

### Decisiones

- **aserto-por-identidad** — el mensaje de salida del proceso se compara entero y no por caracteres sueltos (T4)
- **condicion-sin-test** — cada límite de validate y el serde(default) de ProfilesFile quedan cubiertos; comprobado por lectura, sin repetir las mutaciones (T5, T8, T10, T12)
- **fuera-de-alcance-respetado** — la tarjeta de la UI dice "2 y 3" y core "2, 3" como fija P4; no se toca la UI (T2, T6, T8, T9, T10)
- **limitacion-documentada** — con borrado parcial y fallo del índice gana PartialDelete: la referencia sobrante sale como Missing y se puede quitar (T2, T3, T4, T5, T6, T7, T8, T9, T10)
- **limpieza-best-effort** — La prueba de escritura huérfana se borra y se reintenta una sola vez, solo con AlreadyExists (T3)
- **refactor-equivalente** — library_models_dir en run_blocking y list_entries sin cerrojo durante el escaneo, comprobados leyendo el diff como prevé el plan (T10, T11)
- **reintento-unico-acotado** — solo AlreadyExists borra la prueba y reintenta; cualquier otro fallo sigue siendo "no se puede escribir" (T3)
- **respuesta-usuario-sobre-plan** — P2 sustituye a D9: se conserva el resumen del primer shard presente, no summary None (T9)
- **ruta-canonica-para-identidad** — delete_local reutiliza resolves_to_any de scan; las otras mayúsculas ya las cubre referencia_con_otras_mayusculas_sale_como_local (T9, T10)
- **tdd-verificado-por-mutacion** — tests sobre código existente: cada límite y el serde(default) mutados hacen fallar su test; deshecho a la inversa (T2, T5, T6, T7, T10, T11, T12)
- **test-sustituido-por-plan** — el test del fichero que bloquea se reemplazó porque D13 contradice su escenario (T3)
- **valor-degenerado-elevado** — LogBuffer::new eleva capacity a 1 y max_line_bytes a los 3 bytes de la elipsis en lugar de rechazarlos (D1, #116) (T4)

### Errores

- **aserto-sin-ceder-control** — el test de CA9 comprueba killed() sin settle() previo: una orden de kill enviada pero aún no procesada no se detectaría (minor) (T7)
- **comentario-inexacto** — El comentario del test de la carpeta dice que el reintento vuelve a fallar, pero falla remove_file y no hay reintento; ver #100 (T3 · #100)
- **condicion-sin-test** — nada prueba que un fallo al escribir el índice tras borrar llegue como Io: tragarse el error deja los tests en verde (minor, #104) (T10 · #104)
- **hook-r11-falso-positivo** — el hook R11 rechazó órdenes Bash con código en línea que no escribían la memoria; se usó Edit (T12)
- **paridad-std-socket** — sustituir TcpListener::bind por socket2 perdió el SO_REUSEADDR de std en Unix, #340 (T6 · #340)
- **reuseaddr-perdido-en-unix** — bound_without_listening no activa SO_REUSEADDR en Unix y un puerto en TIME_WAIT sale ocupado al reiniciar (#340) (T6 · #340)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | aa8f1232013816da5 | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a56ff2099ed874c80 | verde | APPROVED |
| 2 | 2026-12-27 | 1 | a173d85ad6f91ef1b | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | ab669fc44d80cf0ff | verde | APPROVED |

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a28e20e986da63331 | verde | APPROVED |

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | ad61282a0eaf5398a | verde | CHANGES_REQUESTED |
| 2 | 2026-12-27 | 1 | abcf40c2a591ad02c | verde | APPROVED |

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a24b5e7ddf74a7557 | verde | APPROVED |
| 2 | 2026-12-27 | 1 | a14dc03051d59ddca | verde | APPROVED |

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a9b90622e29544d8a | verde | APPROVED |

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a2b9050c9d298d234 | verde | APPROVED |

## T10

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | ad50bf1e274ccd6f8 | verde | APPROVED |
| 2 | 2026-12-27 | 1 | ae04db5f1250f88cb | verde | APPROVED |

## T11

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a8c230d73884a9bd6 | verde | APPROVED |

## T12

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a261215d778f71c64 | verde | APPROVED |
