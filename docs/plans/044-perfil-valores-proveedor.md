# 044 — Ejecución: el perfil parte de los valores del proveedor

- **Tipo:** feature
- **Estado:** en curso (aprobado 2026-12-17)
- **Rama:** feat/044-perfil-valores-proveedor
- **Fase del roadmap:** posterior al MVP ([docs/MVP.md](../MVP.md), funcionalidad D «Ejecución y configuración»). Es el plan aparte que anunciaban D16 y la P2 del [plan 038](038-explorar-ficha-tecnica.md).

## Objetivo

Cuando el usuario abre un modelo en Ejecución, su perfil parte de los ajustes de muestreo que recomienda quien publica el modelo: temperatura, top-p, top-k, min-p y penalización por repetición. Si el proveedor no los publica, se usan los valores de la app. El usuario ve de dónde sale cada valor y puede volver a ellos cuando quiera, y la app nunca pisa lo que él ya ha guardado.

## Contexto

### Qué hay hoy

- **Perfil** (`crates/core/src/config/profile.rs`): `ModelProfile { ctx_size, n_gpu_layers, threads, batch_size, port, flash_attn, chat_template, temperature, top_p }` con `#[serde(default)]`. `default_profile(&ModelHints)` solo adapta `ctx_size` (el `context_length` del GGUF, con un máximo de 8192) y `chat_template`. La temperatura (0.8) y el top-p (0.95) son fijos para todos los modelos. `validate` admite temperatura de 0 a 2 y top-p de 0 a 1.
- **Almacén** (`config/profiles.rs`): `profiles.json`. `profile_for(id, hints)` devuelve el perfil guardado o, si no hay, `default_profile(hints)`. Un perfil sin guardar no se persiste: es «el defecto».
- **Comandos** (`src-tauri/src/commands/profiles.rs`): `profile_get`, `profile_save` y `profile_reset` (borra el guardado y devuelve el defecto). `hints_from_summary` convierte el `GgufSummary` de la entrada de la biblioteca en `ModelHints`. `server_start` (`commands/server.rs`) lanza con `ProfilesAppState::entry_and_profile`, que usa el mismo `profile_for`.
- **Argumentos** (`crates/core/src/server/args.rs`): siempre pasa `--temp` y `--top-p`.
- **GGUF** (`crates/core/src/gguf/summary.rs`): solo lee las claves de `FIXED_KEYS`, `*.context_length` y `*.block_count`.
- **Proveedor** (`crates/core/src/hf/provider_config.rs`, `service.rs`, `sheet.rs`): `parse_generation_config` lee `generation_config.json` como `GenerationDefaults` (todos los campos son opcionales y los valores fuera de rango se descartan). `HfService::model_sheet(repo)` monta la ficha técnica. Su `settings: SettingsSheet { status, source, values }` ya decide entre el repo base y el repo GGUF (D11 y D13 del plan 038), y la ficha se cachea por sesión en `BoundedCache`. Es el único punto que ya resuelve «los ajustes del proveedor».
- **Biblioteca** (`crates/core/src/library/entry.rs`): `Origin::{Local, Referenced}`. No guarda el repo de HF del que salió un fichero. El gestor de descargas (`download/manager.rs::build_files`) siempre deja los ficheros en `models_dir/<owner>/<repo>/<relative_path>`.
- **UI** (`ui/src/views/Run.svelte`, `ui/src/lib/server/`): `Run.svelte` carga el perfil con `profileGet` al elegir modelo, con una protección contra respuestas tardías (`latestProfileRequest`). `ProfilePanel` tiene el botón «Restablecer» y `ProfileForm` los campos. `view-model.ts::validateProfile` solo comprueba los tipos. `test-support.ts::defaultProfile` fija la forma del perfil en los tests.

### Fuentes externas verificadas (2026-12-17)

- **Metadatos GGUF de muestreo.** `gguf-py/gguf/constants.py` de llama.cpp (rama `master`) define las claves `general.sampling.temp`, `general.sampling.top_p`, `general.sampling.top_k`, `general.sampling.min_p` y `general.sampling.penalty_repeat`. También define `sequence`, `xtc_*`, `penalty_last_n` y `mirostat*`, que quedan fuera de alcance.
- **llama.cpp ya las usa.** `common/common.cpp::common_init_sampler_from_model` aplica esas claves al cargar el modelo, salvo las de los parámetros que el usuario pasó por línea de comandos (bitmask `user_sampling_config`). Como la app pasa siempre `--temp` y `--top-p`, **hoy pisa la temperatura y el top-p que trae el propio GGUF**. Esta es una razón más para resolverlos en la app.
- **No verificado:** que el conversor de llama.cpp rellene siempre esas claves desde `generation_config.json`. Por eso la app no depende solo del GGUF y tiene a Hugging Face como segunda fuente (D2).
- **`generation_config.json` de HF:** su forma ya está verificada en el plan 038 (`/{repo}/raw/{rev}/generation_config.json`). Por ejemplo, `Qwen/Qwen3.8-27B` da `temperature 1.0`, `top_k 20` y `top_p 0.95`.

### Memoria del equipo aplicada

- `fuente-unica-por-bloque`: los ajustes salen de **una sola fuente** (GGUF o HF) y no se mezclan campo a campo (D2).
- `analizador-null-ante-duda`: un valor del proveedor que no es válido en el perfil se descarta, no se ajusta al límite (D4).
- `origen-estricto-link`: el repo deducido de la ruta pasa siempre por `RepoId::parse` (D3).
- `aserto-debil` y `condicion-sin-test`: los tests de UI cuentan las llamadas exactas a `profile_provider_refresh`, y en ambos sentidos (se llama / no se llama).

## Decisiones del plan

