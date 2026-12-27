---
schema: memoria-plan/2
plan: 048-menores-ui-hf
estado: abierto
---

# Memoria del plan 048-menores-ui-hf

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a3ca5bf2ed6f6ce93 | verde | APPROVED |

### Resúmenes

- C1 · developer · constante de formatCount renombrada (#258), test memory_usage_unified (#270), cfg(test) redundante quitado (#269)
- C1 · reviewer · T2 aprobada sin hallazgos; CA2, CA3 y CA4 verificados con tests y gate en verde

### Decisiones

- **condicion-sin-test** — memory_usage_unified fija comportamiento ya existente: pasa antes del cambio, como prevé T2.1 (C1)
- **refactor-equivalente** — formatCount solo cambia nombres de constantes; los cinco tests format_count siguen en verde sin tocarlos (C1)

### Errores

- **artefactos-corruptos** — target/ del worktree con .rlib a ceros (fallo de disco 2026-12-17); resuelto con cargo clean (C1)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | abe132b3a5f7beceb | verde | APPROVED |

### Resúmenes

- C1 · developer · tests de rechazo obsoleto, campo restaurado al reintentar (#260) y orden con respuesta nueva (#271)
- C1 · reviewer · T3 aprobada en ciclo 1; CA5, CA6 y CA7 cubiertos con tests deterministas y sin cambios de producción

### Decisiones

- **condicion-sin-test** — El rechazo obsoleto y la restauración del campo tras reintentar ya se cumplían; los tests fijan el comportamiento (C1)
- **tdd-verificado-por-mutacion** — cada test se vio fallar al mutar temporalmente la guarda, el retry o la selección (C1)

### Errores

- (ninguno)

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | ae4fbe396910c32e8 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-27 | 1 | ad114afd270e4717d | verde | APPROVED |
| 3 | 2026-12-27 | 1 | a53e0bd68e82f0520 | verde | APPROVED |

### Resúmenes

- C1 · developer · publish limpia la alerta de la carga inicial del token y dos tests cubren el fallo tardío o durante un guardado (#261)
- C1 · reviewer · CA8 y CA9 cumplidos y con test, pero limpiar el error en publish borra alertas legítimas al llegar la carga inicial
- C2 · developer · submit y remove limpian la alerta al completarse; la carga inicial ya no borra alertas del guardado, con dos tests (#261, #339)
- C2 · reviewer · resuelta la alerta borrada (#339): publish ya no la toca y solo la limpian los éxitos de guardar o borrar; CA8 y CA9 cubiertos
- C3 · developer · el fallo de la carga inicial ya no sustituye la alerta de una acción del usuario y publishCompleted desaparece (#339)
- C3 · reviewer · ciclo 3 de T4 sin hallazgos; la alerta de una acción del usuario prevalece sobre el fallo de la carga inicial y CA8, CA9 y #339 se cumplen

### Decisiones

- **condicion-sin-test** — remove no limpia el error al terminar: el botón solo existe con la carga ya resuelta, así que el fallo inicial no puede llegar durante el borrado (C1, C2, C3)
- **refactor-equivalente** — remove publica directamente y la limpieza de error queda solo en submit, su único caso posible (C3)
- **tdd-verificado-por-mutacion** — los dos tests nuevos fallaron con «Sin conexión» antes de usar error ??= en la carga inicial (C1, C2, C3)

### Errores

- **alerta-legitima-borrada** — corregido: la carga inicial borraba la alerta de un guardado fallido o de formato #339 (C1, C2 · #339)

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | af7461763220f992c | verde | APPROVED |

### Resúmenes

- C1 · developer · T5 (#262, #263): asertos de iconos de LibraryCard endurecidos y error de orden de QueueItem probado con Pausar sobre Queued
- C1 · reviewer · revisión de T5 (#262, #263) sin hallazgos; solo cambian dos ficheros de test y el gate está en verde

### Decisiones

- **tdd-verificado-por-mutacion** — cada svg de LibraryCard con aria-hidden="false" y visibleActionError sin comparar version hacen fallar su test, mutando en memoria con un plugin de Vite (C1)

### Errores

- (ninguno)
