---
schema: memoria-plan/2
plan: 021-endurecer-push-guard
estado: cerrado
---

# Memoria del plan 021-endurecer-push-guard

## Patrones del plan

### Decisiones

- **analizador-null-ante-duda** — && entre comillas deja el prefijo sin cerrar y el parser devuelve null; # y $' tambien dan null y la orden queda intacta (T1, T2, T5, T6)
- **condicion-sin-test** — la rama invalida esta fijada por tests de expansion, politica y hook, incluida la sobreaproximacion (T2, T5)
- **fuera-de-alcance-respetado** — solo && como separador; ; y || siguen intactos, push-guard.mjs sin tocar. (T1, T2, T3, T6)
- **limitacion-documentada** — hash -p o PATH= antes de cat ya se despojaban con salto de linea en HEAD; && no añade hueco nuevo (T1, T2, T4, T6)
- **refactor-equivalente** — readGlobalOptions separa inlineConfigured y envReferenced; la relajacion de #23 queda solo para -c (T1, T2)
- **tdd-verificado-por-mutacion** — los dos tests de denegación fallan con el push-guard previo a T1 (3208499) y pasan con HEAD (T1, T2, T3)

### Errores

- **alias-sin-palabra-alias** — asignar el alias en BASH_ALIASES y usarlo en la línea siguiente permite un push forzado o a main, también en el hook real (#240) (T1 · #240)
- **aserto-debil** — la sonda de #242 llegaba a legacyPushVerdict por parseo nulo (barra invertida en comillas dobles), no por MAX_NESTING (#242) (T2 · #242)
- **condicion-sin-test** — La rama de MAX_NESTING no tenía test y era alcanzable con bash -c con espacios escapados (#242). (T2 · #242)
- **contexto-anidado-perdido** — GIT_CONFIG asignado en la orden no se propaga a checkNestedWord; una shell anidada con alias sin push se permite #241 (T2 · #241)
- **limitacion-incompleta** — minor: la línea de R5 omite HOME/XDG_CONFIG_HOME y el upstream ya configurado de la lista del plan. (T4)
- **profundidad-maxima-permisiva** — cinco niveles de bash -c o una palabra final con comentario al agotar MAX_NESTING se permiten en el hook real #242 (T2 · #242)
- **reserva-sin-test** — la rama de MAX_NESTING se declaro inalcanzable sin probarla; si se alcanza y carece de test #242 (T2 · #242)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-09 | 1 | a8a9fa5d2a2e198cf | verde | CHANGES_REQUESTED |
| 2 | 2026-12-09 | 1 | a78fb2dc21a3d9a26 | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-09 | 1 | aa4d13b5fd3eb4c64 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-09 | 1 | a8b3de3d92502af0d | verde | CHANGES_REQUESTED |
| 3 | 2026-12-09 | 1 | ab29988f77521887a | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-10 | 1 | aeba8c5820ec7ecd1 | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-10 | 1 | a1311ac3f8bc1ae30 | verde | APPROVED |

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-10 | 1 | a4283fd42a5ba0e71 | verde | APPROVED |

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-10 | 1 | a5dd7f39ec9c9a40a | verde | APPROVED |
