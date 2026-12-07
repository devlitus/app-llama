---
schema: memoria-plan/2
plan: 019-ajustes-subnavegacion
estado: abierto
---

# Memoria del plan 019-ajustes-subnavegacion

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-07 | 1 | abeb349f1ce63a1e2 | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 view-model de Ajustes (apartados, runtimeDot, tokenDot) con sus tests; gate en verde.
- C1 · reviewer · view-model de Ajustes (apartados, runtimeDot, tokenDot) fiel a D2/D3 con los 6 tests de la tabla; gate verde

### Decisiones

- **aserto-por-identidad** — los tests usan toEqual exacto sobre ids, labels, descripciones y cada tono/etiqueta, incluida la precedencia de present:false sobre invalid (C1)

### Errores

- (ninguno)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-07 | 1 | a02c48b9c266d2e4b | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 view-model de llama.cpp (hardwareChips, runtimeSummary, BackendOption.hint) con tests y marcado provisional; gate verde.
- C1 · reviewer · hardwareChips, runtimeSummary y pistas de backend conformes a D5, con la tabla de tests completa; el gate está en verde y no quedan usos de describeHardware ni de describeStatus

### Decisiones

- **aserto-por-identidad** — los tests usan toEqual exacto sobre chips, title/detail y hints de cada backend, incluida la variante Metal y gestionado sin backend (C1)
- **fuera-de-alcance-respetado** — RuntimeSettings.svelte solo cambia las llamadas; el marcado final queda para T5 (C1)
- **refactor-equivalente** — las partes de los chips son las mismas que unía describeHardware, y RuntimeSettings.test.ts pasa sin cambios con el marcado provisional (C1)

### Errores

- **fixture-rigido** — resumen_gestionado_sin_backend estrecha tipos con un throw porque managed() no admite backend null (minor) (C1)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-07 | 1 | a074e035e2d6e6020 | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 vista Ajustes con subnavegación, cuatro paneles montados, Acerca de, settings.css y .visually-hidden movido a app.css; gate verde.
- C1 · reviewer · T3 aprobada; vista Ajustes con subnavegación, 4 paneles montados con hidden, Acerca de y settings.css conforme a D1, D2, D8 y D9; gate verde

### Decisiones

- **aserto-por-identidad** — fireEvent.click en lugar de user-event aceptado; asertos exactos de aria-current, hidden, h2 y descripción por apartado (C1)
- **fuera-de-alcance-respetado** — no toca App.svelte, navigation.ts ni nav/.shell/main de app.css; sin trabajo de T4-T8 (sin puntos, tarjetas ni selector) (C1)
- **limitacion-documentada** — regex de prefijo admite .settings a secas porque D1 fija la raíz .settings; contradicción del plan, desviación aceptada (C1)

### Errores

- **aserto-debil** — ruleSelectors fusiona la cabecera @container con su primera regla, así que ajustes_clases_con_prefijo y ajustes_no_toca_el_sidebar no ven el primer selector del bloque (minor) (C1)
- **reserva-sin-test** — .settings-panel button min-height 44px, .settings-sidebar h1 y cabecera de sección sin aserto en theme.test.ts (minor, el plan no lo exige en T3) (C1)

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-07 | 1 | a4b35a6030c72efd0 | verde | APPROVED |

### Resúmenes

- C1 · developer · T4 puntos de estado en la subnavegación (StatusDot, onStatusChange en Runtime y Token, descripción accesible) con sus tests; gate verde.
- C1 · reviewer · T4 puntos de estado en la subnavegación aprobada; gate verde, CA3 y CA4 cubiertos, sin trabajo de T5-T8; dos minor

### Decisiones

- **aserto-por-identidad** — puntos verificados por clase de tono exacta y toHaveAccessibleDescription exacta; span oculto fuera del botón validado por nombre accesible exacto (C1)
- **fuera-de-alcance-respetado** — solo StatusDot, callbacks onStatusChange, puntos en el nav y su CSS; sin tarjetas ni selector de carpeta (C1)
- **limitacion-documentada** — desviaciones aceptadas: within en la region por el span oculto duplicado y mockCommands con overrides y shouldMockEvents (C1)

