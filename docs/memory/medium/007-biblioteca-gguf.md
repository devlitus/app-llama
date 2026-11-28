---
schema: memoria-plan/2
plan: 007-biblioteca-gguf
estado: cerrado
---

# Memoria del plan 007-biblioteca-gguf

## Patrones del plan

### Decisiones

- **aritmetica-u128-sin-desborde** — producto y suma con checked_* cubiertos por producto_desbordado y suma_desbordada; TYPE_AND_OFFSET_BYTES fijado por el truncado que exige fin == len (T3)
- **aserto-por-identidad** — library_reveal y library_delete se comprueban con toEqual sobre los args exactos ({ id }), sin rutas (T3, T4, T6, T8, T9, T10, T11, T12, T13, T14)
- **condicion-sin-test** — la cota de fin de datos (alineacion + offset + nbytes por tipo ggml) va en el lector gguf (T3/T4), no en T8, y exige ampliar el plan (T3, T4)
- **csp-estricta** — dialog:allow-message basta para ask (plugin-dialog 2.8.4 invoca plugin:dialog|message) (T11)
- **deuda-aceptada-usuario** — hallazgos de T1 atendidos: builder con magic/version/contadores falsos, metodos del lector ya usados y test de longitud u64::MAX sin reserva (T1, T2)
- **formato-version-dual** — io::Result es coherente con LibraryError::Io de T9; IndexStore::load hace de constructor en lugar de new+load del plan (menor) (T7)
- **fuera-de-alcance-respetado** — boton Importar deshabilitado y api.ts minima hasta T14 aceptados (T5, T8, T9, T10, T13)
- **limitacion-documentada** — no se registraron pasos individuales ni el tiempo de escaneo por modelo; macOS solo cubierto por CI (T1, T2, T3, T5, T6, T7, T8, T9, T10, T11, T14)
- **origen-estricto-link** — Una referencia puede guardar cualquier shard: al borrar un Referenced se quitan del índice todos los ficheros del grupo que figuren en él (T9)
- **refactor-equivalente** — ImportGate con Arc<AtomicBool> en lugar de importing: Mutex<bool> es equivalente y testeable sin DownloadManager (T2, T3, T4, T5, T6, T7, T8, T10, T11, T12)
- **renombrado-final-atomico** — comprobación de destino antes y después de copiar y rollback de finales renombrados aceptados; TOCTOU residual asumido por el plan (T10)

### Errores

- **aserto-debil** — Una mutacion (reveal con ruta) sobrevivio porque el fixture tenia files[0] igual a id; se corrigio el test con ficheros distintos. (T3, T4, T8, T10, T13, T14 · #98, #105, #106)
- **canonizar-sigue-enlace** — import_reference canoniza el fichero y guarda el blob de destino sin nombre .gguf; split referenciado pierde shards #106 (T10 · #106)
- **codigo-muerto** — scan.rs group_with_siblings: el unwrap_or_else final ya es inalcanzable porque la referencia siempre está entre los candidatos. (T1, T6, T8, T9, T10)
- **condicion-sin-test** — remove() en Library.svelte no tiene guarda de reentrada: un segundo Borrar durante el borrado da UnknownModel espurio (menor) (T1, T2, T3, T4, T5, T7, T9, T10, T11, T13, T14 · #98)
- **enlace-simbolico-ignorado** — resolve_import_set reutiliza collect_gguf_files (sin seguir enlaces): un shard enlazado (caché HF) se importa solo, sin MissingShards #105 (T10 · #105)
- **fixture-distinto-del-plan** — minor: T11.2 del plan sigue describiendo importing: Mutex<bool> en LibraryAppState; el código usa import_gate: ImportGate (T2, T4, T8, T10, T12 · #98)
- **reserva-sin-test** — el rechazo de confirmDelete (ask) en remove() no se captura: promesa rechazada sin aviso con errorMessage (menor) (T14)
- **tdd-fuera-de-orden** — R4: el developer escribió tests y código a la vez (segunda vez en el plan 007, tras T1); se valida con mutaciones, pero no es TDD. (T5)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | ac7cf3d0a95a7e8b9 | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | a3f30bfebad09ae75 | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | a47f09c68dfa65746 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-28 | 1 | a7e365f25da51f27f | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | a4930bfccf4f703a3 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-28 | 1 | a9eae40b2809b32f9 | verde | APPROVED |

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | a332b0be297d79c8e | verde | APPROVED |

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | ae926b413c6797716 | verde | APPROVED |

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | a515040f54c55802b | verde | APPROVED |

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | a91e017223b539457 | verde | APPROVED |

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | a5c3ea4377234c9b9 | verde | APPROVED |

## T10

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | ab9a9b6c484b06c33 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-28 | 1 | aed1ecb3f9e32b47f | verde | APPROVED |

## T11

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | ad0737041e58de77c | verde | APPROVED |

## T12

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | a1165603d78c05a1e | verde | APPROVED |

## T13

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | a6aec98daa6eecefc | verde | APPROVED |

## T14

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | a461678354d48d6e5 | verde | APPROVED |
| 2 | 2026-11-28 | 0 | ab4362e372b4357e8 | verde | APPROVED |
