# 045 — Fiabilidad: issues abiertas de tests inestables, persistencia, búsqueda y estados HTTP

- **Tipo:** bug
- **Estado:** hecho (aprobado el 2026-12-17); ampliado con T6 (#338) el 2026-12-27, aprobado por el usuario
- **Rama:** fix/045-fiabilidad-issues
- **Fase del roadmap:** mantenimiento posterior al MVP ([docs/MVP.md](../MVP.md)). Agrupa issues abiertas de fiabilidad para reducir su número.

## Objetivo

Que el usuario no pierda datos ni información útil cuando algo falla: la configuración se guarda de forma duradera y no se sobrescribe sin copia, una búsqueda que falla a medias muestra lo que ya encontró, y un estado HTTP inesperado se explica como tal y no como un «fallo de red». Además, el quality gate deja de bloquear commits por tests intermitentes.

## Contexto

Este plan agrupa cinco issues abiertas. Las cuatro iniciales se comprobaron contra `main` en `f659a82` al escribir el plan y seguían vigentes (T1 lo confirma antes de tocar código). La quinta, #338, la encontró el reviewer de T3 y se añadió el 2026-12-27; se ha comprobado en esta rama, en `08cf61a`:

| Issue | Área | Estado en `main` (`f659a82`) | Tarea |
|---|---|---|---|
| #315 | Tests de `download::retry` inestables en el gate | Vigente. Causa identificada abajo | T2 |
| #301 | La búsqueda HF pierde lo reunido si falla una página intermedia | Vigente: `collect_visible` hace `client.search_next(&cursor).await?` (`crates/core/src/hf/service.rs:352`) | T3 |
| #96 | Un 4xx inesperado llega al runtime como «fallo de red» | Vigente: `classify` devuelve `Fail(FailureKind::Network)` para estados no previstos (`crates/core/src/download/http.rs:103-106`) y `runtime_error` lo convierte en `RuntimeError::Network` (`crates/core/src/runtime/fetch.rs:114-116`) | T4 |
| #299 | `json_file` sin `sync_all` y con el fallo del `.bak` silencioso | Vigente: `save` usa `fs::write` + `fs::rename` (`crates/core/src/config/json_file.rs:30-36`) y `back_up` hace `let _ = fs::copy(...)` (líneas 46-49) | T5 |
| #338 | Tests de la ficha HF que exigen un orden fijo entre peticiones paralelas | Vigente en `08cf61a`: `crates/core/src/hf/service.rs:1918` y `:2084`. Causa abajo | T6 |

### #315 — causa de la inestabilidad

Los dos tests que fallaron juntos en el gate son `conexion_rechazada_es_transitoria` y `content_range_incoherente_dos_veces_falla` (`crates/core/src/download/retry.rs:446` y `:534`). Que fallen **los dos a la vez** apunta a un recurso compartido entre ellos: el puerto.

- `closed_port()` (`crates/core/src/download/test_support.rs:25-29`) abre un `TcpListener` en `127.0.0.1:0`, lee el puerto y **lo suelta al salir**. El puerto queda libre desde ese momento.
- `cargo test` ejecuta los tests en paralelo. Cada `MockServer::start()` de wiremock y cada `cutting_server` piden otro puerto efímero con `127.0.0.1:0`, y el sistema puede devolver el que se acaba de soltar.
- Si `content_range_incoherente_dos_veces_falla` obtiene ese puerto, las peticiones de `conexion_rechazada_es_transitoria` **llegan a su servidor**:
  - `conexion_rechazada_es_transitoria` recibe un `206` incoherente en vez de una conexión rechazada. Falla con `UnexpectedContentRange` en lugar de `Network`, o con otras esperas.
  - `content_range_incoherente_dos_veces_falla` recibe peticiones ajenas y `request_count(&server) == 2` deja de cumplirse.
- Los tiempos no explican el fallo: el `FakeSleeper` no duerme, y la cuenta de peticiones no depende del reloj. Ejecutados aislados, nadie compite por el puerto, y por eso pasan.
- El mismo patrón está en otros 7 usos: `fallo_red_agotado_no_filtra_url_firmada` (`retry.rs:548`), `error_reqwest_no_filtra_url_firmada` (`transfer.rs:634`), el test de `runtime/fetch.rs:400` y los que usan `closed_port_base()` (`hf/client.rs:275, 548, 672`; `hf/service.rs:1561, 1818`; `hf/test_support.rs:17`).

**Solución:** un puerto cerrado que se mantiene **reservado** mientras dura el test. `tokio::net::TcpSocket` permite hacer `bind` sin `listen`. El puerto sigue ocupado (nadie más puede obtenerlo con `bind`) y las conexiones entrantes se rechazan, porque no hay ningún socket escuchando. El guard se suelta al final del test. No hace falta ninguna dependencia nueva: `tokio::net` ya se usa en `cutting_server`.

### #301 — búsqueda que falla a medias

`collect_visible` recorre hasta `max_pages` (4) páginas para reunir `target_visible` (20) visibles. Un error en la página 2, 3 o 4 se propaga con `?` y descarta lo que ya se tenía. La propuesta de la issue: si ya hay visibles reunidos, devolverlos con `next` = cursor de la página que falló, para que «Cargar más» la reintente. Si falla la primera página, o si no hay ningún visible reunido, el error se propaga como ahora (D2).

### #96 — estado HTTP inesperado

`FailureKind` (`crates/core/src/download/model.rs:26-47`) no tiene variante para «estado HTTP no previsto». Por eso `classify` usa `Network`, con el comentario de que «añadirla cambia la UI». La UI de descargas ya trata cada variante con `failureMessage` (`ui/src/lib/downloads/format.ts:43-65`), y el runtime ya tiene `RuntimeError::HttpStatus(u16)` (`crates/core/src/runtime/mod.rs:55`). Añadir la variante es acotado: core, la conversión al runtime, el código IPC (`src-tauri/src/commands/downloads.rs:113-126`) y el espejo TypeScript.

### #299 — `json_file`

En el plan 037 (D13), `download/store.rs` y `runtime/state.rs` pasaron a `persist::write_atomic` (`crates/core/src/persist.rs`, con `sync_all` antes del `rename`) y a propagar el fallo de la copia `.bak` (test `bak_fallido_es_error`, `store.rs:359`). `json_file` se quedó con el patrón antiguo. Lo usan `profiles.json` (`config/profiles.rs:39, 68`), `settings.json` (`config/settings.rs:56, 82`) y `library.json` (`library/index.rs:36, 63`).

Consecuencia aceptada, igual que en el 037: si `settings.json` está corrupto **y** no se puede crear el `.bak`, `SettingsStore::load` devuelve error y la app no arranca (`src-tauri/src/lib.rs:67` propaga con `?`). Es preferible a arrancar con valores por defecto y sobrescribir la configuración del usuario sin copia.

### #338 — orden fijo entre peticiones paralelas

`fetch_sheet_inputs` pide `config.json` y `generation_config.json` del repo GGUF con `tokio::join!` (`crates/core/src/hf/service.rs:422`), así que pueden llegar al servidor en cualquier orden. El helper de test `raw_requests_of` (`:1774`) devuelve las rutas en orden de llegada, y dos tests las comparan con una lista fija:

- `ficha_base_restringido_respalda_con_sha_del_gguf` (`:2084`): falló en 3 de 30 repeticiones del reviewer.
- `ficha_respaldo_pide_lo_que_falta` (`:1918`): mismo defecto, sin fallos observados.

`ficha_usa_sha_del_base` ya ordena las rutas antes de comparar. Los demás usos de `raw_requests_of` comprueban un recuento, que esté vacío o una sola ruta, y no dependen del orden. En el resto de `hf` no hay más tests con este defecto. Producción es correcta: el orden no forma parte del contrato.

### Plan 044 en curso

El plan 044 (`feat/044-perfil-valores-proveedor`, en su worktree) añade en su T5 `ProviderDefaultsStore` sobre `json_file`, en un fichero nuevo (`crates/core/src/config/provider_store.rs`). El 044 **no edita** `json_file.rs`, así que no se espera conflicto de texto. Sí hay acoplamiento de comportamiento: tras T5 de este plan, `ProviderDefaultsStore::load` también devolverá error si falla el `.bak`. Por eso T5 va la última de las tareas iniciales y espera a que el 044 esté integrado (D4).

## Decisiones

- **D1 — Puerto cerrado reservado (#315).** `closed_port()` se sustituye por `ClosedPort::reserve()`, que devuelve un guard con `port()` y `url(path)`. El guard mantiene un `tokio::net::TcpSocket` con `bind` en `127.0.0.1:0` y sin `listen`. `closed_port_base()` pasa a devolver `(ClosedPort, Url)` o un guard con `base_url()`; lo elige el developer, pero el guard **debe vivir** hasta que termine la última petición del test.
- **D2 — Resultado parcial en la búsqueda (#301).** Si `client.search_next(&cursor)` falla dentro de `collect_visible`:
  - con `items` no vacío → `Ok(SearchResults { items, next: Some(cursor), hidden, fit_filter })`, sin pedir más páginas;
  - con `items` vacío (aunque haya ocultos) → se propaga el error: una lista vacía sin aviso confundiría más que el error.
  - Se aplica a cualquier `HfError`: el siguiente «Cargar más» repite la página y, si el error persiste, lo muestra entonces.
  - Vale igual para `search` y para `search_next`, que comparten `collect_visible`. El error de la **primera** página de cada llamada se sigue propagando sin cambios.
- **D3 — Variante `FailureKind::UnexpectedStatus { status: u16 }` (#96).**
  - Se serializa como `{"UnexpectedStatus":{"status":400}}`, igual que las demás variantes con datos.
  - `Display`: «el servidor respondió con el estado HTTP inesperado {status}».
  - `classify` la usa en la rama `_` (estados no previstos: 204, 3xx sin redirección, 400, 405, 410…). Se sigue sin reintentar.
  - `runtime_error` la convierte en `RuntimeError::HttpStatus(status)`.
  - `failure_code` (IPC) devuelve `"UnexpectedStatus"`.
  - UI: «El servidor respondió con un estado HTTP inesperado ({status}).»
  - Afecta también a las descargas de modelos, no solo al runtime: un 400 de HF deja de mostrarse como error de red. Es el comportamiento deseado (confirmado por el usuario el 2026-12-17).
  - Compatibilidad: un `downloads.json` antiguo se sigue leyendo (no contiene la variante nueva). Una versión anterior de la app no sabría leer una cola guardada con la variante nueva. Ver Riesgos.
- **D4 — Orden y momento de T5 (#299).** T5 se ejecuta después de que el 044 esté fusionado en `main`. Antes de T5, el orchestrator integra `origin/main` en la rama (`git merge origin/main` o `rebase`, según la práctica del equipo). Así T5 se prueba también con `ProviderDefaultsStore`. Si T2–T4 acaban antes de que se integre el 044: se espera si el 044 está a pocos días de fusionarse; si no, se abre el PR con T2–T4 y T5 queda para después (decisión del usuario, 2026-12-17).
- **D5 — Cierre de issues.** Cada tarea que resuelve una issue lleva `Closes #N` en el cuerpo del commit, y el PR lista los cinco `Closes`. Las issues que T1 declare obsoletas las cierra el orchestrator con `gh issue close N --comment "<motivo>"`.

## Criterios de aceptación

- **CA1** — Dado `main` actualizado, cuando el orchestrator ejecuta T1, entonces cada una de las issues #315, #299, #301 y #96 queda clasificada como «vigente» o «obsoleta», con la referencia de código que lo justifica. Las obsoletas se cierran con un comentario que explica el motivo (`gh issue view N` muestra el estado `CLOSED` y el comentario).
- **CA2** — Dado un `ClosedPort` vivo, cuando otro código hace `bind` en `127.0.0.1:<port>`, entonces falla con `AddrInUse`. Y cuando un cliente se conecta a ese puerto, entonces la conexión se rechaza.
- **CA3** — Dado el crate `app-llama-core`, cuando se ejecuta `cargo test -p app-llama-core --lib` 20 veces seguidas, entonces las 20 ejecuciones terminan en verde. Ningún test de core usa ya `closed_port()` sin guard (`rg "fn closed_port\(" crates` no devuelve nada).
- **CA4** — Dada una búsqueda cuya página 1 trae al menos un visible y cuya página 2 falla, cuando se llama a `search` o a `search_next`, entonces devuelve `Ok` con los visibles de la página 1, los ocultos sumados y `next` igual al cursor de la página 2.
- **CA5** — Dada una búsqueda cuya primera página falla, o en la que una página intermedia falla sin ningún visible reunido, cuando se llama a `search`, entonces devuelve el mismo `HfError` que hoy.
- **CA6** — Dado un resultado parcial por fallo de la página 2, cuando se llama a `search_next(next)` y la página 2 ya responde bien, entonces devuelve sus visibles.
- **CA7** — Dada una respuesta HTTP 400, 405 o 410 al descargar un artefacto del runtime, cuando falla la instalación, entonces el error es `RuntimeError::HttpStatus(<estado>)` y no `RuntimeError::Network`, y no hay reintentos (1 petición).
- **CA8** — Dada una descarga de modelo que recibe un 410, cuando la UI muestra el fallo, entonces el mensaje contiene «410» y es distinto del de `Network`. El código IPC es `"UnexpectedStatus"`.
- **CA9** — Dado un `downloads.json` del formato actual (sin la variante nueva), cuando se carga, entonces se lee igual que antes (los tests existentes de `download/store.rs` siguen en verde).
- **CA10** — Dado un `settings.json`, `profiles.json` o `library.json` corrupto y un `.bak` que no se puede crear, cuando se carga el almacén, entonces `load` devuelve error y el fichero original queda intacto byte a byte.
- **CA11** — Dado cualquier `json_file::save`, cuando termina, entonces no queda `<name>.tmp` y el contenido final es el último guardado. La implementación delega en `persist::write_atomic`, que hace `sync_all` antes del `rename` (lo comprueba el reviewer en el diff: no hay `fs::write` + `fs::rename` en `json_file.rs`).
- **CA12** — Dado el plan terminado, cuando se ejecuta `node scripts/quality-gate.mjs`, entonces termina con código 0, y el PR contiene `Closes #315`, `Closes #301`, `Closes #96`, `Closes #299` y `Closes #338` (menos las que T1 haya cerrado como obsoletas).
- **CA13** — Dadas dos peticiones que llegan al servidor en orden inverso al alfabético, cuando un test consulta `raw_requests_of`, entonces recibe las rutas ordenadas. Y dados los tests afectados por #338, cuando se ejecutan 30 veces seguidas (T6.4), entonces las 30 terminan en verde. El diff de T6 solo toca el módulo de tests de `hf/service.rs`.

## Tareas

Orden: T1 → T2 → (T3 y T4, independientes entre sí) → T5 → T6 (añadida el 2026-12-27). T2 va primero porque estabiliza el gate del que dependen los commits de las demás.

### T1 — Triaje de las cuatro issues
- **Ejecuta:** el orchestrator, sin developer ni reviewer. No hay código.
- **Ficheros/módulos:** ninguno, salvo marcar T1 en este plan con Edit.
- **Depende de:** —
- **Cubre:** CA1
- **Subtareas:**
  - [x] T1.1 `git pull --ff-only` en `main` y comprobar, para cada issue, las referencias de la tabla del Contexto:
    - #315: `closed_port` sigue soltando el listener (`download/test_support.rs:25-29`).
    - #301: `collect_visible` sigue con `search_next(&cursor).await?`.
    - #96: la rama `_` de `classify` sigue en `FailureKind::Network`.
    - #299: `json_file::save` sigue sin `write_atomic` y `back_up` sigue ignorando el error.
  - [x] T1.2 Opcional, para documentar #315: ejecutar `cargo test -p app-llama-core --lib download::` 20 veces y anotar cuántas fallan. Que no se reproduzca no invalida la causa (es una carrera). Solo se anota en la issue. *(Omitida: `main` no ha cambiado desde el análisis del planner en `f659a82`.)*
  - [x] T1.3 Cerrar con `gh issue close N --comment "..."` las que estén obsoletas, con el commit o el fichero que lo resolvió. **Previsión:** ninguna. Las cuatro siguen vigentes en `f659a82`.
  - [x] T1.4 Si alguna se cierra, marcar su tarea (T2–T5) como «no aplica» en este plan, con el enlace al comentario.
- **Tests unitarios:** ninguno. Es una comprobación manual con referencias de código.

### T2 — Puerto cerrado reservado durante el test (#315)
- **Ficheros/módulos:** `crates/core/src/download/test_support.rs`, `crates/core/src/hf/test_support.rs`, y los tests que lo usan: `download/retry.rs`, `download/transfer.rs`, `runtime/fetch.rs`, `hf/client.rs`, `hf/service.rs`. Si `tokio::net` no estuviera activo en las dev-dependencies de core, añadir la feature `net` en `crates/core/Cargo.toml` `[dev-dependencies]`.
- **Depende de:** T1
- **Cubre:** CA2, CA3
- **Cierra:** #315 (`Closes #315` en el commit)
- **Subtareas:**
  - [x] T2.1 Test rojo: `puerto_cerrado_no_se_reasigna_mientras_vive` y `puerto_cerrado_rechaza_conexion` contra la API nueva.
  - [x] T2.2 `ClosedPort::reserve()` (D1): `TcpSocket::new_v4()`, `bind("127.0.0.1:0")`, sin `listen`. Expone `port()` y `url(path)`. Se elimina `closed_port()`.
  - [x] T2.3 `closed_port_base()` devuelve también el guard (D1). Se adapta `closed_port_base_rechaza_conexion`.
  - [x] T2.4 Migrar los 10 usos. En cada test, el guard vive en una variable local con nombre (no `_`) hasta después de la última aserción.
  - [x] T2.5 Comprobar CA3: 20 ejecuciones seguidas de `cargo test -p app-llama-core --lib`, todas en verde. El developer anota el resultado en su memoria corta.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `puerto_cerrado_rechaza_conexion` | `ClosedPort::reserve()` vivo; `std::net::TcpStream::connect(("127.0.0.1", port))` | `Err` con `kind() == ConnectionRefused` |
  | `puerto_cerrado_no_se_reasigna_mientras_vive` | `ClosedPort` vivo; `std::net::TcpListener::bind(("127.0.0.1", port))` | `Err` con `kind() == AddrInUse` |
  | `puertos_cerrados_distintos` | dos `ClosedPort::reserve()` vivos a la vez | `port()` distintos |
  | `puerto_cerrado_url` | `ClosedPort` con puerto `p`; `url("/f")` | `"http://127.0.0.1:{p}/f"` |
  | `closed_port_base_rechaza_conexion` (adaptado) | guard vivo y base de `closed_port_base()` | `TcpStream::connect` falla |
  | `conexion_rechazada_es_transitoria` (adaptado) | URL de un `ClosedPort` vivo, `FakeSleeper` | `Failed(Network)`; esperas `[1, 2, 4, 8]` |
  | `fallo_red_agotado_no_filtra_url_firmada` (adaptado) | URL firmada sobre un `ClosedPort` vivo | `Failed(Network)` sin `Signature`, `secreto123` ni `127.0.0.1:{port}/x` en la salida |
  | `error_reqwest_no_filtra_url_firmada` (adaptado) | ídem en `transfer.rs` | igual que hoy |
  | Tests de `hf/client.rs` y `hf/service.rs` con `closed_port_base` (adaptados) | guard vivo | mismo `HfError::Network` / `present_no_user(false)` que hoy |
  | Test de `runtime/fetch.rs:400` (adaptado) | URL de un `ClosedPort` vivo | `RuntimeError::Network`, como hoy |

### T3 — La búsqueda conserva lo reunido si falla una página intermedia (#301)
- **Ficheros/módulos:** `crates/core/src/hf/service.rs` (`collect_visible` y sus tests).
- **Depende de:** T2
- **Cubre:** CA4, CA5, CA6
- **Cierra:** #301 (`Closes #301`)
- **Subtareas:**
  - [x] T3.1 Tests rojos de la tabla.
  - [x] T3.2 En `collect_visible`, sustituir el `?` de `search_next` por un `match`, según D2. El cursor se conserva para devolverlo como `next`.
  - [x] T3.3 Actualizar el comentario de `collect_visible` con el caso del fallo parcial.
- **Tests unitarios** (wiremock con `mount_page`, `policy(target, max)` y presupuesto `rtx_4070()`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `search_fallo_intermedio_conserva_reunidos` | `policy(3, 3)`; p1 = `[a/8b]` con next `p2`; `p2` responde 500 | `Ok`; ids `["a/8b"]`; `next` = `{uri}/api/models?cursor=p2`; 2 peticiones |
  | `search_fallo_intermedio_suma_ocultos` | `policy(3, 3)`; p1 = `[a/8b, a/70b]` next `p2`; `p2` 500 | `Ok`; ids `["a/8b"]`; `hidden == hidden(1, 0)` |
  | `search_fallo_tercera_pagina_conserva_dos` | `policy(5, 4)`; p1 `[a/8b]`→`p2`; p2 `[a/1b]`→`p3`; `p3` 503 | `Ok`; ids `["a/8b", "a/1b"]`; `next` = cursor `p3`; 3 peticiones |
  | `search_rate_limit_intermedio_conserva` | p1 `[a/8b]`→`p2`; `p2` 429 | `Ok`; ids `["a/8b"]`; `next` = cursor `p2` |
  | `search_fallo_intermedio_sin_visibles_propaga` | `policy(2, 3)`; p1 `[a/70b]` (oculto) → `p2`; `p2` 500 | `Err(HfError::Status(500))` |
  | `search_fallo_primera_pagina_propaga` | primera página 500 | `Err(HfError::Status(500))`; 1 petición |
  | `search_next_fallo_intermedio_conserva` | `search_next(cursor=abc)`; `abc` → `[a/8b]` con next `p2`; `p2` 500 | `Ok`; ids `["a/8b"]`; `next` = cursor `p2` |
  | `cargar_mas_tras_fallo_reintenta_cursor` | como el primero, pero `p2` responde 500 una vez (`up_to_n_times(1)`) y luego 200 con `[a/1b]`; después se llama a `search_next(next)` | la segunda llamada devuelve ids `["a/1b"]` |
  | Tests actuales de búsqueda (`search_sigue_cursor_hasta_objetivo`, `search_para_en_max_pages`, `search_deduplica_en_la_llamada`…) | sin cambios | siguen en verde |

### T4 — Estado HTTP inesperado con su código (#96)
- **Ficheros/módulos:** `crates/core/src/download/model.rs` (variante y tests de serde), `crates/core/src/download/http.rs` (`classify` y su comentario), `crates/core/src/runtime/fetch.rs` (`runtime_error`), `src-tauri/src/commands/downloads.rs` (`failure_code` y tests de JSON), `ui/src/lib/downloads/types.ts`, `ui/src/lib/downloads/format.ts`, `ui/src/lib/downloads/format.test.ts`.
- **Depende de:** T2
- **Cubre:** CA7, CA8, CA9
- **Cierra:** #96 (`Closes #96`)
- **Subtareas:**
  - [x] T4.1 Tests rojos de core (tabla).
  - [x] T4.2 `FailureKind::UnexpectedStatus { status: u16 }` con su `#[error]` (D3).
  - [x] T4.3 `classify`: la rama `_` devuelve `Fail(UnexpectedStatus { status: info.status })`. Se actualiza el comentario de las líneas 103-105.
  - [x] T4.4 `runtime_error`: `Failed(UnexpectedStatus { status })` → `RuntimeError::HttpStatus(status)`.
  - [x] T4.5 `failure_code` → `"UnexpectedStatus"`, y test de JSON del snapshot.
  - [x] T4.6 UI: tipo, mensaje y test. `npm --prefix ui run check` (o el paso equivalente del gate) en verde.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `classify_estado_inesperado_falla_sin_reintento` (actualizado) | estados `[204, 301, 400, 405, 410]`, origen HF | `Fail(UnexpectedStatus { status })` con el mismo estado |
  | `classify_estado_inesperado_fuera_de_hf` | 400 con `from_hf_origin = false` | `Fail(UnexpectedStatus { status: 400 })` |
  | `classify_404_sigue_not_found` | 404 | `Fail(NotFound)` (sin cambios) |
  | `estado_inesperado_json` | `UnitState::Failed(UnexpectedStatus { status: 400 })` | JSON `{"Failed":{"UnexpectedStatus":{"status":400}}}` e ida y vuelta igual |
  | `estado_inesperado_display` | `UnexpectedStatus { status: 410 }` | `to_string()` contiene `"410"` |
  | `reintento_estado_inesperado_una_peticion` (en `retry.rs`) | wiremock responde 400 | `Failed(UnexpectedStatus { status: 400 })`; 1 petición; sin esperas |
  | `fetch_400_es_http_status` (en `runtime/fetch.rs`) | wiremock responde 400 al artefacto | `Err(RuntimeError::HttpStatus(400))`; 1 petición; sin `.part` |
  | `fetch_410_es_http_status` | wiremock responde 410 | `Err(RuntimeError::HttpStatus(410))` |
  | `runtime_error_estado_inesperado` | `DownloadError::Failed(UnexpectedStatus { status: 405 })` | `RuntimeError::HttpStatus(405)` |
  | `failure_code_estado_inesperado` (src-tauri) | `UnexpectedStatus { status: 400 }` | `"UnexpectedStatus"` |
  | `json_download_snapshot_estado_inesperado` (src-tauri) | snapshot con `Failed(UnexpectedStatus { status: 410 })` | `"state": {"Failed": {"UnexpectedStatus": {"status": 410}}}` |
  | `failureMessage_estado_inesperado` (UI, vitest) | `{ UnexpectedStatus: { status: 410 } }` | contiene `"410"`; distinto de `failureMessage("Network")` |
  | Tests de `download/store.rs` (sin cambios) | `downloads.json` actuales | siguen en verde (CA9) |

### T5 — `json_file` con escritura atómica duradera y `.bak` obligatorio (#299)
- **Ficheros/módulos:** `crates/core/src/config/json_file.rs` (implementación y tests nuevos), tests de `config/settings.rs`, `config/profiles.rs` y `library/index.rs`. Si el 044 ya está integrado, también un test en `config/provider_store.rs`.
- **Depende de:** T2, y que el plan 044 esté fusionado en `main` e integrado en esta rama (D4).
- **Cubre:** CA10, CA11
- **Cierra:** #299 (`Closes #299`)
- **Subtareas:**
  - [x] T5.1 Antes de empezar, el orchestrator integra `origin/main` en la rama (D4) y le pasa al developer la lista de usos de `json_file::load` (`rg "json_file::load" crates`).
  - [x] T5.2 Tests rojos de la tabla.
  - [x] T5.3 `save` serializa y llama a `persist::write_atomic(dir, &format!("{name}.tmp"), name, json.as_bytes())`.
  - [x] T5.4 `back_up` devuelve `io::Result<()>` y `load` lo propaga con `?`. El comentario de `back_up` y el doc de `load` dicen que, si la copia falla, se devuelve el error sin tocar nada.
  - [x] T5.5 Corregir el comentario de la línea 1: debe decir que comparte `persist::write_atomic` con `runtime/state.rs` y `download/store.rs`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `ausente_es_default` | directorio sin el fichero | `Ok(T::default())`; no se crea `.bak` |
  | `corrupto_se_aparta_y_da_default` | fichero con `{no json` | `Ok(T::default())`; `<name>.bak` con los mismos bytes |
  | `schema_distinto_se_aparta` | `{"schema":99}` | `Ok(T::default())`; `.bak` creado |
  | `bak_fallido_es_error` | fichero `{no json` y `<name>.bak` como directorio con un fichero dentro | `Err(_)`; el original sigue siendo `{no json` |
  | `error_de_lectura_no_crea_bak` | el fichero es un directorio | `Err(_)`; no existe `.bak` |
  | `guardado_no_deja_tmp` | dos `save` seguidos en `a/b` (no existe) | se crea el directorio; no existe `<name>.tmp`; el contenido es el del segundo `save` |
  | `guardado_destino_directorio_falla` | `<name>` es un directorio con contenido | `save` devuelve `Err`; el directorio y su contenido siguen igual |
  | `settings_bak_fallido_es_error` (en `settings.rs`) | `settings.json` corrupto y `settings.json.bak` como directorio | `Err(SettingsError::Io(_))`; original intacto |
  | `profiles_bak_fallido_es_error` (en `profiles.rs`) | ídem con `profiles.json` | `ProfileStore::load` es `Err`; original intacto |
  | `indice_bak_fallido_es_error` (en `index.rs`) | ídem con `library.json` | `IndexStore::load` es `Err`; original intacto |
  | `provider_store_bak_fallido_es_error` (solo si el 044 está integrado) | ídem con `provider_defaults.json` | `load` es `Err`; original intacto |
  | Tests actuales de `profiles.rs`, `settings.rs` e `index.rs` sobre `.bak` | sin cambios | siguen en verde |

### T6 — Tests de la ficha sin orden fijo entre peticiones paralelas (#338)
- **Ficheros/módulos:** `crates/core/src/hf/service.rs`, solo el módulo de tests.
- **Depende de:** T3 (mismo fichero, ya hecha)
- **Cubre:** CA13
- **Cierra:** #338 (`Closes #338`)
- **Subtareas:**
  - [x] T6.1 Test rojo: `raw_requests_of_ordena_las_rutas`. Hace las peticiones de una en una, esperando cada respuesta, para que el orden de llegada sea siempre el inverso. Falla siempre sin el arreglo, así que demuestra el cambio sin depender de la carrera.
  - [x] T6.2 `raw_requests_of` ordena las rutas antes de devolverlas, con un comentario que diga por qué (`tokio::join!` no garantiza el orden de llegada).
  - [x] T6.3 Quitar el `paths.sort()` de `ficha_usa_sha_del_base`, ya redundante. Las listas esperadas de los tres tests no cambian: ya están en orden alfabético.
  - [x] T6.4 Comprobar CA13: 30 ejecuciones seguidas, filtradas por nombre y con el binario ya compilado. Se para en el primer fallo. El developer anota el resultado en su memoria corta. En Bash:
    ```bash
    for i in $(seq 30); do cargo test -p app-llama-core --lib -- raw_requests_of_ordena_las_rutas ficha_respaldo_pide_lo_que_falta ficha_base_restringido_respalda_con_sha_del_gguf ficha_usa_sha_del_base || break; done
    ```
    Cada ejecución debe indicar `4 passed`; con otro número, el filtro no coincide y la comprobación no vale. Es una prueba complementaria: con un fallo del 10 %, 30 repeticiones pasarían por azar un 4 % de las veces. La prueba principal es T6.1.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `raw_requests_of_ordena_las_rutas` (nuevo) | `MockServer` sin mocks; GET secuenciales a `generation_config.json`, `config.json` y `README.md` de `REPO`, y uno a `config.json` de `BASE` | `raw_requests_of(&server, REPO)` = `[README.md, config.json, generation_config.json]`, sin la ruta de `BASE` |
  | `ficha_base_restringido_respalda_con_sha_del_gguf` | sin cambios | en verde con cualquier orden de llegada |
  | `ficha_respaldo_pide_lo_que_falta` | sin cambios | en verde con cualquier orden de llegada |
  | `ficha_usa_sha_del_base` (sin su `sort`) | sin cambios | mismas tres rutas que hoy |

## Fuera de alcance

- Cualquier otra issue abierta distinta de las cinco de la tabla, aunque toque los mismos ficheros.
- Cambiar en producción el paralelismo o el orden de las peticiones de la ficha (#338): solo se corrigen los tests.
- Indicar en la UI que la búsqueda devolvió un resultado parcial. Con D2, «Cargar más» basta para reintentar. Si se quiere un aviso visible, va en otro plan.
- Cambiar la política de reintentos (`RetryPolicy`) o qué estados se reintentan.
- Acelerar los tests de conexión rechazada en Windows (los reintentos SYN de Windows hacen que cada intento tarde alrededor de 1-2 s). Solo se corrige el determinismo.
- Unificar `json_file`, `download/store.rs` y `runtime/state.rs` en un único almacén genérico.
- Migrar o versionar el `schema` de `downloads.json` por la variante nueva.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| T5 (#299) cambia el comportamiento de `json_file`, sobre el que el 044 construye `ProviderDefaultsStore` (T5 del 044). Si los dos avanzan a la vez, el 044 fija con su test `store_fichero_corrupto` un comportamiento que este plan cambia. | D4: T5 va la última de las tareas iniciales y solo después de que el 044 se fusione. Antes de T5 se integra `origin/main`, y T5 añade `provider_store_bak_fallido_es_error`. El 044 no edita `json_file.rs`, así que no se esperan conflictos de texto; el riesgo es de comportamiento, y lo cubren los tests. |
| El plan 044 se retrasa y bloquea el cierre de este plan. | D4: si el retraso es de varios días, PR con T2–T4 y T5 después. |
| En algún sistema, conectar a un puerto con `bind` y sin `listen` no da `ConnectionRefused`. | `puerto_cerrado_rechaza_conexion` lo detecta en local y en la CI de Windows y macOS. Plan B dentro de T2: un `tokio::net::TcpListener` vivo que acepta y cierra cada conexión sin responder. `reqwest` lo trata como error de red, sigue sin compartir puerto y no cambia los asertos de `Network`. |
| Un guard de `ClosedPort` que se suelta antes de tiempo (`let _ = ...`) reintroduce la carrera sin que ningún test falle. | T2.4 exige variables con nombre. El reviewer busca `let _ = ClosedPort` y `ClosedPort::reserve().port()` encadenado en el diff. |
| La variante nueva de `FailureKind` rompe la lectura de `downloads.json` en una versión anterior de la app (si el usuario vuelve atrás). | Aceptado: la app no da soporte a versiones anteriores. El caso solo se da si hay una descarga fallida con ese estado. |
| Tras T5, un `.bak` que no se puede crear impide arrancar la app. | Es el mismo comportamiento que ya tienen `downloads.json` y `runtime.json` desde el 037 (D13), y evita perder la configuración del usuario. El error llega al log de arranque. |
| La causa de #315 no fuera el puerto (otro recurso compartido). | CA3 exige 20 ejecuciones verdes seguidas tras T2. Si alguna falla, el developer anota el test y la salida, y el orchestrator reabre el análisis antes de cerrar #315. |
| El plan 046 (T6, #118) también reserva un puerto con `bind` sin `listen` (producción, con `socket2`). | Si el 046 llega antes, el developer de T2 valora reutilizar su helper; si no, el del 046 reutiliza este. No bloquea. |

## Preguntas abiertas

Resueltas por el usuario el 2026-12-17 (aprobación del plan con las recomendaciones):
- ~~Esperar al 044 para T5 o dividir el plan~~ → esperar si el 044 está a pocos días; si no, dividir (D4).
- ~~Alcance de la variante de #96~~ → también en Descargas (D3).
