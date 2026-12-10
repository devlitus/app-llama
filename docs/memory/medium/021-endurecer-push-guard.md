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

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-09 | 1 | aa4d13b5fd3eb4c64 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-09 | 1 | a8b3de3d92502af0d | verde | CHANGES_REQUESTED |
| 3 | 2026-12-09 | 1 | ab29988f77521887a | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 plan 021, --config-env estricto y analisis anidado de toda palabra que menciona el binario; tests rojos y luego verdes, gate verde
- C1 · reviewer · T2 cubre CA3 y CA4 con las sondas de #24 (rojo verificado contra HEAD) y el gate en verde, pero quedan dos bypass major del analisis anidado
- C2 · developer · T2 ciclo 2: envConfigured propagado al anidado, orden no analizable con config oculta es OPAQUE, falso positivo registrado, formato de test restaurado
- C2 · reviewer · T2 C2 corrige #241 y la sonda original de #242 con gate verde, pero al agotar MAX_NESTING cinco niveles o una palabra final no analizable siguen permitiendo el push a main
- C3 · developer · T2 ciclo 3: al agotar MAX_NESTING se niega (OPAQUE) toda palabra que mencione git salvo las inertes; test de profundidad máxima y falso positivo registrado.
- C3 · reviewer · ciclo 3 de T2; MAX_NESTING ya devuelve OPAQUE salvo palabra inerte, sondas de #242 negadas en el hook real, gate verde, 38/38

### Decisiones

- **analizador-null-ante-duda** — al agotar la profundidad solo la palabra inerte (una sola palabra sin comillas, escapes, $ ni redirecciones) conserva la regla anterior; no puede esconder otra orden (C2, C3)
- **condicion-sin-test** — la rama OPAQUE al agotar MAX_NESTING es alcanzable con cuatro niveles de bash -c escapados y no tiene test (C2)
- **fuera-de-alcance-respetado** — git config alias, include.path y GIT_CONFIG_GLOBAL siguen permitidos, pero son limitaciones aceptadas del plan; #243 tampoco cuenta (C2, C3)
- **limitacion-documentada** — el heredoc de datos tras cd y && no se despoja (preexistente en HEAD), fuera de T2 (C1)
- **refactor-equivalente** — readGlobalOptions separa inlineConfigured y envReferenced; la relajacion de #23 queda solo para -c (C1)
- **tdd-verificado-por-mutacion** — los 5 tests nuevos de config-env fallan contra el analizador de HEAD y pasan con T2 (C1)

### Errores

- **aserto-debil** — la sonda de #242 llegaba a legacyPushVerdict por parseo nulo (barra invertida en comillas dobles), no por MAX_NESTING (#242) (C2 · #242)
- **condicion-sin-test** — La rama de MAX_NESTING no tenía test y era alcanzable con bash -c con espacios escapados (#242). (C3 · #242)
- **contexto-anidado-perdido** — GIT_CONFIG asignado en la orden no se propaga a checkNestedWord; una shell anidada con alias sin push se permite #241 (C1 · #241)
- **profundidad-maxima-permisiva** — cinco niveles de bash -c o una palabra final con comentario al agotar MAX_NESTING se permiten en el hook real #242 (C1, C2 · #242)
- **reserva-sin-test** — la rama de MAX_NESTING se declaro inalcanzable sin probarla; si se alcanza y carece de test #242 (C2 · #242)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-10 | 1 | aeba8c5820ec7ecd1 | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 añade 3 tests e2e del hook de push (config-env opaco, alias con prefijo, flujo normal); verdes directamente.
- C1 · reviewer · T3 añade 3 tests e2e de guard-shell (config-env opaco, alias con prefijo, push a rama feature); cubren CA7 y el gate está en verde

### Decisiones

- **fuera-de-alcance-respetado** — solo se toca hooks-regression.test.mjs, sin código de producción (C1)
- **tdd-verificado-por-mutacion** — los dos tests de denegación fallan con el push-guard previo a T1 (3208499) y pasan con HEAD (C1)

### Errores

- (ninguno)

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-10 | 1 | a4283fd42a5ba0e71 | verde | APPROVED |

### Resúmenes

- C1 · developer · T5 hecha: bracketClass sustituye por . una clase de corchetes que no es regex válida; 6 tests nuevos en tres ficheros
- C1 · reviewer · T5 revisada: clase de corchetes invalida se sustituye por punto en bracketClass; gate verde y CA cubiertos en tres niveles

### Decisiones

- **analizador-null-ante-duda** — la clase invalida vale por cualquier caracter, superconjunto de lo que Bash puede casar; no abre huecos en R11 (C1)
- **condicion-sin-test** — la rama invalida esta fijada por tests de expansion, politica y hook, incluida la sobreaproximacion (C1)

### Errores

- (ninguno)

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-10 | 1 | a5dd7f39ec9c9a40a | verde | APPROVED |

### Resúmenes

- C1 · developer · T6 hecha: stripDataHeredocs despoja el heredoc de datos precedido de órdenes encadenadas con && (splitChainedPrefix).
- C1 · reviewer · T6 aprobada; el despojo tras && no abre huecos en R5 ni R11 (comillas, <<, tuberias, && tras cabecera, comentarios); gate verde

### Decisiones

- **analizador-null-ante-duda** — && entre comillas deja el prefijo sin cerrar y el parser devuelve null; # y $' tambien dan null y la orden queda intacta (C1)
- **fuera-de-alcance-respetado** — solo && como separador; ; y || siguen intactos, push-guard.mjs sin tocar. (C1)
- **limitacion-documentada** — hash -p o PATH= antes de cat ya se despojaban con salto de linea en HEAD; && no añade hueco nuevo (C1)

### Errores

- (ninguno)
