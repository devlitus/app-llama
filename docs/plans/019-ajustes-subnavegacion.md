# 019 — Ajustes con subnavegación y panel de detalle

- **Tipo:** feature
- **Estado:** hecho
- **Rama:** feat/019-ajustes-subnavegacion
- **Fase del roadmap:** fases 1 (Runtime), 2 (token de HF) y 4 (directorio de modelos) de [docs/MVP.md](../MVP.md), funcionalidades A, B y C. Es una mejora visual posterior al MVP: rediseña la vista Ajustes según la variante «B · Subnavegación + detalle» elegida por el usuario. No cambia comandos Tauri ni código Rust.

## Objetivo

Que el usuario encuentre cada ajuste (llama.cpp, Hugging Face, carpeta de modelos y versión) en su propio apartado. Desde la subnavegación verá de un vistazo si llama.cpp está instalado y si el token de Hugging Face es válido, y podrá elegir backend, token y carpeta con controles claros, sin pantallas largas apiladas.

## Contexto

### Qué hay hoy

- `ui/src/views/Settings.svelte` apila sin layout ni CSS: `h1` (`sectionLabel("settings")`), `h2` "llama.cpp" + `RuntimeSettings`, `h2` "Hugging Face" + `TokenSettings`, y un `p` con la versión (`getAppInfo` → "Versión X", "Versión …" mientras carga, "Versión no disponible" si falla).
- `ui/src/lib/runtime/RuntimeSettings.svelte` (sin props). Pinta el hardware (`describeHardware`, partes unidas con " · ") y el estado (`describeStatus`). Tiene un `<select>` "Backend" (`backendOptions`) con `aria-describedby="backend-hint"` mientras se ve la pista (`backendHint`: `'Pulsa "Buscar actualizaciones" para ver los backends disponibles.'`). Además: botón de acción principal (`primaryAction`: "Instalar", "Buscar actualizaciones", "Actualizar a bN", "Instalar <backend>", "Al día"), "Usar binario existente…", progreso con `<progress>` y "Cancelar" durante la instalación, y el error en `p role="alert"`. La lógica de `guarded`, `exclusive`, `refreshStatus`, `install`, `runAction`, `useExternal` y `cancel` **se conserva tal cual**.
- `ui/src/lib/hf/TokenSettings.svelte` (sin props): `p` con `tokenStatusLabel`, `label` "Token de acceso" + `input type="password"`, "Guardar", "Borrar" (solo con token) y error `p role="alert"`. La lógica (`FORMAT_HINT`, `submit`, `remove`, `exclusive`) **se conserva**.
- `ui/src/lib/library/ModelsDirPicker.svelte` (prop obligatoria `onChanged`) solo se usa en `Library.svelte`, bajo la cabecera, con `onChanged={() => void load()}`. Contiene `section.models-dir aria-label="Directorio de modelos"`, "Directorio de modelos: `<code class="models-dir-path">`", "(por defecto)", "Cambiar" (`button-secondary`) y la nota `p.models-dir-note`. Sus reglas `.models-dir*` están en `ui/src/lib/library/library.css`.
- `ui/src/App.svelte` pinta **solo la vista activa** (`<ActiveView>` derivado de `active`): al cambiar de sección, la vista anterior se desmonta y la nueva se monta de cero. Por eso `Library` vuelve a llamar a `library_list` en su `onMount` cada vez que se entra en Biblioteca.
- `ui/src/app.css` tiene reglas de **elemento** `nav`, `nav button` y `nav button[aria-current="page"]` (barra lateral). Cualquier `<nav>` nuevo las hereda.
- `.visually-hidden` vive hoy en `ui/src/lib/chat/chat.css`. Como el CSS de Vite es global una vez cargado, solo existe después de visitar Chat.
- Hay clases globales que pueden chocar: `.chip` y `.card-*` en `library.css`, y `.status-*` en `downloads.css`.
- Patrón de las vistas rediseñadas (planes 012, 014, 015, 017 y 018): CSS por sección importado desde la vista, sin `<style>`; `main:has(> .<vista>) { overflow: hidden }` con scroll propio; apilado con `@container content (max-width: …rem)` al final del fichero; tests de CSS en `ui/src/theme.test.ts` con `ruleBody`, `containerBlock`, `flexBasisRem`, `ruleSelectors`, `selectorsDeclaringOverflow`, `mixSrgb` y `contrastRatio`.

### Maqueta

