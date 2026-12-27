# 048 — Menores de UI y HF, Explorar sin resultados y diagrama sin chat

- **Tipo:** chore
- **Estado:** hecho (2026-12-27; aprobado el 2026-12-17 con P1 = A con el texto propuesto, P2 = esperar)
- **Rama:** chore/048-menores-ui-hf
- **Fase del roadmap:** mantenimiento posterior al MVP ([docs/MVP.md](../MVP.md)). Sin funcionalidad nueva, salvo el texto de Explorar de #307.

## Objetivo

Cerrar de una vez 12 issues abiertas de UI, tests de HF, UX de Explorar y documentación. Así la lista de issues refleja solo trabajo pendiente de verdad. El usuario ve dos cambios: Explorar deja de decir «Sin resultados» cuando aún puede cargar más, y Ejecutar muestra «Cargando perfil…» mientras reintenta. El resto endurece tests y quita ruido.

## Contexto

Issues agrupadas (texto completo leído de la exportación de `gh` que preparó el orchestrator):

| Issue | Área | Resumen |
|---|---|---|
| #258 | HF (UI) | `ROUNDED_THOUSANDS_PER_MILLION` en `ui/src/lib/hf/view-model.ts:37` tiene un nombre engañoso, y `THOUSAND / 10` es un número suelto |
| #259 | Ejecutar | `Run.test.ts` usa `toHaveTextContent("x")` sin exactitud; falta test de la guarda `profileBusy` en `selectModel`; el reintento no muestra «Cargando perfil…» |
| #260 | Explorar | Falta test de un rechazo obsoleto en `explore-state.svelte.ts`; falta comprobar en la vista que el campo recupera el texto de la búsqueda fallida |
| #261 | Ajustes | `TokenSettings.svelte`: falta test del fallo inicial tardío; alerta obsoleta si la carga inicial falla durante un guardado que acaba bien |
| #262 | Biblioteca | `tarjeta_iconos_ocultos` no detecta un `svg` con `aria-hidden="false"` |
| #263 | Descargas | `error_de_orden_desaparece_con_snapshot_nuevo` usa «Reanudar» y la tabla del plan 024 decía «Pausar» |
| #266 | Tema | Helpers CSS de `theme.test.ts` con casos no cubiertos (`<td>` con `>` antes de `class`, `@keyframes`, regla tras `;`, `overflow` en at-rule anidada) |
| #269 | HF (Rust) | `#[cfg(test)]` redundante en el `mod tests` de `crates/core/src/hf/test_support.rs` |
| #270 | HF (UI) | Se quitó el test `memory_usage_unified` del plan 012 sin anotarlo |
| #271 | Explorar | `explorar_detalle_se_conserva_tras_cambiar_orden` no espera a que se aplique la 2.ª respuesta |
| #307 | Explorar | «Sin resultados» junto a «Cargar más» si las páginas revisadas no traen modelos visibles ni ocultos |
| #310 | Docs | `docs/architect/` sigue mostrando el chat, sus conexiones y SQLite |

### Pre-triaje del planner contra `main` (`f659a82`)

Las 12 siguen vigentes:

