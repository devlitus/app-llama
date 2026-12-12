# 025 — Menores acumulados de Hugging Face

- **Tipo:** chore
- **Estado:** en curso
- **Rama:** chore/025-menores-hf
- **Fase del roadmap:** posterior al MVP ([docs/MVP.md](../MVP.md), funcionalidades A–E). Resuelve los hallazgos `minor` que los reviewers dejaron en issues `[hf]` (planes 005, 006 y 012) y que la regla de menores aplazaba hasta completar el MVP. Toca `crates/core/src/hf/`, `crates/core/src/download/{request,split}.rs`, el comando `hf_token_delete` de `src-tauri` y `ui/src/lib/hf/`, `ui/src/views/Explore.*`.

## Objetivo

Que guardar o borrar el token de Hugging Face no deje el llavero y la memoria en desacuerdo ni bloquee el hilo async, que la UI y Rust acepten exactamente los mismos tokens pegados, y que el error de una descarga no aparezca sobre otro modelo. Al terminar, las 17 issues `[hf]` abiertas quedan cerradas y los tests de hf protegen lo que dicen proteger.

## Contexto

### Issues revisadas

El orchestrator pasó las 17 issues abiertas con prefijo `[hf]`. Se comprobó cada una contra el código de `main` (commit `db219f7`). **Todas siguen vigentes**; ninguna se cierra sin cambios. Comprobación por issue:

| Issue | Estado en `main` |
|---|---|
| #35 | `search_next_computes_hints` (`service.rs:638`) monta `/api/models` sin `query_param`: pasaría aunque `search_next` ignorase el `cursor`. |
| #36 | `model_detail_incomplete_variant_no_fit` (`service.rs:525`) solo quita `MTP` y la parte 2 de BF16; el plan 005 pedía un árbol con **solo** la parte 1 de BF16 y `Q4_0`. |
| #37 | `const INFO_GGUF` va entre `use super::*` y los `use wiremock` (`client.rs:152`); `const WHOAMI` aparece suelto en `client.rs:198`. |
| #38 | `memory_store_with_token_starts_filled` (`token.rs:248`) solo comprueba `is_some()`. |
| #41 | `save_token` hace `store.set` y `replace_token` sin cerrojo; `delete_token` hace `store.delete` y `replace_token(None)`. Si `delete` se cuela entre los dos pasos de `save`, el llavero queda vacío y la memoria con token. |
| #42 | `HfService::new` degrada un fallo del almacén a «sin token» (`service.rs:80`); `token_status` lo propaga con `?` (`service.rs:107`). No está documentado ni probado. |
| #43 | El puerto cerrado se calcula tres veces: `closed_port_base` (`client.rs:231`), en línea en `client_maps_connection_refused` (`client.rs:512`) y en `status_network_error` (`service.rs:765`). |
| #45 | `store.get/set/delete` (llavero real, puede bloquear) se llaman en línea dentro de `token_status`, `save_token` (async) y `delete_token`, que invocan los comandos async de `src-tauri/src/commands/hf.rs`. |
| #58 | UI: `token.trim()` (JS) quita U+FEFF pero no U+0085. Rust: `str::trim` quita U+0085 pero no U+FEFF. Un token con NEL lo rechaza la UI y lo aceptaría Rust; uno con BOM solo pasa porque la UI recorta antes de enviar. |
| #65 | `parse_split_suffix` es `pub(crate)` pero solo la usa `quant.rs`; `strip_split_suffix` usa la versión laxa; `split.rs` no prueba el total 0 (`x-00001-of-00000.gguf`). |
| #89 | `unit_request_sha_laxo` (`request.rs:136`) solo prueba longitudes impares (63 y 65), que ya fallan por paridad; `revision_invalida` (`url.rs:366`) no prueba un commit de 40 hex en mayúsculas ni de 41 hex. |
| #164 | `view-model.test.ts` no tiene `split_repo_id_empty_side` (falta `""`), `result_subtitle_empty`, `result_subtitle_without_owner_with_arch` ni los datos de `search_row_label_*` del plan 012 (T2). |
| #165 | Nombres distintos de la tabla del plan 012 (`split_repo_id_author_and_name`, `…_first_slash_only`, `…_without_author`, `result_subtitle_author_and_architecture`, `…_omits_missing_parts`, `search_row_label_open_without_hint`, `…_with_hint_and_gated`) y doble línea en blanco en `view-model.test.ts:168-169`. |
| #166 | `memoryUsage`: no hay caso que distinga `round` de `ceil` (1 B con gpu 300), ni base unificada con gpu ≠ ram, ni `unified: true` con `gpu_bytes: null`. |
| #168 | `Explore.svelte` `enqueue` asigna `downloadError` en el `catch` aunque el usuario ya haya elegido otro modelo. |
| #169 | Ningún test fija que el detalle abierto se conserva tras una búsqueda nueva o un cambio de orden (decisión D2 del plan 012). `explorar_respuesta_tardia_ignorada` llama a `resolvers.get("a/open")?.(…)` sin comprobar que existe: si no se registrara, el test pasaría sin probar nada. |
| #171 | `ficha_sin_barra_si_presupuesto_desconocido` usa `fit: null`, así que el `meter` falta por el tono y no por `memoryUsage`. |

