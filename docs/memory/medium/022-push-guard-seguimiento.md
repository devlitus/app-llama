---
schema: memoria-plan/2
plan: 022-push-guard-seguimiento
estado: abierto
---

# Memoria del plan 022-push-guard-seguimiento

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-10 | 1 | a67a5b65797e4be18 | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 plan 022: legacyPushVerdict y fallbackPushVerdict normalizan comillas y barras como plainWord; 5 tests nuevos en rojo y luego en verde
- C1 · reviewer · T1 plan 022 aprobada; legacyPushVerdict y la reserva normalizan con plainWord, gate verde, CA1-CA5 cubiertos y verificados por mutacion

### Decisiones

- **aserto-por-identidad** — las sondas de #243 fijan parseCommandList(stripDataHeredocs(sonda)) === null dentro del test (C1)
- **limitacion-documentada** — un cuerpo de gh que cita la sonda con comillas partidas y la rama protegida se niega ahora; misma clase que citar el push literal, ya negado (C1)
- **refactor-equivalente** — plainWord movida antes de legacyPushVerdict y reutilizada, sin tocar las regex LEGACY_* (C1)
- **tdd-verificado-por-mutacion** — revertir la normalizacion en una copia hace fallar los 5 tests nuevos de push-guard y push-hook (C1)

### Errores

- **limitacion-documentada** — preexistente: orden no analizable con un slug que contiene la palabra del subcomando y la rama protegida se niega; minor sin issue (C1 · #243)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-10 | 1 | a3c0b187dd4604a20 | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 plan 022: orden no analizable con push se juzga también por la rama actual (PROTECTED en main/master/vacía/null).
- C1 · reviewer · T2 plan 022 aprobada; unparsableVerdict consulta la rama solo si la regla anterior permite y ve un envio; CA6 cubierto y verificado por mutacion.

### Decisiones

- **analizador-null-ante-duda** — la rama solo se consulta si la regla anterior permite y LEGACY_PUSH coincide sobre el texto normalizado. (C1)
- **aserto-por-identidad** — las sondas implícitas verifican parseCommandList(...)===null para asegurar que pasan por unparsableVerdict. (C1)
- **deuda-aceptada-usuario** — en la rama protegida se niega toda orden no analizable que cite un envio, incluido el slug del guard (clase de #250), coste aceptado en la decision 2. (C1)
- **tdd-verificado-por-mutacion** — los tests nuevos fallan con el codigo previo y al quitar la guarda el test de no consultar la rama lo detecta. (C1)

### Errores

- **condicion-sin-test** — solo menores: recalculo duplicado de la regex y falso positivo del slug del guard en rama protegida sin test. (C1)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-10 | 1 | a287431285fc52884 | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 (#246) aserto TO_MAIN en push_heredoc_tras_cd_a_interprete_negado y splitChainedPrefix pasa a lastChainedCommand (string|null). Ficheros: scripts/lib/push-guard.test.mjs, scripts/lib/shell-heredoc.mjs
- C1 · reviewer · T3 aprobada; aserto TO_MAIN en heredoc tras cd a interprete y lastChainedCommand devuelve solo el consumidor

### Decisiones

- **aserto-por-identidad** — verificado con sonda aparte que las 2 sondas dan motivo main/master y no forzado, el aserto discrimina (C1)
- **refactor-equivalente** — lastChainedCommand conserva las tres salidas (sin &&, prefijo invalido null, consumidor tras el ultimo &&); el unico llamador solo leia consumer (C1)
- **tdd-verificado-por-mutacion** — con FORCE esperado el test falla (48 pass, 1 fail); con TO_MAIN pasa (C1)

### Errores

- (ninguno)

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-10 | 1 | a08dfbff9cc8486c8 | verde | APPROVED |

### Resúmenes

- C1 · developer · T4 del plan 022: completada la línea Limitación de R5 con HOME/XDG_CONFIG_HOME y upstream (#247)
- C1 · reviewer · T4 aprobada: el paréntesis de la Limitación de R5 añade HOME/XDG_CONFIG_HOME y el upstream ya configurado, literal a la decisión 4; gate verde

### Decisiones

- **fuera-de-alcance-respetado** — el diff con seguimiento solo toca docs/GOVERNANCE.md; skills y skills-lock.json quedan para T5 (C1)
- **limitacion-documentada** — T4.2 no aplica porque T2 se hizo con OK del usuario (decisión 2 y pregunta abierta 1); el resto de la línea de R5 queda intacto (C1)

### Errores

- **memoria-ficheros-inexactos** — la memoria corta del developer lista como cambiados los ficheros de T5 (.claude/skills/, skills-lock.json), que no son de T4 (minor) (C1)