- **#258:** `view-model.ts:37` tiene `ROUNDED_THOUSANDS_PER_MILLION = 10_000` y la línea 40, `THOUSAND / 10`.
- **#259:** `Run.test.ts:259` mantiene `toHaveTextContent("x")`. `retryProfile` (`Run.svelte:107-110`) no pone `profileLoadFailed = false`. No hay test que cambie el selector durante el guardado.
- **#260:** `explore-state.test.ts` no tiene ningún test de rechazo obsoleto. `Explore.test.ts::explorar_retry_repeats_search` no mira el valor del campo.
- **#261:** `TokenSettings.test.ts` solo tiene `token_respuesta_inicial_tardia_no_pisa`, que cubre el caso de éxito. `exclusive` solo limpia `error` al empezar.
- **#262:** `LibraryCard.test.ts:110` sigue con `svg:not([aria-hidden])`.
- **#263:** `QueueItem.test.ts:136-148` sigue con «Reanudar» sobre `paused()`.
- **#266:** las regex de `theme.test.ts:184-185`, `703-708` y `710-715` no han cambiado.
- **#269:** `test_support.rs:12` mantiene `#[cfg(test)]` y `hf/mod.rs:17` ya declara el módulo `#[cfg(test)]`.
- **#270:** `view-model.test.ts` tiene `memory_usage_unified_usa_la_gpu` y `memory_usage_unified_sin_gpu_usa_la_ram`, pero no `memory_usage_unified`.
- **#271:** `Explore.test.ts:543-557`: la 2.ª respuesta trae otra vez `item("a/open")` y solo se espera el número de llamadas.
- **#307:** en `Explore.svelte:36-45`, `showNoResults` no mira `explore.next`. El backend ya recorre hasta 4 páginas (`SearchPolicy` `{20, 4}`, plan 038 T3) y descarta lo que no es de texto sin contarlo.
- **#310:** `docs/architect/arquitectura.architecture.json` tiene el componente `chat`, las conexiones `tauri-chat` y `chat-llama` y rutas a `ui/src/lib/chat/api.ts` y `commands/chat.rs`. La revisión de origen es `283b83e`.

T1 repite esta comprobación sobre la base real de la rama, por si alguna issue se cierra o el código cambia antes de empezar.

### Solape con el plan 044 (en curso)

El plan `044-perfil-valores-proveedor` (worktree `.claude/worktrees/044-perfil-valores-proveedor`) toca en T8–T10 `ui/src/views/Run.svelte` (`loadProfile`, nuevo estado `loaded`/`provider`), `ProfilePanel.svelte` y `Run.test.ts`. #259 toca justo `retryProfile`, `selectModel` y `perfil_que_falla_ofrece_reintentar`.

