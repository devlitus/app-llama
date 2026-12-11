# 024 — Menores acumulados de la UI

- **Tipo:** chore
- **Estado:** aprobado
- **Rama:** chore/024-menores-ui
- **Fase del roadmap:** posterior al MVP ([docs/MVP.md](../MVP.md), funcionalidades A–E). Resuelve los hallazgos `minor` que los reviewers dejaron en issues etiquetadas `[ui]` y que la regla de menores aplazaba hasta completar el MVP. Solo toca `ui/` (Svelte/TS, CSS y tests). No cambia comandos Tauri ni código Rust.

## Objetivo

Que la interfaz deje de mostrar datos engañosos o estados colgados (números mal redondeados, «Cargando perfil…» eterno, consola entera en rojo, temperatura redondeada, «Sin token» mientras carga) y que los tests de la UI protejan de verdad lo que dicen proteger. Al terminar, las 54 issues `[ui]` abiertas quedan cerradas: resueltas o justificadas.

## Contexto

### Issues revisadas

El orchestrator pasó las 54 issues abiertas con prefijo `[ui]` o `ui:`. Se comprobó cada una contra el código de `main` (commit `283b83e`). Las que planes posteriores ya resolvieron o dejaron obsoletas se cierran sin cambios (tabla siguiente). Las vigentes se agrupan en 15 tareas por área. Cada tarea lista las issues que cierra (`Closes #N`) para que el commit o el PR las cierre.

### Issues que se proponen cerrar sin cambios

| Issue | Motivo (comprobado en `main`) |
|---|---|
| #47 | `formatDate` ya no existe en `ui/src/lib/hf/view-model.ts`: la ficha del plan 012 dejó de mostrar fechas. No queda ningún `DateTimeFormat` en `ui/src`. |
| #53 | La fila recomendada ya tiene estilo propio: `.explore-detail tr.recommended td { border-color: var(--color-accent) }` en `ui/src/lib/hf/explore.css:285`, cubierto por `ficha_recommended_highlight`. |
| #54 | Ya no hay botón «Volver»: desde el plan 012, Explorar es lista y detalle a la vez (`Explore.svelte`), así que la lista no se desmonta ni pierde el foco. |
| #55 | Resuelta en el plan 006. La revisión sale del backend (`detail.revision`, `ModelDetail.svelte:68`), `downloadsEnqueueHf` recibe el mismo `DownloadRequest` y el camino de `download()` lo prueban `variant_row_envia_revision_de_la_ficha` y el test de `Explore.test.ts:382`. Ya no existe `DEFAULT_REVISION`. |
| #205 | `chat_punto_de_apilado` ya incluye `expect(chat.maxWidthRem).toBe(42.75)` (`theme.test.ts:766`): con el bloque borrado, `NaN` no pasa. |
| #207 | `ui/src/lib/chat/state.test.ts` ya termina en `});` con un solo salto de línea final. |
| #212 | `.context-bar`, `::-webkit-progress-bar`, `::-webkit-progress-value` y `::-moz-progress-bar` declaran `border-radius: 999px` (`chat.css:172-193`), fijado por `barra_de_contexto_redondeada`. |

Puntos sueltos de issues vigentes que también quedan obsoletos (se dicen en el comentario de cierre de su issue):

- **#48.1:** depende de `formatDate`, que ya no existe (ver #47).
- **#109.4** (`<table>` sin nombre) y **#110.6** (`<th>` «Acciones», nombres repetidos): la tabla y `ModelRow` desaparecieron en el plan 015. La lista es `ul aria-label="Modelos"` y cada botón lleva el nombre del modelo (`revealLabel`, `deleteLabel`).
- **#110.7:** la línea con dos props ya no existe.
- **#128.3** (`.badge` global): `.badge` es ahora una clase base compartida a propósito (insignias de Explorar y del chat). `app_css_sin_variantes_de_insignia_de_ejecutar` exige que siga en `app.css`.
- **#181.1:** la sangría del `import type { LibraryEntry }` ya es de 2 espacios. Sigue vigente el orden de los imports (#181.2).
- **#184.2:** pide corregir la redacción del plan 015, que está cerrado. Los planes cerrados no se editan, así que se deja anotado en el cierre de la issue.
- **#94:** `DownloadItem.svelte` ya no existe. Los dos hallazgos siguen vigentes en su nuevo sitio: `bytesOnDisk` en `ui/src/lib/downloads/view-model.ts:64` y `actionError` en `FocusedDownload.svelte`, `QueueItem.svelte` y `FailureNotice.svelte`.

### API externa verificada (para #129)

Formato del prefijo de log de llama.cpp (`common/log.cpp` en `master`, consultado el 2026-12-11):
- Marca de tiempo opcional `M.ss.mmm.uuu` (`%d.%02d.%03d.%03d`) seguida de un espacio.
- Letra de nivel opcional `I`, `W`, `E` o `D` seguida de un espacio. Las líneas de continuación (`CONT`) no llevan letra.
- Prefijo y marca de tiempo se activan con `--log-prefix` y `--log-timestamps`. Los colores ANSI solo salen si la salida es un terminal (`--log-colors auto`), y por una tubería no lo es.
- La verificación manual del plan 008 vio líneas como `0.04.168 I srv server_run_i: model loaded` (marca de tres grupos). El analizador acepta marcas de tres y de cuatro grupos, o ninguna.

### Restricciones heredadas (memoria larga)

