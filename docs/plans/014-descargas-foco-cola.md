# 014 — Descargas: foco en la activa y cola

- **Tipo:** feature
- **Estado:** hecho
- **Rama:** feat/014-descargas-foco-cola
- **Fase del roadmap:** Fase 3 (Descargas) de [docs/MVP.md](../MVP.md), funcionalidad B. Es una mejora visual posterior al MVP: no cambia la funcionalidad del gestor de descargas.

## Objetivo

Que el usuario vea de un vistazo qué se está descargando ahora, en qué fase está (descarga, verificación o ya en la Biblioteca) y cuánto le queda, con la cola y las descargas terminadas a un lado y los errores arriba, con el mismo aspecto que la sección Explorar.

## Contexto

### Qué hay hoy (plan 006, hecho; tema del plan 012, hecho)

- `ui/src/views/Downloads.svelte`: `h1` "Descargas", un `role=alert` con el error de carga o de "Quitar", "No hay descargas" si la lista está vacía y, si no, una `<ul>` sin estilos con un `DownloadItem` por unidad, en el orden del store.
- `ui/src/lib/downloads/DownloadItem.svelte`: `article` con `h2` (nombre), `<progress aria-label="Descarga">`, "X de Y", "Verificando" y un segundo `<progress aria-label="Verificación">` si hay evento de verificación, velocidad y ETA de la fase del último evento, el motivo del fallo (`failureMessage`), el error de la orden (`role=alert`) y un botón por cada acción de `actionsFor(state)`. Contiene la lógica `bytesOnDisk`/`main`/`verifying`/`rate` y el mapa `ACTION_LABELS`/`COMMANDS`.
- `ui/src/lib/downloads/store.svelte.ts`: `DownloadsStore` (`units`, `start`, `stop`, `remove`), `applyState`, `applyProgress`, `mergeList`, `removeUnit`, `actionsFor`. **No se toca.**
- `ui/src/lib/downloads/types.ts`, `format.ts` (`formatBytes`, `formatSpeed`, `formatEta`, `failureMessage`) y `api.ts` (`downloadsPause|Resume|Cancel|Retry|Remove`). **No se tocan.**
- El gestor (plan 006, Diseño §8) procesa la cola en FIFO con **una unidad activa** a la vez (`Downloading` o `Verifying`). Una unidad dividida puede estar en `Downloading` con el último evento en fase `Verify` (test `item_verificando_no_retrocede`).
- `App.svelte` ya pasa `onNavigate(id)` a todas las vistas; `Downloads.svelte` hoy lo ignora. `navigation.ts` define la sección `library` ("Biblioteca").
- Sistema de diseño de Explorar (plan 012): tokens en `:root` de `ui/src/app.css` (colores, `--radius-*`, `--space-1…8`, `--focus-ring-*`, `--font-*`), clases base `button-primary`/`button-secondary` y foco global en `app.css`; estilos de sección en `ui/src/lib/hf/explore.css` importado desde la vista, sin bloques `<style>`. `explore.css` define también dos clases que no son de Explorar: `.empty-state` y `.error-text`. Los paneles de Explorar son `--color-surface` + borde `--color-border` + `--radius-lg`; las barras de memoria son `<meter>` con `appearance: none` y pseudo-elementos `-webkit-` (CSP).
- Tests existentes afectados: `ui/src/lib/downloads/DownloadItem.test.ts` (11 tests), `ui/src/views/Downloads.test.ts` (2), `ui/src/theme.test.ts`. `store.test.ts`, `format.test.ts`, `api.test.ts`, `Explore.test.ts`, `ModelCard.test.ts`, `ModelDetail.test.ts` y `App.test.ts` no cambian.

### Maqueta

Variante C "Foco en la activa + cola" (`Foco.dc.html`, fuera del repo; solo referencia visual: sus hex se traducen a tokens y sus `style=` a clases). Resumen en D1.

### Restricciones heredadas (memoria larga)

- **csp-estricta:** CSP `style-src 'self'`. Nada de atributos `style=`: la barra de la maqueta (un `div` con `width: 66%`) se hace con `<progress>` y pseudo-elementos `::-webkit-progress-*`. Tests `*_sin_style` en cada componente nuevo.
- **aserto-por-identidad / aserto-debil:** asertos exactos (texto exacto, valor de atributo, número de llamadas IPC, lista de ids), nunca `toBeDefined()` ni `toBeTruthy()` sobre un elemento.
- **condicion-sin-test / reserva-sin-test:** cada rama de las funciones del view-model tiene su test, y los fallos asíncronos de una orden se prueban (incluido el fallo parcial de "Limpiar").
- **fuera-de-alcance-respetado:** sin cambios en Rust, en el store ni en la API.

### Decisiones técnicas

- **D1 — Disposición (variante C).** De arriba abajo, dentro de `div.downloads`:
  1. `h1` "Descargas".
  2. Error global de carga o de "Quitar"/"Limpiar": `p.error-text role=alert` (como hoy).
  3. Si `store.units` está vacío: `p.empty-state` "No hay descargas" y nada más.
  4. Avisos de error: `section aria-label="Descargas con error"` con un `FailureNotice` por unidad `{ Failed }` (solo si hay alguna).
  5. Fila `div.downloads-layout`: a la izquierda `section.downloads-focus aria-label="Descarga en curso"`; a la derecha `div.downloads-aside` con `section aria-labelledby` → `h2` "A continuación · N" y `section aria-labelledby` → `h2` "Terminadas".
- **D2 — Partición pura.** `partitionUnits(units)` en `ui/src/lib/downloads/view-model.ts` devuelve `{ failed, focus, upcoming, finished }`:
  - `failed`: unidades con estado `{ Failed }`, en el orden del store.
  - `focus`: la primera `Downloading`; si no hay, la primera `Verifying`; si no, `null`.
  - `upcoming`: el resto de no terminales (`Downloading`, `Verifying`, `Queued`, `Paused`) sin la de foco, ordenadas por rango estable: en ejecución (`Downloading`, `Verifying`) → `Queued` (FIFO, es lo que empezará después) → `Paused`. Dentro de cada rango, el orden del store.
  - `finished`: `Completed` y `Cancelled`, en el orden del store.
  - Toda unidad aparece en exactamente un grupo (test de partición total).
- **D3 — Panel de foco (`FocusedDownload.svelte`, sustituye a `DownloadItem.svelte`).**
  - Antetítulo `focusEyebrow(unit)`: "Verificando ahora" si `isVerifying(unit)`, si no "Descargando ahora". `h2` con `display_name`. Subtítulo monoespaciado `focusSubtitle(unit)`.
  - Porcentaje grande `"<n> %"` con `progressPercent(main.value, main.max)` y "X de Y" (`formatBytes(value) de formatBytes(max)`, el formato actual) en `--font-mono`. `main = mainProgress(unit)` (la lógica actual de `DownloadItem`: evento de descarga o bytes en disco del snapshot).
  - Barra gruesa `<progress class="progress-bar progress-thick" aria-label="Descarga">` con `main`. **Siempre refleja la descarga y no retrocede al verificar** (conserva la intención de `item_verificando_no_retrocede`).
  - Indicador de fases `<ol class="phases" aria-label="Fases">` con los 3 pasos de `phaseSteps(unit)`. El paso en curso lleva `aria-current="step"`; la clase `phase-<id>` (`download`, `verify`, `library`) y `phase-<status>` (`done`, `current`, `pending`) dan el color: en curso, acento; la verificación en curso, `--color-success`. Si hay evento de verificación, dentro del paso 2 hay un `<progress class="progress-bar progress-thin tone-success" aria-label="Verificación">`.
  - Un botón por acción de `actionsFor(unit.state)` (Pausar/Cancelar o Cancelar), `button-secondary`, y el error de la orden en `p.error-text role=alert`.
  - `Downloads.svelte` lo monta dentro de `{#key focus.id}`: al cambiar la unidad en foco, el error de una orden anterior desaparece.
  - Sin foco: el panel muestra `p.empty-state` "Ninguna descarga en curso".
