# 017 — Ejecutar con la consola primero

- **Tipo:** feature
- **Estado:** hecho
- **Rama:** feat/017-ejecutar-consola
- **Fase del roadmap:** Fase 5 (Ejecución) de [docs/MVP.md](../MVP.md). Mejora visual posterior al MVP: no cambia la funcionalidad del servidor ni los comandos Tauri.

## Objetivo

Que el usuario controle el servidor desde una barra superior compacta (modelo, estado, endpoint, Iniciar/Parar) y lea el registro de llama-server en una consola a altura completa, filtrable y con desplazamiento controlable, con el perfil del modelo a mano en un panel lateral.

## Contexto

### Qué hay hoy (plan 008, hecho)

- `ui/src/views/Run.svelte` apila sin layout: `h1` (`sectionLabel("run")`), selector "Modelo", `ProfileForm` (+ aviso de reinicio), sección "Servidor" con la insignia `.badge badge-{tone}` e Iniciar/Parar, aviso de runtime ausente con "Ir a Ajustes", banda `role="alert"` del estado Error (con "Usar puerto N"), error genérico `p role="alert"`, `EndpointBox` (solo con puerto) y `LogConsole`.
- Lógica que **se conserva tal cual** en `Run.svelte`: `STATE_REFLECTED_START_ERRORS` + `isReflectedInState`, `loadProfile` con `latestProfileRequest` (la respuesta obsoleta no pisa), `selectModel`, `save` (`restartNotice = fieldErrors.length === 0 && view.canStop`), `reset`, `runCommand` con `commandBusy`, `profileBusy`, `useSuggestedPort`, `canStart`/`canStop`/`runtimeReady`/`runtimeMissing`, `onMount` (store, runtime, biblioteca filtrada a `Ready`) y su limpieza `server.stop()`.
- `ui/src/lib/server/LogConsole.svelte`: toolbar con contador de descartadas y "Limpiar vista"; `div.log-console role="log"` con auto-scroll **no reactivo** (`following` se calcula en `onscroll` con tolerancia de 4 px).
- `ui/src/lib/server/EndpointBox.svelte`: `section aria-label="Dirección del servidor"`, label "Endpoint", `input readonly`, "Copiar", "Copiado" / `role="alert"` "No se pudo copiar".
- `ui/src/lib/server/ProfileForm.svelte` + `Field.svelte`: nueve campos con modos auto/todas/número (GPU) y auto/número (hilos), errores por campo vía `aria-describedby`; botones "Guardar" (submit) y "Restablecer".
- `ui/src/lib/server/view-model.ts`: `statusView`, `endpointUrl`, `droppedLabel`, `CHAT_TEMPLATES`, `mergeLogs`, `appendLog`. `store.svelte.ts`: `ServerStore` (`state`, `lines`, `dropped`, `start`, `stop`, `clearView`). **`api.ts`, `types.ts` y `store.svelte.ts` no se tocan.**
- CSS de Ejecutar hoy en `ui/src/app.css`: `.field`, `.field label`, `.field-error`, `.badge*`, `.log-console` (`max-height: 20rem`), `.log-line`, `.log-line.stderr`. Solo los usa Ejecutar (`grep`), salvo `.badge` base, que usan también Chat (`MessageBubble`) y HF (`ModelCard`, `ModelDetail`, `VariantRow`), y `.error-message`, que usa también `MessageBubble` (Chat): ambos **se quedan** en `app.css`; de Ejecutar salen solo las variantes `.badge-success`, `.badge-busy` y `.badge-error`.
- Sidebar: `App.svelte` pinta `nav aria-label="Secciones"` con `SECTIONS` de `lib/navigation.ts` y estilos `nav`, `nav button`, `.shell`, `main` de `app.css`. **El usuario exige que no cambie.**
- Patrón de las otras vistas rediseñadas (planes 012, 014, 015): CSS por sección importado desde la vista (`import "../lib/<sección>/<sección>.css"`), sin `<style>`; `main:has(> .<vista>) { overflow: hidden }` con scroll propio en columnas; apilado con `@container content (max-width: …rem)`; tests de CSS en `ui/src/theme.test.ts` con `ruleBody`, `containerBlock`, `declaredPx`, `flexBasisRem`, `mixSrgb`.

### Tests existentes afectados

| Fichero | Qué pasa |
|---|---|
| `ui/src/views/Run.test.ts` (35 casos contando `it.each`) | Se adaptan los nombres que cambian ("Guardar" → "Guardar perfil", "Plantilla de chat" → "Plantilla", selector `.badge` → `role="status"`). El resto de asertos no cambia. Detalle en T3, T4 y T6. |
| `ui/src/lib/server/LogConsole.test.ts` (6) | Siguen los 6 (mismas props); se añaden los de filtro, interruptor, pie y vacío (T2). |
| `ui/src/lib/server/EndpointBox.test.ts` (2) | Siguen sin cambios; se añaden `endpoint_*` de T3. |
| `ui/src/lib/server/view-model.test.ts` | Siguen; se añaden los de T1. |
| `ui/src/lib/server/store.test.ts` | **No cambia** (el store no se toca). |
| `ui/src/theme.test.ts` | Se añaden los de `run.css` (T2, T6) y `run.css` entra en `sin_hex_fuera_de_root`. |
| `ui/src/App.test.ts`, `ui/src/lib/navigation.test.ts` | **No cambian** y siguen en verde (CA1). |

### Restricciones heredadas (memoria larga)