- **D1 — Campos nuevos del perfil.** `ModelProfile` gana `top_k: u32`, `min_p: f32` y `repeat_penalty: f32`, editables en el formulario y pasados siempre a llama-server (`--top-k`, `--min-p`, `--repeat-penalty`). Sus valores de la app son los de llama.cpp: `top_k = 40`, `min_p = 0.05` y `repeat_penalty = 1.0`. Los rangos que acepta `validate` son `top_k` 0–1000 (0 = desactivado), `min_p` 0–1 y `repeat_penalty` en (0, 2]. Un `profiles.json` antiguo sin estos campos se carga con esos valores gracias a `#[serde(default)]`. El contexto (`ctx_size`) **no cambia**: ya sale del `context_length` del GGUF, que es la fuente fiable del fichero. `max_new_tokens` y `do_sample` del proveedor se ignoran (ver Fuera de alcance).
- **D2 — Fuente de los valores del proveedor, por prioridad y sin mezclar.**
  1. **Metadatos del GGUF** (`general.sampling.*`): no necesitan red y describen el fichero exacto que se ejecuta. Si el GGUF trae **al menos una** clave válida, esa es la fuente y no se consulta HF.
  2. **Hugging Face**: `HfService::model_sheet(repo).settings`, con la misma lógica de base y GGUF que la ficha técnica. Solo se consulta si el GGUF no trae nada y el repo se puede deducir (D3).
  3. Si ninguna fuente da valores, el perfil se queda con los **valores de la app**.

  Si la fuente elegida no trae un campo, ese campo se rellena con el valor de la app.
- **D3 — Repo de origen deducido de la ruta.** Para una entrada `Origin::Local`, el repo es `<owner>/<repo>`: los dos primeros componentes de la ruta relativa a `models_dir`, siempre que haya al menos un componente más (el fichero) y que `RepoId::parse` lo acepte. Las entradas `Referenced` o con otra estructura de carpetas no tienen repo. **Se aparta de lo que proponía D16 del plan 038** («guardar el repo de origen en la biblioteca al terminar la descarga») por dos razones: cubre también los modelos ya descargados y no añade nada que persistir. El coste es que un fichero colocado a mano en `models/a/b/x.gguf` consultaría el repo `a/b`. Si da 404, queda como «sin ajustes» y no tiene más efecto (ver Riesgos y P1).
- **D4 — Validación de los valores del proveedor.** Cada campo del proveedor se convierte al tipo del perfil y se comprueba **con los rangos de `validate`**. Si no cabe (por ejemplo, una temperatura de 3.0, que el analizador de HF acepta hasta 10), se descarta y se usa el valor de la app. Ni la nota de la UI ni el perfil muestran nunca un valor del proveedor que el perfil rechazaría.
- **D5 — Perfiles guardados: nunca se sobrescriben.** Los valores del proveedor solo entran en el **perfil por defecto**, es decir, en un modelo sin perfil guardado o tras «Restablecer». Un perfil guardado, incluido uno anterior a este plan, conserva sus valores. Para aplicarles los del proveedor está la acción de D6.
- **D6 — Indicador y acciones visibles.** Bajo los campos de muestreo, `ProfilePanel` muestra una nota de proveedor según el estado:
  | Estado (`ProviderStatus`) | Texto | Acción |
  |---|---|---|
  | `gguf` | «Recomendados por el proveedor (metadatos del GGUF): temperatura 0,6 · top-p 0,95 · top-k 20» | «Usar valores del proveedor» si alguno difiere del borrador |
  | `hugging_face` | «Recomendados por el proveedor (Hugging Face · `owner/repo`): …» | Ídem |
  | `pending` | «Buscando los valores del proveedor…» | — |
  | `none` | «El proveedor no publica ajustes recomendados: se usan los de la app» | «Volver a consultar» |
  | `restricted` | «El repositorio del proveedor está restringido: añade tu token de Hugging Face en Ajustes» | «Volver a consultar» |
  | `unavailable` | «Modelo sin proveedor conocido: se usan los valores de la app» | — |
  | error de red (solo en la UI) | «No se pudieron consultar los valores del proveedor» | «Reintentar» |

  - **«Usar valores del proveedor»** copia al **borrador** solo los campos de muestreo que trae el proveedor. No toca contexto, puerto ni el resto, y **no guarda**: el usuario confirma con «Guardar perfil», como cualquier otro cambio.
  - **«Restablecer»** no cambia de nombre: borra el perfil guardado y devuelve el defecto, que ya incluye los valores del proveedor.
  - Los números se formatean con `formatSetting` de `ui/src/lib/hf/sheet-format.ts`, el mismo formato que la ficha técnica.
- **D7 — Consulta a HF fuera de `profile_get`.** `profile_get` **nunca usa la red**: responde enseguida con el perfil y el estado del proveedor. Si el estado es `pending`, la UI lanza `profile_provider_refresh(model_id)` en segundo plano, una vez por selección de modelo. Ese comando consulta HF, actualiza la caché (D8) y devuelve la vista recalculada. La UI aplica el perfil nuevo **solo si** el perfil no está guardado (`saved == false`) **y** el borrador sigue idéntico al que se cargó. Si el usuario ya lo ha tocado, solo se actualizan la nota y el botón. Una respuesta de otro modelo (selección cambiada mientras tanto) se descarta con el mismo contador `latestProfileRequest`.
- **D8 — Caché persistente de lo consultado a HF.** Fichero `provider_defaults.json` en el directorio local de datos, con esquema 1 y escritura con `json_file` (como `profiles.json`). Clave: id del modelo. Valor: `{ repo, values }`, donde `values` vacío significa «consultado, sin ajustes».
  - **Se cachea:** `settings.status == Ok` con valores válidos (tras D4), o `Missing`, o `Ok` sin ningún valor válido. Estos dos últimos se guardan como «sin ajustes».
  - **No se cachea:** `Restricted` (depende del token) ni los errores (`Network`, `RateLimited`, `Status`…), igual que D13 del plan 038.
  - **Invalidación:** «Volver a consultar» fuerza otra consulta y reescribe la entrada. Si el repo deducido ya no coincide con el guardado (el usuario cambió `models_dir`), la entrada se trata como ausente. Los valores del GGUF **no** se cachean porque se leen del fichero en cada escaneo.
  - Con esto, `server_start` resuelve el perfil por defecto **sin red** y con los mismos valores que vio la UI (CA4).
