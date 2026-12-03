# 015 — Biblioteca en cuadrícula de tarjetas con panel lateral

- **Tipo:** feature
- **Estado:** hecho
- **Rama:** feat/015-biblioteca-tarjetas
- **Fase del roadmap:** Fase 4 (Biblioteca + GGUF) de [docs/MVP.md](../MVP.md), funcionalidad C. Es una mejora visual posterior al MVP: no cambia la funcionalidad de la biblioteca.

## Objetivo

Que el usuario vea sus modelos de un vistazo como tarjetas (nombre, arquitectura y parámetros, cuantización, tamaño y un aviso visible si el modelo está roto o incompleto) y abra el detalle en un panel lateral sin perder la cuadrícula, con el mismo aspecto que Explorar y Descargas.

## Contexto

### Qué hay hoy (plan 007, hecho; tema de los planes 012 y 014, hechos)

- `ui/src/views/Library.svelte`: `h1` "Biblioteca", `<p role="alert">` con el error, "Cargando biblioteca…", una `<table>` sin estilos con un `ModelRow` por modelo o "No hay modelos en la biblioteca"; debajo, `LibraryModelDetail` del modelo seleccionado y, al final, `ModelsDirPicker` e `ImportPanel`. Lógica que **se conserva tal cual**: `load()` con `latestRequest` (descarta respuestas obsoletas), `reveal(id)`, `remove(entry)` (confirmación → `libraryDelete` → recarga siempre, y el error del borrado se muestra después de recargar), y el oyente `onDownloadState` que recarga con `Completed` y se libera al desmontar.
- `ui/src/lib/library/ModelRow.svelte`: `<tr>` de 9 celdas (botón con el nombre y `aria-pressed`, arquitectura, `parametersLabel`, cuantización, contexto, `formatBytes`, shards, `statusLabel`, y "Abrir carpeta" —oculto si `Missing`— y "Borrar").
- `ui/src/lib/library/LibraryModelDetail.svelte`: `section aria-label="Detalle del modelo"` con `h2`, un `dl` (nombre, origen, parámetros, capas, tensores, versión, tamaño, ficheros) y la plantilla de chat en `<details><pre>` o "Sin plantilla de chat". **No muestra** arquitectura, cuantización, contexto, shards ni estado: hoy solo están en la tabla.
- `ui/src/lib/library/ModelsDirPicker.svelte` y `ImportPanel.svelte`: sin clases. `ImportPanel` abre el diálogo nativo al pulsar "Importar" y, después, pregunta en línea "Copiar a la biblioteca" / "Usar en su ubicación" / "Cancelar".
- `ui/src/lib/library/format.ts` (`NO_VALUE`, `parametersLabel`, `statusLabel`, `deleteConfirmation`, `fileNameOf`), `api.ts` y `types.ts`: **no se tocan**.
- Sistema de diseño (planes 012 y 014): tokens en `:root` de `ui/src/app.css`; clases base `button-primary`, `button-secondary`, `icon-button` (44×44), `link-button`, `empty-state` y `error-text` en `app.css`; CSS por sección importado desde la vista (`explore.css`, `downloads.css`), sin bloques `<style>`; `main` es el contenedor `content` con `overflow-y: auto` y Explorar lo anula con `main:has(> .explore) { overflow: hidden }` para tener scroll propio en sus columnas.
- `App.svelte` pasa `onNavigate` a todas las vistas; `Library.svelte` no lo usa. El botón "Abrir … en la Biblioteca" de Descargas (plan 014, D15) navega a la sección **sin seleccionar modelo**: no le afecta este plan y `App.test.ts` no cambia (ningún test suyo depende de la tabla).
- Tests afectados: `ui/src/views/Library.test.ts` (23 tests; detalle en T5 y T7), `ui/src/theme.test.ts` (tests nuevos), `ImportPanel.test.ts` y `ModelsDirPicker.test.ts` (solo se añaden tests). `format.test.ts`, `api.test.ts`, `App.test.ts` y los de Explorar y Descargas no cambian.

### Restricciones heredadas (memoria larga)

- **csp-estricta:** CSP `style-src 'self'`. Ningún atributo `style=`; hex solo en `:root` de `app.css`; estilos en `ui/src/lib/library/library.css` (nuevo) importado desde la vista. Test `*_sin_style` en cada componente nuevo y en la vista.
- **aserto-por-identidad / aserto-debil:** asertos exactos (texto exacto, lista exacta de nombres de botón, número de llamadas IPC, valor de atributo), nunca `toBeDefined()`/`toBeTruthy()` sobre un elemento. Lección de #177: los tests de CSS comprueban también que las reglas que deben ganar en la cascada no quedan anuladas por otras posteriores.
- **condicion-sin-test / reserva-sin-test:** cada rama nueva (cada tono de estado, cada forma de cerrar el panel, la limpieza de la selección al recargar) tiene su test.
- **fuera-de-alcance-respetado:** sin cambios en Rust, en `api.ts`, `types.ts` ni `format.ts`.
- **refactor-equivalente:** sin prettier; formato a mano.

### Decisiones técnicas

- **D1 — Solo frontend.** Todos los datos ya llegan en `LibraryEntry`. No se tocan comandos Tauri ni crates Rust.
- **D2 — Disposición de la vista.** La raíz es `div.library` (hijo directo de `main`) y contiene:
  1. `div.library-content` (todo lo que no es el panel), con `inert={selected !== null}`:
     - `header.library-header`: `h1` "Biblioteca" a la izquierda e `ImportPanel` a la derecha.
     - `ModelsDirPicker` en una línea bajo la cabecera.
     - Error global: `p.error-text role=alert` (como hoy).
     - `div.library-scroll` (única zona con scroll): `p.empty-state` "Cargando biblioteca…", `ul.library-grid aria-label="Modelos"` con un `LibraryCard` por modelo, o `p.empty-state` "No hay modelos en la biblioteca" (solo si no hay error, como hoy).
  2. Si hay modelo seleccionado, `ModelDrawer` (velo + panel), hermano de `div.library-content`.