- **csp-estricta:** CSP `style-src 'self'`: ningún `style=`; hex solo en `:root` de `app.css`; CSS solo con `var(--…)`, `transparent` y `color-mix` de tokens. Test `*_sin_style` en cada componente nuevo y en la vista.
- **aserto-por-identidad / aserto-debil:** asertos exactos (texto exacto, lista exacta de nombres de botón, número de llamadas IPC, valor de `aria-pressed`/`checked`/clase), nunca `toBeTruthy()` sobre un elemento. Los tests de CSS comprueban que las reglas clave no se redefinen después (#177).
- **condicion-sin-test / reserva-sin-test:** cada rama nueva (cada filtro, cada estado del interruptor, cada estado vacío, cada banda) tiene su test.
- **fuera-de-alcance-respetado:** sin cambios en Rust, `api.ts`, `types.ts`, `store.svelte.ts`, `App.svelte`, `navigation.ts`.
- **refactor-equivalente:** al mover reglas CSS de `app.css` a `run.css` no se pierde ninguna regla en uso.

### Decisiones técnicas

- **D1 — Solo frontend.** Ningún comando Tauri, tipo ni store nuevo. Todo el filtrado del registro es en cliente sobre `LogLine.stream`.
- **D2 — Estructura de la vista.** Raíz `div.run` (hijo directo de `main`):
  1. `RunBar` (`header.run-bar`).
  2. `RunNotices` (bandas; no pinta nada si no hay avisos).
  3. `div.run-body`: `LogConsole` (`section.run-console`, izquierda) y `ProfilePanel` (`aside.run-profile`, derecha).
- **D3 — Barra superior (`RunBar.svelte`).** Props `{ title: string; models: readonly LibraryEntry[]; modelId: string; view: StatusView; endpoint: string | null; canStart: boolean; canStop: boolean; onSelectModel: (id: string) => void; onStart: () => void; onStop: () => void }`. Contenido en orden: `h1` con `title`; `div.run-model` con `label for="run-model"` "Modelo" y el `select` (opción vacía "Elige un modelo" + una por modelo, como hoy); píldora `span.run-status.run-status-{tone}` con `role="status"` y el texto `view.label` (punto decorativo con `::before`, sin elemento extra); `EndpointBox url={endpoint}` solo si `endpoint !== null`; `div.run-actions` (empujado a la derecha con `margin-inline-start: auto`) con "Iniciar" (`button-primary`) y "Parar" (`button-secondary`), ambos `type="button"`. `Run.svelte` pasa `endpoint = view.port === null ? null : endpointUrl(view.port)`.
- **D4 — Endpoint compacto (`EndpointBox.svelte`).** Mismos textos, mismo `aria-label` de la sección y misma lógica de copia. Cambia solo la presentación: clases `endpoint-box` (fila, sin envolver), `endpoint-label` (label en `--color-text-muted`), `endpoint-url` (`--font-mono`, `size` del input = longitud de la URL para no ocupar más de lo necesario), "Copiar" con `button-secondary`; "Copiado" en `span.endpoint-feedback`.
- **D5 — Bandas (`RunNotices.svelte`).** Props `{ runtimeMissing: boolean; failure: ServerFailure | null; suggestedPort: number | null; error: string | null; portBusy: boolean; onUsePort: (port: number) => void; onGoSettings: () => void }`. En este orden, cada una solo si aplica:
  - `div.run-alert role="alert"` con `p.error-message` = `failure.message` y, si `suggestedPort !== null`, "Usar puerto {N}" (`button-secondary`, `disabled={portBusy}`).
  - `p.run-alert role="alert"` con `error` (el genérico).
  - `p.run-notice` (sin rol de alerta, como hoy) "No hay un runtime de llama.cpp listo." + `button.link-button` "Ir a Ajustes".
  `suggestedPort` lo calcula la función pura `suggestedPortFor(failure, hasProfile)` (T1), que encapsula la condición actual `kind === "PortBusy" && suggested_port !== null && draft !== null`. Fondo de la banda de alerta: `color-mix(in srgb, var(--color-danger) 10%, var(--color-surface))`, igual que `.download-alert` (contraste ≥ 4,5 para `--color-danger` y `--color-text`, probado en T5).
- **D6 — Consola (`LogConsole.svelte`).** Props sin cambios (`lines`, `dropped`, `onClear`). Raíz `section.run-console aria-label="Consola del servidor"`:
  - `div.log-toolbar`: `div role="group" aria-label="Filtro del registro"` con dos `button` "Todo" y "Solo stderr" con `aria-pressed` ("Todo" activo al montar); interruptor `label` > `input type="checkbox" role="switch"` "Seguir al final" (activo al montar); "Limpiar vista" (`button-secondary`).
  - `div.log-console role="log"` con las líneas de `visibleLines(lines, filter)` (T1); `.log-line.stderr` en las de stderr. Si no hay líneas visibles: `p.empty-state` con `emptyLogLabel(filter)` (T1) dentro del `role="log"`.
  - `p.log-footer` con `droppedLabel(dropped)` solo si no es `null`.
  - `following` pasa a `$state` y se enlaza al interruptor. Reglas: (a) con `following` activo, cada cambio de las líneas visibles (incluido cambiar de filtro) lleva el scroll al final; (b) al activar el interruptor, el scroll va al final en ese momento; (c) el evento `scroll` recalcula `following = distancia ≤ 4 px` (como hoy): subir lo desactiva y volver al final lo reactiva; (d) desactivarlo a mano no mueve el scroll. El filtro **no** se reinicia al limpiar la vista.
- **D7 — Panel de perfil (`ProfilePanel.svelte`).** Props `{ draft: ModelProfile | null ($bindable); modelSelected: boolean; errors: readonly FieldError[]; busy: boolean; restartNotice: boolean; onSave: () => void; onReset: () => void }`. Raíz `aside.run-profile aria-labelledby="run-profile-title"`:
  - `div.run-profile-header`: `h2 id="run-profile-title"` "Perfil" y, solo si `draft !== null`, "Restablecer" (`button-secondary`, `disabled={busy}`).
  - Sin modelo (`!modelSelected`): `p.empty-state` "Elige un modelo para editar su perfil". Con modelo y `draft === null`: `p.empty-state` "Cargando perfil…".
  - Con `draft`: `ProfileForm` compacto y, si `restartNotice`, `p.run-profile-notice` "Los cambios se aplicarán al reiniciar el servidor".
  - `ProfileForm` pierde "Restablecer" y su prop `onReset`; el submit pasa a "Guardar perfil" (`button-primary`, ancho completo, al final). Etiquetas: "Contexto", "Capas en GPU", "Hilos", "Lote", "Puerto", "Flash attention", **"Plantilla"** (antes "Plantilla de chat"), "Temperatura", "Top-p". Reglas, modos, `aria-label` "Número de capas"/"Número de hilos" y errores por campo **sin cambios**.
  - `Field.svelte`: raíz `div.profile-row` (rejilla etiqueta | control; el error ocupa la fila completa debajo, clase `field-error`). Mismo contrato `ControlAttributes`.
- **D8 — CSS (`ui/src/lib/server/run.css`, nuevo, importado desde `Run.svelte`).** Las reglas `.field*`, `.badge-success`, `.badge-busy`, `.badge-error`, `.log-console`, `.log-line*` salen de `app.css` (se sustituyen por las nuevas de `run.css`); `.badge` base (Chat y HF) y `.error-message` se quedan en `app.css`. Sin hex, sin `outline`, `overflow` solo en `main:has(> .run)` (`hidden`), `.log-console` y `.run-profile` (`overflow-y: auto`) y, dentro del bloque de apilado, `.run-body` (`overflow-y: auto`) y `.run-profile` (`overflow: visible`); la consola conserva su scroll propio también apilada.
  - Altura: `.run { display: flex; flex-direction: column; gap: var(--space-4); height: 100%; min-height: 0 }`; `.run-body { display: flex; flex: 1 1 auto; flex-wrap: nowrap; gap: var(--space-6); min-height: 0 }`; `.run-console { display: flex; flex: 1 1 24rem; flex-direction: column; min-width: 0; min-height: 0 }`; `.log-console { flex: 1 1 auto; min-height: 0; overflow-y: auto; scrollbar-gutter: stable; background: var(--color-bg); font-family: var(--font-mono) }`; `.run-profile { flex: 0 0 18rem; box-sizing: border-box; min-height: 0; overflow-y: auto; padding: var(--space-4); background: var(--color-surface) }`.
  - Apilado: `@container content (max-width: 43.5rem)` (= 24 + 18 + 1,5 rem de `--space-6`): `.run-body { flex-direction: column; overflow-y: auto }`; `.run-console, .run-profile { flex: 0 0 auto }`; `.log-console { height: 20rem }` (la consola conserva una altura útil al apilarse; el panel deja de tener scroll propio con `overflow: visible`). Con la ventana mínima (1024 px, sidebar actual de 14 rem + 1 px) el contenedor mide ~46,9 rem: se ven las dos columnas.
  - Barra: `.run-bar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); padding: var(--space-3) var(--space-4); background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--radius-md) }`.
  - Píldora: `.run-status` con `border-radius: 999px`; el texto se pinta en el color del tono (no en `--color-text`) y el punto `::before` de 8 px usa `currentColor`. Tonos: `.run-status-neutral` (`--color-text-muted`), `-busy` (`--color-warning-text`), `-success` (`--color-success-text`), `-error` (`--color-danger`); fondo `color-mix(in srgb, currentColor 12%, transparent)`. El test de contraste de la píldora sobre su fondo mezclado queda pendiente en el issue #198.
  - Objetivos táctiles: `min-height: 44px` en `.run-actions button`, `.endpoint-box button`, `.log-toolbar button`, `.log-toolbar label`, `.run-profile-header button`, `.run-profile button[type="submit"]`, `.run-alert button`.
  - Stderr: `.log-line.stderr { color: var(--color-danger) }` (≥ 4,5 sobre `--color-bg`, ya probado).
- **Nota de revisión (tras T3, commit 974f170).** Redacción alineada con lo implementado y aprobado: de `app.css` salen solo las variantes `.badge-success/-busy/-error` (`.badge` base se queda por Chat y HF); la píldora pinta el texto en el color del tono y su test de contraste pasa al issue #198; el test de T3 se llama `app_css_sin_variantes_de_insignia_de_ejecutar`; en `Run.test.ts` la barra se localiza con `header.run-bar`, no con el rol `banner`.

## Criterios de aceptación

Fixtures: los de `Run.test.ts` (`MODEL_ID`, `readyEntry()`, `defaultProfile()`, `RUNTIME`, `line(seq, stream)`).

- **CA1 — Sidebar intacto.** Dada la rama terminada, cuando se ejecuta `git diff --exit-code main -- ui/src/App.svelte ui/src/lib/navigation.ts ui/src/App.test.ts ui/src/lib/navigation.test.ts`, entonces sale con código 0; y en `git diff main -- ui/src/app.css` no cambia ninguna línea de las reglas `.shell`, `nav`, `nav button`, `nav button[aria-current="page"]` ni `main` (los tests `shell_ocupa_la_ventana` y los de `App.test.ts` siguen en verde sin tocarse).
- **CA2 — Barra superior.** Dado `{ Ready: { port: 8080 } }` y un modelo elegido, cuando se renderiza Ejecutar, entonces dentro de `header.run-bar` están, en orden de documento: el `h1` "Ejecutar", el `select` con label "Modelo", el `role="status"` con texto "Listo" y clase `run-status-success`, el input "Endpoint" con valor `http://127.0.0.1:8080/v1` y los botones "Copiar", "Iniciar" (`button-primary`) y "Parar" (`button-secondary`). Con `Stopped`, `Starting`, `Stopping` y `Error`, el `status` muestra "Detenido"/"Cargando"/"Parando"/"Error" con la clase `run-status-{neutral|busy|busy|error}` y no hay input "Endpoint" ni botón "Copiar".
- **CA3 — Comportamiento del servidor conservado.** Siguen en verde, con la misma intención: Iniciar desactivado sin modelo y sin runtime; una sola llamada a `server_start`/`server_stop` con doble clic; habilitación de Iniciar/Parar en los 5 estados; errores reflejados en el estado (`PortBusy`, `BinaryNotFound`, `SpawnFailed`) sin `alert` duplicado (exactamente 1); errores previos al supervisor visibles; dejar de escuchar `server://status` y `server://log` al desmontar.
- **CA4 — Bandas.** Dado `{ Error: { kind: "PortBusy", message: "El puerto 8080 está ocupado", suggested_port: 8081 } }` y perfil cargado, cuando se pulsa "Usar puerto 8081", entonces `profile_save` recibe `defaultProfile({ port: 8081 })`, el campo "Puerto" vale 8081 y hay 0 llamadas a `server_start`. Sin perfil cargado, con `kind` distinto de `PortBusy` o con `suggested_port: null`, no hay botón "Usar puerto". La banda de error está entre `header.run-bar` y `div.run-body`. Con runtime `NotInstalled`, "Ir a Ajustes" llama a `onNavigate("settings")` exactamente 1 vez.
- **CA5 — Consola: filtro.** Dadas las líneas `[line(0, "Stdout"), line(1, "Stderr"), line(2, "Stdout")]`, cuando se pulsa "Solo stderr", entonces el `role="log"` contiene exactamente las líneas `["línea 1"]`, "Solo stderr" tiene `aria-pressed="true"` y "Todo" `aria-pressed="false"`; al pulsar "Todo", vuelven las 3 en orden. Con "Solo stderr" y sin líneas stderr, el registro muestra "No hay líneas de stderr"; sin ninguna línea, "Sin registro todavía". 0 llamadas IPC nuevas al filtrar.
- **CA6 — Consola: seguir al final.** Con el interruptor "Seguir al final" (`role="switch"`) activo al montar, al llegar una línea nueva el `scrollTop` pasa a `scrollHeight` (1000 en el fixture de medidas); tras un `scroll` a `scrollTop` 0 el interruptor queda desmarcado y una línea nueva no mueve el scroll; al marcarlo de nuevo, `scrollTop` pasa a 1000 sin esperar líneas nuevas; desmarcarlo estando al final y recibir una línea deja `scrollTop` donde estaba.
- **CA7 — Consola: limpiar y descartadas.** "Limpiar vista" vacía la vista (sin "línea 3", "línea 4" ni texto de descartadas) sin llamadas IPC y sin cambiar el filtro activo; con `dropped: 500` el pie `p.log-footer` muestra exactamente "500 líneas descartadas"; con `dropped: 0` no hay `p.log-footer`. Las líneas stderr tienen la clase `stderr` también con el filtro "Solo stderr".
- **CA8 — Panel de perfil.** Sin modelo, el `complementary` "Perfil" muestra "Elige un modelo para editar su perfil", sin "Restablecer" ni "Guardar perfil". Con modelo y perfil pendiente, "Cargando perfil…". Con perfil: los 9 controles con las etiquetas de D7 y los valores de `defaultProfile()`, "Restablecer" en la cabecera (mismo `div.run-profile-header` que el `h2` "Perfil") y "Guardar perfil" al final del formulario. Siguen en verde los tests de modos auto/todas/número, valores nulos, error por campo como descripción accesible, guardado, aviso de reinicio solo con servidor en marcha y sin errores, fallo IPC, restablecer y respuesta obsoleta que no pisa.
- **CA9 — Disposición y CSS.** `theme.test.ts` comprueba en `run.css`: sin hex, sin `outline`, `overflow` solo en los selectores de D8, `main:has(> .run) { overflow: hidden }`, punto de apilado 43,5 rem = base de consola + base de panel + gap, apilado en columna con un solo scroll, `.log-console` con `flex: 1 1 auto` y `min-height: 0` fuera del apilado, `min-height: 44px` en los botones de D8, contraste ≥ 4,5 de la banda de alerta, y que `.run-body`, `.log-console` y `.run-profile` aparecen como selector una sola vez fuera del bloque `@container` (#177). `app.css` ya no contiene `.badge-success`, `.badge-busy`, `.badge-error`, `.field`, `.log-console` ni `.log-line`, y sí `.badge` base (lo usan Chat, `MessageBubble`, y HF, `ModelCard`, `ModelDetail` y `VariantRow`) y `.error-message`.
- **CA10 — CSP y accesibilidad.** Ningún elemento renderizado por `RunBar`, `RunNotices`, `LogConsole`, `ProfilePanel`, `EndpointBox` ni `Run` tiene atributo `style` (tests). Todos los controles son `button`/`input`/`select` reales con nombre accesible; hay exactamente un `role="log"`. En `tauri build --debug --no-bundle` no hay avisos de CSP al iniciar, parar, filtrar, desactivar el seguimiento, copiar el endpoint y guardar el perfil (T7).
- **CA11 — Aspecto y responsive (manual, T7).** A 1024 px y a 1600 px la consola ocupa toda la altura disponible bajo la barra y el panel queda a la derecha; al estrechar el contenedor por debajo de 43,5 rem, el panel pasa bajo la consola con un único scroll y sin scroll horizontal; la barra envuelve sin recortar botones. Los botones de la barra, la toolbar, el panel y la banda miden ≥ 44 px de alto. El sidebar se ve igual que en `main`.

## Tareas

### T1 — Funciones puras de la consola y de la banda
- **Ficheros/módulos:** `ui/src/lib/server/view-model.ts`, `ui/src/lib/server/view-model.test.ts`.
- **Depende de:** —
- **Cubre:** CA4, CA5 (lógica)
- **Subtareas:**
  - [x] T1.1 `export type LogFilter = "all" | "stderr"`; `visibleLines(lines: readonly LogLine[], filter: LogFilter): readonly LogLine[]` (con `"all"` devuelve la misma referencia; con `"stderr"`, un array nuevo filtrado por `stream === "Stderr"`).
  - [x] T1.2 `emptyLogLabel(filter: LogFilter): string` → `"Sin registro todavía"` / `"No hay líneas de stderr"`.
  - [x] T1.3 `export type ServerFailure = Extract<ServerState, { Error: unknown }>["Error"]`; `serverFailureOf(state: ServerState): ServerFailure | null`; `suggestedPortFor(failure: ServerFailure | null, hasProfile: boolean): number | null`.
- **Tests unitarios** (`view-model.test.ts`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `visibles_todo_devuelve_la_misma_lista` | `[line(0), line(1,"Stderr")]`, `"all"` | `toBe` la misma referencia |
  | `visibles_solo_stderr_en_orden` | `[line(0), line(1,"Stderr"), line(2), line(3,"Stderr")]`, `"stderr"` | `seq` exactamente `[1, 3]` |
  | `visibles_solo_stderr_sin_coincidencias` | `[line(0), line(1)]`, `"stderr"` | `[]` |
  | `visibles_lista_vacia` | `[]` con ambos filtros | `[]` y `[]` |
  | `visibles_no_muta_la_entrada` | lista congelada con `Object.freeze`, `"stderr"` | no lanza; la entrada conserva sus 2 líneas |
  | `vacio_segun_filtro` | `"all"`, `"stderr"` | `"Sin registro todavía"`, `"No hay líneas de stderr"` |
  | `fallo_del_estado` | `"Stopped"`, `{ Ready: { port: 8080 } }`, `{ Error: { kind: "Exited", message: "x", suggested_port: null } }` | `null`, `null`, `{ kind: "Exited", message: "x", suggested_port: null }` |
  | `puerto_sugerido_con_perfil` | `PortBusy` con `suggested_port: 8081`, `true` | `8081` |
  | `puerto_sugerido_sin_perfil` | igual, `false` | `null` |
  | `puerto_sugerido_otro_tipo` | `Exited` con `suggested_port: 8081`, `true` | `null` |
  | `puerto_sugerido_sin_sugerencia` | `PortBusy` con `suggested_port: null`, `true` | `null` |
  | `puerto_sugerido_sin_fallo` | `null`, `true` | `null` |
  | `puerto_sugerido_cero_es_valido` | `PortBusy` con `suggested_port: 0`, `true` | `0` (no se confunde con "sin sugerencia") |

### T2 — Consola con filtro, seguimiento controlable y pie
- **Ficheros/módulos:** `ui/src/lib/server/LogConsole.svelte`, `ui/src/lib/server/LogConsole.test.ts`, `ui/src/lib/server/run.css` (nuevo), `ui/src/views/Run.svelte` (solo `import "../lib/server/run.css"`), `ui/src/app.css` (se quitan `.log-console`, `.log-line`, `.log-line.stderr`), `ui/src/theme.test.ts`.
- **Depende de:** T1
- **Cubre:** CA5, CA6, CA7, CA9 (consola), CA10 (consola)
- **Subtareas:**
  - [x] T2.1 Estructura y reglas de D6; `following` como `$state` enlazado al interruptor; efecto que depende de las líneas visibles y de `following`.
  - [x] T2.2 `run.css` con `.run-console`, `.log-toolbar` (+ botones y label a 44 px), `.log-console`, `.log-line`, `.log-line.stderr`, `.log-footer`, `[aria-pressed="true"]` del filtro con `color-mix` del acento. Mover las reglas de `app.css`.
  - [x] T2.3 `theme.test.ts` importa `./lib/server/run.css?raw` y lo añade a `sin_hex_fuera_de_root`.
- **Tests unitarios** (`LogConsole.test.ts`; reutiliza `layout()` y `line()`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | Existentes (`consola_diferencia_stderr`, `consola_sin_descartadas_no_muestra_contador`, `limpiar_vista_avisa_al_padre`, `consola_sigue_el_final_al_llegar_lineas`, `consola_no_se_desplaza_si_el_usuario_subio`, `consola_retoma_el_seguimiento_al_volver_al_final`) | sin cambios | siguen en verde |
  | `filtro_todo_por_defecto` | 3 líneas (0 Stdout, 1 Stderr, 2 Stdout) | "Todo" `aria-pressed="true"`, "Solo stderr" `"false"`; textos de `.log-line` exactamente `["línea 0","línea 1","línea 2"]`; ambos botones dentro del `group` "Filtro del registro" |
  | `filtro_solo_stderr` | clic en "Solo stderr" | `.log-line` exactamente `["línea 1"]` con clase `stderr`; `aria-pressed` invertidos |
  | `filtro_vuelve_a_todo` | "Solo stderr" y luego "Todo" | las 3 líneas en orden |
  | `filtro_stderr_sin_lineas` | `[line(0)]`, "Solo stderr" | dentro de `role="log"`, texto "No hay líneas de stderr" con clase `empty-state`; 0 `.log-line` |
  | `consola_vacia_avisa` | `lines: []` | dentro de `role="log"`, "Sin registro todavía" |
  | `filtro_sobrevive_a_lineas_nuevas` | "Solo stderr"; `rerender` con `line(3,"Stderr")` añadida | `.log-line` exactamente `["línea 1","línea 3"]` |
  | `limpiar_no_cambia_el_filtro` | "Solo stderr", clic en "Limpiar vista", `rerender` con `lines: []` | "Solo stderr" sigue `aria-pressed="true"`; `onClear` 1 vez |
  | `seguir_activo_al_montar` | render | `getByRole("switch", { name: "Seguir al final" })` `toBeChecked()` |
  | `subir_desmarca_seguir` | `layout(viewport, 0)` + `scroll` | el switch `not.toBeChecked()` |
  | `marcar_seguir_va_al_final` | tras subir (`scrollTop` 0), clic en el switch | switch marcado; `scrollTop` 1000 sin `rerender` |
  | `desmarcar_seguir_no_desplaza` | `layout(viewport, 900)`, clic en el switch (desmarca), `rerender` con una línea más | `scrollTop` 900 |
  | `volver_al_final_marca_seguir` | subir a 0 y `scroll`; `scrollTop = 900` y `scroll` | switch marcado |
  | `cambiar_filtro_siguiendo_va_al_final` | `layout(viewport, 0)` sin evento `scroll` (sigue activo), clic en "Solo stderr" | `scrollTop` 1000 |
  | `descartadas_en_el_pie` | `dropped: 500` | `container.querySelector(".log-footer")` con texto exactamente "500 líneas descartadas" |
  | `sin_pie_sin_descartadas` | `dropped: 0` | `.log-footer` es `null` |
  | `un_solo_log` | render | `getAllByRole("log")` tiene 1 |
  | `consola_sin_style` | 3 líneas, "Solo stderr" | ningún `[style]` |
  | `consola_css_sin_outline` (`theme.test.ts`) | `run.css?raw` | sin `/\boutline(-offset)?\s*:/` |
  | `consola_ocupa_la_altura` (`theme.test.ts`) | `ruleBody(<run.css fuera del @container>, ".log-console")` | contiene `flex: 1 1 auto`, `min-height: 0`, `overflow-y: auto` y `background: var(--color-bg)`; no contiene `max-height` |
  | `stderr_con_token` (`theme.test.ts`) | `.log-line.stderr` | contiene `color: var(--color-danger)` |
  | `app_css_sin_reglas_de_consola` (`theme.test.ts`) | `app.css?raw` | `ruleBody(appTopLevel, ".log-console")` y `".log-line"` son `""` |

### T3 — Barra superior y endpoint compacto
- **Ficheros/módulos:** `ui/src/lib/server/RunBar.svelte` (nuevo), `ui/src/lib/server/RunBar.test.ts` (nuevo), `ui/src/lib/server/EndpointBox.svelte`, `ui/src/lib/server/EndpointBox.test.ts`, `ui/src/lib/server/run.css`, `ui/src/app.css` (se quitan `.badge-success`, `.badge-busy` y `.badge-error`; `.badge` base se queda), `ui/src/views/Run.svelte` (sustituye `h1`, selector, sección "Servidor" y `EndpointBox` por `RunBar`; la lógica no cambia), `ui/src/views/Run.test.ts`, `ui/src/theme.test.ts`.
- **Depende de:** T2
- **Cubre:** CA2, CA3, CA9 (barra), CA10 (barra)
- **Subtareas:**
  - [x] T3.1 `RunBar` con las props y el orden de D3.
  - [x] T3.2 `EndpointBox` compacto (D4).
  - [x] T3.3 CSS `.run-bar`, `.run-model`, `.run-status` + tonos + `::before`, `.run-actions` (+ 44 px), `.endpoint-*` (+ 44 px); quitar `.badge-success`, `.badge-busy` y `.badge-error` de `app.css` (`.badge` base se queda: Chat y HF).
  - [x] T3.4 Adaptar `Run.test.ts`: `botones_e_insignia_segun_estado_%s` cambia `getByText(label, { selector: ".badge" })` por `getByRole("status")` con texto `label` y clase `run-status-{tono}` (nueva columna del `it.each`: `neutral`, `busy`, `success`, `busy`, `error`).
- **Tests unitarios** (`RunBar.test.ts` con props explícitas; callbacks `vi.fn()`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `barra_en_orden` | `statusView({ Ready: { port: 8080 } })`, `endpoint` `http://127.0.0.1:8080/v1`, `title` "Ejecutar", un modelo | dentro del `header`: secuencia por `compareDocumentPosition` `h1` → `select` "Modelo" → `status` → input "Endpoint" → "Iniciar" → "Parar"; `status` con texto "Listo" y clase `run-status-success` |
  | `barra_sin_endpoint` | `endpoint: null` | sin input "Endpoint" ni botón "Copiar" |
  | `barra_opciones_del_selector` | 2 modelos | opciones exactamente `["Elige un modelo", <nombre 1>, <nombre 2>]` |
  | `barra_elegir_modelo` | `change` a `MODEL_ID` | `onSelectModel` 1 vez con `MODEL_ID` |
  | `barra_botones_segun_props` | `canStart: false, canStop: true` | "Iniciar" `disabled`, "Parar" habilitado; clic en "Parar" → `onStop` 1 vez, `onStart` 0 |
  | `barra_iniciar` | `canStart: true` | clic → `onStart` 1 vez |
  | `barra_clases_de_boton` | render | "Iniciar" con `button-primary`; "Parar" con `button-secondary` |
  | `barra_tono_por_estado` (`it.each`) | `Stopped`, `{Starting}`, `Stopping`, `{Error}` | clases `run-status-neutral`, `-busy`, `-busy`, `-error` y textos "Detenido", "Cargando", "Parando", "Error" |
  | `barra_sin_style` | `Ready` con endpoint | ningún `[style]` |
  | `endpoint_compacto` (`EndpointBox.test.ts`) | `url` | input con clase `endpoint-url`, `readonly`, valor `url`; "Copiar" con `button-secondary`; sección "Dirección del servidor" con clase `endpoint-box` |
  | `endpoint_sin_style` (`EndpointBox.test.ts`) | tras copiar con éxito | ningún `[style]` |
  | Existentes de `EndpointBox.test.ts` | sin cambios | siguen en verde |
  | `botones_e_insignia_segun_estado_%s` (`Run.test.ts`, adaptado) | los 5 estados | `status` con el texto y la clase de tono; mismos asertos de `disabled` |
  | Resto de `Run.test.ts` de servidor y endpoint (`copiar_endpoint`, `endpoint_oculto_si_no_listo_%s`, `iniciar_*`, `parar_*`, `solo_modelos_listos_en_el_selector`, `deja_de_escuchar_al_desmontar`) | sin cambios | siguen en verde |
  | `barra_tactil` (`theme.test.ts`) | `.run-actions button`, `.endpoint-box button` | contienen `min-height: 44px` |
  | `barra_envuelve` (`theme.test.ts`) | `.run-bar` | contiene `display: flex`, `flex-wrap: wrap` y `background: var(--color-surface)`; `.run-actions` contiene `margin-inline-start: auto` |
  | `tonos_de_estado_con_tokens` (`theme.test.ts`) | `.run-status-neutral/-busy/-success/-error` | `color: var(--color-text-muted)`, `var(--color-warning-text)`, `var(--color-success-text)`, `var(--color-danger)` |
  | `app_css_sin_variantes_de_insignia_de_ejecutar` (`theme.test.ts`) | `app.css` | `ruleBody(appTopLevel, …)` es `""` para `.badge-success`, `.badge-busy` y `.badge-error`; `ruleBody(appTopLevel, ".badge")` no es `""`; `ruleBody(appTopLevel, ".error-message")` contiene `white-space: pre-wrap` |

### T4 — Panel lateral de perfil
- **Ficheros/módulos:** `ui/src/lib/server/ProfilePanel.svelte` (nuevo), `ui/src/lib/server/ProfilePanel.test.ts` (nuevo), `ui/src/lib/server/ProfileForm.svelte`, `ui/src/lib/server/Field.svelte`, `ui/src/lib/server/run.css`, `ui/src/app.css` (se quitan `.field*`), `ui/src/views/Run.svelte` (usa `ProfilePanel`; misma lógica), `ui/src/views/Run.test.ts`, `ui/src/theme.test.ts`.
- **Depende de:** T3
- **Cubre:** CA8, CA9 (panel), CA10 (panel)
- **Subtareas:**
  - [x] T4.1 `ProfilePanel` (D7) con estados vacío, cargando y formulario.
  - [x] T4.2 `ProfileForm` sin "Restablecer" ni `onReset`; "Guardar perfil"; etiqueta "Plantilla". `Field` con `div.profile-row`.
  - [x] T4.3 CSS `.run-profile`, `.run-profile-header` (+ 44 px), `.profile-row` (rejilla `grid-template-columns: minmax(0, 7rem) minmax(0, 1fr)`; `.field-error` con `grid-column: 1 / -1`), controles al 100 % del ancho de su celda, `.run-profile-notice` (`--color-warning-text`), submit a 44 px. Quitar `.field*` de `app.css`.
  - [x] T4.4 Adaptar `Run.test.ts` (ver tabla).
- **Tests unitarios** (`ProfilePanel.test.ts`; `defaultProfile()` copiado o movido a un helper compartido en `ui/src/lib/server/test-support.ts`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `panel_sin_modelo` | `modelSelected: false, draft: null` | `getByRole("complementary", { name: "Perfil" })` contiene "Elige un modelo para editar su perfil" (clase `empty-state`); 0 botones "Restablecer" y "Guardar perfil" |
  | `panel_cargando` | `modelSelected: true, draft: null` | "Cargando perfil…"; sin "Restablecer" |
  | `panel_con_perfil` | `defaultProfile()` | etiquetas de `.profile-row label` exactamente `["Contexto","Capas en GPU","Hilos","Lote","Puerto","Flash attention","Plantilla","Temperatura","Top-p"]`; "Restablecer" y el `h2` "Perfil" comparten `closest(".run-profile-header")`; "Guardar perfil" es `type="submit"` y el último botón del `aside` |
  | `panel_restablecer` | clic en "Restablecer" | `onReset` 1 vez; `onSave` 0 |
  | `panel_guardar` | clic en "Guardar perfil" | `onSave` 1 vez |
  | `panel_ocupado` | `busy: true` | "Restablecer" y "Guardar perfil" `disabled` |
  | `panel_aviso_de_reinicio` | `restartNotice: true` / `false` | el texto "Los cambios se aplicarán al reiniciar el servidor" aparece / no aparece |
  | `panel_error_de_campo` | `errors: [{ field: "port", reason: "puerto no válido" }]` | "Puerto" `toHaveAccessibleDescription("puerto no válido")` y `aria-invalid="true"`; "Lote" sin descripción |
  | `panel_sin_style` | con perfil y error de campo | ningún `[style]` |
  | `Run.test.ts` adaptados: `formulario_muestra_defectos`, `formulario_muestra_valores_numericos_y_plantilla_del_perfil`, `formulario_guardado_sin_errores`, `volver_a_auto_y_a_la_del_modelo_envia_valores_nulos` | "Plantilla de chat" → "Plantilla" | mismos valores esperados |
  | `Run.test.ts` adaptados: `formulario_muestra_error_de_campo`, `formulario_guardado_sin_errores`, `volver_a_auto…`, `aviso_de_reinicio_con_servidor_en_marcha`, `sin_aviso_de_reinicio_si_el_guardado_falla_validacion`, `guardar_con_fallo_de_ipc_muestra_el_mensaje`, `restablecer_muestra_el_perfil_por_defecto_y_limpia_errores`, `error_general_visible_con_el_servidor_en_error` | botón "Guardar" → "Guardar perfil" | mismos asertos |
  | `perfil_obsoleto_no_pisa_al_del_modelo_elegido`, `usar_puerto_sugerido*` | sin cambios | siguen en verde |
  | `vista_sin_modelo_muestra_panel_vacio` (nuevo, `Run.test.ts`) | montar sin elegir modelo | "Elige un modelo para editar su perfil"; 0 llamadas a `profile_get` |
  | `perfil_tactil` (`theme.test.ts`) | `.run-profile-header button`, `.run-profile button[type="submit"]` | contienen `min-height: 44px` |
  | `filas_de_perfil_en_rejilla` (`theme.test.ts`) | `.profile-row`, `.profile-row .field-error` | `display: grid`; `grid-column: 1 / -1` |
  | `app_css_sin_campos` (`theme.test.ts`) | `app.css` | `ruleBody(appTopLevel, ".field")` y `".field-error"` son `""` |

### T5 — Bandas de error y avisos
- **Ficheros/módulos:** `ui/src/lib/server/RunNotices.svelte` (nuevo), `ui/src/lib/server/RunNotices.test.ts` (nuevo), `ui/src/lib/server/run.css`, `ui/src/views/Run.svelte` (usa `RunNotices`, `serverFailureOf` y `suggestedPortFor`; quita el cálculo en línea), `ui/src/theme.test.ts`.
- **Depende de:** T1, T4
- **Cubre:** CA3 (errores), CA4, CA10 (bandas)
- **Subtareas:**
  - [x] T5.1 `RunNotices` (D5) y su uso en `Run.svelte` justo después de `RunBar`.
  - [x] T5.2 CSS `.run-alert` (fondo `color-mix` 10 %, borde `--color-danger` mezclado, `--radius-md`, padding `--space-3`, fila envolvente), `.run-alert button` 44 px, `.run-notice` (`--color-warning-text`).
- **Tests unitarios** (`RunNotices.test.ts`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `sin_avisos_no_pinta_nada` | todo `false`/`null` | `container` sin elementos hijos con texto; 0 `alert` |
  | `fallo_con_puerto_sugerido` | `failure` PortBusy, `suggestedPort: 8081` | 1 `alert` con "El puerto 8080 está ocupado" y botón "Usar puerto 8081" (`button-secondary`); clic → `onUsePort` con `8081` 1 vez |
  | `fallo_sin_puerto_sugerido` | `suggestedPort: null` | 1 `alert`; 0 botones "Usar puerto" |
  | `puerto_ocupado_desactiva_el_boton` | `portBusy: true` | "Usar puerto 8081" `disabled` |
  | `error_generico_y_fallo_juntos` | `failure` Exited + `error` "Error de acceso al disco" | exactamente 2 `alert`, en ese orden: el del fallo y el del error |
  | `solo_error_generico` | `error` "No hay runtime" | 1 `alert` con ese texto exacto |
  | `runtime_ausente_ofrece_ajustes` | `runtimeMissing: true` | texto "No hay un runtime de llama.cpp listo."; 0 `alert`; clic en "Ir a Ajustes" → `onGoSettings` 1 vez |
  | `mensaje_conserva_saltos` | `failure.message` con `\n` | el `p` tiene clase `error-message` |
  | `avisos_sin_style` | los tres avisos a la vez | ningún `[style]` |
  | `banda_entre_barra_y_cuerpo` (`Run.test.ts`, nuevo) | estado Error | el `alert` sigue a `header.run-bar` y precede a la región "Consola del servidor" (`compareDocumentPosition`). La barra se localiza con `container.querySelector("header.run-bar")`, no con `getByRole("banner")`: dentro de `main` el `header` no tiene rol `banner` (vale para cualquier test de `Run.test.ts` que localice la barra) |
  | Existentes de `Run.test.ts` (`iniciar_desactivado_sin_runtime %j`, `ir_a_ajustes_navega`, `iniciar_con_error_*`, `error_muestra_mensaje_y_log`, `error_de_inicio_no_duplica_el_del_estado_%s`, `error_de_inicio_previo_al_supervisor_*`, `usar_puerto_sugerido*`, `sin_boton_de_puerto_%s`) | sin cambios | siguen en verde |
  | `contraste_banda_de_ejecutar` (`theme.test.ts`) | porcentaje de `color-mix(... var(--color-danger) N%, var(--color-surface))` en `.run-alert` | `--color-danger` y `--color-text` ≥ 4,5 sobre la mezcla (como `contraste_aviso_de_error`) |
  | `banda_tactil` (`theme.test.ts`) | `.run-alert button` | contiene `min-height: 44px` |

### T6 — Disposición en dos columnas y altura completa
- **Ficheros/módulos:** `ui/src/views/Run.svelte`, `ui/src/views/Run.test.ts`, `ui/src/lib/server/run.css`, `ui/src/theme.test.ts`.
- **Depende de:** T2, T3, T4, T5
- **Cubre:** CA1, CA9, CA10 (vista), CA11 (parte automatizable)
- **Subtareas:**
  - [x] T6.1 Estructura de D2: `div.run` > `RunBar`, `RunNotices`, `div.run-body` > `LogConsole`, `ProfilePanel`.
  - [x] T6.2 CSS de altura y apilado de D8: `main:has(> .run)`, `.run`, `.run-body`, `.run-profile` y el bloque `@container content (max-width: 43.5rem)` **al final** del fichero.
  - [x] T6.3 Comprobar CA1 con `git diff --exit-code main -- ui/src/App.svelte ui/src/lib/navigation.ts ui/src/App.test.ts ui/src/lib/navigation.test.ts` y revisar que el diff de `app.css` no toca `.shell`, `nav*` ni `main`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `consola_antes_que_el_perfil` (`Run.test.ts`) | modelo elegido | la región "Consola del servidor" y el `complementary` "Perfil" son hijos de `.run-body` y la consola precede al panel |
  | `vista_raiz_run` (`Run.test.ts`) | render | `container.firstElementChild` tiene clase `run`; contiene `header.run-bar` y `.run-body` en ese orden |
  | `vista_sin_style` (`Run.test.ts`) | estado Error PortBusy, logs con stderr, modelo elegido, error de campo tras guardar | ningún `[style]` |
  | Resto de `Run.test.ts` (consola: `consola_muestra_descartadas`, `limpiar_vista_no_llama_al_backend`, `reinicio_vacia_la_consola_con_la_pantalla_abierta`) | sin cambios | siguen en verde |
  | `ejecutar_sin_scroll_exterior` (`theme.test.ts`) | `run.css` fuera del `@container` | `main:has(> .run)` contiene `overflow: hidden`; `.run` contiene `display: flex`, `flex-direction: column`, `height: 100%`, `min-height: 0`; `.run-body` contiene `flex-wrap: nowrap`, `min-height: 0` y `gap: var(--space-6)` |
  | `ejecutar_punto_de_apilado` (`theme.test.ts`) | `containerBlock(runCss)` | `maxWidthRem` = base de `.run-console` (24) + base de `.run-profile` (18) + gap (24 px / 16) = 43,5 |
  | `ejecutar_apilado_un_solo_scroll` (`theme.test.ts`) | contenido del `@container` | `.run-body` con `flex-direction: column` y `overflow-y: auto`; `.run-console, .run-profile` con `flex: 0 0 auto`; `.run-profile` con `overflow: visible`; `.log-console` con `height: 20rem` |
  | `ejecutar_overflow_acotado` (`theme.test.ts`) | selectores de `run.css` fuera del `@container` que declaran `overflow*` | exactamente `[".log-console", ".run-profile", "main:has(> .run)"]` (ordenados) |
  | `ejecutar_reglas_clave_no_se_pisan` (`theme.test.ts`) | `run.css` fuera del `@container` | `.run-body`, `.log-console` y `.run-profile` aparecen como selector exactamente una vez; nada después del bloque `@container` menciona `.run-body`, `.run-console`, `.run-profile` ni `.log-console` |
  | `ejecutar_no_toca_el_sidebar` (`theme.test.ts`) | `run.css` | no contiene los selectores `nav`, `.shell` ni `main {` (solo `main:has(> .run)`) |
  | `App.test.ts`, `navigation.test.ts`, `shell_ocupa_la_ventana` | sin cambios | siguen en verde |

### T7 — Verificación manual con CSP activa
- **Ficheros/módulos:** `docs/plans/017-ejecutar-consola.md` (solo se anotan resultados).
- **Depende de:** T1–T6
- **Cubre:** CA10, CA11 (parte manual)
- **Subtareas:**
  - [x] T7.1 `npm --prefix ui run tauri build -- --debug --no-bundle`. Con un modelo listo: iniciar, esperar "Listo", copiar el endpoint, filtrar "Solo stderr" y volver a "Todo", subir en la consola (el interruptor se desmarca), reactivar "Seguir al final", limpiar la vista, guardar un perfil con un error de campo y sin él, parar. 0 avisos de CSP en la consola del webview.
  - [x] T7.2 Forzar `PortBusy` (otro proceso en el puerto) y usar "Usar puerto N"; con el runtime quitado, ver "Ir a Ajustes".
  - [x] T7.3 A 1024 px y 1600 px: consola a altura completa, panel a la derecha, sin scroll horizontal; estrechar hasta apilar: un solo scroll. La barra envuelve sin recortar.
  - [x] T7.4 DevTools: botones de la barra, la toolbar, el panel y la banda ≥ 44 px. Con Tab, anillo de foco visible en todos los controles.
  - [x] T7.5 El sidebar se ve y se comporta igual que en `main` (texto, ancho, sección activa).
- **Resultado (2026-12-04):** el usuario verificó T7.1–T7.5 sobre `target/debug/app-llama.exe` (build de 8c0f690): todo correcto, sin avisos de CSP.
- **Tests unitarios:** no aplica (solo comprobación manual). El gate `node scripts/quality-gate.mjs` debe seguir en verde.

## Fuera de alcance

- Cambios en el sidebar o la navegación: `App.svelte`, `lib/navigation.ts`, sus tests y las reglas `.shell`, `nav*` y `main` de `app.css`. No se adopta el menú solo de iconos de la variante B.
- Perfiles rápidos (presets), metadatos del runtime o del fichero GGUF en la vista.
- Cambios en Rust/Tauri, `api.ts`, `types.ts`, `store.svelte.ts` (incluida la capacidad del búfer, `LOG_CAPACITY`).
- Búsqueda de texto en el registro, copiar o exportar el registro, filtros por nivel distintos de stdout/stderr.
- Avisar de cambios sin guardar en el perfil o guardarlo al iniciar.
- Tema claro.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Al hacer `following` reactivo, el efecto de scroll entra en bucle o pisa el scroll manual | El efecto solo escribe `scrollTop` cuando `following` es `true`; `onscroll` solo lee medidas. Tests `desmarcar_seguir_no_desplaza`, `subir_desmarca_seguir` y `marcar_seguir_va_al_final`. |
| Desmarcar "Seguir al final" estando al final y hacer un scroll mínimo lo vuelve a marcar (regla (c) de D6) | Comportamiento aceptado: conserva el test actual `consola_retoma_el_seguimiento_al_volver_al_final`. Ver pregunta abierta 2. |
| Filtrar 2 000 líneas en cada línea nueva | `visibleLines` es O(n) con n ≤ `LOG_CAPACITY` (2 000) y con "Todo" devuelve la misma referencia sin copiar. |
| `bind:draft` con `ModelProfile \| null` en `ProfilePanel` no tipa al pasar a `ProfileForm` (que exige no nulo) | Bloque `{#if draft !== null}` con `bind:draft` sobre el prop bindable; si `svelte-check` lo rechaza, `ProfilePanel` recibe `draft` no nulo y el estado vacío/cargando lo pinta `Run.svelte` (decisión del developer, mismo comportamiento y mismos tests). |
| Mover reglas de `app.css` rompe otra vista | `grep` previo: `.field*`, `.badge-success`, `.badge-busy`, `.badge-error` y `.log-*` solo en `lib/server`; `.badge` base (Chat: `MessageBubble`; HF: `ModelCard`, `ModelDetail`, `VariantRow`) y `.error-message` (Chat) se quedan. Tests `app_css_sin_*` lo fijan; el gate cubre Chat y HF. |
| El panel de 18 rem se queda estrecho para etiquetas como "Flash attention" | Rejilla `minmax(0, 7rem) minmax(0, 1fr)` y controles al 100 % de su celda; comprobación visual en T7.3. |
| Dos columnas no caben a 1024 px por el sidebar actual (14 rem + padding de `main`) | Punto de apilado 43,5 rem < ~46,9 rem disponibles; test `ejecutar_punto_de_apilado` y T7.3. |
| Reglas CSS posteriores anulan las clave (#177) | `ejecutar_reglas_clave_no_se_pisan` y bloque `@container` al final. |
| `:has()` no disponible en WKWebView antiguo | Solo afecta a `main:has(> .run)`: sin él, `main` hace scroll y la consola pierde la altura completa; degradación aceptable sin Mac para probar (`limitacion-documentada`). |
| Varios `role="status"` hacen ambiguas las consultas | Solo la píldora tiene `role="status"`; el aviso de reinicio y "Copiado" siguen siendo texto plano. |

## Decisiones a confirmar al aprobar

1. **Etiqueta "Plantilla"** (antes "Plantilla de chat") y botón **"Guardar perfil"** (antes "Guardar"), como en el diseño B. Obliga a adaptar 10 tests de `Run.test.ts` sin cambiar sus asertos.
2. **"Restablecer" en la cabecera del panel** y fuera del formulario; solo aparece con un perfil cargado.
3. **La píldora de estado es `role="status"`** (los lectores de pantalla anuncian Detenido/Cargando/Listo/Error/Parando).
4. **Estados vacíos**: "Elige un modelo para editar su perfil", "Cargando perfil…", "Sin registro todavía" y "No hay líneas de stderr".
5. **Punto de apilado 43,5 rem** (consola 24 rem mínima, panel 18 rem fijo); al apilarse, la consola tiene 20 rem de alto y hay un único scroll.
6. **Las reglas de Ejecutar salen de `app.css`** a `ui/src/lib/server/run.css`, como en las demás secciones rediseñadas.

## Preguntas abiertas

- **1.** ¿El aviso de runtime ausente debe ir como banda junto a la de error (bajo la barra, propuesto en D5) o dentro del panel lateral? Por defecto, banda.
- **2.** ¿Desmarcar "Seguir al final" a mano debe quedar fijado aunque el usuario vuelva al final con la rueda (hoy volver al final reactiva el seguimiento, regla (c))? Por defecto se conserva el comportamiento actual; fijarlo exige distinguir scroll del usuario del programático y un test más.
