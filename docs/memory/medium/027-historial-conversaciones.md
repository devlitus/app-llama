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