- **D4 — Fases.** `phaseSteps(unit): PhaseStep[]`, con `PhaseStep = { id: "download" | "verify" | "library"; label: string; status: "done" | "current" | "pending"; detail: string }`:
  - Sin verificar (`!isVerifying`): `1 · Descarga` en curso con `rateDetail(progress.download)` o "En curso" si no hay evento; `2 · Verificación SHA256` y `3 · En Biblioteca` pendientes ("Pendiente").
  - Verificando (`state === "Verifying"` o último evento en fase `Verify`): `1 · Descarga` hecha ("Completada"); `2 · Verificación SHA256` en curso con `"<pct> % · " + rateDetail(verify)` si hay evento de verificación o "En curso" si no; `3 · En Biblioteca` pendiente.
  - `rateDetail({ bytes_per_sec, eta_secs })` = `formatSpeed(bps)` y, si `eta_secs !== null`, `" · quedan " + formatEta(eta)`.
  - El paso 3 nunca está en curso en el foco: una unidad `Completed` va a "Terminadas".
- **D5 — Porcentaje.** `progressPercent(value, max)`: si `max <= 0`, `0`; si no, `Math.min(100, Math.floor(value * 100 / max))`. Se trunca para no mostrar "100 %" antes de terminar.
- **D6 — Subtítulo.** `focusSubtitle(unit)`: sin ficheros, `repo_id`; con uno, `repo_id · relative_path`; con N > 1, `repo_id · <relative_path del primero> · N partes`.
- **D7 — Cola ("A continuación", `QueueItem.svelte`).** `li` compacto: nombre en `strong`, barra fina opcional (`queueProgress`), estado coloreado (`queueStatus`) y **un botón de icono por cada acción de `actionsFor`** (`button.icon-button`, SVG de trazo `aria-hidden="true"`, `aria-label = actionAriaLabel(action, display_name)`, p. ej. "Cancelar modelo-Q4_K_M"). Error de la orden en `p.error-text role=alert` bajo la fila.
  - `queueStatus(unit) → { text, tone }`:
    | Estado | Texto | Tono |
    |---|---|---|
    | verificando con evento | `Verificando · <pct> %` | `success` |
    | verificando sin evento | `Verificando` | `success` |
    | `Downloading` (no en foco) | `Descargando · <pct> %` de `mainProgress` | `accent` |
    | `Paused` | `En pausa · <X> de <Y>` de `mainProgress` | `warning` |
    | `Queued` | `En cola · <formatBytes(total_bytes)>` | `muted` |
  - `queueProgress(unit) → { value, max, label, tone } | null`: verificando con evento → barra de verificación (`"Verificación"`, `success`); verificando sin evento → `null`; `Downloading` → `mainProgress` (`"Descarga"`, `accent`); `Paused` → `mainProgress` (`"Descarga"`, `muted`); `Queued` → `null`.
  - Cabecera `upcomingHeading(n)` = `"A continuación · <n>"`. Con `n = 0`, `p.empty-state` "Nada en cola".
- **D8 — Terminadas.** Lista compacta: icono (check `--color-success` para `Completed`, aspa `--color-text-muted` para `Cancelled`, ambos `aria-hidden`), nombre en `strong`, `finishedDetail(unit)` (`Completed` → `"<formatBytes(total_bytes)> · completada"`; `Cancelled` → `"Cancelada"`; no se dice "verificado" porque el SHA256 solo se comprueba si HF lo publica) y, solo en `Completed`, un `button.link-button` "Abrir" con `aria-label="Abrir <display_name> en la Biblioteca"` que llama a `onNavigate("library")`. Cabecera con `h2` "Terminadas" y `button.button-secondary` "Limpiar" (solo si hay terminadas). Sin terminadas: `p.empty-state` "Aún no hay descargas terminadas". No hay "Quitar" por fila (decisión tomada 4).
- **D9 — Limpiar.** `Downloads.svelte` llama a `store.remove(id)` **en secuencia** para cada id de `finished` capturado al pulsar. Si una falla, sigue con las demás y, al final, muestra en el error global el mensaje del **primer** fallo; las que fallaron siguen en la lista. Mientras dura, "Limpiar" está `disabled` (no se duplican peticiones). No pide confirmación: solo quita entradas de la lista; los ficheros de las `Completed` siguen en disco (plan 006, `quitar_completada_conserva_final`).
- **D10 — Avisos de error (`FailureNotice.svelte`).** `div.download-alert role="alert"` con icono SVG `aria-hidden`, `strong` con `display_name`, el texto `failureMessage(state.Failed)` en `--color-danger` y los botones "Reintentar" (`button-primary`, `downloads_retry`) y "Quitar" (`button-secondary`, delega en `onRemove(id)`). Error de la orden en `p.error-text` dentro del aviso.
- **D11 — Acciones compartidas.** `ui/src/lib/downloads/unit-actions.ts` sustituye el mapa de `DownloadItem`: `ACTION_LABELS: Record<UnitAction, string>` (Pausar, Reanudar, Cancelar, Reintentar, Quitar), `actionAriaLabel(action, name)` = `"<label> <name>"` y `runUnitCommand(action, id): Promise<string | null>` que invoca el comando de `api.ts` y devuelve `null` si va bien o `errorMessage(error)` si falla. `"remove"` no pasa por aquí: va por `onRemove`/`store.remove` (como hoy).
- **D12 — CSS: base compartida y CSS por sección.**
  - **Se extrae a `app.css`** lo que no es de Explorar y ahora usan las dos secciones: `.empty-state` y `.error-text` (se quitan de `explore.css`, mismo cuerpo). Se añaden a `app.css` dos clases base reutilizables: `.icon-button` (44×44 px, fondo transparente, `--color-text-muted`, hover con `--color-border` de fondo y `--color-text`, radio `--radius-sm`) y `.link-button` (sin fondo ni borde, `--color-accent`, `min-height: 44px`, subrayado al pasar el ratón). Son genéricas y no cambian Explorar.
  - **No se extrae** el resto de `explore.css`: sus reglas son específicas (`.result-row`, tabla de variantes, `<meter>`), y moverlas obligaría a reescribir los tests de `theme.test.ts` que las leen con `ruleBody(explore.rest, …)` sin aportar nada a Descargas.
  - Estilos de la sección en `ui/src/lib/downloads/downloads.css` (nuevo), importado desde `Downloads.svelte`, solo con `var(--…)`, `transparent` y `color-mix` de tokens. Sin bloques `<style>`.
  - Los paneles siguen el patrón de `.explore-detail`: `--color-surface`, borde `--color-border` (el de foco `--color-border-strong`), `--radius-lg` y padding con la escala `--space-*`.
  - Barras: `.progress-bar` con `appearance: none`, `border: 0`, `::-webkit-progress-bar` (`--color-border`, `--radius-sm`) y `::-webkit-progress-value` (`--color-accent`); `.progress-thick` 12 px y `.progress-thin` 4 px; `.tone-success`, `.tone-muted` (`--color-text-muted`) y `.tone-accent` cambian el color del valor.
  - Textos de estado: `.status-success` (`--color-success-text`), `.status-warning` (`--color-warning-text`), `.status-accent` (`--color-accent`) y `.status-muted` (`--color-text-muted`).
  - Aviso de error: fondo `color-mix(in srgb, var(--color-danger) 10%, var(--color-surface))` y borde `color-mix(in srgb, var(--color-danger) 35%, var(--color-border))`.
