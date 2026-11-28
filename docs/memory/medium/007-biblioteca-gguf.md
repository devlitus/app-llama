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

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-28 | 1 | a3f30bfebad09ae75 | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 cabecera GGUF (endianness por versión, cotas de contadores) y metadatos KV con salto de arrays; builder ampliado
- C1 · reviewer · T2 aprobada; cabecera con endianness por version, cotas de contadores y metadatos KV con salto acotado de arrays, tests del plan cubiertos y gate verde

### Decisiones

- **deuda-aceptada-usuario** — hallazgos de T1 atendidos: builder con magic/version/contadores falsos, metodos del lector ya usados y test de longitud u64::MAX sin reserva (C1)
- **limitacion-documentada** — truncar_en_cada_offset_devuelve_error solo hasta el fin de metadatos en T2: mas alla header+metadata son validos; T3/T4 lo amplian (C1)
- **refactor-equivalente** — cota tensor_count = restantes/32 es la correcta (8+4+8+4+8 con n_dims>=1); el Contexto del plan (linea 70) dice 28 y debe corregirse (C1)

### Errores

- **condicion-sin-test** — minor: ningun test fija el limite de las cotas (13 y 32); cambiar 32 por 28 o 13 sigue en verde; falta caso count = restantes/min aceptado y +1 rechazado (C1)
- **fixture-distinto-del-plan** — minor: tensor_count_imposible_es_corrupt adelanta a header.rs un test que el plan asigna a T3 con otra entrada (1_000_000 y 64 bytes); T3 debe evitar el nombre duplicado o ajustar el plan (C1)
