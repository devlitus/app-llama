---
schema: memoria-plan/2
plan: 036-menores-ci-release
estado: cerrado
---

# Memoria del plan 036-menores-ci-release

## Patrones del plan

### Decisiones

- **aserto-por-identidad** — el error original se relanza tal cual si la restauración es completa; con fallo se envuelve con cause (T3)
- **fuera-de-alcance-respetado** — #188.2 sin tocar y la doc solo cambia la viñeta de notas de release (T1, T2)
- **limitacion-documentada** — CA8 ok: stderr con "fatal: malformed object name noexiste" una vez, exit 1. CA9 ok: desde C:/Users imprime version=99.0.0. (T2, T4)
- **refactor-equivalente** — check-release-tag usa ROOT como los otros scripts, sin modulo comun (D9) (T3, T4)
- **tdd-verificado-por-mutacion** — el rechazo de notes-out con guion tiene test con mensaje exacto y forma ./-n.md aceptada (T1, T2, T3, T4)

### Errores

- **condicion-sin-test** — fallo_al_restaurar_lo_informa falla en el último fichero y no prueba que se sigan restaurando los demás (D6.2) (T2, T3)
- **nombre-no-ingles** — minor: helper de test sinSeparador en español; los identificadores van en inglés (T1)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | ab05ad793c8c35612 | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | abcbc8c7e77011440 | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | ae2a38fdb3cc41a91 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-14 | 1 | aee3188cc7dbc6336 | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | a60c293746d957dc5 | verde | APPROVED |
