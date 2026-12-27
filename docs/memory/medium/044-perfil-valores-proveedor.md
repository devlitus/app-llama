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

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a8a970f5b94e49ed2 | verde | APPROVED |
| 2 | 2026-12-27 | 1 | ad751bd9a50e387da | verde | APPROVED |
| 3 | 2026-12-27 | 1 | abff114ed04b5c5f4 | verde | APPROVED |

### Resúmenes

- C1 · developer · T6 plan 044: profile_get/profile_reset devuelven ProfileView con proveedor (GGUF o cache HF, sin red) y el arranque usa el mismo perfil; gate verde
- C1 · reviewer · T6 ciclo 1: vista del proveedor y arranque comparten view_of; sin red ni bloqueos anidados; un menor en alcance
- C2 · developer · ciclo 2 de T6, test del cableado de producción de ProfilesAppState (caché de proveedor y models_dir actual)
- C2 · reviewer · T6 ciclo 2: el test del cableado de producción resuelve el menor del ciclo 1; accesos de test bajo cfg(test) y sin restos de mutaciones
- C3 · developer · ciclo 3 de T6; write_valid_gguf reutiliza write_minimal_gguf y extiende el fichero con set_len, sin duplicar la cabecera GGUF
- C3 · reviewer · T6 ciclo 3: write_valid_gguf reutiliza write_minimal_gguf y resuelve el menor del ciclo 2; sin hallazgos nuevos en el diff completo

### Decisiones

- **fuente-unica-por-bloque** — profile_get, profile_reset y el arranque resuelven el perfil con la misma view_of (C1)
- **fuera-de-alcance-respetado** — el ciclo solo añade tests y helpers bajo cfg(test); producción sin cambios (C1, C2)
- **refactor-equivalente** — write_valid_gguf extiende la cabecera con File::set_len; mismos bytes y mismos asertos en los 3 tests de importación (C2, C3)
- **tdd-verificado-por-mutacion** — el test nuevo usa production_state real y distingue models_dir congelado y caché de otro directorio (C2)

### Errores

- **condicion-sin-test** — profiles.rs:146: ningún test ejercita with_sources ni la carga real de la caché; congelar models_dir pasaría en verde (menor) (C1)
- **helper-de-test-duplicado** — library.rs:725: write_valid_gguf repite la cabecera de write_minimal_gguf (library.rs:218) en el mismo fichero (menor) (C2)

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a82ec6a346bf7053c | verde | CHANGES_REQUESTED |
| 2 | 2026-12-27 | 1 | ab7456f04c53e8c50 | verde | APPROVED |

### Resúmenes

- C1 · developer · comando profile_provider_refresh en profiles/provider.rs, con fuente y acceso a almacenes inyectables; gate verde
- C1 · reviewer · T7 ciclo 1: profile_provider_refresh sin bloqueos durante el await y con los tests del plan; falta tratar el 404 del repo como «sin ajustes» (D3)
- C2 · developer · T7 ciclo 2: un 404 (HfError::NotFound) se cachea como sin ajustes y se fija Restricted con entrada previa
- C2 · reviewer · T7 ciclo 2: el 404 del repo se cachea como «sin ajustes» y Restricted conserva la entrada previa; ambos con test y sin hallazgos nuevos

### Decisiones

- **fuente-unica-por-bloque** — entrada y repo se capturan juntos antes del await, así que la caché nunca guarda valores con un repo ajeno (C1)
- **limitacion-documentada** — un 401 sin token (repo inexistente o privado) se propaga sin cachear porque no se pueden distinguir (C1, C2)
- **origen-estricto-link** — solo HfError::NotFound se cachea vacío; en model_sheet solo puede venir del repo consultado, no del base ni de sus ficheros (C2)
- **refactor-equivalente** — el trait SourcesHost es privado y pequeño; se acepta para probar el flujo asíncrono sin montar LibraryAppState (C1)
- **tdd-verificado-por-mutacion** — el test del 404 falló antes del arreglo; el de Restricted fija conducta ya existente y pasó de entrada (C2)

### Errores

