---
schema: memoria-plan/2
plan: 015-biblioteca-tarjetas
estado: abierto
---

# Memoria del plan 015-biblioteca-tarjetas

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | a139b11dce98df4fc | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 view-model (cardSpecs, statusTone, revealLabel, deleteLabel) y fixtures summaryFixture/entryFixture con 7 tests
- C1 · reviewer · T1 view-model (cardSpecs, statusTone, etiquetas) y fixtures compartidos; 7 tests del plan presentes, gate verde, sin hallazgos

### Decisiones

- **fuera-de-alcance-respetado** — Library.test.ts, format.ts y types.ts sin tocar; duplicado de fixtures aceptado hasta T5 según plan (C1)

### Errores

- (ninguno)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | a679b64bf233e845f | verde | APPROVED |

### Resúmenes

- C1 · developer · LibraryCard con enlace estirado, library.css base (rejilla, tarjeta, chips, estado) y tests de CSS en theme.test.ts
- C1 · reviewer · LibraryCard y library.css base conformes a D3/D4/D5/D10; gate verde, todos los tests de T2 presentes con asertos exactos

### Decisiones

- **aserto-por-identidad** — tarjeta_seleccionar compara con entry.id del fixture en vez del literal del plan; equivalente, aceptado como minor (C1)
- **csp-estricta** — tono por clases tone-* y card-status-*, sin style= y sin hex en library.css (test tarjeta_sin_style y sin_hex ampliado) (C1)
- **fuera-de-alcance-respetado** — ModelRow.svelte y Library.svelte intactos hasta T5 (C1)

### Errores

- **aserto-debil** — tarjeta_iconos_ocultos solo exige icons.length > 0; no fija 2 SVG con Ready y 3 con Incomplete (minor) (C1)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | a1357cc8b56b83c2e | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 plan 015: LibraryModelDetail con div.library-detail, headingId y dl de 13 campos, CSS del detalle y tests
- C1 · reviewer · LibraryModelDetail con raíz div.library-detail, headingId y dl de 13 pares en el orden de D6; CSS del detalle y 7 tests del plan; gate verde

### Decisiones

- **aserto-por-identidad** — pairs() compara la lista exacta de 13 pares y detalle_sin_resumen fija las 8 etiquetas con guion en orden (C1)
- **fuera-de-alcance-respetado** — Library.svelte solo pasa headingId; library.css aún no se importa en la vista (llega en T5) (C1)

### Errores

- (ninguno)

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | ac655a7e4a3750939 | verde | APPROVED |

### Resúmenes

- C1 · developer · T4 ModelDrawer (velo, dialogo, Escape, foco inicial) con CSS y tests de componente y tema
- C1 · reviewer · ModelDrawer cumple D7 y D10 (dialogo con aria-labelledby, cierre con boton/Escape/velo, foco inicial, oyente ligado al montaje); gate verde, sin hallazgos

### Decisiones

- **aserto-por-identidad** — Asertos exactos: onClose 0/1 veces, activeElement por identidad, z-index 1 y 2, aria-hidden ["true"] (C1)
- **csp-estricta** — Panel sin style= y CSS solo con tokens y color-mix; panel_sin_style lo cubre (C1)
- **fuera-de-alcance-respetado** — overflow acotado y reglas no pisadas de .library-drawer quedan para T6 segun el plan (C1)

### Errores

- (ninguno)

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | a259d9d1c43b5edf5 | verde | APPROVED |

### Resúmenes

- C1 · developer · T5 vista de Biblioteca en cuadrícula de LibraryCard, ModelRow borrado, tests adaptados a tarjetas
- C1 · reviewer · T5 sustituye la tabla por ul.library-grid de LibraryCard, borra ModelRow y adapta Library.test.ts; lógica de load/remove/reveal/oyente intacta; gate verde

### Decisiones

- **aserto-por-identidad** — los asertos adaptados son más estrictos (textos completos de estado, nombres de botón únicos, clases empty-state/error-text); contexto y shards los cubre detalle_campos_completos (C1)
- **refactor-equivalente** — script de Library.svelte sin cambios de lógica; fixtures locales sustituidos por entryFixture/summaryFixture idénticos campo a campo (C1)

### Errores

- **formato-manual** — minor: Library.svelte:12 import con sangría de 4 espacios y LibraryCard importado fuera del orden alfabético (C1)

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | aea3015b52d2d83db | verde | APPROVED |

### Resúmenes

- C1 · developer · T6 cabecera, herramientas y scroll de la Biblioteca (estructura D2 sin panel, clases D9, CSS D10) con gate verde
- C1 · reviewer · T6 aprobada; estructura D2, clases D9 y CSS D10 correctos, textos y lógica de ImportPanel/ModelsDirPicker/Library sin cambios, gate verde

### Decisiones

- **aserto-por-identidad** — Asertos exactos (toBe sobre compareDocumentPosition, listas exactas de selectores con overflow) (C1)
- **fuera-de-alcance-respetado** — la corrección de sangría del import (#181) se acepta por trivial; el orden alfabético sigue en #181 (C1)
- **refactor-equivalente** — Library.svelte solo reordena el marcado (cabecera, directorio, scroll); load/reveal/remove y oyentes intactos (C1)

### Errores

- **aserto-debil** — biblioteca_reglas_clave_no_se_pisan no quita comentarios del selector (ruleBody sí): una redefinición precedida de /* */ pasaría sin detectarse (minor) (C1)

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | a0019897562c10e68 | verde | APPROVED |

### Resúmenes

- C1 · developer · T7 Library.svelte usa ModelDrawer con inert, foco devuelto tras tick y limpieza de selectedId al recargar; 8 tests nuevos y 3 adaptados.
- C1 · reviewer · T7 aprobada: ModelDrawer hermano de library-content con inert, foco devuelto tras tick, selectedId limpiado en load; gate verde (610 tests UI, 0 omitidos)

### Decisiones

- **aserto-por-identidad** — aserto sobre la propiedad .inert aceptado: Svelte asigna inert como propiedad (DOM_BOOLEAN_ATTRIBUTES) y en WebView2/WKWebView se refleja como atributo (C1)
- **limitacion-documentada** — jsdom 31 no implementa inert ni lo tiene en cuenta al enfocar: el await tick() de closeDetail no es verificable en unitarios y lo cubre T8.4 manual (C1)

### Errores

- **condicion-sin-test** — si el modelo desaparece con el panel abierto, el foco cae en body y trigger queda apuntando a un nodo desmontado (minor, sin issue) (C1)