- **D13 — Tokens nuevos.** En `:root` de `app.css`: `--color-success-text: #7FE0A8` y `--color-warning-text: #F2C98A` (los mismos valores que los textos de encaje, ya con contraste ≥ 4.5 sobre la superficie). Separan el significado "estado" del de "encaje" sin reutilizar tokens con otro nombre. `EXPECTED_TOKENS` de `theme.test.ts` se amplía con ellos.
- **D14 — Diseño fluido.** Igual que Explorar (D12 del plan 012), sin envoltorio implícito: `.downloads-layout` con `display: flex`, `flex-wrap: nowrap`, `align-items: flex-start` y `gap: var(--space-6)`; `.downloads-focus` `flex: 2 1 26rem`; `.downloads-aside` `flex: 1 1 18rem`, en columna con `gap: var(--space-5)`. Apilado con `@container content (max-width: 45.5rem)` (26 + 18 + 1,5 rem): `.downloads-layout` pasa a `flex-direction: column` y `align-items: stretch`, y las columnas a `flex: 0 0 auto`. Con la barra lateral (14 rem) y el padding de `main` (2 × 1,5 rem), equivale a una ventana de unos 1000 px, por debajo del `minWidth` de 1024: con la ventana por defecto nunca se apila. **Las columnas no tienen scroll propio**: hace scroll `main` (su padding de 24 px deja ver el anillo de foco entero), así que no hace falta reservar `--focus-ring-space`.
- **D15 — Navegación "Abrir".** `Downloads.svelte` acepta `onNavigate?: (id: SectionId) => void` (como `Explore.svelte`). "Abrir" lleva a la sección Biblioteca **sin seleccionar el modelo**: la navegación actual no admite parámetros y añadirlos cambia `App.svelte` y `Library.svelte` (fuera de alcance).
- **D16 — Botones de icono a 44 px.** La maqueta usa 36 px; se usan 44 px para mantener el objetivo táctil de CA12 del plan 012.

## Criterios de aceptación

- **CA1 — Partición.** Dadas unidades en todos los estados, cuando se calcula `partitionUnits`, entonces cada unidad está en exactamente un grupo; `failed` contiene las `{ Failed }`, `finished` las `Completed` y `Cancelled` (orden del store), `focus` es la primera `Downloading` o, si no hay, la primera `Verifying`, y `upcoming` tiene el resto con el orden de D2.
- **CA2 — Panel de foco.** Dada una unidad `Downloading` "modelo-Q4_K_M" de 4 831 838 208 B con evento de descarga de 1 288 490 189 B a 12 897 485 B/s y ETA 200 s, cuando se renderiza Descargas, entonces la región "Descarga en curso" muestra "Descargando ahora", el `h2` "modelo-Q4_K_M", "26 %", "1,2 GiB de 4,5 GiB", una barra `aria-label="Descarga"` con `value` 1 288 490 189 y `max` 4 831 838 208, y los botones "Pausar" y "Cancelar".
- **CA3 — Fases.** En el caso de CA2, la lista "Fases" tiene 3 elementos con los textos "1 · Descarga", "2 · Verificación SHA256" y "3 · En Biblioteca"; solo el primero tiene `aria-current="step"` y su detalle es "12,3 MiB/s · quedan 3 min 20 s"; los otros dos dicen "Pendiente". Con el último evento en fase `Verify` (0 de 4 831 838 208 B a 1 610 612 736 B/s, ETA 3 s), el paso 1 dice "Completada", el paso 2 tiene `aria-current="step"`, la clase `phase-verify` y el detalle "0 % · 1,5 GiB/s · quedan 3 s", la barra "Descarga" sigue en 4 831 838 208 y hay una barra "Verificación" con `value` 0.
- **CA4 — Sin foco.** Dadas solo unidades `Paused` y `Queued`, la región "Descarga en curso" muestra "Ninguna descarga en curso" y ninguna barra.
- **CA5 — Cola.** Dadas una `Verifying` con evento de verificación al 58 %, una `Paused` con 1 GiB verificado de 4,5 GiB y una `Queued` de 4,5 GiB, además de una `Downloading` en foco, la región "A continuación · 3" lista, en este orden, la verificando ("Verificando · 58 %", clase `status-success`), la en cola ("En cola · 4,5 GiB", `status-muted`) y la en pausa ("En pausa · 1,0 GiB de 4,5 GiB", `status-warning`). Los botones de icono tienen nombres accesibles exactos ("Cancelar <nombre>", "Pausar <nombre>", "Reanudar <nombre>") y al pulsar "Reanudar <nombre>" se invoca `downloads_resume` con `{ id }` una vez. Sin unidades pendientes, el título es "A continuación · 0" y aparece "Nada en cola".
- **CA6 — Avisos de error.** Dada una unidad `{ Failed: "Network" }` "modelo-3", en la región "Descargas con error" hay un `role=alert` que contiene "modelo-3" y "Error de red. Comprueba la conexión y vuelve a intentarlo.", y los botones "Reintentar" (clase `button-primary`) y "Quitar" (`button-secondary`), en ese orden. "Reintentar" invoca `downloads_retry` con `{ id: 3 }`; "Quitar" invoca `downloads_remove` con `{ id: 3 }` y el aviso desaparece. Sin unidades fallidas no existe la región.
- **CA7 — Terminadas.** Dadas una `Completed` "modelo-4" de 4,5 GiB y una `Cancelled` "modelo-5", la región "Terminadas" muestra "4,5 GiB · completada" y "Cancelada"; solo "modelo-4" tiene el botón "Abrir modelo-4 en la Biblioteca", y al pulsarlo se llama a `onNavigate` con `"library"` una vez.
- **CA8 — Limpiar.** Con las terminadas de CA7 y una `Paused`, al pulsar "Limpiar" se invoca `downloads_remove` con `{ id: 4 }` y después con `{ id: 5 }` (2 llamadas), ambas desaparecen y la `Paused` sigue. Si la de `id` 4 falla con "Descarga desconocida", se intenta igualmente la 5, "modelo-4" sigue en la lista y el error global (`role=alert`) muestra "Descarga desconocida". Con dos clics seguidos mientras la primera petición está pendiente, solo hay 2 llamadas en total. Sin terminadas no hay botón "Limpiar".
- **CA9 — Estados globales.** Con `downloads_list` vacío se muestra "No hay descargas" y no se renderizan las regiones de foco, cola ni terminadas. Si `downloads_list` falla, el mensaje aparece en un `role=alert` (comportamiento actual).
- **CA10 — Eventos en vivo.** Con la vista montada, un evento `downloads://state` que pasa la unidad en foco de `Downloading` a `Paused` la mueve a "A continuación" y el panel muestra "Ninguna descarga en curso"; un evento de una unidad nueva `Queued` la añade a la cola sin avisos `each_key_duplicate` (comportamiento actual de `vista_lista_inicial_y_eventos`).
- **CA11 — Tokens, contraste y CSS.** `theme.test.ts` comprueba: los tokens nuevos de D13 con su valor; contraste ≥ 4.5 de `success-text`, `warning-text`, `accent` y `text-muted` sobre `surface`; contraste ≥ 4.5 de `danger` y `text` sobre el fondo del aviso (D12, mezcla calculada en sRGB); que `downloads.css` no tiene hex ni declara `outline` ni `overflow`; que `.empty-state` y `.error-text` están en `app.css` y no en `explore.css`; y que el `max-width` del `@container` de `downloads.css` es igual a la suma de los `flex-basis` de las dos columnas más el gap (45,5 rem). Los tests existentes de `theme.test.ts` siguen en verde.
- **CA12 — CSP.** Ningún elemento renderizado por `Downloads`, `FocusedDownload`, `QueueItem` ni `FailureNotice` tiene atributo `style` (tests). En `tauri build --debug --no-bundle` no hay avisos de CSP en la consola al descargar, pausar, reanudar y limpiar (T10).
- **CA13 — Responsive y foco (manual, T10).** A 1600 px y a 1024 px de ancho, foco y lateral están en fila; a 850 px, apilados, sin scroll horizontal. Los botones de icono, "Abrir", "Limpiar", "Reintentar", "Pausar" y "Cancelar" miden ≥ 44 px de alto (DevTools). Con Tab, el anillo de foco se ve entero en todos ellos. Las barras gruesa y fina se ven con el color de su tono en WebView2.

