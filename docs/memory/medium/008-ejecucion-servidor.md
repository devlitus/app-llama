---
schema: memoria-plan/2
plan: 008-ejecucion-servidor
estado: cerrado
---

# Memoria del plan 008-ejecucion-servidor

## Patrones del plan

### Decisiones

- **aritmetica-u128-sin-desborde** — rango en u32 con map_while y u16::try_from evita desbordar en 65535; cubierto por no_desborda_en_65535 (T1, T7)
- **aserto-por-identidad** — la lista PortBusy/BinaryNotFound/SpawnFailed coincide exactamente con ensure_port_is_free y fail_spawn; AlreadyRunning, NoRuntime, ModelNotReady, UnknownModel e Io no tocan el estado (T4, T6, T11, T12, T13, T14)
- **condicion-sin-test** — stop_in_progress se mantiene a través de await, pero solo stop lo toma y el orden es siempre stop_in_progress->inner: sin interbloqueo ni bloqueo de state/logs/running/start (T10)
- **consola-oculta-compartida** — hide_console_async reexportado pub(crate) desde runtime y reutilizado (T8)
- **csp-estricta** — sin estilos en linea; stderr diferenciado por clase CSS (T14)
- **deuda-aceptada-usuario** — los minor previos (numericos, aria-describedby, badge, selector durante guardado) van a la issue de menores (T6, T11, T14)
- **fuera-de-alcance-respetado** — No se tocaron los demás minors ni el plan; el botón se oculta con draft null y se desactiva mientras se guarda. (T1, T3, T4, T5, T6, T8, T9, T10, T11, T12, T14)
- **limitacion-documentada** — T15.7 opcional y condicional sin modelo dividido se acepta sin verificar; CA14 en macOS queda para la CI de la PR (T5, T7, T8, T9, T10, T11, T12, T13, T14, T15)
- **limite-incluye-elipsis** — Se acepta que max_line_bytes cuente los 3 bytes de la elipsis (T6)
- **refactor-equivalente** — el store vacia la vista al recibir Starting (coherente con el clear del backend y con CA9); Limpiar vista usa clearView sin IPC (T2, T3, T4, T8, T10, T11, T12, T13, T14)
- **renombrado-final-atomico** — persistir antes de tocar la memoria; el test de fallo al guardar caza el orden inverso pese a no haber TDD en rojo (T2)

### Errores

- **aserto-debil** — log_hydrate_reemplaza quedo sin contenido tras eliminar hydrateLogs (descarta el primer resultado y no comprueba nada sobre el) (T5, T6, T7, T10, T13 · #121)
- **codigo-muerto** — comentario de shutdown_blocking atribuye a kill_on_drop una red que no actua al salir (el runtime estatico no se destruye) (T4, T10, T12)
- **condicion-sin-test** — #127 la condición serverFailure === null descartaba fallos previos al supervisor con un Error antiguo (T1, T2, T4, T6, T7, T9, T10, T11, T12, T13, T14 · #117, #124, #126, #127)
- **deteccion-puerto-incompleta** — bind solo en 127.0.0.1 da libre si otro proceso escucha en 0.0.0.0 (Windows/macOS); rompe CA7, #117 (T7 · #117)
- **fixture-distinto-del-plan** — T15.1 usó un modelo de 7,4 GB en vez del ≤ 1 GB previsto y CA6 figura en Cubre sin subtarea manual (menor) (T8, T10, T11, T13, T15)
- **hidratacion-pisa-eventos** — start() sustituye state/lines con el snapshot y pierde log o estado Ready recibidos durante el invoke; fusionar como DownloadsStore #124 (T13 · #124)
- **limitacion-documentada** — la doc de transition no explica desde que estados se admite Fail (T1, T5)
- **limite-incumplido** — con max_line_bytes < 3 la línea truncada mide 3 bytes y supera el máximo (minor) (T6)
- **reexport-ausente** — mod.rs no reexporta LogBuffer/LogLine/Stream a diferencia de args, health y state (minor) (T6)
- **reloj-real-en-test** — fake_ignorando_kill_no_termina usa tokio::time::timeout de 50 ms real (process.rs:210); usar now_or_never de futures-util (T8)
- **reserva-sin-test** — Usar puerto N no hace nada si no hay modelo elegido (draft null) y solo rellena el campo sin guardar (T10, T14 · #121)
- **safety-sin-comentario** — unsafe mem::zeroed() del test job_se_crea_con_kill_on_close sin comentario SAFETY, contra T9.3 (minor) (T9)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a2132748be68f9acf | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | ab01387a5ae36c17f | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a6e352bd5987ab91b | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a5445bd3942f9f55a | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | aab0a73299720e0e7 | verde | APPROVED |

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | ad67c046db658eb12 | verde | APPROVED |

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | ab4b8c978bae48560 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | a8094d1e1fd65ca47 | verde | APPROVED |

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a396563fc29f6fec2 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | aef0e664ca09f9773 | verde | APPROVED |

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a3dc27c478dd48551 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | accc0dfb1d51bd376 | verde | APPROVED |

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a3e267f4490b34314 | verde | APPROVED |

## T10

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a6524b6fbb0550d6d | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | a3b9b88bfde851a0d | verde | APPROVED |

## T11

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a8cb445bb4a61bee1 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | adcea1f02effbcde8 | verde | APPROVED |

## T12

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | ade7b7f9fec99ebc4 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | a0c61bf6875baaaba | verde | APPROVED |

## T13

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a6ea2ec17b2f6358f | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | a4cd799bf23357d45 | verde | APPROVED |

## T14

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a652b8def1b601d87 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 2 | ab2f8105fd96a44a1 | verde | CHANGES_REQUESTED |
| 3 | 2026-11-29 | 1 | a544e788ee9d810d7 | verde | APPROVED |

## T15

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 0 | af2375f90406958cc | verde | APPROVED |
