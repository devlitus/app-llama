---
schema: memoria-plan/2
plan: 008-ejecucion-servidor
estado: abierto
---

# Memoria del plan 008-ejecucion-servidor

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a2132748be68f9acf | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 perfil de modelo (tipos, defaults, validate) en config/profile.rs con 24 tests, gate verde
- C1 · reviewer · T1 perfil de modelo conforme al plan; 24 tests de la tabla presentes, gate verde; solo menores

### Decisiones

- **aritmetica-u128-sin-desborde** — block_count+1 con saturating_add y ctx máximo u32::MAX si falta context_length (C1)
- **fuera-de-alcance-respetado** — los rangos y defaults siguen T1.3 y la decisión 3 al pie de la letra; NaN e infinito en temperature/top_p dan error (C1)

### Errores

- **condicion-sin-test** — sin test los topes batch_size>65536, temperature>2.0, top_p<0 ni los límites aceptados ctx==context_length y plantilla de 64 caracteres (menor) (C1)
- **limitacion-documentada** — context_length<128 (o 0 por metadatos corruptos) produce un default_profile que validate rechaza y ningún ctx_size válido (menor, diseño del plan) (C1)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | ab01387a5ae36c17f | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 almacén de perfiles ProfileStore sobre json_file con 14 tests, gate verde
- C1 · reviewer · T2 ProfileStore sobre json_file revisado; 14 tests, gate verde, sin blocker ni major

### Decisiones

- **refactor-equivalente** — save/remove clonan el fichero, persisten y solo entonces sustituyen la copia en memoria (C1)
- **renombrado-final-atomico** — persistir antes de tocar la memoria; el test de fallo al guardar caza el orden inverso pese a no haber TDD en rojo (C1)

### Errores

- **condicion-sin-test** — minor: #[serde(default)] de ProfilesFile (profiles.rs:15) sin test que lo ejerza (C1)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a6e352bd5987ab91b | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 implementada: build_args y endpoint_url en server/args.rs con 11 tests, gate verde
- C1 · reviewer · T3 aprobada; build_args y endpoint_url fieles al plan, 11 tests de la tabla con asertos exactos, gate verde

### Decisiones

- **fuera-de-alcance-respetado** — push_pair con Into<OsString> para que la ruta del modelo sea un solo argumento sin pasar por texto (C1)
- **refactor-equivalente** — imports del modulo de tests redundantes con use super::* aceptados como minor, sin cambio de comportamiento (C1)

### Errores

- (ninguno)