## Tareas

### T1 — Base compartida, tokens de estado y CSS de Descargas vacío
- **Ficheros/módulos:** `ui/src/app.css`, `ui/src/lib/hf/explore.css` (solo se quitan `.empty-state` y `.error-text`), `ui/src/lib/downloads/downloads.css` (nuevo, vacío), `ui/src/theme.test.ts`.
- **Depende de:** —
- **Cubre:** CA11 (tokens, base compartida, sin hex)
- **Subtareas:**
  - [x] T1.1 Tests en rojo en `theme.test.ts`: importar `./lib/downloads/downloads.css?raw`; ampliar `EXPECTED_TOKENS`; tests nuevos de la tabla.
  - [x] T1.2 `:root`: `--color-success-text: #7FE0A8;` y `--color-warning-text: #F2C98A;` (D13).
  - [x] T1.3 Mover `.empty-state` y `.error-text` de `explore.css` a `app.css`, con el mismo cuerpo.
  - [x] T1.4 Clases base `.icon-button` y `.link-button` en `app.css` (D12), solo con `var(--…)`.
- **Tests unitarios** (`theme.test.ts`; CSS con `?raw`, sin red, reloj ni aleatoriedad):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `tokens_definidos_con_su_valor` (ampliado) | `app.css?raw` | el mapa de tokens hex es exactamente `EXPECTED_TOKENS` más `color-success-text: #7FE0A8` y `color-warning-text: #F2C98A` |
  | `contraste_textos_de_estado` | `success-text`, `warning-text`, `accent`, `text-muted` sobre `surface` | los 4 ≥ 4.5 |
  | `sin_hex_fuera_de_root` (ampliado) | `app.css` sin `:root`, `explore.css` y `downloads.css` | ninguna coincidencia de `/#[0-9a-fA-F]{3,8}\b/` |
  | `base_compartida_en_app_css` | `ruleBody(appTopLevel, …)` y `ruleBody(explore.rest, …)` | `.empty-state` contiene `color: var(--color-text-muted)` y `.error-text` contiene `color: var(--color-danger)` en `app.css`; en `explore.css` las dos reglas devuelven `""` |
  | `icon_button_tactil` | `ruleBody(appTopLevel, ".icon-button")` | contiene `width: 44px`, `height: 44px` y `var(--radius-sm)`; no contiene `#` |
  | `link_button_tactil` | `ruleBody(appTopLevel, ".link-button")` | contiene `min-height: 44px` y `color: var(--color-accent)` |
  | Existentes (resto de `theme.test.ts`, `Explore.test.ts`, `ModelCard.test.ts`, `ModelDetail.test.ts`) | sin cambios | siguen en verde |

### T2 — View-model: partición de unidades
- **Ficheros/módulos:** `ui/src/lib/downloads/view-model.ts` (nuevo), `ui/src/lib/downloads/view-model.test.ts` (nuevo).
- **Depende de:** —
- **Cubre:** CA1
- **Subtareas:**
  - [x] T2.1 `isFailed(state)`, `isFinished(state)` y `isVerifying(unit)` (`state === "Verifying" || progress?.phase === "Verify"`).
  - [x] T2.2 `partitionUnits(units: readonly UnitView[]): { failed; focus: UnitView | null; upcoming; finished }` según D2, sin mutar la entrada.