- **D9 — Forma IPC.** `profile_get` y `profile_reset` pasan a devolver `ProfileView { profile, saved, provider: ProviderView }`, con `ProviderView { status, repo, values }`. `status` ∈ `gguf | hugging_face | pending | none | restricted | unavailable` (snake_case). `values` lleva los cinco campos opcionales (`null` si no vienen). `profile_save` no cambia. Se añade `profile_provider_refresh(model_id) -> ProfileView`, y sus errores usan el `ErrorPayload` de siempre. Esta forma la fijan los tests `json_*_para_la_ui`.

## Criterios de aceptación

- **CA1 — Valores del GGUF, sin red.** Dado un modelo sin perfil guardado cuyo GGUF trae `general.sampling.temp = 0.6`, `top_p = 0.95` y `top_k = 20`, cuando se selecciona en Ejecución, entonces el formulario muestra temperatura 0.6, top-p 0.95 y top-k 20, con min-p 0.05 y penalización 1 (valores de la app). La nota dice «metadatos del GGUF» y `profile_provider_refresh` se llama **0 veces**.
- **CA2 — Valores de HF.** Dado un modelo en `models_dir/Qwen/Qwen3-8B-GGUF/m.gguf`, sin `general.sampling.*`, sin perfil guardado y sin entrada en la caché, cuando se selecciona, entonces:
  - `profile_get` devuelve `status = pending` con los valores de la app;
  - la UI llama **1 vez** a `profile_provider_refresh`;
  - si la ficha devuelve `temperature 0.7, top_k 20, top_p 0.8`, el formulario (sin tocar) pasa a esos valores y la nota dice «Hugging Face · Qwen/Qwen3-8B-GGUF»;
  - `provider_defaults.json` contiene la entrada.
- **CA3 — Caché.** Dada una entrada en `provider_defaults.json` para el modelo y su repo, cuando se vuelve a seleccionar el modelo (también sin red), entonces `profile_get` devuelve `status = hugging_face` con los valores cacheados y la UI no llama a `profile_provider_refresh`.
- **CA4 — El servidor lanza con lo que se ve.** Dado el modelo de CA3 sin perfil guardado, cuando se pulsa Iniciar, entonces los argumentos de llama-server contienen `--temp 0.7 --top-p 0.8 --top-k 20 --min-p 0.05 --repeat-penalty 1`, sin ninguna petición de red.
- **CA5 — Un perfil guardado no se pisa.** Dado un perfil guardado con temperatura 0.3 y un proveedor que recomienda 0.7, cuando se selecciona el modelo, entonces el formulario muestra 0.3, la nota muestra 0.7 y aparece el botón «Usar valores del proveedor».
- **CA6 — Aplicar al borrador.** Dado CA5, cuando se pulsa «Usar valores del proveedor», entonces en el borrador cambian solo los campos de muestreo que trae el proveedor, y `ctx_size`, `port` y el resto quedan igual. `profile_save` se llama 0 veces hasta pulsar «Guardar perfil». El botón desaparece cuando el borrador ya coincide con el proveedor.
- **CA7 — Restablecer.** Dado CA5, cuando se pulsa «Restablecer», entonces el perfil guardado se borra y el formulario muestra el defecto con los valores del proveedor (temperatura 0.7).
- **CA8 — Sin red.** Dado CA2, cuando `profile_provider_refresh` falla con un error de red, entonces el formulario conserva los valores de la app, la nota dice «No se pudieron consultar los valores del proveedor» con «Reintentar» y `provider_defaults.json` no cambia. Al pulsar «Reintentar» con red, se aplica CA2.
- **CA9 — El proveedor no publica ajustes.** Dado un repo cuyo `generation_config.json` da 404 o no trae ningún campo válido, cuando termina la consulta, entonces `status = none` con el texto de D6, la entrada se cachea como «sin ajustes» y la siguiente selección no consulta HF.
- **CA10 — Repo restringido.** Dado un base restringido y un repo GGUF sin ajustes (`settings.status = restricted`), cuando termina la consulta, entonces `status = restricted` con el texto de D6 y no se escribe nada en la caché.
- **CA11 — Sin proveedor conocido.** Dado un modelo importado por referencia, o uno dentro de `models_dir` pero con menos de tres niveles (`models_dir/m.gguf`), cuando se selecciona, entonces `status = unavailable`, se usan los valores de la app y no hay ninguna consulta.
- **CA12 — Valor del proveedor fuera de rango.** Dada una fuente con `temperature 3.0` y `top_p 0.9`, cuando se calcula el defecto, entonces la temperatura es 0.8 (la de la app), el top-p es 0.9 y la nota no muestra la temperatura.
- **CA13 — Campos nuevos.** Dado el formulario, cuando se introduce `top_k = 1001`, `min_p = 1.5` o `repeat_penalty = 0`, entonces `profile_save` devuelve el error del campo y no guarda. Un `profiles.json` sin esos campos se carga con 40, 0.05 y 1.0.
- **CA14 — El borrador editado no se pisa.** Dado CA2, si el usuario cambia el puerto antes de que llegue la respuesta, cuando llega, entonces el borrador conserva el puerto editado y los valores de la app, y la nota muestra los de HF con el botón «Usar valores del proveedor».
- **CA15 — Respuesta tardía.** Dado CA2, si el usuario elige otro modelo antes de que llegue la respuesta del primero, cuando llega, entonces no cambia ni el borrador ni la nota del segundo modelo.

## Tareas

