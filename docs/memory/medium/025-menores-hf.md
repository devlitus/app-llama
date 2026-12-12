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

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-12 | 1 | a4aa0c1d67eaa8afd | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 del plan 025: cerrojo token_write, llavero en spawn_blocking (with_store), delete_token async, docs y tests; gate verde.
- C1 · reviewer · T2 aprobada: cerrojo token_write, llavero via spawn_blocking con JoinError a Secret, delete_token async y fallo del almacen documentado; gate verde

### Decisiones

- **fuera-de-alcance-respetado** — get de HfService::new sigue sincrono segun D2; cancelacion de save_token a mitad de spawn_blocking no aplica a comandos Tauri (C1)
- **refactor-equivalente** — GatedStore con oneshot de tokio y PanickingStore armable son desviaciones validas: evitan bloquear el runtime y el get sincrono de new (C1)
- **tdd-verificado-por-mutacion** — delete_espera reforzado con spawn_blocking por iteracion es determinista con cerrojo (el lock lo retiene save hasta liberar) y detecta su ausencia (C1)

### Errores

- (ninguno)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-12 | 1 | a3fa9ee5ddf02d571 | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 recorte del token igual en UI y Rust (trim_token / trimToken, BOM y NEL), cierra #58
- C1 · reviewer · T3 recorte comun del token (trim_token/trimToken con BOM y NEL) correcto, CA5 cubierto, gate verde

### Decisiones

- **fuera-de-alcance-respetado** — docs/architect queda fuera del diff de la tarea; la sesion del developer lo lista por error, sin efecto en el codigo (C1)
- **refactor-equivalente** — conjuntos JS (\s + U+0085) y Rust (is_whitespace + U+FEFF) verificados enumerando U+0000..U+10FFFF: 26 puntos de codigo identicos (C1)

### Errores

- (ninguno)

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-12 | 2 | a111af9bda9db0457 | verde | APPROVED |

### Resúmenes

- C1 · developer · T4 plan 025 (#65, #89): parse_split_suffix privada, strip_split_suffix usa parse_valid_split_suffix y tests de split total 0, sha 62/66 hex, mayusculas y revision.
- C1 · developer · T4 plan 025 (#65, #89): parse_split_suffix privada, strip_split_suffix usa parse_valid_split_suffix y tests de split total 0, sha 62/66 hex, mayusculas y revision.
- C1 · reviewer · T4 plan 025 (#65, #89) aprobada en ciclo 1: parse_split_suffix privada, strip_split_suffix con parse_valid_split_suffix y tests de total 0, sha 62/66 y revision 40 mayusculas/41 hex; gate verde (Tests UI dio un fallo intermitente en la primera pasada, ajeno a T4).

### Decisiones

- **refactor-equivalente** — strip_split_suffix con parse_valid_split_suffix no cambia extract_quant: las piezas NNNNN y of nunca son tokens de cuantizacion, incluido el caso prefijo vacio. (C1)
- **tdd-verificado-por-mutacion** — el developer anota mutaciones en sha y revision que rompen los tests nuevos. (C1)
- **validacion-hex-estricta** — sha256 en mayusculas sigue aceptado por decision del usuario y queda fijado por unit_request_sha_mayusculas_valido. (C1)

### Errores

- (ninguno)

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-12 | 1 | afd71f0d3b60c87b7 | verde | APPROVED |

### Resúmenes

- C1 · developer · T5 tests de view-model renombrados según plan 012, casos de #164 y #166 añadidos; gate verde.
- C1 · reviewer · T5 aprobada; nombres y datos de splitRepoId, resultSubtitle y searchRowLabel iguales al plan 012, casos de memoryUsage de #166 presentes, gate verde.

### Decisiones

- **aserto-por-identidad** — los nombres y literales de los tests coinciden uno a uno con la tabla de T2 del plan 012 y la de T5 del plan 025. (C1)
- **refactor-equivalente** — quitar memory_usage_unified (gpu = ram) no pierde cobertura: memory_usage_unified_usa_la_gpu, con gpu distinta de ram, discrimina más. (C1)
- **tdd-verificado-por-mutacion** — ceil por round, base unificada ram, unified sin gpu_bytes, split sin lados vacíos y sin Restringido fallan los tests nuevos. (C1)

### Errores

- **desviacion-no-declarada** — minor: el developer quitó memory_usage_unified, que está en la tabla del plan 012, sin anotarlo como desviación; el plan 025 no dice que lo sustituya. (C1)