- **Tests unitarios** (`view-model.test.ts`; fixtures `unit(id, state, overrides)` como en `DownloadItem.test.ts`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `particion_vacia` | `[]` | `{ failed: [], focus: null, upcoming: [], finished: [] }` |
  | `foco_es_la_primera_descargando` | ids 1 `Queued`, 2 `Downloading`, 3 `Downloading` | `focus.id === 2`; `upcoming` ids `[3, 1]` |
  | `foco_verificando_sin_descargando` | 1 `Paused`, 2 `Verifying` | `focus.id === 2`; `upcoming` ids `[1]` |
  | `descargando_tiene_prioridad_sobre_verificando` | 1 `Verifying`, 2 `Downloading` | `focus.id === 2`; `upcoming` ids `[1]` |
  | `sin_ejecucion_no_hay_foco` | 1 `Paused`, 2 `Queued` | `focus === null`; `upcoming` ids `[2, 1]` (cola antes que pausa) |
  | `orden_de_la_cola` | 1 `Paused`, 2 `Queued`, 3 `Verifying`, 4 `Queued`, 5 `Downloading` (foco) | `upcoming` ids `[3, 2, 4, 1]` |
  | `fallidas_y_terminadas_en_orden_del_store` | 1 `Completed`, 2 `{Failed:"Network"}`, 3 `Cancelled`, 4 `{Failed:{Io:{message:"x"}}}` | `failed` ids `[2, 4]`; `finished` ids `[1, 3]`; `focus null`; `upcoming []` |
  | `particion_total_sin_duplicados` | una unidad de cada uno de los 7 estados | la unión de ids de los 4 grupos ordenada es `[1..7]` y su longitud es 7 |
  | `particion_no_muta_la_entrada` | lista congelada con `Object.freeze` | no lanza; la lista original conserva su orden |
  | `is_verifying_por_estado_o_fase` | `Verifying` sin progreso; `Downloading` con `phase "Verify"`; `Downloading` con `phase "Download"` | `true`, `true`, `false` |

### T3 — View-model: textos y progreso del foco
- **Ficheros/módulos:** `ui/src/lib/downloads/view-model.ts`, `ui/src/lib/downloads/view-model.test.ts`.
- **Depende de:** T2 (mismo fichero)
- **Cubre:** CA2, CA3 (lógica)
- **Subtareas:**
  - [x] T3.1 `mainProgress(unit): { value; max }` (se mueve la lógica `bytesOnDisk`/`main` de `DownloadItem`, sin cambiarla).
  - [x] T3.2 `progressPercent(value, max)` (D5) y `rateDetail(rate)` (D4).
  - [x] T3.3 `phaseSteps(unit)` (D4), `focusEyebrow(unit)` (D3) y `focusSubtitle(unit)` (D6).
- **Tests unitarios** (`TOTAL = 4_831_838_208`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `main_progress_con_evento` | `Downloading`, evento descarga 1 288 490 189 / TOTAL | `{ value: 1288490189, max: TOTAL }` |
  | `main_progress_sin_evento_usa_snapshot` | `Paused`, ficheros 1 GiB `Verified` y 3,5 GiB `Pending` | `{ value: 1073741824, max: TOTAL }` (antes `item_sin_progreso_usa_snapshot`) |
  | `main_progress_completada_llena` | `Completed`, mitades `Verified` y `Preexisting` | `{ value: TOTAL, max: TOTAL }` (antes `item_completada_sale_llena`) |
  | `percent_trunca` | `(1288490189, TOTAL)`, `(199, 200)` | `26`, `99` |
  | `percent_limites` | `(0, 0)`, `(5, 0)`, `(0, 10)`, `(10, 10)`, `(15, 10)` | `0`, `0`, `0`, `100`, `100` |
  | `rate_detail_con_eta` | 12 897 485 B/s, ETA 200 | `"12,3 MiB/s · quedan 3 min 20 s"` |
  | `rate_detail_sin_eta` | 12 897 485 B/s, ETA `null` | `"12,3 MiB/s"` |
  | `fases_descargando` | `Downloading` con evento de CA2 | `[{id:"download",label:"1 · Descarga",status:"current",detail:"12,3 MiB/s · quedan 3 min 20 s"},{id:"verify",label:"2 · Verificación SHA256",status:"pending",detail:"Pendiente"},{id:"library",label:"3 · En Biblioteca",status:"pending",detail:"Pendiente"}]` |
  | `fases_descargando_sin_evento` | `Downloading` sin progreso | paso 1 `current` con `"En curso"` |
  | `fases_verificando_con_evento` | `Downloading`, fase `Verify`, verify 0 / TOTAL a 1 610 612 736 B/s, ETA 3 | paso 1 `done` "Completada"; paso 2 `current` "0 % · 1,5 GiB/s · quedan 3 s"; paso 3 `pending` |
  | `fases_verificando_sin_evento` | `Verifying` sin progreso | paso 1 `done`; paso 2 `current` "En curso" |
  | `eyebrow_por_fase` | `Downloading` fase `Download`; `Verifying` | `"Descargando ahora"`, `"Verificando ahora"` |
  | `subtitulo_un_fichero` | `repo_id "ana/m-GGUF"`, 1 fichero `m-Q4_K_M.gguf` | `"ana/m-GGUF · m-Q4_K_M.gguf"` |
  | `subtitulo_varias_partes` | 3 ficheros, el primero `m-00001-of-00003.gguf` | `"ana/m-GGUF · m-00001-of-00003.gguf · 3 partes"` |
  | `subtitulo_sin_ficheros` | `files: []` | `"ana/m-GGUF"` |

### T4 — View-model: cola y terminadas
- **Ficheros/módulos:** `ui/src/lib/downloads/view-model.ts`, `ui/src/lib/downloads/view-model.test.ts`.
- **Depende de:** T3 (mismo fichero; usa `mainProgress` y `progressPercent`)
- **Cubre:** CA5, CA7 (lógica)
- **Subtareas:**
  - [x] T4.1 `queueStatus(unit): { text; tone: "success" | "accent" | "warning" | "muted" }` y `queueProgress(unit)` (D7).
  - [x] T4.2 `upcomingHeading(n)` y `finishedDetail(unit)` (D8).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `estado_cola_verificando_con_evento` | `Verifying`, verify 580 / 1000 | `{ text: "Verificando · 58 %", tone: "success" }` |
  | `estado_cola_verificando_sin_evento` | `Verifying` sin progreso | `{ text: "Verificando", tone: "success" }` |
  | `estado_cola_descargando` | `Downloading`, descarga 250 / 1000 | `{ text: "Descargando · 25 %", tone: "accent" }` |
  | `estado_cola_en_pausa` | `Paused`, 1 GiB `Verified` de TOTAL | `{ text: "En pausa · 1,0 GiB de 4,5 GiB", tone: "warning" }` |
  | `estado_cola_en_cola` | `Queued`, `total_bytes` TOTAL | `{ text: "En cola · 4,5 GiB", tone: "muted" }` |
  | `barra_cola_verificando` | `Verifying`, verify 580 / 1000 | `{ value: 580, max: 1000, label: "Verificación", tone: "success" }` |
  | `barra_cola_sin_barra` | `Queued`; `Verifying` sin evento | `null`, `null` |
  | `barra_cola_pausa_y_descarga` | `Paused` del caso anterior; `Downloading` 250 / 1000 | `{ value: 1073741824, max: TOTAL, label: "Descarga", tone: "muted" }`; `{ value: 250, max: 1000, label: "Descarga", tone: "accent" }` |
  | `titulo_a_continuacion` | `0`, `3` | `"A continuación · 0"`, `"A continuación · 3"` |
  | `detalle_terminada` | `Completed` TOTAL; `Cancelled` | `"4,5 GiB · completada"`, `"Cancelada"` |

### T5 — Acciones compartidas
- **Ficheros/módulos:** `ui/src/lib/downloads/unit-actions.ts` (nuevo), `ui/src/lib/downloads/unit-actions.test.ts` (nuevo).
- **Depende de:** —
- **Cubre:** CA5, CA6 (lógica de órdenes)
- **Subtareas:**
  - [x] T5.1 `ACTION_LABELS` y `actionAriaLabel(action, name)` (D11).
  - [x] T5.2 `runUnitCommand(action: Exclude<UnitAction, "remove">, id): Promise<string | null>`.
- **Tests unitarios** (`mockIPC`, `clearMocks` en `afterEach`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `etiquetas_de_accion` | las 5 acciones | `Pausar`, `Reanudar`, `Cancelar`, `Reintentar`, `Quitar` |
  | `aria_label_con_nombre` | `("resume", "modelo-Q4_K_M")` | `"Reanudar modelo-Q4_K_M"` |
  | `orden_invoca_su_comando` | `pause`, `resume`, `cancel`, `retry` con `id` 1 | llamadas `[downloads_pause, downloads_resume, downloads_cancel, downloads_retry]`, cada una con `{ id: 1 }`; las 4 devuelven `null` |
  | `orden_rechazada_devuelve_mensaje` | `mockIPC` que lanza `{ code: "UnknownDownload", message: "Descarga desconocida" }` | `runUnitCommand("pause", 1)` resuelve a `"Descarga desconocida"` (no rechaza) |

### T6 — Panel de foco (`FocusedDownload`)
- **Ficheros/módulos:** `ui/src/lib/downloads/FocusedDownload.svelte` (nuevo), `ui/src/lib/downloads/FocusedDownload.test.ts` (nuevo), `ui/src/lib/downloads/downloads.css`, `ui/src/theme.test.ts`. `DownloadItem.svelte`, su test y `Downloads.svelte` **no se tocan** en esta tarea: la vista sigue funcionando igual hasta T8, que es donde se borran (así cada commit deja la app usable y el gate en verde).
- **Depende de:** T1, T3, T5
- **Cubre:** CA2, CA3, CA12 (foco)
- **Subtareas:**
  - [x] T6.1 Props `{ unit: UnitView }`. Estructura de D3 con los textos del view-model; `<progress>` gruesa y fina; `ol.phases` con `aria-current="step"` y clases `phase-<id> phase-<status>`; botones con `ACTION_LABELS` y `runUnitCommand`. "remove" no aparece porque `actionsFor` no lo da para estados no terminales.
  - [x] T6.2 CSS en `downloads.css`: `.downloads-focus` (panel), antetítulo en mayúsculas pequeñas `--color-text-muted`, porcentaje grande con `font-variant-numeric: tabular-nums`, "X de Y" y subtítulo en `--font-mono`, `.progress-bar`/`.progress-thick`/`.progress-thin`/tonos (D12), `.phases` en rejilla de 3 columnas con borde superior de 3 px (`--color-border-strong`; en curso `--color-accent`; `.phase-verify.phase-current` `--color-success`; hecho `--color-accent`).
  - [x] T6.3 Escribir los tests de foco que heredan la intención de los de `DownloadItem.test.ts` (columna "antes" de la tabla).
- **Tests unitarios** (`FocusedDownload.test.ts`, salvo indicación):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `foco_descargando` (antes `item_descargando`) | caso de CA2 | textos exactos "Descargando ahora", "modelo-Q4_K_M" (`h2`), "26 %", "1,2 GiB de 4,5 GiB"; barra "Descarga" con `value` 1288490189 y `max` TOTAL; botones `["Pausar", "Cancelar"]` |
  | `foco_fases_descargando` | caso de CA2 | `getByRole("list", { name: "Fases" })` con 3 `listitem`; solo el 1.º con `aria-current="step"`; textos "12,3 MiB/s · quedan 3 min 20 s" y dos "Pendiente" |
  | `foco_verificando_no_retrocede` (antes `item_verificando_no_retrocede`) | `Downloading`, fase `Verify` de CA3 | 2 barras; "Descarga" `value` TOTAL y texto "100 %"; "Verificación" `value` 0; "Verificando ahora"; el paso con clase `phase-verify` tiene `aria-current="step"` y el detalle "0 % · 1,5 GiB/s · quedan 3 s"; el paso 1 dice "Completada" |
  | `foco_verificando_sin_evento` (antes `item_verificando_sin_evento_verify`) | `Verifying` sin progreso | paso 2 "En curso"; ningún texto que coincida con `/\/s/`; 1 sola barra; botones `["Cancelar"]` |
  | `foco_subtitulo` | 1 fichero `modelo-Q4_K_M.gguf` | texto "ana/modelo-GGUF · modelo-Q4_K_M.gguf" |
  | `foco_pulsar_pausar` (antes `item_pulsar_pausar`) | clic en "Pausar" | llamadas IPC exactamente `[{ cmd: "downloads_pause", args: { id: 1 } }]` |
  | `foco_error_de_orden_se_muestra` (antes `item_error_de_orden_se_muestra`) | IPC que rechaza con "Descarga desconocida"; clic en "Pausar" | `findByRole("alert")` con texto "Descarga desconocida" |
  | `foco_sin_style` (antes `item_progress_sin_style`) | caso con fase `Verify` | 2 barras sin atributo `style`; `container.querySelector("[style]")` es `null` |
  | `descargas_css_sin_outline_ni_overflow` (`theme.test.ts`) | `downloads.css?raw` | sin `/\boutline(-offset)?\s*:/` ni `/\boverflow(-[xy])?\s*:/` |
  | `barras_con_pseudo_elementos` (`theme.test.ts`) | `downloads.css?raw` | `ruleBody(".progress-bar")` contiene `appearance: none`; existen reglas `.progress-bar::-webkit-progress-bar` y `.progress-bar::-webkit-progress-value` con `var(--`; `.progress-thick` contiene `height: 12px` y `.progress-thin` `height: 4px` |
  - Tests de `DownloadItem.test.ts` que salen de este componente: `item_sin_progreso_usa_snapshot` y `item_completada_sale_llena` → `main_progress_*` (T3) y `cola_en_pausa` (T7); `item_fallida_muestra_el_motivo`, `item_quitar_delega_en_on_remove` y la parte "Failed" de `item_botones_por_estado` → `FailureNotice` (T7); la parte "Paused" → `QueueItem` (T7); la parte "Completed" → `terminadas_*` (T9). Motivo: el foco solo muestra unidades en ejecución.

### T7 — Fila de cola (`QueueItem`) y aviso de error (`FailureNotice`)
- **Ficheros/módulos:** `ui/src/lib/downloads/QueueItem.svelte`, `ui/src/lib/downloads/QueueItem.test.ts`, `ui/src/lib/downloads/FailureNotice.svelte`, `ui/src/lib/downloads/FailureNotice.test.ts` (todos nuevos), `ui/src/lib/downloads/downloads.css`, `ui/src/theme.test.ts`.
- **Depende de:** T1, T4, T5
- **Cubre:** CA5, CA6, CA11 (aviso), CA12 (cola y avisos)
- **Subtareas:**
  - [x] T7.1 `QueueItem` con props `{ unit }`: `strong` nombre, `<progress class="progress-bar progress-thin tone-<tone>" aria-label={label}>` si `queueProgress` no es `null`, `span.status-<tone>` con `queueStatus(...).text`, un `button.icon-button` por acción (SVG: aspa para cancelar, pausa con dos barras, triángulo para reanudar; trazo, `aria-hidden`), error en `p.error-text role=alert`.
  - [x] T7.2 `FailureNotice` con props `{ unit, onRemove }` según D10.
  - [x] T7.3 CSS: filas de cola con separador `--color-border`, `.status-*`, `.download-alert` (D12) con flex que envuelve los botones.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `cola_verificando` (`QueueItem.test.ts`) | `Verifying`, verify 580 / 1000 | texto "Verificando · 58 %" en un elemento con clase `status-success`; barra "Verificación" con `value` 580; botones de icono `["Cancelar modelo-Q4_K_M"]` (por nombre accesible) |
  | `cola_en_pausa` (antes parte de `item_sin_progreso_usa_snapshot` y `item_botones_por_estado`) | `Paused`, 1 GiB `Verified` de TOTAL | "En pausa · 1,0 GiB de 4,5 GiB" con `status-warning`; barra "Descarga" con `value` 1073741824 y `max` TOTAL; botones `["Reanudar modelo-Q4_K_M", "Cancelar modelo-Q4_K_M"]` |
  | `cola_en_cola_sin_barra` | `Queued` | "En cola · 4,5 GiB" con `status-muted`; ninguna barra; botones `["Pausar modelo-Q4_K_M", "Cancelar modelo-Q4_K_M"]` |
  | `cola_reanudar_invoca` | clic en "Reanudar modelo-Q4_K_M" | llamadas exactamente `[{ cmd: "downloads_resume", args: { id: 1 } }]` |
  | `cola_error_de_orden` | IPC que rechaza con "Descarga desconocida" | `findByRole("alert")` con ese texto |
  | `cola_iconos_ocultos` | `Paused` | todos los `svg` tienen `aria-hidden="true"` |
  | `cola_sin_style` | `Verifying` con evento | ningún `[style]` |
  | `aviso_muestra_el_motivo` (antes `item_fallida_muestra_el_motivo`, `FailureNotice.test.ts`) | `{ Failed: "NotFound" }` | el `role=alert` contiene "modelo-Q4_K_M" y "El fichero ya no existe en Hugging Face." |
  | `aviso_botones` (antes parte de `item_botones_por_estado`) | `{ Failed: "Network" }` | botones `["Reintentar", "Quitar"]`; "Reintentar" con clase `button-primary`, "Quitar" con `button-secondary` |
  | `aviso_reintentar_invoca` | clic en "Reintentar" | llamadas exactamente `[{ cmd: "downloads_retry", args: { id: 1 } }]` |
  | `aviso_quitar_delega_en_on_remove` (antes `item_quitar_delega_en_on_remove`) | clic en "Quitar" | `onRemove` recibe `[1]`; 0 llamadas IPC |
  | `aviso_error_de_reintento` | IPC que rechaza con "Descarga desconocida" | el aviso contiene "Descarga desconocida" en un `p.error-text` |
  | `aviso_sin_style` | render | ningún `[style]` |
  | `contraste_aviso_de_error` (`theme.test.ts`) | `ruleBody(".download-alert")` de `downloads.css`; helper `mixSrgb(hexA, hexB, pctA)` que mezcla canal a canal y redondea | el fondo usa `color-mix(in srgb, var(--color-danger) N%, var(--color-surface))`; con N leído del CSS, `danger` y `text` sobre la mezcla ≥ 4.5 |

### T8 — Disposición de la vista: avisos, foco y cola
- **Ficheros/módulos:** `ui/src/views/Downloads.svelte`, `ui/src/views/Downloads.test.ts`, `ui/src/lib/downloads/downloads.css`, `ui/src/theme.test.ts`; se borran `ui/src/lib/downloads/DownloadItem.svelte` y `DownloadItem.test.ts` (sus 11 tests quedan cubiertos según la nota de T6).
- **Depende de:** T2, T6, T7
- **Cubre:** CA1, CA4, CA5, CA6, CA9, CA10, CA11 (apilado), CA12 (vista)
- **Subtareas:**
  - [x] T8.1 `Downloads.svelte` importa `downloads.css`, acepta `onNavigate` (D15, se usa en T9) y deriva `partitionUnits(store.units)`. Estructura D1 sin "Terminadas" (se añade en T9): avisos, foco dentro de `{#key focus.id}` o "Ninguna descarga en curso", y cola con `h2` `upcomingHeading` y `<ul>` de `QueueItem` o "Nada en cola".
  - [x] T8.2 CSS de D14: `.downloads`, `.downloads-layout`, `.downloads-focus`, `.downloads-aside`, paneles laterales y el `@container content (max-width: 45.5rem)`.
  - [x] T8.3 Borrar `DownloadItem.svelte` y `DownloadItem.test.ts` (grep: sin más usos).
  - [x] T8.4 Adaptar `vista_lista_inicial_y_eventos`: las dos unidades `Queued` se cuentan con `within(getByRole("region", { name: /^A continuación/ })).getAllByRole("listitem")` (antes, todos los `listitem` de la página; ahora hay más listas).
- **Tests unitarios** (`Downloads.test.ts`, `mockIPC(..., { shouldMockEvents: true })`; `theme.test.ts` donde se indica):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `vista_lista_inicial_y_eventos` (adaptado) | lista con 1 `Queued`; evento de la 2 `Queued` | `h1` "Descargas"; la región "A continuación · 2" tiene 2 `listitem`; sin `each_key_duplicate` en consola |
  | `vista_sin_descargas` (sin cambios de intención) | `[]` | "No hay descargas"; `queryByRole("region", { name: "Descarga en curso" })` es `null` |
  | `vista_reparte_por_grupos` | 1 `Downloading` (con evento de CA2), 2 `Paused`, 3 `{Failed:"Network"}` | región "Descarga en curso" con `h2` "modelo-1"; región "A continuación · 1" con "modelo-2"; región "Descargas con error" con un `alert` que contiene "modelo-3"; "modelo-3" no aparece en las otras dos regiones |
  | `vista_sin_foco` | 1 `Paused`, 2 `Queued` | "Ninguna descarga en curso" en la región de foco; ninguna `progressbar` en esa región; cola con "modelo-2" antes que "modelo-1" |
  | `vista_cola_vacia` | 1 `Downloading` | "A continuación · 0" y "Nada en cola" |
  | `vista_sin_fallidas_sin_region` | 1 `Queued` | `queryByRole("region", { name: "Descargas con error" })` es `null` |
  | `vista_foco_pasa_a_cola_por_evento` | 1 `Downloading`; evento `state` de 1 con `version: 2` y `Paused` | "Ninguna descarga en curso"; "modelo-1" dentro de "A continuación · 1" |
  | `vista_quitar_fallida` | 3 `{Failed:"Network"}`; `downloads_remove` responde `null` | clic en "Quitar" → 1 llamada `downloads_remove` con `{ id: 3 }`; la región "Descargas con error" desaparece |
  | `vista_quitar_rechazado_muestra_error` | `downloads_remove` rechaza con "Descarga desconocida" | un `alert` con "Descarga desconocida"; el aviso de "modelo-3" sigue |
  | `vista_error_de_carga` | `downloads_list` rechaza con "fallo" | `findByRole("alert")` con "fallo" |
  | `vista_sin_style` | caso de `vista_reparte_por_grupos` | ningún `[style]` |
  | `descargas_punto_de_apilado` (`theme.test.ts`) | `downloads.css?raw` y `app.css?raw` | `containerBlock(downloadsCss).maxWidthRem` = `flex-basis` de `.downloads-focus` + `flex-basis` de `.downloads-aside` + gap de `.downloads-layout` resuelto desde `:root` (16 px/rem) = `45.5` |
  | `descargas_fila_sin_envoltorio` (`theme.test.ts`) | resto de `downloads.css` sin el `@container` | `.downloads-layout` contiene `flex-wrap: nowrap` y `gap: var(--space-6)`; dentro del `@container`, `.downloads-layout` contiene `flex-direction: column` y la regla `.downloads-focus, .downloads-aside` contiene `flex: 0 0 auto` |

### T9 — Terminadas: "Abrir" y "Limpiar"
- **Ficheros/módulos:** `ui/src/views/Downloads.svelte`, `ui/src/views/Downloads.test.ts`, `ui/src/lib/downloads/downloads.css`.
- **Depende de:** T4, T8
- **Cubre:** CA7, CA8
- **Subtareas:**
  - [x] T9.1 Sección "Terminadas" de D8 (lista de terminadas o "Aún no hay descargas terminadas"); "Abrir" llama a `onNavigate?.("library")`.
  - [x] T9.2 `clearFinished()` según D9: ids capturados al pulsar, `clearing` como `$state` para `disabled`, bucle secuencial con `try/catch` por id y el primer mensaje al error global.
  - [x] T9.3 CSS de las filas de terminadas y del encabezado con "Limpiar" (≥ 44 px).
- **Tests unitarios** (`Downloads.test.ts`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `terminadas_detalle` | 4 `Completed` TOTAL, 5 `Cancelled` | en la región "Terminadas": "4,5 GiB · completada" y "Cancelada"; botones `["Abrir modelo-4 en la Biblioteca", "Limpiar"]` (no hay "Abrir" para la 5) |
  | `terminadas_abrir_navega` | `render(Downloads, { onNavigate })`; clic en "Abrir modelo-4 en la Biblioteca" | `onNavigate` llamado exactamente una vez con `"library"`; 0 llamadas a `downloads_remove` |
  | `terminadas_vacia` | 1 `Queued` | "Aún no hay descargas terminadas"; sin botón "Limpiar" |
  | `limpiar_quita_todas_las_terminadas` | 4 `Completed`, 5 `Cancelled`, 6 `Paused`; `downloads_remove` responde `null` | llamadas `downloads_remove` en orden `[{ id: 4 }, { id: 5 }]`; quedan "Aún no hay descargas terminadas" y "modelo-6" en la cola |
  | `limpiar_fallo_parcial` | `downloads_remove` rechaza para `id` 4 con "Descarga desconocida" | 2 llamadas (`4` y `5`); "modelo-4" sigue en "Terminadas"; "modelo-5" ya no; `alert` con "Descarga desconocida" |
  | `limpiar_no_duplica_peticiones` | `downloads_remove` con promesa controlada (pendiente); dos clics en "Limpiar" antes de resolver | tras resolver todo, 2 llamadas en total; "Limpiar" está `disabled` mientras la primera sigue pendiente |
  | `terminadas_sin_style` | render con terminadas | ningún `[style]` |

### T10 — Verificación manual con CSP activa
- **Ficheros/módulos:** `docs/plans/014-descargas-foco-cola.md` (solo se anotan resultados).
- **Depende de:** T1–T9
- **Cubre:** CA12, CA13 (parte manual)
- **Subtareas:**
  - [x] T10.1 `npm --prefix ui run tauri build -- --debug --no-bundle`. Encolar dos variantes pequeñas desde Explorar: la primera en el foco con las fases, la segunda en "A continuación". Pausar, reanudar, cancelar una, dejar que otra termine y pulsar "Limpiar": 0 avisos de CSP en la consola del webview.
  - [x] T10.2 Forzar un error (p. ej. desconectar la red durante una descarga): aparece el aviso arriba; "Reintentar" la devuelve a la cola.
  - [x] T10.3 A 1600 px y 1024 px, foco y lateral en fila; a 850 px, apilados sin scroll horizontal.
  - [x] T10.4 DevTools: botones de icono, "Abrir", "Limpiar", "Reintentar", "Pausar" y "Cancelar" ≥ 44 px de alto. Con Tab, anillo de foco entero en todos ellos.
  - [x] T10.5 La barra gruesa usa el acento, la de verificación el color de éxito y la de pausa el gris; el paso de verificación en curso se resalta en verde. "Abrir" lleva a Biblioteca y el modelo aparece en ella.
- **Tests unitarios:** no aplica (solo comprobación manual). El gate debe seguir en verde.
- **Resultado (2026-12-03):** verificación manual hecha por el usuario sobre `tauri build --debug --no-bundle` (bb7f8a3): T10.1–T10.5 correctos, sin incidencias.

## Fuera de alcance

- Cambios en Rust, en `DownloadsStore`, en `api.ts`, en `types.ts` o en `format.ts`.
- Seleccionar el modelo en la Biblioteca al pulsar "Abrir" (requiere parámetros de navegación en `App.svelte` y `Library.svelte`).
- Reordenar la cola, cambiar la prioridad o tener más de una descarga activa (`max_active` sigue en 1).
- Saber si una `Completed` se verificó con SHA256 o solo por tamaño (el snapshot no lo dice; haría falta un campo nuevo en el backend).
- Historial persistente de terminadas más allá de lo que ya devuelve `downloads_list`.
- Refactor de `explore.css` más allá de mover `.empty-state` y `.error-text`.
- Confirmación antes de "Limpiar".
- Tema claro.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| El aspecto de `<progress>` difiere entre WebView2 y WKWebView | `appearance: none` y `::-webkit-progress-bar`/`-value` (ambos motores los soportan). Test `barras_con_pseudo_elementos`; comprobación visual en Windows (T10.5). macOS sin verificar por falta de Mac (`limitacion-documentada`, #144). |
| Un error de orden se pierde porque la unidad cambia de grupo (p. ej. "Pausar" falla justo cuando el backend la mueve) y su componente se desmonta | Los rechazos llegan antes del cambio de estado en el caso normal (la orden falla sin transición). `{#key focus.id}` limpia el error solo cuando cambia la unidad en foco. Se documenta; tests `foco_error_de_orden_se_muestra` y `cola_error_de_orden`. |
| "Limpiar" deja la lista a medias si falla una petición | Bucle secuencial que sigue tras un fallo y muestra el primero (D9). Tests `limpiar_fallo_parcial` y `limpiar_no_duplica_peticiones`. |
| Un texto "verificado" se leería como "SHA256 comprobado" aunque HF no publique el hash de ese fichero | Se usa "completada" (decisión tomada 5). Test `detalle_terminada` con el texto exacto. |
| Los tests de la vista cuentan elementos ambiguos al haber varias listas | Consultas acotadas con `within(getByRole("region", { name }))` (T8.4). |
| El contraste del texto rojo sobre el fondo tintado del aviso no llega a 4.5 | Test `contraste_aviso_de_error` con la mezcla calculada desde el CSS real. |
| Atributos `style` accidentales (CSP) | Tests `*_sin_style` en cada componente y en la vista, y T10.1 con la CSP activa. |
| Mover `.empty-state`/`.error-text` rompe Explorar | El cuerpo no cambia y `app.css` se carga antes; tests `base_compartida_en_app_css` y los de Explorar sin cambios. |
| `@container` no disponible en WKWebView antiguo (Safari < 16) | Se queda en fila sin apilar: se degrada sin romperse (`limitacion-documentada`). |

## Decisiones tomadas

Aprobadas por el usuario el 2026-12-03 al aprobar el plan:

1. **Sin descarga en ejecución:** el panel principal muestra "Ninguna descarga en curso" y las pausadas o en cola quedan en el lateral (D2/D3).
2. **Orden de "A continuación":** en ejecución → en cola (FIFO, lo que realmente empieza después) → en pausa (D2), no el orden de la maqueta.
3. **Acciones en la cola:** un botón de icono por cada acción disponible (en cola: Pausar y Cancelar; en pausa: Reanudar y Cancelar) (D7).
4. **Terminadas:** sin "Quitar" por fila, solo "Limpiar" para todas; las canceladas aparecen como "Cancelada" sin "Abrir" (D8).
5. **Texto de las terminadas:** "completada", no "verificado" de la maqueta, porque el SHA256 solo se comprueba si HF lo publica (D8, CA7).
6. **Botones de icono de 44 px** en vez de los 36 px de la maqueta (D16).
7. **Tokens nuevos** `--color-success-text` y `--color-warning-text` (D13).
8. **"Abrir"** lleva a la Biblioteca sin seleccionar el modelo (D15).
9. **"Limpiar" sin confirmación**: solo quita entradas de la lista; los ficheros descargados siguen en disco (D9).

## Preguntas abiertas

- Ninguna. Las nueve se resolvieron al aprobar el plan (ver "Decisiones tomadas").
