# 038 — Explorar: modelos de texto que caben en tu equipo y ficha técnica

- **Tipo:** feature
- **Estado:** hecho
- **Rama:** feat/038-explorar-ficha-tecnica
- **Fase del roadmap:** posterior al MVP ([docs/MVP.md](../MVP.md), funcionalidad B «Explorador de Hugging Face»). Rediseño de la variante A aprobada por el usuario (lienzo `https://claude.ai/artifact/W99DJoGKrrKs6Nij9UkVoF`, artboard «A · Lista + ficha con pestañas»).

## Objetivo

Al abrir Explorar, el usuario ve directamente los modelos de texto más descargados **que puede ejecutar en su equipo**, sin tener que buscar y sin ver modelos imposibles. Al elegir uno, la app le dice qué cuantización descargar y le enseña, en una ficha técnica, para qué se entrenó, con qué ajustes recomienda usarlo el proveedor y quién lo publica.

## Contexto

### Qué hay hoy

- **Core** (`crates/core/src/hf/`):
  - `url.rs::search_url` pide `GET /api/models?filter=gguf&sort=…&direction=-1&limit=…&expand[]=downloads,likes,gated,lastModified,pipeline_tag,gguf`. Con la consulta vacía omite `search=` (test `search_url_blank_query_omits_search`), así que «lo más descargado» ya se puede pedir sin cambios en la URL base.
  - `hint.rs::fit_hint` estima, **sin peticiones extra**, el encaje de un resultado de búsqueda con una Q4_K_M típica (606 milibytes/parámetro) + caché KV con el contexto acotado a 8192 (`memory.rs::estimation_ctx`) + 512 MiB de sobrecarga. Devuelve `None` si el listado no trae `gguf.total` o vale 0.
  - `fit.rs`: `MemoryBudget` (80 % utilizable de la mayor VRAM y de la RAM; memoria unificada en Metal), `fit()` → `Gpu | Ram | NoFit | None` y `recommended()` (la mayor completa que cabe en GPU; si no, la mayor en RAM).
  - `budget_cache.rs`: el presupuesto se detecta una vez por sesión; si falla devuelve `MemoryBudget::unknown()` sin guardarlo.
  - `service.rs`: `search`/`search_next` (una página, con `hint` por ítem), `model_detail` (2 peticiones: `model_info` + `tree`, revisión fijada al `sha`).
  - `client.rs`: único punto de red (`get_with`), token solo a destinos de confianza (`is_trusted_target`), mapeo 401/403/404/429.
- **Tauri** (`src-tauri/src/commands/hf.rs`): `hf_search` (página de 20), `hf_search_next`, `hf_model_detail`, comandos del token. Tests `json_*_para_la_ui` fijan la forma JSON que espeja `ui/src/lib/hf/types.ts`.
- **UI** (`ui/src/views/Explore.svelte`, `ui/src/lib/hf/`): dos columnas. La lista arranca vacía con «Busca modelos GGUF por nombre y pulsa Enter». `ModelCard` muestra punto de encaje, nombre, `autor · arquitectura`, descargas y likes. `ModelDetail` muestra cabecera, etiquetas, una tabla de `VariantRow` (la recomendada resaltada) y «Tu equipo». Leyenda con Gpu, Ram y NoFit.
- **Perfiles** (`crates/core/src/config/profile.rs`, `src-tauri/src/commands/profiles.rs`): un perfil por **modelo de la biblioteca** (fichero descargado), con `ctx_size`, `temperature` y `top_p` como únicos ajustes de muestreo. No existe relación entre un modelo de la biblioteca y el repositorio de HF del que salió.

### API de Hugging Face verificada (2026-12-15, peticiones anónimas)

- `GET /api/models?filter=gguf&pipeline_tag=text-generation&sort=downloads&direction=-1&limit=5&expand[]=gguf&expand[]=pipeline_tag` devuelve solo ítems con `pipeline_tag: "text-generation"`. **Dos `pipeline_tag` se combinan con Y** (la respuesta con `text-generation` e `image-text-to-text` es `[]`): no se puede pedir «A o B» en una sola consulta.
- Sin `pipeline_tag`, de los 15 GGUF más descargados **12 son `image-text-to-text`** (Qwen4, Gemma 4…: multimodales cuyo GGUF de texto funciona en llama.cpp sin el `mmproj`), 1 `text-to-speech`, 1 sin `pipeline_tag` (`unsloth/Qwen3.8-27B-GGUF`) y solo 1 `text-generation`. Por eso se incluyen los multimodales (P1, D1).
- `expand[]=gguf` en la búsqueda trae `total` (parámetros), `architecture`, `context_length`, `chat_template`, `bos_token`, `eos_token` y `totalFileSize`. `totalFileSize` es el tamaño **de un único fichero** que HF eligió para leer los metadatos (en `unsloth/Qwen3.8-27B-GGUF` coincide con la Q4_0, 16 056 478 688 B), no el de la cuantización más pequeña: no sirve como criterio de encaje.
- `GET /api/models/{repo}?expand[]=baseModels` → `{"relation":"quantized","models":[{"id":"Qwen/Qwen3.8-27B"}]}`. `cardData.base_model` puede ser texto o lista. Los `tags` incluyen `base_model:…` y `base_model:quantized:…`.
- `GET /api/models/{base}?expand[]=cardData&expand[]=safetensors&expand[]=author&expand[]=pipeline_tag&expand[]=gated&expand[]=tags&expand[]=sha` → `author`, `pipeline_tag`, `gated`, `sha`, `safetensors.total`, `cardData` (`license`, `license_name` si `license` es `other`, `datasets`, `language`, `pipeline_tag`…). `expand[]=config` **no** trae el `config.json` completo (solo `architectures`, `model_type`, tokenizer): por eso se descarga el fichero.
- `GET /{repo}/raw/{rev}/generation_config.json` (p. ej. `Qwen/Qwen3.8-27B`: `temperature 1.0`, `top_k 20`, `top_p 0.95`, `do_sample true`), `/{repo}/raw/{rev}/config.json` (en multimodales los campos del modelo de texto van dentro de `text_config`) y `/{repo}/raw/{rev}/README.md` (front matter YAML, después Markdown con títulos `## Model Overview`, `## Best Practices`…). En repositorios restringidos (`gated`) los ficheros exigen token y haber aceptado las condiciones (401/403).
- Algunos proveedores publican ajustes **distintos por modo** (Qwen3.8: razonamiento `temperature 1.0`, instrucción `0.7`) solo en la prosa del README. No se extraen (ver Fuera de alcance); la ficha enlaza a la del proveedor.

### Decisiones del plan

