---
schema: memoria-plan/2
plan: 039-eliminar-chat
estado: cerrado
---

# Memoria del plan 039-eliminar-chat

## Patrones del plan

### Decisiones

- **aserto-por-identidad** — ipc_comandos_retirados_no_existen exige assert_eq con "Command X not found" por comando (T2, T3)
- **fixture-ampliado** — el mock de app_no_invoca_comandos_retirados añade runtime_*, hf_token_status y app_info para que Ajustes no rechace; no debilita la aserción (T1)
- **fuera-de-alcance-respetado** — no se tocan planes cerrados, docs/architect ni chat_template; la plantilla de chat del modelo sigue documentada (T1, T2, T3, T4, T5, T6)
- **limitacion-documentada** — history.db* antiguos no se borran (D2); MVP y checklist explican que pueden quedar y se borran a mano (T6)
- **refactor-equivalente** — la correccion solo reformatea el comentario y no quedan referencias a RunningServerInfo (T4)

### Errores

- **comentario-sin-reflujo** — minor: cabecera de ui/src/lib/server/types.ts linea 3 queda en 163 caracteres frente a ~98 del resto, sin reflujo tras quitar el nombre del test (T4)
- **dependencia-huerfana** — Cargo.toml:17 reqwest features json y stream quedan sin uso tras borrar chat (minor, fuera de alcance) (T5)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a88640f8df08fa1e7 | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | ae8fc1ce2912bf355 | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | acb1d4a403949c950 | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | af67741351733acfa | verde | APPROVED |
| 2 | 2026-12-16 | 1 | ad8e8626dfb648763 | verde | APPROVED |

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | ab6d754992704e2ca | verde | APPROVED |
| 2 | 2026-12-16 | 1 | a3cd34793b1b84735 | verde | APPROVED |

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a3174e18a0e9fa52d | verde | APPROVED |