- **cache-de-sesion-oculta-consulta** — «Volver a consultar» recibe la ficha cacheada de la sesión y no repite la petición (menor) #328 (C1 · #328)
- **condicion-sin-test** — #327 el 404 del proveedor se propagaba sin cachear (D3) (C1, C2 · #327)
- **repo-404-no-cacheado** — provider.rs: HfError::NotFound del repo se propaga y no se cachea, contra D3 y Riesgos del plan #327 (C1 · #327)

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | ab74264ff4b75b4da | verde | APPROVED |
| 2 | 2026-12-27 | 1 | a64c93c448f68ab77 | verde | APPROVED |

### Resúmenes

- C1 · developer · T8 UI con tipos ProfileView, API de refresco del proveedor y funciones puras del modelo de vista
- C1 · reviewer · T8 ciclo 1: tipos, API y funciones puras del proveedor coinciden con D6, D7 y D9; un menor en alcance
- C2 · developer · corregida la cabecera de types.ts para indicar que ProviderStatus serializa en snake_case (hallazgo minor del ciclo 2)
- C2 · reviewer · T8 ciclo 2: la cabecera de types.ts ya refleja el snake_case de ProviderStatus; sin hallazgos y sin otros cambios

### Decisiones

- **condicion-sin-test** — shouldAdoptRefreshed exige también !refreshed.saved, más estricto que el plan; es correcto y tiene test propio (C1)
- **fuente-unica-por-bloque** — applyProviderValues y differsFromProvider comparten el filtrado de valores publicados (C1)
- **limitacion-documentada** — providerNote devuelve apply sin ver el borrador, como fija T8.4; T10 combina con differsFromProvider y rotula retry según failed (C1)

### Errores

- **comentario-obsoleto** — types.ts:1: la cabecera dice «sin rename_all», pero ProviderStatus usa rename_all snake_case (menor) (C1)

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | aa50f290d76acf93b | verde | CHANGES_REQUESTED |
| 2 | 2026-12-27 | 1 | a00d44ff3848ac087 | verde | APPROVED |

### Resúmenes

- C1 · developer · ProfileForm muestra Top-k, Min-p y Penalización por repetición tras Top-p, con su error de campo
- C1 · reviewer · campos, orden, step, etiquetas y aria correctos y gate verde, pero la validación nativa por step impide guardar valores válidos
- C2 · developer · ProfileForm lleva novalidate para guardar valores fuera del step; los decimales en enteros los rechaza validateProfile
- C2 · reviewer · Ciclo 2 de T9 aprobado; novalidate resuelve #329 y validateProfile cubre vacíos, no numéricos y decimales en enteros

### Decisiones

- **fuente-unica-por-bloque** — quitar la validación nativa no abre huecos: validateProfile comprueba los diez campos numéricos antes de profile_save (C2)
- **fuera-de-alcance-respetado** — sin nota del proveedor ni cambios en ProfilePanel.svelte o Run.svelte; quedan para T10 (C1)
- **tdd-verificado-por-mutacion** — sin novalidate fallan 5 tests: los cuatro fuera del step y el de Top-k 1.5 (C1, C2)

### Errores

- **step-bloquea-guardado** — el form sin novalidate cancelaba el envío de valores válidos no múltiplos del step; #329 (C1, C2 · #329)

## T10

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a0cf718ea6008e0a5 | verde | APPROVED |
| 2 | 2026-12-27 | 1 | a8320d1f713c76de4 | verde | CHANGES_REQUESTED |
| 3 | 2026-12-27 | 1 | a327bfe41cffd4c26 | verde | APPROVED |
| 4 | 2026-12-27 | 1 | a7a3e939e350b8d9b | verde | APPROVED |

### Resúmenes

