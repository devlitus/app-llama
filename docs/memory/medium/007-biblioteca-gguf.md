---
schema: memoria-plan/2
plan: 007-biblioteca-gguf
estado: abierto
---

# Memoria del plan 007-biblioteca-gguf

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | ac7cf3d0a95a7e8b9 | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 lector binario acotado ByteReader, GgufError y GgufBuilder de test en core/gguf
- C1 · reviewer · T1 aprobada; ByteReader acotado, GgufError y GgufBuilder cumplen subtareas y los 12 tests de la tabla, gate verde

### Decisiones

- **deuda-aceptada-usuario** — el builder sin sobrescritura de magic/version/contadores se difiere a T2, donde lo exigen sus tests (C1)
- **limitacion-documentada** — se acepta test_support como pub mod bajo cfg(test) en vez de pub(crate): no sale del crate y evita allow(dead_code) hasta que T2 use el builder (C1)

### Errores

- **codigo-muerto** — minor: varios metodos del builder y del lector (set_endian, remaining, read_i8/i16/i64/f32/f64, tensor, tensor_data, big_endian) aun sin uso ni test; deben cubrirse en T2-T4 (C1)
- **condicion-sin-test** — minor: la garantia "sin reservar 100 bytes" de string_mas_largo_que_el_resto_es_truncated solo se asegura por estructura (ensure_available antes del vec), sin aserto (C1)
