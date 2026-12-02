# 012 — Explorar con lista y panel de detalle

- **Tipo:** feature
- **Estado:** hecho
- **Rama:** feat/012-explorar-lista-detalle
- **Fase del roadmap:** Fase 2 (Hugging Face) de [docs/MVP.md](../MVP.md), funcionalidad B. Es una mejora visual posterior al MVP: no cambia la funcionalidad.

## Objetivo

Que el usuario pueda recorrer los resultados de búsqueda y ver en el mismo sitio qué cuantizaciones caben en su equipo, sin perder la lista. Para ello, la sección Explorar pasa a tener una lista compacta a la izquierda y un panel de detalle a la derecha, con un tema oscuro coherente.

## Contexto

### Qué hay hoy (planes 005 y 006, hechos)

- `ui/src/views/Explore.svelte`: `h1`, un `input type=search` y un botón "Buscar" sin estilos, un `select` con la etiqueta "Ordenar por" y una `<ul>` de `ModelCard`. Al abrir un modelo (`openRepoId`), **la lista se sustituye** por `ModelDetail` y aparece un botón "Volver". `downloadError` se muestra encima del detalle.
- `ui/src/lib/hf/ModelCard.svelte`: botón con `model.id`, descargas, likes, fecha (`formatDate`), "Restringido" y la insignia de encaje `fitHintBadge` (texto "≈ Cabe en GPU"), con `title = fitHintTitle(hint)`.
- `ui/src/lib/hf/ModelDetail.svelte`: carga `hfModelDetail(repoId)` en `onMount`. Muestra `h2` con el id, licencia, arquitectura, contexto, aviso de modelo restringido, "Ninguna cuantización cabe…", una `<table>` de `VariantRow`, el texto "RAM o VRAM aprox. con contexto de N tokens" y `budgetLegend`.
- `ui/src/lib/hf/VariantRow.svelte`: `<tr>` con cuantización, tamaño (más "N partes" e "incompleta"), `estimateLabel`, `fitLabel`, la insignia "Recomendada" y el botón "Descargar" (solo si `complete`). La fila recomendada lleva `aria-label="Recomendada para este equipo"`.
- `ui/src/lib/hf/explore-state.svelte.ts` (`ExploreState`): `query`, `sort`, `items`, `next`, `loading`, `error`, `searched`, con generaciones que descartan las respuestas obsoletas. **No se toca** en este plan.
- `ui/src/lib/hf/view-model.ts`: `formatGiB`, `formatCount`, `formatDate`, `estimateLabel`, `fitLabel`, `fitHintBadge`, `fitHintTitle`, `budgetLegend`, y las funciones del token.
- `ui/src/app.css`: `color-scheme: light dark`, sin tokens. Tiene colores fijos (`#c0392b` en `.field-error` y `.log-line.stderr`, `#2e9d4f`, `#d8a313` y `#c0392b` en `.badge-*`, `#2d6cdf` en `.message-user`). La barra lateral (`nav`) usa `currentColor`.
- Tests afectados: `ui/src/views/Explore.test.ts` (12 tests), `ui/src/lib/hf/ModelDetail.test.ts` (17), `ui/src/lib/hf/view-model.test.ts` y `ui/src/App.test.ts` (`descargar_desde_la_ficha_navega_a_descargas` busca el botón `/a\/open/` y el botón "Buscar"). `Run.test.ts` depende de la clase `.badge`, que se conserva.

### Restricciones heredadas (memoria larga)

- **csp-estricta:** la CSP de `src-tauri/tauri.conf.json` es `style-src 'self'`, sin `unsafe-inline`. No puede haber atributos `style=`. La barra de ocupación de memoria **no** puede usar un `width` en línea: se usa `<meter>` (precedente: `<progress>` en 004, 006 y 007). Los estilos van en ficheros CSS importados.
- **aserto-por-identidad / aserto-debil:** en los tests nuevos se usan asertos exactos (valor del atributo, texto exacto, número de llamadas), nunca `toBeDefined()`.
- **condicion-sin-test / reserva-sin-test:** cada rama de las funciones nuevas del view-model (sin VRAM, memoria unificada, presupuesto desconocido, por encima del 100 %) tiene su propio test.

### Decisiones técnicas

- **D1 — Solo frontend.** Todos los datos necesarios ya llegan a la UI: `ModelSummary.gguf?.architecture`, `downloads` y `likes` para la fila, y `ModelInfo` + `MemoryBudget` + `VariantView` para el detalle. No se tocan comandos Tauri ni crates Rust.
- **D2 — Selección.** `Explore.svelte` guarda `selectedRepoId: string | null` y `downloadError`. El panel monta `ModelDetail` dentro de `{#key selectedRepoId}`: cambiar de fila desmonta el detalle anterior y lanza una petición nueva. Una respuesta tardía del modelo anterior escribe en un componente ya desmontado y no se ve. Al cambiar la selección se limpia `downloadError`. **Una búsqueda nueva o un cambio de orden conservan la selección**: el detalle sigue visible aunque la fila ya no esté en la lista (confirmado por el usuario, D11).
- **D3 — Nombre accesible de la fila.** El botón de cada fila lleva `aria-label = searchRowLabel(item)`, por ejemplo `"a/gpu, 12,3 mil descargas, 7 likes, ≈ Cabe en GPU"`. Así el punto de color tiene equivalente textual y las consultas `/a\/open/` de los tests siguen funcionando. La fila seleccionada lleva `aria-current="true"`.
- **D4 — Búsqueda.** El botón de la lupa es un `<button>` real con `aria-label="Buscar"` y un SVG `aria-hidden="true"` (sin `style`; solo atributos de presentación `fill`/`stroke`). Enter sigue buscando. El `select` muestra el texto visible "Ordenar" y conserva el nombre accesible `aria-label="Ordenar por"`.
- **D5 — Variantes.** Se mantiene la `<table>` (filas `role=row`) para conservar la semántica y los tests de `ModelDetail`; el aspecto de tarjeta se da con CSS sin cambiar el `display` de `tr`. Columnas: Cuantización · Encaje (etiqueta, estimación y barra) · Tamaño · acción.
- **D6 — Barra de memoria.** `<meter min="0" max="100" value={percent}>` con `aria-label` y la clase de tono `fit-gpu|fit-ram|fit-nofit`. El porcentaje sale de `memoryUsage(estimate, budget)`: se compara con la memoria unificada si `unified && gpu_bytes`, si no con la VRAM, si no hay VRAM con la RAM, y si no hay ninguna no se muestra barra. `percent = min(100, round(bytes·100 / base))`. Si la estimación supera la base, el texto es "Supera la … utilizable". Solo se muestra si `view.fit !== null`.
- **D7 — Tokens.** Variables CSS en `:root` de `app.css`. Los colores hexadecimales **solo** aparecen en ese bloque; el resto de CSS usa `var(--…)`. Se pasa a `color-scheme: dark` de forma global, porque la barra lateral y el fondo son comunes a todas las secciones. Los colores fijos de otras secciones se sustituyen por tokens equivalentes para que sigan siendo legibles sobre fondo oscuro. Sus estructuras no se rediseñan.

  | Token | Valor | Uso |
  |---|---|---|
  | `--color-bg` | `#141416` | fondo de la app |
  | `--color-surface` | `#1C1D22` | paneles, filas, campos |
  | `--color-border` | `#2A2B31` | bordes suaves |
  | `--color-border-strong` | `#34363E` | bordes de campos y foco inactivo |
  | `--color-text` | `#ECEDF0` | texto principal |
  | `--color-text-muted` | `#9A9CA5` | texto secundario |
  | `--color-accent` | `#7C8CFF` | acento, selección, botón primario |
  | `--color-on-accent` | `#141416` | texto sobre el acento (el claro no llega a 4.5:1) |
  | `--color-fit-gpu` / `--color-fit-gpu-text` | `#4ADE80` / `#7FE0A8` | punto/barra y texto de "cabe en GPU" |
  | `--color-fit-ram` / `--color-fit-ram-text` | `#F5B14C` / `#F2C98A` | ídem RAM |
  | `--color-fit-nofit` / `--color-fit-nofit-text` | `#6B6E78` / `#B4B6BE` | ídem "no cabe" |
  | `--color-danger` | `#F87171` | errores (sustituye a `#c0392b`; aprobado por el usuario, D11) |
  | `--color-success`, `--color-warning`, `--color-info` | `#4ADE80`, `#F5B14C`, `#7C8CFF` | `.badge-success`, `.badge-busy`, `.message-user` |
  | `--radius-sm` / `--radius-md` / `--radius-lg` | `8px` / `10px` / `14px` | radios |
  | `--font-sans` | `system-ui, -apple-system, "Segoe UI", sans-serif` | sin fuentes de red |
  | `--font-mono` | `ui-monospace, "Cascadia Mono", Consolas, Menlo, monospace` | cuantizaciones y logs |

