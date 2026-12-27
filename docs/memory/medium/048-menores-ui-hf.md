---
schema: memoria-plan/2
plan: 048-menores-ui-hf
estado: cerrado
---

# Memoria del plan 048-menores-ui-hf

## Patrones del plan

### Decisiones

- **aserto-por-identidad** — el test comprueba el modelo elegido por el destino de profile_save: fireEvent fuerza el valor del select (T7)
- **condicion-sin-test** — remove no limpia el error al terminar: el botón solo existe con la carga ya resuelta, así que el fallo inicial no puede llegar durante el borrado (T2, T3, T4)
- **limitacion-documentada** — Las 2 coincidencias de data-icon="chat" son un icono de la plantilla de archify, anotado como excepción en el plan (T6, T7, T9)
- **refactor-equivalente** — emptyListMessage conserva los tres textos previos y solo cambia el caso sin ocultos con next (T2, T4, T6, T8)
- **tdd-verificado-por-mutacion** — sin la guarda profileBusy de selectModel falla el test nuevo de cambio de modelo durante el guardado (T3, T4, T5, T6, T7)

### Errores

- **alerta-legitima-borrada** — corregido: la carga inicial borraba la alerta de un guardado fallido o de formato #339 (T4 · #339)
- **artefactos-corruptos** — target/ del worktree con .rlib a ceros (fallo de disco 2026-12-17); resuelto con cargo clean (T2)
- **diagrama-flecha-incompleta** — core-library--models dice solo «lee», pero library también importa y borra modelos (T9)
- **diagrama-tarjeta-incompleta** — las tarjetas omiten las llamadas hf de Ejecutar y el runtime guardado en los datos de la app (T9)
- **regex-plana-residual** — minor: selectorsDeclaringDisplay sigue con regex plana y atribuye a la cabecera la primera regla de un @container; hoy no afecta a ninguna celda (T6)
- **ruta-personal-en-recibos** — los recibos finalize guardan la ruta del perfil del usuario en un repo público #344 (T9 · #344)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a3ca5bf2ed6f6ce93 | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | abe132b3a5f7beceb | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | ae4fbe396910c32e8 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-27 | 1 | ad114afd270e4717d | verde | APPROVED |
| 3 | 2026-12-27 | 1 | a53e0bd68e82f0520 | verde | APPROVED |

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | af7461763220f992c | verde | APPROVED |

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a543d840cda9e4eaf | verde | APPROVED |
| 2 | 2026-12-27 | 1 | ac09a54126369a254 | verde | APPROVED |

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | ac0fdbfe571c511da | verde | APPROVED |

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | ad6ee10c3e6de0321 | verde | APPROVED |

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 0 | ab3a5a32fb23cbded | verde | CHANGES_REQUESTED |
| 2 | 2026-12-27 | 0 | ac2593b2abcb83e1b | verde | CHANGES_REQUESTED |
| 3 | 2026-12-27 | 0 | a3c74d7621d8d95f3 | verde | APPROVED |
