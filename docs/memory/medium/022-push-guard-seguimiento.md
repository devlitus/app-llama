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