- **D8 — CSS por sección.** Tokens, base y barra lateral en `ui/src/app.css`. Los estilos de Explorar van en `ui/src/lib/hf/explore.css`, importado desde `Explore.svelte`: Vite lo incluye en el CSS del bundle, compatible con `style-src 'self'`. No se usan bloques `<style>` en los componentes, para seguir la convención del proyecto.
- **D9 — Código muerto.** La fila nueva no muestra la fecha: se eliminan `formatDate` y `format_date_utc` (R7), porque no tienen otros usos (verificado con grep).
- **D10 — Maqueta.** El enlace de la maqueta (artefacto de claude.ai) no es accesible para el planner. El plan se basa en la descripción aprobada del encargo. Los espaciados finos los decide el developer usando los tokens.
- **D11 — Decisiones del usuario al aprobar el plan.**
  - **Selección tras búsqueda nueva:** el detalle abierto se conserva tras una búsqueda nueva o un cambio de orden (confirma D2).
  - **Tema oscuro global:** se aplica a toda la app. Las demás secciones solo sustituyen sus colores fijos por tokens, sin rediseño (confirma D7 y T1.3).
  - **Color de error:** `--color-danger: #F87171` aprobado.
  - **Maqueta:**
    - Buscador con lupa: icono SVG inline de trazo (`stroke`, sin `fill`), `aria-hidden="true"` (concreta D4).
    - Contadores de la fila como `↓ N` (descargas) y `♥ N` (likes). Los glifos `↓` y `♥` van en un elemento `aria-hidden="true"` separado del número, de modo que los textos "12,3 mil" y "7" de CA5 siguen siendo exactos (sustituye los "iconos SVG" de T4.2).
    - Recuadro "Tu equipo" con un icono de chip (SVG de trazo, `aria-hidden="true"`) junto al `h3` (concreta T6.2).
    - Fila de variante: a la izquierda, la cuantización en monoespaciada con "Recomendada" debajo; en el centro, la etiqueta de encaje a la izquierda y el tamaño a la derecha, ambos sobre la barra de memoria; a la derecha, el botón Descargar. Esta disposición sustituye el orden de columnas de D5 (el tamaño pasa a la columna central); se mantiene la `<table>`.
    - Textos de estados vacíos: los decide el developer, en español, breves y útiles. Antes de buscar, sugerir buscar por nombre o familia; sin selección, "Selecciona un modelo para ver sus variantes". Los textos de CA4 y de `explorar_estado_inicial` son orientativos: el test asierta el texto exacto que se elija.
