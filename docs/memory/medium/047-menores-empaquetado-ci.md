---
schema: memoria-plan/2
plan: 047-menores-empaquetado-ci
estado: cerrado
---

# Memoria del plan 047-menores-empaquetado-ci

## Patrones del plan

### Decisiones

- **aserto-por-identidad** — los tests de metadata pasan de Error a regex del mensaje exacto (T2, T3)
- **condicion-sin-test** — cubiertos el *? perezoso y los (?<!`) y (?!`) de cierre de CODE_SPAN_OR_LONE_RUN (T6)
- **fuera-de-alcance-respetado** — en el ciclo 2 solo cambia el fragmento de spctl autorizado; codesign -dv sigue en #336 (T7)
- **limitacion-documentada** — cambios de macOS en release.yml y docs sin probar en un Mac (D9 del plan 047) (T5, T7)
- **refactor-equivalente** — sinSeparador pasa a missingNulError sin otros cambios (#296) (T2, T5, T6)
- **tdd-verificado-por-mutacion** — quitar el diagnóstico de codesign, el de spctl o volver a -t install hace fallar su test (T3, T4, T5, T6, T7)

### Errores

- **condicion-sin-test** — sobreviven el emparejamiento codicioso (mención entre dos tramos) y el cierre dentro de una racha más larga (#297) (T6 · #297)
- **doc-desactualizada** — docs/empaquetado.md:117 sigue describiendo spctl -t install sobre el .dmg tras el cambio a la .app (T7)
- **menciones-comilla-suelta** — una comilla invertida sin pareja dejaba menciones sin escapar o mal emparejadas (#297) (T6 · #297)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-17 | 1 | a02cfd6be3f41fc9a | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-17 | 1 | a5078f9b2163fd6ce | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | abdeca4151bb30c7c | verde | APPROVED |

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | ac9fc8e0d32786161 | verde | APPROVED |

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | ae057d7f236ef80de | verde | CHANGES_REQUESTED |
| 2 | 2026-12-27 | 1 | adc38f45bd129ecec | verde | APPROVED |

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a3e2c368aca7d7754 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-27 | 1 | ae2607269542e9d1c | verde | APPROVED |
