---
schema: memoria-plan/2
plan: 007-biblioteca-gguf
estado: abierto
---

# Memoria del plan 007-biblioteca-gguf

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | ac7cf3d0a95a7e8b9 | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 lector binario acotado ByteReader, GgufError y GgufBuilder de test en core/gguf
- C1 · reviewer · T1 aprobada; ByteReader acotado, GgufError y GgufBuilder cumplen subtareas y los 12 tests de la tabla, gate verde

### Decisiones

- **deuda-aceptada-usuario** — el builder sin sobrescritura de magic/version/contadores se difiere a T2, donde lo exigen sus tests (C1)
- **limitacion-documentada** — se acepta test_support como pub mod bajo cfg(test) en vez de pub(crate): no sale del crate y evita allow(dead_code) hasta que T2 use el builder (C1)

### Errores

- **codigo-muerto** — minor: varios metodos del builder y del lector (set_endian, remaining, read_i8/i16/i64/f32/f64, tensor, tensor_data, big_endian) aun sin uso ni test; deben cubrirse en T2-T4 (C1)
- **condicion-sin-test** — minor: la garantia "sin reservar 100 bytes" de string_mas_largo_que_el_resto_es_truncated solo se asegura por estructura (ensure_available antes del vec), sin aserto (C1)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | a3f30bfebad09ae75 | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 cabecera GGUF (endianness por versión, cotas de contadores) y metadatos KV con salto de arrays; builder ampliado
- C1 · reviewer · T2 aprobada; cabecera con endianness por version, cotas de contadores y metadatos KV con salto acotado de arrays, tests del plan cubiertos y gate verde

### Decisiones

- **deuda-aceptada-usuario** — hallazgos de T1 atendidos: builder con magic/version/contadores falsos, metodos del lector ya usados y test de longitud u64::MAX sin reserva (C1)
- **limitacion-documentada** — truncar_en_cada_offset_devuelve_error solo hasta el fin de metadatos en T2: mas alla header+metadata son validos; T3/T4 lo amplian (C1)
- **refactor-equivalente** — cota tensor_count = restantes/32 es la correcta (8+4+8+4+8 con n_dims>=1); el Contexto del plan (linea 70) dice 28 y debe corregirse (C1)

### Errores

- **condicion-sin-test** — minor: ningun test fija el limite de las cotas (13 y 32); cambiar 32 por 28 o 13 sigue en verde; falta caso count = restantes/min aceptado y +1 rechazado (C1)
- **fixture-distinto-del-plan** — minor: tensor_count_imposible_es_corrupt adelanta a header.rs un test que el plan asigna a T3 con otra entrada (1_000_000 y 64 bytes); T3 debe evitar el nombre duplicado o ajustar el plan (C1)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | a47f09c68dfa65746 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-28 | 1 | a7e365f25da51f27f | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 hecha: tensors.rs con count_parameters, 4 tests de límite en header.rs y truncado ampliado hasta las infos de tensor.
- C1 · reviewer · count_parameters y truncado ampliado correctos; los tests de limite de header.rs calculan el limite con la propia constante y no fijan 13 ni 32
- C2 · developer · T3 ciclo 2: tests de límite con literales (1024 restantes), nombre de tensor saltado sin reservar, HEADER_BYTES compartido
- C2 · reviewer · C2 resuelve los 5 hallazgos; mutaciones 12/14 y 28/31/33 rompen exactamente un test de limite cada una; gate verde

### Decisiones

- **aritmetica-u128-sin-desborde** — producto y suma con checked_* cubiertos por producto_desbordado y suma_desbordada; TYPE_AND_OFFSET_BYTES fijado por el truncado que exige fin == len (C1)
- **aserto-por-identidad** — limites literales 78 y 32 sobre fixture de 1024 bytes comprobado con assert_eq; mutar MIN_* o > por >= rompe tests (C2)
- **condicion-sin-test** — mutaciones en tensors.rs (nombre 65534, n_dims 0..=4 y 1..4, TYPE_AND_OFFSET 11/13) detectadas por al menos un test (C2)
- **limitacion-documentada** — Los tests de tensors.rs saltan la cabecera a mano porque read_header rechazaría infos de menos de 32 bytes (n_dims=0). (C1)
- **refactor-equivalente** — skip_name en tensors.rs valida longitud y salta, sin read_string (C2)

