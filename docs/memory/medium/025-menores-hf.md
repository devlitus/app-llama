---
schema: memoria-plan/2
plan: 025-menores-hf
estado: abierto
---

# Memoria del plan 025-menores-hf

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-12 | 1 | ab42709e614432ef6 | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 plan 025: mocks estrictos (cursor), fixture del plan en #36, consts tras use, aserto de valor en with_token y helper closed_port_base compartido.
- C1 · reviewer · T1 plan 025 aprobada; mocks estrictos, fixture del plan 005, consts tras use, aserto por valor y closed_port_base común; gate verde.

### Decisiones

- **aserto-por-identidad** — search_next exige query cursor=abc y with_token compara expose() con raw_token(). (C1)
- **refactor-equivalente** — closed_port_base reutiliza download::test_support::closed_port; 0 TcpListener::bind en hf. (C1)
- **tdd-verificado-por-mutacion** — Mutadas search_next (URL sin cursor) y with_token (otro token): los tests nuevos fallan; restaurado. (C1)

### Errores

- (ninguno)
