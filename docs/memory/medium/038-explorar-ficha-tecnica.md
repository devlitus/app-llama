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