El artboard «B · Subnavegación + detalle» (https://claude.ai/artifact/7Rkd5VYi3Pxz73yhQEN7Sn) es un artefacto privado de claude.ai y el planner no puede abrirlo. Este plan sigue la descripción aprobada que pasó el orchestrator. Las medidas y los textos que la descripción no fija (frases descriptivas, posición del punto de estado, espaciados finos) se proponen aquí y se comparan a ojo con la maqueta en T8.

### Tests existentes afectados

| Fichero | Qué pasa |
|---|---|
| `ui/src/views/Settings.test.ts` (4) | `ajustes_muestra_version` y `ajustes_version_no_disponible` siguen (el texto "Versión 0.1.0" va en su propio `span`). `ajustes_incluye_seccion_hugging_face` pulsa antes "Hugging Face" en la subnavegación, porque los paneles ocultos no se encuentran por rol. El mock añade `library_models_dir` (T7). |
| `ui/src/lib/runtime/RuntimeSettings.test.ts` (6) | `runtime_settings_aviso_backends` pasa de `option`/`combobox` a `radio`/`group` (T5). `runtime_settings_busy_bloquea_acciones` añade que el grupo está deshabilitado. El resto no cambia. |
| `ui/src/lib/runtime/view-model.test.ts` | `describe_hardware_*` y `describe_status_*` se sustituyen por los de `hardwareChips` y `runtimeSummary`, porque las funciones antiguas desaparecen para no dejar código muerto (T2). `opciones_backend` añade las pistas. |
| `ui/src/lib/hf/TokenSettings.test.ts` (9) | "Borrar" pasa a "Borrar token". Con token guardado, la etiqueta del campo es "Sustituir token" (T6). |
| `ui/src/lib/library/ModelsDirPicker.test.ts` (8) | "Cambiar" pasa a "Cambiar carpeta…" y "(por defecto)" a "Carpeta por defecto". `onChanged` pasa a ser opcional (T7). |
| `ui/src/views/Library.test.ts` | Salen `directorio_antes_de_la_lista` y `cambiar_el_directorio_recarga_la_lista`; entra `biblioteca_sin_directorio_de_modelos` (T7). |
| `ui/src/theme.test.ts` | `settings.css` entra en `sin_hex_fuera_de_root`; `botones_de_herramientas_tactiles` comprueba `.models-dir button` en `settings.css`; tests nuevos de T3–T7. |
| `ui/src/App.test.ts` | Sigue igual y se añade `cambiar_directorio_en_ajustes_recarga_la_biblioteca` (T7). |
| `ui/src/views/Chat.test.ts`, `chat.css` | `.visually-hidden` pasa a `app.css` (T3). `vista_chat_mensaje_con_etiqueta_oculta` sigue igual. |

### Restricciones heredadas (memoria larga)

- **csp-estricta:** ningún atributo `style=`, hex solo en `:root` de `app.css`, colores solo con `var(--…)`, `transparent`, `currentColor` y `color-mix` de tokens. Test `*_sin_style` en la vista y en cada componente nuevo.
- **fuera-de-alcance-respetado:** `App.svelte`, `navigation.ts`, sus tests y las reglas `.shell`, `nav`, `nav button` y `main` de `app.css` **no cambian**. La única modificación de `app.css` es añadir `.visually-hidden` como clase base (D9), igual que `.button-primary` o `.link-button`.
- **aserto-por-identidad / aserto-debil:** asertos exactos (texto exacto, `toEqual` en listas, valor de atributos, número de llamadas IPC). Nunca `toBeTruthy()` sobre un elemento.
- **condicion-sin-test / reserva-sin-test:** cada rama nueva tiene su test: cada tono del punto de estado, token con y sin guardar, carpeta por defecto o elegida, acción principal habilitada o "Al día", pista visible u oculta, panel visible u oculto.
- **refactor-equivalente:** sustituir `describeHardware` y `describeStatus` no cambia ningún texto que hoy se vea, salvo los nuevos que fija D5. Mover `.models-dir*` de `library.css` a `settings.css` no pierde ninguna regla.
- **R3:** los tests de UI usan `mockIPC`/`mockTauri`: sin red, sin reloj real y sin aleatoriedad.

### Decisiones técnicas

- **D1 — Estructura de la vista.** La raíz es `div.settings`, hijo directo de `main`, con dos hijos:
  1. `div.settings-sidebar`: `h1` "Ajustes" (`sectionLabel("settings")`) y `nav.settings-nav aria-label="Apartados de Ajustes"` con un `button type="button"` por apartado, en el orden de `SETTINGS_SECTIONS`. El activo lleva `aria-current="page"` y los demás no llevan el atributo.
  2. `div.settings-panel`: un `section.settings-section` por apartado, **todos montados**. Los inactivos llevan el atributo `hidden`. Cada uno tiene `aria-labelledby="settings-<id>-title"` y una cabecera `header.settings-section-header` con `h2 id="settings-<id>-title"` (texto = etiqueta del apartado) y `p.settings-section-description` (D2).
  - **Por qué todos montados:** si el usuario cambia de apartado durante una instalación de llama.cpp, el progreso y "Cancelar" deben seguir ahí al volver. Además, los puntos de estado de la subnavegación necesitan el estado del runtime y del token desde el principio. Al salir de Ajustes la vista entera se desmonta, como hoy.
  - Apartado inicial: `runtime` (llama.cpp), cada vez que se entra en Ajustes. No se recuerda el último (Pregunta abierta 5).
  - La navegación es con botones nativos (Tab, Enter y Espacio). No se implementa el patrón de pestañas con flechas.
- **D2 — Apartados (`ui/src/lib/settings/view-model.ts`, nuevo).** `SettingsSectionId = "runtime" | "huggingface" | "storage" | "about"`. `SETTINGS_SECTIONS` contiene, en este orden:
  | id | label | description |
  |---|---|---|
  | `runtime` | llama.cpp | Motor que ejecuta los modelos en tu equipo. |
  | `huggingface` | Hugging Face | Token de acceso para descargar modelos restringidos. |
  | `storage` | Almacenamiento | Carpeta donde se guardan los modelos descargados. |
  | `about` | Acerca de | Versión e información de la aplicación. |

  `INITIAL_SETTINGS_SECTION = "runtime"`.
- **D3 — Puntos de estado.** `StatusTone = "success" | "warning" | "danger" | "neutral"` y `StatusDot { tone, label }`.
  - `runtimeDot(status: RuntimeStatus | null)`:

    | Estado | Tono | Etiqueta |
    |---|---|---|
    | `null` | `neutral` | "Sin datos" |
    | `"NotInstalled"` | `warning` | "No instalado" |
    | `{ Broken }` | `danger` | "Binario no encontrado" |
    | `{ Ready }` (gestionado o externo) | `success` | "Instalado" |

  - `tokenDot(status: TokenStatus | null)`:

    | Estado | Tono | Etiqueta |
    |---|---|---|
    | `null` | `neutral` | "Sin datos" |
    | `present: false` | `neutral` | "Sin token" |
    | `present` e `invalid` | `danger` | "Token no válido" |
    | `present` con `user` | `success` | "Conectado" |
    | `present`, sin `user`, no `invalid` | `warning` | "Sin verificar" |

    "Sin token" va en gris y no en ámbar: los modelos públicos no necesitan token (Pregunta abierta 3).
  - Componente `ui/src/lib/settings/StatusDot.svelte` (prop `tone`): `span.settings-dot.settings-dot-<tone>` con `aria-hidden="true"`. Es un círculo de 8 px con `background: currentColor` y el color del tono: `--color-success`, `--color-warning`, `--color-danger` o `--color-text-muted`.
  - En la subnavegación, el punto va **dentro** del botón (llama.cpp y Hugging Face), después de la etiqueta y empujado a la derecha (`margin-left: auto`). El estado no puede depender solo del color, así que el botón lleva `aria-describedby="settings-<id>-state"`. Ese id apunta a un `span.visually-hidden` con la etiqueta del punto, colocado **fuera** del botón (dentro del `nav`) para que no entre en su nombre accesible. Nombre del botón: "llama.cpp". Descripción: "Instalado".
  - El estado llega de los componentes hijos por callback: `RuntimeSettings` gana `onStatusChange?: (status: RuntimeStatus) => void`, que se llama cada vez que `refreshStatus` asigna `status`. `TokenSettings` gana `onStatusChange?: (status: TokenStatus) => void`, que se llama al cargar el estado, al guardar y al borrar. `Settings.svelte` guarda los dos estados en `$state` (`null` al principio). Un fallo de carga deja `null` ("Sin datos") y el error se ve en el panel, como hoy.
- **D4 — Panel llama.cpp (`RuntimeSettings.svelte`).** En este orden:
  1. **Tarjeta de estado** `div.settings-card`. A la izquierda, `p.settings-card-title` (StatusDot con `runtimeDot(status).tone` + `runtimeSummary(status).title`) y `p.settings-card-detail` (`detail`). A la derecha, el botón de `primaryAction`: `button-primary` si `kind !== "none"` y `button-secondary` con "Al día". El `disabled` no cambia (`!action.enabled || busy`). Mientras no hay `status`, la tarjeta no se pinta.
  2. **Hardware detectado:** `section aria-labelledby="settings-hardware-title"` con `h3 id="settings-hardware-title"` "Hardware detectado" y `ul.settings-chips aria-labelledby="settings-hardware-title"`. Cada parte de `hardwareChips(hardware)` va en un `li.settings-chip` (`--font-mono`, fondo `--color-surface`, borde `--color-border`, radio `--radius-sm`). Solo se pinta si hay `hardware`.
  3. **Backend:** `fieldset.settings-backend` con `legend` "Backend", `disabled={busy}` y `aria-describedby="backend-hint"` mientras se ve la pista (misma condición que hoy: `hint && !installing`). Dentro, `div.settings-backend-grid` (rejilla de 2 columnas) con un `label.settings-backend-card` por opción de `backendOptions(update)`: `input type="radio" name="runtime-backend"` (`bind:group={selected}`, `value`, `aria-labelledby` → `span.settings-backend-label` y `aria-describedby` → `span.settings-backend-hint`), la etiqueta y la pista. Así el nombre accesible de cada radio es solo la etiqueta ("Vulkan") y la pista queda como descripción, y pulsar en cualquier parte de la tarjeta la selecciona. Tarjeta marcada (`:has(input:checked)`): borde `--color-accent` y fondo `color-mix(in srgb, var(--color-accent) 12%, var(--color-surface))`. Tarjeta con foco (`:has(input:focus-visible)`): borde `--color-accent`. El anillo global de `input:focus-visible` de `app.css` sigue aplicándose al radio.
  4. La pista `p#backend-hint.settings-help` (texto actual sin cambios) debajo del grupo, con la misma condición que hoy.
  5. **Instalación en curso:** `div.settings-progress` con la etiqueta de progreso, el `<progress>` y "Cancelar" (`button-secondary`). La lógica no cambia.
  6. Error: `p.error-text role="alert"`.
  7. **Pie** `div.settings-external` (separado por `border-top: 1px solid var(--color-border)`): `p` "¿Ya tienes un llama-server compilado? Úsalo en lugar del gestionado." y "Usar binario existente…" (`button-secondary`, mismo `disabled={busy}`).
- **D5 — View-model de llama.cpp (`ui/src/lib/runtime/view-model.ts`).**
  - `hardwareChips(hardware): string[]` devuelve las mismas partes que hoy une `describeHardware`: ISA ("AVX512" / "AVX2" / "CPU estándar"), cada GPU ("Nombre (N GB)" o solo el nombre si no hay VRAM), "CUDA M.m" del driver, "Vulkan" y "Apple Silicon (Metal)". `describeHardware` **se elimina**.
  - `runtimeSummary(status): { title: string; detail: string }`:

    | Estado | title | detail |
    |---|---|---|
    | `"NotInstalled"` | "No instalado" | "Instala llama.cpp para poder ejecutar modelos." |
    | `{ Broken: { path } }` | "Binario no encontrado" | "El binario de llama.cpp no se encuentra: {path}" |
    | `Ready`, gestionado, con backend | "Instalado · b{build}" | "{backendLabel} · gestionado" |
    | `Ready`, gestionado, `backend: null` | "Instalado · b{build}" | "gestionado" |
    | `Ready`, externo | "Instalado · b{build}" | "externo · {server_path}" |

    `describeStatus` **se elimina**.
  - `BackendOption` gana `hint: string`, fijo por valor: `auto` "El mejor para tu equipo", `cpu` "Funciona en cualquier equipo, sin GPU", `cuda` "GPU NVIDIA", `vulkan` "GPU AMD, Intel o NVIDIA", `metal` "Apple Silicon". El orden y la deduplicación de `backendOptions` no cambian.
- **D6 — Panel Hugging Face (`TokenSettings.svelte`).**
  1. Tarjeta de estado `div.settings-card`: `p.settings-card-title` con StatusDot (`tokenDot(status).tone`) y `tokenStatusLabel(status)`, con los textos actuales sin cambios. A la derecha, si `status?.present`, el botón "Borrar token" (`button-secondary settings-danger-button`, texto en `--color-danger`).
  2. Campo: `label for="hf-token"`, con el texto "Sustituir token" si `status?.present` y "Token de acceso" si no. Debajo, `div.settings-token-row` con el `input#hf-token type="password"` (sin cambios de atributos) y "Guardar" (`button-primary`).
  3. Nota `p.settings-help`: "Los tokens de Hugging Face empiezan por hf_. Se guardan en el llavero del sistema, no en la app."
  4. Error `p.error-text role="alert"`.
- **D7 — Almacenamiento: `ModelsDirPicker` se mueve a Ajustes y sale de Biblioteca.**
  - **Decisión recomendada: solo en Ajustes.** Motivos:
    1. *Un solo sitio y un solo juego de textos:* la maqueta B usa textos nuevos ("Carpeta por defecto", "Cambiar carpeta…") y el selector se queda con ellos.
    2. *CSS global:* con el componente en las dos vistas, las reglas `.models-dir*` de `library.css` (que solo se carga al visitar Biblioteca) y las de `settings.css` se mezclarían según el orden de navegación. Con un solo sitio, las reglas van en `settings.css` y no hay ambigüedad.
    3. *El refresco no se rompe:* `App.svelte` desmonta Biblioteca al salir y la vuelve a montar al entrar, y su `onMount` vuelve a llamar a `library_list`. Si la carpeta se cambia en Ajustes, la lista ya sale de la carpeta nueva al volver a Biblioteca. Lo fija `cambiar_directorio_en_ajustes_recarga_la_biblioteca`.
    4. Se cumple MVP C ("elegir el directorio de modelos") desde Ajustes, como en la mayoría de gestores.
  - Coste: la Biblioteca pierde el acceso directo. La alternativa (dejarlo en los dos sitios) está en la Pregunta abierta 1.
  - `onChanged` pasa a ser **opcional** (`onChanged?: () => void`, se llama con `?.()`). Ajustes no lo pasa porque no hay nada que refrescar en la vista.
  - Marcado: `section.models-dir aria-label="Directorio de modelos"` (sin cambios) con `div.settings-card`. Dentro van, a la izquierda, `code.models-dir-path` (ruta en `--font-mono`, `overflow-wrap: anywhere`) y, debajo, `p.models-dir-kind`: "Carpeta por defecto" si `is_default` y "Carpeta personalizada" si no. A la derecha, "Cambiar carpeta…" (`button-secondary`). Debajo de la tarjeta, `p.models-dir-note` (texto actual) y el error `p.error-text role="alert"`. Desaparece el prefijo "Directorio de modelos:", porque ya lo dice el `h2`.
  - Las reglas `.models-dir`, `.models-dir button`, `.models-dir p`, `.models-dir-path` y `.models-dir-note` salen de `library.css` y pasan a `settings.css`, adaptadas a la tarjeta.
- **D8 — Acerca de.** Dentro del `section` del apartado (sin componente nuevo):
  - `p.settings-about-title` con `span` "app-llama", el separador " · " y `span` `versionText`. `versionText` tiene los mismos tres textos que hoy: "Versión …", "Versión X" y "Versión no disponible".
  - Debajo, `p.settings-help` "Descarga modelos GGUF de Hugging Face y los ejecuta en tu equipo con llama.cpp."
- **D9 — CSS (`ui/src/lib/settings/settings.css`, nuevo, importado desde `Settings.svelte`).** Sin hex, sin `outline` (el anillo de foco global de `app.css` se aplica a botones e inputs) y sin selectores de elemento `nav`, `.shell` ni `main {`. Todas las clases que define empiezan por `settings-` o `models-dir`, para no chocar con `.chip` (biblioteca) ni con `.status-*` (descargas).
  - Altura y scroll: `main:has(> .settings) { padding: 0; overflow: hidden }`; `.settings { display: flex; height: 100%; min-height: 0 }`.
  - Subnavegación: `.settings-sidebar { flex: 0 0 15rem; box-sizing: border-box; display: flex; flex-direction: column; gap: var(--space-4); padding: var(--space-6) var(--space-4); border-right: 1px solid var(--color-border); overflow-y: auto }` (15 rem = 240 px). `.settings-sidebar h1 { margin: 0; padding: 0 var(--space-3); font-size: 1.125rem; font-weight: 600 }`.
  - Anulación de la regla de elemento `nav` de `app.css`: `.settings-nav { display: flex; flex-direction: column; gap: var(--space-1); width: auto; padding: 0; border-right: 0; background: none }`.
  - Botones: `.settings-nav button { display: flex; align-items: center; gap: var(--space-2); min-height: 44px; padding: var(--space-2) var(--space-3); border: 0; border-radius: var(--radius-sm); background: transparent; color: var(--color-text-muted); font: inherit; text-align: left; cursor: pointer }`, `.settings-nav button:hover { color: var(--color-text) }` y `.settings-nav button[aria-current="page"] { background: var(--color-surface); color: var(--color-text); font-weight: 600 }`. La especificidad (0,2,1) gana a `nav button[aria-current="page"]` (0,1,2).
  - Panel: `.settings-panel { flex: 1 1 24rem; box-sizing: border-box; min-width: 0; min-height: 0; overflow-y: auto; padding: var(--space-6) var(--space-7) }`. `.settings-section { max-width: 40rem }` (640 px), **sin `display`**, y `.settings-section[hidden] { display: none }` como red de seguridad.
  - Cabecera: `.settings-section-header h2 { margin: 0; font-size: 1.25rem; font-weight: 600 }`; `.settings-section-description { margin: var(--space-1) 0 var(--space-6); color: var(--color-text-muted) }`.
  - Tarjetas: `.settings-card { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-3) var(--space-4); padding: var(--space-4); border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface) }`; `.settings-card-detail` y `.settings-help` en `--color-text-muted` a 0,8125 rem.
  - Objetivos táctiles: `min-height: 44px` en `.settings-panel button` y en `.settings-backend-card`.
  - Peligro: `.settings-danger-button { color: var(--color-danger) }`.
  - Apilado: `@container content (max-width: 39rem)` (= 15 + 24 rem, sin gap entre columnas), **al final** del fichero:
    - `.settings { flex-direction: column; overflow-y: auto }`;
    - `.settings-sidebar { flex: 0 0 auto; overflow: visible; border-right: 0; border-bottom: 1px solid var(--color-border) }`;
    - `.settings-nav { flex-direction: row; flex-wrap: wrap }`;
    - `.settings-panel { flex: 0 0 auto; overflow: visible }`;
    - `.settings-backend-grid { grid-template-columns: 1fr }`.

    Con la ventana mínima (1024 px), el contenedor mide 52 rem y se ven las dos columnas.
  - `.visually-hidden` **se mueve** de `chat.css` a `app.css`, con las mismas declaraciones (sin `overflow`), como clase base compartida.

## Criterios de aceptación

- **CA1 — Dos columnas y apartado inicial.** Dada la vista Ajustes, cuando se monta, entonces:
  - `main > div.settings` tiene dos hijos, en este orden: `div.settings-sidebar` (con el `h1` "Ajustes" y la navegación "Apartados de Ajustes") y `div.settings-panel`;
  - la navegación tiene 4 botones con los textos exactos `["llama.cpp", "Hugging Face", "Almacenamiento", "Acerca de"]`;
  - solo "llama.cpp" tiene `aria-current="page"`;
  - el único `section` visible (sin `hidden`) es el de llama.cpp, y su nombre accesible es "llama.cpp" (por `aria-labelledby` a su `h2`).

  Lo verifican los tests de T3.
- **CA2 — Cambiar de apartado.** Dada la vista, cuando se pulsa "Hugging Face", entonces ese botón pasa a `aria-current="page"` y ningún otro lo tiene; el `section` "Hugging Face" es visible con su `h2` y su descripción exacta; los otros tres llevan `hidden`. Lo mismo vale para "Almacenamiento" y "Acerca de". Lo verifican los tests de T3.
- **CA3 — El estado se conserva entre apartados.** Dada una instalación en curso (progreso al 42 %), cuando se pulsa "Acerca de" y luego "llama.cpp", entonces siguen "Descargando llama.cpp… 42 %" y "Cancelar". `runtime_hardware` y `runtime_status` se han llamado una sola vez cada uno. Lo verifica `ajustes_conserva_la_instalacion_al_cambiar` (T4).
- **CA4 — Puntos de estado accesibles.** Dado el runtime en `NotInstalled`, `Broken` o `Ready` y el token ausente, inválido, conectado o sin verificar, cuando se abre Ajustes, entonces:
  - el botón "llama.cpp" tiene nombre accesible exacto "llama.cpp", contiene un `span.settings-dot-<tono>` con `aria-hidden="true"` y su descripción accesible es la etiqueta de D3;
  - lo mismo vale para "Hugging Face";
  - "Almacenamiento" y "Acerca de" no tienen punto;
  - tras guardar un token válido, el punto de Hugging Face pasa a `success` / "Conectado" sin recargar la vista.

  Lo verifican los tests de T1 y T4.
- **CA5 — Panel llama.cpp.** Dado un runtime gestionado `b12780` con CUDA 13.5 y el hardware NVIDIA de los fixtures, cuando se abre el panel, entonces:
  - la tarjeta muestra "Instalado · b12780" y "CUDA 13.5 · gestionado" con el botón "Buscar actualizaciones" a la derecha;
  - "Hardware detectado" es una lista con los chips exactos `["AVX2", "NVIDIA GeForce RTX 4070 (12 GB)", "CUDA 13.5", "Vulkan"]`;
  - el grupo "Backend" tiene un único radio "Automático", marcado, y su descripción accesible es la pista actual;
  - tras "Buscar actualizaciones" con `[CUDA 13.5, Vulkan, CPU]`, los radios son exactamente `["Automático", "CUDA 13.5", "Vulkan", "CPU"]`, cada uno con su pista como descripción, y la pista general desaparece;
  - al marcar "Vulkan", la acción pasa a "Instalar Vulkan";
  - el pie contiene el texto exacto "¿Ya tienes un llama-server compilado? Úsalo en lugar del gestionado." y "Usar binario existente…".

  Lo verifican los tests de T2 y T5.
- **CA6 — Panel Hugging Face.** Dado un token guardado de "ana", cuando se abre el panel, entonces:
  - la tarjeta muestra "Conectado como ana" y "Borrar token" con la clase `settings-danger-button`;
  - el campo se llama "Sustituir token";
  - existe la nota exacta de D6.

  Sin token, el campo se llama "Token de acceso" y no hay "Borrar token". Guardar y borrar llaman a `hf_token_save` / `hf_token_delete` igual que hoy. Lo verifican los tests de T6.
- **CA7 — Almacenamiento y Biblioteca.**
  - Dado el directorio por defecto `C:\m`: al abrir Almacenamiento se ve `C:\m` en `code.models-dir-path`, "Carpeta por defecto", "Cambiar carpeta…" y la nota actual. Con un directorio elegido, se ve "Carpeta personalizada".
  - La vista Biblioteca ya no contiene la región "Directorio de modelos".
  - Si se cambia la carpeta en Ajustes y se vuelve a Biblioteca, se llama a `library_list` después de `library_set_models_dir`.

  Lo verifican los tests de T7.
- **CA8 — Acerca de.** Dado `app_info` → `{ name: "app-llama", version: "0.1.0" }`, cuando se abre "Acerca de", entonces se ven "app-llama", "Versión 0.1.0" y la línea de D8. Si `app_info` falla, se ve "Versión no disponible". Lo verifican los tests de T3.
- **CA9 — Ventanas estrechas.** Dado `settings.css`, cuando se lee su bloque `@container content`, entonces:
  - su `max-width` es igual a la suma de las bases de `.settings-sidebar` y `.settings-panel` (39 rem);
  - apila `.settings` en columna con un solo scroll;
  - pone la navegación en fila con `flex-wrap: wrap`;
  - quita el borde derecho de la subnavegación y le pone uno inferior;
  - deja la rejilla de backends en una columna.

  Lo verifican los tests de T3 y T5.
- **CA10 — CSP, tokens y aislamiento.**
  - Ningún elemento de la vista ni de los paneles tiene atributo `style`.
  - `settings.css` no contiene hex, `outline`, selectores `nav`, `.shell` ni `main {`, y todas sus clases empiezan por `settings-` o `models-dir`.
  - `.settings-section` no declara `display`, y `.settings-section[hidden]` declara `display: none`.
  - Los contrastes cumplen 4,5:1 para `--color-text`, `--color-text-muted` y `--color-danger` sobre `--color-surface`, y para el texto sobre la tarjeta de backend marcada. Los puntos de estado cumplen 3:1 (elemento gráfico, WCAG 1.4.11) sobre `--color-bg` y `--color-surface`.

  Lo verifican los tests de T3–T7.
- **CA11 — Sin cambios fuera de la vista.** Dado el diff del plan, cuando se revisa, entonces no toca `crates/`, `src-tauri/`, `App.svelte`, `navigation.ts` ni las reglas `.shell`, `nav`, `nav button` y `main` de `app.css`, y `App.test.ts` y `navigation.test.ts` siguen en verde sin cambios en sus tests existentes. Lo verifican el reviewer y el gate.
- **CA12 — Fidelidad a la maqueta B.** Dada la ventana a 1280 × 800, cuando se recorre cada apartado, entonces la vista se parece a la maqueta en las zonas que lista T8.4, y cualquier diferencia no aceptada se lleva al usuario antes de cerrar el plan. Lo verifica T8.

## Tareas

### T1 — View-model de Ajustes: apartados y puntos de estado
- **Ficheros/módulos:** `ui/src/lib/settings/view-model.ts` (nuevo), `ui/src/lib/settings/view-model.test.ts` (nuevo).
- **Depende de:** —
- **Cubre:** CA4 (lógica), base de CA1 y CA2
- **Subtareas:**
  - [x] T1.1 `SettingsSectionId`, `SETTINGS_SECTIONS` e `INITIAL_SETTINGS_SECTION` según D2.
  - [x] T1.2 `StatusTone`, `StatusDot`, `runtimeDot` y `tokenDot` según D3.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `apartados_de_ajustes_en_orden` | `SETTINGS_SECTIONS` | ids `toEqual(["runtime", "huggingface", "storage", "about"])`; labels `toEqual(["llama.cpp", "Hugging Face", "Almacenamiento", "Acerca de"])` |
  | `apartados_con_descripcion` | `SETTINGS_SECTIONS` | descripciones `toEqual` las cuatro frases exactas de D2 |
  | `apartado_inicial_llama_cpp` | `INITIAL_SETTINGS_SECTION` | `"runtime"` |
  | `punto_runtime_por_estado` (`it.each`) | `null`; `"NotInstalled"`; `{ Broken: { path: "C:\\x" } }`; `Ready` gestionado (b12780, CUDA 13.5); `Ready` externo | `{neutral, "Sin datos"}`; `{warning, "No instalado"}`; `{danger, "Binario no encontrado"}`; `{success, "Instalado"}`; `{success, "Instalado"}` (`toEqual`) |
  | `punto_token_por_estado` (`it.each`) | `null`; `{present:false,user:null,invalid:false}`; `{true,null,true}`; `{true,"ana",false}`; `{true,null,false}` | `{neutral,"Sin datos"}`; `{neutral,"Sin token"}`; `{danger,"Token no válido"}`; `{success,"Conectado"}`; `{warning,"Sin verificar"}` |
  | `punto_token_ausente_manda_sobre_invalido` | `{present:false,user:null,invalid:true}` | `{neutral, "Sin token"}` |

### T2 — View-model de llama.cpp: chips, resumen y pistas de backend
- **Ficheros/módulos:** `ui/src/lib/runtime/view-model.ts`, `ui/src/lib/runtime/view-model.test.ts`, `ui/src/lib/runtime/RuntimeSettings.svelte` (solo cambia las llamadas eliminadas por las nuevas, con marcado provisional: los chips unidos con " · " en el `p` actual y `title` + `detail` en dos `p`; el marcado final llega en T5).
- **Depende de:** —
- **Cubre:** CA5 (lógica)
- **Subtareas:**
  - [x] T2.1 `hardwareChips` (D5); se elimina `describeHardware`.
  - [x] T2.2 `runtimeSummary` (D5); se elimina `describeStatus`.
  - [x] T2.3 `BackendOption.hint` y su tabla (D5).
  - [x] T2.4 Se sustituyen los tests `describe_hardware_*` y `describe_status_*` por los de la tabla. `RuntimeSettings.test.ts` sigue en verde sin cambios: "No instalado" y el nombre de la GPU se siguen viendo.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `chips_de_hardware_nvidia` | `NVIDIA` (fixture existente) | `toEqual(["AVX2", "NVIDIA GeForce RTX 4070 (12 GB)", "CUDA 13.5", "Vulkan"])` |
  | `chips_de_hardware_mac` | `MAC` | `toEqual(["CPU estándar", "Apple Silicon (Metal)"])` |
  | `chips_de_hardware_avx512_y_gpu_sin_vram` | `NVIDIA` con `avx512: true`, `gpus: [{ name: "GPU X", vram_mib: null }]`, `driver_cuda: null`, `vulkan_available: false` | `toEqual(["AVX512", "GPU X"])` |
  | `resumen_no_instalado` | `"NotInstalled"` | `{ title: "No instalado", detail: "Instala llama.cpp para poder ejecutar modelos." }` |
  | `resumen_roto` | `{ Broken: { path: "C:\\llama\\llama-server.exe" } }` | `{ title: "Binario no encontrado", detail: "El binario de llama.cpp no se encuentra: C:\\llama\\llama-server.exe" }` |
  | `resumen_gestionado` | `managed(12780, CUDA_13)` | `{ title: "Instalado · b12780", detail: "CUDA 13.5 · gestionado" }` |
  | `resumen_gestionado_sin_backend` | `managed` con `backend: null` | `{ title: "Instalado · b12780", detail: "gestionado" }` |
  | `resumen_externo` | `EXTERNAL` | `{ title: "Instalado · b12000", detail: "externo · D:\\bin\\llama-server.exe" }` |
  | `opciones_backend` (ampliado) | `[CUDA_13, "Vulkan", CPU]` | values y labels como hoy; hints `toEqual(["El mejor para tu equipo", "GPU NVIDIA", "GPU AMD, Intel o NVIDIA", "Funciona en cualquier equipo, sin GPU"])` |
  | `opcion_backend_metal_con_pista` | `update({ available_backends: ["Metal"] })` | la segunda opción es `{ value: "metal", label: "Metal", hint: "Apple Silicon" }` |
  | `opciones_backend_sin_consultar` (ampliado) | `null` | `toEqual([{ value: "auto", label: "Automático", hint: "El mejor para tu equipo" }])` |

### T3 — Vista Ajustes: subnavegación, paneles y Acerca de
- **Ficheros/módulos:** `ui/src/views/Settings.svelte`, `ui/src/views/Settings.test.ts`, `ui/src/lib/settings/settings.css` (nuevo), `ui/src/app.css` (añade `.visually-hidden`), `ui/src/lib/chat/chat.css` (quita `.visually-hidden`), `ui/src/theme.test.ts`.
- **Depende de:** T1
- **Cubre:** CA1, CA2, CA8, CA9, CA10 (parte)
- **Subtareas:**
  - [x] T3.1 `Settings.svelte` según D1, con el import de `settings.css`, `active = $state(INITIAL_SETTINGS_SECTION)` y los cuatro `section`. Los paneles montan `RuntimeSettings`, `TokenSettings`, un `section` de Almacenamiento con solo la cabecera (el selector llega en T7) y Acerca de (D8). Todavía sin puntos de estado (T4).
  - [x] T3.2 `settings.css` con las reglas de D9 de layout, subnavegación, panel, cabecera, `[hidden]`, táctiles y el `@container` (sin las de tarjetas, chips, backend ni `.models-dir*`, que llegan en T4–T7).
  - [x] T3.3 `.visually-hidden` pasa de `chat.css` a `app.css` con las mismas declaraciones.
  - [x] T3.4 `theme.test.ts`: importa `./lib/settings/settings.css?raw`, lo añade a `sin_hex_fuera_de_root` y añade los tests de CSS de la tabla.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `ajustes_dos_columnas` (`Settings.test.ts`) | Montar con los mocks de siempre | Los hijos directos de `.settings` son `div.settings-sidebar` y `div.settings-panel`, en ese orden; el sidebar contiene el `h1` "Ajustes" y la `navigation` "Apartados de Ajustes" |
  | `ajustes_subnavegacion_en_orden` | igual | Los botones de `getByRole("navigation", { name: "Apartados de Ajustes" })` tienen los nombres exactos `["llama.cpp", "Hugging Face", "Almacenamiento", "Acerca de"]` y `type="button"` |
  | `ajustes_apartado_inicial` | igual | Solo "llama.cpp" tiene `aria-current="page"`; los demás no tienen el atributo; `getByRole("region", { name: "llama.cpp" })` existe y `queryByRole("region", { name: "Hugging Face" })` es `null` |
  | `ajustes_cambia_de_apartado` (`it.each` sobre los 4) | Pulsar el botón | Ese botón tiene `aria-current="page"` y es el único; su `section` es visible con `h2` de texto exacto = label y `p.settings-section-description` con la descripción exacta de D2; los otros 3 `section` tienen `hidden` |
  | `ajustes_paneles_montados` | Montar | `container.querySelectorAll(".settings-panel > section.settings-section").length === 4` |
  | `ajustes_muestra_version` (actualizado) | `app_info` OK; pulsar "Acerca de" | Texto exacto "app-llama" y "Versión 0.1.0" en `p.settings-about-title`; y la línea exacta de D8 |
  | `ajustes_version_no_disponible` (actualizado) | `app_info` lanza; pulsar "Acerca de" | "Versión no disponible" |
  | `ajustes_incluye_seccion_hugging_face` (actualizado) | Pulsar "Hugging Face" | `heading` nivel 2 "Hugging Face" y "Sin token" |
  | `ajustes_sin_style` | Montar y recorrer los 4 apartados | `container.querySelectorAll("[style]").length === 0` |
  | `ajustes_sin_scroll_exterior` (`theme.test.ts`) | `settings.css` fuera del `@container` | `main:has(> .settings)` contiene `overflow: hidden` y `padding: 0`; `.settings` contiene `display: flex`, `height: 100%` y `min-height: 0`; `.settings-sidebar` contiene `flex: 0 0 15rem` y `border-right: 1px solid var(--color-border)`; `.settings-panel` contiene `flex: 1 1 24rem`, `min-width: 0` y `overflow-y: auto` |
  | `ajustes_punto_de_apilado` | `containerBlock(settingsCss)` | `maxWidthRem === flexBasisRem(.settings-sidebar) + flexBasisRem(.settings-panel)` (= 39) y `.settings` no declara `gap` |
  | `ajustes_apilado_un_solo_scroll` | contenido del `@container` | `.settings` con `flex-direction: column` y `overflow-y: auto`; `.settings-sidebar` con `flex: 0 0 auto`, `overflow: visible`, `border-right: 0` y `border-bottom: 1px solid var(--color-border)`; `.settings-nav` con `flex-direction: row` y `flex-wrap: wrap`; `.settings-panel` con `flex: 0 0 auto` y `overflow: visible` |
  | `ajustes_overflow_acotado` | `selectorsDeclaringOverflow` fuera del `@container` | `toEqual([".settings-panel", ".settings-sidebar", "main:has(> .settings)"])` |
  | `ajustes_reglas_clave_no_se_pisan` | `ruleSelectors` fuera del `@container` | `.settings`, `.settings-sidebar`, `.settings-nav` y `.settings-panel` aparecen una vez cada uno; nada después del `@container` los menciona |
  | `ajustes_no_toca_el_sidebar` | `settings.css` | `ruleSelectors` no contiene `nav`, `nav button`, `.shell` ni `main`; el texto no casa con `/\bmain\s*\{/` ni contiene `.shell` |
  | `subnavegacion_anula_el_nav_global` | `.settings-nav` | Contiene `width: auto`, `padding: 0`, `border-right: 0` y `background: none` |
  | `subnavegacion_activa_y_tactil` | `.settings-nav button` y `.settings-nav button[aria-current="page"]` | El primero contiene `min-height: 44px` y `color: var(--color-text-muted)`; el segundo, `background: var(--color-surface)`, `color: var(--color-text)` y `font-weight: 600` |
  | `seccion_oculta_de_verdad` | `.settings-section` y `.settings-section[hidden]` | El primero contiene `max-width: 40rem` y no contiene `display`; el segundo contiene `display: none` |
  | `ajustes_css_sin_outline` | `settings.css` | No casa con `/\boutline(-offset)?\s*:/` |
  | `ajustes_clases_con_prefijo` | Todas las clases (`/\.([a-z][\w-]*)/g`) de los selectores de `settings.css` | Cada una empieza por `settings-` o `models-dir` |
  | `visually_hidden_en_app_css` | `app.css` y `chat.css` | `ruleBody(appTopLevel, ".visually-hidden")` contiene `position: absolute`, `width: 1px`, `height: 1px` y `clip-path: inset(50%)`, y no contiene `overflow`; `ruleBody(chatCss, ".visually-hidden") === ""` |
  | `contraste_textos_de_ajustes` | Tokens de `app.css` | `contrastRatio` de `--color-text` y `--color-text-muted` sobre `--color-surface` y `--color-bg` ≥ 4,5 |

### T4 — Puntos de estado en la subnavegación
- **Ficheros/módulos:** `ui/src/lib/settings/StatusDot.svelte` (nuevo), `ui/src/lib/settings/StatusDot.test.ts` (nuevo), `ui/src/lib/runtime/RuntimeSettings.svelte` (prop `onStatusChange`), `ui/src/lib/runtime/RuntimeSettings.test.ts`, `ui/src/lib/hf/TokenSettings.svelte` (prop `onStatusChange`), `ui/src/lib/hf/TokenSettings.test.ts`, `ui/src/views/Settings.svelte`, `ui/src/views/Settings.test.ts`, `ui/src/lib/settings/settings.css`, `ui/src/theme.test.ts`.
- **Depende de:** T1, T3
- **Cubre:** CA3, CA4
- **Subtareas:**
  - [x] T4.1 `StatusDot.svelte` (D3).
  - [x] T4.2 `onStatusChange` en `RuntimeSettings` y `TokenSettings` (D3). Es opcional: los tests existentes que no lo pasan siguen igual.
  - [x] T4.3 `Settings.svelte`: estados `runtimeStatus` y `tokenStatus`, punto dentro del botón y `span.visually-hidden` con id fuera del botón, enlazado por `aria-describedby`.
  - [x] T4.4 CSS `.settings-dot` y sus cuatro tonos.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `punto_con_su_tono` (`StatusDot.test.ts`, `it.each`) | `tone` `success`, `warning`, `danger`, `neutral` | Un `span` con clases exactas `settings-dot settings-dot-<tone>` y `aria-hidden="true"`; sin `[style]` |
  | `runtime_avisa_del_estado` (`RuntimeSettings.test.ts`) | `runtime_status → "NotInstalled"`, `onStatusChange = vi.fn()` | Llamado con `"NotInstalled"` exactamente 1 vez |
  | `runtime_avisa_tras_usar_externo` | Estado inicial `NotInstalled`; "Usar binario existente…" con el diálogo → `"D:\\bin\\llama-server.exe"`, `runtime_use_external` OK y `runtime_status` → `EXTERNAL` a partir de la segunda llamada | `onStatusChange.mock.calls` `toEqual([["NotInstalled"], [EXTERNAL]])` |
  | `token_avisa_del_estado_al_cargar` (`TokenSettings.test.ts`) | `hf_token_status → NO_TOKEN` | `onStatusChange` llamado con `NO_TOKEN` |
  | `token_avisa_al_guardar_y_borrar` | `NO_TOKEN`; guardar `TOKEN` (→ ana); borrar | `mock.calls` `toEqual([[NO_TOKEN], [{present:true,user:"ana",invalid:false}], [NO_TOKEN]])` |
  | `ajustes_punto_de_runtime` (`Settings.test.ts`, `it.each`) | `runtime_status` → `"NotInstalled"`, `{Broken:{path:"C:\\x"}}`, `Ready` gestionado | El botón "llama.cpp" (nombre exacto) contiene `span.settings-dot-warning` / `-danger` / `-success` y `toHaveAccessibleDescription("No instalado" / "Binario no encontrado" / "Instalado")` |
  | `ajustes_punto_de_token` (`it.each`) | `hf_token_status` → ausente, inválido, ana, sin verificar | El botón "Hugging Face" contiene `settings-dot-neutral` / `-danger` / `-success` / `-warning` con descripción "Sin token" / "Token no válido" / "Conectado" / "Sin verificar" |
  | `ajustes_punto_sin_datos_si_falla` | `runtime_status` rechaza | El botón "llama.cpp" tiene `settings-dot-neutral` y descripción "Sin datos"; el panel muestra el `alert` del error |
  | `ajustes_sin_punto_en_otros_apartados` | Montar | "Almacenamiento" y "Acerca de" no contienen `.settings-dot` ni tienen `aria-describedby` |
  | `ajustes_punto_sigue_al_token` | `NO_TOKEN`; en "Hugging Face" guardar `TOKEN` (→ ana) | El punto de "Hugging Face" pasa a `settings-dot-success` y la descripción a "Conectado" |
  | `ajustes_conserva_la_instalacion_al_cambiar` | `NotInstalled`, `runtime_install` pendiente, `shouldMockEvents`; "Instalar"; `emit` progreso 42; pulsar "Acerca de" y después "llama.cpp" | "Descargando llama.cpp… 42 %" y el botón "Cancelar" siguen; `runtime_hardware` y `runtime_status` llamados 1 vez cada uno |
  | `puntos_con_tokens` (`theme.test.ts`) | `.settings-dot` y `.settings-dot-*` | `.settings-dot` contiene `width: 8px`, `height: 8px`, `border-radius: 50%` y `background: currentColor`; los tonos usan `color: var(--color-success)`, `var(--color-warning)`, `var(--color-danger)` y `var(--color-text-muted)` |
  | `contraste_puntos_de_estado` | Esos 4 tokens | `contrastRatio` ≥ 3 sobre `--color-bg` y sobre `--color-surface` |

### T5 — Panel llama.cpp: tarjeta de estado, chips, backends en tarjetas y pie
- **Ficheros/módulos:** `ui/src/lib/runtime/RuntimeSettings.svelte`, `ui/src/lib/runtime/RuntimeSettings.test.ts`, `ui/src/lib/settings/settings.css`, `ui/src/theme.test.ts`.
- **Depende de:** T2, T4
- **Cubre:** CA5, CA9 (rejilla), CA10 (parte)
- **Subtareas:**
  - [x] T5.1 Marcado final de D4 (tarjeta, chips, `fieldset` de radios, pista, progreso, error y pie). Sin cambios en la lógica del `<script>`, salvo la clase del botón de acción.
  - [x] T5.2 CSS de `.settings-card*`, `.settings-chips`, `.settings-chip`, `.settings-backend*`, `.settings-help`, `.settings-progress` y `.settings-external` (D4, D9).
  - [x] T5.3 Adaptar `runtime_settings_aviso_backends` (radios en lugar de `option` y `group` en lugar de `combobox`) y `runtime_settings_busy_bloquea_acciones` (el grupo está `disabled`).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `runtime_tarjeta_de_estado` | `managed(12780, CUDA_13)`, `HARDWARE` | `.settings-card .settings-card-title` con texto exacto "Instalado · b12780" y un `span.settings-dot-success`; `.settings-card-detail` "CUDA 13.5 · gestionado"; el botón "Buscar actualizaciones" está dentro de `.settings-card` con clase `button-primary` |
  | `runtime_tarjeta_no_instalado` | `NotInstalled` | Título "No instalado" con `settings-dot-warning`; detalle "Instala llama.cpp para poder ejecutar modelos."; botón "Instalar" `button-primary` |
  | `runtime_al_dia_secundario` | `managed(12780, CPU)`; buscar actualizaciones con `update({ available_backends: [CPU] })` | Botón "Al día" `disabled` con clase `button-secondary` y sin `button-primary` |
  | `runtime_chips_de_hardware` | `HARDWARE` | `getByRole("list", { name: "Hardware detectado" })` (por `aria-labelledby` al `h3`) con `listitem` de textos `toEqual(["AVX2", "NVIDIA GeForce RTX 4070 (12 GB)", "CUDA 13.5", "Vulkan"])`, cada uno con clase `settings-chip` |
  | `runtime_backends_en_tarjetas` | `EXTERNAL`; "Buscar actualizaciones" → `[CUDA_13, "Vulkan", CPU]` | `getAllByRole("radio")` con nombres exactos `["Automático", "CUDA 13.5", "Vulkan", "CPU"]`; el de "Vulkan" `toHaveAccessibleDescription("GPU AMD, Intel o NVIDIA")`; "Automático" `checked`; todos con `name="runtime-backend"` |
  | `runtime_aviso_backends` (adaptado de `runtime_settings_aviso_backends`) | Igual que hoy | Antes de buscar: radios `["Automático"]` y `getByRole("group", { name: "Backend" })` `toHaveAccessibleDescription(hint)`. Después: radios `["Automático", "CUDA 13.5", "Vulkan", "CPU"]`, sin pista y `runtime_check_update` llamado 1 vez |
  | `runtime_elegir_backend_cambia_la_accion` | Actualización con `[CUDA_13, "Vulkan", CPU]` sobre `managed(12000, CUDA_13)` y `update_available: false`; marcar "Vulkan" | Existe el botón "Instalar Vulkan" habilitado |
  | `runtime_backend_bloqueado_ocupado` (amplía `runtime_settings_busy_bloquea_acciones`) | Búsqueda pendiente | El `group` "Backend" está `disabled` y vuelve a habilitarse al responder |
  | `runtime_pie_binario_externo` | Montar | `.settings-external` contiene el `p` de texto exacto "¿Ya tienes un llama-server compilado? Úsalo en lugar del gestionado." y el botón "Usar binario existente…" con clase `button-secondary` |
  | `runtime_progreso_con_cancelar` (amplía `runtime_settings_instalar_y_cancelar`) | Progreso 42 | `.settings-progress` contiene "Descargando llama.cpp… 42 %", un `progress` con `value="42"` y "Cancelar" `button-secondary` |
  | `runtime_error_con_clase` | `runtime_status` rechaza | `role="alert"` con clase `error-text` y texto exacto del rechazo |
  | `runtime_sin_style` | Con actualización consultada y una instalación en curso | Ningún `[style]` |
  | `tarjetas_de_backend_en_rejilla` (`theme.test.ts`) | `.settings-backend-grid` (fuera y dentro del `@container`) | Fuera: `display: grid` y `grid-template-columns: repeat(2, minmax(0, 1fr))`; dentro: `grid-template-columns: 1fr` |
  | `tarjeta_de_backend_marcada_y_con_foco` | `.settings-backend-card`, `.settings-backend-card:has(input:checked)` y `.settings-backend-card:has(input:focus-visible)` | La primera contiene `min-height: 44px`; la segunda, `border-color: var(--color-accent)` y `background: color-mix(in srgb, var(--color-accent) N%, var(--color-surface))`; la tercera, `border-color: var(--color-accent)` |
  | `contraste_tarjeta_de_backend_marcada` | `N` leído de la regla anterior | `contrastRatio` de `--color-text` y de `--color-text-muted` sobre `mixSrgb(accent, surface, N)` ≥ 4,5 |
  | `tarjeta_de_ajustes_con_tokens` | `.settings-card` | Contiene `background: var(--color-surface)`, `border: 1px solid var(--color-border)`, `border-radius: var(--radius-md)` y `flex-wrap: wrap` |
  | `pie_separado_por_borde` | `.settings-external` | Contiene `border-top: 1px solid var(--color-border)` |
  | `chips_en_monoespaciada` | `.settings-chip` | Contiene `font-family: var(--font-mono)` y `border-radius: var(--radius-sm)` |

### T6 — Panel Hugging Face: tarjeta de estado, campo y nota
- **Ficheros/módulos:** `ui/src/lib/hf/TokenSettings.svelte`, `ui/src/lib/hf/TokenSettings.test.ts`, `ui/src/lib/settings/settings.css`, `ui/src/theme.test.ts`.
- **Depende de:** T1, T4
- **Cubre:** CA6, CA10 (parte)
- **Subtareas:**
  - [x] T6.1 Marcado de D6. La lógica de `submit`, `remove` y `exclusive` no cambia.
  - [x] T6.2 CSS `.settings-token-row` (fila con `flex-wrap`), `.settings-danger-button` y el `input` del token (fondo `--color-surface`, borde `--color-border-strong`, radio `--radius-sm`, `min-height: 44px`).
  - [x] T6.3 Adaptar los tests existentes: "Borrar" pasa a "Borrar token"; con token guardado, `tokenField()` busca por "Sustituir token".
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `token_tarjeta_conectado` | `{present:true,user:"ana",invalid:false}` | `.settings-card .settings-card-title` con texto exacto "Conectado como ana" y `span.settings-dot-success`; botón "Borrar token" con clases `button-secondary settings-danger-button` |
  | `token_sin_guardar_sin_borrar` | `NO_TOKEN` | Título "Sin token" con `settings-dot-neutral`; `queryByRole("button", { name: "Borrar token" })` es `null`; `getByLabelText("Token de acceso")` es el `input` `type="password"` |
  | `token_campo_sustituir` | `ana` | `getByLabelText("Sustituir token")` es el `input#hf-token`; `queryByLabelText("Token de acceso")` es `null` |
  | `token_nota_de_ayuda` | `NO_TOKEN` | `p.settings-help` con el texto exacto de D6 |
  | `token_settings_delete` (adaptado) | `ana`; pulsar "Borrar token" | "Sin token"; `hf_token_delete` llamado 1 vez; ya no hay "Borrar token" y el campo vuelve a llamarse "Token de acceso" |
  | `token_settings_buttons_disabled_while_saving` (adaptado) | Guardado pendiente | "Guardar" y "Borrar token" están `disabled` y vuelven a habilitarse al responder |
  | `token_error_con_clase` | `hf_token_save` rechaza con `Unauthorized` | `role="alert"` con clase `error-text` y texto exacto "Token no válido" |
  | `token_sin_style` | `ana` y un error visible | Ningún `[style]` |
  | `boton_de_peligro_con_contraste` (`theme.test.ts`) | `.settings-danger-button` | Contiene `color: var(--color-danger)`; `contrastRatio(danger, surface)` y `contrastRatio(danger, bg)` ≥ 4,5 |
  | `campo_de_token_tactil` | `.settings-token-row input` | Contiene `min-height: 44px`, `background: var(--color-surface)` y `border: 1px solid var(--color-border-strong)` |

### T7 — Almacenamiento: el selector de carpeta pasa de Biblioteca a Ajustes
- **Ficheros/módulos:** `ui/src/lib/library/ModelsDirPicker.svelte`, `ui/src/lib/library/ModelsDirPicker.test.ts`, `ui/src/views/Settings.svelte`, `ui/src/views/Settings.test.ts`, `ui/src/views/Library.svelte`, `ui/src/views/Library.test.ts`, `ui/src/lib/library/library.css` (salen `.models-dir*`), `ui/src/lib/settings/settings.css`, `ui/src/theme.test.ts`, `ui/src/App.test.ts` (solo se añade un test).
- **Depende de:** T3
- **Cubre:** CA7, CA10 (parte)
- **Subtareas:**
  - [x] T7.1 `ModelsDirPicker`: `onChanged` opcional y marcado y textos de D7.
  - [x] T7.2 `Settings.svelte` monta `<ModelsDirPicker />` en el apartado Almacenamiento. El mock de `Settings.test.ts` añade `library_models_dir`.
  - [x] T7.3 `Library.svelte` quita el import y el uso de `ModelsDirPicker`. En `Library.test.ts` se borran `directorio_antes_de_la_lista` y `cambiar_el_directorio_recarga_la_lista`.
  - [x] T7.4 Las reglas `.models-dir*` pasan de `library.css` a `settings.css`. `botones_de_herramientas_tactiles` comprueba `.import-panel button` en `library.css` y `.models-dir button` en `settings.css`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `ruta_en_monoespaciada` (adaptado, `ModelsDirPicker.test.ts`) | Directorio por defecto | "C:\\m" en `code.models-dir-path`; "Cambiar carpeta…" con clase `button-secondary`; la nota con clase `models-dir-note` |
  | `muestra_directorio_por_defecto` (adaptado) | `is_default: true` | Texto exacto "Carpeta por defecto" en `p.models-dir-kind`; no existe "Carpeta personalizada" |
  | `directorio_elegido_no_dice_por_defecto` (adaptado) | `{ path: "D:\\modelos", is_default: false }` | "Carpeta personalizada"; `queryByText("Carpeta por defecto")` es `null` |
  | `cambiar_directorio_*` (los 3 existentes, adaptados) | Botón "Cambiar carpeta…" | Mismos asertos que hoy |
  | `cambiar_directorio_sin_aviso` | `render(ModelsDirPicker)` sin `onChanged`; diálogo → "D:\\modelos"; `library_set_models_dir` OK | Se ve "D:\\modelos" y no hay `role="alert"` (no lanza por falta de callback) |
  | `directorio_sin_style` | Por defecto | Ningún `[style]` |
  | `ajustes_almacenamiento_con_selector` (`Settings.test.ts`) | Pulsar "Almacenamiento" | `getByRole("region", { name: "Almacenamiento" })` contiene `getByRole("region", { name: "Directorio de modelos" })` con "C:\\m" |
  | `biblioteca_sin_directorio_de_modelos` (`Library.test.ts`) | `READY` | `queryByRole("region", { name: "Directorio de modelos" })` es `null`; `library_models_dir` no se llama |
  | `cambiar_directorio_en_ajustes_recarga_la_biblioteca` (`App.test.ts`) | `mockIPC` con `shouldMockEvents`: `library_list → []`, `library_models_dir`, diálogo → "D:\\modelos", `library_set_models_dir`, runtime, token y `app_info`. Ir a "Biblioteca", "Ajustes", "Almacenamiento", "Cambiar carpeta…" y volver a "Biblioteca" | `library_list` llamado 2 veces, y la segunda llamada va después de `library_set_models_dir` en el orden de comandos registrado |
  | `biblioteca_css_sin_directorio` (`theme.test.ts`) | `library.css` | `ruleBody` vacío para `.models-dir`, `.models-dir button`, `.models-dir-path` y `.models-dir-note` |
  | `botones_de_herramientas_tactiles` (adaptado) | `.import-panel button` en `library.css`; `.models-dir button` en `settings.css` | Ambos contienen `min-height: 44px` |
  | `ruta_del_directorio_parte_lineas` | `.models-dir-path` en `settings.css` | Contiene `font-family: var(--font-mono)` y `overflow-wrap: anywhere` |

### T8 — Ajuste visual a la maqueta y verificación manual
- **Ficheros/módulos:** `ui/src/lib/settings/settings.css` y `ui/src/theme.test.ts` (solo si hay ajustes); `docs/plans/019-ajustes-subnavegacion.md` (se anotan los resultados).
- **Depende de:** T1–T7
- **Cubre:** CA12 y la comprobación de extremo a extremo de CA1–CA10
- **Subtareas:**
  - [x] T8.1 En `tauri dev`, con la ventana a 1280 × 800, el orchestrator pide al usuario que compare cada apartado con el artboard «B · Subnavegación + detalle» y anote cada diferencia (espaciados, tamaños de fuente, posición del punto, frases descriptivas).
  - [x] T8.2 Las diferencias aceptadas como cambio se recogen aquí, como en la T12 del plan 018: cada declaración nueva o cambiada tiene su aserto en `theme.test.ts` (se actualizan los tests de T3–T7 que la comprueban) y no se añade `overflow` fuera de la lista de `ajustes_overflow_acotado`. Los cambios de texto (frases de D2, D6 y D8) actualizan sus tests exactos. Si un ajuste supera las ~300 líneas o toca lógica, se lleva al usuario como plan aparte.
  - [x] T8.3 Comprobación funcional:
    - instalar o actualizar llama.cpp y cambiar de apartado durante la descarga (el progreso sigue al volver);
    - elegir un backend con las tarjetas, tanto con ratón como con Tab y las flechas del grupo de radios;
    - "Usar binario existente…";
    - guardar y borrar un token (el punto cambia);
    - cambiar la carpeta en Almacenamiento y comprobar en Biblioteca que la lista es la de la nueva carpeta;
    - estrechar la ventana por debajo del punto de apilado (la subnavegación pasa arriba en fila y hay un solo scroll).
  - [x] T8.4 **Comparación a ojo con la maqueta.** Para cada zona se anota "igual" o la diferencia:
    - barra lateral principal intacta;
    - subnavegación con borde derecho y `h1` arriba;
    - apartado activo con fondo y negrita;
    - puntos de estado;
    - cabecera del panel (`h2` + frase gris);
    - tarjeta de estado con la acción a la derecha;
    - chips de hardware;
    - rejilla de backends en 2 columnas con la marcada resaltada;
    - pie con borde;
    - tarjeta del token con "Borrar token" en rojo;
    - campo y "Guardar";
    - tarjeta de carpeta con la ruta en monoespaciada;
    - Acerca de.
  - [x] T8.5 Teclado y foco: todo se alcanza con Tab, en un orden lógico (subnavegación → panel), con el anillo de foco visible en botones, radios e input.
  - [ ] T8.6 (no hecho; ver Resultado) En `tauri build --debug --no-bundle` (CSP activa): 0 avisos de CSP en la consola del webview al recorrer los cuatro apartados.
- **Tests unitarios:** los de T3–T7 que cambie T8.2. La verificación es manual y su resultado se anota en este plan.
- **Resultado (2026-12-07):**
  - **Verificación en `tauri dev`:** el usuario comparó los cuatro apartados con la maqueta y probó el funcionamiento y el teclado (T8.1, T8.3, T8.4 y T8.5). Respuesta: «todo bien». No hay diferencias que ajustar, así que T8.2 no cambia código.
  - **T8.6:** no se hizo el recorrido en `tauri build --debug --no-bundle`. La CSP queda cubierta por los tests `*_sin_style` de cada componente y por `sin_hex_fuera_de_root`.
  - **Hallazgo menor de la revisión de T6:** `campo_de_token_tactil` no comprueba `border-radius` ni `flex`. Pasa a una issue para después del MVP.

## Fuera de alcance

- Cambios en `App.svelte`, `navigation.ts`, la barra lateral principal (`nav`, `nav button`, `.shell`) y la regla `main` de `app.css`.
- Cambios en Rust o en comandos Tauri: todo lo que pinta la vista ya llega por los comandos actuales (`runtime_*`, `hf_token_*`, `library_models_dir`, `library_set_models_dir`, `app_info`).
- Recordar el apartado activo al salir de Ajustes y volver, o abrir Ajustes directamente en un apartado desde otra vista (p. ej. "Ir a Ajustes" de Ejecutar abre siempre llama.cpp).
- Patrón de pestañas ARIA (`tablist`/`tab`/`tabpanel`) con navegación por flechas entre apartados.
- Enviar el token con Enter (formulario) o mostrar y ocultar el token.
- Un enlace desde la Biblioteca a Ajustes › Almacenamiento (Pregunta abierta 4).
- Mover los modelos existentes al cambiar de carpeta (sigue la nota actual).
- Ajustes nuevos (tema, idioma, actualizaciones de la app, telemetría…).

## Riesgos

| Riesgo | Mitigación |
|---|---|
| El `nav` de la subnavegación hereda los estilos de elemento `nav` de `app.css` (ancho de 12 rem, fondo y padding) | `.settings-nav` los anula explícitamente (`subnavegacion_anula_el_nav_global`) y `.settings-nav button[aria-current]` gana por especificidad; se comprueba a ojo en T8.4. |
| Una regla de `settings.css` con `display` anula el atributo `hidden` y se ven los cuatro paneles | `.settings-section` no declara `display` y `.settings-section[hidden] { display: none }` (`seccion_oculta_de_verdad`); `ajustes_cambia_de_apartado` comprueba `hidden`. |
| Choque de clases globales (`.chip` de biblioteca, `.status-*` de descargas) según el orden de navegación | Todas las clases de `settings.css` llevan el prefijo `settings-` o `models-dir` (`ajustes_clases_con_prefijo`). |
| Perder el estado de la instalación al cambiar de apartado | Paneles siempre montados con `hidden` (D1); `ajustes_conserva_la_instalacion_al_cambiar`. |
| Quitar el selector de la Biblioteca deja de refrescar la lista tras cambiar la carpeta | La Biblioteca se vuelve a montar al entrar y recarga; `cambiar_directorio_en_ajustes_recarga_la_biblioteca` en `App.test.ts`. |
| El punto de estado solo transmite información por color | Descripción accesible con el texto del estado (`aria-describedby`) y el texto completo en la tarjeta de cada panel; contraste ≥ 3 de los puntos. |
| Los textos ocultos de descripción entran en el nombre del botón y rompen la navegación por nombre (`App.test.ts`, tests de la vista) | El `span.visually-hidden` va fuera del botón; `ajustes_subnavegacion_en_orden` exige nombres exactos. |
| Mover `.visually-hidden` a `app.css` cambia el Chat | Mismas declaraciones; `vista_chat_mensaje_con_etiqueta_oculta` sigue en verde y `visually_hidden_en_app_css` fija la regla. |
| Eliminar `describeHardware` o `describeStatus` deja algún uso sin migrar | `npm run check` (tipos) en el gate falla con cualquier import roto; `grep` en la revisión. |
| La maqueta no es accesible para el planner y algún detalle no coincide | Los valores propuestos se fijan con tests y T8 recoge las diferencias con el usuario antes de cerrar. |

## Preguntas abiertas

1. **Ubicación de `ModelsDirPicker`.** **Propuesta:** moverlo solo a Ajustes › Almacenamiento y quitarlo de Biblioteca (D7: un juego de textos, sin choques de CSS global y con el refresco garantizado al remontar Biblioteca). Alternativa: dejarlo en los dos sitios con los textos nuevos. En ese caso, las reglas `.models-dir*` irían a `app.css` como base compartida y la Biblioteca mantendría `cambiar_el_directorio_recarga_la_lista`.
2. **Maqueta.** El planner no ha podido abrir el artefacto. Hay que confirmar o corregir en T8: las cuatro frases descriptivas de D2, el texto de Acerca de (D8), la nota del token (D6), "Carpeta personalizada" para un directorio no predeterminado (D7), y el punto a la derecha de la etiqueta (D3).
3. **Colores de los puntos.** **Propuesta:** "Sin token" en gris (no es un problema: los modelos públicos no lo necesitan), "No instalado" y "Sin verificar" en ámbar, y "Binario no encontrado" y "Token no válido" en rojo. Alternativa: "Sin token" en ámbar.
4. **Aviso en la Biblioteca.** Al quitar el selector, ¿se añade un texto o enlace "Cambia la carpeta en Ajustes › Almacenamiento" en la Biblioteca? **Propuesta:** no en este plan. Exigiría que Ajustes acepte un apartado inicial desde fuera (cambio en `App.svelte`).
5. **Apartado al volver a Ajustes.** **Propuesta:** siempre llama.cpp (el estado vive en la vista, que se desmonta al salir). Alternativa: recordarlo en un store de módulo.
6. **Texto de la pista de backends.** La descripción del encargo usa comillas «», pero el texto actual usa comillas rectas (`'Pulsa "Buscar actualizaciones"…'`). **Propuesta:** mantener el texto actual sin cambios para no tocar `backend_hint_sin_consultar` ni la descripción accesible.