### T1 — Perfil con `top_k`, `min_p` y `repeat_penalty`
- **Ficheros/módulos:** `crates/core/src/config/profile.rs`, `crates/core/src/server/args.rs`, `src-tauri/src/commands/profiles.rs` (tests `json_perfil_*`), `crates/core/src/config/profiles.rs` (test de compatibilidad).
- **Depende de:** —
- **Cubre:** CA4 (argumentos), CA13 (backend)
- **Subtareas:**
  - [x] T1.1 Campos `top_k: u32`, `min_p: f32` y `repeat_penalty: f32` con los valores de la app de D1 (constantes `DEFAULT_TOP_K`, `DEFAULT_MIN_P`, `DEFAULT_REPEAT_PENALTY`).
  - [x] T1.2 `validate` añade `check_top_k` (0..=1000), `min_p` con `check_unit_range` (0..=1) y `check_repeat_penalty` ((0, 2]). Se mantiene el orden del formulario: los campos nuevos van después de `top_p`.
  - [x] T1.3 Exponer las funciones de rango (`is_valid_temperature`, `is_valid_top_p`, `is_valid_top_k`, `is_valid_min_p`, `is_valid_repeat_penalty`) para que las use T2. `validate` las reutiliza: una sola fuente de los rangos.
  - [x] T1.4 `build_args` añade `--top-k`, `--min-p` y `--repeat-penalty` detrás de `--top-p`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `default_del_perfil` (ampliado) | `ModelProfile::default()` | además `top_k 40`, `min_p 0.05`, `repeat_penalty 1.0` |
  | `valida_top_k_limites` | `top_k` 0, 1000 y 1001 | `Ok`, `Ok`, `Err(["top_k"])` |
  | `valida_min_p_fuera_de_rango` | `min_p` 1.5 y -0.1 | `Err(["min_p"])` en ambos |
  | `valida_repeat_penalty_limites` | 0.0, 0.01, 2.0 y 2.01 | `Err`, `Ok`, `Ok`, `Err` |
  | `valida_varios_errores_en_orden` | `top_p 2`, `top_k 5000`, `repeat_penalty 0` | `Err(["top_p","top_k","repeat_penalty"])` |
  | `serde_perfil_antiguo_sin_campos_nuevos` | JSON con solo los 9 campos de hoy | carga con 40, 0.05 y 1.0 |
  | `profiles_json_antiguo_se_carga` (`profiles.rs`) | `profiles.json` de esquema 1 sin campos nuevos en un tempdir | `get` devuelve el perfil con los valores de la app en los campos nuevos |
  | `args_perfil_por_defecto` (ampliado) | perfil por defecto | termina en `--top-p 0.95 --top-k 40 --min-p 0.05 --repeat-penalty 1` |
  | `args_perfil_completo` (ampliado) | `top_k 20`, `min_p 0`, `repeat_penalty 1.05` | contiene `--top-k 20`, `--min-p 0` y `--repeat-penalty 1.05` |
  | `json_perfil_para_la_ui` / `json_perfil_desde_la_ui` (ampliados) | perfil con los campos nuevos | claves `top_k`, `min_p` y `repeat_penalty` en el JSON y lectura de vuelta |

### T2 — Valores del proveedor validados y aplicados al perfil por defecto
- **Ficheros/módulos:** `crates/core/src/config/provider.rs` (nuevo), `crates/core/src/config/profile.rs` (`ModelHints`, `default_profile`), `crates/core/src/config/mod.rs`.
- **Depende de:** T1
- **Cubre:** CA1, CA12 (núcleo), D4
- **Subtareas:**
  - [x] T2.1 `ProviderSampling { temperature: Option<f32>, top_p: Option<f32>, top_k: Option<u32>, min_p: Option<f32>, repeat_penalty: Option<f32> }` con `Default`, `Serialize`, `Deserialize` e `is_empty()`.
  - [x] T2.2 `ProviderSampling::from_generation(&GenerationDefaults) -> ProviderSampling`. Convierte de `f64` a `f32` y descarta lo que no pasa las funciones de rango de T1.3 (D4). `max_new_tokens` y `do_sample` no se usan.
  - [x] T2.3 `ProviderSampling::validated(self) -> ProviderSampling` aplica los mismos filtros a valores que vienen de otra fuente (GGUF, caché).
  - [x] T2.4 `ModelHints` gana `sampling: ProviderSampling`. `default_profile` aplica cada campo presente y deja el valor de la app en los ausentes.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `desde_generation_completo` | `GenerationDefaults` con `temperature 0.6`, `top_p 0.95`, `top_k 20`, `min_p 0.0`, `repetition_penalty 1.05` | los cinco campos con esos valores en `f32` |
  | `desde_generation_temperatura_fuera_del_perfil` | `temperature 3.0`, `top_p 0.9` | `temperature None`, `top_p Some(0.9)` |
  | `desde_generation_top_k_sobre_mil` | `top_k 5000` | `top_k None` |
  | `desde_generation_repeat_penalty_sobre_dos` | `repetition_penalty 5.0` | `None` |
  | `desde_generation_ignora_max_tokens_y_do_sample` | solo `max_new_tokens 512` y `do_sample false` | `is_empty()` |
  | `validated_descarta_nan_e_infinito` | `temperature NaN`, `top_p inf` | ambos `None` |
  | `defecto_aplica_valores_del_proveedor` | hints con `sampling` de `temperature 0.6`, `top_k 20` | perfil con 0.6 y 20; `top_p 0.95`, `min_p 0.05` y `repeat_penalty 1.0` de la app |
  | `defecto_sin_valores_del_proveedor_igual_que_hoy` | `ModelHints` con `sampling` vacío | igual que `ModelProfile::default()` salvo `ctx_size` y `chat_template` |
  | `defecto_con_proveedor_es_valido` | hints con los cinco campos válidos | `validate(&default_profile(&h), &h) == Ok(())` |

### T3 — Lectura de `general.sampling.*` del GGUF
- **Ficheros/módulos:** `crates/core/src/gguf/summary.rs`, `crates/core/src/gguf/metadata.rs` (`MetaValue::as_f64`) y los literales de `GgufSummary` en los tests (`src-tauri/src/commands/profiles.rs`, `library/*` si los hay).
- **Depende de:** T2
- **Cubre:** CA1
- **Subtareas:**
  - [x] T3.1 `MetaValue::as_f64`: `F32` y `F64` → `Some`; enteros → `Some` (convertidos); `Bool` y `String` → `None`.
  - [x] T3.2 `is_wanted_key` incluye las cinco claves de D2 (constante `SAMPLING_KEYS`).
  - [x] T3.3 `GgufSummary.sampling: ProviderSampling` con `#[serde(skip)]`: la Biblioteca no lo muestra y la forma JSON de la biblioteca no cambia. Mapeo: `temp` → `temperature`, `top_p`, `top_k` (entero no negativo vía `as_u64` y `u32::try_from`), `min_p`, `penalty_repeat` → `repeat_penalty`. Después pasa por `validated()` (T2.3).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `as_f64_flotantes_y_enteros` | `F32(0.5)`, `F64(1.0)`, `I32(20)`, `Bool(true)` | `Some(0.5)`, `Some(1.0)`, `Some(20.0)`, `None` |
  | `muestreo_del_gguf_completo` | KV `general.sampling.temp F32 0.6`, `top_p F32 0.95`, `top_k I32 20`, `min_p F32 0.0`, `penalty_repeat F32 1.05` | `sampling` con los cinco valores |
  | `muestreo_del_gguf_ausente` | GGUF del CA1 de `summary.rs` sin claves de muestreo | `sampling.is_empty()` |
  | `muestreo_top_k_negativo_se_ignora` | `general.sampling.top_k I32 -1` | `top_k None` |
  | `muestreo_tipo_erroneo_se_ignora` | `general.sampling.temp` como `String "0.6"` | `temperature None`, sin error |
  | `muestreo_fuera_de_rango_se_ignora` | `general.sampling.temp F32 5.0` | `temperature None` |
  | `muestreo_no_se_serializa` | `serde_json::to_value(summary)` | sin clave `sampling` |