> Nota: el planner no tiene acceso a `gh`. El detalle de cada issue se tomó del resumen del orchestrator y del código. Si al abrir una issue el developer ve un punto extra no recogido aquí, lo apunta en su sesión y el orchestrator decide (ver Preguntas abiertas).

### Decisiones del plan

- **D1 — Cerrojo de escritura del token (#41).** `HfService` añade `token_write: tokio::sync::Mutex<()>`. `save_token` lo toma **después** de `whoami` (la red queda fuera del cerrojo) y lo suelta tras `replace_token`; `delete_token` lo toma alrededor de `store.delete` + `replace_token(None)`. Así «persistir + actualizar memoria» es atómico frente a la otra operación. `token_status` y `current_token` no lo toman: solo leen. Se elige `tokio::sync::Mutex` porque el cerrojo se mantiene a través del `await` de la tarea bloqueante (D2); un `std::sync::Mutex` no puede cruzar un `await`. Es la opción de menor riesgo: no cambia firmas públicas salvo `delete_token`, que pasa a `async` (D2).
- **D2 — Llavero fuera del hilo async (#45).** El almacén pasa a `Arc<dyn SecretStore + Send + Sync>` dentro del servicio. `HfService::new` sigue recibiendo `Box<…>` y lo convierte con `Arc::from`, así `production_state` no cambia. Un helper privado `async fn with_store<T>(&self, op: impl FnOnce(&dyn SecretStore) -> Result<T, HfError> + Send + 'static) -> Result<T, HfError>` ejecuta la operación con `tokio::task::spawn_blocking`. Un `JoinError` (pánico del almacén) se mapea a `HfError::Secret("la tarea del almacén terminó de forma inesperada")`, sin `unwrap` (R7). `delete_token` pasa a `async`; `hf_token_delete` añade `.await`. El `store.get()` de `HfService::new` sigue síncrono: se ejecuta una vez al montar el estado de Tauri, fuera de cualquier comando async (fuera de alcance).
- **D3 — Fallo del almacén: se documenta, no se unifica (#42).** Los dos comportamientos son intencionados y se mantienen: `new` no puede impedir que la app arranque, así que degrada a «sin token»; `token_status` es lo que consulta Ajustes y debe decir la verdad, así que propaga `HfError::Secret`. Se documenta en los dos doc comments y se fija con tests. La UI ya muestra un mensaje claro desde el plan 024 (T7): «No se pudo comprobar el token» con la alerta «No se pudo acceder al almacén seguro de credenciales» (`hf_error_message`, `commands/hf.rs:119`; test `token_fallo_al_cargar`). Unificar (degradar también en `token_status`) ocultaría un llavero roto tras un falso «Sin token».
- **D4 — Recorte común del token (#58).** Las dos capas recortan el mismo conjunto: espacios Unicode `White_Space` **más** U+FEFF (BOM). En JS es `\s` (que ya incluye U+FEFF) más U+0085; en Rust es `char::is_whitespace` (que ya incluye U+0085) más U+FEFF. Los dos conjuntos coinciden. Se acepta el BOM porque aparece al pegar desde algunos editores de Windows. En la UI, `trimToken` se exporta desde `view-model.ts` y lo usan `isValidTokenFormat` y `TokenSettings.submit`.
- **D5 — Error de alta ligado al modelo (#168).** `enqueue` guarda `selectedRepoId` al empezar y en el `catch` solo asigna `downloadError` si `selectedRepoId` sigue siendo el mismo. El éxito sigue navegando a Descargas como hoy (la descarga sí se encoló).
- **D6 — Helper común de puerto cerrado (#43).** Nuevo `crates/core/src/hf/test_support.rs` (`#[cfg(test)] mod test_support;` en `hf/mod.rs`) con `closed_port_base() -> Url`, construido sobre `crate::download::test_support::closed_port()` para no crear una cuarta copia.

### Restricciones heredadas (memoria larga)

- **aserto-debil / aserto-por-identidad:** asertos exactos (`assert_eq!` con el valor, `toEqual` en listas, texto exacto). Nada de `is_some()` ni `toBeTruthy()` cuando se puede comparar el valor.
- **fixture-distinto-del-plan:** los fixtures de #36 y de los tests de view-model siguen literalmente la tabla del plan 005/012 o de este plan; cualquier desviación se anota en la sesión.
- **condicion-sin-test / reserva-sin-test:** cada rama nueva (cerrojo, `JoinError`, descarte del error de alta, BOM y NEL) tiene su test.
- **tdd-verificado-por-mutacion:** en las tareas que solo añaden tests a código ya correcto (T1, T4 parte de tests, T5, T6 #169/#171), el developer comprueba que cada test nuevo falla al romper la línea que protege y lo anota en su sesión.
- **refactor-equivalente:** el cambio de `strip_split_suffix` (T4) no cambia el resultado de `extract_quant`; se justifica y se prueba.
- **R2:** prohibidos `#[allow]`, `#[ignore]`, `eslint-disable`, `@ts-ignore`, `.skip(`, `.only(`.
- **R3:** HTTP con `wiremock` local; sin reloj real (nada de `sleep` ni `tokio::time` real); concurrencia con canales y `yield_now`, sin esperas temporizadas.
- **R7:** sin `unwrap()`/`expect()` fuera de tests; `core` sigue sin depender de Tauri.

## Criterios de aceptación

- **CA1 — Tests de hf que discriminan.**
  - Dado `search_next` hacia `…/api/models?cursor=abc`, cuando el mock solo responde a `cursor=abc`, entonces el test pasa, y falla si `search_next` pidiera otra URL.
  - Dado un árbol con solo `BF16/…-00001-of-00002.gguf` y `Qwen3.8-27B-Q4_0.gguf`, cuando se pide la ficha con «RTX 4090 + 32 GiB», entonces `names` es `["Qwen3.8-27B-Q4_0", "BF16/Qwen3.8-27B-BF16"]`, la BF16 tiene `complete == false`, `fit == None` y `recommended == false`, y `Q4_0` es la recomendada.
  - `MemoryStore::with_token(token()).get()` devuelve un token con `expose() == raw_token()`.
  - `grep "TcpListener::bind" crates/core/src/hf` devuelve 0 líneas; los tres tests de red usan `closed_port_base()`.
  - En `client.rs`, todas las `const` de tests van después del último `use` del módulo `tests`.
- **CA2 — Escritura del token atómica.** Dado un `save_token` cuyo `store.set` está bloqueado, cuando se lanza `delete_token`, entonces `delete_token` no termina ni llama a `store.delete` hasta que `set` se libera. Al final, el almacén registra `["set", "delete"]`, `store.get()` es `None` y `current_token()` es `None`.
- **CA3 — Llavero fuera del hilo async.** Dado un almacén que anota el hilo de cada llamada, cuando se ejecutan `token_status`, `save_token` y `delete_token` en un runtime `current_thread`, entonces ninguna llamada al almacén ocurre en el hilo del test. Dado un almacén que entra en pánico, cuando se llama a `token_status`, entonces devuelve `Err(HfError::Secret(_))` y el test no aborta.
- **CA4 — Fallo del almacén documentado.** Dado `FailingStore`, cuando se llama a `token_status`, entonces devuelve `Err(HfError::Secret(_))` sin peticiones HTTP. Cuando se construye `HfService::new`, entonces arranca sin token (test existente). El payload de `HfError::Secret` es exactamente `{code: "Secret", message: "No se pudo acceder al almacén seguro de credenciales"}`. Los doc comments de `new` y `token_status` explican la diferencia.
- **CA5 — Mismo recorte en UI y Rust.** Dado `"\u{FEFF}" + token + "\u{0085}"` y `"\u{0085}" + token + "\u{FEFF}"`, cuando se valida en Rust (`HfToken::parse`) y en la UI (`isValidTokenFormat`), entonces los dos lo aceptan y el token resultante (Rust `expose()`, UI `trimToken`) es el token sin esos caracteres. Al guardar desde Ajustes, `hf_token_save` recibe el token recortado.
- **CA6 — Split y hashes estrictos.**
  - `parse_split_suffix` es privada de `quant.rs`; `strip_split_suffix` usa `parse_valid_split_suffix`; `extract_quant` da el mismo resultado que antes en todos los tests existentes.
  - `validate_parts(&["x-00001-of-00000.gguf"])` es `Ok(())` (fichero único) y `display_name("x-00001-of-00000.gguf")` es `"x-00001-of-00000"`.
  - Un sha256 de 62 o 66 hex se rechaza; un commit de 40 hex en mayúsculas y uno de 41 hex no son revisiones válidas.
- **CA7 — Tests de view-model alineados con el plan 012.** Los nombres de `view-model.test.ts` de `splitRepoId`, `resultSubtitle` y `searchRowLabel` son exactamente los de la tabla de T2 del plan 012, con sus datos, y no hay dos líneas en blanco seguidas. `memoryUsage` tiene casos para 1 B/gpu 300 → 0 %, base unificada con gpu ≠ ram y `unified: true` con `gpu_bytes: null`.
- **CA8 — Explorar sin errores cruzados.** Dado un alta de descarga pendiente para `a/open`, cuando el usuario elige `b/other` y después el alta falla, entonces no aparece ninguna alerta en el panel de detalle. Dado un detalle abierto, cuando se hace una búsqueda nueva o se cambia el orden, entonces el detalle sigue mostrando el mismo modelo sin volver a pedir `hf_model_detail`.
- **CA9 — Barra sin presupuesto.** Dada una variante con `fit: "Ram"` y `UNKNOWN_BUDGET`, cuando se pinta la ficha, entonces no hay ningún `meter`.
- **CA10 — Gate en verde.** Al final de cada tarea, `node scripts/quality-gate.mjs` termina con código 0.

## Tareas

Orden: primero los tests de Rust que comparten ficheros (T1), luego los cambios de comportamiento de Rust (T2, T3, T4) y por último la UI (T5, T6). Cada tarea lista las issues que cierra con `Closes #N` para el commit o el PR.

### T1 — Tests de hf: mocks estrictos, fixture del plan y helper de puerto cerrado
- **Ficheros/módulos:** `crates/core/src/hf/service.rs` (tests), `crates/core/src/hf/client.rs` (tests), `crates/core/src/hf/token.rs` (tests), `crates/core/src/hf/test_support.rs` (nuevo), `crates/core/src/hf/mod.rs`.
- **Depende de:** —
- **Cubre:** CA1
- **Issues:** Closes #35, Closes #36, Closes #37, Closes #38, Closes #43
- **Subtareas:**
  - [x] T1.1 (#35) `search_next_computes_hints`: el mock añade `.and(query_param("cursor", "abc"))` y el test comprueba que la única petición recibida tiene `url.query() == Some("cursor=abc")`.
  - [x] T1.2 (#36) `model_detail_incomplete_variant_no_fit`: el `retain` deja solo las entradas cuyo `path` es `BF16/Qwen3.8-27B-BF16-00001-of-00002.gguf` o `Qwen3.8-27B-Q4_0.gguf`. Se añade el aserto de `names`.
  - [x] T1.3 (#37) En `client.rs`, `INFO_GGUF`, `SEARCH_PAGE` y `WHOAMI` se agrupan después de los `use` del módulo `tests`.
  - [x] T1.4 (#38) `memory_store_with_token_starts_filled` compara `store.get().unwrap().unwrap().expose()` con `raw_token()`.
  - [x] T1.5 (#43) `hf/test_support.rs` con `pub(crate) fn closed_port_base() -> Url` (D6). Lo usan `whoami_network_error`, `client_maps_connection_refused` y `status_network_error`. Se borra el `closed_port_base` local de `client.rs` y el cálculo en línea.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `search_next_computes_hints` (ajuste) | Mock `/api/models` + `cursor=abc` con el elemento del 8B; `search_next` hacia `…/api/models?cursor=abc` | `hint.fit == Some(Gpu)`; 1 petición con `query() == Some("cursor=abc")` |
  | `model_detail_incomplete_variant_no_fit` (ajuste) | Árbol con solo BF16 parte 1 y `Q4_0`; `rtx_4090()` | `names == ["Qwen3.8-27B-Q4_0", "BF16/Qwen3.8-27B-BF16"]`; BF16 `complete == false`, `fit == None`, `recommended == false`; `recommended_names == ["Qwen3.8-27B-Q4_0"]` |
  | `memory_store_with_token_starts_filled` (ajuste) | `MemoryStore::with_token(token())` | `get()` → `expose() == raw_token()` |
  | `closed_port_base_rechaza_conexion` | `closed_port_base()` | Un `std::net::TcpStream::connect` a ese host y puerto devuelve `Err` |
  | `whoami_network_error`, `client_maps_connection_refused`, `status_network_error` (refactor) | Base de `closed_port_base()` | Siguen dando `HfError::Network` / `present_no_user(false)` |

### T2 — Token en el servicio: cerrojo común, llavero en `spawn_blocking` y fallo documentado
- **Ficheros/módulos:** `crates/core/src/hf/service.rs`, `crates/core/src/hf/token.rs` (stores de test), `src-tauri/src/commands/hf.rs`.
- **Depende de:** T1 (mismo módulo de tests de `service.rs`)
- **Cubre:** CA2, CA3, CA4
- **Issues:** Closes #41, Closes #42, Closes #45
- **Subtareas:**
  - [x] T2.1 (#45, D2) `store: Arc<dyn SecretStore + Send + Sync>`; `new` convierte el `Box` con `Arc::from`. Helper privado `with_store` con `spawn_blocking` y mapeo de `JoinError` a `HfError::Secret`. `token_status`, `save_token` y `delete_token` pasan por `with_store`.
  - [x] T2.2 (#41, D1) Campo `token_write: tokio::sync::Mutex<()>`. `save_token`: `parse` → `whoami` → lock → `with_store(set)` → `replace_token` → unlock. `delete_token` (ahora `async`): lock → `with_store(delete)` → `replace_token(None)` → unlock.
  - [x] T2.3 (#42, D3) Doc comment de `new`: «Si el almacén falla al leer, arranca sin token: un llavero roto no debe impedir abrir la app». Doc comment de `token_status`: «Propaga el fallo del almacén (`HfError::Secret`): Ajustes debe mostrar que no se pudo comprobar, no un falso "Sin token"».
  - [x] T2.4 `src-tauri/src/commands/hf.rs`: `hf_token_delete` hace `hf.service.delete_token().await`.
  - [x] T2.5 Stores de test en `token.rs` (o en `hf/test_support.rs`), solo `#[cfg(test)]`:
    - `ThreadRecordingStore`: envuelve un `MemoryStore` y anota `std::thread::current().id()` de cada llamada.
    - `GatedStore`: `set` avisa por un `std::sync::mpsc::Sender` al entrar y espera en un `Receiver` antes de guardar; cada operación terminada se anota en un `Mutex<Vec<&'static str>>`.
    - `PanickingStore`: `get` entra en pánico.
  - [x] T2.6 Los tests existentes que llaman a `delete_token()` añaden `.await`; `hf_service_token_tras_borrar` pasa a `#[tokio::test]`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `delete_espera_al_guardado_en_curso` | `#[tokio::test(flavor = "multi_thread", worker_threads = 2)]`; `Arc<HfService>` con `GatedStore` y whoami mockeado; se lanza `save_token`; se espera al aviso de «set entró»; se lanza `delete_token`; 10 × `yield_now()` | Antes de liberar: el `JoinHandle` de delete no ha terminado y el registro está vacío. Tras liberar y esperar a los dos: registro `["set", "delete"]`, `store.get()` → `None`, `current_token()` → `None` |
  | `guardar_y_borrar_en_secuencia_coinciden` | `save_token` y después `delete_token` con `MemoryStore` | `store.get()` → `None` y `current_token()` → `None`; tras otro `save_token`, los dos devuelven el token con `expose() == raw_token()` |
  | `token_status_lee_el_almacen_fuera_del_hilo_async` | `current_thread`; `ThreadRecordingStore` con token; whoami mockeado | 1 llamada anotada, con un `ThreadId` distinto del hilo del test |
  | `save_token_escribe_el_almacen_fuera_del_hilo_async` | Igual con `save_token` | La llamada `set` tiene un `ThreadId` distinto |
  | `delete_token_borra_el_almacen_fuera_del_hilo_async` | Igual con `delete_token` | La llamada `delete` tiene un `ThreadId` distinto |
  | `token_status_panico_del_almacen_es_secret` | `PanickingStore` | `Err(HfError::Secret(_))`; 0 peticiones HTTP |
  | `status_store_failure_propagates` | `FailingStore` | `Err(HfError::Secret(_))`; 0 peticiones HTTP |
  | `service_new_store_failure_starts_without_token` (existente) | `FailingStore` | Sigue en verde |
  | `error_payload_hf_secret_exacto` (`src-tauri`) | `HfError::Secret("detalle".into())` | `code == "Secret"`, `message == "No se pudo acceder al almacén seguro de credenciales"` |
  | `delete_token_removes_and_drops_header`, `delete_token_absent_ok`, `hf_service_token_tras_borrar` (ajuste) | Con `.await` | Mismo resultado que hoy |

### T3 — Recorte del token igual en la UI y en Rust
- **Ficheros/módulos:** `crates/core/src/hf/token.rs`, `ui/src/lib/hf/view-model.ts`, `ui/src/lib/hf/TokenSettings.svelte`, `ui/src/lib/hf/view-model.test.ts`, `ui/src/lib/hf/TokenSettings.test.ts`.
- **Depende de:** T1 (mismos tests de `token.rs`)
- **Cubre:** CA5
- **Issues:** Closes #58
- **Subtareas:**
  - [x] T3.1 Rust: función privada `trim_token(raw: &str) -> &str` con `raw.trim_matches(|c: char| c.is_whitespace() || c == '\u{FEFF}')`. `HfToken::parse` la usa. El doc comment de `parse` dice «tras recortar espacios Unicode y BOM (U+FEFF), igual que `trimToken` de la UI».
  - [x] T3.2 UI: `export function trimToken(token: string): string` con `token.replace(/^[\s\u0085]+|[\s\u0085]+$/g, "")` y un comentario que remite a `HfToken::parse`. `isValidTokenFormat` usa `trimToken`.
  - [x] T3.3 `TokenSettings.submit`: `const candidate = trimToken(token)`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `token_parse_trims_bom` | `"\u{FEFF}" + raw_token()` | `Ok`, `expose() == raw_token()` |
  | `token_parse_trims_nel` | `raw_token() + "\u{0085}"` | `Ok`, `expose() == raw_token()` |
  | `token_parse_bom_inside_is_invalid` | `"hf_" + "\u{FEFF}" + 34 × "a"` | `Err(InvalidToken)` |
  | `token_parse_trims_whitespace` (existente) | `"  " + raw + "  \n"` | Sigue en verde |
  | `trim_token_bom_y_nel` (UI, `it.each`) | `"﻿" + valid + "\u0085"`, `"\u0085" + valid + "﻿"`, `"  " + valid + "\n"` | `valid` en los tres |
  | `token_format_valid_con_bom_y_nel` (UI) | `"﻿" + valid + "\u0085"` | `isValidTokenFormat` → `true` |
  | `token_format_bom_interior_invalido` (UI) | `"hf_﻿" + "a".repeat(34)` | `false` |
  | `token_con_bom_y_nel_se_envia_recortado` (`TokenSettings.test.ts`) | Escribir `"﻿" + TOKEN + "\u0085"` y pulsar «Guardar» | 1 llamada a `hf_token_save` con `{token: TOKEN}` |

### T4 — Sufijo de split y validación de sha256 y revisión
- **Ficheros/módulos:** `crates/core/src/hf/quant.rs`, `crates/core/src/download/split.rs`, `crates/core/src/download/request.rs`, `crates/core/src/hf/url.rs`.
- **Depende de:** —
- **Cubre:** CA6
- **Issues:** Closes #65, Closes #89
- **Subtareas:**
  - [x] T4.1 (#65) `parse_split_suffix` pasa de `pub(crate)` a privada (`fn`). Su único uso externo es `parse_valid_split_suffix`, del mismo fichero (comprobado: `files.rs`, `split.rs` y `library/group.rs` solo importan `parse_valid_split_suffix`).
  - [x] T4.2 (#65) `strip_split_suffix` usa `parse_valid_split_suffix`. Es equivalente para `extract_quant`: las piezas del sufijo (`NNNNN`, `of`) nunca son tokens de cuantización, así que quitarlas o no da el mismo resultado; el cambio solo alinea el criterio con `files.rs` y `split.rs`.
  - [x] T4.3 (#65) Tests de total 0 en `split.rs`.
  - [x] T4.4 (#89) Casos nuevos en `unit_request_sha_laxo` y `revision_invalida`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `quant_split_invalido_conserva_la_cuantizacion` (`quant.rs`) | `"m-Q4_K_M-00000-of-00002.gguf"`, `"m-Q4_K_M-00003-of-00002.gguf"`, `"m-Q4_K_M-00001-of-00000.gguf"` | `Some("Q4_K_M")` en los tres |
  | `quant_bf16_split` y demás tests de `quant.rs` (existentes) | — | Siguen en verde |
  | `valida_total_cero_como_unico` (`split.rs`) | `validate_parts(&["x-00001-of-00000.gguf"])` | `Ok(())` |
  | `display_name_total_cero` (`split.rs`) | `display_name("x-00001-of-00000.gguf")` | `"x-00001-of-00000"` |
  | `unit_request_sha_laxo` (ajuste) | Se añaden `"a".repeat(62)` y `"a".repeat(66)` a los casos actuales | `InvalidRequest` en los cinco |
  | `unit_request_sha_mayusculas_valido` | `"A".repeat(64)` | `Ok` (fija el comportamiento actual de `hex::decode_to_slice`, que acepta mayúsculas; ver Preguntas abiertas) |
  | `revision_invalida` (ajuste) | Se añaden `COMMIT.to_uppercase()` y `format!("{COMMIT}a")` (41 hex) | `false` en todos |

### T5 — Tests de view-model con los nombres y datos del plan 012
- **Ficheros/módulos:** `ui/src/lib/hf/view-model.test.ts`.
- **Depende de:** T3 (mismo fichero de tests)
- **Cubre:** CA7
- **Issues:** Closes #164, Closes #165, Closes #166
- **Subtareas:**
  - [ ] T5.1 (#165) Renombrados según la tabla de T2 del plan 012 y borrado de la línea en blanco doble (168-169).
  - [ ] T5.2 (#164) Casos que faltan, con los datos literales de esa tabla.
  - [ ] T5.3 (#166) Casos de `memoryUsage`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `split_repo_id_owner_and_name` (antes `…_author_and_name`) | `"acme/model-GGUF"` | `{author: "acme", name: "model-GGUF"}` |
  | `split_repo_id_without_owner` (antes `…_without_author`) | `"gpt2"` | `{author: null, name: "gpt2"}` |
  | `split_repo_id_extra_slashes` (antes `…_first_slash_only`) | `"a/b/c"` | `{author: "a", name: "b/c"}` |
  | `split_repo_id_empty_side` | `"a/"`, `"/b"`, `""` | `{author: null, name: <id>}` en los tres |
  | `result_subtitle_author_and_arch` (antes `…_author_and_architecture`) | `id "acme/x"`, arquitectura `"llama"` | `"acme · llama"` |
  | `result_subtitle_without_arch` | `id "acme/x"`, `gguf: null` | `"acme"` |
  | `result_subtitle_without_owner_with_arch` | `id "gpt2"`, arquitectura `"gpt2"` | `"gpt2"` |
  | `result_subtitle_empty` | `id "gpt2"`, `gguf: null` | `""` |
  | `search_row_label_with_fit` (sustituye a `…_with_hint_and_gated`) | `a/gpu`, 12 345 descargas, 7 likes, `Open`, pista `Gpu` | `"a/gpu, 12,3 mil descargas, 7 likes, ≈ Cabe en GPU"` |
  | `search_row_label_gated_no_hint` (sustituye a `…_open_without_hint`) | `b/closed`, 999 descargas, 0 likes, `Manual`, sin pista | `"b/closed, 999 descargas, 0 likes, Restringido"` |
  | `search_row_label_hint_without_fit` (existente) | Pista con `fit: null` | Sin el fragmento `≈` |
  | `memory_usage_rounds_down_below_half` | 1 B; gpu 300 | `{percent: 0, label: "0 % de la VRAM utilizable"}` |
  | `memory_usage_rounds_half_up` (existente) | 1 B; gpu 200 | `{percent: 1, label: "1 % de la VRAM utilizable"}` |
  | `memory_usage_unified_usa_la_gpu` | 5 000 B; gpu 10 000, ram 20 000, `unified: true` | `{percent: 50, label: "50 % de la memoria utilizable"}` |
  | `memory_usage_unified_sin_gpu_usa_la_ram` | 5 000 B; gpu `null`, ram 20 000, `unified: true` | `{percent: 25, label: "25 % de la RAM utilizable"}` |

### T6 — Explorar y ficha: error de alta ligado al modelo y tests que faltan
- **Ficheros/módulos:** `ui/src/views/Explore.svelte`, `ui/src/views/Explore.test.ts`, `ui/src/lib/hf/ModelDetail.test.ts`.
- **Depende de:** —
- **Cubre:** CA8, CA9
- **Issues:** Closes #168, Closes #169, Closes #171
- **Subtareas:**
  - [ ] T6.1 (#168, D5) `enqueue` guarda `const repoId = selectedRepoId` antes del `await` y en el `catch` solo asigna `downloadError` si `selectedRepoId === repoId`.
  - [ ] T6.2 (#169) Tests de detalle conservado y aserto `expect(resolvers.has("a/open")).toBe(true)` antes de resolver `a/open` en `explorar_respuesta_tardia_ignorada`.
  - [ ] T6.3 (#171) `ficha_sin_barra_si_presupuesto_desconocido` usa `fit: "Ram"`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `explorar_error_de_alta_tardio_no_cruza_de_modelo` | `downloads_enqueue_hf` devuelve una promesa que el test rechaza a mano; abrir `a/open`, pulsar «Descargar», elegir `b/other`, esperar al encabezado «other» y rechazar con `{code:"AlreadyQueued", message:"Ya está en la cola"}`; vaciar microtareas | Ninguna alerta en la región «Detalle del modelo»; `onNavigate` no se llama |
  | `ficha_error_de_alta_se_muestra` (existente) | Fallo sin cambiar de modelo | Sigue mostrando «Ya está en la cola» |
  | `explorar_detalle_se_conserva_tras_nueva_busqueda` | Abrir `a/open`; buscar `"qwen"`, que devuelve `[item("c/new")]` | El `h2` del panel sigue siendo «open»; `hf_model_detail` 1 llamada; `hf_search` 2 llamadas |
  | `explorar_detalle_se_conserva_tras_cambiar_orden` | Abrir `a/open`; cambiar «Ordenar por» a `likes` | El `h2` sigue siendo «open»; `hf_model_detail` 1 llamada; 2.ª llamada a `hf_search` con `{query: "llama", sort: "likes"}` |
  | `explorar_respuesta_tardia_ignorada` (ajuste) | Como hoy | Además, `expect(resolvers.has("a/open")).toBe(true)` antes de resolver `a/open` |
  | `ficha_sin_barra_si_presupuesto_desconocido` (ajuste) | `variant("Q4_K_M", { fit: "Ram" })` con `UNKNOWN_BUDGET` | Ningún `meter` (el tono existe, falla solo `memoryUsage`) |

## Fuera de alcance

- Pasar a `spawn_blocking` el `store.get()` de `HfService::new` (D2): se ejecuta una vez al montar el estado, fuera de los comandos async.
- Cambiar el comportamiento de `new` o de `token_status` ante un fallo del almacén (D3): solo se documenta y se prueba.
- Rediseñar la sección del token en Ajustes: los textos de error son los del plan 024.
- Navegar o no a Descargas cuando el alta tiene éxito tras cambiar de modelo (D5 mantiene lo actual).
- Cambiar el formato aceptado del sha256 (mayúsculas): ver Preguntas abiertas.
- Editar planes cerrados (005, 006, 012).
- Las issues que no llevan prefijo `[hf]` y las abiertas después de esta lista.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| `delete_espera_al_guardado_en_curso` usa un runtime multihilo: con el cerrojo es determinista (delete no puede avanzar), pero sin él podría pasar por suerte si delete no llega a ejecutarse en la ventana. | El test nunca da un falso rojo con la implementación correcta. El developer verifica por mutación (quitar el `lock`) y repite el test 20 veces con la mutación para comprobar que falla; lo anota en la sesión. |
| `spawn_blocking` en tests `#[tokio::test]` (runtime `current_thread`) necesita el pool bloqueante de tokio. | `tokio` ya tiene el feature `rt` en el workspace y `download/verify.rs` y `runtime/manager.rs` usan `spawn_blocking` con tests `current_thread`. |
| Mantener el cerrojo durante `spawn_blocking` puede bloquear un `delete_token` mientras el llavero tarda. | Es el comportamiento buscado (serializar escrituras). `token_status` y `current_token` no toman el cerrojo, así que búsquedas y descargas no esperan. |
| `PanickingStore` imprime el pánico en la salida del test. | Es salida normal de un pánico capturado por tokio; el test comprueba `Err(Secret)`. No hace falta `#[should_panic]`. |
| Recortar U+FEFF en Rust podría aceptar un token que antes fallaba al leerlo del llavero. | Solo amplía lo aceptado en los bordes; el cuerpo sigue exigiendo `[A-Za-z0-9]{30,}`. Test `token_parse_bom_inside_is_invalid`. |
| Algún punto de las issues no recogido en el resumen (el planner no pudo leerlas con `gh`). | El developer lee la issue antes de cerrar cada tarea; un punto extra se anota y el orchestrator decide si va en la misma tarea o en otro plan. |

## Preguntas abiertas

Resueltas en la aprobación (2026-12-12):

1. **sha256 en mayúsculas (#89).** Se **mantiene** el comportamiento actual: `is_sha256` acepta mayúsculas y `unit_request_sha_mayusculas_valido` lo fija.
2. **Puntos extra de las issues.** Se aplica el criterio por defecto: a su tarea si cabe en ≤ 50 líneas; si no, plan aparte. El resumen del orchestrator recoge el cuerpo completo de las 17 issues.