### Errores

- **aserto-debil** — token_avisa_del_estado_al_cargar usa toHaveBeenCalledWith en vez de comprobar la lista exacta de llamadas (minor) (C1)
- **refactor-equivalente** — no-null ! en Settings.svelte:51,57 evitable con {@const dot = dots[section.id]} (minor) (C1)

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-07 | 1 | afb84f0337e646dbd | rojo | CHANGES_REQUESTED |
| 2 | 2026-12-07 | 1 | ab47f9d488b99582f | verde | APPROVED |

### Resúmenes

- C1 · developer · T5 panel llama.cpp con tarjeta de estado, chips, backends en tarjetas radio, progreso y pie, con CSS y tests; gate verde.
- C1 · reviewer · T5 cumple D4, D5 y D9, el script solo cambia imports y el gate está en verde, pero el each de chips con clave por texto rompe el panel con GPU repetidas
- C2 · developer · T5 C2: clave de índice en los chips de hardware para soportar GPUs repetidas (#222)
- C2 · reviewer · Ciclo 2 de T5; la clave por índice en los chips resuelve #222, con test de GPU repetidas y gate en verde

### Decisiones

- **aserto-por-identidad** — el test de GPU repetidas comprueba la lista exacta de chips, duplicados incluidos (C1, C2)
- **deuda-aceptada-usuario** — los minors del ciclo 1 (radioNames, ámbito del texto de progreso, condición redundante) se aplazan a issues (C2)
- **fuera-de-alcance-respetado** — no se adelanta CSS ni marcado de T6 a T8 (sin settings-danger-button ni settings-token-row) (C1)
- **refactor-equivalente** — el script de RuntimeSettings solo cambia imports; status && action equivale a la condición previa de action (C1)

### Errores

- **aserto-debil** — Chips de hardware con clave por texto rompían con 2 GPU iguales (each_key_duplicate), issue #222 (C1, C2 · #222)
- **clave-each-duplicada** — each de hardwareChips con clave por texto lanza each_key_duplicate con dos GPU iguales, también en producción #222 (C1 · #222)

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-07 | 1 | a20e30df6570c80f7 | verde | APPROVED |

### Resúmenes

- C1 · developer · T6 panel Hugging Face con tarjeta de estado, campo Sustituir/Token de acceso, nota y CSS; gate verde.
- C1 · reviewer · T6 panel Hugging Face conforme a D6 y D9; lógica, publish y onStatusChange intactos; gate verde; un minor de aserto de CSS.

### Decisiones

- **aserto-por-identidad** — Tests nuevos con texto exacto, clases exactas e id del input; el delete adaptado comprueba que vuelve "Token de acceso". (C1)
- **fuera-de-alcance-respetado** — Sin trabajo de T7 ni T8; solo cambian marcado, clases y tests de TokenSettings y reglas de token en settings.css. (C1)

### Errores

- **aserto-debil** — campo_de_token_tactil no comprueba border-radius: var(--radius-sm) (exigido en T6.2) ni flex: 1 1 14rem; minor, sin issue. (C1)

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-07 | 1 | a64c45303bb92b5ed | verde | APPROVED |

### Resúmenes

- C1 · developer · T7 selector de carpeta movido de Biblioteca a Ajustes > Almacenamiento, con textos nuevos, onChanged opcional y CSS en settings.css; gate verde.
- C1 · reviewer · T7 mueve ModelsDirPicker a Ajustes > Almacenamiento con textos de D7, onChanged opcional y CSS en settings.css; gate verde, CA7 cubierto

### Decisiones

- **aserto-por-identidad** — El test de App comprueba el remontaje por el orden de comandos IPC: el segundo library_list va despues de library_set_models_dir y falla si Biblioteca no se remonta (C1)
- **fuera-de-alcance-respetado** — App.svelte, navigation.ts y los tests existentes de App no cambian; T8 no se adelanta (C1)
- **refactor-equivalente** — Borrar directorio_antes_de_la_lista y cambiar_el_directorio_recarga_la_lista esta justificado: su garantia pasa a biblioteca_sin_directorio_de_modelos y al test de App (C1)

### Errores

- (ninguno)
