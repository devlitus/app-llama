---
schema: memoria-plan/2
plan: 013-sin-instalador-macos-en-pr
estado: cerrado
---

# Memoria del plan 013-sin-instalador-macos-en-pr

## Patrones del plan

### Decisiones

- **fuera-de-alcance-respetado** — el diff solo marca las casillas de T2 y añade la línea de resultado; ci.yml sin cambios respecto a main (T1, T2)
- **limitacion-documentada** — macOS solo se empaqueta en tags v*; queda en docs/empaquetado.md y la expresión solo se ejerce de verdad en la PR (T2) (T1)
- **refactor-equivalente** — la rama no-PR de la matriz es idéntica a la include estática anterior; ningún paso, disparador ni secreto cambia (T1)

### Errores

- (ninguno)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-02 | 1 | a894607a04a922f75 | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-02 | 0 | a793af7050e333902 | verde | APPROVED |
