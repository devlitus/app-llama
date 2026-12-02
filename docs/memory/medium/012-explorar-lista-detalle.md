---
schema: memoria-plan/2
plan: 012-explorar-lista-detalle
estado: abierto
---

# Memoria del plan 012-explorar-lista-detalle

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-02 | 1 | aa289d9a35a0caa52 | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 tokens de tema, tema oscuro global, barra lateral con tokens y theme.test.ts con contrastes; gate verde.
- C1 · reviewer · T1 tokens D7, tema oscuro global, foco visible, botones base y nav a 44 px; gate verde; desviacion de vite.config verificada como necesaria

### Decisiones

- **aserto-por-identidad** — tokens_definidos_con_su_valor usa toEqual sobre todos los tokens hex, asi que detecta tokens de mas o con otro valor (C1)
- **limitacion-documentada** — test.css.include en vite.config.ts es necesario: sin el, app.css?raw llega vacio y 8 de 11 tests de theme.test.ts fallan (verificado con config temporal) (C1)

### Errores

- (ninguno)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-02 | 1 | a57c5622af406bb1e | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 funciones de fila (splitRepoId, resultSubtitle, fitTone, searchRowLabel) con tests; formatDate eliminado y ModelCard sin fecha
- C1 · reviewer · T2 view-model de fila correcto y gate verde; solo menores por casos de la tabla de tests no reproducidos literalmente

### Decisiones

- **refactor-equivalente** — ModelCard solo pierde fecha e import; formatDate sin otros usos (grep) (C1)

### Errores

- **aserto-debil** — faltan los casos de la tabla splitRepoId("") y resultSubtitle(id sin autor, gguf null); nombres de test difieren del plan (minor) (C1)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-02 | 1 | a2f3f51087f8aebd1 | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 detailTags y memoryUsage en view-model.ts con 11 tests del plan; gate verde
- C1 · reviewer · T3 detailTags y memoryUsage conformes al plan; 11 tests del plan en verde, gate verde

### Decisiones

- **condicion-sin-test** — cada rama de memoryUsage (unificada, VRAM, RAM, sin base, base 0, tope) tiene test propio (C1)
- **tdd-verificado-por-mutacion** — sin rojo previo, se razonan mutantes: floor, sin tope y >=100 caen; Math.ceil y base RAM en unificada sobreviven (C1)

### Errores

- **aserto-debil** — ningun test tiene fraccion < 0,5 (Math.ceil pasa, test.ts:316) y memory_usage_unified usa gpu = ram (test.ts:293); minor (C1)

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-02 | 1 | a75d8ecea820985a4 | verde | APPROVED |

### Resúmenes

- C1 · developer · T4 fila compacta ModelCard (props selected/onSelect, punto de encaje, contadores con glifos aria-hidden), CSS con tokens y tests adaptados.
- C1 · reviewer · T4 fila compacta ModelCard revisada; CA5 y CA11 (fila) cubiertos por 10 tests, gate verde, sin hallazgos

### Decisiones

- **aserto-por-identidad** — los tests de Explore que buscaban el id por texto pasan a ByRole button con nombre anclado ^id, sin debilitar la intención (C1)
- **fuera-de-alcance-respetado** — Explore.svelte solo cambia props e import de explore.css; la estructura queda para T5 (C1)
- **tdd-verificado-por-mutacion** — Tests nuevos ejecutados en rojo (10 fallos) antes de implementar. (C1)

### Errores

- (ninguno)