**Orden:**
1. T2–T6 y T8 no tocan esos ficheros y pueden hacerse ya.
2. **T7 (#259) espera a que el PR del plan 044 esté fusionado en `main`.** Antes de T7, el orchestrator rebasa `chore/048-menores-ui-hf` sobre `origin/main`, y el developer aplica #259 sobre el `Run.svelte` resultante.
3. T9 (#310) va al final y también después del merge del 044, para que el diagrama recoja `profile_provider_refresh` y la caché del proveedor.

Si el 044 se retrasa varios días, T7 y T9 se sacan a un plan propio y este plan se cierra sin ellos (P2).

## Criterios de aceptación

- **CA1** — Dado el triaje de T1, cuando termina, entonces la sección «Resultado del triaje» de este plan lista cada una de las 12 issues como `vigente` u `obsoleta` con la evidencia (fichero:línea). Además, el orchestrator tiene la lista de las que se cierran con un comentario sin cambios.
- **CA2** — Dado `formatCount`, cuando se renombra la constante, entonces `format_count_*` sigue en verde con los mismos valores (`"8,2 M"`, `"12,3 mil"`, `["1 M","1 M","999,9 mil"]`, `"1 M"`, `"999"`). Además, `view-model.ts` no contiene `ROUNDED_THOUSANDS_PER_MILLION` ni `THOUSAND / 10`.
- **CA3** — Dado `view-model.test.ts`, cuando se ejecuta, entonces existe `memory_usage_unified` con el caso del plan 012 (6 530 612 736 B; gpu = ram = 13 743 895 347, `unified`) y da `{ percent: 48, label: "48 % de la memoria utilizable" }`.
- **CA4** — Dado `crates/core/src/hf/test_support.rs`, cuando se compila con `cargo test`, entonces el `mod tests` no lleva `#[cfg(test)]` y `closed_port_base_rechaza_conexion` sigue ejecutándose (aparece en la salida de `cargo test -p app-llama-core hf::test_support`).
- **CA5** — Dado `ExploreState` con una búsqueda A en vuelo, cuando el usuario lanza la búsqueda B y luego A falla, entonces `error` sigue en `null` y `retry()` no hace ninguna petición.
- **CA6** — Dada una búsqueda «llama» que falla, cuando el usuario escribe «qwen» en el campo y pulsa «Reintentar», entonces el campo de búsqueda vuelve a valer «llama» y la petición reintentada lleva `query: "llama"`.
- **CA7** — Dado un detalle abierto en Explorar, cuando se cambia el orden y la nueva respuesta trae `c/new`, entonces, ya con `c/new` en pantalla, el `h2` del detalle sigue siendo «open» y `hf_model_detail` se ha llamado 1 vez.
- **CA8** — Dada la carga inicial del token en curso, cuando el usuario guarda un token válido, la carga inicial falla durante el guardado y el guardado acaba bien, entonces la tarjeta dice «Conectado como …» y no hay ningún `role="alert"`.
- **CA9** — Dada la carga inicial del token en curso, cuando un guardado termina bien y después llega el fallo de la carga inicial, entonces no aparece ninguna alerta y la tarjeta sigue en «Conectado como …».
- **CA10** — Dada una tarjeta de biblioteca `Ready` o `Incomplete`, cuando se cuentan sus `svg`, entonces el total es 2 o 3 y todos llevan `aria-hidden="true"`. Un `svg` con `aria-hidden="false"` hace fallar el test (se comprueba con una mutación manual que el reviewer verifica).
- **CA11** — Dada una unidad `Queued` cuya orden «Pausar» falla, cuando llega un snapshot con `version` mayor, entonces la alerta desaparece.
- **CA12** — Dados los helpers CSS de `theme.test.ts`: (a) una celda `<td onclick={() => f()} class={x}>` se detecta como clase dinámica; (b) `@keyframes` no aporta selectores; (c) una regla justo después de una sentencia `;` se cuenta; (d) un `overflow` dentro de `@media` se atribuye al selector y no a la cabecera. Además, los asertos actuales sobre `library.css`, `run.css` y `settings.css` siguen en verde sin cambiar sus valores esperados.
- **CA13** — Dado un perfil que falla al cargar, cuando el usuario pulsa «Reintentar» y la petición sigue pendiente, entonces el panel muestra «Cargando perfil…», no muestra «Reintentar» ni «No se pudo cargar el perfil» y no queda ninguna alerta. Cuando la petición acaba bien, aparece «Guardar perfil».
- **CA14** — Dado un guardado de perfil en curso, cuando se dispara `change` en el selector de modelo con otro modelo, entonces `profile_get` no se vuelve a llamar y el formulario sigue siendo el del modelo original.
- **CA15** — Dada una búsqueda cuyas páginas revisadas no traen modelos visibles ni ocultos pero sí `next`, cuando termina, entonces no aparece «Sin resultados» y sí aparecen «Ningún modelo de texto entre los resultados revisados» y «Cargar más». Sin `next`, se sigue mostrando «Sin resultados».
- **CA16** — Dado `docs/architect/`, cuando se regenera con `archify`, entonces `arquitectura.architecture.json` y `arquitectura.html` no contienen el componente `chat`, las conexiones `tauri-chat`/`chat-llama`, las rutas `ui/src/lib/chat/` ni `commands/chat.rs`, ni la palabra `SQLite`. Además, tienen componentes para Explorar, Descargas, Biblioteca, Ejecutar (`llama-server`) y Ajustes, y `README.md` cita la nueva revisión de origen.
- **CA17** — Dado el plan completo, cuando se ejecuta `node scripts/quality-gate.mjs`, entonces sale con código 0.

## Tareas

Orden previsto: T1 → (T2, T3, T4, T5, T6, T8 en cualquier orden) → T7 (tras el merge del 044) → T9.

### T1 — Triaje de las 12 issues
- **Ficheros/módulos:** solo lectura de `ui/src/`, `crates/core/src/hf/`, `docs/architect/`; escribe la sección «Resultado del triaje» de este plan.
- **Depende de:** —
- **Cubre:** CA1
- **Subtareas:**
  - [x] T1.1 Por cada issue, comprobar en la base de la rama que el fichero y la línea del «Pre-triaje» siguen igual (Grep/Read). Si una issue ya está resuelta, marcarla `obsoleta` con la evidencia, y la tarea que la cubría la deja fuera.
  - [x] T1.2 Rellenar la tabla «Resultado del triaje» (issue, estado, evidencia, tarea).
  - [x] T1.3 Devolver al orchestrator la lista de issues obsoletas para cerrarlas con `gh issue close N --comment "…"`. El comentario cita el fichero:línea que demuestra que ya está resuelta.
- **Tests unitarios:** no aplica (tarea sin código). Comprobación: la tabla tiene 12 filas y cada una lleva evidencia `fichero:línea`.

### T2 — HF: constante de `formatCount`, test unificado y `cfg(test)` redundante
- **Ficheros/módulos:** `ui/src/lib/hf/view-model.ts`, `ui/src/lib/hf/view-model.test.ts`, `crates/core/src/hf/test_support.rs`
- **Depende de:** T1
- **Cubre:** CA2, CA3, CA4 · `Closes #258`, `Closes #269`, `Closes #270`
- **Subtareas:**
  - [x] T2.1 Añadir el test `memory_usage_unified` (rojo solo si `memoryUsage` cambiara; se escribe primero y debe pasar).
  - [x] T2.2 Renombrar `ROUNDED_THOUSANDS_PER_MILLION` → `TENTHS_OF_THOUSAND_PER_MILLION` y extraer `THOUSAND / 10` a la constante `HUNDRED = 100` (o `TENTH_OF_THOUSAND = THOUSAND / 10`). Se ajusta el comentario de la línea 36 para que no repita el código (R7).
  - [x] T2.3 Quitar el `#[cfg(test)]` del `mod tests` de `hf/test_support.rs`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `memory_usage_unified` | estimación 6 530 612 736 B; `budget({ gpu_bytes: 13_743_895_347, ram_bytes: 13_743_895_347, unified: true })` | `{ percent: 48, label: "48 % de la memoria utilizable" }` |
  | `format_count_millions` (existente) | 8 181 570 | `"8,2 M"` |
  | `format_count_umbral_de_millon` (existente) | `[999_960, 999_950, 999_949]` | `["1 M", "1 M", "999,9 mil"]` |
  | `format_count_millon_exacto` (existente) | 1 000 000 | `"1 M"` |
  | `closed_port_base_rechaza_conexion` (existente, Rust) | `closed_port_base()` | `TcpStream::connect` da error; el test se sigue ejecutando sin `cfg(test)` interno |

### T3 — Explorar: rechazo obsoleto, campo tras reintento y orden con respuesta nueva
- **Ficheros/módulos:** `ui/src/lib/hf/explore-state.test.ts`, `ui/src/views/Explore.test.ts`
- **Depende de:** T1
- **Cubre:** CA5, CA6, CA7 · `Closes #260`, `Closes #271`
- **Subtareas:**
  - [x] T3.1 Test de rechazo obsoleto en `ExploreState`. Si falla, corregir `fetch` (hoy el código ya lo cumple: el test fija el comportamiento).
  - [x] T3.2 Test de vista: tras el fallo de «llama», escribir «qwen» y pulsar «Reintentar» → el `searchbox` vale «llama».
  - [x] T3.3 Reescribir `explorar_detalle_se_conserva_tras_cambiar_orden`: la respuesta con `sort: "likes"` trae `item("c/new")` y se espera con `findByRole("button", { name: /^c\/new,/ })` antes de los asertos.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `explore_state_ignora_rechazo_obsoleto` | `hf_search` 1.ª llamada (query «a») con promesa que se rechaza tarde con `{code:"Network"}`; 2.ª (query «b») resuelve `page([item("b/1")])`; se lanzan las dos y luego se rechaza la 1.ª | `error === null`, `items` = `[b/1]`, `loading === false`; `retry()` no añade llamadas (2 en total) |
  | `explorar_reintento_restaura_el_texto_buscado` | `hf_search` falla con «llama»; el usuario escribe «qwen» sin buscar; clic en «Reintentar» (ahora responde `page([item("a/ok")])`) | `searchbox` con valor «llama»; última llamada `{ query: "llama", sort: "downloads" }` |
  | `explorar_detalle_se_conserva_tras_cambiar_orden` (reescrito) | detalle de `a/open` abierto; cambio de orden a `likes`; esa respuesta trae `item("c/new")` | tras ver `c/new`: `h2` del panel = «open»; `hf_model_detail` 1 llamada; 3.ª `hf_search` con `{ query: "llama", sort: "likes" }` |

### T4 — Ajustes: fallo inicial del token tardío o durante un guardado
- **Ficheros/módulos:** `ui/src/lib/hf/TokenSettings.svelte`, `ui/src/lib/hf/TokenSettings.test.ts`
- **Depende de:** T1
- **Cubre:** CA8, CA9 · `Closes #261`
- **Subtareas:**
  - [x] T4.1 Tests en rojo: `token_fallo_inicial_tardio_no_pisa` y `token_fallo_inicial_durante_guardado_no_deja_alerta`.
  - [x] T4.2 Corrección mínima: un guardado o borrado que termina bien deja `error = null` al publicar (por ejemplo, `exclusive` limpia `error` tras `await task()` con éxito). La alerta de un fallo del propio guardado se conserva.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `token_fallo_inicial_tardio_no_pisa` | `hf_token_status` pendiente; guardar `hf_` + 34 alfanuméricos, y `hf_token_save` resuelve `{ name: "ana" }`; después se rechaza `hf_token_status` con `{code:"Network"}` | título «Conectado como ana»; `queryByRole("alert")` nulo |
  | `token_fallo_inicial_durante_guardado_no_deja_alerta` | `hf_token_status` pendiente; guardar con `hf_token_save` pendiente; rechazar `hf_token_status`; resolver `hf_token_save` `{ name: "ana" }` | título «Conectado como ana»; `queryByRole("alert")` nulo |
  | `token_settings_unauthorized` (existente) | `hf_token_save` rechaza `Unauthorized` | la alerta del guardado sigue visible (no la borra la corrección) |
  | `token_fallo_al_cargar` (existente) | `hf_token_status` rechaza sin guardado | título «No se pudo comprobar el token» y alerta visible |

### T5 — Biblioteca y Descargas: asertos de iconos y de «Pausar»
- **Ficheros/módulos:** `ui/src/lib/library/LibraryCard.test.ts`, `ui/src/lib/downloads/QueueItem.test.ts`
- **Depende de:** T1
- **Cubre:** CA10, CA11 · `Closes #262`, `Closes #263`
- **Subtareas:**
  - [x] T5.1 `tarjeta_iconos_ocultos`: comprobar que el total de `svg` es 2 (`Ready`) o 3 (`Incomplete`) y que `svg:not([aria-hidden="true"])` da 0.
  - [x] T5.2 `error_de_orden_desaparece_con_snapshot_nuevo`: usar `unit("Queued")` y «Pausar modelo-Q4_K_M», como dice la tabla del plan 024.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `tarjeta_iconos_ocultos` (endurecido) | tarjeta `Ready` y `Incomplete { missing: [2] }` | `svg` totales 2 y 3; `svg[aria-hidden="true"]` 2 y 3; `svg:not([aria-hidden="true"])` 0 |
  | `error_de_orden_desaparece_con_snapshot_nuevo` (reescrito) | `mockIPC` lanza `{code:"UnknownDownload", message:"X"}`; `unit("Queued")`; clic en «Pausar modelo-Q4_K_M»; `rerender` con `version: 2` | alerta «X» antes del `rerender`; ninguna alerta después |

### T6 — Helpers CSS de `theme.test.ts` robustos
- **Ficheros/módulos:** `ui/src/theme.test.ts`
- **Depende de:** T1
- **Cubre:** CA12 · `Closes #266`
- **Subtareas:**
  - [x] T6.1 Tests de los helpers en rojo (tabla).
  - [x] T6.2 Función `hasDynamicCellClass(source)`: detecta `class={` o `class:` en una etiqueta `<td>` aunque antes haya atributos con `>` dentro de llaves. `celdas_con_clases_literales` pasa a usarla.
  - [x] T6.3 Recorrido único `cssRules(css): { selectors: string[]; body: string }[]`, que sigue el anidamiento de llaves. Entra en `@media`, `@container`, `@supports` y `@layer`, salta el bloque de `@keyframes` y usa como preludio solo el texto posterior al último `;`. `ruleSelectors` y `selectorsDeclaringOverflow` se construyen sobre él.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `celda_dinamica_tras_atributo_con_flecha` | `<td onclick={() => f()} class={x}>a</td>` | `hasDynamicCellClass` → `true` |
  | `celda_dinamica_con_directiva_class` | `<td class:on={x}>a</td>` | `true` |
  | `celda_literal_no_es_dinamica` | `<td class="variant-size">a</td><span class={x}></span>` | `false` |
  | `rule_selectors_ignora_keyframes` | `@keyframes spin { from { a: b; } 50% { c: d; } to { e: f; } } .x { g: h; }` | `[".x"]` |
  | `rule_selectors_tras_sentencia_con_punto_y_coma` | `@import "a.css"; .a { b: c; }` | `[".a"]` |
  | `overflow_en_at_rule_anidada` | `@media (min-width: 1px) { .a { overflow: auto; } } .b { color: red; }` | `selectorsDeclaringOverflow` → `[".a"]` |
  | `overflow_ignora_keyframes` | `@keyframes k { from { overflow: hidden; } } .c { overflow-y: auto; }` | `[".c"]` |
  | `rule_selectors_entra_en_at_rules`, `rule_selectors_entra_en_media`, `rule_selectors_sin_comentarios` (existentes) | los mismos | los mismos resultados |
  | asertos existentes sobre `library.css`, `run.css`, `settings.css` | CSS reales | mismos valores esperados (p. ej. `[".library-drawer", ".library-scroll", "main:has(> .library)"]`) |

### T7 — Ejecutar: reintento del perfil con «Cargando perfil…» y guarda del selector
- **Ficheros/módulos:** `ui/src/views/Run.svelte`, `ui/src/views/Run.test.ts`
- **Depende de:** T1 y **merge del plan 044 en `main` + rebase de la rama** (ver «Solape con el plan 044»)
- **Cubre:** CA13, CA14 · `Closes #259`
- **Subtareas:**
  - [x] T7.1 Tests en rojo: el reintento pendiente muestra «Cargando perfil…» y el reintento con éxito quita la alerta.
  - [x] T7.2 `retryProfile` pone `profileLoadFailed = false` además de `error = null`, adaptado a la forma de `loadProfile` que deje el 044.
  - [x] T7.3 Aserto exacto en `perfil_que_falla_ofrece_reintentar` (`toHaveTextContent(/^x$/)`) y test de la guarda `profileBusy` de `selectModel`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `perfil_que_falla_ofrece_reintentar` (endurecido) | 1.ª `profile_get` rechaza `{code:"Io", message:"x"}`; 2.ª resuelve el perfil por defecto | alerta con texto exacto «x»; tras reintentar, «Guardar perfil» visible, `profile_get` 2 llamadas y `queryByRole("alert")` nulo |
  | `reintento_de_perfil_muestra_cargando` | 1.ª `profile_get` rechaza; 2.ª queda pendiente | tras clic en «Reintentar»: «Cargando perfil…» visible; ni «Reintentar» ni «No se pudo cargar el perfil»; sin alerta |
  | `reintento_de_perfil_fallido_vuelve_a_ofrecer_reintentar` | las dos `profile_get` rechazan | tras el 2.º fallo: «No se pudo cargar el perfil» y «Reintentar» visibles, alerta con el mensaje, `profile_get` 2 llamadas |
  | `cambiar_modelo_durante_el_guardado_no_carga_otro_perfil` | dos modelos `Ready`; `profile_save` pendiente; `fireEvent.change` del selector al 2.º modelo | `profile_get` 1 llamada; el selector sigue en el 1.º modelo; al resolver el guardado, el formulario sigue siendo el del 1.º |

### T8 — Explorar: páginas sin modelos de texto con «Cargar más» (P1 = A)
- **Ficheros/módulos:** `ui/src/lib/hf/view-model.ts` (función pura nueva), `ui/src/lib/hf/view-model.test.ts`, `ui/src/views/Explore.svelte`, `ui/src/views/Explore.test.ts`.
- **Depende de:** T1, T3 (mismo fichero de tests)
- **Cubre:** CA15 · `Closes #307`
- **Subtareas:**
  - [x] T8.1 Función pura `emptyListMessage({ settled, hiddenText, hasNext })`, que devuelve el texto del estado vacío o `null`. Reúne la lógica que hoy está repartida entre `noneFitMessage` y `showNoResults`.
  - [x] T8.2 `Explore.svelte` la usa; «Cargar más» se sigue mostrando si hay `next`.
- **Tests unitarios** (texto aprobado: «Ningún modelo de texto entre los resultados revisados»):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `vacio_sin_ocultos_con_siguiente` | `{ settled: true, hiddenText: null, hasNext: true }` | «Ningún modelo de texto entre los resultados revisados» |
  | `vacio_sin_ocultos_sin_siguiente` | `{ settled: true, hiddenText: null, hasNext: false }` | «Sin resultados» |
  | `vacio_con_ocultos_con_siguiente` | `{ settled: true, hiddenText: "2 ocultos…", hasNext: true }` | «Ninguno de los modelos revisados cabe en tu equipo» |
  | `vacio_con_ocultos_sin_siguiente` | `{ settled: true, hiddenText: "2 ocultos…", hasNext: false }` | «Ningún resultado cabe en tu equipo» |
  | `vacio_no_asentado` | `{ settled: false, hiddenText: null, hasNext: true }` | `null` |
  | `explorar_pagina_sin_texto_ofrece_cargar_mas` | `hf_search` → `page([], "https://huggingface.co/next")` | «Ningún modelo de texto entre los resultados revisados» visible; «Sin resultados» ausente; botón «Cargar más» visible |
  | `explorar_sin_resultados` (existente) | `page([])` sin `next` | «Sin resultados» visible |

### T9 — Diagrama de arquitectura sin el chat
- **Ficheros/módulos:** `docs/architect/` (`arquitectura.html`, `arquitectura.architecture.json`, `arquitectura.delivery.json`, `review-*/`, `README.md`)
- **Depende de:** T1, T7 (y, por tanto, del merge del 044), para que el diagrama refleje la app final
- **Cubre:** CA16 · `Closes #310`
- **Subtareas:**
  - [x] T9.1 Regenerar el diagrama con la skill `archify` (`.claude/skills/archify`). Lo lanza el orchestrator si un subagente no puede invocar skills. Componentes: Explorar, Descargas, Biblioteca, Ejecutar (`llama-server`) y Ajustes, con sus comandos Tauri y módulos de `app-llama-core`. Ni chat ni SQLite.
  - [x] T9.2 Sustituir los artefactos versionados, borrar los de la pasada anterior que ya no correspondan y actualizar en `README.md` la revisión de origen y la lista de ficheros.
- **Tests unitarios:** no aplica (artefacto generado). Comprobaciones:
  | Comprobación | Orden | Resultado esperado |
  |---|---|---|
  | sin restos del chat | `Grep -i "\"chat\"\|tauri-chat\|chat-llama\|lib/chat/\|commands/chat\.rs\|sqlite" docs/architect` | 0 coincidencias, salvo las 2 de `data-icon="chat"` en `arquitectura.html`, que son un icono de la plantilla de archify |
  | secciones presentes | `Grep` de «Explorar», «Descargas», «Biblioteca», «Ejecutar», «Ajustes» en `arquitectura.architecture.json` | ≥ 1 coincidencia de cada una |
  | revisión citada | `README.md` | la revisión corta es un commit de la rama posterior al merge del 044 |
  | huellas coherentes | `arquitectura.delivery.json` | SHA-256 de `arquitectura.html` y del JSON iguales a los de los ficheros versionados |

## Resultado del triaje

Comprobado el 2026-12-17 sobre la base de la rama (`f659a82`). Las 12 issues siguen vigentes; no hay ninguna que cerrar sin cambios.

| Issue | Estado | Evidencia | Tarea |
|---|---|---|---|
| #258 | vigente | `ui/src/lib/hf/view-model.ts:37` (`ROUNDED_THOUSANDS_PER_MILLION`), `:40` (`THOUSAND / 10`) | T2 |
| #259 | vigente | `ui/src/views/Run.test.ts:259` (`toHaveTextContent("x")`); `ui/src/views/Run.svelte:107-110` (`retryProfile` solo pone `error = null`) | T7 |
| #260 | vigente | `ui/src/lib/hf/explore-state.test.ts:80-97` solo cubre respuesta obsoleta, ningún rechazo; `ui/src/views/Explore.test.ts:399-416` no mira el valor del campo | T3 |
| #261 | vigente | `ui/src/lib/hf/TokenSettings.test.ts:195-212` solo cubre el caso de éxito; no hay test del fallo inicial tardío | T4 |
| #262 | vigente | `ui/src/lib/library/LibraryCard.test.ts:110` (`svg:not([aria-hidden])`) | T5 |
| #263 | vigente | `ui/src/lib/downloads/QueueItem.test.ts:136-148` usa `paused()` y «Reanudar» | T5 |
| #266 | vigente | `ui/src/theme.test.ts:184-185` (`<td[^>]*class`), `:703-708` (`ruleSelectors`), `:710-715` (`selectorsDeclaringOverflow`) | T6 |
| #269 | vigente | `crates/core/src/hf/test_support.rs:12` (`#[cfg(test)]`) con `crates/core/src/hf/mod.rs:17-18` ya bajo `#[cfg(test)]` | T2 |
| #270 | vigente | `ui/src/lib/hf/view-model.test.ts:479` y `:487` (solo `memory_usage_unified_usa_la_gpu` y `_sin_gpu_usa_la_ram`) | T2 |
| #271 | vigente | `ui/src/views/Explore.test.ts:543-557` (la 2.ª respuesta repite `a/open` y solo espera el número de llamadas) | T3 |
| #307 | vigente | `ui/src/views/Explore.svelte:36-45` (`showNoResults` no mira `explore.next`) | T8 |
| #310 | vigente | `docs/architect/arquitectura.architecture.json:49`, `:241-252` (componente `chat`), `:461`, `:522` (`tauri-chat`, `chat-llama`) | T9 |

## Fuera de alcance

- Cualquier issue abierta que no esté en la lista (#258 #259 #260 #261 #262 #263 #266 #269 #270 #271 #307 #310).
- Los cambios del plan 044 en Ejecutar (proveedor, campos nuevos): T7 solo aplica #259 sobre lo que deje el 044.
- Cambiar `SearchPolicy` o el número de páginas que recorre el backend.
- Rediseñar el diagrama más allá de quitar el chat y reflejar las secciones actuales.
- Editar los planes cerrados 012, 024 y 025: las discrepancias de #263 y #270 se resuelven en el código de tests.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| El 044 cambia `loadProfile`/`retryProfile` y T7 choca con él | T7 espera al merge del 044 y se hace tras rebasar; los tests de T7 se expresan por comportamiento visible, no por variables internas |
| El 044 tarda y bloquea el cierre del plan | P2: si pasan varios días, sacar T7 y T9 a un plan propio y cerrar este con T1–T6 y T8 |
| La corrección de T4 borra una alerta legítima del guardado | `token_settings_unauthorized` y `token_settings_other_error` siguen en verde: solo se limpia tras un éxito |
| El recorrido nuevo de T6 cambia los selectores detectados en los CSS reales | Los asertos existentes sobre `library.css`, `run.css` y `settings.css` no cambian sus valores esperados; si alguno cambia, el developer lo justifica en la revisión |
| `fireEvent.change` sobre un `select` deshabilitado no dispara el manejador en jsdom y el test de la guarda pasa en falso | El reviewer verifica por mutación: quitar `if (profileBusy) return;` debe hacer fallar `cambiar_modelo_durante_el_guardado_no_carga_otro_perfil`. Si no falla, el test invoca el `onchange` de forma que llegue al manejador |
| `archify` no está disponible para el subagente | T9.1 la lanza el orchestrator en la sesión principal |
| Los tests de T3 dependen del orden de resolución de promesas | Promesas controladas a mano (resolver/rechazar explícito), sin temporizadores ni reloj real (R3) |

## Preguntas abiertas

Resueltas por el usuario el 2026-12-17 (aprobación con las recomendaciones):
- ~~**P1 (#307)**~~ → **A**, con el texto «Ningún modelo de texto entre los resultados revisados».
- ~~**P2 (orden con el 044)**~~ → esperar; si pasan varios días, sacar T7 y T9 a un plan propio.