### Errores

- **aserto-debil** — Los tests de límite usaban las mismas constantes que el código y pasaban con cualquier valor (C1, C2)
- **condicion-sin-test** — MAX_TENSOR_NAME_BYTES sin test de aceptacion en 65535: bajar el limite a 65534 no rompe ningun test (C1)

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | a4930bfccf4f703a3 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-28 | 1 | a9eae40b2809b32f9 | verde | APPROVED |

### Resúmenes

- C1 · developer · T4 resumen GGUF (summary.rs, file_type.rs) con extract_quant reutilizado y block_count; truncado ampliado a read_summary_from
- C1 · reviewer · T4 bien hecho y probado (block_count, extract_quant reutilizado, literales); CA3 incumplido porque un truncado en la zona de datos de tensor da Ok
- C2 · developer · T4 ciclo 2: tabla ggml, fin exacto de datos de tensor y general.alignment (cierra #98); builder y truncado consolidados
- C2 · reviewer · T4 C2 aprobada; fin exacto de datos con tabla ggml verificada contra master y general.alignment cierran #98, gate verde

### Decisiones

- **aserto-por-identidad** — tabla ggml contrastada con ggml.h, ggml.c y static_assert de ggml-common.h; 13 mutaciones (desconocido, retirado, ne0, max, alineacion, relleno) detectadas (C1, C2)
- **condicion-sin-test** — la cota de fin de datos (alineacion + offset + nbytes por tipo ggml) va en el lector gguf (T3/T4), no en T8, y exige ampliar el plan (C1)
- **refactor-equivalente** — metadata.rs ya no depende de summary; truncado unico en summary.rs recorre la zona de datos con F32 y Q8_0 (C1, C2)

### Errores

- **aserto-debil** — minor: tabla_ggml_con_literales fija 12 de 36 ids; mutar Q2_K 84 a 85 sigue en verde (#98 cerrada) (C2 · #98)
- **condicion-sin-test** — resumen dejaba Ok un GGUF truncado en la zona de datos; reproducido en rojo con datos_de_tensor_incompletos_es_truncated (#98) (C2 · #98)
- **fixture-distinto-del-plan** — el test de truncado usa GGUF sin datos de tensor y oculta 161 offsets que dan Ok de 304 #98 (C1 · #98)

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | a332b0be297d79c8e | verde | APPROVED |

### Resúmenes

- C1 · developer · T5 ajustes: config/json_file.rs (load/save con el patrón del proyecto) y settings.rs (SettingsStore, models_dir validado), 16 tests.
- C1 · reviewer · T5 ajustes (json_file + SettingsStore) cumple CA6 en su parte de core; gate verde, 16 tests, sin blocker ni major.

### Decisiones

- **fuera-de-alcance-respetado** — No refactorizar runtime/state.rs ni download/store.rs es correcto: el plan lo deja fuera de alcance (T5.1 y Fuera de alcance). (C1)
- **limitacion-documentada** — El paso .tmp + rename no se cubre con test de fallo inyectado; mismo criterio que runtime/state.rs, aceptado. (C1)
- **refactor-equivalente** — SettingsStore::load(dir) -> Result<Self> sustituye a new + load; encaja con T11.2 (load -> models_dir) y T6 no usa el store. (C1)

### Errores

- **condicion-sin-test** — ensure_writable trata AlreadyExists igual que sin permisos: un .app-llama-write-test residual de un cierre abrupto deja la carpeta inseleccionable (minor). (C1)
- **tdd-fuera-de-orden** — R4: el developer escribió tests y código a la vez (segunda vez en el plan 007, tras T1); se valida con mutaciones, pero no es TDD. (C1)

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | ae926b413c6797716 | verde | APPROVED |

### Resúmenes

- C1 · developer · T6 set_models_dir en DownloadManager con RwLock<PathBuf>; 3 tests, ciclo rojo con stub vacio (2 fallan, 1 regresion pasa)
- C1 · reviewer · T6 set_models_dir con RwLock leido una vez antes del cerrojo de la cola; sin lock a traves de await; unidades existentes y restauradas intactas; gate verde

### Decisiones

- **aserto-por-identidad** — el test de unidades existentes encola otra tras el cambio para que falle con un set_models_dir no-op (C1)
- **limitacion-documentada** — list() no expone dest (FileSnapshot sin dest); el CA se verifica con el QueueFile guardado, que es to_file() de la cola en memoria (C1)
- **refactor-equivalente** — build_files lee el RwLock en vez de deps.models_dir; una carrera con set_models_dir solo decide si la unidad usa el dir viejo o el nuevo, ambos validos (C1)

### Errores

- **codigo-muerto** — ManagerDeps.models_dir queda como valor inicial sin documentarlo; leer deps.models_dir tras set_models_dir daria un valor obsoleto (minor) (C1)

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | a515040f54c55802b | verde | APPROVED |

### Resúmenes

- C1 · developer · T7 índice library.json (IndexStore sobre json_file) y group_files reutilizando hf::quant; 17 tests, 15 en rojo con stub
- C1 · reviewer · T7 aprobada; indice library.json sobre json_file y group_files reutilizando hf sin ampliar visibilidad, gate verde y CA4/CA8 (persistencia) cubiertos

### Decisiones

- **formato-version-dual** — io::Result es coherente con LibraryError::Io de T9; IndexStore::load hace de constructor en lugar de new+load del plan (menor) (C1)
- **limitacion-documentada** — add compara rutas literalmente (sin canonizar ni ignorar mayusculas); el plan no lo pide en T7 y la normalizacion de la entrada corresponde a T10.6 (C1)
- **refactor-equivalente** — parse_valid_split_suffix de hf ya exige 5 digitos, prefijo no vacio y 1<=index<=total; group_files no duplica la regla (C1)

### Errores

- **condicion-sin-test** — group.rs: dos ficheros con el mismo indice de shard (m-00001-of-00002.gguf y .GGUF en FS sensible a mayusculas) quedan ambos en files sin deduplicar ni test (minor) (C1)

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | a91e017223b539457 | verde | APPROVED |

### Resúmenes

- C1 · developer · T8 escaneo de la biblioteca (entry.rs, scan.rs) con 18 tests, gate verde
- C1 · reviewer · T8 escaneo de biblioteca correcto y cubierto; gate verde; solo hallazgos minor

### Decisiones

- **aserto-por-identidad** — referencias comparadas por id exacto (sin canonizar); la local gana por dedupe de id (C1)
- **fuera-de-alcance-respetado** — agrupar hermanos de una referencia es parte de T8.3 (referencias tambien agrupadas, indice guarda solo el shard 1) (C1)
- **limitacion-documentada** — dedupe de referencia vs Local por id exacto; grafia distinta solo duplica sin perder datos, se valora en T10 (C1)
- **refactor-equivalente** — referencias de split expandidas buscando hermanos en su carpeta, porque el indice guarda solo el primer shard (C1)

### Errores

- **aserto-debil** — orden_estable con b,A,c no distinguia el orden sin mayusculas; usado a,B,c (C1)
- **codigo-muerto** — summarize: rama "grupo sin ficheros" inalcanzable, build_entry ya exige primer fichero (C1)
- **fixture-distinto-del-plan** — orden_estable usa a,B,c en lugar de b,A,c (mejor, pero la tabla del plan no se actualizo) (C1)

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | a5c3ea4377234c9b9 | verde | APPROVED |

### Resúmenes

- C1 · developer · T9 borrar modelo (delete_model + LibraryError) con contención por rutas canonizadas y poda de carpetas vacías
- C1 · reviewer · T9 borrado de modelos revisado; contención canonizada, poda acotada a models_dir y Referenced solo toca el índice; gate verde, sin blocker ni major

### Decisiones

- **aserto-por-identidad** — La contención se prueba en ensure_within (enlace/junction y ..), porque el escaneo no sigue enlaces y no puede producir OutsideModelsDir por sí solo (C1)
- **fuera-de-alcance-respetado** — Variantes de LibraryError sin uso aún las pide T9.1 para T10-T11; API pública planificada, no es código muerto (C1)
- **limitacion-documentada** — TOCTOU entre ensure_within y remove_file aceptable: exige escritura en models_dir con el mismo usuario; el escaneo no sigue enlaces ni junctions (C1)
- **origen-estricto-link** — Una referencia puede guardar cualquier shard: al borrar un Referenced se quitan del índice todos los ficheros del grupo que figuren en él (C1)

### Errores

- **codigo-muerto** — minor: forget_references persiste library.json una vez por shard en vez de una sola escritura con todas las rutas (C1)
- **condicion-sin-test** — minor: no hay test del escenario combinado de CA5 (3 shards en org/repo con poda); se cubre por composición (C1)

## T10

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | ab9a9b6c484b06c33 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-28 | 1 | aed1ecb3f9e32b47f | verde | APPROVED |

### Resúmenes

- C1 · developer · T10 importar .gguf: resolve_import_set, import_copy con rollback, ProgressStep, import_reference normalizada; 31 tests, gate verde
- C1 · reviewer · import_copy/import_reference sólidos (no sobrescritura, rollback, espacio, mensajes), pero los enlaces simbólicos rompen la resolución de shards y la referencia
- C2 · developer · T10 ciclo 2: hermanos de un origen externo siguen enlaces (Links::Follow), referencia guarda la ruta del enlace, progreso acotado, aserto de space_error falsable.
- C2 · reviewer · Ciclo 2 de T10 aprobado; #105 y #106 resueltos y cerrados, seguridad de T8/T9 intacta (Follow solo en hermanos a profundidad 0, borrado Local sigue con Skip + ensure_within).

### Decisiones

- **aserto-por-identidad** — referencia guarda ruta canonica sin prefijo verbatim de Windows para no duplicar en el indice (C1)
- **fuera-de-alcance-respetado** — ImportInProgress queda para T12 (T12.1), no se exige en T10 (C1)
- **limitacion-documentada** — Tests de enlaces de fichero se omiten en Windows local sin privilegio (1314); cubiertos en CI macOS (y Windows runner elevado); aceptado como minor. (C2)
- **refactor-equivalente** — enum Links {Skip, Follow} conserva el recorrido sin enlaces de models_dir. (C2)
- **renombrado-final-atomico** — comprobación de destino antes y después de copiar y rollback de finales renombrados aceptados; TOCTOU residual asumido por el plan (C1)

### Errores

- **aserto-debil** — el test de space_error no detectaba el paso del mensaje original (#105 #106 enlaces simbolicos de la cache HF no cubiertos por tests en ciclo 1). (C1, C2 · #105, #106)
- **canonizar-sigue-enlace** — import_reference canoniza el fichero y guarda el blob de destino sin nombre .gguf; split referenciado pierde shards #106 (C1 · #106)
- **codigo-muerto** — scan.rs group_with_siblings: el unwrap_or_else final ya es inalcanzable porque la referencia siempre está entre los candidatos. (C2)
- **condicion-sin-test** — test_support.rs: el skip silencioso pasa en verde sin comprobar nada y el eprintln queda capturado por libtest; mejor fallar si CI está definido. (C2)
- **enlace-simbolico-ignorado** — resolve_import_set reutiliza collect_gguf_files (sin seguir enlaces): un shard enlazado (caché HF) se importa solo, sin MissingShards #105 (C1 · #105)
- **fixture-distinto-del-plan** — filtro de nombre 00003 coincidia con todos los shards (of-00003); se usa -00003-of- (C1)

## T11

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | ad0737041e58de77c | verde | APPROVED |

### Resúmenes

- C1 · developer · T11 puente Tauri de la biblioteca: errores, estado con Mutex, comandos list/delete/reveal/models_dir/set_models_dir, opener y capability
- C1 · reviewer · T11 puente Tauri de la biblioteca aprobado; gate verde, CA5/CA6 cubiertos con funciones internas, reveal sin plugin verificado en el crate

### Decisiones

- **aserto-por-identidad** — Settings e indice tras Mutex para serializar el .tmp de nombre fijo (#100) (C1)
- **csp-estricta** — dialog:allow-message basta para ask (plugin-dialog 2.8.4 invoca plugin:dialog|message) (C1)
- **limitacion-documentada** — importing y production_state con SettingsStore cargado se aceptan; importing llega en T12 (C1)
- **refactor-equivalente** — reveal_item_in_dir es funcion libre de tauri-plugin-opener 2.7.3 que no usa estado del plugin: funciona sin init() ni permisos opener (C1)

### Errores

- **condicion-sin-test** — minor: library_models_dir toma el Mutex de ajustes fuera de spawn_blocking y puede esperar al guardado de apply_models_dir (C1)

## T12

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | a1165603d78c05a1e | verde | APPROVED |

### Resúmenes

- C1 · developer · T12 puente de importación: library_import con progreso library://import-progress, ImportGate RAII y import_model con emisor inyectado
- C1 · reviewer · T12 aprobada: ImportGate RAII libera en éxito, error, pánico y future descartado; evento library://import-progress {copied,total} fijado con json!; gate verde

### Decisiones

- **aserto-por-identidad** — payload del evento y modo de importación fijados con json! literal, como pide T13.1 (C1)
- **refactor-equivalente** — ImportGate con Arc<AtomicBool> en lugar de importing: Mutex<bool> es equivalente y testeable sin DownloadManager (C1)

### Errores

- **fixture-distinto-del-plan** — minor: T11.2 del plan sigue describiendo importing: Mutex<bool> en LibraryAppState; el código usa import_gate: ImportGate (C1)

## T13

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | a6aec98daa6eecefc | verde | APPROVED |

### Resúmenes

- C1 · developer · T13 pantalla Biblioteca (tipos, api, formato, ModelRow, detalle, refresco por downloads://state) con TDD, gate verde
- C1 · reviewer · T13 pantalla Biblioteca revisada; tipos espejan json_*_para_la_ui, CA9 (parte T13) y CA10 cubiertos, gate verde, solo menores

### Decisiones

- **aserto-por-identidad** — contador de peticion y guarda active+unlisten correctos; settle() con microtareas es determinista sin reloj real (C1)
- **fuera-de-alcance-respetado** — boton Importar deshabilitado y api.ts minima hasta T14 aceptados (C1)

### Errores

- **aserto-debil** — deja_de_escuchar_al_desmontar pasa aunque se quite unlisten (la guarda active lo enmascara); fuga de oyente no detectable (C1)
- **condicion-sin-test** — formatParams(999_500_000) da "1000 M" en vez de "1,0 B"; caso limite no definido en el plan (C1)

## T14

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | a461678354d48d6e5 | verde | APPROVED |

### Resúmenes

- C1 · developer · T14.1-T14.4 en la UI de Biblioteca (borrar con ask, abrir carpeta por id, cambiar directorio, importar con progreso); 42 tests nuevos, gate verde.
- C1 · reviewer · T14.1-T14.4 correctas y cubiertas por los 13 tests de la tabla; gate verde; solo menores (accesibilidad, doble borrado sin guarda, rechazo de ask sin capturar)

### Decisiones

- **aserto-por-identidad** — library_reveal y library_delete se comprueban con toEqual sobre los args exactos ({ id }), sin rutas (C1)
- **limitacion-documentada** — el listen pendiente al desmontar no es una fuga: el finally de runImport lo libera al acabar la importación; se acepta sin test (C1)

### Errores

- **aserto-debil** — Una mutacion (reveal con ruta) sobrevivio porque el fixture tenia files[0] igual a id; se corrigio el test con ficheros distintos. (C1)
- **condicion-sin-test** — remove() en Library.svelte no tiene guarda de reentrada: un segundo Borrar durante el borrado da UnknownModel espurio (menor) (C1)
- **reserva-sin-test** — el rechazo de confirmDelete (ask) en remove() no se captura: promesa rechazada sin aviso con errorMessage (menor) (C1)
