---
schema: memoria-plan/2
plan: 045-fiabilidad-issues
estado: cerrado
---

# Memoria del plan 045-fiabilidad-issues

## Patrones del plan

### Decisiones

- **aserto-por-identidad** — los cuatro almacenes comprueban que el original queda igual byte a byte si falla el .bak (T2, T5)
- **condicion-sin-test** — schema_distinto_se_aparta usa un documento válido con schema 99, así que solo la comprobación de schema puede apartarlo (T5)
- **fixture-ampliado** — los tests que enumeran FailureKind incluyen UnexpectedStatus; error.rs autorizado por el orchestrator (T4)
- **fuente-unica-por-bloque** — helper de test compartido en json_file::test_support para el .bak bloqueado de los cinco almacenes (T5)
- **fuera-de-alcance-respetado** — el diff de código solo toca el módulo de tests de hf/service.rs; el orden de llegada no es parte del contrato (T2, T3, T4, T6)
- **limitacion-documentada** — con settings.json corrupto y .bak imposible la app no arranca; aceptado en el plan como en el 037 (T2, T4, T5)
- **renombrado-final-atomico** — json_file::save reutiliza persist::write_atomic, sin fs::write + fs::rename propios (T5)
- **resultado-parcial-con-cursor** — sin visibles reunidos el error se propaga; con visibles se devuelve el cursor de la página fallida (D2) (T3)
- **tdd-verificado-por-mutacion** — el test nuevo hace GET secuenciales en orden inverso, así que falla siempre sin el sort y no depende de la carrera (T2, T4, T5, T6)

### Errores

- **condicion-sin-test** — minor: error_payload_download_codes y error_display_sin_token enumeran todas las variantes de FailureKind y no incluyen UnexpectedStatus (T4)
- **test-no-discrimina** — minor: schema_distinto_se_aparta pasa aunque se quite la comprobación de schema, porque a la entrada le falta value (T5)
- **test-orden-peticiones-paralelas** — los tests de respaldo de la ficha asumen el orden de peticiones lanzadas con join!; fallo intermitente 3 de 30 (#338) (T3 · #338)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-17 | 1 | a61284c79daea90c3 | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a232fd905b2994a5f | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a348dfb35cf36d4bc | verde | APPROVED |
| 2 | 2026-12-27 | 1 | ab8125755e5a5b60b | verde | APPROVED |

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a7aacccc4d075cda2 | verde | APPROVED |
| 2 | 2026-12-27 | 1 | a239df8d3b35a436f | verde | APPROVED |

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a850e1036fe20cfcf | verde | APPROVED |
