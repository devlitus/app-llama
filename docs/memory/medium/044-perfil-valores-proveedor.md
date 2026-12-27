---
schema: memoria-plan/2
plan: 044-perfil-valores-proveedor
estado: cerrado
---

# Memoria del plan 044-perfil-valores-proveedor

## Patrones del plan

### Decisiones

- **analizador-null-ante-duda** — un valor de la caché fuera de rango se descarta y, si no queda ninguno, el estado es None (T2, T3, T5)
- **condicion-sin-test** — resuelto: dos tests cubren el descarte de la respuesta tardía del token y su vuelta a unknown (T8, T10, T12)
- **consulta-por-seleccion** — un único contador, latestProviderRequest, que incrementan cada consulta y cada cambio de modelo (T10)
- **estado-proveedor-estable** — se acepta conservar el estado del proveedor tras Restablecer, con el matiz de no tapar una respuesta definitiva (T10)
- **fuente-unica-por-bloque** — el estado del token se consulta solo en restricted, con un derived booleano que evita repetirlo (T1, T2, T5, T6, T7, T8, T9, T12)
- **fuera-de-alcance-respetado** — la frase de la sección B sobre ajustes que no se aplican al ejecutar queda sin tocar y se avisa (T5, T6, T9, T11)
- **limitacion-documentada** — sin refresco desde la UI, un none cacheado no se vuelve a consultar; aceptado por el usuario en el plan (T7, T8, T10, T11, T12)
- **no-adoptar-guardando** — se acepta no adoptar la respuesta con un guardado en vuelo; tiene test que falla sin la condición (T10)
- **origen-estricto-link** — solo HfError::NotFound se cachea vacío; en model_sheet solo puede venir del repo consultado, no del base ni de sus ficheros (T4, T7)
- **refactor-equivalente** — el trait SourcesHost es privado y pequeño; se acepta para probar el flujo asíncrono sin montar LibraryAppState (T1, T2, T3, T6, T7)
- **tdd-verificado-por-mutacion** — cada test nuevo falla al quitar su guarda y ProviderNote.svelte queda idéntico (T2, T4, T6, T7, T9, T10, T12)

### Errores

- **cache-de-sesion-oculta-consulta** — «Volver a consultar» recibe la ficha cacheada de la sesión y no repite la petición (menor) #328 (T7 · #328)
- **comentario-inexacto** — menor: el comentario de Run.svelte:103 describe una carrera con Restablecer que ya no existe sin el botón borrado (T10, T12)
- **comentario-obsoleto** — types.ts:1: la cabecera dice «sin rename_all», pero ProviderStatus usa rename_all snake_case (menor) (T8)
- **condicion-sin-test** — menor: ningún test cubre el descarte de la respuesta tardía del token ni su reinicio (ProviderNote.svelte:27-38) (T5, T6, T7, T10, T12 · #327)
- **consulta-antigua-marca-fallo** — el fallo de una consulta superada dejaba la nota en error aunque la última acertase (#331) (T10 · #331)
- **doc-imprecisa** — minor en docs/MVP.md:50: dice que los errores no se guardan, pero un repo inexistente (404) sí se guarda como «sin ajustes» (T11)
- **estado-proveedor-obsoleto** — menor: Restablecer descarta un estado definitivo del backend y la nota puede contradecir al perfil (Run.svelte:83) (T10)
- **guardar-durante-restablecer** — «Guardar perfil» con «Restablecer» en vuelo envía el borrador antiguo; anterior a T10 (#332) (T10 · #332)
- **helper-de-test-duplicado** — library.rs:725: write_valid_gguf repite la cabecera de write_minimal_gguf (library.rs:218) en el mismo fichero (menor) (T6)
- **repo-404-no-cacheado** — provider.rs: HfError::NotFound del repo se propaga y no se cachea, contra D3 y Riesgos del plan #327 (T7 · #327)
- **respuesta-tardia-pisa-estado** — la respuesta de «Restablecer», leída antes de cachear la consulta, pisaba los valores del proveedor (T10)
- **step-bloquea-guardado** — el form sin novalidate cancelaba el envío de valores válidos no múltiplos del step; #329 (T9 · #329)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-17 | 1 | acfbaa9b2f81b60cb | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-17 | 2 | a30ad864fe2bf5e16 | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-17 | 1 | a88713769f292873f | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-17 | 1 | a042a00e4aa0f8871 | verde | APPROVED |

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-17 | 1 | a19ce999b9c8ea8d4 | verde | APPROVED |
| 2 | 2026-12-27 | 1 | a45232a05bbd8db16 | verde | APPROVED |

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a8a970f5b94e49ed2 | verde | APPROVED |
| 2 | 2026-12-27 | 1 | ad751bd9a50e387da | verde | APPROVED |
| 3 | 2026-12-27 | 1 | abff114ed04b5c5f4 | verde | APPROVED |

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a82ec6a346bf7053c | verde | CHANGES_REQUESTED |
| 2 | 2026-12-27 | 1 | ab7456f04c53e8c50 | verde | APPROVED |

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | ab74264ff4b75b4da | verde | APPROVED |
| 2 | 2026-12-27 | 1 | a64c93c448f68ab77 | verde | APPROVED |

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | aa50f290d76acf93b | verde | CHANGES_REQUESTED |
| 2 | 2026-12-27 | 1 | a00d44ff3848ac087 | verde | APPROVED |

## T10

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a0cf718ea6008e0a5 | verde | APPROVED |
| 2 | 2026-12-27 | 1 | a8320d1f713c76de4 | verde | CHANGES_REQUESTED |
| 3 | 2026-12-27 | 1 | a327bfe41cffd4c26 | verde | APPROVED |
| 4 | 2026-12-27 | 1 | a7a3e939e350b8d9b | verde | APPROVED |

## T11

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 2 | a514ff878bec1c238 | verde | APPROVED |
| 2 | 2026-12-27 | 1 | a2e43973a2de04c8e | verde | APPROVED |

## T12

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | ab1e3b0095ddfb979 | verde | APPROVED |
| 2 | 2026-12-27 | 1 | a13b89e001fc78816 | verde | APPROVED |