- C1 · developer · T10 del plan 044, nota del proveedor, acciones y consulta en segundo plano en Ejecución; gate en verde
- C1 · reviewer · T10 aprobada en el ciclo 1 con tres menores en alcance; gate verde y carreras de selección, reset y guardado comprobadas
- C2 · developer · corregidos los 3 menores del ciclo 1 de T10 (estado definitivo al restablecer, tests de limpieza y pending, sin structuredClone)
- C2 · reviewer · T10 ciclo 2: los 3 menores del ciclo 1 están corregidos; queda un fallo de consultas solapadas en la nota del proveedor
- C3 · developer · T10 ciclo 3: solo cuenta la última consulta al proveedor y su respuesta no se pierde si llega durante «Restablecer»
- C3 · reviewer · T10 ciclo 3 aprobada: #331 corregida y la espera al reset es correcta; queda un minor de test
- C4 · developer · test del cambio de modelo mientras la consulta al proveedor espera al reset; sin cambios de producción
- C4 · reviewer · T10 ciclo 4 aprobada: el test nuevo cubre el cambio de modelo durante la espera al reset; sin hallazgos y gate verde

### Decisiones

- **condicion-sin-test** — resuelto: el test recorre la carrera y la comprobación del contador sigue después de await resetting (C2, C4)
- **consulta-por-seleccion** — un único contador, latestProviderRequest, que incrementan cada consulta y cada cambio de modelo (C1, C3)
- **estado-proveedor-estable** — se acepta conservar el estado del proveedor tras Restablecer, con el matiz de no tapar una respuesta definitiva (C1)
- **limitacion-documentada** — si la consulta antigua acierta y la última falla, el arranque usa la caché hasta reintentar: aceptado (C3)
- **no-adoptar-guardando** — se acepta no adoptar la respuesta con un guardado en vuelo; tiene test que falla sin la condición (C1)
- **tdd-verificado-por-mutacion** — quitar cada incremento del contador o la espera al reset rompe tests de Run.test.ts (C2, C3)

### Errores

- **comentario-inexacto** — menor: structuredClone sobra con $state.raw y el comentario dice que la copia es necesaria (Run.svelte:50 y 95) (C1)
- **condicion-sin-test** — ningún test cubre el cambio de modelo mientras refreshProvider espera al reset (minor) (C1, C3)
- **consulta-antigua-marca-fallo** — el fallo de una consulta superada dejaba la nota en error aunque la última acertase (#331) (C2, C3 · #331)
- **estado-proveedor-obsoleto** — menor: Restablecer descarta un estado definitivo del backend y la nota puede contradecir al perfil (Run.svelte:83) (C1)
- **guardar-durante-restablecer** — «Guardar perfil» con «Restablecer» en vuelo envía el borrador antiguo; anterior a T10 (#332) (C3 · #332)
- **respuesta-tardia-pisa-estado** — la respuesta de «Restablecer», leída antes de cachear la consulta, pisaba los valores del proveedor (C3)

## T11

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 2 | a514ff878bec1c238 | verde | APPROVED |
| 2 | 2026-12-27 | 1 | a2e43973a2de04c8e | verde | APPROVED |

### Resúmenes

- C1 · developer · documentados en la sección D de MVP los campos nuevos del perfil y los valores del proveedor; gate en verde
- C1 · developer · docs/MVP.md (secciones B y D) describe que el perfil por defecto parte de los valores del proveedor; gate en verde
- C1 · reviewer · las secciones B y D de docs/MVP.md coinciden con el código y no se contradicen; gate en verde y un minor de precisión
- C2 · developer · corregido en docs/MVP.md qué resultados de Hugging Face se cachean (el 404 se guarda sin ajustes)
- C2 · reviewer · la frase de docs/MVP.md:50 sobre qué se guarda de Hugging Face coincide con decision_for y cache_entry_for; sin hallazgos y gate en verde

### Decisiones

- **fuera-de-alcance-respetado** — la frase de la sección B sobre ajustes que no se aplican al ejecutar queda sin tocar y se avisa (C1)
- **limitacion-documentada** — MVP dice que un repo inexistente se guarda como sin ajustes y que los restringidos y los demás errores no se guardan (C1, C2)

### Errores

- **doc-imprecisa** — minor en docs/MVP.md:50: dice que los errores no se guardan, pero un repo inexistente (404) sí se guarda como «sin ajustes» (C1)
