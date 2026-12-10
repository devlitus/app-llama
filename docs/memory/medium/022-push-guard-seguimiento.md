---
schema: memoria-plan/2
plan: 022-push-guard-seguimiento
estado: cerrado
---

# Memoria del plan 022-push-guard-seguimiento

## Patrones del plan

### Decisiones

- **analizador-null-ante-duda** — la rama solo se consulta si la regla anterior permite y LEGACY_PUSH coincide sobre el texto normalizado. (T2)
- **aserto-por-identidad** — verificado con sonda aparte que las 2 sondas dan motivo main/master y no forzado, el aserto discrimina (T1, T2, T3)
- **deuda-aceptada-usuario** — cargo metadata confirmó el choque (101) con el Cargo.toml anidado; se añade exclude y pasa a 0 en el anidado y en la raíz. (T2, T5)
- **fuera-de-alcance-respetado** — plan-tracker queda fuera del commit; no aparece como ?? porque ya estaba en .git/info/exclude local desde el 2026-11-27, no por un cambio de T5. (T4, T5)
- **limitacion-documentada** — El subarbol code-analysis mantiene su .gitattributes text=auto eol=lf, que manda sobre el -text raiz; no hay CRLF en ningun fichero, asi que los blobs son byte a byte lo instalado. (T1, T4, T5)
- **refactor-equivalente** — lastChainedCommand conserva las tres salidas (sin &&, prefijo invalido null, consumidor tras el ultimo &&); el unico llamador solo leia consumer (T1, T3)
- **tdd-verificado-por-mutacion** — con FORCE esperado el test falla (48 pass, 1 fail); con TO_MAIN pasa (T1, T2, T3)

### Errores

- **condicion-sin-test** — solo menores: recalculo duplicado de la regex y falso positivo del slug del guard en rama protegida sin test. (T2)
- **limitacion-documentada** — preexistente: orden no analizable con un slug que contiene la palabra del subcomando y la rama protegida se niega; minor sin issue (T1 · #243)
- **memoria-ficheros-inexactos** — la memoria corta del developer lista como cambiados los ficheros de T5 (.claude/skills/, skills-lock.json), que no son de T4 (minor) (T4)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-10 | 1 | a67a5b65797e4be18 | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-10 | 1 | a3c0b187dd4604a20 | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-10 | 1 | a287431285fc52884 | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-10 | 1 | a08dfbff9cc8486c8 | verde | APPROVED |

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-10 | 1 | ad9a9d932959572f8 | verde | APPROVED |
