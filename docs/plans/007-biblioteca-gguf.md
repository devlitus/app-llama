# 007 — Biblioteca local y lector de metadatos GGUF

- **Tipo:** feature
- **Estado:** hecho
- **Rama:** feat/007-biblioteca-gguf
- **Fase del roadmap:** 4. Biblioteca + GGUF ([docs/MVP.md](../MVP.md), funcionalidad C)

## Objetivo

Que el usuario vea en la pantalla Biblioteca todos sus modelos GGUF locales (descargados o importados) con su arquitectura, contexto de entrenamiento, nº de parámetros, cuantización y plantilla de chat, sin cargar el modelo. Desde ahí puede borrarlos, abrir su carpeta, elegir el directorio de modelos e importar un `.gguf` que ya tenga en disco.

## Contexto

### Lo que ya existe en `main` (003, 004, 005 y 006 hechos; 006 mergeado en la PR #97)

- **Organización:** un único crate `app-llama-core` (`crates/core`) con módulos. `crates/core/src/lib.rs` ya declara `pub mod config;` y `pub mod gguf;`, pero los dos ficheros solo tienen el comentario de módulo (`//! Perfiles, ajustes y rutas (fases 4-5).` y `//! Lector de metadatos GGUF (fase 4).`). No existe `library/`. `src-tauri/` (crate `app-llama`, lib `app_llama_lib`) depende de `app-llama-core`. La UI está en `ui/` (Svelte 5 + TypeScript, Vitest, `@testing-library/svelte`, `mockIPC` de `@tauri-apps/api/mocks`).
- **Dependencias:** `core` ya tiene `serde`, `serde_json`, `thiserror`, `tokio`, `fs4` y, en dev, `tempfile`. **No** hay `directories` ni `toml`, y **no hacen falta**: las rutas las da Tauri (`app_local_data_dir()`) y la persistencia del proyecto es JSON. `src-tauri` ya tiene `tauri-plugin-dialog` (registrado en `lib.rs`) y `ui/` ya tiene `@tauri-apps/plugin-dialog`. **No** existe `tauri-plugin-opener`: hay que añadirlo (solo en Rust, T11).
- **Directorio de modelos de 006:** no hay ajuste. `src-tauri/src/commands/downloads.rs` lo fija con `const MODELS_DIR: &str = "models"` y `production_state` pasa `data_dir.join(MODELS_DIR)` con `data_dir = app.path().app_local_data_dir()` (en Windows `%LOCALAPPDATA%\io.github.devlitus.appllama\models`; decisión del usuario del 2026-11-28 hasta esta fase). `download::ManagerDeps { models_dir: PathBuf, .. }` lo recibe una sola vez y `DownloadManager::build_files` lo usa al encolar: el destino es `<models_dir>/<owner>/<name>/<ruta de HF>` (con `safe_join`). Cada `FileSpec.dest` se guarda **absoluto** en `downloads.json`, así que cambiar el directorio solo afecta a las descargas que se encolen después. **T5 crea el ajuste y T6 hace que el gestor lo pueda cambiar en caliente**; no se duplica nada.
- **Ficheros a medias de 006:** cada fichero se escribe en `<dest>.part` (`download::part_path`, añade `.part` al nombre completo: `m.gguf.part`). Al verificar todas las partes, `download::finalize_unit` las renombra a su nombre final **en orden** y revierte si un `rename` falla. Por tanto: nunca queda un `.gguf` con bytes a medias (el `rename` es atómico), pero si el proceso muere a mitad de `finalize_unit` de un split pueden quedar a la vista **algunas** partes `.gguf` completas y otras como `.part` (el siguiente arranque de la unidad lo completa, `is_already_renamed`). El escaneo lo verá como `Incomplete` hasta entonces; es lo correcto.
- **Patrón de persistencia:** `runtime/state.rs` (`runtime.json`) y `download/store.rs` (`downloads.json`): JSON con campo `schema`, escritura a `<f>.tmp` + `rename`, un fichero ausente equivale al valor por defecto, uno ilegible (no UTF-8, JSON roto o `schema` distinto) se copia a `<f>.bak` y se arranca con el valor por defecto, y cualquier otro error de lectura se devuelve sin tocar nada. Este plan lo sigue para `settings.json` y `library.json` (no TOML).
- **Nombres de split y cuantización (005/006):** `hf/quant.rs` expone `pub(crate) strip_gguf_extension`, `pub(crate) parse_valid_split_suffix(stem) -> Option<SplitSuffix { prefix_len, index, total }>` (prefijo no vacío, 5 dígitos, `1 ≤ index ≤ total`; `x-00000-of-00002` es un fichero único) y `pub fn extract_quant(path)` (cuantización en mayúsculas desde el nombre, la de más a la derecha gana, también tras quitar el sufijo de split). `download::display_name(path)` quita sufijo de split y `.gguf`. **Se reutilizan**: no se crean `gguf/split_name.rs` ni `quantization_from_file_name`. Lo único nuevo es la tabla numérica `general.file_type → etiqueta` (`gguf/file_type.rs`), que no existe en `hf/`.
- **Espacio en disco (006):** `download::{DiskSpace, Fs4DiskSpace, check_space, SPACE_MARGIN}` (1 GiB de margen) y `FakeDiskSpace` en tests. La importación por copia los reutiliza (antes estaba fuera de alcance porque no existía).
- **Puente Tauri:** `src-tauri/src/commands/error.rs` → `ErrorPayload { code: &'static str, message: String }`. Cada módulo implementa `From<XxxError> for ErrorPayload` con un `code` por variante y mensajes en español; los de E/S son **fijos** y no incluyen rutas ni el detalle del SO (`download_error_message`). Los tests `json_*_para_la_ui` fijan el JSON que espeja la UI. Los eventos usan el prefijo del módulo (`runtime://progress`, `downloads://state`, `downloads://progress`). `src-tauri/src/lib.rs` registra los comandos en `register()` y crea los estados en `setup` (`app.manage`). `DownloadsAppState { manager: Arc<DownloadManager> }` tiene el campo privado. `capabilities/default.json` concede `core:default` y `dialog:allow-open`.
- **UI:** `ui/src/views/Library.svelte` es un marcador ("Próximamente"). La navegación (`ui/src/lib/navigation.ts`, `App.svelte`) ya tiene la sección `library` ("Biblioteca"). Formato de bytes: `formatBytes` en `ui/src/lib/downloads/format.ts` (binario, `B`/`KiB`/`MiB`/`GiB`, un decimal con coma: `4,1 GiB`) y `formatGiB` en `ui/src/lib/hf/view-model.ts` (siempre GiB). Errores: `ui/src/lib/errors.ts` → `ErrorPayload` y `errorMessage(error)`. Eventos de descargas: `onDownloadState` en `ui/src/lib/downloads/api.ts`. Diálogo de fichero: `open` de `@tauri-apps/plugin-dialog` (ver `ui/src/lib/runtime/api.ts`). Las barras de progreso son `<progress>` sin atributo `style` (decisión `csp-estricta`).
- **Contrato que espera 008** (`docs/plans/008-ejecucion-servidor.md`): por modelo, `id: String`, `path` del primer shard, `context_length`, `block_count` y `chat_template`. Este plan añade `block_count` (`{arch}.block_count`) al resumen para no tener que reabrirlo en 008.

### Módulos que se crean o tocan

| Módulo | Contenido |
|---|---|
| `crates/core/src/gguf/` | Lector binario acotado, cabecera, metadatos, tensores, tabla de `file_type`, tabla de tipos ggml (`ggml_type.rs`) y resumen. Solo `std` + `thiserror` + `serde` (y `crate::hf::extract_quant`). |
| `crates/core/src/config/` | `json_file.rs` (carga y guardado con el patrón del proyecto) y `settings.rs` (`settings.json`, directorio de modelos). |
| `crates/core/src/library/` | Índice de referencias (`library.json`), agrupación de shards, escaneo, borrado e importación. Módulo propio porque combina `gguf`, `config` y `download` (decisión del usuario, 2026-11-26). |
| `crates/core/src/download/manager.rs` | `set_models_dir` (T6). |
| `src-tauri/src/commands/library.rs` | Estado, comandos finos y `From<LibraryError> for ErrorPayload`. |
| `ui/src/lib/library/` + `ui/src/views/Library.svelte` | Tipos, API, formato, componentes y la vista. |

### Formato GGUF (verificado el 2026-11-26)