- **D1 — Filtro «Texto (chat)»** (P1 decidida por el usuario el 2026-12-15: se incluyen los multimodales). Un ítem es **de texto** si:
  - su `pipeline_tag` es `text-generation` o `image-text-to-text` (constante `TEXT_PIPELINE_TAGS` en `hf/listing.rs`), o
  - no tiene `pipeline_tag` y su `gguf` trae plantilla de chat (`has_chat_template`, T4). Así entran repos de chat que no declaran tarea, como `unsloth/Qwen3.8-27B-GGUF`. Sin tarea y sin plantilla, no se puede afirmar que sea un modelo de chat.
  El resto (`text-to-speech`, `feature-extraction`, `text2text-generation`…) se descarta **sin contarlo** en «N ocultos»: ese contador habla solo de lo que no cabe en el equipo (D6), y el chip ya explica el filtro. Notas:
  - `conversational` es una **etiqueta**, no un `pipeline_tag`: los modelos de chat llevan `text-generation` o `image-text-to-text` y ya quedan dentro.
  - `text2text-generation` (T5, BART, codificador-decodificador) queda fuera: `llama-server` no lo sirve como chat.
  - **Estrategia de consulta: una sola consulta sin `pipeline_tag`, filtrada en el core.** HF combina dos `pipeline_tag` con Y (verificado), así que hay dos opciones: (i) dos consultas, una por tarea, intercaladas por descargas, o (ii) una sola consulta sin `pipeline_tag` y el filtro en el core. Se elige (ii) por estas razones:
    - Un solo cursor: D5 sigue igual, «Cargar más» sigue siendo un `next`, y el orden por descargas o likes lo da HF sin mezclar nada.
    - Con (i) habría que guardar dos cursores en la UI y en el DTO y mezclar por la métrica de orden. Además, los cursores de HF avanzan sobre métricas que cambian, así que la mezcla podría repetir o saltarse ítems.
    - El coste es bajo: en los 15 GGUF más descargados, 14 pasan el filtro de tarea (12 `image-text-to-text`, 1 `text-generation` y 1 sin tarea con plantilla); solo se descarta 1 (`text-to-speech`). El tope de páginas de D5 limita el peor caso.
  - **Multimodales y `mmproj` (#60):** se descargan y se ejecutan **solo como texto**. La app sigue descartando los ficheros `mmproj*` (`files.rs::is_model_file_name`) y no lanza `llama-server` con `--mmproj`. La entrada de imágenes sigue en #60. La fila de la lista lleva la insignia «Multimodal», y el detalle avisa: «Modelo multimodal: en esta app se usa solo con texto».
  - El chip pasa a llamarse **«Texto (chat)»**: «Texto → texto» sería inexacto con los multimodales dentro. Es informativo: un `<span>` con `title` «Modelos de chat de texto, incluidos los multimodales usados solo con texto», no un botón.
- **D2 — Lista por defecto.** Al montar Explorar se lanza `explore.search()` con la consulta vacía y el orden `downloads`: una sola llamada a `hf_search`. Vaciar el buscador y pulsar Enter vuelve a esa lista. Se conserva el selector Ordenar (Descargas, Likes).
- **D3 — Criterio de «cabe en tu equipo» en la lista.** Se reutiliza el `FitHint` que ya se calcula sin peticiones extra (Q4_K_M típica, contexto ≤ 8192). D3 se aplica solo a los ítems que ya pasaron el filtro de tarea (D1). Un ítem es **visible** si `hint.fit ∈ {Gpu, Ram}`. Se oculta si `fit == NoFit` (cuenta en `no_fit`) o si no hay `hint` porque falta `gguf.total` (cuenta en `unknown_size`). Motivos:
  - Pedir el árbol de cada repo para conocer la cuantización más pequeña costaría 1 petición por resultado (20–50 por página): inviable por el límite de peticiones de HF.
  - Q4_K_M es el umbral de calidad razonable: por debajo (Q3, Q2, IQ2) la calidad cae mucho, y la ficha recomienda la mayor que cabe, así que un modelo visible tendrá casi siempre una recomendada ≥ Q4. Un modelo que solo cabría en IQ2 queda oculto; se acepta (ver Riesgos).
  - Sin datos de tamaño no se puede afirmar que el modelo se pueda ejecutar, y el usuario pidió no ver lo que no puede ejecutar. Se cuenta aparte para explicarlo (P3, decidida por el usuario el 2026-12-15: ocultarlos).
  - El criterio Q4_K_M con contexto de hasta 8192 lo confirmó el usuario el 2026-12-15.
  - **Presupuesto desconocido** (`gpu_bytes` y `ram_bytes` a `None`, detección fallida): no se filtra (`fit_filter = false`), se muestran todos y la UI avisa «No se pudo detectar la memoria del equipo: se muestran todos los modelos sin filtrar». Con solo uno de los dos conocido se filtra con lo que hay (ver D4).
- **D4 — `fit == None` con presupuesto parcial.** Si `fit_hint` devuelve `Some(hint)` con `hint.fit == None` (presupuesto parcial que no permite decidir, p. ej. VRAM conocida, RAM desconocida y el modelo no cabe en VRAM), el ítem se oculta y cuenta en `no_fit`: no se puede afirmar que quepa. Solo `MemoryBudget` totalmente desconocido desactiva el filtro (D3).
- **D5 — Paginación con filtro.** `HfService::search`/`search_next` piden páginas de 50 (`SEARCH_PAGE_SIZE` en `src-tauri`, antes 20) y siguen el cursor **dentro de la misma llamada** hasta reunir `target_visible = 20` visibles o recorrer `max_pages = 4` páginas o agotar el cursor (`SearchPolicy`, con valores por defecto y parametrizable en tests). Se devuelven todos los visibles de las páginas recorridas (no se parte una página: el cursor es por página), los contadores de ocultos de esas páginas y el `next` de la última. Los ítems repetidos dentro de la misma llamada se quitan por `id` (gana el primero). En la UI, «Cargar más» llama a `hf_search_next` y **suma** los contadores. Si una llamada devuelve 0 visibles y hay `next`, la UI dice «Ninguno de los modelos revisados cabe en tu equipo» y ofrece «Cargar más»; sin `next`, «Ningún resultado cabe en tu equipo».
- **D6 — Contador «N ocultos · por qué».** Texto `"{n} oculto"`/`"{n} ocultos"` (n = `no_fit + unknown_size` acumulados) y un botón «por qué» (`aria-expanded`, `aria-controls`) que despliega: «Se ocultan los modelos que no caben en tu equipo: se estima una cuantización Q4_K_M típica con hasta 8192 tokens de contexto y se usa el 80 % de la memoria.» y, si `unknown_size > 0`, «{m} no publican su tamaño en Hugging Face.». Con n = 0 no se muestra nada.
- **D7 — Franja de hardware.** Explorar llama una vez a `runtime_hardware` (comando existente) al montarse. Texto: con GPU con VRAM, `"{nombre} · {VRAM} GiB VRAM"`; con Metal, `"Memoria unificada"`; sin GPU, `"Sin GPU dedicada"`; y siempre `"RAM {X} GiB"` si se conoce. Si el comando falla, «No se pudo detectar el hardware». Se usan totales, no el 80 % (ese dato va en «por qué»).
- **D8 — Fila de la lista.** Punto de encaje (solo Gpu/Ram), nombre, `autor · parámetros` (p. ej. `bartowski · 8B`), descargas e insignia «Multimodal» si `pipeline_tag == "image-text-to-text"` (D1). Los likes salen de la fila visible pero siguen en el `aria-label`. La leyenda muestra solo «Cabe en GPU» y «Cabe en RAM».
- **D9 — Cabecera de la ficha.** `ModelInfo` gana `base_model: Option<String>`: `baseModels.models[0].id` si es un `RepoId` válido; si no, el primero de `cardData.base_model`; `None` si falta o coincide con el propio repo. Cabecera: autor del modelo base (o del repo GGUF si no hay base), «vía `<repo GGUF>`» solo si hay base, y como título el nombre del modelo base (o del repo). Etiquetas: parámetros, arquitectura, contexto, licencia y descargas.
- **D10 — Tarjeta «Recomendado para tu equipo».** Encima de la ficha, la variante con `recommended == true`: cuantización, tamaño (y nº de partes), encaje («Cabe en GPU»/«Cabe en RAM»), barra `<meter>` (`memoryUsage`), estimación y botón primario «Descargar» que encola exactamente sus `parts` con la `revision` del detalle. Debajo, un botón de despliegue «Ver otras N cuantizaciones» (`aria-expanded`, N = variantes − 1) que muestra la tabla actual de `VariantRow` sin la recomendada. Si no hay recomendada (presupuesto desconocido o ninguna cabe), no hay tarjeta: se muestra el aviso existente («Ninguna cuantización cabe…» o «No se pudo detectar la memoria…») y la tabla completa ya desplegada.
- **D11 — Ficha técnica: fuentes y prioridad.** Se carga **aparte** del detalle (comando `hf_model_sheet`), para que la tarjeta recomendada salga con las 2 peticiones de siempre. Fuentes:

  | Dato | 1.ª fuente | 2.ª fuente | Si falta |
  |---|---|---|---|
  | Modelo base | `ModelInfo.base_model` del repo GGUF (D9) | — | se usa el propio repo GGUF como «proveedor» |
  | Proveedor, licencia, acceso, tarea, idiomas, datasets, etiquetas, parámetros | info del modelo base (`cardData`, `author`, `gated`, `pipeline_tag`, `safetensors.total`, `tags`) | info del repo GGUF | «Sin datos del proveedor» |
  | Resumen y secciones (entrenamiento) | `README.md` del base | `README.md` del repo GGUF **solo si no hay base** | «El proveedor no publica una descripción en su ficha» |
  | Arquitectura (capas, cabezas, expertos, contexto nativo) | `config.json` del base (campo de primer nivel; si falta, dentro de `text_config`) | `config.json` del repo GGUF | se usa `gguf.architecture`; resto «Sin dato» |
  | Temperatura, top_p, top_k, min_p, repetition_penalty, máx. salida, muestreo | `generation_config.json` del base | `generation_config.json` del repo GGUF (fichero entero, sin mezclar campos) | «El proveedor no publica ajustes de generación» |
  | Contexto máximo | `gguf.context_length` del repo GGUF | `max_position_embeddings` del `config.json` | «Sin dato» |
  | Plantilla de chat | `gguf.chat_template` presente en el repo GGUF | — | «No incluida: se usará chatml al ejecutar» (el perfil ya usa `chatml` por defecto) |

  Cada bloque lleva un estado `SourceStatus`: `Ok`, `Missing` (404 o fichero sin los campos), `Restricted` (401/403: repo restringido) y la fuente usada (`base` o `gguf`), para que la UI diga de dónde sale cada cosa.
- **D12 — «Para qué se entrenó» sin LLM** (`hf/card.rs`, puro):
  - Se quita el BOM y el front matter (`---` … `---` al principio).
  - Se ignoran bloques de código (```` ``` ````/`~~~`), líneas HTML (empiezan por `<`), tablas (`|`), citas y avisos (`>`), imágenes/insignias (líneas que son solo `![…](…)` o `[![…`).
  - Limpieza en línea: `[texto](url)` → `texto`, se quitan `**`, `__`, `` ` `` y los `*`/`_` de énfasis, y los espacios repetidos.
  - **Resumen:** el primer párrafo de prosa con ≥ 40 caracteres tras limpiar, cortado a 600 caracteres en el último espacio con «…».
  - **Secciones:** títulos `#`–`####` cuyo texto en minúsculas contiene una palabra clave, por categoría y en este orden: *Descripción* (`overview`, `summary`, `description`, `highlights`, `introduction`), *Usos previstos* (`intended use`, `uses`, `use case`), *Limitaciones* (`limitation`, `bias`, `risk`), *Entrenamiento* (`training`, `dataset`). Primera coincidencia por categoría; contenido = primer párrafo o hasta 5 viñetas bajo el título (hasta el siguiente título de nivel igual o superior), cortado a 400 caracteres. Máximo 4 secciones.
  - El texto se muestra **en su idioma original** con la nota «Texto de la ficha del proveedor, en su idioma original» y siempre como texto plano (nunca `{@html}`).
  - Etiquetas mostradas: `tags` del base sin los prefijos `base_model:`, `license:`, `region:`, `deploy:`, `dataset:`, `arxiv:`, `doi:` ni las técnicas `endpoints_compatible`, `autotrain_compatible`, `text-generation-inference`, `eval-results`, `gguf`, `safetensors`, `transformers`, `imatrix`, `conversational`; como mucho 12.
- **D13 — Peticiones, tamaño y caché.**
  - `HfClient::raw_file(repo, revision, path, max_bytes) -> Result<Option<RawFile>, HfError>` con `RawFile { bytes, truncated }`: 404 → `Ok(None)`; 401/403/429/5xx → el error tipado de siempre; lee por trozos y corta en `max_bytes`. Límites: `README_MAX_BYTES = 262_144` (se trunca y se usa lo leído) y `JSON_MAX_BYTES = 65_536` (un JSON truncado se trata como `Missing`). URL `/{repo}/raw/{rev}/{path}` construida con `endpoint` (segmentos codificados, misma validación que `resolve_url`). El token se envía como en el resto de peticiones (solo a `base_url`).
  - Ficha: info del base (1) + `README.md`, `config.json` y `generation_config.json` del base en paralelo (3) = **4 peticiones** si la info del repo GGUF ya está en caché por el detalle; +1 si no lo está; +1 o +2 si hace falta la 2.ª fuente de `generation_config`/`config`. Sin base: 3 (los tres ficheros del repo GGUF).
  - `hf/cache.rs::BoundedCache<K, V>`: mapa con capacidad fija (32) y desalojo del más antiguo (FIFO), sin reloj ni TTL (vive la sesión). Dos instancias en `HfService`: `infos` (rellenada por `model_detail`, clave repo) y `sheets` (clave `(repo, revision)`). **Los errores no se cachean.**
  - Errores: si falla la info del repo GGUF o del base con `Network`, `RateLimited` o `Status`, el comando falla y la UI ofrece «Reintentar» en el panel de la ficha (la tarjeta recomendada no se ve afectada). `Unauthorized`/`Forbidden` del base → `Restricted` y se sigue con el repo GGUF; `NotFound` del base → como si no hubiera base.
- **D14 — Pestañas accesibles.** Componente genérico `ui/src/lib/Tabs.svelte` siguiendo el patrón WAI-ARIA APG «Tabs» con activación automática: `role="tablist"` con `aria-label`, `role="tab"` con `aria-selected`, `aria-controls`, `tabindex` 0 solo en la activa; `ArrowRight`/`ArrowLeft` (con vuelta), `Home`, `End`; `role="tabpanel"` con `aria-labelledby` y `tabindex="0"`. Ids con `$props.id()`. Pestañas: «Entrenamiento», «Ajustes recomendados», «Proveedor».
- **D15 — Enlaces.** Comando `hf_open_model_page(repo_id)`: valida `RepoId`, construye `https://huggingface.co/{repo}` con `url.rs::model_page_url` y lo abre con `tauri_plugin_opener::open_url` (ya es dependencia). La UI no abre URLs arbitrarias. Botones «Abrir en Hugging Face» (repo GGUF) y «Ficha del modelo base».
- **D16 — «Aplicar estos ajustes al ejecutar» queda fuera.** El lienzo lo muestra, pero los perfiles son por **fichero de la biblioteca** y hoy no se sabe de qué repo de HF salió cada fichero; además `ModelProfile` solo tiene `temperature` y `top_p` (faltan `top_k`, `min_p`, `repeat_penalty` en el perfil, en `server/args.rs` y en el formulario). Hacerlo bien exige: guardar el repo de origen en la biblioteca al terminar la descarga, ampliar el perfil y sus argumentos, y aplicar los ajustes al crear el perfil. Es un plan propio. En este plan **no se pinta el botón** (un botón que no hace nada confunde). P2, decidida por el usuario el 2026-12-15: va en un plan aparte.

## Criterios de aceptación

- **CA1** — Dado Explorar, cuando se busca (con o sin texto, en cualquier orden):
  - la petición a `/api/models` lleva `filter=gguf` y **no** lleva `pipeline_tag`;
  - el resultado solo contiene ítems `text-generation`, `image-text-to-text` o sin tarea pero con plantilla de chat. Un ítem `text-to-speech` y uno sin tarea ni plantilla no aparecen y no suman en los ocultos;
  - la UI muestra el chip «Texto (chat)» como texto, sin rol de botón, y la insignia «Multimodal» en los ítems `image-text-to-text`.
- **CA2** — Dado que se abre Explorar, cuando se monta la vista, entonces se llama exactamente una vez a `hf_search` con `query: ""` y `sort: "downloads"`, la lista se rellena sin pulsar nada y el texto «Busca modelos GGUF por nombre y pulsa Enter» ya no existe.
- **CA3** — Dado un presupuesto conocido y una página con modelos Gpu, Ram, NoFit, `fit == None` y sin `gguf.total`, cuando se busca, entonces solo aparecen los Gpu y Ram, el contador dice «3 ocultos» (o el número que toque) y «por qué» despliega la explicación de D6; la leyenda no incluye «No cabe».
- **CA4** — Dado `SearchPolicy { target_visible: 2, max_pages: 3 }` y un servidor local cuyo cursor encadena páginas, cuando la primera página tiene 0 visibles y la segunda 3, entonces una sola llamada a `search` hace 2 peticiones, devuelve los 3 visibles, suma los ocultos de las dos páginas y el `next` de la segunda; con 3 páginas sin visibles, hace 3 peticiones y devuelve 0 visibles con `next`.
- **CA5** — Dado `MemoryBudget::unknown()`, cuando se busca, entonces `fit_filter == false`, se devuelven todos los ítems de la página, los contadores son 0 y la UI muestra «No se pudo detectar la memoria del equipo: se muestran todos los modelos sin filtrar» sin el chip «Caben en tu equipo».
- **CA6** — Dado un detalle con una variante recomendada de 4 variantes, cuando se abre, entonces arriba aparece «Recomendado para tu equipo» con su cuantización, tamaño, encaje, `<meter>` y «Descargar»; pulsar «Descargar» encola `{repo_id, revision, parts}` de esa variante; el botón «Ver otras 3 cuantizaciones» está con `aria-expanded="false"` y al pulsarlo muestra 3 filas.
- **CA7** — Dado un detalle sin variante recomendada, cuando se abre, entonces no hay tarjeta, se ve el aviso correspondiente y la tabla con todas las variantes ya visible.
- **CA8** — Dada la ficha técnica, cuando se navega con el teclado, entonces hay un `tablist` con 3 `tab`, solo la activa tiene `tabindex="0"`, `ArrowRight` desde la última vuelve a la primera, `Home`/`End` van a la primera/última, y el `tabpanel` visible está enlazado por `aria-labelledby`.
- **CA9** — Dado un README con front matter, insignias, un primer párrafo largo y secciones «Model Overview», «Intended Uses», «Limitations», cuando se pide la ficha, entonces «Entrenamiento» muestra el resumen (≤ 600 caracteres, sin Markdown), las secciones en el orden de D12 y los datos de tarea, arquitectura, parámetros, capas, contexto, idiomas y datasets; si el README no existe, muestra «El proveedor no publica una descripción en su ficha».
- **CA10** — Dado un base con `generation_config.json` (`temperature 1.0`, `top_p 0.95`, `top_k 20`), cuando se abre «Ajustes recomendados», entonces se ven esos valores con formato `es-ES` («1», «0,95», «20»), «Fuente: generation_config.json de Qwen/Qwen3.8-27B», el contexto máximo de los metadatos GGUF, y «Sin dato del proveedor» en min_p, repetition_penalty y máx. salida; si el base responde 403, se usa el `generation_config.json` del repo GGUF o, si tampoco hay, el texto de `Restricted` de D11.
- **CA11** — Dada la pestaña «Proveedor», cuando se pulsa «Abrir en Hugging Face», entonces se invoca `hf_open_model_page` con el id del repo GGUF; `model_page_url` solo produce URLs `https://huggingface.co/{owner}/{name}` y un id no válido no abre nada (`InvalidRepoId`).
- **CA12** — Dado un servidor local, cuando se piden detalle y ficha del mismo repo con base, entonces la ficha hace 4 peticiones; pedirla otra vez hace 0; si una petición de la ficha devuelve 500, el comando falla y la siguiente llamada vuelve a pedir (no se cacheó).
- **CA13** — Dado un README con `<script>` y enlaces, cuando se muestra la ficha, entonces el DOM no contiene ningún elemento `script` ni `a` salido del README (texto plano).
- **CA14** — `node scripts/quality-gate.mjs` en verde y ningún `style=` en los componentes nuevos (CSP estricta).

## Tareas

### T1 — URLs nuevas y búsqueda sin `pipeline_tag`
- **Ficheros/módulos:** `crates/core/src/hf/url.rs`, `crates/core/src/hf/client.rs` (solo tests), `crates/core/src/hf/mod.rs`
- **Depende de:** —
- **Cubre:** CA1 (URL), CA11 (parte core)
- **Subtareas:**
  - [x] T1.1 `search_url` **no** añade `pipeline_tag`, porque el filtro de tarea va en el core (D1). Se fija con tests para que nadie lo añada después: con él desaparecerían los multimodales.
  - [x] T1.2 `model_page_url(base: &Url, repo: &RepoId) -> Url` (`{base}/{owner}/{name}`, sin query).
  - [x] T1.3 `raw_url(base, repo, revision, path) -> Option<Url>` (`/{repo}/raw/{rev}/{path}`), con la misma validación de revisión y segmentos que `resolve_url` (reutiliza `is_plain_segment`).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `search_url_sin_pipeline_tag` | `params("qwen", Downloads, 20)` | contiene `filter=gguf` y `expand[]=pipeline_tag`; no contiene `pipeline_tag=` |
  | `search_url_vacia_sin_pipeline_tag` | consulta `"  "` | sin `search=` ni `pipeline_tag=`; con `filter=gguf` |
  | `search_sends_expected_query` (existente) | servidor local | sigue en verde; además, la petición recibida no tiene el parámetro `pipeline_tag` |
  | `model_page_url_hf` | base `https://huggingface.co`, repo `Qwen/Qwen3.8-27B` | `https://huggingface.co/Qwen/Qwen3.8-27B`, `query() == None` |
  | `model_page_url_conserva_puerto` | base `http://127.0.0.1:8080/` | empieza por `http://127.0.0.1:8080/a/b` |
  | `raw_url_readme` | repo `a/b`, `main`, `README.md` | ruta `/a/b/raw/main/README.md` |
  | `raw_url_con_commit` | revisión de 40 hex | ruta `/a/b/raw/{sha}/config.json` |
  | `raw_url_rechaza_revision_invalida` | `"../x"` | `None` |
  | `raw_url_rechaza_segmentos` | `"a/../x.json"`, `"a//x"`, `"x\n"` | `None` en los tres |

### T2 — Visibilidad de los resultados: tarea y equipo
- **Ficheros/módulos:** `crates/core/src/hf/listing.rs` (nuevo), `crates/core/src/hf/mod.rs`
- **Depende de:** T4 (`GgufInfo.has_chat_template`)
- **Cubre:** CA1 (filtro de tarea), CA3, CA5 (lógica)
- **Subtareas:**
  - [x] T2.1 `HiddenCounts { no_fit: u32, unknown_size: u32 }` (`Serialize`, `Default`, `add(&mut self, other)` con suma saturada).
  - [x] T2.2 `fit_filter_active(budget: &MemoryBudget) -> bool` (falso solo si `gpu_bytes` y `ram_bytes` son `None`).
  - [x] T2.3 `TEXT_PIPELINE_TAGS = ["text-generation", "image-text-to-text"]` e `is_text_model(model: &ModelSummary) -> bool` según D1. La comparación es exacta, en minúsculas como las publica HF.
  - [x] T2.4 `enum Visibility { Visible, NotText, HiddenNoFit, HiddenUnknownSize }` y `visibility(model, hint: Option<&FitHint>, filter: bool) -> Visibility`. Primero se mira la tarea (D1) y después el encaje (D3/D4). `NotText` se descarta también con el filtro de encaje desactivado. En los tests de encaje de la tabla (`visible_*`, `oculto_*`, `sin_filtro_*`, `particion_*`), el ítem es `text-generation` salvo que se diga otra cosa.
  - [x] T2.5 `partition_visible(items: Vec<SearchItem>, filter: bool) -> (Vec<SearchItem>, HiddenCounts)`, conservando el orden. Los `NotText` no suman en `HiddenCounts`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `texto_generacion_es_texto` | `pipeline_tag "text-generation"` | `true` |
  | `multimodal_es_texto` | `"image-text-to-text"` | `true` |
  | `tts_no_es_texto` | `"text-to-speech"` | `false` |
  | `text2text_no_es_texto` | `"text2text-generation"` | `false` |
  | `sin_tarea_con_plantilla_es_texto` | `pipeline_tag None`, `gguf.has_chat_template true` | `true` |
  | `sin_tarea_sin_plantilla_no_es_texto` | `pipeline_tag None`, `has_chat_template false` | `false` |
  | `sin_tarea_sin_gguf_no_es_texto` | `pipeline_tag None`, `gguf None` | `false` |
  | `tarea_en_mayusculas_no_es_texto` | `"Text-Generation"` | `false` |
  | `no_texto_aunque_quepa` | `"text-to-speech"`, hint `Gpu` | `NotText` |
  | `no_texto_sin_filtro_de_encaje` | `"feature-extraction"`, filtro inactivo | `NotText` |
  | `particion_no_cuenta_no_texto` | ítems TTS (Gpu), multimodal (Gpu) y texto (NoFit) | visibles `[multimodal]`; `no_fit 1`, `unknown_size 0` |
  | `filtro_activo_con_gpu_y_ram` | presupuesto RTX 4070 + 32 GiB | `true` |
  | `filtro_activo_solo_ram` | `gpu None`, `ram Some` | `true` |
  | `filtro_inactivo_presupuesto_desconocido` | `MemoryBudget::unknown()` | `false` |
  | `visible_gpu` | hint `fit Some(Gpu)`, filtro activo | `Visible` |
  | `visible_ram` | hint `fit Some(Ram)` | `Visible` |
  | `oculto_no_cabe` | hint `fit Some(NoFit)` | `HiddenNoFit` |
  | `oculto_fit_indeterminado` | hint `fit None`, filtro activo | `HiddenNoFit` |
  | `oculto_sin_tamano` | `hint None`, filtro activo | `HiddenUnknownSize` |
  | `sin_filtro_todo_visible` | `hint None` y `NoFit`, filtro inactivo | `Visible` los dos |
  | `particion_conserva_orden_y_cuenta` | 5 ítems: Gpu, NoFit, sin hint, Ram, `fit None` | visibles `[Gpu, Ram]` en ese orden; `no_fit 2`, `unknown_size 1` |
  | `particion_vacia` | `[]` | `([], {0, 0})` |
  | `hidden_counts_suma_saturada` | `{u32::MAX, 1}.add({1, 2})` | `{u32::MAX, 3}` |

### T3 — Búsqueda que recorre páginas hasta llenar la lista
- **Ficheros/módulos:** `crates/core/src/hf/service.rs`, `src-tauri/src/commands/hf.rs`
- **Depende de:** T1, T2 (y, a través de T2, T4)
- **Cubre:** CA1, CA3, CA4, CA5
- **Subtareas:**
  - [x] T3.1 `SearchPolicy { target_visible: usize, max_pages: usize }` con `Default` = `{20, 4}`; `HfService::with_search_policy` (solo para tests y composición).
  - [x] T3.2 `SearchResults` gana `hidden: HiddenCounts` y `fit_filter: bool`. `search` y `search_next` recorren el cursor según D5, deduplican por `id` dentro de la llamada y acumulan los ocultos.
  - [x] T3.3 `SEARCH_PAGE_SIZE = 50`; `SearchPageDto` gana `hidden` y `fit_filter`; actualizar `json_search_page_para_la_ui`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `search_oculta_lo_que_no_cabe` | `search_page.json` (8B, 1B, 70B), presupuesto RTX 4070 | 2 ítems (8B, 1B), `hidden {no_fit 1, unknown_size 0}`, `fit_filter true`, 1 petición |
  | `search_sin_presupuesto_no_filtra` | misma página, `MemoryBudget::unknown()` | 3 ítems, `hidden {0,0}`, `fit_filter false` |
  | `search_cuenta_sin_tamano` | página con un ítem `text-generation` con `gguf` sin `total` | 0 ítems, `unknown_size 1` |
  | `search_incluye_multimodal` | página con un 8B `image-text-to-text` y presupuesto RTX 4070 | 1 ítem, el multimodal |
  | `search_descarta_no_texto_sin_contar` | página con un 1B `text-to-speech` y un 1B sin tarea ni plantilla | 0 ítems, `hidden {0, 0}` |
  | `search_sin_tarea_con_plantilla` | 1B sin `pipeline_tag` con `gguf.chat_template` | 1 ítem |
  | `search_no_texto_no_cuenta_para_objetivo` | política `{2, 3}`; página 1 con 3 TTS que caben y `Link`; página 2 con 8B y 1B de texto | 2 peticiones; visibles 8B y 1B |
  | `search_sigue_cursor_hasta_objetivo` | política `{2, 3}`; página 1 solo 70B con `Link` a cursor `p2`; página 2 con 8B, 1B, 8B' | 2 peticiones; 3 visibles; `no_fit 1`; `next` = el de la página 2 |
  | `search_para_en_max_pages` | política `{2, 3}`; 3 páginas solo 70B encadenadas y una 4.ª | exactamente 3 peticiones; 0 visibles; `no_fit 3`; `next` apunta a la 4.ª |
  | `search_para_sin_cursor` | política `{20, 4}`; 1 página sin `Link` | 1 petición; `next None` |
  | `search_deduplica_en_la_llamada` | página 1 y 2 repiten el id del 8B | el 8B aparece una vez, en la posición de la página 1 |
  | `search_next_tambien_filtra` | `search_next` con cursor y página mixta | mismos visibles y contadores que `search` |
  | `search_cursor_ajeno_se_rechaza` | `Link` de la página 1 a otro host | 1 petición; `next None` (lo descarta `parse_next_link`) |
  | `json_search_page_para_la_ui` (actualizado) | DTO con `hidden {1,2}` y `fit_filter true` | JSON literal con `"hidden":{"no_fit":1,"unknown_size":2},"fit_filter":true` |

### T4 — Modelo base, plantilla y datos de la ficha en `ModelInfo`
- **Ficheros/módulos:** `crates/core/src/hf/model.rs`, `crates/core/src/hf/url.rs` (`MODEL_INFO_EXPANDS`), `crates/core/fixtures/hf/model_info_gguf.json`, `crates/core/fixtures/hf/model_info_base.json` (nuevo), `src-tauri/src/commands/hf.rs` (test JSON)
- **Depende de:** —
- **Cubre:** CA6 (cabecera), CA9, CA11 (datos)
- **Subtareas:**
  - [x] T4.1 `MODEL_INFO_EXPANDS` añade `baseModels`, `author`, `pipeline_tag`, `tags`, `safetensors`.
  - [x] T4.2 `GgufInfo` se deserializa desde un `RawGgufInfo` y gana `has_chat_template: bool` y `eos_token: Option<String>`; **nunca** serializa el texto de la plantilla.
  - [x] T4.3 `ModelInfo` gana `author: Option<String>`, `base_model: Option<String>` (D9), `pipeline_tag`, `license_name`, `datasets: Vec<String>`, `languages: Vec<String>`, `tags: Vec<String>`, `params_total: Option<u64>` (`safetensors.total`). `cardData.base_model`, `datasets` y `language` aceptan texto o lista.
  - [x] T4.4 Fixtures: `model_info_gguf.json` añade `baseModels`, `author`, `tags` y `gguf.chat_template` (corto); `model_info_base.json` con la forma verificada de `Qwen/Qwen3.8-27B` (valores ficticios pero con la misma estructura).
  - [x] T4.5 Actualizar `json_model_detail_para_la_ui` y `json_search_page_para_la_ui` con los campos nuevos.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `base_model_desde_base_models` | `model_info_gguf.json` | `base_model == Some("Qwen/Qwen3.8-27B")` |
  | `base_model_desde_card_data_texto` | sin `baseModels`, `cardData.base_model: "a/b"` | `Some("a/b")` |
  | `base_model_desde_card_data_lista` | `cardData.base_model: ["a/b","c/d"]` | `Some("a/b")` |
  | `base_model_invalido_se_descarta` | `baseModels.models[0].id: "../x"`, sin `cardData.base_model` | `None` |
  | `base_model_igual_al_repo_es_none` | `id "a/b"`, `baseModels` → `a/b` | `None` |
  | `base_model_ausente` | `model_info_no_gguf.json` | `None` |
  | `gguf_con_plantilla` | `gguf.chat_template: "{{x}}"` | `has_chat_template true`; el JSON serializado no contiene `{{x}}` |
  | `gguf_sin_plantilla` | sin `chat_template` | `false` |
  | `gguf_plantilla_vacia` | `chat_template: ""` | `false` |
  | `info_base_campos_de_card` | `model_info_base.json` | `author Some("Qwen")`, `pipeline_tag`, `params_total Some(27781427952)`, `license Some("apache-2.0")` |
  | `card_data_listas_o_texto` | `datasets: "x"`, `language: ["en","es"]` | `datasets ["x"]`, `languages ["en","es"]` |
  | `licencia_other_con_nombre` | `license: "other"`, `license_name: "qwen-research"` | `license_name Some("qwen-research")` |
  | `model_info_url_expands_ficha` | `model_info_url` | contiene `expand[]=baseModels`, `expand[]=author`, `expand[]=safetensors` |
  | `parse_ignores_unknown_fields` (existente) | — | sigue en verde |
  | `json_model_detail_para_la_ui` (actualizado) | detalle con los campos nuevos | JSON literal acordado |

### T5 — Ficha del modelo (README): resumen
- **Ficheros/módulos:** `crates/core/src/hf/card.rs` (nuevo), `crates/core/fixtures/hf/readme_base.md` (nuevo, inventado)
- **Depende de:** —
- **Cubre:** CA9, CA13 (core)
- **Subtareas:**
  - [x] T5.1 `strip_front_matter(&str) -> &str` (BOM opcional; sin cierre → texto entero).
  - [x] T5.2 `clean_inline(&str) -> String` (enlaces, énfasis, código en línea, espacios).
  - [x] T5.3 Recorrido por bloques que ignora código, HTML, tablas, citas e insignias (D12).
  - [x] T5.4 `card_summary(markdown) -> Option<String>` (≥ 40 caracteres, corte a 600 en espacio con «…», sin partir caracteres multibyte).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `quita_front_matter` | `"---\nlicense: mit\n---\n# T\n\nTexto…"` | el resto empieza por `# T` |
  | `front_matter_con_bom` | `"\u{feff}---\na: b\n---\nX"` | `"X"` |
  | `front_matter_sin_cierre` | `"---\na: b\nTexto"` | texto entero |
  | `limpia_enlaces_y_enfasis` | `"**Qwen** is [a model](https://x) with `code`"` | `"Qwen is a model with code"` |
  | `resumen_primer_parrafo` | fixture `readme_base.md` | el primer párrafo de prosa, sin título ni insignias |
  | `resumen_salta_parrafo_corto` | `"Hi.\n\nUn párrafo con más de cuarenta caracteres de texto real."` | el segundo |
  | `resumen_ignora_codigo` | párrafo dentro de ```` ``` ```` antes del primero válido | no lo toma |
  | `resumen_ignora_html_tablas_citas` | `<p align=…>`, `| a | b |`, `> [!Note]` | ninguno se usa |
  | `resumen_corta_a_600` | párrafo de 1000 caracteres con espacios | longitud ≤ 601 caracteres, termina en «…», no corta una palabra |
  | `resumen_corte_multibyte` | 700 `ñ` sin espacios | no hace pánico; ≤ 601 caracteres |
  | `resumen_vacio` | `""` y solo front matter | `None` |
  | `resumen_script_es_texto` | `"<script>alert(1)</script>\n\nTexto largo de más de cuarenta caracteres aquí."` | devuelve el segundo párrafo; no contiene `<script>` |

### T6 — Ficha del modelo (README): secciones
- **Ficheros/módulos:** `crates/core/src/hf/card.rs`
- **Depende de:** T5
- **Cubre:** CA9
- **Subtareas:**
  - [x] T6.1 `enum CardSectionKind { Description, IntendedUse, Limitations, Training }` y `CardSection { kind, text }` (`Serialize`).
  - [x] T6.2 `card_sections(markdown) -> Vec<CardSection>` según D12 (palabras clave, primera coincidencia por categoría, párrafo o ≤ 5 viñetas, 400 caracteres, orden fijo).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `secciones_del_fixture` | `readme_base.md` (Model Overview, Intended Uses, Limitations) | 3 secciones en orden Description, IntendedUse, Limitations |
  | `seccion_toma_vinetas` | `## Limitations\n- a\n- b\n* c` | texto con `a`, `b`, `c` separados por `; ` o salto, sin marcadores |
  | `seccion_max_cinco_vinetas` | 7 viñetas | 5 |
  | `seccion_hasta_siguiente_titulo` | `## Uses\nX\n## Other\nY` | texto `X` |
  | `subtitulo_no_corta` | `## Training\n### Data\nTexto` | toma `Texto` |
  | `primera_coincidencia_por_categoria` | `## Overview` y luego `## Model Summary` | una sola Description, la de Overview |
  | `titulos_insensibles_a_mayusculas` | `## INTENDED USE` | IntendedUse |
  | `seccion_corta_a_400` | párrafo de 900 caracteres | ≤ 401 con «…» |
  | `seccion_vacia_se_omite` | `## Limitations\n\n## Otro` | sin Limitations |
  | `sin_secciones` | README sin títulos clave | `[]` |
  | `titulo_dentro_de_codigo_no_cuenta` | `## Training` dentro de ```` ``` ```` | `[]` |

### T7 — Ajustes y arquitectura del proveedor (JSON)
- **Ficheros/módulos:** `crates/core/src/hf/provider_config.rs` (nuevo), `crates/core/fixtures/hf/generation_config.json`, `crates/core/fixtures/hf/config_multimodal.json` (nuevos)
- **Depende de:** —
- **Cubre:** CA9, CA10
- **Subtareas:**
  - [x] T7.1 `GenerationDefaults { temperature, top_p, top_k, min_p, repetition_penalty, max_new_tokens, do_sample }`, todo `Option`, y `parse_generation_config(&[u8]) -> Option<GenerationDefaults>` (`None` si no es un objeto JSON o no trae ningún campo). Validación por campo: número finito; `temperature` 0–10, `top_p`/`min_p` 0–1, `top_k` entero ≥ 0, `repetition_penalty` > 0 y ≤ 10, `max_new_tokens` entero > 0; un campo fuera de rango o de otro tipo se ignora (no invalida los demás).
  - [x] T7.2 `ArchitectureInfo { architectures, model_type, num_hidden_layers, hidden_size, num_attention_heads, num_key_value_heads, num_experts, max_position_embeddings, vocab_size }` y `parse_model_config(&[u8]) -> Option<ArchitectureInfo>`: cada campo se busca arriba y, si falta, en `text_config`; `num_experts` toma el primero de `num_local_experts`, `num_experts`, `n_routed_experts`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `generation_config_qwen` | fixture (`temperature 1.0`, `top_p 0.95`, `top_k 20`, `do_sample true`) | esos valores; el resto `None` |
  | `generation_config_completo` | con `min_p 0.05`, `repetition_penalty 1.05`, `max_new_tokens 32768` | los 7 campos |
  | `generation_config_campo_fuera_de_rango` | `top_p 1.5`, `temperature 0.7` | `top_p None`, `temperature Some(0.7)` |
  | `generation_config_tipo_erroneo` | `top_k "20"` | `top_k None` |
  | `generation_config_top_k_negativo` | `top_k -1` | `None` |
  | `generation_config_sin_campos` | `{"bos_token_id": 1}` | `None` |
  | `generation_config_no_objeto` | `[1,2]`, `"x"`, bytes no UTF-8 | `None` |
  | `config_multimodal_text_config` | fixture con `text_config.num_hidden_layers 64` y `architectures` arriba | `num_hidden_layers Some(64)`, `architectures` de arriba |
  | `config_primer_nivel_gana` | `num_hidden_layers` arriba y en `text_config` | el de arriba |
  | `config_expertos` | `num_local_experts 8` | `num_experts Some(8)` |
  | `config_no_objeto` | `null` | `None` |

### T8 — Ficheros `raw` con límite de tamaño
- **Ficheros/módulos:** `crates/core/src/hf/client.rs`
- **Depende de:** T1
- **Cubre:** CA10, CA12 (red)
- **Subtareas:**
  - [x] T8.1 `RawFile { bytes: Vec<u8>, truncated: bool }` y `HfClient::raw_file(repo, revision, path, max_bytes) -> Result<Option<RawFile>, HfError>` (D13), por `get_with` (mismo control de origen y token). Si `raw_url` devuelve `None` (revisión o ruta no válidas) → `Ok(None)` sin petición: la ruta la fija el core, nunca el usuario.
  - [x] T8.2 Lectura por trozos (`Response::chunk`) que para en `max_bytes`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `raw_file_ok` | servidor local `/a/b/raw/main/README.md` → `"hola"` | `Some(RawFile { bytes: b"hola", truncated: false })` |
  | `raw_file_404_es_none` | 404 | `Ok(None)` |
  | `raw_file_401` | 401 | `Err(Unauthorized)` |
  | `raw_file_403` | 403 | `Err(Forbidden)` |
  | `raw_file_429` | 429 con `Retry-After: 5` | `Err(RateLimited { Some(5) })` |
  | `raw_file_trunca` | cuerpo de 1000 bytes, límite 100 | 100 bytes, `truncated true` |
  | `raw_file_limite_exacto` | cuerpo de 100, límite 100 | 100 bytes, `truncated false` |
  | `raw_file_envia_token` | cliente con token | cabecera `Authorization: Bearer …` |
  | `raw_file_ruta_invalida_sin_peticion` | path `"../x"` | `Ok(None)`, 0 peticiones |
  | `raw_file_red_caida` | `closed_port_base()` | `Err(Network)` |

### T9 — Caché acotada
- **Ficheros/módulos:** `crates/core/src/hf/cache.rs` (nuevo)
- **Depende de:** —
- **Cubre:** CA12
- **Subtareas:**
  - [x] T9.1 `BoundedCache<K: Eq + Hash + Clone, V: Clone>` con `new(capacity)`, `get(&K) -> Option<V>` e `insert(K, V)`; FIFO por orden de inserción; reinsertar una clave existente la actualiza sin duplicarla ni cambiar su turno. Interior con `std::sync::Mutex` (`unwrap_or_else(PoisonError::into_inner)`, como el resto de `hf`).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `cache_guarda_y_lee` | `insert(a,1)` | `get(a) == Some(1)` |
  | `cache_ausente` | vacía | `get(a) == None` |
  | `cache_desaloja_el_mas_antiguo` | capacidad 2: a, b, c | `a` fuera; `b`, `c` dentro |
  | `cache_reinsertar_actualiza` | capacidad 2: a=1, b, a=2, c | `a` fuera (era la más antigua), `get(c)` presente; antes de `c`, `get(a) == Some(2)` |
  | `cache_capacidad_cero` | capacidad 0 | `insert` no guarda; `get` siempre `None`, sin pánico |

### T10 — Montaje de la ficha técnica (puro)
- **Ficheros/módulos:** `crates/core/src/hf/sheet.rs` (nuevo), `crates/core/src/hf/mod.rs`
- **Depende de:** T4, T5, T6, T7
- **Cubre:** CA9, CA10, CA11
- **Subtareas:**
  - [x] T10.1 Tipos serializables: `SourceStatus { Ok, Missing, Restricted }`, `SheetSource { Base, Gguf }`, `TrainingSheet`, `SettingsSheet`, `ProviderSheet`, `TechSheet` (D11).
  - [x] T10.2 `enum Fetched<T> { Found(T), Missing, Restricted }` y `SheetInputs { gguf: ModelInfo, base: Option<Fetched<ModelInfo>>, readme, config, generation, gguf_config, gguf_generation }` (los de `gguf_*` solo se rellenan si hacen falta).
  - [x] T10.3 `build_sheet(inputs) -> TechSheet` con las prioridades de D11 y el filtro de etiquetas de D12.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `ficha_completa_con_base` | info GGUF + base `Found` + README, config y generation `Found` | proveedor `Qwen`, cuantizador `unsloth`, ajustes de `Base`, resumen y secciones presentes, todos `Ok` |
  | `ficha_sin_base_usa_gguf` | `base None`, ficheros del repo GGUF | `base_repo None`, proveedor = autor del repo GGUF, fuente `Gguf` |
  | `ficha_base_restringido` | `base Restricted`, `gguf_generation Found` | `provider.status Restricted`; ajustes de `Gguf` |
  | `ficha_ajustes_restringidos_sin_respaldo` | `generation Restricted`, `gguf_generation Missing` | `settings.status Restricted`, valores `None` |
  | `ficha_ajustes_ausentes` | `generation Missing`, `gguf_generation Missing` | `settings.status Missing` |
  | `ficha_no_mezcla_ficheros` | base con solo `temperature`; GGUF con `top_p` | `temperature` del base, `top_p None`, fuente `Base` |
  | `contexto_de_gguf_primero` | `gguf.context_length 262144`, config `max_position_embeddings 32768` | `262144`, fuente metadatos GGUF |
  | `contexto_de_config_si_falta_gguf` | `gguf.context_length None` | `32768`, fuente config |
  | `arquitectura_respaldo_gguf` | config `Missing` | `architectures` vacío, `gguf_architecture Some("qwen35")` |
  | `plantilla_incluida` | `has_chat_template true` | `chat_template_included true` |
  | `licencia_del_base_primero` | base `apache-2.0`, GGUF `mit` | `apache-2.0` |
  | `licencia_respaldo_gguf` | base sin licencia | la del GGUF |
  | `etiquetas_filtradas` | `["base_model:x","license:mit","code","region:us","math","gguf"]` | `["code","math"]` |
  | `etiquetas_max_12` | 20 etiquetas válidas | 12, en el orden original |
  | `readme_ausente` | `readme Missing` | `summary None`, `sections []`, `training.status Missing` |

### T11 — Servicio de la ficha con caché
- **Ficheros/módulos:** `crates/core/src/hf/service.rs`
- **Depende de:** T8, T9, T10
- **Cubre:** CA10, CA12
- **Subtareas:**
  - [x] T11.1 `HfService` gana `infos: BoundedCache<String, ModelInfo>` y `sheets: BoundedCache<(String, String), TechSheet>` (capacidad 32). `model_detail` guarda la info en `infos`.
  - [x] T11.2 `model_sheet(repo: &str) -> Result<TechSheet, HfError>`: info GGUF (caché o red) → `pinned_revision` → si hay caché de ficha, la devuelve; si hay base, su info (401/403 → `Restricted`, 404 → sin base) y sus tres ficheros en paralelo (`tokio::join!`) con su `sha` fijado; respaldo del repo GGUF solo para `generation_config.json`/`config.json` que falten; `build_sheet`; guarda en caché solo si todo fue bien (D13).
  - [x] T11.3 Mapeo de `raw_file`: `Ok(Some)` → `Found` (JSON truncado → `Missing`), `Ok(None)` → `Missing`, `Unauthorized`/`Forbidden` → `Restricted`, resto → error del comando.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `ficha_tras_detalle_hace_cuatro_peticiones` | servidor local con detalle, info base y 3 ficheros; `model_detail` y después `model_sheet` | la ficha añade exactamente 4 peticiones (info base, README, config, generation) |
  | `ficha_en_frio_hace_cinco` | solo `model_sheet` | 5 peticiones |
  | `ficha_cacheada_no_pide` | `model_sheet` dos veces | la 2.ª no añade peticiones y devuelve la misma ficha |
  | `ficha_error_no_se_cachea` | `config.json` → 500 la 1.ª vez, 200 la 2.ª | 1.ª `Err(Status(500))`; 2.ª `Ok` y vuelve a pedir |
  | `ficha_base_restringido_usa_gguf` | info base 403; `generation_config.json` del repo GGUF presente | `Ok`, `provider.status Restricted`, ajustes de `Gguf` |
  | `ficha_base_404_como_sin_base` | info base 404 | `Ok`, ficheros pedidos al repo GGUF |
  | `ficha_sin_base_tres_peticiones` | `model_info_no_gguf`-like sin base, tras detalle | 3 peticiones al repo GGUF |
  | `ficha_respaldo_solo_si_falta` | base con `generation_config.json` | ninguna petición a `/raw/` del repo GGUF |
  | `ficha_usa_sha_del_base` | info base con `sha` válido | las 3 rutas usan `/raw/{sha}/` |
  | `ficha_red_caida` | `closed_port_base()` | `Err(Network)` |
  | `ficha_repo_invalido_sin_peticiones` | `"bad id"` | `Err(InvalidRepoId)`, 0 peticiones |
  | `ficha_rate_limit` | info base 429 | `Err(RateLimited { .. })` |

### T12 — Comandos Tauri de la ficha y del enlace
- **Ficheros/módulos:** `src-tauri/src/commands/hf.rs`, `src-tauri/src/lib.rs`
- **Depende de:** T1, T11
- **Cubre:** CA11, CA12
- **Subtareas:**
  - [x] T12.1 `hf_model_sheet(repo_id) -> Result<TechSheet, ErrorPayload>`.
  - [x] T12.2 `hf_open_model_page(repo_id)`: función pura `model_page_for(repo_id) -> Result<Url, HfError>` (testeable) + llamada a `tauri_plugin_opener::open_url`; un fallo del opener → `ErrorPayload` con código `OpenFailed` y mensaje «No se pudo abrir el navegador».
  - [x] T12.3 Registrar ambos en `lib.rs`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `json_tech_sheet_para_la_ui` | `TechSheet` completo de ejemplo | JSON literal acordado (forma que espeja `types.ts`) |
  | `json_source_status` | `[Ok, Missing, Restricted]` | `["Ok","Missing","Restricted"]` |
  | `model_page_for_valido` | `"Qwen/Qwen3.8-27B"` | `https://huggingface.co/Qwen/Qwen3.8-27B` |
  | `model_page_for_invalido` | `"a/b?x=1"`, `"https://evil.example"` | `Err(InvalidRepoId)` |

### T13 — Tipos, API y formato en la UI
- **Ficheros/módulos:** `ui/src/lib/hf/types.ts`, `ui/src/lib/hf/api.ts`, `ui/src/lib/hf/view-model.ts`, `ui/src/lib/hf/sheet-format.ts` (nuevo), tests `*.test.ts`
- **Depende de:** T3, T4, T12
- **Cubre:** CA3, CA6, CA9, CA10
- **Subtareas:**
  - [x] T13.1 Tipos espejo (`HiddenCounts`, `SearchPage.hidden/fit_filter`, `ModelInfo` ampliado, `GgufInfo.has_chat_template/eos_token`, `TechSheet` y subtipos).
  - [x] T13.2 `hfModelSheet(repoId)`, `hfOpenModelPage(repoId)`.
  - [x] T13.3 `view-model.ts`: `formatParams` (≥ 10 000 M → entero en B; 1 000 M–10 000 M → un decimal en B sin «,0»; < 1 000 M → entero en M; `null` o 0 → `null`; separador decimal `es-ES`), `hiddenLabel`, `hiddenExplanation`, `hardwareStrip(HardwareInfo)`, `detailTitle(info)` (D9), `detailTags` actualizado.
  - [x] T13.4 `sheet-format.ts`: `formatSetting(number)` (`es-ES`, hasta 2 decimales), `pipelineLabel`, `sourceLabel`, textos de estado de D11.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `format_params_miles_de_millones` | `8_030_261_312`, `70_553_706_560` | `"8B"`, `"71B"` |
  | `format_params_decimal` | `1_235_814_400` | `"1,2B"` |
  | `format_params_millones` | `494_032_768` | `"494M"` |
  | `format_params_nulo` | `null`, `0` | `null` |
  | `hidden_label_plural` | `{no_fit 2, unknown_size 1}` | `"3 ocultos"` |
  | `hidden_label_singular` | `{1, 0}` | `"1 oculto"` |
  | `hidden_label_cero` | `{0, 0}` | `null` |
  | `hidden_explanation_sin_tamano` | `{2, 3}` | contiene «Q4_K_M», «8192», «80 %» y «3 no publican su tamaño» |
  | `hidden_explanation_solo_no_fit` | `{2, 0}` | no contiene «no publican» |
  | `hardware_strip_nvidia` | GPU «RTX 4070» 12282 MiB, RAM 32 GiB | `"RTX 4070 · 12,0 GiB VRAM · RAM 32,0 GiB"` |
  | `hardware_strip_metal` | `metal true`, RAM 16 GiB | `"Memoria unificada · RAM 16,0 GiB"` |
  | `hardware_strip_sin_gpu` | `gpus []` | empieza por `"Sin GPU dedicada"` |
  | `hardware_strip_varias_gpu` | 2 GPUs | usa la de más VRAM |
  | `detail_title_con_base` | repo `unsloth/Qwen3.8-27B-GGUF`, base `Qwen/Qwen3.8-27B` | `{author "Qwen", name "Qwen3.8-27B", via "unsloth/Qwen3.8-27B-GGUF"}` |
  | `detail_title_sin_base` | base `null` | `{author "unsloth", name "Qwen3.8-27B-GGUF", via null}` |
  | `detail_tags_con_parametros` | `params 27B`, ctx 262144, `apache-2.0` | `["27B", "Arquitectura qwen35", "Contexto 262.144 tokens", "Licencia apache-2.0", "8,5 M descargas"]` |
  | `format_setting` | `0.95`, `1`, `1.05`, `0.8` | `"0,95"`, `"1"`, `"1,05"`, `"0,8"` |
  | `pipeline_label` | `text-generation`, `image-text-to-text`, `foo`, `null` | «Generación de texto», «Imagen y texto a texto», `"foo"`, `null` |
  | `api_model_sheet_invoca` | `hfModelSheet("a/b")` con `mockIPC` | comando `hf_model_sheet`, args `{ repoId: "a/b" }` |
  | `api_open_page_invoca` | `hfOpenModelPage("a/b")` | comando `hf_open_model_page`, args `{ repoId: "a/b" }` |

### T14 — Estado de Explorar: lista por defecto y ocultos
- **Ficheros/módulos:** `ui/src/lib/hf/explore-state.svelte.ts`, `ui/src/lib/hf/explore-state.test.ts`
- **Depende de:** T13
- **Cubre:** CA2, CA3, CA4, CA5
- **Subtareas:**
  - [x] T14.1 `hidden: HiddenCounts` y `fitFilter: boolean` en el estado; `search` los reemplaza, `loadMore` suma los ocultos y toma el `fit_filter` de la última página.
  - [x] T14.2 `start()`: primera carga (consulta vacía, `downloads`); idempotente (una segunda llamada no hace otra petición si ya se lanzó).
  - [x] T14.3 Se mantienen generación y reintento existentes.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `start_pide_lo_mas_descargado` | `start()` | 1 llamada `hf_search` con `{query: "", sort: "downloads"}` |
  | `start_dos_veces_una_peticion` | `start(); start()` | 1 llamada |
  | `search_reemplaza_ocultos` | 1.ª página `{2,1}`, nueva búsqueda `{0,1}` | `hidden {0,1}` |
  | `load_more_suma_ocultos` | página `{2,1}` + siguiente `{1,0}` | `hidden {3,1}` |
  | `fit_filter_de_la_ultima_pagina` | página con `fit_filter false` | `fitFilter false` |
  | `respuesta_obsoleta_no_suma` | `loadMore` cuya respuesta llega tras una búsqueda nueva | los ocultos no cambian |
  | `retry_conserva_comportamiento` | fallo y reintento (test existente) | sigue en verde |

### T15 — Columna de la lista
- **Ficheros/módulos:** `ui/src/views/Explore.svelte`, `ui/src/lib/hf/ModelCard.svelte`, `ui/src/lib/hf/explore.css`, `ui/src/views/Explore.test.ts`, `ui/src/lib/hf/ModelCard.test.ts`
- **Depende de:** T14
- **Cubre:** CA1, CA2, CA3, CA4, CA5, CA14
- **Subtareas:**
  - [x] T15.1 `onMount`: `explore.start()` y `runtimeHardware()` una vez.
  - [x] T15.2 Placeholder «Buscar modelos de texto…»; chips «Texto (chat)» y «Caben en tu equipo» (este solo con `fitFilter`); contador y «por qué» (D6); franja de hardware (D7); avisos de D3/D5.
  - [x] T15.3 `ModelCard` según D8; leyenda solo Gpu/Ram.
  - [x] T15.4 CSS de chips y franja en `explore.css`, sin `style=`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `explorar_carga_al_abrir` | render con `mockIPC` | 1 `hf_search` con `query ""` y `sort "downloads"`; aparecen las filas; no existe el texto de búsqueda inicial |
  | `chip_texto_informativo` | render | texto «Texto (chat)» presente con su `title` de D1; `queryByRole("button", {name: /Texto \(chat\)/})` es `null` |
  | `model_card_insignia_multimodal` | ítem `image-text-to-text` / ítem `text-generation` | insignia «Multimodal» presente / ausente; el `aria-label` incluye «Multimodal» solo en el primero |
  | `chip_caben_solo_con_filtro` | `fit_filter true` / `false` | presente / ausente |
  | `aviso_sin_presupuesto` | `fit_filter false` | texto de D3 visible |
  | `contador_y_por_que` | `hidden {2,1}` | «3 ocultos»; botón «por qué» con `aria-expanded="false"`; tras pulsar, `"true"` y explicación con «1 no publica…» |
  | `sin_contador_si_cero` | `hidden {0,0}` | no hay «ocultos» |
  | `cero_visibles_con_next` | `items []`, `next` | «Ninguno de los modelos revisados cabe en tu equipo» y «Cargar más» |
  | `cero_visibles_sin_next` | `items []`, `next null`, búsqueda hecha | «Ningún resultado cabe en tu equipo» |
  | `franja_hardware` | `runtime_hardware` con RTX 4070 | texto de `hardwareStrip` |
  | `franja_hardware_error` | `runtime_hardware` rechaza | «No se pudo detectar el hardware»; la lista sigue cargando |
  | `leyenda_sin_no_cabe` | lista con ítems | «Cabe en GPU», «Cabe en RAM»; sin «No cabe» |
  | `model_card_autor_parametros` | ítem `bartowski/…` con `gguf.total 8030261312` | subtítulo «bartowski · 8B» |
  | `model_card_sin_likes_visibles` | ítem con 7 likes | no hay texto «♥»; el `aria-label` sigue incluyendo «7 likes» |
  | `explorar_sin_style` | HTML renderizado | ningún atributo `style` |

### T16 — Detalle: cabecera y tarjeta recomendada
- **Ficheros/módulos:** `ui/src/lib/hf/ModelDetail.svelte`, `ui/src/lib/hf/RecommendedVariant.svelte` (nuevo), `ui/src/lib/hf/explore.css`, `ui/src/lib/hf/ModelDetail.test.ts`
- **Depende de:** T13
- **Cubre:** CA6, CA7, CA14
- **Subtareas:**
  - [x] T16.1 Cabecera con `detailTitle` (autor, «vía …», nombre) y etiquetas nuevas. Si `info.pipeline_tag == "image-text-to-text"`, aviso «Modelo multimodal: en esta app se usa solo con texto» (D1).
  - [x] T16.2 `RecommendedVariant` (D10) con «Descargar» primario.
  - [x] T16.3 Desplegable «Ver otras N cuantizaciones» (`aria-expanded`, `aria-controls`) con la tabla de `VariantRow` sin la recomendada; sin recomendada, tabla completa visible y aviso.
  - [x] T16.4 CSS de la tarjeta sin cambiar el `display` de ninguna `td` (error #170 del plan 012).
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `cabecera_con_base` | detalle con `base_model` | «Qwen», «vía unsloth/Qwen3.8-27B-GGUF», título «Qwen3.8-27B» |
  | `cabecera_sin_base` | `base_model null` | sin «vía» |
  | `aviso_multimodal` | `pipeline_tag "image-text-to-text"` / `"text-generation"` | aviso «se usa solo con texto» presente / ausente |
  | `tarjeta_recomendada` | 4 variantes, una recomendada (Q4_0, Gpu) | región «Recomendado para tu equipo» con «Q4_0», «Cabe en GPU», un `meter` y botón «Descargar» |
  | `tarjeta_descarga_partes` | pulsar «Descargar» de la tarjeta | `onDownload` con `{repo_id, revision, parts}` de Q4_0 |
  | `otras_cuantizaciones_plegadas` | 4 variantes | botón «Ver otras 3 cuantizaciones» con `aria-expanded="false"`; 0 filas visibles |
  | `otras_cuantizaciones_desplegadas` | pulsar el botón | `aria-expanded="true"`; 3 filas, ninguna la recomendada |
  | `una_sola_variante` | 1 variante recomendada | sin botón «Ver otras» |
  | `sin_recomendada_tabla_visible` | ninguna recomendada, alguna `NoFit` | sin tarjeta; aviso «Ninguna cuantización cabe…»; 4 filas visibles |
  | `sin_presupuesto_tabla_visible` | `fit null` en todas | sin tarjeta; aviso «No se pudo detectar la memoria del equipo»; filas visibles |
  | `celdas_sin_display_propio` (existente) | — | sigue en verde |

### T17 — Pestañas accesibles
- **Ficheros/módulos:** `ui/src/lib/Tabs.svelte` (nuevo), `ui/src/lib/Tabs.test.ts`, `ui/src/styles/` o `explore.css` (estilos de pestaña)
- **Depende de:** —
- **Cubre:** CA8
- **Subtareas:**
  - [x] T17.1 Props: `label`, `tabs: { id: string; label: string }[]`, `selected` (bindable) y un snippet `panel(id)`.
  - [x] T17.2 Roles, atributos y teclado de D14; foco al tab activado.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `tabs_roles` | 3 pestañas | 1 `tablist` con `aria-label`; 3 `tab`; 1 `tabpanel` |
  | `tabs_tabindex_itinerante` | inicial | solo la 1.ª con `tabindex="0"` y `aria-selected="true"` |
  | `tabs_flecha_derecha` | foco en la 1.ª, `ArrowRight` | 2.ª seleccionada y con foco |
  | `tabs_vuelta_al_final` | foco en la 3.ª, `ArrowRight` | 1.ª seleccionada |
  | `tabs_flecha_izquierda_vuelta` | foco en la 1.ª, `ArrowLeft` | 3.ª |
  | `tabs_home_end` | `End`, luego `Home` | 3.ª, luego 1.ª |
  | `tabs_click` | clic en la 2.ª | panel de la 2.ª visible |
  | `tabs_panel_enlazado` | seleccionada la 2.ª | `tabpanel` con `aria-labelledby` = id del tab 2 y `tab.aria-controls` = id del panel |
  | `tabs_otra_tecla_no_cambia` | `ArrowDown`, `a` | selección igual |
  | `tabs_ids_unicos` | dos instancias | ningún id repetido |

### T18 — Ficha técnica en la UI
- **Ficheros/módulos:** `ui/src/lib/hf/TechSheet.svelte` (nuevo), `ui/src/lib/hf/TechSheet.test.ts`, `ui/src/lib/hf/ModelDetail.svelte`, `ui/src/lib/hf/explore.css`
- **Depende de:** T13, T16, T17
- **Cubre:** CA9, CA10, CA11, CA13, CA14
- **Subtareas:**
  - [x] T18.1 `TechSheet` recibe `repoId`, llama a `hfModelSheet` al montarse (se vuelve a montar por el `{#key}` existente), muestra «Cargando ficha técnica…», error con «Reintentar».
  - [x] T18.2 Pestaña «Entrenamiento»: resumen, secciones con su título en español, nota de idioma original, lista de datos (tarea, arquitectura, parámetros, capas, expertos, contexto, idiomas, datasets con «y N más» a partir de 10, etiquetas).
  - [x] T18.3 Pestaña «Ajustes recomendados»: tabla de ajustes con «Sin dato del proveedor», fuente, contexto, nota de ajustes por modo con enlace a la ficha del proveedor; textos de `Missing`/`Restricted`.
  - [x] T18.4 Pestaña «Proveedor»: proveedor, modelo base, cuantizado por, licencia (con `license_name`), acceso, plantilla de chat, token de fin; botones «Abrir en Hugging Face» y «Ficha del modelo base» (`hfOpenModelPage`).
  - [x] T18.5 Todo texto del README con interpolación normal de Svelte; nada de `{@html}`.
- **Tests unitarios:**
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `ficha_cargando_y_lista` | `hf_model_sheet` pendiente y luego resuelto | «Cargando ficha técnica…» y después el `tablist` |
  | `ficha_error_reintenta` | 1.ª llamada rechaza, «Reintentar» | 2 llamadas; se muestra la ficha |
  | `entrenamiento_resumen_y_secciones` | ficha con resumen y 2 secciones | resumen, «Descripción», «Limitaciones», nota de idioma original |
  | `entrenamiento_sin_readme` | `training.status Missing` | «El proveedor no publica una descripción en su ficha» |
  | `entrenamiento_datasets_recortados` | 13 datasets | 10 visibles y «y 3 más» |
  | `ajustes_valores_y_fuente` | `temperature 1`, `top_p 0.95`, `top_k 20`, fuente Base `Qwen/Qwen3.8-27B` | «1», «0,95», «20», «Fuente: generation_config.json de Qwen/Qwen3.8-27B»; min_p con «Sin dato del proveedor» |
  | `ajustes_restringidos` | `settings.status Restricted` | texto de acceso restringido con referencia a Ajustes |
  | `ajustes_sin_boton_aplicar` | cualquier ficha | no existe «Aplicar estos ajustes al ejecutar» |
  | `proveedor_datos` | ficha completa | «Qwen», «unsloth», «apache-2.0», «Incluida en el GGUF» |
  | `proveedor_sin_plantilla` | `chat_template_included false` | «No incluida: se usará chatml al ejecutar» |
  | `proveedor_abre_pagina` | pulsar «Abrir en Hugging Face» | `hf_open_model_page` con `{repoId: "unsloth/Qwen3.8-27B-GGUF"}` |
  | `proveedor_sin_base_sin_boton_base` | `base_repo null` | no hay «Ficha del modelo base» |
  | `readme_como_texto` | resumen `"<script>x</script><a href='y'>z</a>"` | ningún `script` ni `a` en el panel; el texto aparece literal |
  | `ficha_sin_style` | HTML renderizado | ningún atributo `style` |

### T19 — Verificación manual y documentación
- **Ficheros/módulos:** `docs/MVP.md` (sección B), este plan
- **Depende de:** T1–T18
- **Cubre:** todos (comprobación en la app real)
- **Subtareas:**
  - [x] T19.1 Actualizar la sección B de `docs/MVP.md`: filtro de texto, lista por defecto, ocultación por encaje y ficha técnica.
  - [ ] T19.2 *(Pendiente: el usuario decidió integrar sin hacerla; queda anotada en el PR.)* Comprobación manual con `npm run tauri dev` contra HF real (no es un test automatizado; se apunta el resultado en el PR): (a) al abrir aparecen modelos sin buscar, incluidos multimodales (Qwen4, Gemma 4…) con su insignia, y ninguno de voz ni de embeddings; (b) el contador de ocultos y «por qué»; (c) «Cargar más»; (d) un modelo con base (p. ej. un repo de `unsloth`) muestra las tres pestañas con datos; (e) un repo restringido sin token muestra el texto de `Restricted`; (f) navegación con teclado de las pestañas; (g) «Abrir en Hugging Face» abre el navegador.
- **Tests unitarios:** no aplica (documentación y comprobación manual); el gate debe seguir en verde.

## Fuera de alcance

- **Botón «Aplicar estos ajustes al ejecutar»** (D16) y ampliar el perfil con `top_k`, `min_p` y `repeat_penalty`: plan propio, que además debe guardar el repo de origen en la biblioteca.
- Extraer ajustes recomendados de la **prosa** del README (ajustes por modo «razonamiento/instrucción»): solo se leen de `generation_config.json`; la UI enlaza a la ficha del proveedor.
- Traducir al español el texto de la ficha del proveedor o resumirlo con un LLM.
- Mostrar la plantilla de chat completa o los tokens especiales más allá del de fin.
- Entrada de imágenes en los multimodales (descargar el `mmproj` y lanzar con `--mmproj`): sigue en la feature #60. Aquí se listan y se ejecutan solo como texto (D1).
- Mostrar o contar los modelos que no son de texto (TTS, embeddings…): se descartan sin contarlos.
- Filtros elegibles por el usuario (tarea, tamaño, licencia) o desactivar el filtro de encaje desde la UI.
- Caché persistente en disco de búsquedas o fichas (solo memoria de la sesión).
- Calcular el encaje de la lista con la cuantización real más pequeña (exigiría el árbol de cada repo).

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Al filtrar la tarea en el core, una página de HF puede traer muchos modelos que no son de texto y hacen falta más páginas para llenar la lista. | Medido el 2026-12-15: 14 de los 15 GGUF más descargados pasan el filtro. El tope `max_pages = 4` limita las peticiones, y si no se llega a 20 se ofrece «Cargar más» (D5). |
| Un multimodal descargado no acepta imágenes y el usuario puede esperarlo. | Insignia «Multimodal» en la lista y aviso «se usa solo con texto» en el detalle (D1). Las imágenes siguen en #60. |
| La regla «sin tarea pero con plantilla de chat» deja entrar algún repo que no es de chat. | La plantilla de chat en los metadatos GGUF indica un modelo de chat. El caso queda acotado y se fija con tests (T2). |
| El criterio Q4_K_M oculta modelos que cabrían en Q2/IQ2, o muestra alguno cuya recomendada real sea Q3. | Decisión explícita (D3) explicada en «por qué». La ficha recomienda siempre con los tamaños reales (`recommended`), así que nunca se propone una descarga que no quepa. |
| Recorrer hasta 4 páginas de 50 por llamada multiplica las peticiones y puede llegar al límite de HF (429). | Tope fijo (`max_pages = 4`), páginas de 50 en vez de 20 (menos peticiones por ítem visible), 429 ya mapeado a «reintenta en N s». |
| HF cambia la forma de `baseModels`, `cardData` o `gguf` en la API (no documentada formalmente). | Deserialización tolerante (campos `Option`, texto o lista); un fallo en un dato deja «Sin dato», no rompe la ficha. Fixtures con la forma verificada el 2026-12-15. |
| La heurística del README saca texto poco útil (avisos, tablas de benchmarks) o nada. | Se ignoran bloques no prosa, se exige ≥ 40 caracteres y se recorta; siempre hay enlace a la ficha completa en HF. |
| Contenido malicioso en el README (HTML, scripts, enlaces). | Texto plano en todo el camino (D12, CA13); los enlaces de la ficha solo abren `huggingface.co/{RepoId}` validado (D15). |
| La ficha hace 4–6 peticiones al abrir un modelo. | Se carga aparte y en paralelo; caché de sesión (infos y fichas, 32 entradas); los errores no se cachean para poder reintentar. |
| Un README o JSON enorme consume memoria. | Límites de 256 KiB (README) y 64 KiB (JSON) leyendo por trozos (D13). |
| `runtime_hardware` ejecuta `nvidia-smi` al abrir Explorar. | Una sola llamada por montaje; si falla, la franja lo dice y la lista sigue (el presupuesto de filtrado ya está en `BudgetCache`). |

## Preguntas abiertas

Ninguna. Las que había las decidió el usuario el 2026-12-15:

- **P1 — Modelos multimodales:** se incluyen (opción b: «los modelos multimodal también hay que añadirlos a la lista»). Una sola consulta sin `pipeline_tag`, con el filtro de tarea en el core; se usan solo como texto, y el chip se llama «Texto (chat)». Ver D1.
- **P2 — «Aplicar estos ajustes al ejecutar»:** queda fuera y va en un plan aparte. Ver D16.
- **P3 — Modelos sin datos de tamaño:** se ocultan y cuentan en «N ocultos». Ver D3.
- **Criterio de encaje:** confirmado Q4_K_M típica con contexto de hasta 8192. Ver D3.
