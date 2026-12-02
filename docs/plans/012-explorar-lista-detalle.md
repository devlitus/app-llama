# 012 — Explorar con lista y panel de detalle

- **Tipo:** feature
- **Estado:** aprobado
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
  - [ ] T4.1 Props `{ item, selected?: boolean, onSelect?: (repoId) => void }`. `<button type="button" class="result-row" aria-label={searchRowLabel(item)} aria-current={selected ? "true" : undefined}>`.
  - [ ] T4.2 Contenido: `.fit-dot.fit-<tone>` (`aria-hidden="true"`, `title={fitHintTitle(hint)}`) solo si `fitTone(hint?.fit ?? null) !== null`; `strong` con `splitRepoId(id).name` y elipsis CSS; subtítulo `resultSubtitle`, si no está vacío; a la derecha, `formatCount(downloads)` y `formatCount(likes)` con iconos SVG `aria-hidden`; `.badge` "Restringido" si `gated !== "Open"`.
  - [ ] T4.3 CSS de la fila en `explore.css` (solo `var(--…)`): `min-height: 44px`, hover, `[aria-current="true"]` con borde o fondo de acento, `text-overflow: ellipsis`.
  - [ ] T4.4 `Explore.svelte` pasa `onSelect` (por ahora abre el detalle como antes) e importa `explore.css`.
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
  - [ ] T5.1 Estructura: `.explore` (flex, `flex-wrap: wrap`) con dos columnas. `.explore-list` (`flex: 1 1 18rem`) contiene: cabecera (`h1` + `label` "Ordenar" con `select aria-label="Ordenar por"`), campo de búsqueda con el botón de lupa (D4), un alert con "Reintentar", el estado inicial, "Sin resultados", "Buscando…" (si `loading` y no hay elementos), `<ul aria-label="Resultados">`, la leyenda (`<p class="fit-legend">` con `fitLabel` de cada valor) y "Cargar más". `section.explore-detail` (`aria-label="Detalle del modelo"`, `flex: 2 1 24rem`) contiene: el estado vacío o, dentro de `{#key selectedRepoId}`, `ModelDetail` y encima el `role=alert` de `downloadError`.
  - [ ] T5.2 Selección según D2: se elimina `closeDetail` y el botón "Volver", y `select(repoId)` limpia `downloadError`.
  - [ ] T5.3 CSS: cabecera, campo con lupa (≥ 44 px), columnas con scroll independiente en modo ancho, apilado al envolver, leyenda y botón "Cargar más" secundario.
  - [ ] T5.4 Reescribir `explorar_open_detail_and_back` como `explorar_seleccion_muestra_detalle` y acotar las consultas de `listitem` a `within(getByRole("list", { name: "Resultados" }))`.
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
  - [ ] T6.1 Cabecera: `p.detail-author` con `splitRepoId(id).author` (si no es nulo), `h2` con `name`, `<ul class="tags" aria-label="Etiquetas">` con `detailTags(info)`. Se conservan el aviso de modelo restringido y "Ninguna cuantización cabe…".
  - [ ] T6.2 `<section class="machine" aria-label="Tu equipo">` con `h3` "Tu equipo", `budgetLegend(budget)` y "RAM o VRAM aprox. con contexto de N tokens".
  - [ ] T6.3 `VariantRow` recibe `budget`. Columnas según D5. Cuantización en `span.quant` (`--font-mono`). En la columna de encaje: `fitLabel` con clase `fit-text-<tone>`, `estimateLabel` y, si `fit !== null` y `memoryUsage(...) !== null`, `<meter class="memory-bar fit-<tone>" min="0" max="100" value={percent} aria-label={label}>`. El botón Descargar lleva la clase `button-primary` si `recommended` y `button-secondary` si no.
  - [ ] T6.4 CSS del `<meter>`: `appearance: none` y pseudo-elementos `::-webkit-meter-bar`, `::-webkit-meter-optimum-value`, `::-webkit-meter-suboptimum-value` y `::-webkit-meter-even-less-good-value` con el color del tono (WebView2 y WKWebView son WebKit/Blink). Además, tabla, etiquetas y recuadro "Tu equipo".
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

### T7 — Verificación manual con CSP activa
- **Ficheros/módulos:** `docs/plans/012-explorar-lista-detalle.md` (solo se anotan los resultados).
- **Depende de:** T1–T6
- **Cubre:** CA11, CA12, CA13
- **Subtareas:**
  - [ ] T7.1 `npm --prefix ui run tauri build -- --debug --no-bundle` y abrir el ejecutable. Buscar "qwen", seleccionar dos filas y pulsar Cargar más: 0 avisos de CSP en la consola del webview.
  - [ ] T7.2 Ventana a 1280 px y a 700 px de ancho: columnas lado a lado y apiladas, respectivamente, sin scroll horizontal.
  - [ ] T7.3 DevTools (estilo calculado): altura ≥ 44 px en las filas de resultados, Buscar, Descargar, Cargar más y los botones de la barra lateral.
  - [ ] T7.4 Navegación con teclado: Tab llega al campo, la lupa, el selector, las filas y los botones del panel, con el foco visible; Enter o Espacio en una fila la selecciona.
  - [ ] T7.5 Recorrer las demás secciones (Descargas, Biblioteca, Ejecutar, Chat, Ajustes) y anotar que el texto se lee sobre el fondo oscuro. Lo que no se lea bien se apunta como issue, no se rediseña aquí.
- **Tests unitarios:** no aplica (solo comprobación manual). El gate debe seguir en verde.

## Fuera de alcance

- Rediseño del resto de secciones (Descargas, Biblioteca, Ejecutar, Chat, Ajustes). Solo heredan los tokens, el fondo oscuro y la barra lateral.
- Filtro "cabe en mi equipo" en la lista.
- Pantalla de descubrimiento (alternativa C de la maqueta).
- Tema claro y selector de tema.
- Cambios en comandos Tauri, crates Rust o `ExploreState`.
- Navegación de la lista con flechas (roving tabindex): se usa Tab.
- Fuentes descargadas de la red.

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

## Preguntas abiertas

- Ninguna. Las cuatro preguntas se resolvieron al aprobar el plan (ver D11).