- **D3 — Tarjeta (`LibraryCard.svelte`, sustituye a `ModelRow.svelte`).** `li.library-card` (con la clase `tone-warning` o `tone-danger` si el estado no es `Ready`):
  - `h2.card-title` con `button.card-open` (texto `display_name`, `aria-haspopup="dialog"`). Su nombre accesible sigue siendo exactamente `display_name`. Toda la tarjeta es clicable con el patrón de **enlace estirado**: `.card-open::after` absoluto con `inset: 0` sobre `.library-card { position: relative }`; las acciones quedan por encima (`.card-actions { position: relative; z-index: 1 }`). Así no se anidan botones dentro de botones y no hace falta JS.
  - `p.card-chips` con `span.chip` "arquitectura · parámetros" (`cardSpecs`, se omite si es `""`) y `span.chip.chip-quant` con la cuantización (se omite si es `null`).
  - Si el estado no es `Ready`: `p.card-status card-status-<tono>` con un SVG `aria-hidden` y el texto `statusLabel(status)` ("Incompleto: falta el shard 2", "No válido: fichero truncado", "El fichero ya no existe"). Con `Ready` no se muestra nada (el boceto no muestra "Listo"; el estado completo pasa al detalle).
  - `div.card-footer`: `span.card-size` con `formatBytes(total_bytes)` y `div.card-actions` con dos `button.icon-button` (SVG de trazo `aria-hidden`, `title` visible al pasar el ratón): "Abrir carpeta" (`aria-label = revealLabel(name)`, oculto si `Missing`, como hoy) y "Borrar" (`aria-label = deleteLabel(name)`).
  - Contexto y shards **dejan la tarjeta** y pasan al detalle (D6).
- **D4 — Acciones: botones de icono, no menú "⋯".** Un menú desplegable accesible exige el patrón ARIA `menu` (flechas, Escape, foco de vuelta, cierre al pulsar fuera) para solo dos acciones. Dos botones de icono de 44 px con nombre accesible único por tarjeta son más simples, funcionan con Tab y no necesitan estilos dinámicos (CSP). Nombres: `revealLabel(name) = "Abrir carpeta de <name>"`, `deleteLabel(name) = "Borrar <name>"` (mismo criterio que `actionAriaLabel` del plan 014).
- **D5 — Tono del estado.** `statusTone(status)`: `Ready` → `null`; `{ Incomplete }` → `"warning"`; `Missing` y `{ Invalid }` → `"danger"`. Texto con `--color-warning-text` o `--color-danger` (ambos ≥ 4.5 sobre `--color-surface`, ya probado en `theme.test.ts`); borde de la tarjeta con `color-mix(in srgb, var(--color-warning|danger) 45%, var(--color-border))`. El fondo de la tarjeta sigue siendo `--color-surface`, así que no hace falta un test de contraste nuevo.
- **D6 — Detalle (`LibraryModelDetail.svelte`).** Raíz `div.library-detail` (deja de ser `section aria-label`, porque va dentro de un diálogo con nombre propio). Nueva prop `headingId: string`, que se pone como `id` del `h2`. El `dl` queda, en este orden: Nombre del modelo · **Estado** (`statusLabel`) · Origen · **Arquitectura** · Parámetros · **Cuantización** · **Contexto** (número sin formato, como la columna actual) · Capas · Tensores · Versión de GGUF · Tamaño total · **Shards** · Ficheros. Así no se pierde ningún dato de la tabla. Plantilla de chat como hoy, con `pre` en `white-space: pre-wrap; overflow-wrap: anywhere` (sin scroll horizontal).
- **D7 — Panel lateral (`ModelDrawer.svelte`).** Props `{ entry: LibraryEntry; onClose: () => void }`:
  - `div.drawer-scrim aria-hidden="true"` con `onclick={onClose}` (velo; al estar oculto para lectores de pantalla, `svelte-check` no exige manejador de teclado, comprobado en el código del analizador a11y de Svelte).
  - `div.library-drawer role="dialog" aria-labelledby="library-detail-title"` con `div.drawer-bar` → `button.icon-button aria-label="Cerrar detalle"` (SVG aspa `aria-hidden`) y `LibraryModelDetail headingId="library-detail-title"`.
  - `<svelte:window onkeydown>`: con `key === "Escape"` llama a `onClose`; cualquier otra tecla, nada. El oyente vive solo mientras el panel está montado.
  - Al montarse, enfoca "Cerrar detalle".
  - Sin `aria-modal`: el panel cubre solo la vista (la barra de navegación sigue activa, y navegar desmonta la vista). El resto de la vista queda `inert` (D2), así que Tab no llega a las tarjetas y los lectores de pantalla no las leen.
- **D8 — Selección y foco en `Library.svelte`.**
  - `LibraryCard` llama a `onSelect(id, trigger)` con el botón pulsado (`event.currentTarget`). `openDetail(id, trigger)` guarda `selectedId` y `trigger`.
  - `closeDetail()`: `selectedId = null`, `await tick()` (para que se quite `inert` antes; un elemento inerte no recibe el foco) y `trigger?.focus()`; después `trigger = null`.
  - En `load()`, tras aplicar una lista nueva, si `selectedId` ya no está en ella se pone a `null`: el panel se cierra y no reaparece si el modelo vuelve más tarde. Si sigue, el panel queda abierto con los datos nuevos (recarga por descarga completada).
- **D9 — Cabecera y herramientas.** Sin desplegable: "Importar" ya abre el diálogo nativo y la elección aparece después.
  - `ImportPanel`: raíz `section.import-panel` (mismo `aria-label`); "Importar" con `button-primary`; la pregunta y sus tres botones dentro de `div.import-choice` (panel `--color-surface` con borde, alineado a la derecha bajo el botón): "Copiar a la biblioteca" `button-primary`, "Usar en su ubicación" y "Cancelar" `button-secondary`; error con `error-text`. La `<progress>` de copia no cambia (estilo nativo).
  - `ModelsDirPicker`: raíz `section.models-dir` (mismo `aria-label`); la ruta en `code.models-dir-path` (`--font-mono`); "Cambiar" `button-secondary`; la nota en `p.models-dir-note` (`--color-text-muted`, 0,8125 rem); error con `error-text`. Textos sin cambios.
  - Todos los botones de texto de la vista y de estos dos componentes con `min-height: 44px`.
