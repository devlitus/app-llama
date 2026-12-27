---
schema: memoria-plan/2
plan: 044-perfil-valores-proveedor
estado: abierto
---

# Memoria del plan 044-perfil-valores-proveedor

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-17 | 1 | acfbaa9b2f81b60cb | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 plan 044: campos top_k/min_p/repeat_penalty en perfil, rangos publicos, args y tests; gate verde
- C1 · reviewer · T1 aprobada; campos top_k, min_p y repeat_penalty con rangos compartidos vía is_valid_*, args y compatibilidad serde cubiertos por tests; gate verde

### Decisiones

- **fuente-unica-por-bloque** — validate reutiliza las funciones is_valid_* públicas como única fuente de los rangos que usará T2 (C1)
- **refactor-equivalente** — validate reutiliza is_valid_* publicas con check_range; mismos mensajes que antes (C1)

### Errores

- (ninguno)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-17 | 2 | a30ad864fe2bf5e16 | verde | APPROVED |

### Resúmenes

- C1 · developer · T2: ProviderSampling (from_generation/validated) y default_profile con valores del proveedor, reutilizando is_valid_* de T1
- C1 · developer · T2 ciclo 2: el test de aplicación del proveedor comprueba los cinco campos de muestreo y se añade test de conservación de valores de la app.
- C1 · reviewer · T2 aprobada en ciclo 2: ProviderSampling validado con los rangos del perfil y aplicado campo a campo en default_profile; gate verde

### Decisiones

- **analizador-null-ante-duda** — el as f32 sin allow es aceptable: inf o fuera de rango tras estrechar lo descarta el filtro posterior (C1)
- **fuente-unica-por-bloque** — validated reutiliza los is_valid_* de profile, una sola fuente de rangos (D4) (C1)
- **refactor-equivalente** — ModelHints pierde Eq sin impacto; los literales existentes usan ..ModelHints::default() (C1)
- **tdd-verificado-por-mutacion** — el minor del ciclo 1 queda cubierto: assert de los cinco campos del proveedor y test de valores de la app en ausentes (C1)

### Errores

- (ninguno)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-17 | 1 | a88713769f292873f | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 implementada: MetaValue::as_f64, claves general.sampling.* y GgufSummary.sampling (serde skip, validated)
- C1 · reviewer · T3 lee general.sampling.* del GGUF con as_f64, SAMPLING_KEYS y GgufSummary.sampling serde(skip) validado; gate verde y los 7 tests del plan presentes

### Decisiones

- **analizador-null-ante-duda** — tipos erroneos, top_k negativo y valores fuera de rango del GGUF quedan en None via as_u64/try_from y validated() (C1)
- **refactor-equivalente** — GgufSummary y LibraryEntry pierden Eq por el f32 de ProviderSampling; PartialEq basta y no hay usos de Eq (C1)

### Errores

- (ninguno)

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-17 | 1 | a042a00e4aa0f8871 | verde | APPROVED |

### Resúmenes

- C1 · developer · T4 origin_repo deducido de la ruta con 7 tests, gate verde
- C1 · reviewer · origin_repo deduce owner/repo de la ruta relativa a models_dir; 7 tests del plan presentes, gate verde

### Decisiones

- **origen-estricto-link** — solo Origin::Local, strip_prefix y >=3 componentes Normal; ids de scan parten de models_dir, así que strip_prefix es fiable (C1)
- **tdd-verificado-por-mutacion** — rojo comprobado forzando el guard de origen a devolver None (C1)

### Errores

- (ninguno)

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-17 | 1 | a19ce999b9c8ea8d4 | verde | APPROVED |
| 2 | 2026-12-27 | 1 | a45232a05bbd8db16 | verde | APPROVED |

### Resúmenes

- C1 · developer · T5 caché provider_defaults.json, ProviderStatus/resolve_provider y cache_entry_for con sus tests
- C1 · reviewer · T5 caché provider_defaults.json, resolve_provider y cache_entry_for correctos; gate verde, todos los tests del plan presentes
- C2 · developer · T5 ciclo 2, resolve_provider valida con validated() los valores de la caché; test resolver_cache_fuera_de_rango.
- C2 · reviewer · T5 C2: resolve_provider valida la caché leída de disco, con test resolver_cache_fuera_de_rango; resto del diff sin hallazgos

### Decisiones

- **analizador-null-ante-duda** — un valor de la caché fuera de rango se descarta y, si no queda ninguno, el estado es None (C2)
- **fuente-unica-por-bloque** — La caché del proveedor pasa por validated() igual que GGUF y HF; fuera de rango da estado None. (C1, C2)
- **fuera-de-alcance-respetado** — CacheDecision sin Skip aceptado: el mapeo de T5.4 nunca produce Skip y T7.2 solo usa Store/Restricted (C1)

### Errores

- **condicion-sin-test** — minor: resolve_provider no aplica validated() a los valores de la caché leídos de disco, aunque el doc de validated() lo prevé (C1)