### T4 — Repo de origen deducido de la ruta
- **Ficheros/módulos:** `crates/core/src/library/origin_repo.rs` (nuevo), `crates/core/src/library/mod.rs`.
- **Depende de:** —
- **Cubre:** CA2, CA11
- **Subtareas:**
  - [x] T4.1 `origin_repo(entry: &LibraryEntry, models_dir: &Path) -> Option<RepoId>`: `None` si `origin != Local`. Si no, aplica `strip_prefix(models_dir)` a la ruta del `id` y exige ≥ 3 componentes `Normal`. Los dos primeros, unidos con `/`, pasan por `RepoId::parse`. Rutas siempre con `Path` (R3).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `repo_de_descarga_normal` | `models/Qwen/Qwen3-8B-GGUF/m.gguf` | `Some("Qwen/Qwen3-8B-GGUF")` |
  | `repo_con_subcarpeta_de_cuantizacion` | `models/o/r/Q4_K_M/m-00001-of-00002.gguf` | `Some("o/r")` |
  | `sin_repo_si_fichero_en_la_raiz` | `models/m.gguf` | `None` |
  | `sin_repo_con_un_solo_nivel` | `models/o/m.gguf` | `None` |
  | `sin_repo_si_es_referencia` | `Origin::Referenced` con ruta `models/o/r/m.gguf` | `None` |
  | `sin_repo_fuera_de_models_dir` | `otra/o/r/m.gguf` | `None` |
  | `sin_repo_si_repoid_invalido` | `models/o/r..x/m.gguf` (o un segmento no ASCII) | `None` |

### T5 — Caché persistente y resolución del estado del proveedor
- **Ficheros/módulos:** `crates/core/src/config/provider_store.rs` (nuevo), `crates/core/src/config/provider.rs`.
- **Depende de:** T2
- **Cubre:** CA3, CA9, CA10, CA11, D8
- **Subtareas:**
  - [x] T5.1 `ProviderDefaultsStore::load(local_data_dir)`, `get(model_id) -> Option<CachedDefaults>`, `put(model_id, CachedDefaults)` y `remove(model_id)` sobre `provider_defaults.json` (esquema 1, `json_file`). `CachedDefaults { repo: String, values: ProviderSampling }`.
  - [x] T5.2 `ProviderStatus` (`Gguf | HuggingFace | Pending | None | Restricted | Unavailable`, `serde(rename_all = "snake_case")`) y `ProviderResolution { status, repo: Option<String>, values: ProviderSampling }`.
  - [x] T5.3 Función pura `resolve_provider(gguf: &ProviderSampling, repo: Option<&RepoId>, cached: Option<&CachedDefaults>) -> ProviderResolution`, en este orden:
    - GGUF no vacío → `Gguf`;
    - sin repo → `Unavailable`;
    - caché del mismo repo con valores → `HuggingFace`;
    - caché del mismo repo vacía → `None`;
    - si no (no hay caché o es de otro repo) → `Pending`.
  - [x] T5.4 `cache_entry_for(settings: &SettingsSheet) -> CacheDecision` (`Store(ProviderSampling)` | `Restricted`; sin `Skip`, que el mapeo nunca produce, aceptado en la revisión): `Ok` → `Store(from_generation(values).validated())`, vacío si no hay valores; `Missing` → `Store(vacío)`; `Restricted` → `Restricted`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `store_sin_fichero_esta_vacio` | tempdir vacío | `get("m") == None` |
  | `store_put_persiste_y_recarga` | `put("m", {repo "o/r", temperature 0.7})` y recarga | `get("m")` igual |
  | `store_fichero_corrupto` | `provider_defaults.json` con `"{"` | el mismo comportamiento que `json_file::load` con `profiles.json` (se fija con el test) |
  | `resolver_gguf_gana` | GGUF con `temperature 0.6` y caché HF con 0.7 | `Gguf`, 0.6, `repo None` |
  | `resolver_sin_repo` | GGUF vacío, `repo None` | `Unavailable`, valores vacíos |
  | `resolver_cache_con_valores` | GGUF vacío, repo `o/r`, caché `o/r` con `top_k 20` | `HuggingFace`, `repo "o/r"`, `top_k 20` |
  | `resolver_cache_vacia` | caché `o/r` sin valores | `None` |
  | `resolver_sin_cache` | repo `o/r`, sin caché | `Pending` |
  | `resolver_cache_de_otro_repo` | repo `o/r`, caché `x/y` | `Pending` |
  | `decision_ok_con_valores` | `SettingsSheet { status Ok, values temperature 0.7 }` | `Store` con 0.7 |
  | `decision_ok_todo_fuera_de_rango` | `status Ok`, solo `temperature 9.0` | `Store(vacío)` |
  | `decision_missing` | `status Missing` | `Store(vacío)` |
  | `decision_restricted` | `status Restricted` | `Restricted` |
  | `json_provider_status_snake_case` | `ProviderStatus::HuggingFace` | `"hugging_face"` |