- **D12 — Respiro visual y barras de scroll integradas** (feedback del usuario durante T7, con captura en Windows/WebView2 a unos 2000 px de ancho; incluye el issue #167). Se ven tres barras nativas grises y gruesas: la de la lista, la del detalle y otra exterior en `main`. Además, varios componentes quedan pegados entre sí o a las barras, y el texto "Descargar" de la primera variante aparece recortado. Concreta D10 en cuanto a espaciados.
  - **Barras integradas, no ocultas.** Ocultarlas quitaría la pista de que hay más contenido. Se definen de forma global en `app.css` para que todas las secciones las hereden:
    - `::-webkit-scrollbar` de 8 px de ancho y alto, `::-webkit-scrollbar-track` con fondo `transparent` y `::-webkit-scrollbar-thumb` con `background: var(--color-border-strong)`, radio `var(--radius-sm)` y borde transparente de 2 px con `background-clip: padding-box`. En `::-webkit-scrollbar-thumb:hover` el pulgar se aclara con `color-mix(in srgb, var(--color-border-strong), var(--color-text-muted) 40%)`. Por último, `::-webkit-scrollbar-corner` es `transparent`.
    - `scrollbar-width: thin` y `scrollbar-color: var(--color-border-strong) transparent` van **dentro de `@supports not selector(::-webkit-scrollbar)`**. El motivo: desde Chromium 121, si un elemento tiene `scrollbar-width` o `scrollbar-color`, Chromium ignora `::-webkit-scrollbar`, y se perderían el ancho de 8 px y el hover. WebView2 y WKWebView usan los pseudo-elementos, y los motores sin ellos usan las propiedades estándar.
    - No se crean tokens hexadecimales nuevos: solo `var(--…)`, `transparent` y `color-mix` de tokens. Así `tokens_definidos_con_su_valor` y `sin_hex_fuera_de_root` siguen como están.
  - **Sin scroll exterior.** La app ocupa exactamente la ventana:
    - En `app.css`, `.shell` pasa de `min-height: 100vh` a `height: 100vh`. `main` lleva `min-width: 0`, `min-height: 0`, `overflow-y: auto`, `box-sizing: border-box`, `padding: var(--space-6)` y `container: content / inline-size`. Las demás secciones hacen scroll dentro de `main`, con la barra integrada.
    - En `explore.css`, `main:has(> .explore) { overflow: hidden; }` y `.explore` con `height: 100%`, `min-height: 0` y `align-items: stretch`. Las columnas llevan `box-sizing: border-box`, `min-height: 0`, `overflow-y: auto` y `scrollbar-gutter: stable`.
    - Se eliminan los `max-height: calc(100vh - 2rem)` y el `@media (max-width: 760px)`. No se toca `App.svelte` (CA13) ni la estructura de `Explore.svelte`.
  - **Apilado exacto, con una sola zona de scroll.** En modo ancho, `.explore` usa `flex-wrap: nowrap`, para que no haya un envoltorio implícito que no coincida con la consulta. El apilado se decide con `@container content (max-width: 44rem)`. El valor sale de la suma de los `flex-basis` de las columnas (`18rem` y `24rem`, con `border-box`) y el gap entre columnas, `var(--space-7)`, que son 2rem. Con la barra lateral (14rem) y el padding de `main` (2 × 1.5rem), equivale a una ventana de unos 976 px. Al apilar:
    - `.explore` pasa a `flex-direction: column`, `overflow-y: auto` y `scrollbar-gutter: stable`.
    - Las columnas pasan a `flex: 0 0 auto` y `overflow: visible`.
    - Queda un único scroll, el de `.explore`, que hace de página dentro de `main`.
  - **Escala de espaciado** en `:root` de `app.css`: `--space-1: 4px`, `--space-2: 8px`, `--space-3: 12px`, `--space-4: 16px`, `--space-5: 20px`, `--space-6: 24px`, `--space-7: 32px` y `--space-8: 48px`. En Explorar se aplica así:

    | Elemento | Regla |
    |---|---|
    | Título → buscador | `.explore-list` `gap: var(--space-4)` y `.explore-header` `padding-bottom: var(--space-2)` (24 px en total) |
    | Input ↔ lupa | `.search-field` `gap: var(--space-3)` |
    | Columnas | `.explore` `gap: var(--space-7)`; `.explore-detail` `padding: var(--space-6)`; `.explore-list` `padding-inline-end: var(--space-4)` y `padding-block-end: var(--space-4)`, para que "Ordenar" y la última fila no toquen la barra |
    | Filas de resultados | `.result-list` `gap: var(--space-2)` |
    | Tarjetas de variante | `border-spacing: 0 var(--space-2)`; `td` con `padding: var(--space-3) var(--space-4)` |
    | Botón Descargar | `.variant-action .button-primary, .variant-action .button-secondary` con `white-space: nowrap`, `min-width: 7.5rem` y `padding-inline: var(--space-4)` |

    Los demás `rem` sueltos de `explore.css` que sean márgenes, paddings o gaps pasan al token más cercano. Los tamaños de fuente y del punto de encaje no cambian. No se cambian estructura, lógica ni textos.
- **D13 — Foco sin recorte y ventana por defecto más grande** (feedback del usuario tras T8, con captura en Windows/WebView2 a escala 100 %).
  - **Causa del recorte.** El foco global (`app.css`, `button|input|select:focus-visible`) es un `outline` de 2 px con `outline-offset: 2px`: sobresale 4 px del borde del control. Desde T8, `.explore-list` tiene `overflow-y: auto`, y un contenedor con scroll recorta en el borde de su *padding box* (`overflow-x` pasa a `auto` de forma implícita). La lista no tiene padding a la izquierda ni arriba, así que el anillo del buscador, de las filas, de "Cargar más" y del `select` de la cabecera se corta por esos lados. `.explore-detail` no tiene el problema, porque su padding es de 24 px.
  - **Solución elegida: reservar el espacio del anillo en el contenedor con scroll.** Tres tokens nuevos en `:root` de `app.css`: `--focus-ring-width: 2px`, `--focus-ring-offset: 2px` y `--focus-ring-space: calc(var(--focus-ring-width) + var(--focus-ring-offset))`. La regla de foco global pasa a `outline: var(--focus-ring-width) solid var(--color-accent)` y `outline-offset: var(--focus-ring-offset)`. `.explore-list` añade `padding-inline-start: var(--focus-ring-space)` y `padding-block-start: var(--focus-ring-space)`. Los lados finales ya tienen `var(--space-4)` (16 px ≥ 4 px). Una sola regla cubre todos los controles focusables de la lista, también en modo apilado: ahí la lista tiene `overflow: visible` y su padding la separa del borde de `.explore`, que es el que hace scroll.
  - **Alternativas descartadas.**
    - Anillo interior (`outline-offset` negativo o `box-shadow: inset`): sobre el acento (lupa, `button-primary`) un anillo de acento no se ve. Además obliga a cambiar el foco de toda la app o a duplicarlo por control.
    - `:focus-within` en el contenedor del campo: solo arregla el buscador; las filas y los botones seguirían recortados.
  - **Ventana.** En `src-tauri/tauri.conf.json`, la ventana `main` pasa a `width: 1600`, `height: 1000` y `center: true`, con `minWidth: 1024` y `minHeight: 600`. 1600×1000 lógicos se acercan a la captura del usuario (≈ 2000×1100 físicos, escala 100 %). Con el marco y la barra de título, la ventana mide unos 1040 de alto: no cabe en el área útil de un 1920×1080 con barra de tareas (≈ 1032), y ahí arranca maximizada (ver más abajo), que es lo deseable en esa pantalla. `minWidth: 1024` mantiene la vista lista + detalle lado a lado, porque el apilado empieza hacia los 976 px (D12).
    - `minHeight` es 600 y no los 700 propuestos. Con 700, en 1920×1080 a escala 150 % (≈ 1280×690 lógicos útiles con la barra de tareas) el mínimo superaría la pantalla. 600 cabe en 1920×1080 al 150 % y en 1366×768 al 100 % (≈ 1366×728 útiles). Solo queda fuera 1366×768 al 125 % (≈ 582 útiles), que se apunta como riesgo.
  - **Pantallas pequeñas.** Tauri 2 no ajusta la ventana al monitor. Con `center: true`, una ventana de 1000 de alto en 1366×768, o en 1920×1080 al 125 % (≈ 1536×824 lógicos útiles), queda con la barra de título fuera de la pantalla. El usuario no podría moverla. Para evitarlo hay un ajuste mínimo en el arranque (`src-tauri/src/window.rs`):
    - En `setup`, se toman la ventana `main` y su `current_monitor()`.
    - Si el `outer_size()` (físico) de la ventana supera el `work_area()` (físico) del monitor en ancho o en alto, se llama a `maximize()`. Si no, no se hace nada.
    - La decisión es una función pura, `exceeds_work_area(outer, work_area) -> bool`, con tests. Si alguna llamada a la API de ventana o de monitor falla o devuelve `None`, no se hace nada y la app arranca igual: el ajuste no puede hacer fallar `setup`.
    - No se tocan `tauri.windows.conf.json` ni `tauri.macos.conf.json`.

## Criterios de aceptación

- **CA1 — Lista y detalle a la vez.** Dados unos resultados, cuando se renderiza Explorar, entonces hay una lista `role=list` con `aria-label="Resultados"` y una región `aria-label="Detalle del modelo"` al mismo tiempo, y no existe ningún botón "Volver".
- **CA2 — Seleccionar una fila.** Dada la lista con `a/open`, cuando se pulsa su fila, entonces se invoca `hf_model_detail` con `{ repoId: "a/open" }`, el panel muestra el detalle, la fila tiene `aria-current="true"`, ninguna otra fila lo tiene y el `searchbox` sigue visible con su texto.
- **CA3 — Cambiar la selección.** Con `a/open` seleccionado, cuando se pulsa `b/other`, entonces hay una segunda llamada a `hf_model_detail` con `{ repoId: "b/other" }` y el panel muestra `other`. Solo `b/other` tiene `aria-current`. Un error de descarga previo deja de mostrarse. Si la respuesta de `a/open` llega después de la de `b/other`, el panel sigue mostrando `other`.
- **CA4 — Estados vacíos.** Antes de buscar, la lista muestra "Busca modelos GGUF por nombre y pulsa Enter" y el panel muestra "Selecciona un modelo de la lista para ver sus cuantizaciones y si caben en tu equipo". Con una búsqueda sin resultados se muestra "Sin resultados" y desaparece el texto inicial.
- **CA5 — Fila compacta.** Dado `acme/model-GGUF` con arquitectura `llama`, 12 345 descargas, 7 likes y una pista `Gpu`, cuando se renderiza su fila, entonces muestra "model-GGUF" en `strong`, "acme · llama", "12,3 mil" y "7". Tiene un elemento `.fit-dot.fit-gpu` con `aria-hidden="true"` y `title` igual a `fitHintTitle(hint)`, y el `aria-label` es `"acme/model-GGUF, 12,3 mil descargas, 7 likes, ≈ Cabe en GPU"`. Con pista `Ram` o `NoFit` la clase es `fit-ram` o `fit-nofit`. Sin pista, o con `fit: null`, no hay `.fit-dot`. Si `gated !== "Open"` aparece "Restringido" y se añade al `aria-label`.
- **CA6 — Cabecera y búsqueda.** El botón `aria-label="Buscar"` y la tecla Enter lanzan `hf_search` con `{ query, sort }`. El `select` con nombre accesible "Ordenar por" tiene las opciones Descargas y Likes, y al cambiarlo se repite la búsqueda (comportamiento de 005 sin cambios).
- **CA7 — Leyenda y paginación.** Con resultados, al pie de la lista aparece una leyenda (no es una lista) con tres puntos `.fit-gpu`, `.fit-ram` y `.fit-nofit` y los textos "Cabe en GPU", "Cabe en RAM" y "No cabe". Sin resultados, no aparece. "Cargar más" sigue funcionando y no duplica peticiones.
- **CA8 — Detalle.** Dado `acme/model-GGUF` (llama, contexto 32768, apache-2.0, 10 descargas, 1 like), el panel muestra el autor "acme", un `h2` "model-GGUF" y las etiquetas "Arquitectura llama", "Contexto 32768 tokens", "Licencia apache-2.0", "10 descargas" y "1 likes". La región `aria-label="Tu equipo"` contiene `budgetLegend(budget)` y "RAM o VRAM aprox. con contexto de 8192 tokens". En cada variante, la cuantización lleva la clase `quant` (monoespaciada). La recomendada lleva "Recomendada" y su botón Descargar tiene la clase `button-primary`; los demás no. Hay un `<meter>` con `value` igual a `memoryUsage(...).percent` (32 para 6 530 612 736 B frente a 20 615 843 021 B de VRAM) y `aria-label` "32 % de la VRAM utilizable".
- **CA9 — Descargar desde el panel.** Al pulsar Descargar se invoca `downloads_enqueue_hf` con `{ repo_id, revision, parts }` y se navega a "downloads". Si falla, el panel muestra un `role=alert` con el mensaje y la lista sigue visible.
- **CA10 — Tokens y contraste.** `ui/src/theme.test.ts` comprueba que `app.css` define todos los tokens de D7 con sus valores. El contraste WCAG es ≥ 4.5:1 en: texto y texto secundario sobre el fondo y sobre la superficie, textos de encaje sobre la superficie, `on-accent` sobre el acento y `danger` sobre el fondo. Es ≥ 3:1 en los tres colores de punto sobre la superficie. Fuera del bloque `:root` de `app.css` y en `explore.css` no hay literales `#rgb`/`#rrggbb`.
- **CA11 — CSP.** Ningún elemento renderizado por Explorar, `ModelCard`, `ModelDetail` ni `VariantRow` tiene atributo `style` (tests). En `tauri build --debug --no-bundle` (CSP activa), la consola del webview no muestra avisos de CSP al buscar, seleccionar y abrir un detalle (T7).
- **CA12 — Responsive y objetivos táctiles.** Comprobación manual en T7. Con la ventana a 1280 px de ancho, las dos columnas están lado a lado. A 700 px, el panel de detalle queda debajo de la lista, sin scroll horizontal. Las filas de resultados, los botones Descargar, Buscar y Cargar más y los botones de la barra lateral miden ≥ 44 px de alto (DevTools, estilo calculado).
- **CA13 — Barra lateral.** La `nav` usa los tokens (fondo `--color-surface`, activo con `--color-accent`) sin cambios en `navigation.ts` ni en `App.svelte`. `App.test.ts` pasa sin modificaciones.
- **CA14 — Barras de scroll integradas y sin scroll exterior (D12).**
  - **Tests sobre el CSS:** `app.css` define `::-webkit-scrollbar` de 8 px, con la pista `transparent` y el pulgar con `var(--color-border-strong)` y un `:hover`. Define `scrollbar-width: thin` y `scrollbar-color` con `var(--…)` dentro de `@supports not selector(::-webkit-scrollbar)`. `.shell` tiene `height: 100vh`, y `main`, `min-height: 0` y `overflow-y: auto`. `explore.css` no contiene `calc(100vh` ni `max-height` ni `@media (max-width: 760px)`, y sí `main:has(> .explore) { overflow: hidden }`. El `max-width` del `@container` es igual a la suma de los `flex-basis` de las dos columnas más el gap de `.explore`.
  - **Comprobación en T7**, con la app real en Windows:
    - A 1280 px y a 2000 px, sin barra exterior a la derecha de la ventana.
    - Las barras de lista y detalle miden 8 px y la pista no se distingue del fondo.
    - A 850 px, columnas apiladas con **una sola** barra de scroll.
- **CA15 — Respiro visual (D12).**
  - **Tests sobre el CSS:** `app.css` define `--space-1`…`--space-8` con los valores de D12. En `explore.css`:
    - `.search-field` tiene `gap: var(--space-3)`; `.explore`, `gap: var(--space-7)`; `.explore-detail`, `padding: var(--space-6)`, y `.result-list`, `gap: var(--space-2)`.
    - El `border-spacing` de la tabla de variantes usa `var(--space-2)`.
    - El botón Descargar tiene `white-space: nowrap` y `min-width`.
  - **Comprobación en T7:** separación título→buscador ≥ 24 px y lupa a ≥ 12 px del input (DevTools). "Ordenar" y los botones Descargar quedan a ≥ 16 px de la barra de scroll. "Descargar" se ve entero en todas las filas a 1280 px y a 2000 px.
- **CA16 — Foco visible sin recorte (D13).**
  - **Tests sobre el CSS:**
    - `app.css` define `--focus-ring-width: 2px`, `--focus-ring-offset: 2px` y `--focus-ring-space: calc(var(--focus-ring-width) + var(--focus-ring-offset))`.
    - La regla de foco global usa `outline: var(--focus-ring-width) solid var(--color-accent)` y `outline-offset: var(--focus-ring-offset)`.
    - `.explore-list` declara `padding-inline-start` y `padding-block-start` con `var(--focus-ring-space)`. Sus `padding-inline-end` y `padding-block-end`, y el `padding` de `.explore-detail`, resueltos desde `:root`, miden ≥ 4 px.
    - `explore.css` no declara `outline`.
  - **Comprobación en T7:** con Tab, el anillo de foco se ve completo (los cuatro lados) en el buscador, la lupa, el selector "Ordenar", la primera y la última fila, "Cargar más" y los botones Descargar. Se comprueba en modo ancho (1600 px) y apilado (850 px).
- **CA17 — Ventana por defecto (D13).**
  - **Test Rust:** dado `src-tauri/tauri.conf.json`, la ventana `main` tiene `width` 1600, `height` 1000, `minWidth` 1024, `minHeight` 600 y `center` `true`.
  - **Tests de `exceeds_work_area`:** con una ventana de 1616×1039 físicos (1600×1000 más el marco), da `false` para un área útil de 2560×1392 y para una igual a la ventana (1616×1039). Da `true` para 1920×1032 (solo falta alto), 1366×728 (faltan los dos) y 1600×1392 (solo falta ancho).
  - **Comprobación en T7:** en el monitor del usuario (100 %, área útil mayor que la ventana), la app arranca centrada a 1600×1000 y caben a la vez la lista, el detalle con sus variantes y los botones Descargar, sin barra horizontal. No se puede reducir por debajo de 1024×600. Si se puede simular una pantalla pequeña (resolución 1366×768 en Windows, o escala 125 % en 1920×1080), la app arranca maximizada con la barra de título visible.

## Tareas

### T1 — Tokens de tema, tema oscuro y barra lateral
- **Ficheros/módulos:** `ui/src/app.css`, `ui/src/theme.test.ts` (nuevo), `ui/src/lib/hf/explore.css` (nuevo, vacío), `ui/vite.config.ts` (`test.css.include` para que Vitest sirva el CSS con `?raw`; desviación aceptada en revisión).
- **Depende de:** —
- **Cubre:** CA10, CA13
- **Subtareas:**
  - [x] T1.1 Test `theme.test.ts`: importa `./app.css?raw` y `./lib/hf/explore.css?raw` (el segundo se crea vacío en esta tarea). Incluye una función local `contrastRatio(hexA, hexB)` según la fórmula de luminancia relativa de WCAG 2.x y extrae los tokens con `/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})/g`.
  - [x] T1.2 Bloque `:root` con los tokens de D7, `color-scheme: dark`, `body` con `--color-bg`/`--color-text`/`--font-sans`.
  - [x] T1.3 Sustituir los colores fijos (`.field-error`, `.log-line.stderr`, `.badge-*`, `.message-user`, `.log-console` font) por tokens.
  - [x] T1.4 `nav`: fondo `--color-surface`, borde `--color-border`, botones con `min-height: 44px` y radio `--radius-sm`, activo (`aria-current="page"`) con fondo `color-mix` del acento y texto `--color-text`, foco visible con `outline` de acento.
  - [x] T1.5 Clases base reutilizables: `button-primary` (fondo acento, texto `--color-on-accent`), `button-secondary`, foco visible en `button`, `input`, `select`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `contraste_blanco_negro_es_21` | `#FFFFFF`, `#000000` | `21` (±0,01) |
  | `contraste_mismo_color_es_1` | `#7C8CFF`, `#7C8CFF` | `1` |
  | `tokens_definidos_con_su_valor` | `app.css?raw` | cada token de la tabla D7 aparece con el valor indicado (sin distinguir mayúsculas) |
  | `contraste_texto_sobre_fondos` | `text`, `text-muted` × `bg`, `surface` | las 4 combinaciones ≥ 4.5 |
  | `contraste_texto_de_encaje` | `fit-gpu-text`, `fit-ram-text`, `fit-nofit-text` sobre `surface` | ≥ 4.5 |
  | `contraste_boton_primario` | `on-accent` sobre `accent` | ≥ 4.5 |
  | `contraste_error` | `danger` sobre `bg` y `surface` | ≥ 4.5 |
  | `contraste_puntos_de_encaje` | `fit-gpu`, `fit-ram`, `fit-nofit` sobre `surface` | ≥ 3 |
  | `sin_hex_fuera_de_root` | `app.css` sin su bloque `:root`, y `explore.css` | ninguna coincidencia de `/#[0-9a-fA-F]{3,8}\b/` |

### T2 — View-model de la fila de resultados
- **Ficheros/módulos:** `ui/src/lib/hf/view-model.ts`, `ui/src/lib/hf/view-model.test.ts`.
- **Depende de:** —
- **Cubre:** CA5 (lógica)
- **Subtareas:**
  - [x] T2.1 `splitRepoId(id): { author: string | null; name: string }`: se parte por la **primera** `/`. Si no hay `/` o algún lado queda vacío, devuelve `{ author: null, name: id }`.
  - [x] T2.2 `resultSubtitle(model: ModelSummary): string`: une con `" · "` el autor y `gguf?.architecture`, omitiendo los nulos y vacíos.
  - [x] T2.3 `fitTone(fit: Fit | null): "gpu" | "ram" | "nofit" | null`.
  - [x] T2.4 `searchRowLabel(item: SearchItem): string`: `id`, `"<formatCount> descargas"`, `"<formatCount> likes"`, `fitHintBadge(hint)` si no es nulo y `"Restringido"` si `gated !== "Open"`, unidos con `", "`.
  - [x] T2.5 Eliminar `formatDate` y su test (D9). En este commit `ModelCard` deja de mostrar la fecha (solo se borra esa línea y el import).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `split_repo_id_owner_and_name` | `"acme/model-GGUF"` | `{ author: "acme", name: "model-GGUF" }` |
  | `split_repo_id_without_owner` | `"gpt2"` | `{ author: null, name: "gpt2" }` |
  | `split_repo_id_extra_slashes` | `"a/b/c"` | `{ author: "a", name: "b/c" }` |
  | `split_repo_id_empty_side` | `"a/"`, `"/b"`, `""` | `{ author: null, name: <id> }` en los tres |
  | `result_subtitle_author_and_arch` | `id "acme/x"`, `gguf.architecture "llama"` | `"acme · llama"` |
  | `result_subtitle_without_arch` | `id "acme/x"`, `gguf null` | `"acme"` |
  | `result_subtitle_without_owner_with_arch` | `id "gpt2"`, arquitectura `"gpt2"` | `"gpt2"` |
  | `result_subtitle_empty` | `id "gpt2"`, `gguf null` | `""` |
  | `fit_tone_values` | `"Gpu"`, `"Ram"`, `"NoFit"`, `null` | `"gpu"`, `"ram"`, `"nofit"`, `null` |
  | `search_row_label_with_fit` | `a/gpu`, 12 345 descargas, 7 likes, abierto, pista `Gpu` | `"a/gpu, 12,3 mil descargas, 7 likes, ≈ Cabe en GPU"` |
  | `search_row_label_gated_no_hint` | `b/closed`, 999 descargas, 0 likes, `Manual`, sin pista | `"b/closed, 999 descargas, 0 likes, Restringido"` |
  | `search_row_label_hint_without_fit` | pista con `fit: null` | sin el fragmento `≈` |

### T3 — View-model del detalle
- **Ficheros/módulos:** `ui/src/lib/hf/view-model.ts`, `ui/src/lib/hf/view-model.test.ts`.
- **Depende de:** T2 (mismo fichero; evita conflictos)
- **Cubre:** CA8 (lógica)
- **Subtareas:**
  - [x] T3.1 `detailTags(info: ModelInfo): string[]` → `["Arquitectura <a>" | "Arquitectura desconocida", "Contexto <n> tokens" | "Contexto desconocido", "Licencia <l>" | "Licencia desconocida", "<formatCount> descargas", "<formatCount> likes"]`. El contexto va como entero sin separadores.
  - [x] T3.2 `memoryUsage(estimate: MemoryEstimate, budget: MemoryBudget): { percent: number; label: string } | null` según D6. La base y el texto son: memoria unificada (`unified && gpu_bytes !== null`) → "memoria utilizable"; `gpu_bytes !== null` → "VRAM utilizable"; `ram_bytes !== null` → "RAM utilizable"; si no hay ninguna, o la base es ≤ 0, devuelve `null`. `raw = Math.round(bytes * 100 / base)`, `percent = Math.min(100, raw)` y `label = raw > 100 ? "Supera la <base>" : "<percent> % de la <base>"`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `detail_tags_known` | llama, 32768, apache-2.0, 10 descargas, 1 like | `["Arquitectura llama", "Contexto 32768 tokens", "Licencia apache-2.0", "10 descargas", "1 likes"]` |
  | `detail_tags_unknown` | `gguf null`, `license null`, 12 345 descargas, 0 likes | `["Arquitectura desconocida", "Contexto desconocido", "Licencia desconocida", "12,3 mil descargas", "0 likes"]` |
  | `memory_usage_vram` | 6 530 612 736 B; gpu 20 615 843 021, ram 27 487 790 694 | `{ percent: 32, label: "32 % de la VRAM utilizable" }` |
  | `memory_usage_ram_only` | 6 530 612 736 B; solo ram 27 487 790 694 | `{ percent: 24, label: "24 % de la RAM utilizable" }` |
  | `memory_usage_unified` | 6 530 612 736 B; gpu = ram = 13 743 895 347, `unified` | `{ percent: 48, label: "48 % de la memoria utilizable" }` |
  | `memory_usage_capped` | 52 761 967 679 B; gpu 20 615 843 021 | `{ percent: 100, label: "Supera la VRAM utilizable" }` |
  | `memory_usage_exact_fit` | 200 B; gpu 200 | `{ percent: 100, label: "100 % de la VRAM utilizable" }` |
  | `memory_usage_rounds_half_up` | 1 B; gpu 200 | `{ percent: 1, … }` |
  | `memory_usage_zero_bytes` | 0 B; gpu 200 | `{ percent: 0, label: "0 % de la VRAM utilizable" }` |
  | `memory_usage_unknown_budget` | gpu y ram `null` | `null` |
  | `memory_usage_zero_base` | gpu 0 | `null` |

### T4 — Fila compacta de resultados (`ModelCard`)
- **Ficheros/módulos:** `ui/src/lib/hf/ModelCard.svelte`, `ui/src/lib/hf/ModelCard.test.ts` (nuevo), `ui/src/lib/hf/explore.css`, `ui/src/views/Explore.svelte` (solo props e import del CSS), `ui/src/views/Explore.test.ts` (adaptar `explorar_renders_fit_badges` y `explorar_hint_without_fit_no_badge`).
- **Depende de:** T1, T2
- **Cubre:** CA5, CA11 (fila)
- **Subtareas:**
  - [x] T4.1 Props `{ item, selected?: boolean, onSelect?: (repoId) => void }`. `<button type="button" class="result-row" aria-label={searchRowLabel(item)} aria-current={selected ? "true" : undefined}>`.
  - [x] T4.2 Contenido: `.fit-dot.fit-<tone>` (`aria-hidden="true"`, `title={fitHintTitle(hint)}`) solo si `fitTone(hint?.fit ?? null) !== null`; `strong` con `splitRepoId(id).name` y elipsis CSS; subtítulo `resultSubtitle`, si no está vacío; a la derecha, `formatCount(downloads)` y `formatCount(likes)` con iconos SVG `aria-hidden`; `.badge` "Restringido" si `gated !== "Open"`.
  - [x] T4.3 CSS de la fila en `explore.css` (solo `var(--…)`): `min-height: 44px`, hover, `[aria-current="true"]` con borde o fondo de acento, `text-overflow: ellipsis`.
  - [x] T4.4 `Explore.svelte` pasa `onSelect` (por ahora abre el detalle como antes) e importa `explore.css`.
- **Tests unitarios** (`ModelCard.test.ts`, salvo los indicados):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `fila_muestra_nombre_y_subtitulo` | `acme/model-GGUF`, arquitectura llama | `strong` con texto exacto "model-GGUF"; texto "acme · llama" |
  | `fila_muestra_contadores` | 12 345 descargas, 7 likes | textos "12,3 mil" y "7" |
  | `fila_punto_gpu` | pista `Gpu` 6 481 006 131 B | un `.fit-dot` con clase `fit-gpu`, `aria-hidden="true"` y `title` "Orientativa: estimada para una cuantización Q4_K_M típica (≈ 6,0 GiB)" |
  | `fila_punto_ram_y_nofit` | pistas `Ram` y `NoFit` | clases `fit-ram` y `fit-nofit` respectivamente |
  | `fila_sin_pista_sin_punto` | `hint null` y `hint.fit null` | ningún `.fit-dot` |
  | `fila_restringida` | `gated "Manual"` | texto "Restringido"; `aria-label` acaba en ", Restringido" |
  | `fila_aria_label` | caso de CA5 | `aria-label` exacto de CA5 |
  | `fila_seleccionada_aria_current` | `selected: true` / `false` | `aria-current="true"` / sin atributo |
  | `fila_click_emite_repo_id` | clic | `onSelect` recibe `"acme/model-GGUF"` una vez |
  | `fila_sin_style` | render | `container.querySelector("[style]")` es `null` |
  | `explorar_renders_fit_badges` (adaptado, `Explore.test.ts`) | 3 resultados (Gpu, NoFit, sin pista) | fila 1 con `.fit-gpu` y el `title` anterior; fila 2 con `.fit-nofit`; fila 3 sin `.fit-dot`; 1 llamada a `hf_search` |
  | `explorar_hint_without_fit_no_badge` (adaptado) | pista con `fit null` | sin `.fit-dot` y sin `≈` en el `aria-label` |

### T5 — Disposición lista + detalle en Explorar
- **Ficheros/módulos:** `ui/src/views/Explore.svelte`, `ui/src/lib/hf/explore.css`, `ui/src/views/Explore.test.ts`.
- **Depende de:** T4
- **Cubre:** CA1, CA2, CA3, CA4, CA6, CA7, CA9, CA11 (vista), CA12 (CSS)
- **Subtareas:**
  - [x] T5.1 Estructura: `.explore` (flex, `flex-wrap: wrap`) con dos columnas. `.explore-list` (`flex: 1 1 18rem`) contiene: cabecera (`h1` + `label` "Ordenar" con `select aria-label="Ordenar por"`), campo de búsqueda con el botón de lupa (D4), un alert con "Reintentar", el estado inicial, "Sin resultados", "Buscando…" (si `loading` y no hay elementos), `<ul aria-label="Resultados">`, la leyenda (`<p class="fit-legend">` con `fitLabel` de cada valor) y "Cargar más". `section.explore-detail` (`aria-label="Detalle del modelo"`, `flex: 2 1 24rem`) contiene: el estado vacío o, dentro de `{#key selectedRepoId}`, `ModelDetail` y encima el `role=alert` de `downloadError`.
  - [x] T5.2 Selección según D2: se elimina `closeDetail` y el botón "Volver", y `select(repoId)` limpia `downloadError`.
  - [x] T5.3 CSS: cabecera, campo con lupa (≥ 44 px), columnas con scroll independiente en modo ancho, apilado al envolver, leyenda y botón "Cargar más" secundario.
  - [x] T5.4 Reescribir `explorar_open_detail_and_back` como `explorar_seleccion_muestra_detalle` y acotar las consultas de `listitem` a `within(getByRole("list", { name: "Resultados" }))`.
- **Tests unitarios** (`Explore.test.ts`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `explorar_estado_inicial` | render sin buscar | texto "Busca modelos GGUF por nombre y pulsa Enter"; texto "Selecciona un modelo de la lista para ver sus cuantizaciones y si caben en tu equipo"; sin lista de resultados con elementos; 0 llamadas IPC |
  | `explorar_empty_state` (ajustado) | búsqueda con `page([])` | "Sin resultados"; el texto inicial ya no está |
  | `explorar_seleccion_muestra_detalle` | resultados `a/open`, `b/other`; clic en `a/open` | `hf_model_detail` con `{ repoId: "a/open" }`; `h2` "open"; fila `a/open` con `aria-current="true"` y `b/other` sin él; `searchbox` con valor "llama"; no hay botón "Volver"; 1 llamada a `hf_search` |
  | `explorar_cambiar_seleccion` | clic en `a/open` y después en `b/other` | 2 llamadas a `hf_model_detail` (la segunda con `b/other`); `h2` "other"; solo una fila con `aria-current` |
  | `explorar_respuesta_tardia_ignorada` | el detalle de `a/open` se resuelve **después** del de `b/other` (promesas controladas) | el panel muestra "other" y no "open" |
  | `explorar_cambiar_seleccion_limpia_error` | fallo de `downloads_enqueue_hf` en `a/open` y después clic en `b/other` | tras el clic, no hay `role=alert` |
  | `explorar_leyenda_con_resultados` | 1 resultado | `.fit-legend` con "Cabe en GPU", "Cabe en RAM" y "No cabe" y los tres `.fit-dot` |
  | `explorar_sin_leyenda_sin_resultados` | `page([])` | no hay `.fit-legend` |
  | `explorar_lupa_busca` | escribir "llama" y pulsar el botón "Buscar" | `hf_search` con `{ query: "llama", sort: "downloads" }` |
  | `explorar_sin_style_en_linea` | resultados + detalle abierto | ningún `[style]` en el contenedor |
  | Existentes (`renders_results`, `sort_change_replaces_results`, `load_more_appends`, `load_more_no_double_request`, `shows_error`, `retry_repeats_search`, `enter_triggers_search`, `ficha_descargar_encola_y_navega`, `ficha_error_de_alta_se_muestra`) | sin cambios de intención | siguen en verde, con las consultas de `listitem` acotadas a "Resultados"; en `ficha_error_de_alta_se_muestra` el `alert` está dentro de la región "Detalle del modelo" y la lista sigue visible |

### T6 — Panel de detalle y filas de variante
- **Ficheros/módulos:** `ui/src/lib/hf/ModelDetail.svelte`, `ui/src/lib/hf/VariantRow.svelte`, `ui/src/lib/hf/explore.css`, `ui/src/lib/hf/ModelDetail.test.ts`.
- **Depende de:** T1, T3, T5
- **Cubre:** CA8, CA11 (detalle)
- **Subtareas:**
  - [x] T6.1 Cabecera: `p.detail-author` con `splitRepoId(id).author` (si no es nulo), `h2` con `name`, `<ul class="tags" aria-label="Etiquetas">` con `detailTags(info)`. Se conservan el aviso de modelo restringido y "Ninguna cuantización cabe…".
  - [x] T6.2 `<section class="machine" aria-label="Tu equipo">` con `h3` "Tu equipo", `budgetLegend(budget)` y "RAM o VRAM aprox. con contexto de N tokens".
  - [x] T6.3 `VariantRow` recibe `budget`. Columnas según D5. Cuantización en `span.quant` (`--font-mono`). En la columna de encaje: `fitLabel` con clase `fit-text-<tone>`, `estimateLabel` y, si `fit !== null` y `memoryUsage(...) !== null`, `<meter class="memory-bar fit-<tone>" min="0" max="100" value={percent} aria-label={label}>`. El botón Descargar lleva la clase `button-primary` si `recommended` y `button-secondary` si no.
  - [x] T6.4 CSS del `<meter>`: `appearance: none` y pseudo-elementos `::-webkit-meter-bar`, `::-webkit-meter-optimum-value`, `::-webkit-meter-suboptimum-value` y `::-webkit-meter-even-less-good-value` con el color del tono (WebView2 y WKWebView son WebKit/Blink). Además, tabla, etiquetas y recuadro "Tu equipo".
- **Tests unitarios** (`ModelDetail.test.ts`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `ficha_shows_loading_then_header` (adaptado) | detalle estándar | "Cargando…" desaparece; texto "acme"; `h2` "model-GGUF"; etiquetas "Arquitectura llama", "Contexto 32768 tokens", "Licencia apache-2.0" |
  | `ficha_etiquetas_contadores` | 10 descargas, 1 like | etiquetas "10 descargas" y "1 likes" |
  | `ficha_sin_autor` | `id "gpt2"` | no hay `.detail-author`; `h2` "gpt2" |
  | `ficha_tu_equipo` | `GPU_AND_RAM`, ctx 8192 | la región "Tu equipo" contiene la leyenda de `ficha_fit_labels` y "con contexto de 8192 tokens" |
  | `ficha_barra_memoria_vram` | variante `Gpu` con `ESTIMATE`, `GPU_AND_RAM` | `meter` con `value="32"` y `aria-label` "32 % de la VRAM utilizable", clase `fit-gpu` |
  | `ficha_barra_tope` | estimación 52 761 967 679 B, `fit "NoFit"` | `meter` `value="100"`, `aria-label` "Supera la VRAM utilizable", clase `fit-nofit` |
  | `ficha_sin_barra_si_presupuesto_desconocido` | `UNKNOWN_BUDGET` | ningún `meter` |
  | `ficha_sin_barra_si_incompleta` | `complete false`, `fit null` | ningún `meter` en esa fila |
  | `ficha_quant_monoespaciada` | `Q4_K_M` | el texto "Q4_K_M" está en un elemento `.quant` |
  | `ficha_boton_primario_en_recomendada` | 2 variantes, la segunda recomendada | el botón Descargar de la segunda tiene `button-primary`; el de la primera no, y tiene `button-secondary` |
  | `ficha_sin_style` | render completo | ningún `[style]` |
  | Existentes (`renders_variants`, `unknown_quant_label`, `split_shows_parts`, `incomplete_variant`, `estimate_orientative`, `estimate_fallback_ctx`, `variant_row_*`, `fit_labels`, `recommended_highlight`, `no_recommended`, `incomplete_no_fit_label`, `budget_unknown`, `gated_notice`, `duplicate_variant_names`, `error_not_found`) | sin cambios de intención | en verde; `ficha_shows_loading_then_header` deja de buscar el id completo |

### T8 — Respiro visual y barras de scroll integradas
- **Ficheros/módulos:** `ui/src/app.css`, `ui/src/lib/hf/explore.css` y `ui/src/theme.test.ts`. No se tocan `.svelte` ni `.ts` de producción.
- **Depende de:** T1, T5, T6
- **Cubre:** CA14, CA15 (parte automatizable) y el issue #167
- **Subtareas:**
  - [x] T8.1 Tests nuevos en `theme.test.ts`, en rojo primero.
    - Helper local `ruleBody(css, selector)`, que devuelve el cuerpo de la regla de nivel superior cuyo selector coincide exactamente, tras normalizar los espacios.
    - Helper `containerBlock(css)`, que extrae el bloque `@container content (max-width: …) { … }` contando llaves y devuelve el valor de `max-width` y su contenido.
    - El bloque `@container` se quita del CSS antes de buscar reglas de nivel superior, porque la regex de `selectorsDeclaringDisplay` no maneja anidamiento.
  - [x] T8.2 Escala `--space-1`…`--space-8` en `:root` de `app.css` (D12).
  - [x] T8.3 Barras globales en `app.css` según D12: `::-webkit-scrollbar`, `-track`, `-thumb`, `-thumb:hover` y `-corner`, más el bloque `@supports not selector(::-webkit-scrollbar)` con `scrollbar-width: thin` y `scrollbar-color`.
  - [x] T8.4 Marco de la ventana en `app.css`:
    - `.shell` con `height: 100vh`.
    - `main` con `min-width: 0`, `min-height: 0`, `overflow-y: auto`, `box-sizing: border-box`, `padding: var(--space-6)` y `container: content / inline-size`.
  - [x] T8.5 Disposición de Explorar en `explore.css`, según D12:
    - `main:has(> .explore) { overflow: hidden; }`.
    - `.explore` con `height: 100%`, `min-height: 0`, `flex-wrap: nowrap`, `align-items: stretch` y `gap: var(--space-7)`.
    - Columnas con `box-sizing: border-box`, `min-height: 0`, `overflow-y: auto` y `scrollbar-gutter: stable`.
    - Se eliminan los `max-height: calc(100vh - 2rem)` y el `@media (max-width: 760px)`.
    - Se añade `@container content (max-width: 44rem)`, con `.explore` en columna, `overflow-y: auto` y `scrollbar-gutter: stable`, y las columnas con `flex: 0 0 auto` y `overflow: visible`.
  - [x] T8.6 Espaciado de Explorar con la tabla de D12: cabecera, buscador, columnas, filas, tarjetas de variante y botón Descargar (`white-space: nowrap`, `min-width: 7.5rem`). Los márgenes, paddings y gaps restantes de `explore.css` pasan a tokens.
- **Tests unitarios** (`theme.test.ts`; sin red, reloj ni aleatoriedad; CSS importado con `?raw`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `tokens_de_espaciado_definidos` | `app.css?raw` | contiene `--space-1: 4px;`, `--space-2: 8px;`, `--space-3: 12px;`, `--space-4: 16px;`, `--space-5: 20px;`, `--space-6: 24px;`, `--space-7: 32px;` y `--space-8: 48px;` |
  | `scrollbar_webkit_global` | `app.css?raw` | `ruleBody("::-webkit-scrollbar")` contiene `width: 8px` y `height: 8px`. `ruleBody("::-webkit-scrollbar-track")` contiene `background: transparent`. `ruleBody("::-webkit-scrollbar-thumb")` contiene `var(--color-border-strong)` y `var(--radius-sm)`. `ruleBody("::-webkit-scrollbar-thumb:hover")` contiene `var(--`. |
  | `scrollbar_estandar_solo_sin_webkit` | `app.css?raw` | existe `@supports not selector(::-webkit-scrollbar)`, y su bloque contiene `scrollbar-width: thin` y `scrollbar-color: var(--color-border-strong) transparent`. Fuera de ese bloque no aparece `scrollbar-width` ni `scrollbar-color`. |
  | `scrollbar_sin_colores_literales` | cuerpos de todas las reglas `::-webkit-scrollbar*` y del bloque `@supports` | ninguna coincidencia de `/#[0-9a-fA-F]{3,8}\b/`, `rgb(` ni `hsl(` |
  | `shell_ocupa_la_ventana` | `app.css?raw` | `ruleBody(".shell")` contiene `height: 100vh` y no contiene `min-height: 100vh`. `ruleBody("main")` contiene `min-height: 0`, `overflow-y: auto` y `container: content / inline-size`. |
  | `explore_sin_alturas_magicas` | `explore.css?raw` | no coincide con `/calc\(\s*100vh/`, `/max-height/` ni `/@media\s*\(max-width:\s*760px\)/` |
  | `explore_sin_scroll_exterior` | `explore.css?raw` | `ruleBody("main:has(> .explore)")` contiene `overflow: hidden`. `ruleBody(".explore")` contiene `height: 100%`, `min-height: 0` y `flex-wrap: nowrap`. |
  | `columnas_con_scroll_propio` | `explore.css?raw` | `ruleBody(".explore-list")` y `ruleBody(".explore-detail")` contienen `min-height: 0`, `overflow-y: auto`, `scrollbar-gutter: stable` y `box-sizing: border-box` |
  | `punto_de_apilado_coincide_con_columnas` | `explore.css?raw` y `app.css?raw` | `max-width` del `@container`, en rem, = `flex-basis` de `.explore-list` + `flex-basis` de `.explore-detail` + el gap de `.explore` (`var(--space-7)` resuelto desde `:root`, a 16 px/rem); con los valores de D12, `44` |
  | `apilado_un_solo_scroll` | contenido del bloque `@container` | `.explore` con `flex-direction: column` y `overflow-y: auto`; la regla de las columnas con `overflow: visible` y `flex: 0 0 auto` |
  | `explore_usa_tokens_de_espaciado` | `explore.css?raw` | `.search-field` → `gap: var(--space-3)`; `.explore` → `gap: var(--space-7)`; `.explore-detail` → `padding: var(--space-6)`; `.result-list` → `gap: var(--space-2)`; `.explore-detail table` → `border-spacing: 0 var(--space-2)`; `.explore-header` → `padding-bottom: var(--space-2)` |
  | `boton_descargar_no_se_recorta` | `explore.css?raw` | `ruleBody(".variant-action .button-primary, .variant-action .button-secondary")` contiene `white-space: nowrap` y `min-width: 7.5rem` |
  | Existentes (`tokens_definidos_con_su_valor`, `tokens_de_radio_y_fuente_definidos`, `sin_hex_fuera_de_root`, `celdas_sin_display_propio`, contrastes, `*_sin_style` de `ModelCard`, `Explore` y `ModelDetail`, `App.test.ts`) | sin cambios | siguen en verde sin modificarlos. `celdas_sin_display_propio` sigue sin encontrar `display` en las celdas, también dentro del `@container`. |

### T9 — Foco del buscador sin recorte y ventana por defecto más grande
- **Ficheros/módulos:** `ui/src/app.css`, `ui/src/lib/hf/explore.css`, `ui/src/theme.test.ts`, `src-tauri/tauri.conf.json`, `src-tauri/src/window.rs` (nuevo), `src-tauri/src/lib.rs` (`mod window`, llamada en `setup` y test de configuración). No se tocan `.svelte` ni `.ts` de producción, `tauri.windows.conf.json` ni `tauri.macos.conf.json`.
- **Depende de:** T8
- **Cubre:** CA16, CA17 (parte automatizable)
- **Subtareas:**
  - [x] T9.1 Tests nuevos en `theme.test.ts`, en rojo primero. Reutilizan `ruleBody`, `appTopLevel` y `declaredPx`. Si hace falta, se añade un helper local `resolvePx(css, value)` que resuelve `var(--space-N)` y `Npx` a píxeles con los tokens de `:root`.
  - [x] T9.2 `app.css`: tokens `--focus-ring-width`, `--focus-ring-offset` y `--focus-ring-space` en `:root` (D13), y la regla `button:focus-visible, input:focus-visible, select:focus-visible` pasa a usarlos. El aspecto no cambia (2 px + 2 px).
  - [x] T9.3 `explore.css`: `.explore-list` añade `padding-inline-start: var(--focus-ring-space)` y `padding-block-start: var(--focus-ring-space)`. Se conservan `padding-inline-end` y `padding-block-end` de T8.
  - [x] T9.4 `tauri.conf.json`: la ventana `main` pasa a `"width": 1600`, `"height": 1000`, `"center": true`, `"minWidth": 1024` y `"minHeight": 600`. Test `ventana_por_defecto_y_minimos` en el módulo `tests` de `lib.rs`, con el mismo patrón que `csp_no_permite_http_directo` (`include_str!` + `serde_json`).
  - [x] T9.5 `window.rs`:
    - `pub(crate) fn exceeds_work_area(outer: PhysicalSize<u32>, work_area: PhysicalSize<u32>) -> bool`, que da `outer.width > work_area.width || outer.height > work_area.height`.
    - `pub(crate) fn fit_main_window<R: Runtime>(app: &AppHandle<R>)`. Obtiene `get_webview_window("main")`, `current_monitor()`, `outer_size()` y `work_area().size`, y llama a `maximize()` si `exceeds_work_area` da `true`. Cualquier `Err` o `None` termina sin hacer nada, sin `unwrap` ni `expect` y sin propagar el error.
    - Se llama al final de `setup` en `run()`, antes de `Ok(())`. `register()` no cambia, así que los tests de IPC con `mock_builder` no lo ejecutan.
- **Tests unitarios** (sin red, reloj ni aleatoriedad; CSS con `?raw` y configuración con `include_str!`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `tokens_de_anillo_de_foco` (`theme.test.ts`) | `app.css?raw` | contiene `--focus-ring-width: 2px;`, `--focus-ring-offset: 2px;` y `--focus-ring-space: calc(var(--focus-ring-width) + var(--focus-ring-offset));` |
  | `foco_global_usa_los_tokens` (`theme.test.ts`) | `ruleBody(appTopLevel, "button:focus-visible, input:focus-visible, select:focus-visible")` | contiene `outline: var(--focus-ring-width) solid var(--color-accent)` y `outline-offset: var(--focus-ring-offset)`; no contiene `2px` |
  | `lista_reserva_el_anillo_de_foco` (`theme.test.ts`) | `ruleBody(explore.rest, ".explore-list")` (CSS sin el bloque `@container`) | contiene `padding-inline-start: var(--focus-ring-space)` y `padding-block-start: var(--focus-ring-space)` |
  | `lados_finales_cubren_el_anillo` (`theme.test.ts`) | `padding-inline-end` y `padding-block-end` de `.explore-list` y `padding` de `.explore-detail`, resueltos con los tokens de `:root` | cada uno ≥ `--focus-ring-width` + `--focus-ring-offset` resueltos (4 px); con los valores actuales, 16, 16 y 24 |
  | `explore_sin_outline_propio` (`theme.test.ts`) | `explore.css?raw` | ninguna coincidencia de `/\boutline(-offset)?\s*:/` |
  | `ventana_por_defecto_y_minimos` (`lib.rs`) | `include_str!("../tauri.conf.json")` | la entrada de `/app/windows` con `label` `"main"` tiene `width` 1600, `height` 1000, `minWidth` 1024, `minHeight` 600 y `center` `true` |
  | `ventana_cabe_en_pantalla_grande` (`window.rs`) | outer 1616×1039, área 2560×1392 | `false` |
  | `ventana_igual_al_area_cabe` (`window.rs`) | outer 1616×1039, área 1616×1039 | `false` (límite: igualdad no maximiza) |
  | `ventana_sin_alto_suficiente` (`window.rs`) | outer 1616×1039, área 1920×1032 | `true` |
  | `ventana_sin_ancho_suficiente` (`window.rs`) | outer 1616×1039, área 1600×1392 | `true` |
  | `ventana_en_pantalla_pequena` (`window.rs`) | outer 1616×1039, área 1366×728 | `true` |
  | `area_vacia_maximiza` (`window.rs`) | outer 1616×1039, área 0×0 | `true` (caso degenerado: maximizar deja la ventana manejable) |
  | Existentes (`theme.test.ts` completo, `csp_no_permite_http_directo`, tests de IPC de `lib.rs`, `check-bundle.mjs` en el gate) | sin cambios | siguen en verde sin modificarlos |
- **Nota:** `fit_main_window` no tiene test unitario, porque depende del monitor real y `mock_runtime` no expone uno con área útil configurable. Su lógica es solo la extracción de los datos y el `maximize()`; la decisión está en `exceeds_work_area`. Se verifica en T7.9.

### T7 — Verificación manual con CSP activa
- **Ficheros/módulos:** `docs/plans/012-explorar-lista-detalle.md` (solo se anotan los resultados).
- **Depende de:** T1–T6, T8, T9
- **Cubre:** CA11, CA12, CA13, CA14, CA15, CA16 y CA17 (parte manual)
- **Subtareas:**
  - [x] T7.1 `npm --prefix ui run tauri build -- --debug --no-bundle` y abrir el ejecutable. Buscar "qwen", seleccionar dos filas y pulsar Cargar más: 0 avisos de CSP en la consola del webview.
  - [x] T7.2 Ventana a 1280 px y a 700 px de ancho: columnas lado a lado y apiladas, respectivamente, sin scroll horizontal.
  - [x] T7.3 DevTools (estilo calculado): altura ≥ 44 px en las filas de resultados, Buscar, Descargar, Cargar más y los botones de la barra lateral.
  - [x] T7.4 Navegación con teclado: Tab llega al campo, la lupa, el selector, las filas y los botones del panel, con el foco visible; Enter o Espacio en una fila la selecciona.
  - [x] T7.5 Recorrer las demás secciones (Descargas, Biblioteca, Ejecutar, Chat, Ajustes):
    - Anotar que el texto se lee sobre el fondo oscuro.
    - Comprobar que el contenido largo hace scroll dentro de `main`, con la barra fina y sin barra exterior.
    - Lo que no se lea bien o no haga scroll se apunta como issue, no se rediseña aquí.
  - [x] T7.6 Barras de scroll (CA14):
    - A 1280 px y a 2000 px no hay barra exterior a la derecha de la ventana.
    - Las barras de lista y detalle son finas (8 px en DevTools), sin pista visible, y el pulgar se aclara al pasar el ratón.
    - A 850 px, las columnas están apiladas y hay **una sola** barra de scroll, sin barras propias en las columnas.
  - [x] T7.7 Respiro (CA15), con DevTools:
    - Hay ≥ 24 px entre el título "Explorar" y el buscador, y ≥ 12 px entre el input y la lupa.
    - "Ordenar" y los botones Descargar quedan a ≥ 16 px de la barra de scroll.
    - El texto "Descargar" se ve entero en todas las filas a 1280 px y a 2000 px.
    - Las tarjetas de variante están separadas entre sí.
  - [x] T7.8 Foco sin recorte (CA16):
    - Con la ventana a 1600 px, recorrer con Tab el buscador, la lupa, "Ordenar", la primera y la última fila, "Cargar más" y los botones Descargar. El anillo de acento se ve entero por los cuatro lados en todos.
    - Repetir con la ventana a 850 px (apilado), con la lista desplazada al principio y al final.
  - [x] T7.9 Ventana por defecto (CA17):
    - Cerrar la app y abrirla de nuevo: arranca centrada a 1600×1000 (DevTools, `window.innerWidth` × `window.innerHeight`, con escala 100 %). Lista, detalle con variantes y botones Descargar se ven a la vez, sin barra horizontal.
    - Al reducir la ventana a mano, no baja de 1024×600.
    - Si se puede, poner la resolución de Windows a 1366×768 (o la escala a 125 % en 1920×1080) y abrir la app: arranca maximizada, con la barra de título visible. Restaurar la configuración después. Si no se puede simular, se anota como no verificado.
- **Tests unitarios:** no aplica (solo comprobación manual). El gate debe seguir en verde.
- **Resultado (2026-12-02):** el usuario verificó a mano T7.1–T7.9 y todo pasó, sin avisos de CSP ni incidencias.

## Fuera de alcance

- Rediseño del resto de secciones (Descargas, Biblioteca, Ejecutar, Chat, Ajustes). Solo heredan los tokens, el fondo oscuro y la barra lateral.
- Filtro "cabe en mi equipo" en la lista.
- Pantalla de descubrimiento (alternativa C de la maqueta).
- Tema claro y selector de tema.
- Cambios en comandos Tauri, crates Rust o `ExploreState`.
- Navegación de la lista con flechas (roving tabindex): se usa Tab.
- Fuentes descargadas de la red.
- Aplicar la escala de espaciado de D12 al resto de secciones: solo heredan las barras de scroll integradas y el scroll dentro de `main`.
- Ocultar del todo las barras de scroll (descartado en D12).
- Recordar el tamaño y la posición de la ventana entre sesiones (p. ej. `tauri-plugin-window-state`).
- Revisar el recorte del foco en contenedores con scroll de otras secciones (`.log-console`, `.message-list`). Si se detecta en T7.5, se apunta como issue.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| El estilo de `<meter>` varía entre WebView2 (Blink) y WKWebView (WebKit) | `appearance: none` y los cuatro pseudo-elementos `-webkit-meter-*` (T6.4). Verificación visual en Windows (T7). En macOS queda sin verificar por falta de Mac (precedente `limitacion-documentada`, issue #144). |
| El tema oscuro global deja ilegible algún color de otras secciones | T1.3 sustituye todos los colores fijos por tokens con contraste comprobado (CA10). T7.5 recorre las secciones y lo pendiente va a issues. |
| El `aria-label` de la fila tapa su contenido para los lectores de pantalla | `searchRowLabel` incluye toda la información de la fila (id, contadores, encaje, restringido). Tests `fila_aria_label` y `search_row_label_*`. |
| Respuesta tardía del detalle anterior al cambiar de fila | `{#key selectedRepoId}` desmonta el componente. Test `explorar_respuesta_tardia_ignorada`. |
| jsdom no calcula layout: responsive y 44 px no son testeables | Se verifican a mano con números concretos en T7 (CA12). |
| Conteo de `listitem` ambiguo al convivir lista, etiquetas y leyenda | Leyenda en `<p>`; consultas acotadas a la lista "Resultados" (T5.4). |
| Atributos `style` accidentales (CSP) | Tests `*_sin_style` en fila, vista y detalle, más T7.1 con la CSP activa. |
| Chromium ≥ 121 ignora `::-webkit-scrollbar` si el elemento tiene `scrollbar-width` o `scrollbar-color`, y se pierden los 8 px y el hover | Las propiedades estándar van solo en `@supports not selector(::-webkit-scrollbar)` (D12). Test `scrollbar_estandar_solo_sin_webkit`; comprobación en T7.6. |
| Con `height: 100vh` en `.shell`, el contenido largo de otras secciones queda cortado | `main` lleva `min-height: 0` y `overflow-y: auto` (test `shell_ocupa_la_ventana`). T7.5 recorre todas las secciones. |
| El punto de apilado y el ancho real de las columnas se desalinean (origen del issue #167) | Sin envoltorio implícito (`flex-wrap: nowrap`). El `@container` se calcula con los `flex-basis` y el gap, y `punto_de_apilado_coincide_con_columnas` falla si alguno cambia sin actualizar la consulta. |
| `:has()` (Safari 15.4+), las consultas `@container` (Safari 16+) y `scrollbar-gutter` (Safari 17+) no están en WKWebView de macOS antiguos | En WebView2 están todos. En un macOS antiguo, la disposición se queda en modo ancho sin apilar, o se pierde el gutter estable; se degrada, pero no se rompe. Sin verificar por falta de Mac (`limitacion-documentada`, #144). |
| Un control nuevo dentro de una columna con scroll vuelve a quedar con el foco recortado | El espacio del anillo se reserva en el contenedor con un token derivado del propio anillo (`--focus-ring-space`). Si cambian el grosor o el offset, el padding cambia con ellos. Tests `lista_reserva_el_anillo_de_foco` y `lados_finales_cubren_el_anillo`; comprobación con Tab en T7.8. |
| La ventana de 1600×1000 no cabe en pantallas pequeñas o con escala alta, y la barra de título queda fuera de la pantalla | `fit_main_window` maximiza la ventana si su tamaño exterior supera el área útil del monitor (D13). La decisión, `exceeds_work_area`, tiene tests. Si la API de monitor falla, no se hace nada y la app arranca igual. |
| Se ve un parpadeo al maximizar en el arranque en pantallas pequeñas | Es aceptable: solo ocurre cuando la ventana no cabe. Arrancar con `visible: false` y mostrarla tras el ajuste añade el riesgo de una ventana que no aparece; se descarta para mantener el cambio mínimo. |
| `minHeight: 600` sigue por encima del área útil en 1366×768 al 125 % (≈ 582 lógicos) | Windows respeta el mínimo y la ventana maximizada sobresale unos 18 px por abajo, con la barra de título visible. Se acepta; bajar el mínimo dejaría la vista lista + detalle demasiado baja. |
| `minWidth`/`minHeight` o `center` se ignoran en macOS | Son claves de la configuración común de Tauri 2. Sin verificar por falta de Mac (`limitacion-documentada`, #144). |
| `container-type: inline-size` en `main` afecta a las demás secciones | Solo impide que el ancho de `main` dependa de su contenido. `main` ya es `flex: 1` con `min-width: 0`. Se comprueba en T7.5. |

## Preguntas abiertas

- Ninguna. Las cuatro preguntas se resolvieron al aprobar el plan (ver D11).