- **D10 — CSS (`ui/src/lib/library/library.css`, nuevo).** Solo `var(--…)`, `transparent` y `color-mix` de tokens; sin `outline` (el anillo es el global de `app.css`); `overflow` solo en `main:has(> .library)` (`hidden`), `.library-scroll` y `.library-drawer` (`overflow-y: auto`).
  - Altura: `.library { position: relative; height: 100%; min-height: 0 }`; `.library-content { display: flex; flex-direction: column; gap: var(--space-4); height: 100%; min-height: 0; isolation: isolate }` (el `z-index` de las acciones queda dentro y no tapa el velo); `.library-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; scrollbar-gutter: stable; padding: var(--focus-ring-space) }`.
  - Rejilla fluida sin `@container`: `.library-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr)); gap: var(--space-4); margin: 0; padding: 0; list-style: none }`. Con la ventana mínima (1024 px) caben 3 columnas; a 1600 px, 5.
  - Tarjeta: `--color-surface`, borde `--color-border`, `--radius-lg`, padding `--space-4`, columna con `gap: var(--space-2)`; `:hover` y `:has(.card-open:focus-visible)` cambian el borde (`--color-border-strong` y `--color-accent`). `.card-open` sin fondo ni borde, `font: inherit`, `color: inherit`, `text-align: left`, `overflow-wrap: anywhere`. Chips como `.tags li` de Explorar; `.chip-quant` en `--font-mono`. `.card-footer` en fila con `justify-content: space-between`; `.card-size` en `--font-mono`.
  - Panel: `.drawer-scrim { position: absolute; inset: 0; z-index: 1; background: color-mix(in srgb, var(--color-bg) 70%, transparent) }`; `.library-drawer { position: absolute; inset-block: 0; inset-inline-end: 0; z-index: 2; box-sizing: border-box; width: min(30rem, 100%); overflow-y: auto; padding: var(--space-6); background: var(--color-surface); border-inline-start: 1px solid var(--color-border-strong) }`. El padding de 24 px deja ver entero el anillo del botón "Cerrar detalle".

## Criterios de aceptación

Fixture común `READY`: `display_name` "mistral-7b-Q4_K_M", `id` "C:\\models\\mistral-7b-Q4_K_M.gguf", origen `Local`, 4 402 341 478 B, 3 shards, resumen con arquitectura "llama", 7 241 732 096 parámetros, "Q4_K_M", contexto 4096, 32 capas, 291 tensores, versión 3, nombre "Mistral 7B Instruct" y plantilla de chat.