### T6 — `profile_get`/`profile_reset` con vista del proveedor, y arranque coherente
- **Ficheros/módulos:** `src-tauri/src/commands/profiles.rs`, `src-tauri/src/commands/server.rs` (solo si cambia la firma de `entry_and_profile`), `src-tauri/src/lib.rs` (estado gestionado).
- **Depende de:** T3, T4, T5
- **Cubre:** CA1, CA3, CA4, CA5, CA7, CA11, D9
- **Subtareas:**
  - [x] T6.1 `ProfilesAppState` gana `provider: Arc<Mutex<ProviderDefaultsStore>>`, que se carga en `production_state`.
  - [x] T6.2 `hints_for(entry, models_dir, provider_store) -> (ModelHints, ProviderResolution)`: resume el GGUF, aplica `origin_repo` y `resolve_provider`, y pone `hints.sampling = resolution.values`. Así lo usan `get_profile`, `reset_profile`, `save_profile` (para validar) y `entry_and_profile` (arranque).
  - [x] T6.3 DTO `ProfileView { profile, saved, provider: ProviderView }` con `ProviderView { status, repo, values }`. `profile_get` y `profile_reset` devuelven `ProfileView`. `saved` es `store.get(id).is_some()`.
  - [x] T6.4 Ninguno de estos caminos usa la red (D7): en los tests, la caché es la única fuente de HF.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `get_sin_guardar_con_gguf_con_muestreo` | entrada con `summary.sampling.temperature 0.6` | `saved false`, `profile.temperature 0.6`, `status Gguf` |
  | `get_sin_guardar_con_cache_hf` | entrada `Local` en `models/o/r/m.gguf`, caché `o/r` con `top_k 20` | `profile.top_k 20`, `status HuggingFace`, `repo "o/r"` |
  | `get_pendiente_devuelve_valores_de_la_app` | ídem sin caché | `status Pending`, `profile == default_profile(hints sin muestreo)` |
  | `get_guardado_no_se_pisa` | perfil guardado con `temperature 0.3` y caché con 0.7 | `saved true`, `profile.temperature 0.3`, `provider.values.temperature 0.7` |
  | `reset_devuelve_defecto_con_proveedor` | guardado con 0.3 y caché con 0.7 | `saved false`, `temperature 0.7`; `profiles.json` sin la entrada |
  | `get_referenciado_unavailable` | entrada `Origin::Referenced` | `status Unavailable` |
  | `entrada_y_perfil_usa_la_cache` | sin perfil guardado, caché con 0.7 | `entry_and_profile(..).1.temperature == 0.7` (el arranque lanza con lo que ve la UI, CA4) |
  | `save_valida_campos_nuevos` | `top_k 1001` | `errors[0].field == "top_k"`, no escribe |
  | `json_profile_view_para_la_ui` | `ProfileView` con `status HuggingFace`, `repo "o/r"`, `values` solo con `top_k 20` | `{"profile":{…},"saved":false,"provider":{"status":"hugging_face","repo":"o/r","values":{"temperature":null,"top_p":null,"top_k":20,"min_p":null,"repeat_penalty":null}}}` |

