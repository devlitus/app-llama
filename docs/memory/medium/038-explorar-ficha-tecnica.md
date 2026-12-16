---
schema: memoria-plan/2
plan: 038-explorar-ficha-tecnica
estado: abierto
---

# Memoria del plan 038-explorar-ficha-tecnica

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a1f22629cb4ebd165 | verde | APPROVED |
| 2 | 2026-12-15 | 1 | a8725b1c7aae37198 | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 listo: search_url fijada sin pipeline_tag, model_page_url y raw_url con validación de resolve_url.
- C1 · reviewer · T1 aprobada; search_url sin pipeline_tag fijada por tests unitarios y wiremock, model_page_url y raw_url con validación de resolve_url; gate verde.
- C2 · developer · ciclo 2 T1, extraída is_valid_file_ref compartida por resolve_url y raw_url
- C2 · reviewer · ciclo 2 T1 aprobado; is_valid_file_ref unifica la validación de resolve_url y raw_url sin cambiar comportamiento; gate verde.

### Decisiones

- **condicion-sin-test** — raw_url cubre revisión inválida y los tres segmentos rechazados; query_param_is_missing fija la ausencia en la petición real. (C1)
- **refactor-equivalente** — is_valid_file_ref privada reproduce exactamente is_valid_revision + is_plain_segment; los tests de resolve_url y raw_url siguen en verde. (C1, C2)

### Errores

- **refactor-equivalente** — minor: raw_url duplica la condición de resolve_url (url.rs:130 y 137); conviene un helper común. (C1)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | aa46a0bf18e5102db | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 listo: hf/listing.rs con HiddenCounts, fit_filter_active, is_text_model, visibility y partition_visible
- C1 · reviewer · listing.rs implementa D1/D3/D4 con los 23 tests de la tabla; NotText se descarta sin contar en HiddenCounts; gate verde

### Decisiones

- **aserto-por-identidad** — las particiones se comprueban por id y en orden, no solo por longitud (C1)
- **condicion-sin-test** — cada rama de visibility e is_text_model tiene su test; NotText no suma en HiddenCounts (C1)
- **tdd-verificado-por-mutacion** — rojo verificado forzando is_text_model a true; los tests de tarea y particion lo detectan (C1)

### Errores

- (ninguno)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a084ca62a47f44545 | verde | APPROVED |
| 2 | 2026-12-15 | 1 | a6f3d0203cf897f77 | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 búsqueda que recorre el cursor hasta llenar la lista (SearchPolicy, ocultos, fit_filter, páginas de 50)
- C1 · reviewer · T3 aprobada: collect_visible recorre el cursor segun D5 con tope de paginas, dedup por id y ocultos acumulados; 13 tests de la tabla presentes y gate verde
- C2 · developer · Ciclo 2 T3: test directo de estimacion 70B y 4.a pagina montada en search_para_en_max_pages
- C2 · reviewer · Ciclo 2 de T3 aprobado; restaurado el aserto del 70B con presupuesto desconocido y montada la 4.a pagina en search_para_en_max_pages.

### Decisiones

- **aserto-por-identidad** — la estimacion del 70B se comprueba con MemoryBudget::unknown porque con presupuesto conocido queda oculto; el NoFit lo cubre hidden.no_fit (C1, C2)
- **condicion-sin-test** — search_para_en_max_pages monta la 4.a pagina y verifica que no se pide, cubriendo el corte por max_pages (C2)
- **limitacion-documentada** — un fallo en una pagina intermedia propaga el error a toda la llamada y descarta lo ya reunido; el plan no define otra cosa, queda como menor (C1)
- **refactor-equivalente** — with_hints pasa a devolver Vec<SearchItem>; collect_visible compartido por search y search_next (C1)

### Errores

- **condicion-sin-test** — al adaptar search_hints_without_extra_requests se pierde el aserto de la estimacion del 70B (menor, cubierto en parte por hidden no_fit 1) (C1)

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a8a31ba1ea7c1cfbe | verde | APPROVED |
| 2 | 2026-12-15 | 1 | a1ce3a375f726044a | verde | APPROVED |
| 3 | 2026-12-15 | 1 | ac242dce4a8dfcb2f | verde | APPROVED |

