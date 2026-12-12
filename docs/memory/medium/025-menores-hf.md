---
schema: memoria-plan/2
plan: 025-menores-hf
estado: cerrado
---

# Memoria del plan 025-menores-hf

## Patrones del plan

### Decisiones

- **aserto-por-identidad** — explorar_error_de_alta_tardio_no_cruza_de_modelo falla sin el guard: select() limpia downloadError y el catch tardío lo volvería a poner (T1, T5, T6)
- **fuera-de-alcance-respetado** — Las issues #168, #169 y #171 no traen puntos extra sobre el plan; en #171 se añadió también el aserto de "Cabe en RAM", que pide la issue (T2, T3, T6)
- **refactor-equivalente** — quitar memory_usage_unified (gpu = ram) no pierde cobertura: memory_usage_unified_usa_la_gpu, con gpu distinta de ram, discrimina más. (T1, T2, T3, T4, T5)
- **tdd-verificado-por-mutacion** — resolvers.has("a/open") y fit "Ram" + "Cabe en RAM" hacen que los tests fallen por la causa que dicen, no por vacuidad (T1, T2, T4, T5, T6)
- **validacion-hex-estricta** — sha256 en mayusculas sigue aceptado por decision del usuario y queda fijado por unit_request_sha_mayusculas_valido. (T4)

### Errores

- **aserto-debil** — minor: explorar_detalle_se_conserva_tras_cambiar_orden comprueba el h2 al registrarse la 2.ª hf_search, antes de aplicar su respuesta; un reset de la selección al llegar los resultados pasaría (T6)
- **desviacion-no-declarada** — minor: el developer quitó memory_usage_unified, que está en la tabla del plan 012, sin anotarlo como desviación; el plan 025 no dice que lo sustituya. (T5)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-12 | 1 | ab42709e614432ef6 | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-12 | 1 | a4aa0c1d67eaa8afd | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-12 | 1 | a3fa9ee5ddf02d571 | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-12 | 2 | a111af9bda9db0457 | verde | APPROVED |

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-12 | 1 | afd71f0d3b60c87b7 | verde | APPROVED |

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-12 | 1 | ae2530a3dc9ac52d8 | verde | APPROVED |
