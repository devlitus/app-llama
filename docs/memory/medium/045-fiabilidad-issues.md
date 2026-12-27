---
schema: memoria-plan/2
plan: 045-fiabilidad-issues
estado: abierto
---

# Memoria del plan 045-fiabilidad-issues

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-17 | 1 | a61284c79daea90c3 | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 (#315) ClosedPort::reserve() con TcpSocket bind sin listen; 10 usos migrados; 20/20 ejecuciones de core --lib en verde; gate verde
- C1 · reviewer · T2 (#315) ClosedPort reserva el puerto con bind sin listen; 10 usos migrados con guard nombrado que vive hasta el final del test; gate verde

### Decisiones

- **aserto-por-identidad** — tests de ClosedPort comprueban ErrorKind exactos (ConnectionRefused, AddrInUse) y ningun guard se suelta antes de tiempo (_closed con nombre, sin let _ ni encadenado) (C1)
- **fuera-de-alcance-respetado** — sonda_puerto_cerrado de server/health no se toca, fuera del alcance de T2 (C1)
- **limitacion-documentada** — closed_port_base devuelve (ClosedPort, Url); los tests lo enlazan como _closed para que viva hasta el final (C1)
- **tdd-verificado-por-mutacion** — el rojo fue de compilacion al retirar closed_port; la tabla de tests de ClosedPort pasa tras implementar (C1)

### Errores

- (ninguno)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a232fd905b2994a5f | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 (#301): la búsqueda HF devuelve lo reunido y el cursor si falla una página posterior; 8 tests nuevos, 6 en rojo antes del cambio
- C1 · reviewer · T3 (#301) collect_visible conserva lo reunido y devuelve el cursor de la página fallida; CA4, CA5, CA6 y D2 cubiertos por 8 tests

### Decisiones

- **fuera-de-alcance-respetado** — el test inestable de la ficha es anterior a T3 y va en issue aparte, no bloquea la tarea (C1)
- **resultado-parcial-con-cursor** — sin visibles reunidos el error se propaga; con visibles se devuelve el cursor de la página fallida (D2) (C1)

### Errores

- **test-orden-peticiones-paralelas** — los tests de respaldo de la ficha asumen el orden de peticiones lanzadas con join!; fallo intermitente 3 de 30 (#338) (C1 · #338)

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a348dfb35cf36d4bc | verde | APPROVED |
| 2 | 2026-12-27 | 1 | ab8125755e5a5b60b | verde | APPROVED |

### Resúmenes

- C1 · developer · T4 (#96): variante FailureKind::UnexpectedStatus en core, runtime, IPC y UI; los estados HTTP no previstos ya no salen como error de red
- C1 · reviewer · UnexpectedStatus cumple D3, CA7, CA8 y CA9; gate verde y ningún consumidor de FailureKind sin tratar
- C2 · developer · T4 ciclo 2: UnexpectedStatus añadida a las listas de error_payload_download_codes y error_display_sin_token; gate verde
- C2 · reviewer · los dos minor del C1 quedan resueltos; UnexpectedStatus añadido a error_payload_download_codes y error_display_sin_token; gate verde

### Decisiones

- **fixture-ampliado** — los tests que enumeran FailureKind incluyen UnexpectedStatus; error.rs autorizado por el orchestrator (C2)
- **fuera-de-alcance-respetado** — error.rs no está en los ficheros de T4; tocarlo lo autorizó el orchestrator y solo cambia un test (C2)
- **limitacion-documentada** — una versión anterior de la app no lee una cola con la variante nueva; aceptado en D3 y aparta el fichero como .bak (C1)
- **tdd-verificado-por-mutacion** — rojo comprobado antes de implementar (core no compila, vitest falla en el mensaje); gate verde despues (C1)

### Errores

- **condicion-sin-test** — minor: error_payload_download_codes y error_display_sin_token enumeran todas las variantes de FailureKind y no incluyen UnexpectedStatus (C1)

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | a7aacccc4d075cda2 | verde | APPROVED |
| 2 | 2026-12-27 | 1 | a239df8d3b35a436f | verde | APPROVED |

### Resúmenes

- C1 · developer · T5 (#299): json_file guarda con write_atomic y load devuelve error si falla la copia .bak; 11 tests nuevos, 5 en rojo antes del cambio
- C1 · reviewer · T5 aprobada; json_file delega en write_atomic y propaga el fallo del .bak; CA10, CA11 y D4 cubiertos
- C2 · developer · ciclo 2 de T5, el test de schema distinto incluye value para depender solo de la comprobación de schema (#299)
- C2 · reviewer · ciclo 2 de T5, el minor del ciclo 1 queda corregido, sin hallazgos nuevos y gate en verde

### Decisiones

- **aserto-por-identidad** — los cuatro almacenes comprueban que el original queda igual byte a byte si falla el .bak (C1)
- **condicion-sin-test** — schema_distinto_se_aparta usa un documento válido con schema 99, así que solo la comprobación de schema puede apartarlo (C2)
- **fuente-unica-por-bloque** — helper de test compartido en json_file::test_support para el .bak bloqueado de los cinco almacenes (C1)
- **limitacion-documentada** — con settings.json corrupto y .bak imposible la app no arranca; aceptado en el plan como en el 037 (C1)
- **renombrado-final-atomico** — json_file::save reutiliza persist::write_atomic, sin fs::write + fs::rename propios (C1)
- **tdd-verificado-por-mutacion** — sin la comprobación de schema, schema_distinto_se_aparta falla; mutación revertida (C2)

### Errores

- **test-no-discrimina** — minor: schema_distinto_se_aparta pasa aunque se quite la comprobación de schema, porque a la entrada le falta value (C1)