### Resúmenes

- C1 · developer · T4 listo: ModelInfo con base_model, autor, tags, datasets, idiomas y parametros; GgufInfo con has_chat_template y eos_token sin serializar la plantilla.
- C1 · reviewer · T4 aprobado: ModelInfo con base_model, autor, tarea, licencia, listas de card y params; GgufInfo reduce la plantilla a booleano sin serializar su texto; gate verde.
- C2 · developer · T4 ciclo 2: base_model sin distinguir mayúsculas y cardData tolerante a tipos inesperados
- C2 · reviewer · T4 ciclo 2 aprobado; base_model sin distinguir mayusculas y cardData tolerante con tests de tipos inesperados
- C3 · developer · T4 ciclo 3: license, tags y chat_template tolerantes a tipos inesperados en model.rs
- C3 · reviewer · T4 ciclo 3 aprobado; license, tags y chat_template toleran tipos inesperados y todos los tests del plan están presentes; gate verde en limpio

### Decisiones

- **analizador-null-ante-duda** — cardData, tags y chat_template con tipo inesperado se descartan sin invalidar el detalle ni la búsqueda (C3)
- **aserto-por-identidad** — fixture no_gguf pierde cardData.base_model para que base_model_ausente pruebe la ausencia real; ningun otro test dependia de el (C2)
- **condicion-sin-test** — cada rama de text_of, list_of y has_template (texto, lista de objetos, tipos raros) tiene su test (C1, C3)
- **fuera-de-alcance-respetado** — license (Option<String> previo) con tipo inesperado sigue invalidando el detalle; preexistente, se propone issue aparte (C1, C2)
- **limitacion-documentada** — chat_template como lista de objetos {name,template} cuenta como plantilla si algun template es texto no vacio (C3)
- **refactor-equivalente** — OneOrMany sustituido por serde_json::Value con helpers text_of/list_of que descartan lo no texto (C1, C2)

### Errores

- **condicion-sin-test** — minor: comparación base_model == id sensible a mayúsculas y un campo de cardData mal tipado tumba todo el detalle; sin escenario real verificado. (C1)

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a2be0cb65a9e64bb4 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 1 | a7723698d94106ce7 | verde | APPROVED |

### Resúmenes

- C1 · developer · T5 card.rs: strip_front_matter, clean_inline, card_summary y recorrido por bloques reutilizable (BlockWalker/Block).
- C1 · reviewer · card.rs correcto en lo funcional y gate verde, pero clean_inline es cuadratico con [ sin cerrar y el test de corte a 600 no detecta corte a mitad de palabra
- C2 · developer · T5 ciclo 2: enlaces lineales, test de corte a palabra, viñetas separadas, separadores descartados, imagen inline sin "!".
- C2 · reviewer · ciclo 2 de T5; LinkScanner lineal verificado, corte por palabra comprobado, menores resueltos; gate verde

### Decisiones

- **aritmetica-u128-sin-desborde** — Búsqueda de cierres con posición cacheada (NextChar): lineal sin cambiar el comportamiento de enlaces. (C2)
- **limitacion-documentada** — HTML en linea a mitad de parrafo no se limpia; aceptado porque D12 solo descarta lineas que empiezan por < (C1)
- **refactor-equivalente** — NextChar con from monotono mantiene el primer ] y ) y hace replace_links O(n); cierra #302 (C2)
- **tdd-verificado-por-mutacion** — resumen_corta_a_600 falla si el corte no retrocede a la palabra anterior (terminaria en palabr…) (C2)

### Errores