### T7 — Comando `profile_provider_refresh`
- **Ficheros/módulos:** `src-tauri/src/commands/profiles.rs` (o `profiles/provider.rs` si pasa de ~300 líneas), `src-tauri/src/lib.rs` (registro y test `ipc_comandos_de_servidor_y_perfil_registrados`).
- **Depende de:** T6
- **Cubre:** CA2, CA8, CA9, CA10, D7, D8
- **Subtareas:**
  - [x] T7.1 Trait `ProviderSettingsSource` (`async fn settings(&self, repo: &str) -> Result<SettingsSheet, HfError>`). La implementa `HfService`, que llama a `model_sheet(repo).settings`. Los tests usan un doble en memoria con contador de llamadas, sin red (R3).
  - [x] T7.2 `refresh_provider(id, …) -> Result<ProfileView, LibraryError | HfError>`, en este orden:
    - si el GGUF trae muestreo, o no hay repo, devuelve la vista sin llamar a la fuente;
    - si no, llama **una vez** a la fuente y, según `cache_entry_for`, guarda en la caché (`Store`) o devuelve `status Restricted` sin guardar;
    - un error de la fuente se propaga sin tocar la caché, salvo `HfError::NotFound` (repo inexistente), que se guarda como vacío (`status None`) (#327).
  - [x] T7.3 Comando Tauri `profile_provider_refresh(model_id)` con `ErrorPayload`, que toma `HfAppState::service()` y `ProfilesAppState`. Se registra en `lib.rs` y en el test de comandos registrados.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `refresh_guarda_y_devuelve_hf` | fuente → `Ok`, `temperature 0.7`, `top_k 20` | vista `HuggingFace` con 0.7 y 20; caché con la entrada; 1 llamada |
  | `refresh_missing_cachea_vacio` | fuente → `Missing` | `status None`; caché con `values` vacío |
  | `refresh_restricted_no_cachea` | fuente → `Restricted` | `status Restricted`; caché sin entrada |
  | `refresh_error_de_red_no_toca_cache` | fuente → `Err(HfError::Network(..))` con una entrada previa de otro repo | `Err` con código `Network`; caché igual que antes |
  | `refresh_con_gguf_no_llama_a_la_fuente` | GGUF con muestreo | 0 llamadas; `status Gguf` |
  | `refresh_sin_repo_no_llama_a_la_fuente` | entrada `Referenced` | 0 llamadas; `status Unavailable` |
  | `refresh_reescribe_entrada_previa` | caché `o/r` con 0.6, fuente da 0.7 | caché con 0.7 |
  | `refresh_guardado_no_cambia_el_perfil` | perfil guardado con 0.3, fuente da 0.7 | `profile.temperature 0.3`, `provider.values.temperature 0.7` |
  | `refresh_modelo_desconocido` | id `"nada"` | `Err` `UnknownModel`, 0 llamadas |
  | `ipc_comandos_de_servidor_y_perfil_registrados` (ampliado) | `profile_provider_refresh` | registrado |

### T8 — UI: tipos, API y modelo de vista
- **Ficheros/módulos:** `ui/src/lib/server/types.ts`, `api.ts`, `view-model.ts`, `test-support.ts`, `api.test.ts`, `view-model.test.ts`.
- **Depende de:** T6, T7
- **Cubre:** CA6, CA13 (UI), D6, D9
- **Subtareas:**
  - [x] T8.1 Tipos `ProviderStatus`, `ProviderSampling`, `ProviderView` y `ProfileView`. `ModelProfile` con `top_k`, `min_p` y `repeat_penalty`. Se actualiza el comentario de cabecera con el test `json_profile_view_para_la_ui`.
  - [x] T8.2 `profileGet`/`profileReset` devuelven `ProfileView`. Nuevo `profileProviderRefresh(modelId)`.
  - [x] T8.3 `validateProfile` comprueba también `top_k` (entero), `min_p` y `repeat_penalty` (número), en el orden del formulario.
  - [x] T8.4 Funciones puras:
    - `applyProviderValues(draft, values): ModelProfile` copia solo los campos no nulos;
    - `differsFromProvider(draft, values): boolean`;
    - `providerNote(view, failed): { text, action: "apply" | "retry" | null }` con los textos exactos de D6;
    - `providerValuesLabel(values)` («temperatura 0,6 · top-p 0,95 · top-k 20 · min-p 0 · penalización 1,05», con `formatSetting`, omitiendo los nulos);
    - `shouldAdoptRefreshed(loaded: ProfileView, draft, refreshed: ProfileView): boolean`, que solo es cierto si `!loaded.saved` y `draft` es igual en profundidad a `loaded.profile`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `api: profile_provider_refresh` (en la tabla de `api.test.ts`) | `profileProviderRefresh("m")` | `invoke("profile_provider_refresh", { modelId: "m" })` |
  | `valida_campos_nuevos_no_enteros` | `top_k 1.5` | `[{ field: "top_k", reason: "Introduce un número entero" }]` |
  | `valida_min_p_y_penalizacion_no_numericos` | `min_p NaN`, `repeat_penalty NaN` | errores en `min_p` y `repeat_penalty`, en ese orden |
  | `aplicar_solo_campos_presentes` | draft `port 9000`, `temperature 0.8`; `values { temperature 0.7, top_k 20, resto null }` | `temperature 0.7`, `top_k 20`, `port 9000`, `top_p` sin cambios |
  | `aplicar_no_muta_el_borrador` | ídem | el objeto original no cambia |
  | `difiere_del_proveedor` | draft igual a los valores / draft distinto / `values` todo `null` | `false` / `true` / `false` |
  | `nota_por_estado` | cada `ProviderStatus` y `failed = true` | el texto y la acción de la tabla D6 |
  | `etiqueta_de_valores` | `{ temperature 0.6, top_p 0.95, top_k 20, min_p null, repeat_penalty 1.05 }` | `"temperatura 0,6 · top-p 0,95 · top-k 20 · penalización 1,05"` (con el formato real de `formatSetting`) |
  | `adoptar_si_intacto_y_sin_guardar` | `loaded.saved false`, `draft` igual a `loaded.profile` | `true` |
  | `no_adoptar_si_editado` | `draft.port` cambiado | `false` |
  | `no_adoptar_si_guardado` | `loaded.saved true` | `false` |

### T9 — UI: campos nuevos en el formulario
- **Ficheros/módulos:** `ui/src/lib/server/ProfileForm.svelte`, `ui/src/lib/server/ProfilePanel.test.ts`.
- **Depende de:** T8
- **Cubre:** CA13 (UI)
- **Subtareas:**
  - [x] T9.1 Campos «Top-k» (`step="1"`), «Min-p» (`step="0.01"`) y «Penalización por repetición» (`step="0.05"`) con `Field` y `errorFor`, detrás de «Top-p». Sin `style=` (memoria `csp-estricta`).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `formulario_muestra_campos_nuevos` | draft con `top_k 20`, `min_p 0.05`, `repeat_penalty 1.1` | tres inputs con etiqueta accesible y esos valores |
  | `formulario_muestra_error_de_top_k` | `errors [{ field: "top_k", reason: "x" }]` | el input de top-k tiene `aria-invalid="true"` y el mensaje |
  | `editar_top_k_actualiza_borrador` | escribir 30 en «Top-k» | `draft.top_k === 30` |

### T10 — UI: nota del proveedor, acciones y flujo en Ejecución
- **Ficheros/módulos:** `ui/src/lib/server/ProviderNote.svelte` (nuevo), `ProfilePanel.svelte`, `ui/src/views/Run.svelte`, `ui/src/lib/server/run.css`, `ProfilePanel.test.ts`, `ui/src/views/Run.test.ts`.
- **Depende de:** T8, T9
- **Cubre:** CA1, CA2, CA3, CA5, CA6, CA7, CA8, CA9, CA10, CA11, CA14, CA15
- **Subtareas:**
  - [ ] T10.1 `ProviderNote` muestra el texto de `providerNote` y, según `action`, el botón «Usar valores del proveedor», «Volver a consultar» o «Reintentar». La zona va en `aria-live="polite"` para anunciar el cambio de «Buscando…» al resultado.
  - [ ] T10.2 `ProfilePanel` recibe `provider`, `providerFailed`, `onApplyProvider` y `onRefreshProvider`, y coloca la nota bajo el formulario.
  - [ ] T10.3 `Run.svelte` guarda `loaded: ProfileView` y en `loadProfile` usa el `ProfileView`. Si `status === "pending"`, lanza `refreshProvider()` una vez, protegido por `latestProfileRequest`. La respuesta se aplica con `shouldAdoptRefreshed`; si no, solo actualiza `provider`. Un error pone `providerFailed = true` y no se muestra en `RunNotices`: la nota ya lo explica. `save()` con éxito pone `loaded.saved = true`.
  - [ ] T10.4 «Usar valores del proveedor» → `draft = applyProviderValues(draft, provider.values)` sin llamar a `profile_save`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `nota_gguf_sin_consulta` | `profile_get` → `status gguf` | texto «metadatos del GGUF»; `callsTo("profile_provider_refresh")` con longitud 0 |
  | `pendiente_consulta_y_adopta` | `profile_get` → `pending`; `refresh` → `hugging_face` con `temperature 0.7` | 1 llamada a `refresh`; el input de temperatura vale 0.7; la nota incluye `o/r` |
  | `cache_no_consulta` | `profile_get` → `hugging_face` | 0 llamadas a `refresh` |
  | `guardado_muestra_boton_y_no_pisa` | `saved true`, `temperature 0.3`, proveedor con 0.7 | input 0.3; botón «Usar valores del proveedor» visible |
  | `usar_valores_no_guarda` | pulsar el botón | input 0.7; `callsTo("profile_save")` con longitud 0; el botón desaparece |
  | `restablecer_usa_valores_del_proveedor` | `profile_reset` → `ProfileView` con 0.7 | input 0.7 |
  | `error_de_red_muestra_reintentar` | `refresh` rechaza con `{ code: "Network" }` | texto «No se pudieron consultar…»; tras pulsar «Reintentar» con `refresh` → `hugging_face`, el input vale 0.7 y hay 2 llamadas en total |
  | `sin_ajustes_volver_a_consultar` | `refresh` → `none` | texto de `none`; botón «Volver a consultar» que hace 1 llamada más |
  | `restringido_muestra_texto` | `refresh` → `restricted` | texto de `restricted` |
  | `sin_proveedor_unavailable` | `profile_get` → `unavailable` | texto de `unavailable`; 0 llamadas a `refresh` |
  | `borrador_editado_no_se_pisa` | `refresh` pendiente; el usuario cambia el puerto a 9000; se resuelve con 0.7 | puerto 9000 y temperatura 0.8; botón visible |
  | `respuesta_tardia_de_otro_modelo` | se elige A (refresh pendiente) y luego B (`gguf`); se resuelve el de A | la nota y el borrador son los de B |

### T11 — Documentación
- **Ficheros/módulos:** `docs/MVP.md` (sección D), `docs/plans/038-explorar-ficha-tecnica.md` (solo una nota en D16 que enlace a este plan, si el equipo lo acepta en un plan cerrado; si no, nada).
- **Depende de:** T10
- **Cubre:** —
- **Subtareas:**
  - [ ] T11.1 La sección D de MVP enumera los campos nuevos y explica que el perfil por defecto parte de los valores del proveedor (GGUF → HF → app).
- **Tests unitarios:** ninguno (solo documentación). Lo comprueba el gate (lint de Markdown, si existe).

## Fuera de alcance

- `max_new_tokens` (sería `--n-predict`), `do_sample`, `penalty_last_n`, `xtc_*`, `mirostat*` y `general.sampling.sequence`.
- Valores distintos por modo (razonamiento / instrucción) que algunos proveedores solo publican en la prosa del README (igual que en el plan 038).
- Rellenar desde la ficha técnica de Explorar (botón «Aplicar estos ajustes al ejecutar» en Explorar): aquí solo se trata la sección Ejecución.
- Guardar el repo de origen en la biblioteca al terminar la descarga (D3 lo deduce de la ruta).
- Limpiar las entradas de `provider_defaults.json` de modelos borrados: quedan huérfanas, pesan pocos bytes y no afectan a nada. Si hace falta, irá en una issue.
- Timeout propio de la consulta a HF: el cliente actual no lo tiene, y la consulta no bloquea el formulario (ver Riesgos).
- Mostrar los ajustes de muestreo del GGUF en la Biblioteca.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Un fichero colocado a mano en `models/a/b/x.gguf` consulta un repo ajeno (D3). | `RepoId::parse` estricto. Un 404 se cachea como «sin ajustes» y no tiene más efecto. La nota muestra el repo consultado, así que el usuario lo ve. P1 permite cambiar a «guardar el repo al descargar». |
| La consulta a HF se cuelga (el cliente no tiene timeout). | No bloquea: el formulario ya tiene los valores de la app y se puede guardar o lanzar. La nota se queda en «Buscando…» y al cambiar de modelo se vuelve a intentar. |
| Cambiar la forma de `profile_get`/`profile_reset` rompe tests de UI existentes (`Run.test.ts`). | T8 y T10 actualizan los dobles. `json_profile_view_para_la_ui` fija la forma en ambos lados. |
| Añadir `--top-k 40 --min-p 0.05 --repeat-penalty 1` cambia el comportamiento de los perfiles ya guardados respecto a hoy. | Son exactamente los valores por defecto de llama-server, así que el resultado es equivalente. Lo fija el test de `args`. |
| La conversión de `f64` a `f32` da textos como `0.699999988` en los argumentos. | Ya pasa hoy con `temperature`, y `f32::to_string` da la representación más corta (`0.7`). El test de `args` con 0.7 y 1.05 lo fija. |
| La temperatura del GGUF o de HF supera el máximo del perfil (2.0) y el usuario no entiende por qué no se aplica. | D4 la descarta y la nota no la muestra, así que no hay contradicción visible. P3 deja abierta la opción de ampliar el rango. |
| `GgufSummary` gana un campo y hay literales en los tests de otros módulos. | T3 actualiza todos los literales. `#[serde(skip)]` evita cambiar la forma JSON de la biblioteca. |

## Preguntas abiertas

> **Resueltas por el usuario (2026-12-17):** P1: el repo se deduce de la ruta (D3). P2: se añaden `top_k`, `min_p` y `repeat_penalty` (D1). P3: la temperatura máxima sigue en 2.0 y los valores mayores se descartan (D4). P4: consulta automática en segundo plano la primera vez (D7).

- **P1 — Origen del repo.** ¿Vale deducirlo de la ruta `models_dir/<owner>/<repo>/…` (D3: cubre los modelos ya descargados y no persiste nada nuevo), o se prefiere guardar el repo al terminar cada descarga, como proponía D16 del plan 038 (más exacto, pero no cubre lo ya descargado)?
- **P2 — Campos nuevos.** ¿Se amplía el perfil con `top_k`, `min_p` y `repeat_penalty` (D1), o el plan se limita a temperatura y top-p? Sin los campos nuevos, la recomendación típica de Qwen (`top_k 20`) no se aplicaría.
- **P3 — Temperatura máxima.** El perfil admite hoy hasta 2.0. ¿Se mantiene, y se descartan los valores mayores del proveedor (D4), o se amplía el rango?
- **P4 — Consulta automática.** ¿Se consulta HF automáticamente la primera vez que se abre un modelo sin valores en el GGUF (D7), o solo cuando el usuario pulsa «Buscar valores del proveedor»? La automática necesita red, pero solo la primera vez por modelo.