Fuente: [ggml/docs/gguf.md](https://github.com/ggml-org/ggml/blob/master/docs/gguf.md), [llama.cpp/include/llama.h](https://github.com/ggml-org/llama.cpp/blob/master/include/llama.h) (`enum llama_ftype`) y [gguf-py/gguf/constants.py](https://github.com/ggml-org/llama.cpp/blob/master/gguf-py/gguf/constants.py).

- **Cabecera:** `magic` u32 = bytes `GGUF` (`0x46554747` leído en little-endian) · `version` u32 · `tensor_count` u64 · `metadata_kv_count` u64. v1 usaba u32 para los contadores: **no se soporta**. v2 pasó a u64. v3 añade big-endian, que el formato no señaliza. Se detecta por `version`: si leído en LE vale 2 o 3, el fichero es LE; si solo vale 2 o 3 leído en BE, es BE.
- **String:** `len` u64 + `len` bytes UTF-8, sin terminador nulo. Las claves son ASCII y miden 65 535 bytes como máximo.
- **Tipos de valor** (u32): 0 UINT8, 1 INT8, 2 UINT16, 3 INT16, 4 UINT32, 5 INT32, 6 FLOAT32, 7 BOOL (1 byte: 0 o 1, cualquier otro valor es inválido), 8 STRING, 9 ARRAY, 10 UINT64, 11 INT64, 12 FLOAT64.
- **Array:** tipo de elemento u32 + longitud u64 (en elementos) + elementos. Puede anidarse.
- **Info de tensor** (tras los KV): nombre (string) · `n_dims` u32 · `n_dims` × u64 · tipo u32 (`enum ggml_type`) · offset u64. `GGML_MAX_DIMS` = 4. El nº de parámetros es la suma de los productos de las dimensiones: se calcula **sin leer los datos de los tensores**. La spec no define `general.parameter_count`; `general.size_label` (p. ej. `7B`) se muestra como apoyo si existe.
- **Zona de datos** (verificado el 2026-11-28 en [ggml/src/gguf.cpp](https://github.com/ggml-org/llama.cpp/blob/master/ggml/src/gguf.cpp), `gguf_init_from_reader`, y [src/llama-model-loader.h](https://github.com/ggml-org/llama.cpp/blob/master/src/llama-model-loader.h), `llama_tensor_weight`): si hay al menos un tensor, los datos empiezan en `data_start = GGML_PAD(posición tras las infos, alignment)` (relativo al inicio del GGUF, que aquí es el inicio del fichero); sin tensores no hay salto. El `offset` de cada tensor es **relativo a `data_start`**. Bytes de un tensor = `ggml_nbytes` = `ne[0] / blck_size × type_size × ne[1] × ne[2] × ne[3]`; `gguf.cpp` rechaza `blck_size == 0` (tipo retirado) y `ne[0] % blck_size != 0` ("not a multiple of block size") y un tipo `>= GGML_TYPE_COUNT` ("invalid ggml type"). Al cargar, llama.cpp exige por tensor `data_start + offset + nbytes <= tamaño del fichero` (y trata el desbordamiento como error): "tensor '%s' data is not within the file bounds, model is corrupted or incomplete". `gguf.cpp` exige además offsets contiguos (`offset == tamaño acumulado con relleno`); este plan **no** lo comprueba (fuera de alcance).
- **`general.alignment`** (verificado el 2026-11-28 en `gguf.cpp`): si existe, debe ser de tipo **UINT32** (cualquier otro tipo es error: "key '%s' must be of type %s but is %s"); por defecto `GGUF_DEFAULT_ALIGNMENT` = 32; si vale 0 o no es potencia de dos, error ("alignment %zu is not a power of 2"). La comprobación se hace aunque no haya tensores.
- **Claves que se usan:** `general.architecture`, `general.name`, `general.size_label` (strings), `general.file_type` (u32), `general.alignment` (solo u32, ver arriba), `{arch}.context_length` y `{arch}.block_count` (enteros; la spec dice u64 y llama.cpp escribe u32, así que se acepta cualquier entero no negativo), `tokenizer.chat_template` (string, Jinja), `split.no`, `split.count`, `split.tensors.count` (enteros; `gguf-split` los escribe como u16/u16/i32, así que se acepta cualquier entero no negativo).
- **`general.file_type` → etiqueta:** 0 F32, 1 F16, 2 Q4_0, 3 Q4_1, 7 Q8_0, 8 Q5_0, 9 Q5_1, 10 Q2_K, 11 Q3_K_S, 12 Q3_K_M, 13 Q3_K_L, 14 Q4_K_S, 15 Q4_K_M, 16 Q5_K_S, 17 Q5_K_M, 18 Q6_K, 19 IQ2_XXS, 20 IQ2_XS, 21 Q2_K_S, 22 IQ3_XS, 23 IQ3_XXS, 24 IQ1_S, 25 IQ4_NL, 26 IQ3_S, 27 IQ3_M, 28 IQ2_S, 29 IQ2_M, 30 IQ4_XS, 31 IQ1_M, 32 BF16, 36 TQ1_0, 37 TQ2_0, 38 MXFP4_MOE, 39 NVFP4, 40 Q1_0, 41 Q2_0, 42 F8_E4M3. 4, 5, 6, 33, 34 y 35 están retirados y 1024 es `GUESSED`: se tratan como desconocidos y se recurre a `hf::extract_quant` sobre el nombre del fichero.
- **Splits:** el nombre sigue el patrón `<base>-NNNNN-of-MMMMM.gguf` (el de `parse_valid_split_suffix`). Los KV generales viajan en el shard 1; cada shard lleva sus propias infos de tensor.

### Tipos ggml: tamaño de bloque y de tipo (verificado el 2026-11-28)

Fuente: rama `master` de ggml-org/llama.cpp a 2026-11-28: [ggml/include/ggml.h](https://github.com/ggml-org/llama.cpp/blob/master/ggml/include/ggml.h) (`enum ggml_type`, `GGML_TYPE_COUNT` = 44), [ggml/src/ggml.c](https://github.com/ggml-org/llama.cpp/blob/master/ggml/src/ggml.c) (`type_traits[]`: `.blck_size`, `.type_size`) y [ggml/src/ggml-common.h](https://github.com/ggml-org/llama.cpp/blob/master/ggml/src/ggml-common.h) (`QK*` y `static_assert(sizeof(block_*) == …)`, con `ggml_half` = 2 bytes, `QK_K` = 256 y `K_SCALE_SIZE` = 12). `type_size` es el tamaño en bytes de un bloque de `blck_size` elementos.

| id | tipo | blck_size | type_size | | id | tipo | blck_size | type_size |
|---|---|---|---|---|---|---|---|---|
| 0 | F32 | 1 | 4 | | 21 | IQ3_S | 256 | 110 |
| 1 | F16 | 1 | 2 | | 22 | IQ2_S | 256 | 82 |
| 2 | Q4_0 | 32 | 18 | | 23 | IQ4_XS | 256 | 136 |
| 3 | Q4_1 | 32 | 20 | | 24 | I8 | 1 | 1 |
| 6 | Q5_0 | 32 | 22 | | 25 | I16 | 1 | 2 |
| 7 | Q5_1 | 32 | 24 | | 26 | I32 | 1 | 4 |
| 8 | Q8_0 | 32 | 34 | | 27 | I64 | 1 | 8 |
| 9 | Q8_1 | 32 | 36 | | 28 | F64 | 1 | 8 |
| 10 | Q2_K | 256 | 84 | | 29 | IQ1_M | 256 | 56 |
| 11 | Q3_K | 256 | 110 | | 30 | BF16 | 1 | 2 |
| 12 | Q4_K | 256 | 144 | | 34 | TQ1_0 | 256 | 54 |
| 13 | Q5_K | 256 | 176 | | 35 | TQ2_0 | 256 | 66 |
| 14 | Q6_K | 256 | 210 | | 39 | MXFP4 | 32 | 17 |
| 15 | Q8_K | 256 | 292 | | 40 | NVFP4 | 64 | 36 |
| 16 | IQ2_XXS | 256 | 66 | | 41 | Q1_0 | 128 | 18 |
| 17 | IQ2_XS | 256 | 74 | | 42 | Q2_0 | 64 | 18 |
| 18 | IQ3_XXS | 256 | 98 | | 43 | F8_E4M3 | 1 | 1 |
| 19 | IQ1_S | 256 | 50 | | | | | |
| 20 | IQ4_NL | 32 | 18 | | | | | |

- **Retirados** (en `type_traits` con `blck_size = 0`, "REMOVED"): 4 (Q4_2), 5 (Q4_3), 31 (Q4_0_4_4), 32 (Q4_0_4_8), 33 (Q4_0_8_8), 36 (IQ4_NL_4_4), 37 (IQ4_NL_4_8), 38 (IQ4_NL_8_8). llama.cpp no carga un fichero que los use: aquí son `Corrupt`.
- **Desconocidos** (id ≥ 44): llama.cpp de hoy los rechaza, pero pueden ser tipos más nuevos que esta tabla. **No** son `Corrupt`: el tensor solo aporta su `offset` como cota inferior del fin de los datos (decisión del usuario, 2026-11-28).
- Los ids de `ggml_type` **no** coinciden con los de `general.file_type` (`llama_ftype`): son dos tablas distintas (`ggml_type.rs` y `file_type.rs`).

### Decisiones del usuario aplicadas (2026-11-26)

Un único crate `app-llama-core` con módulos (`crates/core/src/gguf/`, `config/`, `library/`). Se acepta el módulo `library/`. Tamaños en **unidades binarias** con el formato que ya usa la UI (`formatBytes` de `ui/src/lib/downloads/format.ts`). **Sin pruebas manuales en Mac**: la comprobación en vivo (CA11, T14.5) es solo en Windows y macOS se cubre por CI.

### Decisiones por defecto de este plan (propuestas por el planner)

1. **Ajustes en `app_local_data_dir()/settings.json`** (`{ "schema": 1, "models_dir": null | "<ruta>" }`) y el índice en `app_local_data_dir()/library.json` (`{ "schema": 1, "references": [...] }`). Es el mismo directorio que `downloads.json` y que el directorio de modelos por defecto, y el ajuste es una ruta de un disco local: no debe viajar en un perfil itinerante (`app_data_dir()`, *Roaming*). Sin ajuste guardado, el directorio de modelos es `app_local_data_dir()/models`, el que ya usa 006, así que los modelos descargados hasta hoy siguen apareciendo.
2. **Destino de la copia al importar: `<models_dir>/imported/<nombre del fichero>`** (todos los shards juntos). Motivos: las descargas de 006 van a `<models_dir>/<owner>/<name>/` y una copia dentro de `imported/` nunca comparte ruta con un destino de descarga (un fichero directamente en `imported/` frente a `imported/<name>/…` de un hipotético usuario de HF llamado `imported`), así que no puede disparar `DestinationExists` en 006 ni al revés; además deja la raíz del directorio ordenada y al borrar el último importado se borra la carpeta vacía (T9).
3. **Nombre visible = nombre del fichero** sin sufijo de split ni `.gguf` (`download::display_name`), no `general.name`: varias cuantizaciones del mismo modelo comparten `general.name` y no se distinguirían. `general.name` se muestra en el detalle.
4. **Errores hacia la UI con `ErrorPayload`**, nunca `String`. Códigos = nombre de la variante. Mensajes de E/S fijos, sin rutas ni detalle del SO.
5. **Abrir carpeta desde Rust** con la función libre `tauri_plugin_opener::reveal_item_in_dir` (verificado en docs.rs, `tauri-plugin-opener` 2.7.3: las funciones libres no pasan por el *scope* ni por permisos). La webview no recibe ningún permiso `opener:*` y nunca pasa rutas a abrir.
6. **Confirmación de borrado** con `ask` de `@tauri-apps/plugin-dialog`, que invoca `plugin:dialog|message` (comprobado en `guest-js/index.ts`), así que hay que conceder `dialog:allow-message`.
7. **Integración con 006 (pequeña, dentro de alcance):** (a) cambiar el directorio de modelos actualiza también el `DownloadManager` en caliente: las descargas que se encolen después van al directorio nuevo y las que ya están en la cola conservan su destino; (b) la vista Biblioteca escucha `downloads://state` y recarga la lista cuando una unidad pasa a `Completed`.
8. **Profundidad del escaneo: hasta 5 niveles de carpeta** bajo `models_dir` (`<owner>/<name>/` de 006 más hasta 3 subcarpetas de la ruta de HF, p. ej. `BF16/`), sin seguir enlaces simbólicos ni *junctions*.
9. **Una importación a la vez**: el estado de Tauri la reserva (como `begin_install` de `runtime.rs`); una segunda devuelve `ImportInProgress`. Con esa reserva, un `<dest>.importing` que ya exista solo puede ser el resto de una caída y se sobrescribe.

### Decisiones de diseño

1. **Lectura acotada.** El lector trabaja sobre `Read + Seek`, conoce la longitud total del fichero y comprueba **antes** de cada lectura o salto que los bytes declarados caben en lo que queda. Así un fichero truncado da `Truncated` en lugar de un salto más allá del final o una reserva gigante. Las claves que no interesan (p. ej. `tokenizer.ggml.tokens`, con más de 100 000 strings) se **saltan** sin reservar memoria.
2. **Límites:** clave ≤ 65 535 bytes · string conservado ≤ 16 MiB · nombre de tensor ≤ 65 535 bytes · anidamiento de arrays ≤ 4 · `n_dims` entre 1 y 4 · `metadata_kv_count` ≤ bytes restantes / 13 y `tensor_count` ≤ bytes restantes / 32 (tamaños mínimos de un KV y de una info de tensor; el de una info de tensor es nombre vacío 8 + `n_dims` 4 + una dimensión 8 + tipo 4 + offset 8 = 32). Las dos cotas se comprueban en `read_header` (`MIN_KV_BYTES`, `MIN_TENSOR_INFO_BYTES`). Si se supera un límite, `Corrupt`. Las multiplicaciones y sumas de dimensiones usan `checked_*`: si se desbordan, `Corrupt`.
3. **Un fichero malo no rompe la biblioteca.** El escaneo nunca falla por un modelo: cada entrada lleva un `status` (`Ready`, `Incomplete { missing }`, `Invalid { reason }`, `Missing`).
4. **Identidad del modelo.** `id` = ruta absoluta del primer shard (o del único fichero) como texto, tal como la construye el escaneo. Las órdenes que reciben un `id` (borrar, abrir carpeta) **vuelven a escanear** y solo actúan si el `id` está en el resultado. Así la UI nunca puede pedir que se borre o se abra una ruta arbitraria. Un fichero cuya ruta no es UTF-8 válido no se puede representar como `id` y se omite del escaneo.
5. **Origen.** `Local` (dentro del directorio de modelos) o `Referenced` (importado por referencia, guardado en `library.json`). Borrar un modelo `Referenced` solo lo quita del índice: **nunca** se borra un fichero del usuario fuera del directorio de modelos. Una referencia que también aparece en el escaneo local se muestra una sola vez, como `Local`.
6. **Cambiar el directorio de modelos** actualiza el ajuste y el gestor de descargas. No mueve los modelos existentes.
7. **Escaneo recursivo** (decisión por defecto 8). Solo se consideran ficheros cuya extensión es `.gguf` (sin distinguir mayúsculas), así que `.gguf.part` (006) y `.gguf.importing` (T10) se ignoran. Los splits se agrupan por (directorio, prefijo, total) con `parse_valid_split_suffix`.
8. **Copia de importación** a `<dest>.importing` y `rename` al terminar, con la comprobación de que el destino no existe justo antes (en Windows y en POSIX `rename` sobrescribe). Si falla, se borran los temporales y los finales ya renombrados de esa importación. Nunca se sobrescribe un fichero existente.
9. **Fin exacto de los datos de tensor, sin leerlos** (decisión del usuario, 2026-11-28, issue #98). Al recorrer las infos se calcula, para cada tensor, `fin = offset + ne[0] / blck_size × type_size × ne[1] × ne[2] × ne[3]` con la tabla de tipos ggml y `checked_*`, y se guarda el máximo (`data_len`, relativo a `data_start`). Tipo retirado o `ne[0] % blck_size != 0` → `Corrupt` (como `gguf.cpp`). Tipo desconocido (id ≥ 44) → `fin = offset`. Si hay tensores, `data_start = align_up(posición tras las infos, alignment)` y el resumen exige `data_start + data_len <= longitud` con `ByteReader::ensure_available(relleno + data_len)` (así el error es `Truncated { offset: posición tras las infos, needed: relleno + data_len }`); un desbordamiento al sumar o alinear es `Corrupt`. Es la misma regla que aplica llama.cpp al cargar (`llama_tensor_weight`). Sin tensores no se exige relleno. No se comprueba la contigüidad de los offsets ni el relleno entre tensores (fuera de alcance).
10. **`general.alignment`** se pide en el resumen y solo se acepta como `MetaValue::U32`; otro tipo escalar, 0 o un valor que no es potencia de dos → `Corrupt`; ausente → 32. Se valida aunque no haya tensores (como `gguf.cpp`). Si llega como **array**, `read_metadata` no la conserva (los arrays siempre se saltan) y se usa 32: llama.cpp lo rechazaría, pero no compensa cambiar `read_metadata` por un fichero así.

## Criterios de aceptación

- **CA1 — Metadatos v2 y v3.** Dado un GGUF sintético v2 o v3 (LE, y también v3 BE) con `general.architecture = "llama"`, `llama.context_length = 4096`, `llama.block_count = 32`, `general.file_type = 15`, `tokenizer.chat_template = "{{x}}"` y dos tensores de `[4096, 32000]` y `[4096]`, cuando se lee su resumen, entonces se obtienen la arquitectura `llama`, el contexto `4096`, `block_count` `32`, `131 076 096` parámetros, la cuantización `Q4_K_M` y la plantilla `{{x}}`. Lo verifican los tests de T2–T4.
- **CA2 — Sin leer tensores.** Dado un GGUF sintético con 1 KiB de metadatos seguidos de 8 MiB de datos de tensor, cuando se lee su resumen a través de un lector que cuenta bytes, entonces se leen menos de `offset de inicio de los datos + 64 KiB` bytes. Test `resumen_no_lee_datos_de_tensores` (T4).
- **CA3 — Ficheros corruptos, truncados y temporales.** Dado un GGUF válido con KV de todos los tipos y tensores de tipos ggml reales (F32 y Q8_0) **con sus datos completos**, truncado en **cada** offset entre 0 y su longitud − 1 (cabecera, KV, infos de tensor, relleno de alineación y **zona de datos de tensor**), cuando se lee su resumen, entonces siempre devuelve `Err` (`Truncated`, `NotGguf` o `Corrupt`) y nunca entra en pánico; el fichero completo devuelve `Ok`. Dado un directorio con un modelo válido, uno truncado, uno de 64 bytes fijos sin sentido con extensión `.gguf`, un `x.gguf.part` y un `y.gguf.importing`, cuando se escanea, entonces se obtienen exactamente 3 entradas: 1 `Ready` y 2 `Invalid` con motivo no vacío. Tests `truncar_en_cada_offset_devuelve_error` (uno solo, en `summary.rs`, T4.9), `datos_de_tensor_incompletos_es_truncated` (T4), `escanear_aisla_ficheros_invalidos` e `ignora_no_gguf_y_temporales` (T8).
- **CA4 — Splits agrupados.** Dados `m-00001-of-00003.gguf`, `m-00002-of-00003.gguf` y `m-00003-of-00003.gguf` válidos, cuando se escanea, entonces aparece **una** entrada con `shards = 3`, `total_bytes` igual a la suma de los tres y los parámetros sumados de los tres. Si falta el shard 2, la entrada es `Incomplete { missing: [2] }`. Tests de T7 y T8.
- **CA5 — Borrar.** Dado un modelo `Local` de 3 shards en `<models_dir>/org/repo/`, cuando se borra por su `id`, entonces desaparecen los 3 ficheros y las carpetas `org/repo` y `org` si quedan vacías, y el resto del directorio queda intacto. Dado un modelo `Referenced`, cuando se borra, entonces sale de `library.json` y su fichero sigue en disco. Dado un `id` que no está en el escaneo, cuando se pide borrarlo, entonces el comando devuelve `ErrorPayload { code: "UnknownModel", .. }` y no se toca ningún fichero. Tests de T9 y T11.
- **CA6 — Directorio de modelos.** Dado un directorio absoluto, existente y escribible, cuando se elige como directorio de modelos, entonces se guarda en `settings.json`, al volver a cargar los ajustes se lee el mismo valor, y la siguiente descarga encolada tiene su destino bajo ese directorio mientras las unidades que ya estaban en la cola conservan el suyo. Dado un directorio inexistente, una ruta relativa o un fichero, cuando se elige, entonces se rechaza con `InvalidModelsDir` y ni el ajuste ni el gestor cambian. Sin ajuste guardado, el valor es `<app_local_data_dir>/models`. Un `settings.json` ilegible se copia a `settings.json.bak` y se usa el valor por defecto. Tests de T5, T6 y T11.
- **CA7 — Importar copiando.** Dado un `.gguf` válido fuera del directorio de modelos, cuando se importa en modo copia, entonces queda una copia byte a byte en `<models_dir>/imported/`, el original sigue intacto, el progreso termina en `(total, total)` y el modelo aparece como `Local` en el siguiente escaneo. Si ya existe un fichero con ese nombre, se devuelve `AlreadyExists` y no se sobrescribe nada. Si el disco no tiene `total + 1 GiB` libres, se devuelve `InsufficientSpace` sin copiar nada. Si la copia falla a mitad, no queda ningún `.importing` ni ningún final. Si es un shard, se importan todos los del grupo, o se devuelve `MissingShards` si falta alguno. Tests de T10.
- **CA8 — Importar por referencia.** Dado un `.gguf` válido fuera del directorio de modelos, cuando se importa por referencia, entonces se añade a `library.json` y aparece como `Referenced` sin copiar bytes. Importarlo dos veces no lo duplica. Si después se borra el fichero, el escaneo lo muestra como `Missing`. Un fichero inválido se rechaza con `InvalidGguf`. Tests de T7, T8 y T10.
- **CA9 — Pantalla Biblioteca.** Dada una lista de 2 modelos (uno `Ready` y otro `Invalid`), cuando se renderiza la vista, entonces se ve una fila por modelo con nombre, arquitectura, parámetros (`7,2 B`), cuantización, contexto, tamaño (`formatBytes`, p. ej. `4,1 GiB`) y nº de shards, y la fila inválida muestra su motivo. Con la lista vacía se ve un estado vacío con el botón Importar. Un error de un comando se muestra con `errorMessage` del `ErrorPayload`. Borrar pide confirmación antes de invocar el comando. Tests de T13 y T14.
- **CA10 — Integración con descargas.** Dada la vista Biblioteca abierta, cuando llega un evento `downloads://state` con `state = "Completed"`, entonces se vuelve a invocar `library_list` y la lista se actualiza; con cualquier otro estado no se invoca. Test `recarga_al_completar_una_descarga` (T13).
- **CA11 — Abrir carpeta y diálogos (comprobación manual solo en Windows; macOS por CI).** Con la app en `npm run tauri dev` en Windows: "Abrir carpeta" abre el Explorador con el fichero seleccionado; "Cambiar" abre un selector de carpetas y la siguiente descarga va al directorio nuevo; "Importar" abre un selector filtrado por `.gguf` y la copia aparece en la lista; una descarga completada aparece en la Biblioteca sin recargar la vista. El resultado se apunta en la memoria de la tarea T14.

## Tareas

### T1 — Lector binario acotado y errores GGUF
- **Ficheros/módulos:** `crates/core/src/gguf/mod.rs`, `crates/core/src/gguf/error.rs`, `crates/core/src/gguf/reader.rs`, `crates/core/src/gguf/test_support.rs` (`#[cfg(test)]`)
- **Depende de:** —
- **Cubre:** CA3 (base)
- **Subtareas:**
  - [x] T1.1 `GgufError` con `thiserror`: `Io(std::io::Error)`, `NotGguf`, `UnsupportedVersion(u32)`, `Truncated { offset: u64, needed: u64 }`, `Corrupt(String)`. Mensajes de `Display` en español; el de `Io` es fijo ("no se pudo leer el fichero"), sin el detalle del SO, porque acaba en `LibraryEntry.status.reason`.
  - [x] T1.2 `ByteReader<R: Read + Seek>` con `Endian { Little, Big }`, posición y longitud total: `read_u8/u16/u32/u64/i8/i16/i32/i64/f32/f64`, `read_bool` (solo 0 o 1), `read_string(max_len)`, `skip(n)` (con `seek_relative`) y `ensure_available(n)`.
  - [x] T1.3 `GgufBuilder` de test: genera en memoria un GGUF v2/v3, LE o BE, con KV de cualquier tipo (también arrays anidados) e infos de tensor, y opcionalmente N bytes de datos de tensor. Los tests de T2–T10 lo reutilizan (`pub(crate)` bajo `#[cfg(test)]`, como `download/test_support.rs`).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `lee_enteros_little_endian` | bytes `01 00 00 00` con `Endian::Little` | `read_u32` → `1` |
  | `lee_enteros_big_endian` | bytes `00 00 00 01` con `Endian::Big` | `read_u32` → `1` |
  | `lee_string_valido` | `05 00..00` + `hello` | `"hello"` |
  | `string_mas_largo_que_el_resto_es_truncated` | longitud 100 y 3 bytes detrás | `Err(Truncated { needed: 100, .. })` sin reservar 100 bytes |
  | `string_supera_maximo_es_corrupt` | longitud 20 con `max_len = 10` y 20 bytes detrás | `Err(Corrupt(_))` |
  | `string_utf8_invalido_es_corrupt` | longitud 2 + `FF FE` | `Err(Corrupt(_))` |
  | `bool_fuera_de_rango_es_corrupt` | byte `02` | `Err(Corrupt(_))` |
  | `bool_valido` | bytes `00`, `01` | `false`, `true` |
  | `skip_mas_alla_del_final_es_truncated` | 4 bytes, `skip(10)` | `Err(Truncated { .. })` y la posición no cambia |
  | `lectura_en_fichero_vacio_es_truncated` | 0 bytes, `read_u32` | `Err(Truncated { offset: 0, needed: 4 })` |
  | `mensaje_de_io_es_fijo` | `GgufError::Io(io::Error::other("C:\\secreto"))` | `to_string()` no contiene `secreto` |
  | `builder_genera_cabecera_v3` | `GgufBuilder::v3()` sin KV | primeros 24 bytes: `GGUF`, `3u32`, `0u64`, `0u64` en LE |

### T2 — Cabecera y metadatos KV
- **Ficheros/módulos:** `crates/core/src/gguf/header.rs`, `crates/core/src/gguf/metadata.rs`
- **Depende de:** T1
- **Cubre:** CA1, CA3
- **Subtareas:**
  - [x] T2.1 `read_header`: magic, detección de versión y endianness (v2/v3 LE, v3 BE), `tensor_count`, `metadata_kv_count` con la cota de bytes restantes.
  - [x] T2.2 `read_metadata(reader, count, is_wanted: impl Fn(&str) -> bool)`: devuelve `BTreeMap<String, MetaValue>` solo con las claves pedidas. `MetaValue` = enteros, flotantes, `Bool` y `String`. Los arrays y las claves no pedidas se saltan validando su estructura (tipo de elemento, longitud y anidamiento ≤ 4). Las strings dentro de arrays se saltan leyendo solo su longitud.
  - [x] T2.3 `MetaValue::as_u64()`: cualquier entero no negativo → `Some(u64)`; negativos, flotantes, bool y string → `None`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `cabecera_v3_little_endian` | builder v3 LE, 2 tensores, 5 KV | `version 3`, `Endian::Little`, `tensor_count 2`, `kv_count 5` |
  | `cabecera_v2_little_endian` | builder v2 LE | `version 2` |
  | `cabecera_v3_big_endian` | builder v3 BE | `version 3`, `Endian::Big` |
  | `magic_incorrecto_es_not_gguf` | `GGML` + resto válido | `Err(NotGguf)` |
  | `version_1_no_soportada` | magic + `1u32` LE | `Err(UnsupportedVersion(1))` |
  | `version_futura_no_soportada` | magic + `4u32` LE | `Err(UnsupportedVersion(4))` |
  | `kv_count_imposible_es_corrupt` | v3 con `kv_count = u64::MAX` y 100 bytes detrás | `Err(Corrupt(_))` sin reservar memoria |
  | `lee_los_12_tipos_escalares` | tabla con un KV por tipo (0–8, 10–12) pedido | cada `MetaValue` con su valor exacto |
  | `salta_array_de_strings_no_pedido` | `tokenizer.ggml.tokens` con 1000 strings + `general.architecture` | mapa solo con `general.architecture` |
  | `salta_array_anidado` | array de arrays de u32 (profundidad 2) | se salta sin error |
  | `anidamiento_excesivo_es_corrupt` | arrays anidados con profundidad 5 | `Err(Corrupt(_))` |
  | `tipo_de_valor_desconocido_es_corrupt` | KV con tipo `13` | `Err(Corrupt(_))` |
  | `tipo_de_elemento_desconocido_es_corrupt` | array con tipo de elemento `99` | `Err(Corrupt(_))` |
  | `clave_demasiado_larga_es_corrupt` | clave de 65 536 bytes | `Err(Corrupt(_))` |
  | `as_u64_acepta_enteros_no_negativos` | `U16(4096)`, `I32(4096)`, `U64(8192)` | `Some(4096)`, `Some(4096)`, `Some(8192)` |
  | `as_u64_rechaza_negativos_y_no_enteros` | `I32(-1)`, `F32(1.0)`, `String("1")` | `None` en los tres |
  | ~~`truncar_en_cada_offset_devuelve_error`~~ | *(sustituido)* | Se consolida en un único test en `summary.rs` (T4.9); el de `metadata.rs` se borra en T4.8 |

### T3 — Infos de tensor y nº de parámetros
- **Ficheros/módulos:** `crates/core/src/gguf/tensors.rs`, `crates/core/src/gguf/header.rs` (solo tests de límite)
- **Depende de:** T2
- **Cubre:** CA1, CA2, CA3
- **Subtareas:**
  - [x] T3.1 `count_parameters(reader, tensor_count) -> Result<u64, GgufError>`: lee nombre (que salta), `n_dims` (1–4), dimensiones, tipo y offset de cada tensor, sin guardar las infos. Producto y suma con `checked_*`.
  - [x] T3.2 Ampliar `truncar_en_cada_offset_devuelve_error` para que cubra también la zona de infos de tensor.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `cuenta_parametros_de_dos_tensores` | `[4096, 32000]` y `[4096]` | `131_076_096` |
  | `sin_tensores_son_cero_parametros` | `tensor_count = 0` | `0` |
  | `n_dims_cero_es_corrupt` | tensor con `n_dims = 0` | `Err(Corrupt(_))` |
  | `n_dims_cinco_es_corrupt` | tensor con `n_dims = 5` | `Err(Corrupt(_))` |
  | `producto_desbordado_es_corrupt` | dims `[u64::MAX, 2]` | `Err(Corrupt(_))` |
  | `suma_desbordada_es_corrupt` | dos tensores de `[u64::MAX / 2 + 1]` | `Err(Corrupt(_))` |
  | `info_de_tensor_truncada_es_truncated` | fichero cortado a mitad de las dimensiones del 2.º tensor | `Err(Truncated { .. })` |
  | `kv_count_en_el_limite_se_acepta` *(en `header.rs`)* | `kv_count = restantes / 13` exacto, `tensor_count = 0` | `read_header` devuelve `Ok` |
  | `kv_count_sobre_el_limite_es_corrupt` *(en `header.rs`)* | `kv_count = restantes / 13 + 1`, `tensor_count = 0` | `Err(Corrupt(_))` |
  | `tensor_count_en_el_limite_se_acepta` *(en `header.rs`)* | `tensor_count = restantes / 32` exacto, `kv_count = 0` | `read_header` devuelve `Ok` |
  | `tensor_count_sobre_el_limite_es_corrupt` *(en `header.rs`)* | `tensor_count = restantes / 32 + 1`, `kv_count = 0` | `Err(Corrupt(_))` |

  **Nota (2026-11-28, issue #98):** T4.6 sustituye `count_parameters` por `read_tensor_infos`, que además lee el tipo y el offset y calcula el fin de los datos; los tests de esta tabla se conservan con la misma entrada y comprueban `.parameter_count`. El `truncar_en_cada_offset_devuelve_error` de T3.2 queda consolidado en `summary.rs` (T4.8, T4.9).

  La cota de `tensor_count` (rechazo de un `tensor_count` imposible) la aplica `read_header` y la cubre `tensor_count_imposible_es_corrupt` de T2; `count_parameters` recibe un `tensor_count` ya acotado y no la repite. Los cuatro tests de límite se añaden en el módulo de tests de `header.rs`, junto a los de T2.

### T4 — Resumen del modelo
- **Ficheros/módulos:** `crates/core/src/gguf/summary.rs`, `crates/core/src/gguf/file_type.rs`, `crates/core/src/gguf/ggml_type.rs` (nuevo, T4.5), `crates/core/src/gguf/tensors.rs` (T4.6), `crates/core/src/gguf/test_support.rs` (T4.8), `crates/core/src/gguf/metadata.rs` (solo tests, T4.8), `crates/core/src/gguf/mod.rs` (reexportaciones)
- **Depende de:** T3
- **Cubre:** CA1, CA2, CA3
- **Nota:** T4.5–T4.9 resuelven la issue #98 (`read_summary_from` devolvía `Ok` con la zona de datos truncada). Se añaden a T4 porque T3 ya está commiteada; T4 sigue siendo un solo commit.
- **Subtareas:**
  - [x] T4.1 `GgufSummary` (`Serialize`): `version`, `architecture: Option<String>`, `name: Option<String>`, `context_length: Option<u64>`, `block_count: Option<u64>`, `parameter_count: u64`, `size_label: Option<String>`, `quantization: Option<String>`, `chat_template: Option<String>`, `split: Option<SplitMeta { no, count, tensors_count }>`, `tensor_count`.
  - [x] T4.2 `read_summary(path)` (abre con `BufReader`) y `read_summary_from(reader, file_name)`: piden solo las claves del Contexto y cualquier clave que acabe en `.context_length` o `.block_count`. Esas claves se resuelven **después** de leer todos los KV con `general.architecture`, porque el orden de los KV no está garantizado.
  - [x] T4.3 `file_type_label(u32) -> Option<&'static str>` con la tabla del Contexto. Si `general.file_type` falta, es desconocido o vale 1024, `quantization = crate::hf::extract_quant(file_name)` (se reutiliza; no se duplica la gramática).
  - [x] T4.4 `truncar_en_cada_offset_devuelve_error` pasa a usar `read_summary_from`.
  - [x] T4.5 `gguf/ggml_type.rs`: `enum GgmlTypeLayout { Known { block_size: u64, type_size: u64 }, Retired, Unknown }` y `pub fn ggml_type_layout(id: u32) -> GgmlTypeLayout` con la tabla del Contexto ("Tipos ggml", verificada el 2026-11-28): los 36 ids vigentes → `Known`, los 8 retirados → `Retired`, id ≥ 44 → `Unknown`. Comentario en el fichero con la fuente y la fecha. `mod.rs` declara `pub mod ggml_type;`.
  - [x] T4.6 `tensors.rs`: deja de saltar tipo y offset (desaparece `TYPE_AND_OFFSET_BYTES`). `count_parameters` se sustituye por `read_tensor_infos(reader, tensor_count) -> Result<TensorTotals, GgufError>` con `TensorTotals { parameter_count: u64, data_len: u64 }` (no se deja `count_parameters` como envoltorio: sería código muerto). Por tensor: elementos como hoy; después `ggml_type_layout(tipo)`: `Retired` → `Corrupt("tipo ggml retirado: N")`; `Known` → si `ne[0] % block_size != 0`, `Corrupt` (regla de `gguf.cpp`, sobre `ne[0]`, no sobre el total); si no, `bytes = ne[0] / block_size × type_size × ne[1] × … ` y `fin = offset + bytes`; `Unknown` → `fin = offset`. Todas las multiplicaciones y sumas con `checked_*` → `Corrupt` si se desbordan. `data_len = max(fin)` (0 sin tensores). Los tests de T3 pasan a comprobar `.parameter_count` sin cambiar sus entradas.
  - [x] T4.7 `summary.rs`: añade `general.alignment` a `FIXED_KEYS`. `alignment(metadata) -> Result<u64, GgufError>`: ausente → 32; `MetaValue::U32(v)` con `v != 0` y potencia de dos → `v`; cualquier otro valor o tipo → `Corrupt` (decisión de diseño 10). Se valida siempre, antes de leer las infos de tensor. Tras `read_tensor_infos`, si `tensor_count > 0`: `data_start = posición.checked_next_multiple_of(alignment)` (`Corrupt` si desborda), `relleno = data_start − posición` y `reader.ensure_available(relleno.checked_add(data_len))` (`Corrupt` si desborda; `Truncated` si el fichero es más corto). No se lee ni se salta ningún byte de datos (CA2 se mantiene). `GgufSummary` no cambia.
  - [x] T4.8 Builder de tests (`test_support.rs`) y limpieza:
    - `tensor_with(name, dims, ggml_type: u32, offset: u64)` escribe el tipo y el offset reales. `tensor(name, dims)` pasa a ser `tensor_with(name, dims, UNKNOWN_GGML_TYPE, 0)` con `pub const UNKNOWN_GGML_TYPE: u32 = 1000`: así los tests de metadatos y de parámetros (CA1, con tensores de `[4096, 32000]`) no necesitan cientos de MiB de datos; cualquier test que quiera comprobar la zona de datos usa `tensor_with`.
    - El relleno hasta la alineación se escribe **siempre que haya al menos un tensor** o `tensor_data(len) > 0` (como hacen los escritores de GGUF), y después los `len` bytes. `data_alignment(n)` cambia la alineación del relleno (por defecto 32); **no** añade el KV `general.alignment`, que el test escribe aparte para poder fabricar discrepancias.
    - `all_scalars`, `tokens` y `nested` se mueven de los tests de `metadata.rs` a `test_support.rs` (`pub(crate)`), y los tests de `metadata.rs` los importan.
    - Se **borra** `truncar_en_cada_offset_devuelve_error` de `metadata.rs` y el `use crate::gguf::summary::read_summary_from` de sus tests: los tests de metadatos dejan de depender de `summary` (hallazgo minor del reviewer).
  - [x] T4.9 Un único `truncar_en_cada_offset_devuelve_error`, en `summary.rs`: `all_scalars(GgufBuilder::v3())` + `tokens(4)` + `nested(3)` + `general.architecture = "llama"` + `tensor_with("a", &[4, 8], 0 /*F32*/, 0)` (128 bytes) + `tensor_with("b", &[32], 8 /*Q8_0*/, 128)` (34 bytes) + `tensor_data(162)`. Comprueba antes del bucle que el completo es `Ok` y que su longitud es `> data_start + 161` (el bucle recorre de verdad la zona de datos); después, `read_summary_from` con `full[..len]` para cada `len` en `0..full.len()` es `Err`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `resumen_completo_v3` | KV del CA1 + 2 tensores | todos los campos de CA1 |
  | `resumen_completo_v2` | lo mismo en v2 | lo mismo con `version 2` |
  | `resumen_big_endian` | lo mismo en v3 BE | lo mismo |
  | `contexto_antes_que_arquitectura` | `qwen2.context_length` y `qwen2.block_count` escritos antes de `general.architecture = "qwen2"` | `context_length` y `block_count` con valor |
  | `contexto_de_otra_arquitectura_se_ignora` | arch `llama` con solo `qwen2.context_length` | `context_length = None` |
  | `contexto_u32_y_u64` | `llama.context_length` como `U32(8192)` y como `U64(8192)` | `Some(8192)` en ambos |
  | `sin_arquitectura_no_falla` | sin `general.architecture` | `architecture = None`, `context_length = None`, `block_count = None`, `Ok` |
  | `file_type_conocidos` | tabla: 0, 1, 7, 15, 18, 19, 30, 32, 38, 42 | `F32`, `F16`, `Q8_0`, `Q4_K_M`, `Q6_K`, `IQ2_XXS`, `IQ4_XS`, `BF16`, `MXFP4_MOE`, `F8_E4M3` |
  | `file_type_retirados_o_desconocidos` | 4, 5, 33, 43, 1024 | `None` |
  | `file_type_desconocido_recurre_al_nombre` | `file_type = 1024`, nombre `x-Q8_0.gguf` | `quantization = Some("Q8_0")` |
  | `sin_file_type_ni_nombre_reconocible` | sin `general.file_type`, nombre `modelo.gguf` | `quantization = None` |
  | `plantilla_de_chat_grande` | `tokenizer.chat_template` de 200 KiB | se conserva entera |
  | `plantilla_de_chat_excesiva_es_corrupt` | `tokenizer.chat_template` declarada de 17 MiB (con los bytes presentes) | `Err(Corrupt(_))` |
  | `split_meta_con_tipos_de_gguf_split` | `split.no = U16(0)`, `split.count = U16(3)`, `split.tensors.count = I32(10)` | `SplitMeta { no: 0, count: 3, tensors_count: 10 }` |
  | `resumen_no_lee_datos_de_tensores` | KV del CA1 + 1 KiB de relleno + `tensor_with("datos", &[2_097_152], 0 /*F32*/, 0)` + `tensor_data(8 MiB)` (los datos los cubre de verdad un tensor real), lector que cuenta bytes | `Ok` con `parameter_count = 133_173_248` y bytes leídos ≤ offset de inicio de datos (y < ese offset + 64 KiB) |
  | `truncar_en_cada_offset_devuelve_error` *(T4.9, único)* | fichero de T4.9 (KV de todos los tipos, F32 `[4, 8]` en 0 y Q8_0 `[32]` en 128, 162 bytes de datos) | completo → `Ok`; `full[..len]` para cada `len` en `0..full.len()` → `Err`, sin pánico |
  | **Tabla de tipos ggml** *(`ggml_type.rs`, T4.5)* | | |
  | `tabla_ggml_con_literales` | ids 0, 1, 8, 12, 14, 23, 30, 34, 39, 40, 41, 43 | `Known` con (1, 4), (1, 2), (32, 34), (256, 144), (256, 210), (256, 136), (1, 2), (256, 54), (32, 17), (64, 36), (128, 18), (1, 1), escritos como literales en el test |
  | `tipos_ggml_retirados` | 4, 5, 31, 32, 33, 36, 37, 38 | `Retired` |
  | `tipos_ggml_desconocidos` | 44, 1000, `u32::MAX` | `Unknown` |
  | `tabla_ggml_cubre_los_44_ids` | ids `0..44` | 36 `Known` y 8 `Retired`, ninguno `Unknown` |
  | **Fin de los datos** *(`tensors.rs`, T4.6)* | | |
  | `bytes_q4_k_con_literal` | `tensor_with("a", &[512, 3], 12 /*Q4_K*/, 0)` | `data_len = 864` (512 / 256 × 144 × 3, calculado a mano) |
  | `bytes_q8_0_con_literal` | `tensor_with("a", &[64, 2], 8 /*Q8_0*/, 0)` | `data_len = 136` (64 / 32 × 34 × 2) |
  | `bytes_f16_con_literal` | `tensor_with("a", &[10, 3], 1 /*F16*/, 0)` | `data_len = 60` |
  | `fin_es_el_maximo_no_el_ultimo` | F32 `[8]` en offset 64 y después F32 `[4]` en offset 0 | `data_len = 96` |
  | `sin_tensores_data_len_cero` | `tensor_count = 0` | `TensorTotals { parameter_count: 0, data_len: 0 }` |
  | `primera_dimension_no_multiplo_de_bloque_es_corrupt` | Q8_0 `[16, 2]` (32 elementos en total, pero `ne[0] = 16`) | `Err(Corrupt(_))` |
  | `fila_q4_k_no_multiplo_es_corrupt` | Q4_K `[100]` | `Err(Corrupt(_))` |
  | `tipo_ggml_retirado_es_corrupt` | tipo 31 y tipo 4, `[32]` | `Err(Corrupt(_))` en los dos |
  | `tipo_ggml_desconocido_aporta_su_offset` | tipo 1000, `[4]`, offset 100 | `Ok` con `parameter_count = 4` y `data_len = 100` |
  | `fin_de_datos_desbordado_es_corrupt` | F32 `[4]` en offset `u64::MAX - 8` | `Err(Corrupt(_))` |
  | `bytes_de_tensor_desbordados_es_corrupt` | F32 `[u64::MAX / 2]` en offset 0 (el producto de dimensiones cabe; × 4 bytes no) | `Err(Corrupt(_))` |
  | **Zona de datos en el resumen** *(`summary.rs`, T4.7)* | | |
  | `datos_de_tensor_incompletos_es_truncated` | F32 `[4, 8]` en offset 0 con `tensor_data(128)` y con `tensor_data(127)` | `Ok` y `Err(Truncated { .. })` |
  | `datos_q4_k_y_q8_0_exactos` | Q4_K `[512, 3]` en 0 y Q8_0 `[64, 2]` en 864, con `tensor_data(1000)` y con `tensor_data(999)` | `Ok` y `Err(Truncated { .. })` |
  | `tipo_ggml_desconocido_no_falla` | tipo 1000, `[4]`, offset 64, con `tensor_data(64)` y con `tensor_data(63)` | `Ok` (`parameter_count = 4`) y `Err(Truncated { .. })` |
  | `alineacion_personalizada_se_respeta` | `general.alignment = U32(64)`, `data_alignment(64)`, F32 `[8]` en 0, `tensor_data(32)`; un KV de relleno deja la posición tras las infos `P` con `P % 64` en `1..=32` (el test lo comprueba con un `assert` previo, de modo que alinear a 32 da 32 bytes menos que alinear a 64) | completo → `Ok`; quitando el último byte → `Err(Truncated { .. })` (con alineación 32 habría dado `Ok`) |
  | `alineacion_invalida_es_corrupt` | `general.alignment` = `U32(0)`, `U32(48)` y `U32(3)`, sin tensores | `Err(Corrupt(_))` en los tres |
  | `alineacion_de_otro_tipo_es_corrupt` | `general.alignment` = `U64(32)` y `I32(32)` | `Err(Corrupt(_))` en los dos |
  | `alineacion_uno_es_valida` | `general.alignment = U32(1)`, `data_alignment(1)`, F32 `[2]` en 0, `tensor_data(8)` | `Ok` |
  | `sin_tensores_no_exige_relleno` | solo `general.architecture`, sin tensores ni datos; el test comprueba antes que la longitud no es múltiplo de 32 | `Ok` |
  | `relleno_mas_datos_desbordado_es_corrupt` | tipo 1000, `[1]`, offset `u64::MAX`; el test comprueba antes que la posición tras las infos no es múltiplo de 32 (relleno > 0) | `Err(Corrupt(_))` |

### T5 — Ajustes: directorio de modelos
- **Ficheros/módulos:** `crates/core/src/config/mod.rs`, `crates/core/src/config/json_file.rs`, `crates/core/src/config/settings.rs`
- **Depende de:** —
- **Cubre:** CA6
- **Subtareas:**
  - [x] T5.1 `json_file::load<T: DeserializeOwned + Default>(dir, name, schema)` y `json_file::save(dir, name, &T)`: el patrón de `runtime/state.rs` (ausente → `T::default()`; ilegible o de otro `schema` → copia a `<name>.bak` y `T::default()`; otro error de lectura → `Err` sin tocar nada; guardado a `<name>.tmp` + `rename`, creando `dir` si falta). No se refactorizan `runtime/state.rs` ni `download/store.rs` (fuera de alcance).
  - [x] T5.2 `SettingsError` (`thiserror`): `Io(std::io::Error)` e `InvalidModelsDir(&'static str)` (motivo: "no existe", "no es una carpeta", "no se puede escribir", "la ruta no es absoluta").
  - [x] T5.3 `Settings { schema, models_dir: Option<PathBuf> }` en `settings.json`; `SettingsStore::new(local_data_dir)` con `load`, `models_dir()` (el guardado o `default_models_dir(local_data_dir)` = `<local_data_dir>/models`) y `set_models_dir(path)`, que comprueba que la ruta es absoluta, existe, es una carpeta y es escribible (crea con `create_new` y borra un fichero de prueba `.app-llama-write-test`); si no, `InvalidModelsDir` y no guarda.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `ajustes_por_defecto_sin_fichero` | tempdir vacío | `models_dir() == <base>/models` |
  | `guardar_y_cargar_ajustes` | `set_models_dir(tmp/x)` y un `SettingsStore` nuevo | `models_dir() == tmp/x` |
  | `ajustes_ilegibles_se_copian_a_bak` | `settings.json` con `{` | `models_dir() == <base>/models` y `settings.json.bak` con `{` |
  | `schema_distinto_se_copia_a_bak` | `{"schema": 99, "models_dir": null}` | valor por defecto y `.bak` creado |
  | `guardado_atomico_sin_temporal` | `set_models_dir` correcto | existe `settings.json` y no `settings.json.tmp` |
  | `directorio_inexistente_se_rechaza` | `tmp/no-existe` | `Err(InvalidModelsDir(_))`, `models_dir()` sin cambios y sin `settings.json` |
  | `fichero_como_directorio_se_rechaza` | ruta a un fichero | `Err(InvalidModelsDir(_))` |
  | `ruta_relativa_se_rechaza` | `Path::new("modelos")` | `Err(InvalidModelsDir(_))` |
  | `prueba_de_escritura_no_deja_rastro` | `set_models_dir(tmp/x)` | `tmp/x` vacío tras la llamada |
  | `rutas_con_espacios_y_no_ascii` | `tmp/"Modelos ñ"` | se guarda y se carga igual |

### T6 — Directorio de modelos mutable en el gestor de descargas
- **Ficheros/módulos:** `crates/core/src/download/manager.rs`
- **Depende de:** —
- **Cubre:** CA6
- **Subtareas:**
  - [x] T6.1 `DownloadManager` guarda el directorio en un `std::sync::RwLock<PathBuf>` inicializado con `ManagerDeps.models_dir`; `build_files` lo lee al encolar. `pub fn set_models_dir(&self, dir: PathBuf)`. Cerrojo `std` tomado solo un instante, nunca a través de un `await` (como `reserved`).
  - [x] T6.2 Las unidades ya en la cola no cambian: su `FileSpec.dest` es absoluto y persistido.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `enqueue_usa_el_directorio_nuevo` | gestor con `a/`, `set_models_dir(b/)` y `enqueue` | `dest` de la unidad bajo `b/<owner>/<name>/` |
  | `cambiar_directorio_no_toca_unidades_existentes` | unidad encolada con `a/`, después `set_models_dir(b/)` | `list()` y el `QueueFile` guardado conservan `dest` bajo `a/` |
  | `enqueue_sin_cambio_usa_el_inicial` | gestor con `a/` | `dest` bajo `a/` (regresión de 006) |

### T7 — Índice de referencias y agrupación de shards
- **Ficheros/módulos:** `crates/core/src/library/mod.rs`, `crates/core/src/library/index.rs`, `crates/core/src/library/group.rs`, `crates/core/src/lib.rs` (`pub mod library;`)
- **Depende de:** T5 (`json_file`)
- **Cubre:** CA4, CA8 (persistencia)
- **Subtareas:**
  - [x] T7.1 `LibraryIndex { schema, references: Vec<PathBuf> }` en `library.json` con `IndexStore::new(local_data_dir)`: `load`, `add` (idempotente, guarda) y `remove` (guarda). Usa `config::json_file`.
  - [x] T7.2 `group_files(paths: &[PathBuf]) -> Vec<FileGroup>`: agrupa por (directorio padre, prefijo, total) usando `crate::hf::quant::{strip_gguf_extension, parse_valid_split_suffix}`. Un fichero que no es shard válido forma su propio grupo. Cada grupo lleva los shards ordenados por índice y los índices que faltan. Salida ordenada por ruta del primer fichero.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `indice_vacio_sin_fichero` | tempdir vacío | `references == []` |
  | `anadir_referencia_es_idempotente` | `add(p)` dos veces y recargar | `references == [p]` |
  | `quitar_referencia` | `[p, q]`, `remove(p)` y recargar | `[q]` |
  | `indice_ilegible_se_copia_a_bak` | `library.json` con `{` | `references == []` y `library.json.bak` creado |
  | `agrupa_tres_shards_desordenados` | shards 3, 1, 2 del mismo modelo | 1 grupo con 3 rutas en orden 1, 2, 3 y `missing = []` |
  | `detecta_shard_que_falta` | shards 1 y 3 de 3 | `missing = [2]` |
  | `extension_en_mayusculas` | `m-00001-of-00002.GGUF` y `m-00002-of-00002.gguf` | 1 grupo de 2 |
  | `misma_base_en_distinto_directorio` | `a/m-00001-of-00001.gguf` y `b/m-00001-of-00001.gguf` | 2 grupos |
  | `misma_base_distinto_total` | `m-00001-of-00002.gguf` y `m-00001-of-00003.gguf` | 2 grupos |
  | `nombres_que_no_son_shard_van_solos` | `m.gguf`, `m-00000-of-00002.gguf`, `m-00003-of-00002.gguf`, `-00001-of-00002.gguf` | 4 grupos de 1 fichero |
  | `rutas_con_path_no_strings` | rutas creadas con `Path::join` | mismo resultado en Windows y macOS |

### T8 — Escaneo de la biblioteca
- **Ficheros/módulos:** `crates/core/src/library/entry.rs`, `crates/core/src/library/scan.rs`
- **Depende de:** T4, T7
- **Cubre:** CA3, CA4, CA8
- **Subtareas:**
  - [x] T8.1 `LibraryEntry` (`Serialize`): `id: String`, `display_name` (`download::display_name` sobre el nombre del primer fichero), `origin: Local | Referenced`, `files: Vec<PathBuf>`, `total_bytes`, `shards`, `summary: Option<GgufSummary>` (con `parameter_count` sumado en todos los shards) y `status: Ready | Incomplete { missing: Vec<u32> } | Invalid { reason: String } | Missing`.
  - [x] T8.2 `list_gguf_files(models_dir)`: recursivo hasta 5 niveles de carpeta, con `symlink_metadata` para no seguir enlaces simbólicos ni *junctions*, solo extensión `.gguf`. Si `models_dir` no existe, la lista es vacía (no es error). Las rutas no UTF-8 se omiten.
  - [x] T8.3 `scan(models_dir, index: &LibraryIndex) -> Vec<LibraryEntry>`: agrupa, lee el resumen del shard 1 y los parámetros de cada shard, y añade las referencias del índice (también agrupadas, con `Missing` si falta el fichero; se omiten las que ya salen como `Local`). El error de un modelo solo afecta a su entrada; `reason` = `Display` del `GgufError`, con el nombre del shard si no es el primero. Orden: `display_name` sin distinguir mayúsculas y después `id`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `directorio_inexistente_da_lista_vacia` | ruta que no existe | `vec![]` |
  | `ignora_no_gguf_y_temporales` | `a.gguf` válido, `b.gguf.part`, `c.txt`, `d.gguf.importing` | 1 entrada (`a`) |
  | `escanea_subdirectorios_hasta_cinco_niveles` | modelos a 0, 2 (`org/repo/`), 5 y 6 niveles | entradas de 0, 2 y 5; la de 6 no |
  | `escanear_aisla_ficheros_invalidos` | válido + truncado **dentro de la zona de datos** (tensor F32 con `tensor_with` y `tensor_data`, al que se le quita el último byte) + 64 bytes fijos `(i * 37 + 11) as u8`, los tres `.gguf` | 3 entradas: 1 `Ready`, 2 `Invalid` con `reason` no vacío |
  | `split_completo_es_una_entrada` | 3 shards válidos (con 2, 3 y 1 tensores) | 1 entrada, `shards 3`, `total_bytes` = suma, `parameter_count` = suma |
  | `split_incompleto` | shards 1 y 3 de 3 | `Incomplete { missing: [2] }` |
  | `shard_intermedio_corrupto_invalida_el_grupo` | shard 2 truncado | `Invalid { .. }` con el nombre del shard en `reason` |
  | `nombre_visible_es_el_del_fichero` | `llama-7b.Q4_K_M-00001-of-00002.gguf` (+ shard 2) con `general.name = "Llama"` | `display_name == "llama-7b.Q4_K_M"` y `summary.name == Some("Llama")` |
  | `referencia_existente` | índice con un `.gguf` válido fuera de `models_dir` | entrada `Referenced`, `Ready` |
  | `referencia_desaparecida` | índice con una ruta que no existe | entrada `Referenced`, `Missing` |
  | `referencia_dentro_de_models_dir_sale_como_local` | índice con un fichero que también está en `models_dir` | 1 sola entrada, `Local` |
  | `orden_estable` | `b`, `A`, `c` | `A`, `b`, `c` |

### T9 — Borrar un modelo
- **Ficheros/módulos:** `crates/core/src/library/delete.rs`, `crates/core/src/library/error.rs`
- **Depende de:** T8
- **Cubre:** CA5
- **Subtareas:**
  - [x] T9.1 `LibraryError` (`thiserror`, mensajes en español): `UnknownModel`, `OutsideModelsDir`, `PartialDelete { remaining: usize }`, `MissingFile`, `NotGgufFile`, `AlreadyExists(String)` (nombre del fichero, sin la ruta), `AlreadyInLibrary`, `MissingShards(Vec<u32>)`, `InsufficientSpace { needed: u64, available: u64 }`, `ImportInProgress`, `InvalidGguf(GgufError)`, `Settings(SettingsError)`, `Io(std::io::Error)`.
  - [x] T9.2 `delete_model(id, models_dir, index_store)`: escanea y busca el `id` (`UnknownModel` si no está). Si es `Local`, comprueba que cada fichero canonizado empieza por `models_dir` canonizado (`OutsideModelsDir` si no) y borra todos los shards; si alguno falla, sigue con los demás y devuelve `PartialDelete` con los que quedan. Después borra las carpetas que se hayan quedado vacías entre el fichero y `models_dir` (este nunca). Si es `Referenced`, solo lo quita del índice.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `borra_todos_los_shards` | modelo de 3 shards + otro modelo | quedan solo los ficheros del otro modelo |
  | `borra_modelo_de_un_fichero` | `m.gguf` | el fichero ya no existe |
  | `id_desconocido_no_toca_nada` | `id` = ruta de un fichero fuera de la biblioteca | `Err(UnknownModel)`, el fichero sigue |
  | `referencia_solo_sale_del_indice` | modelo `Referenced` | `library.json` sin la ruta y el fichero sigue en disco |
  | `borra_carpetas_vacias_resultantes` | `models/org/repo/m.gguf` único | no existen ni `models/org/repo` ni `models/org`; `models` sí |
  | `no_borra_carpeta_con_otros_ficheros` | `models/org/m.gguf` + `models/org/m.gguf.part` | `models/org` y el `.part` siguen |
  | `modelo_invalido_tambien_se_puede_borrar` | `.gguf` truncado (entrada `Invalid`) | se borra |
  | `split_incompleto_se_borra_entero` | shards 1 y 3 de 3 | se borran los dos |
  | `mensajes_de_error_sin_rutas` | `AlreadyExists("m.gguf")`, `Io(other("C:\\secreto"))` | el primero contiene `m.gguf`; ninguno contiene `secreto` |

### T10 — Importar un `.gguf` existente
- **Ficheros/módulos:** `crates/core/src/library/import.rs`
- **Depende de:** T8, T9 (errores)
- **Cubre:** CA7, CA8
- **Subtareas:**
  - [x] T10.1 `resolve_import_set(path) -> Result<Vec<PathBuf>, LibraryError>`: extensión `.gguf` (`strip_gguf_extension`; si no, `NotGgufFile`), lee el resumen de cada fichero del conjunto (si falla, `InvalidGguf`) y, si es un shard, localiza todos los del grupo en su carpeta (`MissingShards` si falta alguno).
  - [x] T10.2 `ImportMode { Copy, Reference }` (`Deserialize`, `rename_all = "lowercase"`).
  - [x] T10.3 `import_copy(set, models_dir, disk: &dyn DiskSpace, fs: &dyn ImportFs, on_progress: impl FnMut(u64, u64))`: destino `<models_dir>/imported/<nombre>`. Antes de copiar: si el origen canonizado está dentro de `models_dir` canonizado, `AlreadyInLibrary`; si existe algún destino, `AlreadyExists(nombre)`; `download::check_space(disk, imported_dir, total)` (mapeado a `InsufficientSpace` o `Io`). Copia por bloques de 1 MiB a `<dest>.importing` (abierto con `create` + `truncate`, decisión por defecto 9), notifica `(copiados, total)` acumulado sobre todos los shards y, al acabar todos, comprueba de nuevo que no existe ningún destino y renombra en orden. Si hay un error, borra los temporales y los finales ya renombrados de esta importación.
  - [x] T10.4 `trait ImportFs { fn create_temp(&self, path: &Path) -> io::Result<Box<dyn Write>> }` con `StdImportFs`; en tests, una implementación que falla tras N bytes, para simular un fallo a mitad de copia.
  - [x] T10.5 `ProgressStep::new(step: u64)` con `should_emit(copied, total) -> bool`: deja pasar el primero, uno cada vez que se cruza un múltiplo de `step` y siempre el final. Lo usa el comando de T12 con `step = 1 MiB`.
  - [x] T10.6 `import_reference(set, models_dir, index_store)`: añade el primer shard al índice (idempotente). Si está dentro de `models_dir`, no añade nada (ya aparece como `Local`) y devuelve `Ok`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `copia_byte_a_byte` | `.gguf` válido de 3 MiB fuera de `models_dir` | `<models_dir>/imported/<nombre>` idéntico (comparación de bytes) y original intacto |
  | `progreso_monotono_y_final` | lo mismo | llamadas crecientes y la última `(3 MiB, 3 MiB)` |
  | `copia_aparece_como_local` | lo mismo y `scan` | 1 entrada `Local`, `Ready` |
  | `no_sobrescribe_existente` | destino con el mismo nombre y otro contenido | `Err(AlreadyExists("<nombre>"))` y el destino sin cambios |
  | `sin_espacio_no_copia` | `FakeDiskSpace(Some(1 GiB))` y fichero de 3 MiB | `Err(InsufficientSpace { needed: 3 MiB + 1 GiB, available: 1 GiB })` y `imported/` sin ficheros |
  | `fallo_a_mitad_no_deja_temporales` | `ImportFs` que falla tras 1 MiB | `Err(Io)` y ningún `.importing` ni destino |
  | `fallo_en_segundo_shard_revierte_el_primero` | 2 shards, falla el segundo | ningún final ni `.importing` |
  | `temporal_huerfano_se_sobrescribe` | `<dest>.importing` previo con basura | `Ok` y el destino es idéntico al origen |
  | `importa_todos_los_shards` | elegir el shard 2 de 3 | se copian los 3 |
  | `shards_incompletos_se_rechazan` | shards 1 y 2 de 3 | `Err(MissingShards([3]))` y nada copiado |
  | `fichero_invalido_se_rechaza` | `.gguf` con magic `XXXX` | `Err(InvalidGguf(NotGguf))` |
  | `extension_no_gguf_se_rechaza` | `modelo.bin` válido | `Err(NotGgufFile)`, sin copiar |
  | `origen_dentro_de_models_dir_se_rechaza` | fichero ya en `models_dir` en modo copia | `Err(AlreadyInLibrary)` |
  | `referencia_se_anade_al_indice` | `.gguf` válido externo | índice con la ruta y escaneo con 1 `Referenced` |
  | `referencia_duplicada_no_se_repite` | importar dos veces | índice con 1 ruta |
  | `referencia_dentro_de_models_dir_no_se_anade` | fichero ya en `models_dir` | `Ok` e índice vacío |
  | `modo_importacion_desde_json` | `"copy"`, `"reference"`, `"move"` | `Copy`, `Reference`, error de deserialización |
  | `progreso_se_limita_por_paso` | `step = 1 MiB`, llamadas con 0, 512 KiB, 1 MiB, 1,5 MiB, 3 MiB (total 3 MiB) | emite 0, 1 MiB y 3 MiB |

### T11 — Puente Tauri: estado, errores, consulta, borrado y directorio
- **Ficheros/módulos:** `src-tauri/src/commands/library.rs` (nuevo), `src-tauri/src/commands.rs`, `src-tauri/src/commands/downloads.rs` (`production_state` recibe `models_dir`, se borra `MODELS_DIR`, `DownloadsAppState::manager()`), `src-tauri/src/lib.rs`, `Cargo.toml` raíz y `src-tauri/Cargo.toml` (`tauri-plugin-opener = "2"`), `src-tauri/capabilities/default.json`
- **Depende de:** T5, T6, T8, T9
- **Cubre:** CA5, CA6, CA11
- **Subtareas:**
  - [x] T11.1 `From<LibraryError> for ErrorPayload` con `code` = nombre de la variante (`InvalidGguf` y `Settings` usan el de la variante externa; `SettingsError::InvalidModelsDir` → `InvalidModelsDir`). Mensajes de `Io` fijos ("Error de acceso al disco"), sin rutas.
  - [x] T11.2 `LibraryAppState { local_data_dir, downloads: Arc<DownloadManager>, importing: Mutex<bool> }` y `production_state`. En `lib.rs::setup`: `SettingsStore::new(app_local_data_dir)` → `models_dir()` → `downloads::production_state(&local, models_dir, ..)` → `library::production_state(&local, downloads.manager())`.
  - [x] T11.3 Comandos (todas las operaciones de disco en `tauri::async_runtime::spawn_blocking`): `library_list() -> Vec<LibraryEntry>`, `library_delete(id: String)`, `library_reveal(id: String)` (resuelve el `id` con un escaneo; `MissingFile` si la entrada es `Missing`; llama a `tauri_plugin_opener::reveal_item_in_dir` con el primer fichero), `library_models_dir() -> ModelsDirDto { path: String, is_default: bool }` y `library_set_models_dir(path: String) -> ModelsDirDto` (guarda y, solo si guarda, `DownloadManager::set_models_dir`).
  - [x] T11.4 Capabilities: añadir `dialog:allow-message` (lo usa `ask`). **No** se registra ningún permiso `opener:*`; se usa la función libre desde Rust (decisión por defecto 5).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `error_payload_library_codes` | una instancia de cada variante de `LibraryError` y `Settings(InvalidModelsDir(_))` | `code` igual al nombre esperado y `message` no vacío |
  | `error_payload_library_sin_detalle_de_io` | `Io(other("C:\\secreto"))`, `InvalidGguf(Io(..))`, `Settings(Io(..))` | el JSON no contiene `secreto` |
  | `json_library_entry_para_la_ui` | entrada `Local`, `Ready`, 2 shards, resumen completo | JSON exacto que espeja `ui/src/lib/library/types.ts` (`"origin": "Local"`, `"status": "Ready"`) |
  | `json_library_status_con_datos` | `Incomplete { missing: [2] }`, `Invalid { reason }`, `Missing` | `{"Incomplete":{"missing":[2]}}`, `{"Invalid":{"reason":"…"}}`, `"Missing"` |
  | `json_models_dir_para_la_ui` | `ModelsDirDto { path, is_default: true }` | `{"path":"…","is_default":true}` |
  | `set_models_dir_invalido_no_cambia_el_gestor` | `library_set_models_dir` con una ruta inexistente (función interna, sin ventana) | `Err` con `code "InvalidModelsDir"` y el `models_dir` del gestor sin cambios |

  (La lógica testeable vive en funciones del módulo que reciben el estado; la integración con la ventana y el Explorador se verifica en CA11.)

### T12 — Puente Tauri: importación con progreso
- **Ficheros/módulos:** `src-tauri/src/commands/library.rs`, `src-tauri/src/lib.rs` (registro)
- **Depende de:** T10, T11
- **Cubre:** CA7, CA8
- **Subtareas:**
  - [x] T12.1 Reserva de importación con guarda RAII (como `InstallSlot` de `runtime.rs`): una segunda llamada mientras hay una en curso devuelve `ImportInProgress`; la reserva se libera también si la tarea falla.
  - [x] T12.2 `library_import(path: String, mode: ImportMode) -> Result<(), ErrorPayload>`: en modo `copy` emite `library://import-progress` con `ImportProgressDto { copied, total }` filtrado por `ProgressStep` de 1 MiB, con `Fs4DiskSpace` y `StdImportFs`; en modo `reference` no emite nada. Si `emit` falla, la importación sigue (como `TauriEventSink`).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `json_import_progress_para_la_ui` | `ImportProgressDto { copied: 50, total: 100 }` | `{"copied":50,"total":100}` |
  | `segunda_importacion_concurrente_se_rechaza` | reserva tomada y otra `begin_import` | `None` / `ImportInProgress` |
  | `reserva_se_libera_al_soltarse` | tomar y soltar la guarda | una nueva reserva tiene éxito |

### T13 — Pantalla Biblioteca: lista, detalle y refresco
- **Ficheros/módulos:** `ui/src/lib/library/types.ts`, `ui/src/lib/library/api.ts`, `ui/src/lib/library/format.ts`, `ui/src/lib/library/ModelRow.svelte`, `ui/src/lib/library/LibraryModelDetail.svelte`, `ui/src/views/Library.svelte` (sustituye el marcador), tests junto a cada fichero y `ui/src/views/Library.test.ts`
- **Depende de:** T11, T12
- **Cubre:** CA9, CA10
- **Subtareas:**
  - [x] T13.1 Tipos TS espejo de `LibraryEntry`, `GgufSummary`, `ModelsDirDto` e `ImportProgressDto` (los fija `json_*_para_la_ui` de T11/T12) y `api.ts` con `invoke` tipado y `onImportProgress` (`listen` de `library://import-progress`).
  - [x] T13.2 `formatParams(n)` (es-ES: `0` → `—`, `< 1e6` → entero, `< 1e9` → `N M` entero, si no `N,N B`). Los tamaños usan `formatBytes` de `ui/src/lib/downloads/format.ts` (se reutiliza, no se crea otro).
  - [x] T13.3 Tabla con nombre, arquitectura, parámetros (o `size_label` si `parameter_count` es 0), cuantización, contexto, tamaño, shards y estado (`Invalid` → motivo; `Incomplete` → "falta el shard 2" / "faltan los shards 2 y 3"; `Missing` → "el fichero ya no existe"). Detalle al seleccionar, con `general.name` y la plantilla de chat en un bloque monoespaciado plegable (`<details>`). Estados vacío, cargando y error (con `errorMessage`).
  - [x] T13.4 Refresco: la vista escucha `onDownloadState` (de `ui/src/lib/downloads/api.ts`) y llama a `library_list` cuando `state === "Completed"`. Las recargas solapadas no pisan una respuesta más reciente (contador de petición). Se deja de escuchar al desmontar.
- **Tests unitarios** (Vitest, `mockIPC` con `shouldMockEvents: true`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `format_params_unidades` | tabla: `0`, `999`, `494_032_768`, `7_241_732_096`, `70_553_706_496` | `—`, `999`, `494 M`, `7,2 B`, `70,6 B` |
  | `library_list_invoca_el_comando` | `mockIPC` que registra | `library_list` sin argumentos y devuelve la lista |
  | `library_api_propaga_error` | `library_list` rechaza con un `ErrorPayload` | `rejects.toBe(payload)` (identidad, no `toThrow`) |
  | `muestra_una_fila_por_modelo` | `library_list` → 2 entradas | 2 filas con nombre, `llama`, `7,2 B`, `Q4_K_M`, `4096`, `4,1 GiB` |
  | `parametros_cero_muestra_size_label` | `parameter_count: 0`, `size_label: "7B"` | la fila muestra `7B` |
  | `fila_invalida_muestra_motivo` | entrada `Invalid { reason: "fichero truncado" }` | la fila contiene `fichero truncado` |
  | `fila_incompleta_muestra_shards_que_faltan` | `Incomplete { missing: [2] }` | texto con `falta el shard 2` |
  | `estado_vacio_con_boton_importar` | `library_list` → `[]` | mensaje de biblioteca vacía y botón `Importar` |
  | `error_al_listar_se_muestra` | `library_list` rechaza con `{ code: "Io", message: "Error de acceso al disco" }` | aviso con `Error de acceso al disco` |
  | `detalle_muestra_plantilla_de_chat` | clic en una fila con `chat_template` | bloque con la plantilla |
  | `recarga_al_completar_una_descarga` | evento `downloads://state` con `state: "Completed"` y después con `state: "Paused"` | `library_list` invocado 2 veces en total (montaje + `Completed`) |
  | `recarga_obsoleta_no_pisa_la_lista` | 1.ª llamada a `library_list` resuelve después que la 2.ª | se muestra el resultado de la 2.ª |
  | `deja_de_escuchar_al_desmontar` | desmontar y emitir `Completed` | `library_list` no se vuelve a invocar |

### T14 — Acciones de la Biblioteca en la UI
- **Ficheros/módulos:** `ui/src/lib/library/ModelsDirPicker.svelte`, `ui/src/lib/library/ImportPanel.svelte`, `ui/src/lib/library/ModelRow.svelte`, `ui/src/views/Library.svelte`, `ui/src/lib/library/api.ts`, tests junto a cada componente
- **Depende de:** T13
- **Cubre:** CA9, CA11
- **Subtareas:**
  - [x] T14.1 Borrar: confirmación con `ask` de `@tauri-apps/plugin-dialog` con el nombre, el nº de ficheros y el tamaño; para un `Referenced`, el texto aclara que el fichero no se borra. Después, `library_delete` y recarga. Un `PartialDelete` se muestra con su mensaje y también recarga.
  - [x] T14.2 Abrir carpeta → `library_reveal(id)`; oculto para entradas `Missing`.
  - [x] T14.3 Directorio de modelos: muestra el actual (con "(por defecto)" si `is_default`) y el botón "Cambiar" (`open({ directory: true })`) → `library_set_models_dir` → recarga. Texto de ayuda: los modelos existentes no se mueven.
  - [x] T14.4 Importar: `open({ filters: [{ name: "GGUF", extensions: ["gguf"] }] })` → elegir "Copiar a la biblioteca" o "Usar en su ubicación" → `library_import`, con `<progress>` (sin `style`, `csp-estricta`) escuchando `library://import-progress`; botón deshabilitado mientras dura; recarga al terminar.
  - [x] T14.5 Comprobación manual de CA11 **solo en Windows** (macOS se cubre por CI), apuntada en la memoria de la tarea, indicando explícitamente lo que no se haya podido probar (decisión `limitacion-documentada`).
    - **Resultado (2026-11-28):** el usuario ejecutó la app con `npm run tauri dev` en Windows y dio la comprobación por superada («todo bien»), sin incidencias. No se registraron por separado los pasos individuales ni la medición del tiempo de escaneo por modelo. macOS no se probó a mano (solo CI).
- **Tests unitarios** (Vitest, `mockIPC`; el diálogo se simula respondiendo a `plugin:dialog|open` y `plugin:dialog|message`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `borrar_pide_confirmacion` | clic en Borrar y `plugin:dialog|message` → no | no se invoca `library_delete` |
  | `borrar_confirmado_invoca_y_recarga` | confirmación → sí | `library_delete` con el `id` y después `library_list` |
  | `confirmacion_de_referencia_avisa_que_no_borra_fichero` | entrada `Referenced` | el texto del diálogo contiene `no se borrará el fichero` |
  | `borrado_parcial_muestra_error_y_recarga` | `library_delete` rechaza con `code: "PartialDelete"` | aviso con el mensaje y `library_list` invocado |
  | `abrir_carpeta_pasa_id` | clic en Abrir carpeta | `library_reveal` con `{ id }` y ningún argumento más |
  | `abrir_carpeta_oculto_si_falta` | entrada `Missing` | no hay botón Abrir carpeta |
  | `muestra_directorio_por_defecto` | `library_models_dir` → `{ path: "C:\\m", is_default: true }` | texto con `C:\m` y `(por defecto)` |
  | `cambiar_directorio_cancelado_no_hace_nada` | `plugin:dialog|open` → `null` | no se invoca `library_set_models_dir` |
  | `cambiar_directorio_invalido_muestra_error` | `library_set_models_dir` rechaza con `code: "InvalidModelsDir"` | aviso con el mensaje y el directorio mostrado no cambia |
  | `importar_por_referencia` | archivo elegido y modo "Usar en su ubicación" | `library_import` con `{ path, mode: "reference" }` |
  | `importar_copiando_muestra_progreso` | evento `library://import-progress` `{ copied: 50, total: 100 }` | `<progress>` con `value 50` y `max 100` |
  | `importar_deshabilita_el_boton_mientras_dura` | `library_import` pendiente | botón Importar deshabilitado; habilitado al resolver |
  | `importar_error_ya_existe` | `library_import` rechaza con `code: "AlreadyExists"` | aviso con el mensaje y la lista sin cambios |

## Fuera de alcance

- Mover los modelos existentes al cambiar el directorio de modelos. Tras el cambio, los modelos y descargas en curso del directorio anterior dejan de aparecer en la Biblioteca (las descargas siguen y terminan en su destino original).
- Borrar del disco un fichero importado por referencia.
- Caché de metadatos entre escaneos (se relee la cabecera en cada escaneo) y vigilancia del directorio (`notify`). Los cambios hechos fuera de la app se ven al volver a abrir la vista o al pulsar recargar.
- Inferir la cuantización a partir de los tipos de los tensores (se usan `general.file_type` y el nombre del fichero).
- Validar como `gguf.cpp` que los offsets de tensor son contiguos y están alineados, o que no hay dos tensores solapados; y verificar el contenido de los datos (hash). Solo se comprueba que los datos declarados caben en el fichero (decisión de diseño 9).
- GGUF v1 y ficheros `mmproj` (multimodal: fuera del MVP).
- Cancelar una importación en curso y limpiar `.importing` huérfanos de nombres distintos al que se importa.
- Bloquear el borrado de un modelo que está usando `llama-server` (plan de ejecución, fase 5) o que una unidad de 006 está verificando como `Preexisting`.
- Refactorizar `runtime/state.rs` y `download/store.rs` para que usen `config::json_file`.
- Editar metadatos o convertir/recuantizar modelos.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Un fichero malicioso declara longitudes enormes y provoca una reserva de memoria o un bucle largo | Comprobación de bytes restantes antes de cada lectura, límites del Contexto, cotas de `kv_count`/`tensor_count` y test de truncado en cada offset |
| Saltar vocabularios de 150 000+ strings es lento con un `seek` por string | `BufReader` + `seek_relative` (no vacía el buffer); si una medición manual en T14.5 supera 1 s por modelo, se apunta en la memoria y se abre un plan de caché |
| Borrar fuera del directorio de modelos por un `id` manipulado o por enlaces simbólicos | Solo se aceptan `id` del escaneo, se comprueba la contención con rutas canonizadas y no se siguen enlaces simbólicos ni *junctions* |
| En Windows no se puede borrar un modelo abierto por `llama-server` | `PartialDelete` con los ficheros que quedan, mensaje claro y recarga de la lista |
| Una caída a mitad de `finalize_unit` de 006 deja un split con unas partes `.gguf` y otras `.part` | Se muestra como `Incomplete`; al reanudar la unidad, 006 lo completa (`is_already_renamed`). Borrarlo desde la Biblioteca solo quita los finales y 006 vuelve a descargar las partes perdidas (`is_lost`) |
| El usuario borra en la Biblioteca un final que una unidad de 006 en cola trata como `Preexisting` | La unidad falla o vuelve a descargar según las reglas de 006; caso raro, fuera de alcance |
| Cambiar el directorio mientras se encola una descarga | `set_models_dir` y `build_files` comparten un `RwLock`; la unidad usa uno de los dos directorios entero, nunca una mezcla |
| `reveal_item_in_dir` necesitara el plugin registrado | Si al compilar o en CA11 falla sin él, se registra `tauri_plugin_opener::init()` **sin** conceder permisos `opener:*` |
| Una etiqueta nueva de `llama_ftype` no está en la tabla | Se muestra la de `extract_quant` o ninguna; la tabla se amplía en un plan aparte |
| Un fichero truncado en la zona de datos de tensor aparece como `Ready` (issue #98) | Fin exacto de los datos con la tabla de tipos ggml y `general.alignment` (decisión de diseño 9), y test de truncado en cada offset que recorre la zona de datos con tipos reales (T4.9) |
| Un tipo ggml más nuevo que la tabla (id ≥ 44) | `Unknown`: solo su offset acota el fin de los datos, así que el modelo no se marca `Invalid`; un truncado que solo afecte a ese tensor puede no detectarse. La tabla se amplía en un plan aparte |
| Un error en un `type_size` de la tabla marca como `Truncated` modelos válidos (si es mayor) o deja pasar truncados (si es menor) | Tabla copiada de `ggml-common.h` con la fecha, y tests con literales calculados a mano (`tabla_ggml_con_literales`, `bytes_q4_k_con_literal`, `bytes_q8_0_con_literal`) que no se pueden pasar repitiendo la fórmula del código |
| La validación es más laxa que la de llama.cpp (no exige offsets contiguos y acepta tipos desconocidos) | Un modelo `Ready` podría fallar al cargarlo en `llama-server`; el error lo mostrará el plan 008. Aceptado para no rechazar modelos de tipos más nuevos |
| La copia de un modelo de 50 GB tarda minutos | Progreso por evento, operación en `spawn_blocking`, comprobación de espacio previa y una importación a la vez |
| Una ruta con caracteres no UTF-8 no se puede usar como `id` | Se omite del escaneo; es muy raro en Windows y macOS (rutas Unicode) |

## Preguntas abiertas

- Ninguna bloqueante. Decisiones del planner en el cambio de alcance de #98 (2026-11-28), por si el usuario prefiere otra cosa: los tipos ggml **retirados** (4, 5, 31–33, 36–38) son `Corrupt`, como en llama.cpp, mientras que los **desconocidos** (≥ 44) no lo son; la regla de múltiplo de bloque se aplica a `ne[0]` (la de `gguf.cpp`) y no al total de elementos; y el builder de tests escribe por defecto un tipo desconocido (`UNKNOWN_GGML_TYPE = 1000`) en `tensor(name, dims)`, para que el CA1 no exija cientos de MiB de datos.
- Los defaults de "Decisiones por defecto de este plan" (sobre todo el destino `imported/` de la copia y el nombre visible tomado del fichero) se dan por aceptados con la aprobación del plan; si el usuario prefiere la raíz de `models_dir` o `general.name`, solo cambian T10.3 y T8.1.