- **condicion-sin-test** — resumen_corta_a_600 pasa tambien con corte duro a 600 (75 x palabra+espacio cae justo en limite); falta caso donde el corte caiga a mitad de palabra (C1)
- **parser-cuadratico** — link_at recorre el resto del texto por cada [; 262144 [ tardan 7 s release / 57 s debug (#302) (C1 · #302)

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a7a6229e5de98811d | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 1 | a6806ea17504b1878 | verde | CHANGES_REQUESTED |
| 3 | 2026-12-16 | 1 | a4ef775dc4c47860d | verde | APPROVED |

### Resúmenes

- C1 · developer · T6 card_sections con CardSectionKind/CardSection en hf/card.rs; recorrido por bloques con datos en Heading y Bullet
- C1 · reviewer · card_sections correcto en lo básico y gate verde, pero falta el test titulo_dentro_de_codigo_no_cuenta del plan y una viñeta con continuación corta la sección
- C2 · developer · T6 ciclo 2: test de título en código, viñetas con continuación y subviñetas ignoradas en BlockWalker
- C2 · reviewer · T6 ciclo 2: #303 resuelto y cerrado; la detección de subviñetas descarta listas de primer nivel con sangría (#304)
- C3 · developer · T6 ciclo 3: viñetas con sangría y continuación de subviñeta descartada, con enum ListState en BlockWalker
- C3 · reviewer · T6 ciclo 3 aprobado; ListState Closed/Item/Nested resuelve sangría de primer nivel y continuaciones de subviñetas; #304 cerrada

### Decisiones

- **fixture-ampliado** — readme_base.md gana párrafo en Model Overview y sección Intended Uses para secciones_del_fixture (C1)
- **limitacion-documentada** — sangría en bytes y tabulador=1: solo falla con mezcla tab/espacios ("  - a\n\t- sub"), aceptado como minor (C1, C2, C3)
- **primera-coincidencia-estricta** — se toma el primer título por categoría; si queda vacío se omite la categoría (C1)
- **refactor-equivalente** — bullet_open (bool) sustituido por enum ListState {Closed, Item{indent}, Nested{parent_indent}} (C3)
- **tdd-verificado-por-mutacion** — transiciones Nested→viñeta de primer nivel, línea en blanco, título y sublistas de varios niveles revisadas; gate verde (C2, C3)

### Errores

- **continuacion-de-subvineta** — la continuación de una subviñeta descartada se pega a la viñeta padre #304 (C2 · #304)
- **limitacion-documentada** — sangría comparada con 0 en vez de con la viñeta abierta; continuación de subviñeta pegada al padre (#304) (C3 · #304)
- **subvineta-por-sangria-absoluta** — una sangría absoluta, en vez de relativa a la viñeta abierta, se come las viñetas 2..n de una lista con sangría #304 (C2 · #304)
- **test-del-plan-ausente** — falta titulo_dentro_de_codigo_no_cuenta (## Training dentro de ``` -> []) de la tabla de T6 (C1)
- **vineta-con-continuacion** — una viñeta partida en dos líneas se corta a media frase y se pierden las siguientes, #303 (C1 · #303)

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | ac5508d5087fc3cfe | verde | APPROVED |
| 2 | 2026-12-16 | 1 | a179872bf386e6e15 | verde | APPROVED |

### Resúmenes

- C1 · developer · T7 provider_config.rs: parse_generation_config y parse_model_config con fixtures, 16 tests, gate verde
- C1 · reviewer · T7 revisada; parsers de generation_config y config.json correctos, 11 tests del plan + 5 propios, gate verde; un minor sobre config sin campos
- C2 · developer · parse_model_config devuelve None si ningún campo útil (misma regla que generation); test config_sin_campos
- C2 · reviewer · T7 ciclo 2 aprobado; parse_model_config devuelve None sin campos útiles, test config_sin_campos añadido; gate verde sin fallos intermitentes

### Decisiones

- **analizador-null-ante-duda** — parse_generation_config y parse_model_config descartan campos inválidos por separado y devuelven None si no queda ninguno (C1, C2)
- **condicion-sin-test** — el minor del ciclo 1 (Some(default) en config sin campos) queda cubierto por config_sin_campos y config_tipo_erroneo_se_ignora (C2)
- **formato-serializacion-snake-case** — GenerationDefaults y ArchitectureInfo serializan en snake_case como el resto de tipos hf que espejan los tipos TS (C1)
- **limitacion-documentada** — top_k y max_new_tokens exigen entero JSON; 20.0 se ignora (test propio) (C1)

### Errores

- **config-vacio-no-missing** — parse_model_config devuelve Some(default) con un objeto sin campos; D11 llama Missing a "fichero sin los campos", conviene None como parse_generation_config (minor) (C1)

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a939ba6bf5e194a16 | verde | APPROVED |

### Resúmenes

- C1 · developer · T8 raw_file con límite por trozos en HfClient, 10 tests, gate verde
- C1 · reviewer · raw_file con get_with (origen y token compartidos), 404 a None explícito, lectura por chunk que corta al superar max_bytes; 10 tests de la tabla, gate verde

### Decisiones

- **limitacion-documentada** — sin feature gzip no hay descompresión; chunk() limita bytes leídos con cualquier Content-Length y al soltar la Response tras truncar la conexión se descarta, no se sigue leyendo (C1)
- **limite-incluye-elipsis** — truncated solo si se supera max_bytes; cuerpo igual al límite lee hasta el fin y da false (C1)
- **origen-estricto-link** — raw_file pasa por get_with; reqwest 0.13.5 quita Authorization en redirección a otro host, así que el token no sale del origen (C1)

### Errores

- (ninguno)

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | aab3e87be04ccf043 | verde | APPROVED |

### Resúmenes

- C1 · developer · T9 BoundedCache FIFO con Mutex en hf/cache.rs, TDD en rojo y luego verde
- C1 · reviewer · BoundedCache FIFO con Mutex unico; mapa y orden coherentes en todos los caminos, desalojo O(1), sin lock a traves de await; 5 tests del plan + Send/Sync

### Decisiones

- **limitacion-documentada** — get clona V (TechSheet) por diseno para no exponer el guard; aceptable con capacidad 32 (C1)
- **refactor-equivalente** — reinsertar solo actualiza el HashMap y sale sin tocar el VecDeque, preservando el invariante claves(mapa)==claves(orden) (C1)

### Errores

- (ninguno)

## T10

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a95fc3a67621dad13 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 1 | a2d794d88baee31d9 | verde | APPROVED |
| 3 | 2026-12-16 | 1 | a27d5a1b491275e6e | verde | APPROVED |

### Resúmenes

- C1 · developer · T10 ficha tecnica pura (hf/sheet.rs): tipos, Fetched, SheetInputs y build_sheet con 15 tests
- C1 · reviewer · build_sheet fiel a D11 en prioridades y fuente real del respaldo, pero no deriva Restricted del base y 4 mutaciones sobreviven
- C2 · developer · T10 ciclo 2: build_sheet aplica D11/D13 desde inputs.base (Restricted/Missing), etiquetas con respaldo GGUF, gated no opcional y tests de cobertura.
- C2 · reviewer · build_sheet resuelve #305 (base Restricted y 404) y la cobertura; 13 de 14 mutaciones mueren, gate verde
- C3 · developer · T10 ciclo 3: test acceso_del_base_primero fija que el acceso del base va antes que el del GGUF
- C3 · reviewer · Ciclo 3 de T10: el test acceso_del_base_primero fija que gated sale del base y mata M10; gate verde

### Decisiones

- **formato-serializacion-snake-case** — SheetInputs lleva ficheros ya parseados (Fetched<String|ArchitectureInfo|GenerationDefaults>); enums en snake_case (C1)
- **fuente-unica-por-bloque** — con base Restricted sin respaldo, ajustes y arquitectura quedan Restricted con fuente Base; coherente con D11 (C1, C2)
- **tdd-verificado-por-mutacion** — Base Found con gated manual y GGUF false: el mutante inputs.gguf.gated daria Open y el test falla (C1, C2, C3)

### Errores

- **condicion-sin-test** — prioridad de gated del base frente al GGUF sin test (mutante sobrevive), minor; #305 cerrada (C1, C2 · #305)
- **estado-base-no-derivado** — base Restricted con ficheros Missing da settings/training Missing en vez de Restricted (CA10), base 404 no equivale a sin base #305 (C1 · #305)

## T11

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a75f961945f575af7 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 1 | a0362357349e5877d | verde | APPROVED |
| 3 | 2026-12-16 | 1 | ad48880da1ef30b7f | verde | APPROVED |
| 4 | 2026-12-16 | 1 | a0203e9f5659d450a | verde | APPROVED |

### Resúmenes

- C1 · developer · T11 model_sheet con cachés infos/sheets en HfService, respaldo GGUF solo si falta y mapeo de raw_file a Fetched
- C1 · reviewer · model_sheet cumple D11/D13 y el contrato de SheetInputs, pero la caché de fichas conserva Restricted tras cambiar el token
- C2 · developer · T11 ciclo 2: la caché de fichas no guarda fichas con Restricted y se vacía al cambiar el token (BoundedCache::clear).
- C2 · reviewer · ciclo 2 de T11; #306 resuelto (no cachear Restricted + clear en replace_token), tests de minors añadidos, gate verde
- C3 · developer · T11 ciclo 3: generación de token en HfService y vaciado de infos al cambiar el token
- C3 · reviewer · ciclo 3 de T11; protocolo de generacion de token (insert_if bajo cerrojo + AtomicU64 Relaxed) correcto frente a clear y frente al cambio de cliente; gate verde
- C4 · developer · T11 ciclo 4: comentario de Relaxed ampliado y clear sobrante quitado del test de info
- C4 · reviewer · ciclo 4 de T11; corregidos los dos minor cosméticos del ciclo 3 (comentario Relaxed con motivo del RwLock y clear sobrante en test); gate verde

### Decisiones

- **condicion-sin-test** — la carrera se prueba de forma unitaria con una generación obsoleta (cache_sheet/cache_info), no con concurrencia real (C3)
- **fuente-unica-por-bloque** — respaldo GGUF ante fichero 403 del base es coherente: pick_first da Ok/Gguf si el respaldo existe y conserva Restricted si no (C1)
- **limitacion-documentada** — Relaxed es suficiente: el RwLock del cliente ordena write(cliente) antes del fetch_add, y el cerrojo de la cache ordena fetch_add antes del clear; leer gen nueva implica ver cliente nuevo (C1, C2, C3)
- **refactor-equivalente** — insert delega en insert_if(|| true); la comprobacion de generacion se evalua dentro del cerrojo de la cache, sin cerrojos anidados (C3)
- **tdd-verificado-por-mutacion** — el test info_cargada_con_token_anterior_no_se_cachea depende solo de delete_token y falla con insert_if(|| true); cache_info conserva la condición de generación (C2, C4)

### Errores

- **cache-ficha-restringida** — ficha Restricted cacheada tras cambiar token; corregido en replace_token y model_sheet (#306). (C2 · #306)
- **cache-sin-invalidar-por-token** — la caché de fichas no se invalidaba al cambiar el token, resuelto y cerrado #306 (C1, C2 · #306)
- **comentario-incompleto** — minor: el comentario de replace_token solo justifica Relaxed por el cerrojo de la cache, no por el RwLock del cliente; infos.clear() redundante en el test info_cargada_con_token_anterior_no_se_cachea (C3)

## T12

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | ab5168bf287aab8b3 | verde | APPROVED |
| 2 | 2026-12-16 | 1 | ac02ff650897fb8f4 | verde | APPROVED |

### Resúmenes

- C1 · developer · T12 comandos hf_model_sheet y hf_open_model_page registrados, con model_page_for puro y OpenFailed
- C1 · reviewer · T12 comandos hf_model_sheet y hf_open_model_page correctos; URL siempre sobre HF_BASE_URL con RepoId ASCII estricto; gate verde
- C2 · developer · T12 ciclo 2: hf_open_model_page usa run_blocking y hf_base_url() compartido.
- C2 · reviewer · ciclo 2 de T12; opener dentro de run_blocking con fallo a OpenFailed y hf_base_url compartido; gate verde

### Decisiones

- **condicion-sin-test** — cableado del opener y rama inalcanzable de model_page_for sin test, aceptado por no ser deterministas (C2)
- **formato-serializacion-snake-case** — SourceStatus/SheetSource en snake_case; Gated en PascalCase coincide con types.ts existente (C1)
- **origen-estricto-link** — model_page_for parte de la constante HF_BASE_URL y RepoId::parse (ASCII, sin '..', un solo '/'), sin vía para URLs ajenas (C1)
- **refactor-equivalente** — hf_base_url() conserva el comportamiento de production_state (mismo Url::parse con ?) (C2)

### Errores

- **acoplamiento-library-error** — hf_open_model_page usa run_blocking de library, que obliga a envolver el error del opener en LibraryError (minor) (C2)
- **opener-en-hilo-async** — minor: open_url (ShellExecuteW en Windows) se llama en el worker async sin run_blocking, a diferencia de library_reveal (C1)

## T13

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | ac072839df5264260 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 1 | ab505d3c3f2c95d27 | verde | APPROVED |

### Resúmenes

- C1 · developer · T13 tipos espejo, API hfModelSheet/hfOpenModelPage, view-model y sheet-format de la ficha técnica en la UI
- C1 · reviewer · T13 tipos espejo correctos y gate verde; dos textos de sheet-format contradicen lo fijado en T18
- C2 · developer · T13 ciclo 2: textos de ficha alineados con el plan y formatParams nulo bajo 0,5M
- C2 · reviewer · T13 C2 aprobada; resueltos chatTemplateLabel, mensaje restringido con Ajustes y formatParams nulo bajo medio millon; gate verde

### Decisiones

- **analizador-null-ante-duda** — formatParams devuelve null si redondea a 0M (C2)
- **condicion-sin-test** — verificado que los tres hallazgos de C1 tienen test que los fija (chat_template_label, block_status_restringido, format_params_bajo_medio_millon_es_nulo) (C2)
- **formato-serializacion-snake-case** — tipos TS de TechSheet/HiddenCounts/GgufInfo verificados contra los Serialize de Rust y json_tech_sheet_para_la_ui (C1)
- **fuente-unica-por-bloque** — Mensaje de restringido remite a Ajustes y plantilla dice «Incluida en el GGUF» según T18 (C1, C2)

### Errores

- **texto-plan-ignorado** — chatTemplateLabel(true) devuelve «Incluida en el modelo» pero T18 proveedor_datos fija «Incluida en el GGUF» (C1)
- **texto-restringido-sin-ajustes** — RESTRICTED_MESSAGE no remite a Ajustes, exigido por T18 ajustes_restringidos (C1)

## T14

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a229d1728ba2b9eed | verde | APPROVED |
| 2 | 2026-12-16 | 1 | ac0e95d818ecfa76a | verde | APPROVED |

### Resúmenes

- C1 · developer · ExploreState con hidden, fitFilter y start() idempotente (T14), con tests.
- C1 · reviewer · T14 aprobada; hidden/fitFilter/start idempotente con guard de generación y 6 tests nuevos, gate verde
- C2 · developer · T14 ciclo 2, revertido el reformateo ajeno a 80 columnas; el diff solo contiene cambios de T14
- C2 · reviewer · Ciclo 2 de T14: reformateo ajeno deshecho; diff limitado a hidden/fitFilter/start y 6 tests; gate verde

### Decisiones

- **fuente-unica-por-bloque** — start() reutiliza search(); started=true tras fallo es coherente con "si ya se lanzó" y retry() recupera (C1)
- **refactor-equivalente** — El diff en ui solo cambia el import type y añade T14; sin reformateo ni cambio de comportamiento previo (C2)

### Errores

- **reformateo-ajeno** — minor: reformateo a 80 columnas de withoutRepeated, FailedOperation y tests previos sin relación con T14 (C1)

## T15

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a4adc42c721a18500 | verde | APPROVED |
| 2 | 2026-12-16 | 1 | a864958bed2900e1d | verde | APPROVED |

### Resúmenes

- C1 · developer · T15 columna de la lista de Explorar: carga inicial, chips, franja de hardware, contador de ocultos, vacíos y fila D8
- C1 · reviewer · T15 columna de la lista: carga al abrir, chips, franja de hardware, contador y por qué, vacíos D5 y tarjeta D8; gate verde y tabla de tests completa
- C2 · developer · T15 ciclo 2: contador de runtime_hardware, test sin_style con ocultos y aviso, por qué se pliega en búsqueda nueva, disclosure con hidden.
- C2 · reviewer · T15 C2 aprobado: resueltos los 4 minor del C1 (contador runtime_hardware, sin_style con ocultos y aviso, por qué se pliega en búsqueda nueva, disclosure siempre en DOM); gate verde

### Decisiones

- **condicion-sin-test** — T15.1 pide runtime_hardware una vez y ningún test cuenta las llamadas a runtime_hardware (C1)
- **fuente-unica-por-bloque** — isMultimodal y resultSubtitle (autor · parámetros) viven en view-model y los usan ModelCard y searchRowLabel (C1)
- **fuera-de-alcance-respetado** — minor 5 (Sin resultados + Cargar más) queda en la issue #307, no se reevalúa (C1, C2)
- **refactor-equivalente** — newSearch() centraliza Enter, lupa y cambio de orden sin cambiar la llamada a explore.search() (C2)

### Errores

- **estado-ui-no-reiniciado** — whyOpen no se reinicia al buscar de nuevo y explorar_sin_style_en_linea no renderiza contador ni explicación (minor) (C1)

## T16

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a6e01e4f15768d3f7 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 1 | a7d17a23530b57f8d | verde | APPROVED |

### Resúmenes

- C1 · developer · T16 cabecera con base/vía, aviso multimodal, tarjeta recomendada y desplegable de otras cuantizaciones en ModelDetail
- C1 · reviewer · T16 C1 cabecera D9, aviso multimodal D1, tarjeta D10 y desplegable con tests del plan completos y gate verde; 4 minor (codigo muerto en VariantRow, aria-controls sin destino plegado, sin_style sin tabla, singular)
- C2 · developer · T16 C2 - eliminada rama recommended de VariantRow/CSS, tabla siempre renderizada con hidden, singular N=1, tests ajustados
- C2 · reviewer · T16 ciclo 2: los 4 minor del ciclo 1 resueltos (código muerto, aria-controls con tabla siempre renderizada, singular, ficha_sin_style desplegada); gate verde

### Decisiones

- **aserto-por-identidad** — ficha_aria_controls_apunta_a_la_tabla resuelve el id de aria-controls y comprueba hidden antes y después del clic (C2)
- **fixture-ampliado** — App.test amplia info con los campos nuevos de ModelInfo porque detailTitle necesita base_model null (C1)
- **fuera-de-alcance-respetado** — VariantRow no se toca aunque ya no reciba recomendadas (C1)
- **refactor-equivalente** — VariantRow pierde la rama recommended; la tarjeta RecommendedVariant asume el botón primario y recommended siempre es completa (fit.rs filtra complete) (C1, C2)
- **tdd-verificado-por-mutacion** — los 11 tests de la tabla de T16 existen y cubren tarjeta, partes, plegado/desplegado, una variante y los dos avisos sin recomendada (C1)

### Errores

- **codigo-muerto** — minor: VariantRow conserva la rama recommended (clase, aria-label, badge, button-primary) y explore.css tr.recommended td, inalcanzables tras T16 (R7) (C1)
- **condicion-sin-test** — minor: ficha_sin_style usa una sola variante y ya no renderiza la tabla ni VariantRow, pierde cobertura de style en las filas (C1)
- **disclosure-sin-hidden** — minor: con la tabla plegada aria-controls apunta a un id inexistente; en T15 se exigio elemento siempre en el DOM con hidden (C1)
- **fixture-ampliado** — el fixture de App.test.ts carecía de campos de ModelInfo (base_model undefined rompía detailTitle); se amplió (C1)
- **texto-singular** — minor: con N=1 el boton dice Ver otras 1 cuantizaciones (C1)

## T17

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a1355f7ffa6f302ae | verde | APPROVED |
| 2 | 2026-12-16 | 1 | a666e8541684e8303 | verde | APPROVED |

### Resúmenes

- C1 · developer · T17 Tabs.svelte accesible (APG, activación automática) con 10 tests y estilos en explore.css
- C1 · reviewer · Tabs.svelte cumple D14 (roles, tabindex itinerante, flechas con vuelta, Home/End, foco, ids con $props.id) y los 10 tests de la tabla más uno extra; gate verde
- C2 · developer · Corregido aviso binding_property_non_reactive en Tabs.svelte declarando tabElements con $state.
- C2 · reviewer · Arreglo de binding_property_non_reactive en Tabs.svelte con $state({}) sobre el mapa de pestañas; test que espía console.warn; foco D14 cubierto por el test de flechas.

### Decisiones

- **fuente-unica-por-bloque** — Todos los tabpanel existen siempre en el DOM con hidden para que aria-controls resuelva (C1)
- **fuera-de-alcance-respetado** — Estilos de pestaña en explore.css, permitido explícitamente por los ficheros de T17 (C1)
- **limitacion-documentada** — Renderizar todos los tabpanel con hidden es válido según APG y no choca con T18: la carga vive en TechSheet y los tests por rol ignoran paneles ocultos (C1)
- **refactor-equivalente** — $state proxifica solo objetos planos y arrays; los HTMLElement se guardan sin proxy, así que focus() actúa sobre el nodo real y $state.raw seguiría avisando (C2)
- **tdd-verificado-por-mutacion** — El aviso es de runtime (console.warn), no de compilador; test espía console.warn, visto en rojo antes del arreglo. (C2)

### Errores

- (ninguno)

## T18

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a507e7e9998b32e08 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 1 | a4526d5838e39342b | verde | APPROVED |

### Resúmenes

- C1 · developer · TechSheet con tres pestañas, carga única de hf_model_sheet y mocks de otros tests ajustados
- C1 · reviewer · TechSheet correcta en carga, pestañas y texto plano; falla con claves duplicadas y faltan asertos de CA10
- C2 · developer · T18 ciclo 2: claves de each por indice, license_name y eos_token en ProviderSheet, tests CA10 ampliados, CSS acotado
- C2 · reviewer · T18 C2 aprobado; #308 resuelto con clave por índice y tests de repetidos, license_name y eos_token añadidos al core y la UI, gate verde

### Decisiones

- **aserto-por-identidad** — asertos de ausencia sobre container.textContent para incluir paneles ocultos (C1)
- **condicion-sin-test** — los minor del C1 (aserción de Temperatura, Sin dato en Min P/penalización/máx. salida, restringido en el mismo p) quedan cubiertos (C2)
- **fuente-unica-por-bloque** — license_name se toma de la misma fuente que license para no mezclar base y GGUF (C1, C2)
- **fuera-de-alcance-respetado** — sin botón Aplicar ajustes ni {@html}; formatSetting da 262.144 para enteros, aceptado (C1)
- **limitacion-documentada** — license_name y token de fin de T18.4 no llegan en ProviderSheet (T10); se pide registrar la desviación en el plan (C1)

### Errores

- **clave-each-duplicada** — each con texto como clave rompe con datos repetidos; corregido con indice (#308) (C1, C2 · #308)
- **condicion-sin-test** — ajustes_valores_y_fuente no comprueba «1» ni el contexto máximo con su origen (CA10) (C1)
