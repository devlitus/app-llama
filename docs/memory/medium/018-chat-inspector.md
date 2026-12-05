---
schema: memoria-plan/2
plan: 018-chat-inspector
estado: cerrado
---

# Memoria del plan 018-chat-inspector

## Patrones del plan

### Decisiones

- **analizador-null-ante-duda** — parse_timings descarta timings invalidos (negativo, string, >u32, ms negativo/no finito) sin Err; cache_n presente pero no entero descarta el bloque entero, aceptable (T6)
- **aritmetica-u128-sin-desborde** — predicted_ms se redondea con f64::round a u64 tras filtrar finito y >= 0; los enteros se validan con u32::try_from. (T6)
- **aserto-por-identidad** — la alerta de arranque se comprueba con clase exacta "error-text chat-alert" y texto exacto del rechazo (T1, T2, T4, T8, T12)
- **condicion-sin-test** — contraste_sobre_el_inspector falla si desaparece el color-mix (NaN); los tonos de estado sobre el nuevo fondo no se prueban pero superan 4,5 con holgura (T10, T12)
- **csp-estricta** — sin style= en burbuja ni compositor; .visually-hidden sin overflow para respetar chat_overflow_acotado de T2 (T1)
- **deuda-aceptada-usuario** — T11 se da por verificada con la confirmación global del usuario, sin anotar resultado por zona de T11.7 (T9, T11)
- **fuera-de-alcance-respetado** — app.css, nav y marcado de ChatInspector/Composer/MessageBubble intactos; solo chat.css y la clase de la alerta en Chat.svelte (T3, T5, T8, T9, T10, T12)
- **limitacion-documentada** — El perfil admite step 0.05 y la etiqueta/deslizador redondean a un decimal (0.75 se ve "0,8 (perfil)"); sigue D10, minor (T1, T4, T6, T7, T10)
- **refactor-equivalente** — Sin sobrescritura el cuerpo es idéntico al de 009 por skip_serializing_if; cuerpo_incluye_muestreo_del_perfil sigue exigiendo JSON exacto. (T1, T2, T3, T5, T7, T9)
- **tdd-verificado-por-mutacion** — Tests escritos primero; rojo por no compilar (faltaban SamplingOverride, validate_override, InvalidSampling, max_tokens). (T5, T9)

### Errores

- **aserto-debil** — running_model_rechazo_deja_null parte de info null: un catch vacio tambien pasaria (minor) (T2, T5)
- **condicion-sin-test** — el botón Iniciar en Ejecutar con Stopping y Error no tiene test explícito; la implementación los cubre con !canChat (minor) (T2)
- **estilo-webkit-sin-radio** — minor: border-radius de .context-bar no se aplica en WebView2 porque ::-webkit-progress-bar pinta su propio fondo sin radio ni overflow hidden (T8)
- **tipo-amplio** — finish acepta Partial<Msg>, que deja sobrescribir id/role/content o poner timings undefined sin error de tipos (minor, sin caso actual) (T7)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-05 | 1 | af55ca2346cd426fc | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-05 | 1 | a3b59109917274f8d | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-05 | 1 | a1390d7f3b2935e82 | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-05 | 1 | a59e5caf5b9a82f6a | verde | APPROVED |

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-05 | 1 | a050886be9bc845e1 | verde | APPROVED |

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-05 | 1 | a80647c314f378f8b | verde | APPROVED |

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-05 | 1 | a56f0e5fe0e834715 | verde | APPROVED |

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-05 | 1 | a4a277dc3e1bf58c7 | verde | APPROVED |

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-05 | 1 | a2eb5f410de82111f | verde | APPROVED |

## T10

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-05 | 1 | aecdb4cff0e7ed1c0 | verde | APPROVED |

## T11

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-05 | 0 | a4f0dd208554d8d93 | verde | APPROVED |

## T12

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-05 | 1 | a21838d57620cd693 | verde | APPROVED |
