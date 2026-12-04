---
schema: memoria-plan/2
plan: 017-ejecutar-consola
estado: abierto
---

# Memoria del plan 017-ejecutar-consola

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 1 | af28a290f2f8807d8 | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 plan 017: visibleLines, emptyLogLabel, serverFailureOf y suggestedPortFor en view-model con 13 tests.
- C1 · reviewer · T1 plan 017 aprobada: visibleLines, emptyLogLabel, serverFailureOf y suggestedPortFor con los 13 tests del plan y gate verde.

### Decisiones

- **aserto-por-identidad** — visibleLines con "all" devuelve la misma referencia, verificado con toBe; el puerto sugerido 0 se conserva al comparar con null. (C1)

### Errores

- (ninguno)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 1 | a308076552d2e8487 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-04 | 1 | a9c81f5ed954bc6ce | verde | APPROVED |

### Resúmenes

- C1 · developer · LogConsole con filtro Todo/Solo stderr, interruptor Seguir al final reactivo, estado vacío y pie de descartadas; run.css nuevo y reglas movidas de app.css
- C1 · reviewer · consola con filtro, interruptor y pie correctos y gate verde; falta el test de theme.test de los 44 px de la toolbar exigido por CA9
- C2 · developer · T2 ciclo 2, añadido test consola_tactil (CA9) en theme.test.ts
- C2 · reviewer · ciclo 2 de T2 aprobado; consola_tactil cubre min-height 44px de toolbar (CA9) y el resto de CA5-CA7/CA10 siguen cubiertos; gate verde

### Decisiones

- **condicion-sin-test** — el hallazgo major del ciclo 1 (44px sin test) queda cerrado con consola_tactil sobre el selector exacto de run.css (C2)
- **fuera-de-alcance-respetado** — bloques @container y altura de .run se dejan para T6 como fija el plan; sin cambios en store, api ni sidebar (C1)
- **limitacion-documentada** — sin max-height ni layout de T6, entre T2 y T6 la consola crece sin límite y el auto-scroll no actúa; aceptado por el orden del plan (C1)
- **refactor-equivalente** — las reglas .log-console/.log-line/.log-line.stderr salen de app.css sin otros usos en ui/src (C2)
- **tdd-verificado-por-mutacion** — consola_tactil falla al quitar min-height de run.css y pasa al restaurarlo (C2)

### Errores

- **condicion-sin-test** — .log-toolbar button y .log-toolbar label con min-height 44px (CA9) sin aserto en theme.test.ts; ninguna otra tarea lo cubre (C1)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 1 | a7d3925fb2297ccee | verde | APPROVED |

### Resúmenes

- C1 · developer · RunBar y EndpointBox compacto con CSS de barra y tonos; Run.svelte usa RunBar; tests adaptados y nuevos
- C1 · reviewer · RunBar y EndpointBox compacto correctos; gate verde; CA2/CA3/CA9-barra/CA10-barra cubiertos; desviaciones aceptadas con corrección de plan

### Decisiones

- **limitacion-documentada** — texto de la píldora en color de tono en vez de --color-text; contraste calculado >= 5,07 sobre la mezcla al 12 %, pero sin test (C1)
- **refactor-equivalente** — .badge base se queda en app.css (Chat y HF); solo salen .badge-success/-busy/-error, sin usos fuera de Ejecutar (grep) (C1)

### Errores

- **aserto-debil** — contraste de la píldora no probado sobre su fondo color-mix 12 %; solo se prueba tono sobre --color-surface (minor) (C1)

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 1 | a5f29f645a6e1a721 | verde | APPROVED |

### Resúmenes

- C1 · developer · T4 panel lateral de perfil (ProfilePanel, Field en rejilla, ProfileForm sin Restablecer, CSS y tests)
- C1 · reviewer · T4 panel lateral de perfil revisado; gate verde, CA8 y CA9/CA10 (panel) cubiertos por tests; solo minors

### Decisiones

- **fuera-de-alcance-respetado** — defaultProfile movido a lib/server/test-support.ts; sin cambios en store, api, types ni Rust (C1)
- **refactor-equivalente** — retirada de .field, .field label y .field-error de app.css verificada por grep en ui/ (solo Field y ProfileForm las usaban) (C1)

### Errores

- **condicion-sin-test** — si profile_get falla, el panel queda en "Cargando perfil…" indefinidamente junto al alert (minor, hueco del plan) (C1)
- **limitacion-documentada** — con modo número en Capas/Hilos, el input extra cae en la columna de la etiqueta de la rejilla .profile-row (minor, revisar en T7) (C1)

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 1 | ac6f35095b54b160c | verde | APPROVED |

### Resúmenes

- C1 · developer · T5 RunNotices con bandas de error, aviso de runtime y puerto sugerido, CSS .run-alert/.run-notice y uso en Run.svelte
- C1 · reviewer · T5 RunNotices revisado; gate verde, CA4/CA3/CA10 de bandas cubiertos, solo menores

### Decisiones

- **aserto-por-identidad** — tests de RunNotices discriminan (orden de alertas, clase, disabled, 0 alert en aviso de runtime); contraste lee el porcentaje real del CSS (C1)
- **refactor-equivalente** — Run.svelte delega en serverFailureOf/suggestedPortFor sin cambiar textos ni roles; orden de bandas segun D5 (C1)

### Errores

- **aserto-debil** — banda_entre_barra_y_cuerpo no distingue la posicion previa (alerta tras el panel de perfil): falta comprobar que precede al complementary Perfil (C1)

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 1 | aba83a0437197f539 | verde | APPROVED |

### Resúmenes

- C1 · developer · T6 plan 017: Run.svelte en div.run > RunBar, RunNotices, div.run-body (consola, perfil); CSS de altura completa y apilado a 43,5rem en run.css.
- C1 · reviewer · T6 aprobada; div.run > RunBar, RunNotices, div.run-body (consola, perfil) y CSS de altura/apilado en run.css; gate verde, CA1 verificado

### Decisiones

- **fuera-de-alcance-respetado** — App.svelte, navigation.ts, sus tests y .shell/nav/main de app.css sin cambios frente a main (C1)
- **tdd-verificado-por-mutacion** — vista_raiz_run y consola_antes_que_el_perfil fallan con la estructura de T5 (sin .run y perfil antes que consola); los de theme.test fallan sin las reglas (C1)

### Errores

- **aserto-debil** — minor: vista_sin_style no discrimina por construcción (guardia CSP); align-items: stretch redundante y scrollbar-gutter en el @container no pedidos por D8 (C1)
