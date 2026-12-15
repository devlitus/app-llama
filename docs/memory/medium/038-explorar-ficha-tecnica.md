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
