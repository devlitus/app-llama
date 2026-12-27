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
