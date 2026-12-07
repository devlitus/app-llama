---
schema: memoria-plan/2
plan: 019-ajustes-subnavegacion
estado: cerrado
---

# Memoria del plan 019-ajustes-subnavegacion

## Patrones del plan

### Decisiones

- **aserto-por-identidad** — El test de App comprueba el remontaje por el orden de comandos IPC: el segundo library_list va despues de library_set_models_dir y falla si Biblioteca no se remonta (T1, T2, T3, T4, T5, T6, T7)
- **deuda-aceptada-usuario** — los minors del ciclo 1 (radioNames, ámbito del texto de progreso, condición redundante) se aplazan a issues (T5)
- **fuera-de-alcance-respetado** — CA11 verificado sobre toda la rama: sin cambios en crates, src-tauri, App.svelte ni navigation.ts; App.test.ts solo añade el test previsto (T2, T3, T4, T5, T6, T7, T8)
- **limitacion-documentada** — T8.6 (CSP en build debug) no se hizo; queda sin marcar y justificada en Resultado, CA10 ya lo cubren los tests *_sin_style y sin_hex_fuera_de_root (T3, T4, T8)
- **refactor-equivalente** — Borrar directorio_antes_de_la_lista y cambiar_el_directorio_recarga_la_lista esta justificado: su garantia pasa a biblioteca_sin_directorio_de_modelos y al test de App (T2, T5, T7)

### Errores

- **aserto-debil** — campo_de_token_tactil no comprueba border-radius: var(--radius-sm) (exigido en T6.2) ni flex: 1 1 14rem; minor, sin issue. (T3, T4, T5, T6 · #222)
- **clave-each-duplicada** — each de hardwareChips con clave por texto lanza each_key_duplicate con dos GPU iguales, también en producción #222 (T5 · #222)
- **fixture-rigido** — resumen_gestionado_sin_backend estrecha tipos con un throw porque managed() no admite backend null (minor) (T2)
- **refactor-equivalente** — no-null ! en Settings.svelte:51,57 evitable con {@const dot = dots[section.id]} (minor) (T4)
- **reserva-sin-test** — .settings-panel button min-height 44px, .settings-sidebar h1 y cabecera de sección sin aserto en theme.test.ts (minor, el plan no lo exige en T3) (T3)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-07 | 1 | abeb349f1ce63a1e2 | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-07 | 1 | a02c48b9c266d2e4b | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-07 | 1 | a074e035e2d6e6020 | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-07 | 1 | a4b35a6030c72efd0 | verde | APPROVED |

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-07 | 1 | afb84f0337e646dbd | rojo | CHANGES_REQUESTED |
| 2 | 2026-12-07 | 1 | ab47f9d488b99582f | verde | APPROVED |

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-07 | 1 | a20e30df6570c80f7 | verde | APPROVED |

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-07 | 1 | a64c45303bb92b5ed | verde | APPROVED |

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-07 | 0 | ac8fb099d496a2250 | verde | APPROVED |