- **csp-estricta:** sin atributo `style=`; colores solo con `var(--…)`, `transparent`, `currentColor` o `color-mix` de tokens; ningún hex fuera de `:root`. Los tests `*_sin_style` existentes siguen en verde.
- **fuera-de-alcance-respetado:** no se tocan Rust, `src-tauri`, `App.svelte`, `navigation.ts` ni las reglas `nav`, `.shell` y `main` de `app.css`. Tampoco se edita ningún plan cerrado.
- **aserto-debil / aserto-por-identidad:** asertos exactos (`toEqual` en listas, `toBe` en identidad, texto exacto, número exacto de llamadas IPC). Nada de `toBeGreaterThan(0)` ni `toBeTruthy()` sobre elementos.
- **condicion-sin-test / reserva-sin-test:** cada rama nueva (nivel de log, fallo de carga, estado «Comprobando…», reintento de búsqueda o de página, validación por campo) tiene su test.
- **tdd-verificado-por-mutacion:** en los tests que cubren código ya correcto (#209, #214, #206, #51, #93, #109.1), el developer comprueba que el test falla al quitar la línea protegida y lo anota en su sesión.
- **R2:** prohibidos `eslint-disable`, `@ts-ignore`, `.skip(` y `.only(`.
- **R3:** sin red ni reloj real. IPC con `mockIPC` o `mockTauri`; frames y promesas con dobles deterministas.

## Criterios de aceptación

- **CA1 — Números sin saltos de unidad.** Dado un contador, una velocidad o un tamaño que al redondear alcanza el umbral de la unidad siguiente, cuando se formatea, entonces sale en la unidad siguiente:
  - `formatCount(999_960)` → `"1 M"`;
  - `formatMetrics({predicted_n: 997, predicted_ms: 100000, …})` → `"997 tok · 10 tok/s · 100,0 s"`;
  - `formatParams(999_500_000)` → `"1,0 B"`;
  - `formatBytes(1_048_575)` → `"1,0 MiB"`.
- **CA2 — Perfil que no carga.** Dado un modelo elegido en Ejecutar, cuando `profile_get` falla, entonces el panel muestra «No se pudo cargar el perfil» con un botón «Reintentar» (no «Cargando perfil…»). Al pulsarlo, `profile_get` se llama una vez más.
- **CA3 — Campo numérico bajo el selector.** Dado «número» en «Capas en GPU» o en «Hilos», cuando se pinta el campo extra, entonces lleva la clase `profile-number`, `run.css` le da `grid-column: 2` y su descripción accesible es el error de su campo, si lo hay.
- **CA4 — Validación local del perfil.** Dado un campo entero vacío o con decimales (`ctx_size`, `batch_size`, `port`, capas, hilos), o un campo decimal vacío (`temperature`, `top_p`), cuando se pulsa «Guardar perfil», entonces no se llama a `profile_save` y el error aparece junto al campo («Introduce un número entero» o «Introduce un número»).
- **CA5 — Selector bloqueado al guardar.** Dado un `profile_save` en curso, cuando se mira el selector «Modelo», entonces está deshabilitado. Se rehabilita al resolverse.
- **CA6 — Consola por nivel.** Dadas líneas de `llama-server` en stderr, cuando la consola las pinta, entonces:
  - las de nivel `E` llevan `log-error` (`--color-danger`);
  - las de nivel `W` llevan `log-warning` (`--color-warning-text`);
  - las de nivel `I` y `D` no llevan clase de tono;
  - las líneas sin nivel usan el stream como respaldo (stderr → `log-error`).
  
  Al cambiar el filtro de la consola no hay ninguna llamada IPC nueva.
- **CA7 — Temperatura fiel al perfil.** Dado un perfil con temperatura 0,75, cuando se abre el inspector del chat, entonces la etiqueta dice «0,75 (perfil)» y el deslizador vale `0.75`, con `step="0.05"`. El reducer redondea la sobrescritura a pasos de 0,05.
- **CA8 — Deslizadores con nombre estable.** Dados los deslizadores de Muestreo, cuando se consulta su nombre accesible, entonces es exactamente «Temperatura» y «Máx. tokens», sin el valor. La temperatura lleva `aria-valuetext` en formato es-ES (`"0,8"`).
- **CA9 — Reintentar exacto en Explorar.** Dado un fallo de búsqueda, cuando se pulsa «Reintentar», entonces se repite la búsqueda con el texto y el orden que fallaron, y el campo vuelve a mostrar ese texto. Dado un fallo de «Cargar más», cuando se pulsa «Reintentar», entonces se pide la misma URL de página y se conservan los resultados ya cargados.
- **CA10 — Estado del token honesto.** Dado `hf_token_status` sin responder, cuando se abre Hugging Face en Ajustes, entonces la tarjeta dice «Comprobando…». Si falla, dice «No se pudo comprobar el token» junto a la alerta. Si el usuario guarda o borra antes de que llegue la respuesta inicial, esa respuesta tardía se ignora. Intro en el campo guarda el token.
- **CA11 — Biblioteca sin foco perdido ni avisos borrados.**
  - Si el modelo abierto desaparece, el foco va al `h1` «Biblioteca».
  - Un segundo clic en «Borrar» durante un borrado no llama otra vez a `library_delete`.
  - Si falla el diálogo de confirmación, se avisa.
  - Un aviso de borrado parcial y un fallo al escuchar `downloads://state` no se borran al recargar la lista.
- **CA12 — Accesibilidad de importar.** Dado el panel de importación, cuando se elige un fichero, entonces las opciones forman un `group` cuyo nombre es la pregunta, y el botón se llama «Cancelar importación». La barra de copia tiene el nombre «Progreso de la importación».
- **CA13 — Descargas coherentes.**
  - El error de una orden desaparece cuando llega un snapshot con `version` mayor.
  - Una versión vieja devuelve el mismo array (`toBe`).
  - Si uno de los dos `listen` falla, el otro se libera.
  - Un `stop()` justo después de suscribirse descarta la lista que llegue tarde.
- **CA14 — Chat robusto.**
  - Un código de error desconocido llega como `kind: "Ipc"`.
  - `isErrorPayload({code: 5, message: "x"})` es `false`.
  - El reducer devuelve el mismo objeto si no cambia nada (prompt igual, nueva conversación sobre estado vacío).
  - Un Enter con `keyCode` 229 no envía.
  - Los enlaces `//…`, `<javascript:…>` y con escape `%` inválido no se pintan como enlace.
- **CA15 — Tests de CSS que protegen.**
  - `ruleSelectors` entra en `@container` y `@media`.
  - Los tests de la biblioteca ignoran comentarios CSS.
  - `celdas_sin_display_propio` falla si una celda usa clases dinámicas.
  - Los tokens de radio y fuente se comprueban con independencia del espaciado.
  - Hay asertos de: `align-items` de Explorar; radio y `flex` del campo del token; botones y cabeceras de Ajustes; unicidad de `.run-status-*`; contraste de la píldora de estado (≥ 4,5:1); `run.css` sin `align-items: stretch` y con `scrollbar-gutter` documentado.
- **CA16 — Gate en verde.** Dado el final de cada tarea, cuando se ejecuta `node scripts/quality-gate.mjs`, entonces termina con código 0.

## Tareas

Orden: primero los fallos que ve el usuario (T1–T10) y después los tests y la limpieza (T11–T15). Una issue repartida entre varias tareas se cierra en la última. Las anteriores la citan como «parcial».

### T1 — Formato de números sin saltos de unidad
- **Ficheros/módulos:** `ui/src/lib/hf/view-model.ts`, `ui/src/lib/chat/format.ts`, `ui/src/lib/library/format.ts`, `ui/src/lib/downloads/format.ts` y sus `*.test.ts`.
- **Depende de:** —
- **Cubre:** CA1
- **Issues:** Closes #46, Closes #210 · parcial #109 (formatParams) · parcial #93 (formatBytes)
- **Subtareas:**
  - [x] T1.1 `formatCount`: decidir la escala con el valor ya redondeado a un decimal en miles. Si `Math.round(count / 100) >= 10_000`, pasa a «M».
  - [x] T1.2 `formatMetrics`/`formatSpeed`: redondear la velocidad a un decimal antes de compararla con el umbral de 10.
  - [x] T1.3 `formatParams`: pasar a «B» cuando `Math.round(count / 1e6) >= 1000`.
  - [x] T1.4 `formatBytes`: tras dividir, si el valor redondeado a un decimal llega a 1024 y hay unidad mayor, subir de unidad. GiB sigue siendo la unidad máxima.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `format_count_umbral_de_millon` | `formatCount(999_960)`, `formatCount(999_950)`, `formatCount(999_949)` | `"1 M"`, `"1 M"`, `"999,9 mil"` |
  | `format_count_millon_exacto` | `formatCount(1_000_000)` | `"1 M"` |
  | `formato_metricas_umbral_de_diez` | `predicted_n` 997, `predicted_ms` 100000 | `"997 tok · 10 tok/s · 100,0 s"` |
  | `formato_metricas_bajo_el_umbral` | `predicted_n` 994, `predicted_ms` 100000 | `"994 tok · 9,9 tok/s · 100,0 s"` |
  | `format_params_umbral_de_millardo` | `999_500_000`, `999_499_999` | `"1,0 B"`, `"999 M"` |
  | `format_bytes_sube_de_unidad_al_redondear` | `1_048_575`, `1_073_741_823` | `"1,0 MiB"`, `"1,0 GiB"` |
  | `format_bytes_sin_salto_justo_debajo` | `1_047_552` (1023 KiB), `1023` | `"1023,0 KiB"`, `"1023 B"` |
  | `format_bytes_gib_es_la_unidad_maxima` | `1024 ** 4` | `"1024,0 GiB"` |

### T2 — Ejecutar: panel de perfil con fallo de carga, campo extra colocado y selector bloqueado
- **Ficheros/módulos:** `ui/src/views/Run.svelte`, `ui/src/lib/server/ProfilePanel.svelte`, `ui/src/lib/server/ProfileForm.svelte`, `ui/src/lib/server/RunBar.svelte`, `ui/src/lib/server/run.css`, `ProfilePanel.test.ts`, `RunBar.test.ts`, `ui/src/views/Run.test.ts`, `ui/src/theme.test.ts`.
- **Depende de:** —
- **Cubre:** CA2, CA3 (colocación), CA5
- **Issues:** Closes #202, Closes #201 · parcial #128 (selector durante el guardado)
- **Subtareas:**
  - [x] T2.1 `Run.svelte`: estado `profileLoadFailed`. Se pone a `true` en el `catch` de `loadProfile` si la petición es la última, y a `false` al elegir modelo y al cargar con éxito. Nueva función `retryProfile()` que vuelve a llamar a `loadProfile(profileGet)`.
  - [x] T2.2 `ProfilePanel.svelte`: props `loadFailed: boolean` y `onRetry: () => void`. Con modelo elegido, `draft === null` y `loadFailed`, pinta `p.empty-state` «No se pudo cargar el perfil» y un botón `button-secondary` «Reintentar».
  - [x] T2.3 `ProfileForm.svelte`: los inputs «Número de capas» y «Número de hilos» llevan `class="profile-number"`. En `run.css`, nueva regla `.profile-row .profile-number { grid-column: 2; }`.
  - [x] T2.4 `RunBar.svelte`: prop `modelLocked: boolean`, que deshabilita el `select#run-model`. `Run.svelte` pasa `modelLocked={profileBusy}`, y `selectModel` sale sin hacer nada si `profileBusy`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `panel_fallo_de_carga` | `ProfilePanel` con `modelSelected`, `draft: null`, `loadFailed: true` | Texto «No se pudo cargar el perfil» con clase `empty-state`; sin «Cargando perfil…»; un botón «Reintentar» que llama a `onRetry` 1 vez |
  | `panel_cargando` (ajuste) | `loadFailed: false`, `draft: null` | Sigue mostrando «Cargando perfil…» y ningún «Reintentar» |
  | `perfil_que_falla_ofrece_reintentar` | `Run`: `profile_get` rechaza `{code:"Io", message:"x"}` la 1.ª vez y devuelve `defaultProfile()` la 2.ª | Primero «No se pudo cargar el perfil» y alerta «x». Tras «Reintentar», `profile_get` lleva 2 llamadas y aparece «Guardar perfil» |
  | `panel_numero_extra_con_clase` | `draft` con `n_gpu_layers: {Exact: 10}` y `threads: 4` | Los inputs «Número de capas» y «Número de hilos» tienen la clase `profile-number` |
  | `numero_extra_en_la_columna_del_control` | `theme.test.ts`: `ruleBody(run.rest, ".profile-row .profile-number")` | Contiene `grid-column: 2` |
  | `selector_bloqueado_durante_el_guardado` | `Run`: `profile_save` con promesa pendiente | Selector «Modelo» `disabled`; tras resolver con `[]`, habilitado |
  | `barra_selector_bloqueado` | `RunBar` con `modelLocked: true` / `false` | `select#run-model` `disabled` / habilitado |

### T3 — Ejecutar: validación local de campos numéricos y descripción del campo extra
- **Ficheros/módulos:** `ui/src/lib/server/view-model.ts`, `ui/src/lib/server/ProfileForm.svelte`, `ui/src/views/Run.svelte`, `view-model.test.ts`, `ProfilePanel.test.ts`, `Run.test.ts`.
- **Depende de:** T2
- **Cubre:** CA3 (descripción), CA4
- **Issues:** Closes #128 (puntos 1, 2 y 4; el 3 está obsoleto)
- **Subtareas:**
  - [x] T3.1 `validateProfile(draft: ModelProfile): FieldError[]` en `server/view-model.ts`, en el orden del formulario:
    - Enteros (`Number.isInteger`): `ctx_size`, `n_gpu_layers` (solo si es `{Exact}`), `threads` (solo si no es `null`), `batch_size` y `port`. Motivo: «Introduce un número entero».
    - Decimales (`Number.isFinite`): `temperature` y `top_p`. Motivo: «Introduce un número».
    - Los rangos los sigue validando Rust.
  - [x] T3.2 `Run.svelte` `save()`: si `validateProfile` devuelve errores, se asignan a `fieldErrors` y no se llama a `profile_save`.
  - [x] T3.3 `ProfileForm.svelte`: los inputs «Número de capas» y «Número de hilos» reciben también el `aria-describedby` y el `aria-invalid` de su `Field`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `validar_perfil_valido` | `defaultProfile()` | `[]` |
  | `validar_entero_vacio` | `ctx_size: null` (forzado con un cast en el test) | `[{field:"ctx_size", reason:"Introduce un número entero"}]` |
  | `validar_entero_con_decimales` | `ctx_size: 1.5`, `port: 8080.5` | `[{field:"ctx_size",…}, {field:"port",…}]` en ese orden, con el motivo de entero |
  | `validar_capas_y_hilos_exactos` | `n_gpu_layers: {Exact: 2.5}`, `threads: 1.5` | Errores en `n_gpu_layers` y `threads`, en ese orden |
  | `validar_capas_auto_y_hilos_auto` | `n_gpu_layers: "Auto"`, `threads: null` | `[]` |
  | `validar_decimal_vacio` | `temperature: null`, `top_p: null` | `[{field:"temperature", reason:"Introduce un número"}, {field:"top_p", reason:"Introduce un número"}]` |
  | `guardar_con_campo_invalido_no_llama_al_backend` | `Run`: vaciar «Contexto» y pulsar «Guardar perfil» | 0 llamadas a `profile_save`; «Contexto» con descripción accesible «Introduce un número entero» y `aria-invalid="true"` |
  | `panel_error_en_numero_de_capas` | `ProfilePanel`: `n_gpu_layers: {Exact: 3}`, `errors: [{field:"n_gpu_layers", reason:"fuera de rango"}]` | «Número de capas» con descripción accesible «fuera de rango» y `aria-invalid="true"` |
  | `panel_error_en_numero_de_hilos` | Igual con `threads: 2` y el campo `threads` | «Número de hilos» con descripción «fuera de rango» |

### T4 — Ejecutar: consola coloreada por nivel y filtro sin IPC
- **Ficheros/módulos:** `ui/src/lib/server/view-model.ts`, `ui/src/lib/server/LogConsole.svelte`, `ui/src/lib/server/run.css`, `view-model.test.ts`, `ui/src/lib/server/api.test.ts`, `LogConsole.test.ts`, `ui/src/views/Run.test.ts`, `ui/src/theme.test.ts`.
- **Depende de:** —
- **Cubre:** CA6
- **Issues:** Closes #129, Closes #200, Closes #125
- **Subtareas:**
  - [x] T4.1 `logTone(line: LogLine): "error" | "warning" | "info"`:
    - Regex `^(?:\d+(?:\.\d+){2,3}\s+)?([IWED])\s`. `E` da `error`, `W` da `warning`, `I` y `D` dan `info`.
    - Sin coincidencia, se usa el stream: `Stderr` da `error` y `Stdout` da `info`.
  - [x] T4.2 `LogConsole.svelte`: la clase `stderr` se sustituye por `class:log-error` y `class:log-warning` según `logTone`. El filtro «Solo stderr» sigue filtrando por stream.
  - [x] T4.3 `run.css`: `.log-line.stderr` se sustituye por `.log-line.log-error { color: var(--color-danger) }` y `.log-line.log-warning { color: var(--color-warning-text) }`.
  - [x] T4.4 Test de 0 IPC al filtrar en `Run.test.ts`.
  - [x] T4.5 (#125) `log_hydrate_reemplaza` ya no prueba ningún reemplazo y duplica `merge_con_snapshot_vacio_conserva_las_recibidas`: se borra. Se añaden tests de IPC para todas las funciones de `ui/src/lib/server/api.ts` que hoy no tienen.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `tono_de_log_por_nivel` (`it.each`) | `"0.04.168 I srv server_run: model loaded"` Stderr; `"0.04.168.123 W aviso"` Stderr; `"1.02.003 E fallo"` Stdout; `"I srv sin marca"` Stderr; `"0.00.001 D depuración"` Stderr | `info`, `warning`, `error`, `info`, `info` |
  | `tono_de_log_sin_nivel_usa_el_stream` | `"main: loading model"` en Stderr y en Stdout | `error`, `info` |
  | `tono_de_log_no_confunde_palabras` | `"Iniciando servidor"` Stdout; `"Error al cargar"` Stdout | `info`, `info` (sin espacio tras la letra no hay nivel) |
  | `consola_colorea_por_nivel` | `LogConsole` con 4 líneas Stderr: nivel I, W, E y sin nivel | Clases: I → ni `log-error` ni `log-warning`; W → `log-warning`; E y sin nivel → `log-error` |
  | `filtro_solo_stderr` (ajuste) | Igual que hoy | Lista `["línea 1"]`; ya no se comprueba la clase `stderr` |
  | `filtrar_la_consola_no_llama_al_backend` | `Run` montado y asentado; se anota el número de llamadas; clic en «Solo stderr» y en «Todo» | El número de llamadas IPC no cambia |
  | `niveles_de_log_con_tokens` (sustituye a `stderr_con_token`) | `theme.test.ts`: `ruleBody(run.rest, …)` | `.log-line.log-error` contiene `color: var(--color-danger)`; `.log-line.log-warning` contiene `color: var(--color-warning-text)`; `.log-line.stderr` es `""` |
  | `contraste_niveles_de_log` | `--color-danger` y `--color-warning-text` sobre `--color-bg` | Las dos ≥ 4,5 |
  | `log_hydrate_reemplaza` | — | Se borra |
  | `api_comandos_del_perfil` (`it.each`) | `profileGet("m")`, `profileSave("m", defaultProfile())`, `profileReset("m")` | `calls` = `[["profile_get", {modelId:"m"}]]`, `[["profile_save", {modelId:"m", profile: defaultProfile()}]]`, `[["profile_reset", {modelId:"m"}]]` |
  | `api_comandos_del_servidor_sin_argumentos` (`it.each`) | `serverStop()`, `serverStatus()`, `serverLogs()` | `[["server_stop", {}]]`, `[["server_status", {}]]`, `[["server_logs", {}]]` |
  | `on_server_status_entrega_el_payload` | `onServerStatus(handler)`; `emit("server://status", {Ready:{port:8080}})` | `handler` llamado 1 vez con `{Ready:{port:8080}}` |

### T5 — Chat: temperatura en pasos de 0,05 y deslizadores accesibles
- **Ficheros/módulos:** `ui/src/lib/chat/format.ts`, `ui/src/lib/chat/state.ts`, `ui/src/lib/chat/ChatInspector.svelte`, `format.test.ts`, `state.test.ts`, `ChatInspector.test.ts`.
- **Depende de:** —
- **Cubre:** CA7, CA8
- **Issues:** Closes #215, Closes #216, Closes #214, Closes #206
- **Subtareas:**
  - [x] T5.1 Paso común de 0,05 (decisión por defecto, ver Preguntas abiertas):
    - `normalizeTemperature` redondea a `Math.round(v * 20) / 20` y acota a [0, 2].
    - El deslizador pasa a `step="0.05"`.
  - [x] T5.2 `formatTemperature(value)` en `format.ts`: es-ES con 1–2 decimales (`0.8` → `"0,8"`, `0.75` → `"0,75"`, `1` → `"1,0"`). `temperatureLabel` la usa.
  - [x] T5.3 Nombre accesible de los deslizadores:
    - El texto de cada etiqueta va en su propio `span` con id (`sampling-temperature-label`, `sampling-max-tokens-label`) y el `input` usa `aria-labelledby` con ese id.
    - La temperatura lleva `aria-valuetext={formatTemperature(temperatureSlider)}`.
  - [x] T5.4 Tests de «Restablecer» con solo máx. tokens y de «Iniciar en Ejecutar» con los 4 estados que no son `Ready`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `formato_temperatura` (`it.each`) | `0.8`, `0.75`, `1`, `0` | `"0,8"`, `"0,75"`, `"1,0"`, `"0,0"` |
  | `etiqueta_temperatura` (casos nuevos) | `(null, 0.75)`, `(0.75, 0.8)` | `"0,75 (perfil)"`, `"0,75"` |
  | `reducer_temperatura_en_pasos_de_005` (`it.each`) | `0.76`, `0.73`, `0.72` | `0.75`, `0.75`, `0.7` |
  | `reducer_temperatura_redondea` (sigue) | `0.7000000001` | `0.7` |
  | `inspector_deslizadores` (ajuste) | Modelo con temperatura 0,8 | Temperatura con `step="0.05"`; el resto como hoy |
  | `inspector_temperatura_del_perfil_con_dos_decimales` | `model.temperature: 0.75` | Deslizador con valor `"0.75"`; `span.sampling-value` = `"0,75 (perfil)"` |
  | `inspector_nombres_accesibles_estables` | Primero `temperature: null`, después `temperature: 0.75` y `maxTokens: 1024` | `getByRole("slider", {name: "Temperatura"})` y `{name: "Máx. tokens"}` existen en los dos casos; `aria-valuetext` de la temperatura `"0,8"` y después `"0,75"` |
  | `inspector_restablecer_con_solo_max_tokens` | `maxTokens: 1024`, `temperature: null` | Botón «Restablecer» presente |
  | `inspector_iniciar_en_ejecutar_sin_listo` (`it.each`, sustituye a `inspector_iniciar_en_ejecutar_con_carga`) | `Stopped`, `{Starting}`, `Stopping`, `{Error}` | Botón «Iniciar en Ejecutar» presente en los 4 |

### T6 — Explorar: «Reintentar» repite la operación fallida
- **Ficheros/módulos:** `ui/src/lib/hf/explore-state.svelte.ts`, `ui/src/views/Explore.svelte`, `explore-state.test.ts`, `ui/src/views/Explore.test.ts`, `ui/src/lib/hf/api.test.ts`.
- **Depende de:** —
- **Cubre:** CA9
- **Issues:** Closes #50, Closes #51, Closes #48 (punto 2; el 1 está obsoleto)
- **Subtareas:**
  - [x] T6.1 `ExploreState` guarda la última operación fallida:
    - Si falla una búsqueda, guarda `{kind: "search", query, sort}` con los valores con los que se lanzó.
    - Si falla «Cargar más», guarda `{kind: "loadMore"}`; `next` no cambia al fallar.
    - Se limpia al empezar otra operación. Una respuesta descartada por `generation` no la registra.
  - [x] T6.2 Método `retry()`:
    - Tras una búsqueda fallida, restaura `query` y `sort` y llama a `search()`.
    - Tras un «Cargar más» fallido, llama a `loadMore()`.
    - Sin fallo, no hace nada.
  - [x] T6.3 `Explore.svelte`: «Reintentar» llama a `explore.retry()`.
  - [x] T6.4 Tests de IPC de `hfTokenStatus` y `hfTokenDelete`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `explore_state_reintenta_la_busqueda_fallida` | `query="qwen"`, `search()` rechaza; `query="llama"`; `retry()` resuelve | La 2.ª llamada a `hf_search` es `{query:"qwen", sort:"downloads"}`; `query` vale `"qwen"`; `error` es `null` |
  | `explore_state_reintenta_la_pagina_fallida` | Búsqueda con `next:"u2"` y 1 item; `loadMore()` rechaza; `retry()` devuelve 1 item nuevo | `hf_search_next` recibe `{nextUrl:"u2"}` 2 veces; `hf_search` se llama 1 vez; `items` tiene los 2 items en orden |
  | `explore_state_reintentar_sin_fallo_no_hace_nada` | `retry()` sin fallo previo | 0 llamadas IPC |
  | `explore_state_busqueda_durante_carga_de_mas` | `loadMore()` pendiente; `search()`; se resuelve primero la búsqueda y luego la página vieja | `items` = solo los de la búsqueda; `loading` es `false` |
  | `explorar_reintentar_tras_cargar_mas` | Vista: «Cargar más» falla, se pulsa «Reintentar» | Se llama a `hf_search_next` y no a `hf_search`; se conservan las tarjetas anteriores |
  | `api_hf_token_status_invokes_command` | `hfTokenStatus()` | `calls` = `[["hf_token_status", {}]]` |
  | `api_hf_token_delete_invokes_command` | `hfTokenDelete()` | `calls` = `[["hf_token_delete", {}]]` |

### T7 — Ajustes: estado del token mientras carga o si falla, Intro guarda
- **Ficheros/módulos:** `ui/src/lib/hf/TokenSettings.svelte`, `ui/src/lib/hf/view-model.ts`, `TokenSettings.test.ts`, `ui/src/lib/hf/view-model.test.ts`, `ui/src/views/Settings.svelte`.
- **Depende de:** —
- **Cubre:** CA10
- **Issues:** Closes #56, Closes #57, Closes #221
- **Subtareas:**
  - [x] T7.1 Fase de carga `"loading" | "failed" | "ready"` en `TokenSettings`:
    - `loading` muestra «Comprobando…».
    - `failed` muestra «No se pudo comprobar el token» junto a la alerta de error que ya existe.
    - `ready` muestra `tokenStatusLabel(status)`, que pasa a recibir un `TokenStatus` no nulo.
    - En `loading` y `failed` no se ofrece «Borrar token» y la etiqueta del campo es «Token de acceso».
  - [x] T7.2 Si se completa un guardado o un borrado antes de que llegue la respuesta de `hf_token_status`, esa respuesta y su fallo se ignoran.
  - [x] T7.3 El campo y «Guardar» quedan dentro de un `<form class="settings-token-row">` con `onsubmit` que llama a `preventDefault` y a `submit()`. «Guardar» pasa a `type="submit"`.
  - [x] T7.4 `Settings.svelte`: `{@const dot = dots[section.id]}` en cada `{#each}` en lugar del `!` no nulo.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `token_comprobando_mientras_carga` | `hf_token_status` con promesa pendiente | Título «Comprobando…»; sin «Borrar token»; punto `settings-dot-neutral` |
  | `token_fallo_al_cargar` | `hf_token_status` rechaza `{code:"Secret", message:"Llavero bloqueado"}` | Título «No se pudo comprobar el token»; alerta «Llavero bloqueado» |
  | `token_respuesta_inicial_tardia_no_pisa` | Estado pendiente; se guarda `TOKEN` con éxito («ana»); después el estado resuelve `NO_TOKEN` | Sigue «Conectado como ana»; `onStatusChange.mock.calls` = `[[{present:true, user:"ana", invalid:false}]]` |
  | `token_se_reactiva_tras_guardado_fallido` | `hf_token_save` rechaza `{code:"Secret",…}` con token guardado | Tras la alerta, «Guardar» y «Borrar token» habilitados |
  | `token_se_reactiva_tras_borrado_fallido` | `hf_token_delete` rechaza | Tras la alerta, «Guardar» y «Borrar token» habilitados |
  | `token_intro_guarda` | Escribir `TOKEN` y `fireEvent.submit` del `form` | 1 llamada a `hf_token_save` con `{token: TOKEN}`; «Guardar» tiene `type="submit"` |
  | `token_avisa_del_estado_al_cargar` (ajuste) | `NO_TOKEN` | `expect(onStatusChange.mock.calls).toEqual([[NO_TOKEN]])` |
  | `token_status_label_cases` (ajuste) | Se quita el caso `null` | Los 4 casos restantes, sin cambios |
  | `ajustes_punto_de_token`, `ajustes_punto_de_runtime` (existentes) | Refactor `{@const}` | Siguen en verde, sin cambios |

### T8 — Biblioteca: foco, borrado único y errores que no se pisan
- **Ficheros/módulos:** `ui/src/views/Library.svelte`, `ui/src/views/Library.test.ts`.
- **Depende de:** T1 (cierra #109)
- **Cubre:** CA11
- **Issues:** Closes #184 (punto 1; el 2 queda anotado), Closes #109 (puntos 1 y 3; el 2 en T1, el 4 obsoleto) · parcial #110 (puntos 1–3)
- **Subtareas:**
  - [x] T8.1 Tres estados de error separados, cada uno en su propio `p.error-text role="alert"`:
    - `listError`: lo pone y lo limpia `load()`.
    - `actionError`: lo ponen abrir carpeta, borrar y confirmar, y se limpia al empezar la siguiente acción.
    - `listenError`: el fallo de `onDownloadState`, que no se limpia.
    - El estado vacío depende de `listError`.
  - [x] T8.2 `remove`: guarda `deletingId`. Si ya hay un borrado en curso, sale sin hacer nada. El rechazo de `confirmDelete` se captura y va a `actionError`.
  - [x] T8.3 Si `load()` deja `selectedId` en `null` porque el modelo abierto desapareció, se vacía `trigger`, se espera a `tick()` y se lleva el foco al `h1` (con `tabindex="-1"`).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `detalle_se_cierra_si_el_modelo_desaparece` (ampliado) | El modelo abierto desaparece al recargar | Además de lo actual: `document.activeElement` es el `h1` «Biblioteca» |
  | `borrar_dos_veces_solo_borra_una` | Confirmación «Borrar»; `library_delete` pendiente; 2 clics en «Borrar …» | `callsTo("library_delete")` tiene 1 elemento; diálogo pedido 1 vez |
  | `confirmacion_que_falla_avisa` | La ruta del diálogo lanza `{code:"Dialog", message:"No se pudo abrir el diálogo"}` | Alerta «No se pudo abrir el diálogo»; 0 llamadas a `library_delete` |
  | `aviso_de_borrado_parcial_sobrevive_a_recargas` | `library_delete` rechaza con `{code:"PartialDelete", message:"P"}`; después `downloads://state` Completed y la recarga va bien | La alerta «P» sigue visible; `library_list` se llama 3 veces |
  | `deja_de_escuchar_al_desmontar` (reescrito con `mockTauri`) | Montar, asentar, desmontar | `activeListeners("downloads://state")`: 1 antes y 0 después |
  | `fallo_al_escuchar_persiste_tras_cargar` | `plugin:event|listen` rechaza `{code:"Ipc", message:"Sin eventos"}`; `library_list` va bien | La alerta «Sin eventos» sigue tras pintarse la lista |
  | `error_de_accion_se_limpia_en_la_siguiente` | `library_reveal` falla y después va bien | La alerta aparece y luego desaparece |
  | `error_al_listar_se_muestra` y `borrado_parcial_muestra_error_y_recarga` (existentes) | — | Siguen en verde |

### T9 — Biblioteca: accesibilidad de importar y tests de tarjeta
- **Ficheros/módulos:** `ui/src/lib/library/ImportPanel.svelte`, `ImportPanel.test.ts`, `ui/src/lib/library/LibraryCard.test.ts`, `ui/src/views/Library.test.ts`, `ui/src/views/Library.svelte` (orden de imports).
- **Depende de:** T8
- **Cubre:** CA12
- **Issues:** Closes #110 (puntos 4 y 5), Closes #182, Closes #181, Closes #180, Closes #179
- **Subtareas:**
  - [x] T9.1 `div.import-choice`:
    - Lleva `role="group"` y `aria-labelledby` que apunta al `p` de la pregunta (con id `import-choice-question`).
    - El botón de cancelar pasa a «Cancelar importación».
  - [x] T9.2 El `<progress>` de la copia lleva `aria-label="Progreso de la importación"`.
  - [x] T9.3 Imports de componentes en orden alfabético en `Library.svelte` (`ImportPanel`, `LibraryCard`, `ModelDrawer`). Es un cambio de estilo: no tiene test propio y lo verifican `lint` y `check`.
  - [x] T9.4 Ajustes de tests de #179, #180 y #182.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `eleccion_agrupada` (ajuste) | Elegir `C:\m\x.gguf` | `getByRole("group", {name: "¿Cómo quieres importar «x.gguf»?"})` contiene los tres botones; botón «Cancelar importación» con clase `button-secondary` |
  | `cancelar_la_eleccion_de_modo_no_importa` (ajuste) | Clic en «Cancelar importación» | Sin `library_import`, como hoy |
  | `importar_copiando_muestra_progreso` (ajuste) | Progreso de copia | `getByRole("progressbar", {name: "Progreso de la importación"})` |
  | `tarjeta_seleccionar` (ajuste) | Clic en abrir | `onSelect` con `("C:\\models\\mistral-7b-Q4_K_M.gguf", open)` literal |
  | `tarjeta_iconos_ocultos` (ajuste) | `Ready` e `{Incomplete}` | Exactamente 2 y 3 `svg[aria-hidden="true"]`, y 0 `svg` sin `aria-hidden` |
  | `detalle_muestra_plantilla_de_chat` (ajuste) | `TEMPLATE = summaryFixture().chat_template` | Mismo resultado; sin literal duplicado |

### T10 — Descargas: error de orden ligado a la versión y store sin fugas
- **Ficheros/módulos:** `ui/src/lib/downloads/view-model.ts`, `ui/src/lib/downloads/store.svelte.ts`, `ui/src/lib/downloads/unit-actions.ts`, `FocusedDownload.svelte`, `QueueItem.svelte`, `FailureNotice.svelte` y sus tests, `store.test.ts`, `view-model.test.ts`.
- **Depende de:** T1 (cierra #93)
- **Cubre:** CA13
- **Issues:** Closes #94, Closes #93
- **Subtareas:**
  - [x] T10.1 `bytesOnDisk` suma por inclusión explícita: estados `Verified` o `Preexisting`.
  - [x] T10.2 El error de orden se guarda como `{ message, version }` con la `unit.version` del momento, y solo se pinta si `unit.version` sigue siendo la misma. Un helper puro en `unit-actions.ts` evita repetir la lógica en `FocusedDownload`, `QueueItem` y `FailureNotice`.
  - [x] T10.3 `applyState` devuelve el mismo `units` si la versión es vieja. Los tipos se ajustan a `readonly UnitView[]` donde haga falta, sin `as`.
  - [x] T10.4 `knownBefore` pasa de `SvelteSet` a un `ReadonlySet` creado por un helper puro en un `.ts` sin runas. Sin `eslint-disable`.
  - [x] T10.5 `start()` usa `Promise.allSettled`: si algún `listen` falla, libera los que se cumplieron y relanza el primer rechazo.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `bytes_en_disco_por_inclusion` | Ficheros `Verified` 10, `Preexisting` 20 y `Pending` 40; sin progreso | `mainProgress(unit).value` = 30 |
  | `error_de_orden_desaparece_con_snapshot_nuevo` (FocusedDownload) | «Pausar» falla con «X»; `rerender` con la misma unidad y `version + 1` | Primero alerta «X»; después ninguna alerta |
  | `error_de_orden_persiste_sin_snapshot_nuevo` (FocusedDownload) | «Pausar» falla; `rerender` con la misma `version` | La alerta «X» sigue |
  | `error_de_orden_desaparece_con_snapshot_nuevo` (QueueItem y FailureNotice) | Lo mismo con su orden («Pausar» y «Reintentar») | Igual |
  | `applyState_descarta_version_vieja` (ajuste) | Snapshot con versión menor | `expect(result).toBe(units)` |
  | `start_y_stop_tras_suscribirse_descarta_la_lista` | `downloads_list` pendiente; tras registrarse los oyentes, `stop()`; la lista resuelve `[snapshot(1,1)]` | `store.units` = `[]` |
  | `start_libera_el_oyente_si_el_otro_falla` | `mockIPC`: `listen` de `downloads://progress` rechaza y el de `downloads://state` devuelve el id 7 | `start()` rechaza con ese error; se llama 1 vez a `plugin:event|unlisten` con `eventId: 7` |

### T11 — Chat: reducer, store y modelo en marcha
- **Ficheros/módulos:** `ui/src/lib/chat/state.ts`, `ui/src/lib/chat/store.svelte.ts`, `state.test.ts`, `store.test.ts`, `running-model.test.ts`.
- **Depende de:** T5 (mismo `state.ts`)
- **Cubre:** CA14 (reducer)
- **Issues:** Closes #211, Closes #138, Closes #141, Closes #209
- **Subtareas:**
  - [x] T11.1 `finish` acepta `Pick<Msg, "state"> & Partial<Pick<Msg, "error" | "timings" | "finishReason">>`. Es un cambio solo de tipos: lo verifica `npm run check` y no lleva test nuevo.
  - [x] T11.2 Si no cambia nada, el reducer devuelve el mismo `state`:
    - `setSystemPrompt` con el mismo texto;
    - `newConversation` con `messages` vacío, `status: "idle"`, `activeRequestId: null` y `contextUsed: null`.
  - [x] T11.3 `ChatStore.state` pasa a `$state.raw<ChatState>(initialState)`. Es una optimización sin cambio observable: la cubren los tests de store y de la vista Chat que ya existen.
  - [x] T11.4 Tests de delta pendiente tras una nueva conversación y del `null` del `catch` de `RunningModel`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `reducer_prompt_igual_devuelve_el_mismo_estado` | Estado con `systemPrompt: "S"`; `setSystemPrompt("S")` | `toBe(state)` |
  | `reducer_prompt_distinto_devuelve_estado_nuevo` | `setSystemPrompt("T")` | `not.toBe(state)`; `systemPrompt` = `"T"` |
  | `reducer_nueva_conversacion_sobre_vacio_devuelve_el_mismo_estado` | `reduce(initialState, {type:"newConversation"})` | `toBe(initialState)` |
  | `reducer_nueva_conversacion_con_contexto_crea_estado` | Estado vacío con `contextUsed: 10` | `not.toBe`; `contextUsed` = `null` |
  | `store_chat_delta_pendiente_no_cruza_a_la_nueva_conversacion` | `send("Hola")`, `emit(0, Delta "x")` sin frame, `newConversation()`, `send("Otra")`, `runFrames()` | `messages[1].content` = `""` (asistente de la petición 1) |
  | `running_model_rechazo_tras_info_vuelve_a_null` | `fetch`: 1.ª llamada resuelve `INFO`, 2.ª rechaza; `sync(STARTING)`, flush, `sync(READY)`, flush | `info` es `INFO` tras el 1.er flush y `null` tras el 2.º |

### T12 — Chat: API, markdown y compositor
- **Ficheros/módulos:** `ui/src/lib/chat/api.ts`, `ui/src/lib/chat/types.ts`, `ui/src/lib/errors.ts`, `ui/src/lib/chat/markdown.ts`, `ui/src/lib/chat/Composer.svelte`, `api.test.ts`, `ui/src/lib/errors.test.ts`, `markdown.test.ts`, `ui/src/views/Chat.test.ts`.
- **Depende de:** —
- **Cubre:** CA14 (API, markdown, IME)
- **Issues:** Closes #140, Closes #139, Closes #144
- **Subtareas:**
  - [x] T12.1 `CHAT_ERROR_KINDS` (`as const`) en `types.ts`, con `ChatErrorKind` derivado de él. `toErrorEvent` usa `code` solo si está en la lista y, si no, `"Ipc"`.
  - [x] T12.2 `isErrorPayload` exige `typeof error.code === "string"`.
  - [x] T12.3 `cancel` devuelve `true` solo si `invoke` resuelve exactamente `true`.
  - [x] T12.4 `markdown.ts`:
    - Comentario en `decodeOrNull`: un escape inválido rechaza el enlace (falla en cerrado).
    - Se quita el `String(...)` sobrante.
  - [x] T12.5 `Composer.svelte`: tampoco se envía si `event.keyCode === 229`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `api_codigo_desconocido_es_ipc` | `invoke` rechaza `{code:"Nuevo", message:"m"}` | Evento `{type:"Error", kind:"Ipc", message:"m"}` |
  | `api_cancel_valor_no_booleano_es_false` | `invoke` resuelve `"x"` | `cancel(3)` resuelve `false` |
  | `error_payload_exige_code_texto` | `{code: 5, message: "x"}` | `isErrorPayload` → `false`; `errorMessage` → `"Ha ocurrido un error inesperado."` |
  | `bloquea_ruta_relativa_al_protocolo` | `"[x](//evil.com)"` | La salida no contiene `<a` |
  | `permite_enlace_con_espacio_codificado` | `"[x](https://e.com/a%20b)"` | Contiene `<a href="https://e.com/a%20b" rel="noopener noreferrer">x</a>` |
  | `bloquea_autolink_javascript` | `"<javascript:alert(1)>"` | No contiene `<a` |
  | `rechaza_enlace_con_escape_invalido` | `"[x](https://e.com/%FF)"` | No contiene `<a` |
  | `vista_chat_enter_de_ime_no_envia` | Texto «Hola»; `keyDown` Enter con `keyCode: 229` | `send` no se llama |
  | `vista_chat_enviar_deshabilitado_sin_texto` | Campo `""` y luego `"   "` | «Enviar» `disabled` en los dos casos |

### T13 — Ajustes y runtime: asertos exactos en tests
- **Ficheros/módulos:** `ui/src/lib/runtime/RuntimeSettings.test.ts`, `ui/src/lib/runtime/RuntimeSettings.svelte`, `ui/src/lib/runtime/view-model.test.ts`, `ui/src/views/Settings.test.ts`.
- **Depende de:** T7 (mismo `Settings`)
- **Cubre:** CA16
- **Issues:** Closes #223, Closes #218 · parcial #220 (punto 1)
- **Subtareas:**
  - [ ] T13.1 `radioNames()` devuelve el nombre accesible de cada radio (`toHaveAccessibleName` o el cálculo de Testing Library), no el texto del `span`.
  - [ ] T13.2 `runtime_backends_en_tarjetas`:
    - Compara la lista exacta de nombres accesibles.
    - Compara la lista exacta de descripciones accesibles, igual a las `hint` de `backendOptions(update)`.
  - [ ] T13.3 `runtime_settings_instalar_y_cancelar` busca «Descargando llama.cpp… 42 %» dentro de `.settings-progress`.
  - [ ] T13.4 `RuntimeSettings.svelte`: se sustituye `{#if status && action}` por un único derivado (`card`) que lleva `status` y `action`. Los tests actuales cubren la tarjeta.
  - [ ] T13.5 `managed(build, backend: Backend | null)`; `resumen_gestionado_sin_backend` llama a `managed(12780, null)` sin el `throw`.
  - [ ] T13.6 Se quita el aserto `root?.parentElement?.tagName` de `ajustes_dos_columnas`: el layout real lo comprueban los tests de `theme.test.ts`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `runtime_backends_en_tarjetas` (ajuste) | Actualización con CUDA 13.5, Vulkan y CPU | Nombres `["Automático", "CUDA 13.5", "Vulkan", "CPU"]`; descripciones = `backendOptions(update).map(o => o.hint)` |
  | `runtime_settings_aviso_backends` (ajuste) | Como hoy | `radioNames()` con nombres accesibles; mismas listas |
  | `runtime_settings_instalar_y_cancelar` (ajuste) | Progreso 42 | `within(.settings-progress).getByText("Descargando llama.cpp… 42 %")` |
  | `resumen_gestionado_sin_backend` (ajuste) | `managed(12780, null)` | `{title:"Instalado · b12780", detail:"gestionado"}` |
  | `ajustes_dos_columnas` (ajuste) | — | Sin el aserto del contenedor; el resto igual |

### T14 — theme.test.ts: helpers robustos y CSS de Vitest acotado
- **Ficheros/módulos:** `ui/src/theme.test.ts`, `ui/vite.config.ts`.
- **Depende de:** T2, T4 (tocan `run.css` y `theme.test.ts`)
- **Cubre:** CA15 (helpers)
- **Issues:** Closes #219, Closes #183, Closes #172, Closes #163, Closes #162
- **Subtareas:**
  - [ ] T14.1 `ruleSelectors` quita comentarios y entra en los bloques `@container` y `@media`: devuelve los selectores de dentro y nunca la cabecera de la at-rule.
  - [ ] T14.2 `biblioteca_reglas_clave_no_se_pisan` y `biblioteca_overflow_acotado` trabajan sobre el CSS sin comentarios: helper `withoutComments` o `ruleSelectors`/`selectorsDeclaringOverflow` sin comentarios.
  - [ ] T14.3 `celdas_sin_display_propio` añade un aserto: ninguna `<td` de `VariantRow.svelte` usa `class={` ni la directiva `class:`. Así la extracción literal no deja huecos.
  - [ ] T14.4 `tokens_de_radio_y_fuente_definidos` usa una regex tolerante a espacios: `--name\s*:\s*value\s*;`, con `value` escapado.
  - [ ] T14.5 `vite.config.ts`: `test.css.include: /\.css\?raw$/`. El developer comprueba que `theme.test.ts` sigue leyendo el CSS real y que pasan todos los tests. Si algún test de componente depende del CSS procesado, se deja como está y se anota el motivo en el cierre de #162 (ver Riesgos).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `rule_selectors_entra_en_at_rules` | `"@container c (max-width: 1rem) { nav { a: b; } .x { c: d; } } .y { e: f; }"` | `["nav", ".x", ".y"]` |
  | `rule_selectors_entra_en_media` | `"@media (min-width: 1px) { .a, .b { c: d; } }"` | `[".a", ".b"]` |
  | `rule_selectors_sin_comentarios` | `"/* nota */ .library-grid { a: b; }"` | `[".library-grid"]` |
  | `ajustes_no_toca_el_sidebar` (existente) | — | Sigue en verde y ahora ve `.settings`, primer selector del `@container` |
  | `biblioteca_reglas_clave_no_se_pisan` (ajuste) | — | Misma comprobación sobre CSS sin comentarios |
  | `celdas_con_clases_literales` | Código de `VariantRow.svelte` | 0 coincidencias de `<td[^>]*class=\{` y de `<td[^>]*class:` |
  | `tokens_de_radio_y_fuente_definidos` (ajuste) | `--radius-sm:8px;` y `--radius-sm :  8px ;` | Las dos formas se aceptan (test del helper con las dos cadenas) |

### T15 — Asertos de CSS que faltan y limpieza de run.css
- **Ficheros/módulos:** `ui/src/theme.test.ts`, `ui/src/lib/server/run.css`.
- **Depende de:** T14
- **Cubre:** CA15 (asertos)
- **Issues:** Closes #173, Closes #224, Closes #220 (punto 2), Closes #199, Closes #198, Closes #203
- **Subtareas:**
  - [ ] T15.1 `run.css`:
    - Se quita `align-items: stretch` de `.run-body`.
    - `scrollbar-gutter: stable` se queda en el bloque `@container` (evita el salto de anchura cuando aparece el scroll del apilado, como `.library-scroll`) y se fija con test.
  - [ ] T15.2 Asertos nuevos en `theme.test.ts` (tabla).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `explore_sin_scroll_exterior` (ajuste) | `.explore` | Contiene además `align-items: stretch` |
  | `campo_de_token_tactil` (ajuste) | `.settings-token-row input` | Contiene además `border-radius: var(--radius-sm)` y `flex: 1 1 14rem` |
  | `ajustes_botones_y_cabeceras` | `settings.rest` | `.settings-panel button` → `min-height: 44px`; `.settings-sidebar h1` → `font-size: 1.125rem` y `font-weight: 600`; `.settings-section-header h2` → `font-size: 1.25rem`; `.settings-section-description` → `color: var(--color-text-muted)` |
  | `tonos_de_estado_unicos` | `ruleSelectors(run.rest)` | Cada `.run-status-neutral`, `-busy`, `-success` y `-error` aparece exactamente 1 vez |
  | `contraste_pildora_de_estado` | Porcentaje `p` leído de `.run-status` (`color-mix(in srgb, currentColor p%, transparent)`); tonos `--color-text-muted`, `--color-warning-text`, `--color-success-text`, `--color-danger` | Para cada tono: `contrastRatio(tono, mixSrgb(tono, surface, p)) >= 4.5` |
  | `ejecutar_sin_scroll_exterior` (ajuste) | `.run-body` | No contiene `align-items` |
  | `ejecutar_apilado_un_solo_scroll` (ajuste) | `.run-body` dentro del `@container` | Contiene `scrollbar-gutter: stable` |

## Fuera de alcance

- Cualquier cambio en Rust o en `src-tauri`. Por ejemplo, pasar `--log-prefix` a `llama-server` para garantizar la letra de nivel: T4 funciona con y sin prefijo.
- Editar planes cerrados (#184.2).
- Cambiar el contrato de `profile_save` o los rangos que valida Rust. T3 solo valida tipo (entero o número).
- Recordar entre sesiones la última operación de Explorar o la temperatura del inspector.
- Rediseñar vistas o cambiar tokens de color.
- Las issues `[ui]` abiertas después de esta lista y las que no son de UI.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Acotar `test.css.include` a `?raw` (T14.5) puede vaciar el CSS que lee `theme.test.ts` o romper tests que dependen del CSS procesado. | El developer ejecuta toda la suite con el cambio. Si algo falla, revierte solo esa línea y cierra #162 con el motivo. El resto de T14 no depende de ello. |
| `ruleSelectors` ampliado (T14.1) cambia lo que ven `ejecutar_no_toca_el_sidebar` y `ajustes_clases_con_prefijo`: pueden aflorar selectores del `@container` que hoy no se comprueban. | Es el objetivo de #219. Si aflora un selector sin prefijo, se corrige el CSS en la misma tarea y se anota en la sesión. |
| `contraste_pildora_de_estado` (T15) puede fallar con los tokens actuales. | Sería un fallo real de contraste. Se ajusta el porcentaje de `.run-status` (no los tokens) y se anota en la memoria de la tarea. |
| Separar `listError`, `actionError` y `listenError` (T8) puede mostrar dos alertas a la vez y romper los `findByRole("alert")` que esperan una sola. | Los tests existentes provocan un solo tipo de error. Si alguno ve dos, se cambia a `findAllByRole` con la lista exacta de textos. |
| Pasar la temperatura a pasos de 0,05 (T5) modifica la decisión D10 del plan 018. | Se deja como Pregunta abierta con valor por defecto. Si el usuario elige 0,1, T5 cambia el paso del perfil (`ProfileForm`, `step="0.1"`) en lugar del inspector. |
| `$state.raw` en el store del chat (T11) rompería una mutación profunda que hoy pase inadvertida. | `Chat.svelte` solo lee `store.state` (no hay `bind:`). Los tests de la vista Chat y del store cubren el flujo completo. |
| Un `keyCode` obsoleto puede generar avisos de `svelte-check`. | `svelte-check` no trata los obsoletos como error. Si el gate lo marcara, se usa `event.isComposing || event.key === "Process"` con el mismo test. |
| Planes paralelos (023, governance) tocan ficheros comunes. | El 024 solo toca `ui/` y `docs/plans/024-*`. El 023 es de governance y scripts. |

## Preguntas abiertas

Resueltas por el usuario el 2026-12-11 al aprobar el plan:

1. **Paso de la temperatura (#215):** 0,05 en el perfil, el inspector y el reducer. Sustituye la decisión D10 del plan 018.
2. **Textos del token (#56):** «Comprobando…» mientras carga y «No se pudo comprobar el token» si falla.
3. **Consola sin prefijo (#129):** las líneas sin letra de nivel que van por stderr siguen en rojo. Heredar el tono de la línea anterior queda fuera de este plan.