- **CA1 — Tarjeta.** Dada `READY`, cuando se renderiza la Biblioteca, entonces la lista "Modelos" tiene 1 elemento con el botón "mistral-7b-Q4_K_M" (`aria-haspopup="dialog"`), los chips exactamente `["llama · 7,2 B", "Q4_K_M"]`, el texto "4,1 GiB", ningún `.card-status` y los botones, en orden, `["mistral-7b-Q4_K_M", "Abrir carpeta de mistral-7b-Q4_K_M", "Borrar mistral-7b-Q4_K_M"]`. Con `parameter_count` 0 y `size_label` "7B", el primer chip es "llama · 7B"; sin resumen, no hay chips.
- **CA2 — Avisos de estado.** Con `{ Incomplete: { missing: [2] } }` la tarjeta muestra "Incompleto: falta el shard 2" con la clase `card-status-warning` y la tarjeta tiene `tone-warning`; con `{ Invalid: { reason: "fichero truncado" } }`, "No válido: fichero truncado" con `card-status-danger`; con `Missing`, "El fichero ya no existe" con `card-status-danger` y sin el botón "Abrir carpeta de …".
- **CA3 — Acciones sin cambios de comportamiento.** "Borrar <name>" pide confirmación con el mismo mensaje de hoy (`deleteConfirmation`); si se cancela, 0 llamadas a `library_delete`; si se confirma, el orden de llamadas es `library_list`, `library_delete` (`{ id }`), `library_list`; si el borrado falla, se recarga (2 `library_list`) y el error aparece en un `role=alert`. "Abrir carpeta de <name>" invoca `library_reveal` con `{ id }` y su error aparece en un `role=alert`. Ninguna de estas acciones abre el panel.
- **CA4 — Abrir el detalle.** Dada `READY`, cuando se pulsa "mistral-7b-Q4_K_M", entonces aparece un `dialog` con nombre "mistral-7b-Q4_K_M", el foco está en "Cerrar detalle", el `dl` tiene exactamente los 13 pares de D6 con sus valores ("Estado" → "Listo", "Arquitectura" → "llama", "Cuantización" → "Q4_K_M", "Contexto" → "4096", "Shards" → "3"…), la plantilla está en un `PRE` dentro de `details`, y `div.library-content` tiene el atributo `inert`.
- **CA5 — Cerrar el detalle.** Con el panel abierto, pulsar "Cerrar detalle", pulsar Escape o pulsar el velo lo cierra (no hay `dialog`), quita `inert` y devuelve el foco al botón "mistral-7b-Q4_K_M". Pulsar Enter u otra tecla no lo cierra. Con el panel cerrado, Escape no hace nada.
- **CA6 — Detalle y recargas.** Con el panel abierto, un evento `downloads://state` `Completed` recarga la lista: si el modelo sigue, el panel sigue abierto; si ya no está, el panel se cierra, `inert` desaparece y, si una recarga posterior lo devuelve, el panel **no** se reabre.
- **CA7 — Cabecera y estados.** El `h1` "Biblioteca" y el botón "Importar" (clase `button-primary`) están en el mismo `header`; la región "Directorio de modelos" va antes de la lista. "Cargando biblioteca…" y "No hay modelos en la biblioteca" tienen la clase `empty-state`; el error de carga, `error-text` y `role=alert`. En la vista vacía sigue el botón "Importar". "Cambiar" tiene `button-secondary`; tras elegir fichero, los botones "Copiar a la biblioteca", "Usar en su ubicación" y "Cancelar" están dentro de `.import-choice`.
- **CA8 — Comportamiento conservado.** Siguen en verde, sin cambiar su intención: recarga al completar una descarga (y no con `Paused`), la respuesta obsoleta no pisa a la nueva, deja de escuchar al desmontar, cambiar el directorio recarga, importar con éxito recarga.
- **CA9 — CSS.** `theme.test.ts` comprueba en `library.css`: sin hex, sin `outline`, `overflow` solo en los tres selectores de D10, la rejilla de D10, el enlace estirado (D3), el aislamiento y el orden de `z-index` velo < panel, la regla de `main:has(> .library)`, y que ninguna regla posterior redefine `.library-grid`, `.card-open::after` ni `.library-drawer` (lección de #177).
- **CA10 — CSP.** Ningún elemento renderizado por `LibraryCard`, `LibraryModelDetail`, `ModelDrawer` ni `Library` tiene atributo `style` (tests). En `tauri build --debug --no-bundle` no hay avisos de CSP al abrir y cerrar el panel, borrar, abrir carpeta, cambiar directorio e importar (T8).
- **CA11 — Aspecto, responsive y foco (manual, T8).** A 1024 px hay 3 columnas y a 1600 px 5, sin scroll horizontal. Los botones de icono, "Importar", "Cambiar" y "Cerrar detalle" miden ≥ 44 px de alto. Con Tab, el anillo de foco se ve entero en el nombre de cada tarjeta, en sus acciones y en "Cerrar detalle"; con el panel abierto, Tab no llega a las tarjetas; al cerrar, el foco vuelve a la tarjeta. Clicar en cualquier punto de una tarjeta (salvo sus botones) abre el panel.

## Tareas

### T1 — View-model de la tarjeta y fixtures compartidos
- **Ficheros/módulos:** `ui/src/lib/library/view-model.ts` (nuevo), `ui/src/lib/library/view-model.test.ts` (nuevo), `ui/src/lib/library/test-support.ts` (fixtures).
- **Depende de:** —
- **Cubre:** CA1, CA2 (lógica)
- **Subtareas:**
  - [x] T1.1 Fixtures `summaryFixture(overrides)` y `entryFixture(overrides)` en `test-support.ts` con los valores de `READY` (los mismos que `summary()`/`readyEntry()` de `Library.test.ts`, que no se toca aquí).
  - [x] T1.2 `cardSpecs(summary: GgufSummary | null): string`: une con `" · "` la arquitectura (si no es `null`) y `parametersLabel(summary)` (si no es `NO_VALUE`).
  - [x] T1.3 `statusTone(status: ModelStatus): "warning" | "danger" | null` (D5), `revealLabel(name)` y `deleteLabel(name)` (D4).
- **Tests unitarios** (`view-model.test.ts`, sin IPC):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `specs_arquitectura_y_parametros` | `summaryFixture()` | `"llama · 7,2 B"` |
  | `specs_con_size_label` | `parameter_count: 0`, `size_label: "7B"` | `"llama · 7B"` |
  | `specs_sin_arquitectura` | `architecture: null` | `"7,2 B"` |
  | `specs_sin_parametros` | `parameter_count: 0`, `size_label: null` | `"llama"` |
  | `specs_vacias` | `architecture: null`, `parameter_count: 0`, `size_label: null`; y `null` | `""`, `""` |
  | `tono_por_estado` | `"Ready"`, `"Missing"`, `{ Invalid: { reason: "x" } }`, `{ Incomplete: { missing: [2] } }` | `[null, "danger", "danger", "warning"]` |
  | `etiquetas_de_accion` | `"mistral-7b-Q4_K_M"` | `revealLabel` → `"Abrir carpeta de mistral-7b-Q4_K_M"`; `deleteLabel` → `"Borrar mistral-7b-Q4_K_M"` |

### T2 — Tarjeta (`LibraryCard`) y CSS base de la sección
- **Ficheros/módulos:** `ui/src/lib/library/LibraryCard.svelte` (nuevo), `ui/src/lib/library/LibraryCard.test.ts` (nuevo), `ui/src/lib/library/library.css` (nuevo), `ui/src/theme.test.ts`. `ModelRow.svelte` y `Library.svelte` **no se tocan** (la vista sigue igual hasta T5; cada commit deja la app usable).
- **Depende de:** T1
- **Cubre:** CA1, CA2, CA9 (tarjeta, rejilla), CA10 (tarjeta)
- **Subtareas:**
  - [x] T2.1 Props `{ entry; onSelect: (id: string, trigger: HTMLButtonElement) => void; onReveal: (id: string) => void; onDelete: (entry: LibraryEntry) => void }`. Estructura de D3.
  - [x] T2.2 `library.css`: `.library-grid`, `.library-card` (+ `tone-*`, `:hover`, `:has(.card-open:focus-visible)`), `.card-title`, `.card-open` y `.card-open::after`, `.card-chips`, `.chip`, `.chip-quant`, `.card-status`, `.card-status-warning`, `.card-status-danger`, `.card-footer`, `.card-size`, `.card-actions` (D10).
  - [x] T2.3 `theme.test.ts` importa `./lib/library/library.css?raw` y amplía `sin_hex_fuera_de_root`.
- **Tests unitarios** (`LibraryCard.test.ts` con `entryFixture`; `theme.test.ts` donde se indica):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `tarjeta_lista` | `READY` | botón "mistral-7b-Q4_K_M" dentro de un `h2`, con `aria-haspopup="dialog"`; textos de `.chip` exactamente `["llama · 7,2 B", "Q4_K_M"]` y el segundo con clase `chip-quant`; texto "4,1 GiB"; `.card-status` es `null`; nombres de botón en orden `["mistral-7b-Q4_K_M", "Abrir carpeta de mistral-7b-Q4_K_M", "Borrar mistral-7b-Q4_K_M"]` |
  | `tarjeta_sin_resumen_sin_chips` | `summary: null` | 0 elementos `.chip`; "4,1 GiB" sigue |
  | `tarjeta_sin_cuantizacion` | `quantization: null` | chips exactamente `["llama · 7,2 B"]` |
  | `tarjeta_incompleta_avisa` | `{ Incomplete: { missing: [2, 3] } }` | `.card-status` con texto "Incompleto: faltan los shards 2 y 3" y clase `card-status-warning`; el `li` tiene clase `tone-warning` |
  | `tarjeta_invalida_avisa` | `{ Invalid: { reason: "fichero truncado" } }` | "No válido: fichero truncado" con `card-status-danger`; `li` con `tone-danger` |
  | `tarjeta_perdida_sin_abrir_carpeta` | `"Missing"` | "El fichero ya no existe" con `card-status-danger`; botones exactamente `["mistral-7b-Q4_K_M", "Borrar mistral-7b-Q4_K_M"]` |
  | `tarjeta_lista_sin_tono` | `READY` | el `li` no tiene `tone-warning` ni `tone-danger` |
  | `tarjeta_seleccionar` | clic en "mistral-7b-Q4_K_M" | `onSelect` llamado 1 vez con `("C:\\models\\mistral-7b-Q4_K_M.gguf", <ese botón>)`; `onReveal` y `onDelete` 0 veces |
  | `tarjeta_acciones_delegan` | clic en "Abrir carpeta de …" y en "Borrar …" | `onReveal` 1 vez con el `id`; `onDelete` 1 vez con la `entry`; `onSelect` 0 veces |
  | `tarjeta_iconos_ocultos` | `READY` y `Incomplete` | todos los `svg` tienen `aria-hidden="true"`; los botones de icono tienen `title` "Abrir carpeta" y "Borrar" |
  | `tarjeta_sin_style` | `Incomplete` | `container.querySelector("[style]")` es `null` |
  | `biblioteca_css_sin_outline` (`theme.test.ts`) | `library.css?raw` | sin `/\boutline(-offset)?\s*:/` |
  | `rejilla_de_tarjetas_fluida` (`theme.test.ts`) | `ruleBody(libraryCss, ".library-grid")` | contiene `display: grid`, `grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr))`, `gap: var(--space-4)` y `list-style: none` |
  | `tarjeta_enlace_estirado` (`theme.test.ts`) | reglas de `library.css` | `.library-card` contiene `position: relative`; `.card-open::after` contiene `content: ""`, `position: absolute` e `inset: 0`; `.card-actions` contiene `position: relative` y `z-index: 1` |
  | `tarjeta_estado_con_tokens` (`theme.test.ts`) | reglas de `library.css` | `.card-status-warning` contiene `color: var(--color-warning-text)`; `.card-status-danger`, `color: var(--color-danger)` |

### T3 — Detalle completo (`LibraryModelDetail`)
- **Ficheros/módulos:** `ui/src/lib/library/LibraryModelDetail.svelte`, `ui/src/lib/library/LibraryModelDetail.test.ts` (nuevo), `ui/src/lib/library/library.css`, `ui/src/theme.test.ts`, `ui/src/views/Library.svelte` (solo pasa `headingId="library-detail-title"` para que compile).
- **Depende de:** T1, T2
- **Cubre:** CA4 (contenido), CA10 (detalle)
- **Subtareas:**
  - [x] T3.1 Raíz `div.library-detail`, prop `headingId` y `dl` de D6 (Estado, Arquitectura, Cuantización, Contexto y Shards nuevos).
  - [x] T3.2 CSS: `.library-detail dl` en rejilla de dos columnas (`dt` en `--color-text-muted`), lista de ficheros en `--font-mono` con `overflow-wrap: anywhere`, `.library-detail pre` (D6).
- **Tests unitarios** (`LibraryModelDetail.test.ts`; helper `pairs()` que lee cada `dt` con su `dd` siguiente):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `detalle_campos_completos` | `READY` | `pairs()` es exactamente `[["Nombre del modelo","Mistral 7B Instruct"],["Estado","Listo"],["Origen","En el directorio de modelos"],["Arquitectura","llama"],["Parámetros","7,2 B"],["Cuantización","Q4_K_M"],["Contexto","4096"],["Capas","32"],["Tensores","291"],["Versión de GGUF","3"],["Tamaño total","4,1 GiB"],["Shards","3"],["Ficheros","C:\\models\\mistral-7b-Q4_K_M.gguf"]]` |
  | `detalle_sin_resumen` | `summary: null` | los `dd` de Nombre del modelo, Arquitectura, Parámetros, Cuantización, Contexto, Capas, Tensores y Versión de GGUF son `"—"` (8); "Sin plantilla de chat" |
  | `detalle_estado_y_origen` | `{ Invalid: { reason: "fichero truncado" } }`, origen `Referenced` | Estado "No válido: fichero truncado"; Origen "Referenciado (fichero fuera del directorio de modelos)" |
  | `detalle_titulo_con_id` | `headingId: "titulo-x"` | `h2` con `id="titulo-x"` y texto "mistral-7b-Q4_K_M" |
  | `detalle_plantilla_en_details` | `READY` | el texto de la plantilla está en un `PRE` dentro de un `details` cuyo `summary` es "Plantilla de chat" |
  | `detalle_sin_style` | `READY` | ningún `[style]` |
  | `plantilla_sin_scroll_horizontal` (`theme.test.ts`) | `ruleBody(libraryCss, ".library-detail pre")` | contiene `white-space: pre-wrap` y `overflow-wrap: anywhere` |
  | Existentes de `Library.test.ts` (`detalle_muestra_plantilla_de_chat`, `tolera_campos_nulos_del_resumen`) | sin cambios | siguen en verde (la fila de la tabla sigue teniendo sus 4 "—"; el detalle se busca por texto) |

### T4 — Panel lateral (`ModelDrawer`)
- **Ficheros/módulos:** `ui/src/lib/library/ModelDrawer.svelte` (nuevo), `ui/src/lib/library/ModelDrawer.test.ts` (nuevo), `ui/src/lib/library/library.css`, `ui/src/theme.test.ts`.
- **Depende de:** T3
- **Cubre:** CA4, CA5 (componente), CA9 (panel), CA10 (panel)
- **Subtareas:**
  - [x] T4.1 Estructura de D7: velo, `role="dialog"` con `aria-labelledby`, "Cerrar detalle", `LibraryModelDetail`.
  - [x] T4.2 Escape con `<svelte:window onkeydown>` y foco inicial en "Cerrar detalle" (`onMount`).
  - [x] T4.3 CSS `.drawer-scrim`, `.library-drawer`, `.drawer-bar` (D10).
- **Tests unitarios** (`ModelDrawer.test.ts`; `onClose = vi.fn()`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `panel_es_dialogo_con_titulo` | `READY` | `getByRole("dialog", { name: "mistral-7b-Q4_K_M" })` existe y contiene el texto "Mistral 7B Instruct" |
  | `panel_enfoca_cerrar_al_abrir` | render | `document.activeElement` es el botón "Cerrar detalle" |
  | `panel_cerrar_con_boton` | clic en "Cerrar detalle" | `onClose` llamado exactamente 1 vez |
  | `panel_cerrar_con_escape` | `fireEvent.keyDown(window, { key: "Escape" })` | `onClose` 1 vez |
  | `panel_otra_tecla_no_cierra` | `keyDown` con `"Enter"` y con `"a"` | `onClose` 0 veces |
  | `panel_cerrar_con_velo` | clic en `.drawer-scrim` | `onClose` 1 vez; el velo tiene `aria-hidden="true"` |
  | `panel_desmontado_no_escucha` | `unmount()` y después Escape | `onClose` 0 veces |
  | `panel_icono_oculto` | render | todos los `svg` con `aria-hidden="true"` |
  | `panel_sin_style` | render | ningún `[style]` |
  | `panel_superpuesto` (`theme.test.ts`) | reglas de `library.css` | `.library-drawer` contiene `position: absolute`, `inset-block: 0`, `inset-inline-end: 0`, `width: min(30rem, 100%)`, `overflow-y: auto` y `padding: var(--space-6)`; `.drawer-scrim` contiene `position: absolute` e `inset: 0`; el `z-index` de `.library-drawer` (2) es mayor que el de `.drawer-scrim` (1) |
  | `panel_reserva_el_anillo` (`theme.test.ts`) | `padding` de `.library-drawer` resuelto desde `:root` | 24 px ≥ `focus-ring-width` + `focus-ring-offset` (4 px) |

### T5 — Vista en cuadrícula
- **Ficheros/módulos:** `ui/src/views/Library.svelte`, `ui/src/views/Library.test.ts`; se borra `ui/src/lib/library/ModelRow.svelte` (grep: sin más usos).
- **Depende de:** T2, T3
- **Cubre:** CA1, CA2, CA3, CA7 (estados), CA8, CA10 (vista)
- **Subtareas:**
  - [x] T5.1 `Library.svelte` importa `library.css`; sustituye la tabla por `ul.library-grid aria-label="Modelos"` de `LibraryCard`; `onSelect(id)` sigue fijando `selectedId` (el `trigger` se usa en T7); el detalle sigue **debajo** de la rejilla hasta T7. Clases `empty-state` y `error-text` en los estados.
  - [x] T5.2 Borrar `ModelRow.svelte`.
  - [x] T5.3 Adaptar `Library.test.ts`: el helper `dataRows()` pasa a `cards()` = `within(getByRole("list", { name: "Modelos" })).getAllByRole("listitem")`; `clickIn` recibe los nombres nuevos.
- **Tests unitarios** (`Library.test.ts`). Cambios en los existentes:
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `muestra_una_tarjeta_por_modelo` (antes `muestra_una_fila_por_modelo`) | `READY` e inválido "roto" | `h1` "Biblioteca"; `cards()` tiene 2; en la primera, los textos "mistral-7b-Q4_K_M", "llama · 7,2 B", "Q4_K_M" y "4,1 GiB" (contexto y shards pasan al detalle: los cubre `detalle_campos_completos`); la segunda contiene "roto" |
  | `parametros_cero_muestra_size_label` | `parameter_count: 0`, `size_label: "7B"` | la tarjeta contiene "llama · 7B" (antes "7B" en su celda) |
  | `tarjeta_invalida_muestra_motivo` (antes `fila_invalida_muestra_motivo`) | "roto" | la tarjeta contiene "No válido: fichero truncado" |
  | `tarjeta_incompleta_muestra_shards_que_faltan` (antes `fila_…`) | `Incomplete [2]` | la tarjeta contiene "Incompleto: falta el shard 2" |
  | `tarjeta_perdida_avisa_de_que_el_fichero_no_existe` (antes `fila_…`) | `Missing` | la tarjeta contiene "El fichero ya no existe" |
  | `tolera_campos_nulos_del_resumen` | resumen con nulos | la tarjeta no tiene `.chip`; tras pulsar el nombre, `getAllByText("—")` tiene 5 (Nombre, Arquitectura, Parámetros, Cuantización, Contexto); "Sin plantilla de chat" (antes 4 "—" en la fila) |
  | `estado_cargando_antes_de_la_respuesta` | promesa pendiente | "Cargando biblioteca…" con clase `empty-state` |
  | `estado_vacio_con_boton_importar` | `[]` | "No hay modelos en la biblioteca" con clase `empty-state`; botón "Importar" |
  | `error_al_listar_se_muestra` | rechazo "Error de acceso al disco" | `alert` con ese texto y clase `error-text` |
  | `borrar_pide_confirmacion`, `confirmacion_de_borrado_indica_nombre_ficheros_y_tamano`, `borrar_confirmado_invoca_y_recarga`, `confirmacion_de_referencia_avisa_que_no_borra_fichero`, `borrado_parcial_muestra_error_y_recarga` | igual que hoy | mismos asertos; solo cambia el botón: `clickIn(cards()[0], "Borrar mistral-7b-Q4_K_M")` |
  | `abrir_carpeta_pasa_id`, `abrir_carpeta_con_error_lo_muestra` | igual que hoy | mismos asertos con "Abrir carpeta de mistral-7b-Q4_K_M" |
  | `abrir_carpeta_oculto_si_falta` | `Missing` | sin "Abrir carpeta de mistral-7b-Q4_K_M"; con "Borrar mistral-7b-Q4_K_M" |
  | `detalle_muestra_plantilla_de_chat`, `recarga_al_completar_una_descarga`, `recarga_obsoleta_no_pisa_la_lista`, `deja_de_escuchar_al_desmontar`, `cambiar_el_directorio_recarga_la_lista`, `importar_con_exito_recarga_la_lista` | sin cambios | siguen en verde |
  | `acciones_no_seleccionan` (nuevo) | clic en "Borrar …" con confirmación "Cancelar" y en "Abrir carpeta de …" | no aparece el texto "Mistral 7B Instruct" (el detalle no se abre) |
  | `vista_sin_style` (nuevo) | `READY`, inválido y detalle abierto | ningún `[style]` |

### T6 — Cabecera, herramientas y scroll de la vista
- **Ficheros/módulos:** `ui/src/views/Library.svelte`, `ui/src/views/Library.test.ts`, `ui/src/lib/library/ImportPanel.svelte`, `ui/src/lib/library/ImportPanel.test.ts`, `ui/src/lib/library/ModelsDirPicker.svelte`, `ui/src/lib/library/ModelsDirPicker.test.ts`, `ui/src/lib/library/library.css`, `ui/src/theme.test.ts`.
- **Depende de:** T5
- **Cubre:** CA7, CA9 (altura y scroll), CA11 (parte automatizable)
- **Subtareas:**
  - [x] T6.1 Estructura de D2 en `Library.svelte` (sin el panel todavía): `div.library` > `div.library-content` > `header.library-header`, `ModelsDirPicker`, error y `div.library-scroll`.
  - [x] T6.2 Clases de D9 en `ImportPanel` y `ModelsDirPicker` (sin cambiar textos ni lógica).
  - [x] T6.3 CSS: `main:has(> .library)`, `.library`, `.library-content`, `.library-header`, `.library-scroll`, `.import-panel`, `.import-choice`, `.models-dir*` y `min-height: 44px` de sus botones (D9, D10).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `cabecera_con_titulo_e_importar` (`Library.test.ts`) | `[]` | el `h1` "Biblioteca" y el botón "Importar" tienen el mismo `closest("header")`, que no es `null` |
  | `directorio_antes_de_la_lista` (`Library.test.ts`) | `READY` | la región "Directorio de modelos" precede a la lista "Modelos" (`compareDocumentPosition` con `DOCUMENT_POSITION_FOLLOWING`) |
  | `importar_es_boton_primario` (`ImportPanel.test.ts`) | render | "Importar" con clase `button-primary` |
  | `eleccion_agrupada` (`ImportPanel.test.ts`) | tras elegir fichero | los 3 botones están dentro del mismo `.import-choice`; "Copiar a la biblioteca" con `button-primary`; "Usar en su ubicación" y "Cancelar" con `button-secondary` |
  | `error_de_importacion_con_clase` (`ImportPanel.test.ts`) | `library_import` rechaza con "fallo" | el `alert` tiene clase `error-text` |
  | `ruta_en_monoespaciada` (`ModelsDirPicker.test.ts`) | directorio por defecto | "C:\\m" está en un `code` con clase `models-dir-path`; "Cambiar" con clase `button-secondary`; la nota con clase `models-dir-note` |
  | `error_del_directorio_con_clase` (`ModelsDirPicker.test.ts`) | `library_models_dir` rechaza | el `alert` tiene clase `error-text` |
  | `biblioteca_sin_scroll_exterior` (`theme.test.ts`) | reglas de `library.css` | `main:has(> .library)` contiene `overflow: hidden`; `.library` contiene `position: relative`, `height: 100%` y `min-height: 0`; `.library-content` contiene `height: 100%`, `min-height: 0` e `isolation: isolate` |
  | `scroll_solo_en_la_rejilla` (`theme.test.ts`) | `.library-scroll` | contiene `min-height: 0`, `overflow-y: auto`, `scrollbar-gutter: stable` y `padding: var(--focus-ring-space)` |
  | `biblioteca_overflow_acotado` (`theme.test.ts`) | selectores de `library.css` que declaran `overflow`, `overflow-x` u `overflow-y` | exactamente `["main:has(> .library)", ".library-scroll", ".library-drawer"]` (ordenados) |
  | `botones_de_herramientas_tactiles` (`theme.test.ts`) | reglas de los botones de `.import-panel` y `.models-dir` | contienen `min-height: 44px` |
  | `biblioteca_reglas_clave_no_se_pisan` (`theme.test.ts`) | `library.css` | `.library-grid`, `.card-open::after` y `.library-drawer` aparecen como selector exactamente una vez cada uno (ninguna regla posterior los redefine) |
  | Existentes de `ImportPanel.test.ts` y `ModelsDirPicker.test.ts` | sin cambios | siguen en verde |

### T7 — Detalle en el panel lateral: apertura, cierre y foco
- **Ficheros/módulos:** `ui/src/views/Library.svelte`, `ui/src/views/Library.test.ts`.
- **Depende de:** T4, T6
- **Cubre:** CA4, CA5, CA6
- **Subtareas:**
  - [x] T7.1 Sustituir el detalle de debajo de la rejilla por `ModelDrawer` (D2); `inert={selected !== null}` en `div.library-content`.
  - [x] T7.2 `openDetail(id, trigger)` y `closeDetail()` con `await tick()` antes de devolver el foco (D8).
  - [x] T7.3 En `load()`, limpiar `selectedId` si el modelo ya no está (D8).
  - [x] T7.4 Adaptar `detalle_muestra_plantilla_de_chat` y `tolera_campos_nulos_del_resumen`: el detalle se busca con `within(getByRole("dialog", { name: "mistral-7b-Q4_K_M" }))`.
- **Tests unitarios** (`Library.test.ts`; `settle()` tras cerrar para dejar correr el `tick`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `detalle_muestra_plantilla_de_chat` (adaptado) | clic en "mistral-7b-Q4_K_M" | dentro del `dialog`: la plantilla en un `PRE` dentro de `details` y "Mistral 7B Instruct" |
  | `tolera_campos_nulos_del_resumen` (adaptado) | resumen con nulos | dentro del `dialog`, 5 "—" y "Sin plantilla de chat" |
  | `abrir_detalle_vuelve_inerte_el_resto` | clic en "mistral-7b-Q4_K_M" | 1 `dialog`; `container.querySelector(".library-content")` tiene el atributo `inert`; foco en "Cerrar detalle" |
  | `cerrar_con_boton_devuelve_el_foco` | abrir y clic en "Cerrar detalle" | `queryByRole("dialog")` es `null`; `.library-content` sin `inert`; `document.activeElement` es el botón "mistral-7b-Q4_K_M" |
  | `cerrar_con_escape_devuelve_el_foco` | abrir y `keyDown(window, Escape)` | igual que el anterior |
  | `cerrar_con_velo` | abrir y clic en `.drawer-scrim` | `queryByRole("dialog")` es `null`; foco en "mistral-7b-Q4_K_M" |
  | `escape_sin_panel_no_hace_nada` | sin abrir, `keyDown(window, Escape)` | 0 `dialog`; la lista sigue con 1 tarjeta; `library_list` llamado 1 vez |
  | `recarga_mantiene_el_detalle_abierto` | abrir; evento `downloads://state` `Completed`; la nueva lista trae el mismo `id` con `display_name` "mistral-nuevo" | 2 llamadas a `library_list`; el `dialog` sigue y su nombre es "mistral-nuevo" |
  | `detalle_se_cierra_si_el_modelo_desaparece` | abrir; `Completed` con lista `[]`; después otro `Completed` que vuelve a traer el modelo | tras el primero: 0 `dialog` y sin `inert`; tras el segundo: la tarjeta vuelve y sigue habiendo 0 `dialog` |
  | `vista_sin_style` (ampliado) | con el panel abierto | ningún `[style]` |

### T8 — Verificación manual con CSP activa
- **Ficheros/módulos:** `docs/plans/015-biblioteca-tarjetas.md` (solo se anotan resultados).
- **Depende de:** T1–T7
- **Cubre:** CA10, CA11 (parte manual)
- **Subtareas:**
  - [x] T8.1 `npm --prefix ui run tauri build -- --debug --no-bundle`. Con al menos 4 modelos (uno incompleto o inválido si es posible): abrir y cerrar el panel (botón, Escape, velo), abrir carpeta, borrar (cancelando y confirmando), cambiar directorio e importar: 0 avisos de CSP en la consola del webview.
  - [x] T8.2 A 1024 px, 3 columnas; a 1600 px, 5; sin scroll horizontal. Con muchos modelos, solo hace scroll la rejilla; la cabecera queda fija y el panel cubre toda la altura de la vista aunque se haya hecho scroll.
  - [x] T8.3 DevTools: botones de icono, "Importar", "Cambiar" y "Cerrar detalle" ≥ 44 px de alto.
  - [x] T8.4 Con Tab: anillo entero en el nombre de cada tarjeta (y borde de acento en la tarjeta), en sus acciones y en "Cerrar detalle"; con el panel abierto, Tab no llega a las tarjetas ni a la cabecera; al cerrar, el foco vuelve a la tarjeta.
  - [x] T8.5 Clicar en el chip, en el tamaño o en el aviso de una tarjeta abre el panel; clicar en sus botones no. El aviso de estado se ve en ámbar (incompleto) o rojo (inválido o perdido).
- **Tests unitarios:** no aplica (solo comprobación manual). El gate debe seguir en verde.
- **Resultado (2026-12-03):** verificación manual hecha por el usuario sobre `tauri build --debug --no-bundle` (78f2137): T8.1–T8.5 correctos, sin incidencias.

## Fuera de alcance

- Cambios en Rust, en `api.ts`, `types.ts` o `format.ts` (textos de `statusLabel` y de la confirmación incluidos).
- Seleccionar el modelo en la Biblioteca al llegar desde "Abrir … en la Biblioteca" de Descargas (requiere parámetros de navegación en `App.svelte`).
- Acciones dentro del panel (Abrir carpeta, Borrar, "Ejecutar este modelo").
- Proteger "Borrar" y "Abrir carpeta" contra doble clic mientras la orden está pendiente: hoy no lo hacen y el plan conserva el comportamiento. Si se quiere, plan aparte.
- Búsqueda, filtros u orden de la cuadrícula.
- Estilo de la `<progress>` de importación (sigue nativa; `.progress-bar` vive en `downloads.css`).
- Panel modal para toda la ventana (velo sobre la barra de navegación).
- Tema claro.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Devolver el foco a un botón que aún está dentro de un contenedor `inert` falla en silencio | `await tick()` antes de `focus()` (D8). jsdom no aplica `inert`, así que el test no lo detecta: se comprueba a mano (T8.4). |
| El velo con `onclick` dispara avisos a11y de `svelte-check --fail-on-warnings` | Lleva `aria-hidden="true"`: el analizador a11y de Svelte omite las reglas `a11y_click_events_have_key_events` y `a11y_no_static_element_interactions` en elementos ocultos a lectores de pantalla (comprobado en `svelte/src/compiler/phases/2-analyze/visitors/shared/a11y/index.js`). Los usuarios de teclado cierran con Escape o "Cerrar detalle". |
| `z-index` de las acciones de la tarjeta por encima del velo | `.library-content { isolation: isolate }` y velo/panel con `z-index` 1/2 (test `panel_superpuesto` y `biblioteca_sin_scroll_exterior`; comprobación en T8.1). |
| El panel queda fuera de la vista si `main` hace scroll | `main` no hace scroll en esta vista (`main:has(> .library) { overflow: hidden }`); solo `.library-scroll`. El panel es absoluto respecto a `.library`, que mide la altura de `main` (T8.2). |
| Escape cierra el panel aunque el usuario pulse Escape para otra cosa | El oyente solo existe con el panel montado; el diálogo de confirmación de borrado es nativo y no se puede abrir con el panel abierto (el resto es `inert`). |
| Se pierde información al quitar la tabla | Contexto, shards, arquitectura, cuantización y estado pasan al detalle (D6, test `detalle_campos_completos`). |
| Nombres de modelo muy largos rompen la tarjeta | `overflow-wrap: anywhere` en `.card-open` (no se recorta con `overflow: hidden`, que también recortaría el anillo de foco). |
| Reglas CSS posteriores anulan las clave (como en #177) | Test `biblioteca_reglas_clave_no_se_pisan`. |
| `:has()` no disponible en WKWebView antiguo (Safari < 15.4) | Solo afecta al borde de foco de la tarjeta y a `main:has(> .library)`; sin él, `main` hace scroll y el panel puede quedar desplazado: degradación aceptable sin Mac para probar (`limitacion-documentada`, #144). |
| Atributos `style` accidentales (CSP) | Tests `*_sin_style` en cada componente y en la vista, y T8.1 con la CSP activa. |

## Decisiones a confirmar al aprobar

1. **Acciones como dos botones de icono** ("Abrir carpeta de <nombre>" y "Borrar <nombre>") en lugar del menú "⋯" del boceto (D4).
2. **El panel se cierra también al pulsar el velo**, además de con "Cerrar detalle" y Escape (D7).
3. **La tarjeta no muestra contexto ni shards**, ni "Listo" cuando el modelo está bien: pasan al detalle, que gana Estado, Arquitectura, Cuantización, Contexto y Shards (D3, D6).
4. **Importar sin desplegable**: el botón está en la cabecera y la elección (copiar o usar en su ubicación) aparece en un panel bajo él (D9).
5. **El panel cubre solo la vista**, no la barra de navegación (D7).
6. **Al recargar, si el modelo abierto desaparece, el panel se cierra** y no se reabre solo (D8).

## Preguntas abiertas

- Ninguna bloqueante. Las seis decisiones anteriores se proponen por defecto; si el usuario prefiere el menú "⋯" (decisión 1), T2 y T5 cambian (patrón ARIA `menu`) y conviene una tarea más.
