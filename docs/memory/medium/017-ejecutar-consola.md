---
schema: memoria-plan/2
plan: 017-ejecutar-consola
estado: cerrado
---

# Memoria del plan 017-ejecutar-consola

## Patrones del plan

### Decisiones

- **aserto-por-identidad** — tests de RunNotices discriminan (orden de alertas, clase, disabled, 0 alert en aviso de runtime); contraste lee el porcentaje real del CSS (T1, T5)
- **condicion-sin-test** — el hallazgo major del ciclo 1 (44px sin test) queda cerrado con consola_tactil sobre el selector exacto de run.css (T2)
- **csp-estricta** — CA10 manual confirmado por el usuario: 0 avisos de CSP al iniciar, parar, filtrar, desactivar seguimiento, copiar y guardar (T7)
- **fuera-de-alcance-respetado** — App.svelte, navigation.ts, sus tests y .shell/nav/main de app.css sin cambios frente a main (T2, T4, T6)
- **limitacion-documentada** — texto de la píldora en color de tono en vez de --color-text; contraste calculado >= 5,07 sobre la mezcla al 12 %, pero sin test (T2, T3)
- **refactor-equivalente** — Run.svelte delega en serverFailureOf/suggestedPortFor sin cambiar textos ni roles; orden de bandas segun D5 (T2, T3, T4, T5)
- **tdd-verificado-por-mutacion** — vista_raiz_run y consola_antes_que_el_perfil fallan con la estructura de T5 (sin .run y perfil antes que consola); los de theme.test fallan sin las reglas (T2, T6)

### Errores

- **aserto-debil** — minor: vista_sin_style no discrimina por construcción (guardia CSP); align-items: stretch redundante y scrollbar-gutter en el @container no pedidos por D8 (T3, T5, T6)
- **condicion-sin-test** — si profile_get falla, el panel queda en "Cargando perfil…" indefinidamente junto al alert (minor, hueco del plan) (T2, T4)
- **limitacion-documentada** — verificación manual sin evidencia adjunta (capturas o medidas); se acepta la confirmación del usuario (T4, T7)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 1 | af28a290f2f8807d8 | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 1 | a308076552d2e8487 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-04 | 1 | a9c81f5ed954bc6ce | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 1 | a7d3925fb2297ccee | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 1 | a5f29f645a6e1a721 | verde | APPROVED |

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 1 | ac6f35095b54b160c | verde | APPROVED |

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 1 | aba83a0437197f539 | verde | APPROVED |

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 0 | ae7803c73cb9f58ef | verde | APPROVED |
