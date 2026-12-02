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

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-02 | 1 | ada516dd1d1dd7db5 | verde | APPROVED |

### Resúmenes

- C1 · developer · T5 disposición lista + detalle en Explore.svelte con {#key}, estados vacíos, leyenda y CSS; Explore.test.ts reescrito (21 tests)
- C1 · reviewer · T5 aprobada; lista + detalle con {#key}, CA1-CA4, CA6, CA7 y CA9 cubiertos; gate verde; 3 minor (CSS de apilado y altura, error de alta tardío, selección conservada sin test)

### Decisiones

- **condicion-sin-test** — D2 (selección conservada tras búsqueda nueva) no tiene test propio; se acepta como minor porque no es un CA (C1)
- **fuera-de-alcance-respetado** — h2 del detalle se asierta por subcadena ("open"/"other") porque ModelDetail aún muestra el id completo; T6 lo afina (C1)
- **limitacion-documentada** — el punto de ruptura 760px no coincide con el envoltorio real (~960px con nav 14rem y padding de main); se verificará en T7 (C1)

### Errores

- **reserva-sin-test** — enqueue sin guarda de selección: un fallo de downloads_enqueue_hf que llega tras cambiar de fila se muestra en el panel del otro modelo (minor) (C1)

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-02 | 1 | a8a00bbfcd48fffa8 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-02 | 1 | a0912f1546d1bce2c | verde | APPROVED |

### Resúmenes

- C1 · developer · T6 panel de detalle con cabecera, etiquetas, Tu equipo, filas de variante con meter y boton primario en la recomendada
- C1 · reviewer · T6 cumple CA8 y CA11 con tests y gate verde, pero el td de cuantizacion con display:flex rompe la tarjeta de variante
- C2 · developer · T6 ciclo 2: .variant-quant pasa a div dentro del td para no cambiar el display de la celda (#170)
- C2 · reviewer · Ciclo 2 de T6: corrección de #170 verificada (td sin clase con div.variant-quant) y test celdas_sin_display_propio validado por mutación; gate verde

### Decisiones

- **aserto-por-identidad** — test celdas_sin_display_propio cruza las clases de los td de VariantRow.svelte con las reglas de explore.css (C1, C2)
- **csp-estricta** — meter con pseudo-elementos webkit en explore.css, sin atributos style (C1)
- **limitacion-documentada** — meter solo con appearance sin prefijo y pseudo -webkit-meter-*; valido en WebView2 y WKWebView recientes, verificacion visual en T7 (C1)
- **tdd-verificado-por-mutacion** — el test de celdas falla al reintroducir class="variant-quant" (u otra clase con display) en un td; #170 cerrado (C2)

### Errores

- **aserto-debil** — celdas_sin_display_propio solo detecta class="..." literal en td, no class={...} ni class: (minor, sin issue) (C1, C2 · #170)
- **display-en-celda** — .variant-quant cambia el display del td a flex, la celda pierde table-cell y la tarjeta queda desalineada (#170) (C1 · #170)

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-02 | 1 | afe546dadf0d1b658 | verde | APPROVED |

### Resúmenes

- C1 · developer · T8 plan 012: escala de espaciado, barras de scroll integradas, shell a la ventana y Explorar con scroll por columna y apilado por container (solo CSS + tests).
- C1 · reviewer · T8 plan 012 revisada: tokens de espaciado, barras integradas, shell a la ventana y Explorar con scroll por columna y apilado por container; gate verde, CA14/CA15 automatizables cubiertos, resuelve #167.

### Decisiones

- **aserto-por-identidad** — El punto de apilado 44rem se deriva de flex-basis y gap leidos del CSS; height 100% de .explore resuelve contra el content box de main (item flex estirado), sin desbordamiento. (C1)
- **fuera-de-alcance-respetado** — Solo CSS y tests; container-type en main no afecta a otras secciones (sin position fixed ni dependencia de ancho intrinseco). (C1)

### Errores

- (ninguno)

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-02 | 1 | af8fe7016fedb7704 | verde | APPROVED |

### Resúmenes

- C1 · developer · T9 foco sin recorte (tokens y padding de la lista) y ventana 1600x1000 con ajuste al área útil
- C1 · reviewer · T9 aprobada; tokens de foco, padding de la lista, ventana 1600x1000 y fit_main_window con unidades físicas coherentes; gate verde

### Decisiones

- **aserto-por-identidad** — ruleBody de theme.test.ts ignora comentarios en el selector, porque el comentario previo al @supports se pegaba a la regla de foco (C1)
- **fuera-de-alcance-respetado** — restaurar desde maximizado en pantalla pequeña puede devolver la ventana de 1600x1000 con la barra fuera; se verifica en T7.9 (C1)
- **limitacion-documentada** — fit_main_window sin test unitario (monitor real); la decisión pura exceeds_work_area tiene 6 tests y T7.9 cubre el resto (C1)
- **refactor-equivalente** — ruleBody quita comentarios /* */ del selector; solo amplía coincidencias, no debilita tests previos (C1)

### Errores

- (ninguno)
