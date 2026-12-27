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

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a543d840cda9e4eaf | verde | APPROVED |
| 2 | 2026-12-27 | 1 | ac09a54126369a254 | verde | APPROVED |

### Resúmenes

- C1 · developer · T6 (#266): helpers CSS de theme.test.ts con escáner de etiquetas <td> y recorrido único cssRules por llaves
- C1 · reviewer · CA12 cubierto por los 7 tests nuevos y asertos sobre CSS reales sin cambios; gate en verde
- C2 · developer · ciclo 2 de T6 (#266): selectorsDeclaringDisplay sobre cssRules y regex de overflow que ignora text-overflow
- C2 · reviewer · Los dos minor del C1 están corregidos con el helper común selectorsDeclaring; mismos resultados sobre los CSS reales y gate en verde

### Decisiones

- **limitacion-documentada** — cssRules no separa reglas anidadas con &; ningún CSS del proyecto usa anidamiento, solo @container y @supports (C1)
- **refactor-equivalente** — display y overflow comparten selectorsDeclaring sobre cssRules; comparado con las regex antiguas en los 6 CSS, solo cambian cabeceras @container por su selector real (C1, C2)
- **tdd-verificado-por-mutacion** — los 2 tests nuevos fallaban con las regex anteriores antes del arreglo (C2)

### Errores

- **regex-plana-residual** — minor: selectorsDeclaringDisplay sigue con regex plana y atribuye a la cabecera la primera regla de un @container; hoy no afecta a ninguna celda (C1)

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | ac0fdbfe571c511da | verde | APPROVED |

### Resúmenes

- C1 · developer · T7 (#259): el reintento del perfil muestra «Cargando perfil…»; tests de reintento y de la guarda del selector al guardar
- C1 · reviewer · Revisión de T7 (#259): CA13 y CA14 cubiertos, gate verde, sin hallazgos

### Decisiones

- **aserto-por-identidad** — el test comprueba el modelo elegido por el destino de profile_save: fireEvent fuerza el valor del select (C1)
- **limitacion-documentada** — CA14 se comprueba por el modelId del segundo guardado: fireEvent.change fuerza el valor del select desactivado (C1)
- **tdd-verificado-por-mutacion** — sin la guarda profileBusy de selectModel falla el test nuevo de cambio de modelo durante el guardado (C1)

### Errores

- (ninguno)

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | ad6ee10c3e6de0321 | verde | APPROVED |

### Resúmenes

- C1 · developer · Explorar distingue páginas sin modelos de texto con «Cargar más» mediante la función pura emptyListMessage (#307)
- C1 · reviewer · T8 revisada: emptyListMessage reúne los textos del estado vacío de Explorar y CA15 queda cubierto, sin hallazgos

### Decisiones

- **refactor-equivalente** — emptyListMessage conserva los tres textos previos y solo cambia el caso sin ocultos con next (C1)

### Errores

- (ninguno)
