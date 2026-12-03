---
schema: memoria-plan/2
plan: 015-biblioteca-tarjetas
estado: cerrado
---

# Memoria del plan 015-biblioteca-tarjetas

## Patrones del plan

### Decisiones

- **aserto-por-identidad** — aserto sobre la propiedad .inert aceptado: Svelte asigna inert como propiedad (DOM_BOOLEAN_ATTRIBUTES) y en WebView2/WKWebView se refleja como atributo (T2, T3, T4, T5, T6, T7)
- **csp-estricta** — Panel sin style= y CSS solo con tokens y color-mix; panel_sin_style lo cubre (T2, T4)
- **fuera-de-alcance-respetado** — la corrección de sangría del import (#181) se acepta por trivial; el orden alfabético sigue en #181 (T1, T2, T3, T4, T6)
- **limitacion-documentada** — CA10 y CA11 (parte manual), incluido el retorno del foco al cerrar el panel, se aceptan por comprobación manual del usuario anotada en el plan (T7, T8)
- **refactor-equivalente** — Library.svelte solo reordena el marcado (cabecera, directorio, scroll); load/reveal/remove y oyentes intactos (T5, T6)

### Errores

- **aserto-debil** — biblioteca_reglas_clave_no_se_pisan no quita comentarios del selector (ruleBody sí): una redefinición precedida de /* */ pasaría sin detectarse (minor) (T2, T6)
- **condicion-sin-test** — si el modelo desaparece con el panel abierto, el foco cae en body y trigger queda apuntando a un nodo desmontado (minor, sin issue) (T7)
- **formato-manual** — minor: Library.svelte:12 import con sangría de 4 espacios y LibraryCard importado fuera del orden alfabético (T5)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | a139b11dce98df4fc | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | a679b64bf233e845f | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | a1357cc8b56b83c2e | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | ac655a7e4a3750939 | verde | APPROVED |

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | a259d9d1c43b5edf5 | verde | APPROVED |

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | aea3015b52d2d83db | verde | APPROVED |

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | a0019897562c10e68 | verde | APPROVED |

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 0 | a9c4e9774b9269e6e | verde | APPROVED |
