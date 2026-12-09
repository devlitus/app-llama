---
schema: memoria-plan/2
plan: 021-endurecer-push-guard
estado: abierto
---

# Memoria del plan 021-endurecer-push-guard

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-09 | 1 | a8a9fa5d2a2e198cf | verde | CHANGES_REQUESTED |
| 2 | 2026-12-09 | 1 | a78fb2dc21a3d9a26 | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 plan 021 (#22): alias opaco por regla textual sobre toda la orden; tests nuevos, gate verde.
- C1 · reviewer · regla textual de alias correcta para los CA de T1 y gate verde, pero BASH_ALIASES define alias sin la palabra alias y evita R5
- C2 · developer · Ciclo 2 de T1, la definicion de alias cubre el array especial de bash y el literal duplicado queda unificado.
- C2 · reviewer · ciclo 2 de T1, #240 resuelto (array especial de alias opaco, verificado con el hook real) y literal GIT_TEXT unificado; gate verde

### Decisiones

- **analizador-null-ante-duda** — el array especial de alias se trata como definicion de alias si la orden menciona el binario (#240) (C2)
- **fuera-de-alcance-respetado** — variables como subcomando, funciones con argumentos posicionales y globs caen en el analizador null y la regla anterior: limitación de construcción en tiempo de ejecución, no hallazgo (C1)
- **limitacion-documentada** — la palabra de definicion partida por una expansion vacia pasa, igual que el binario partido ya hoy: construccion en tiempo de ejecucion aceptada en el plan (C2)
- **refactor-equivalente** — isNestedPush reutiliza GIT_TEXT, una sola copia del literal (C1, C2)
- **tdd-verificado-por-mutacion** — sondas con el array especial, declare -A, opcion --, continuacion de linea y comillas partidas dan codigo 2 en guard-shell real (C1, C2)

### Errores

- **alias-sin-palabra-alias** — asignar el alias en BASH_ALIASES y usarlo en la línea siguiente permite un push forzado o a main, también en el hook real (#240) (C1 · #240)
