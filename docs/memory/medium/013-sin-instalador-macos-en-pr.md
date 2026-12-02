---
schema: memoria-plan/2
plan: 013-sin-instalador-macos-en-pr
estado: abierto
---

# Memoria del plan 013-sin-instalador-macos-en-pr

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-02 | 1 | a894607a04a922f75 | verde | APPROVED |

### Resúmenes

- C1 · developer · Matriz de build de release.yml calculada con fromJSON según el evento (PR solo Windows) y docs/empaquetado.md actualizado.
- C1 · reviewer · matriz de build calculada con fromJSON según github.event_name y docs actualizadas; comprobaciones estáticas, YAML (PyYAML) y gate en verde

### Decisiones

- **fuera-de-alcance-respetado** — Solo se tocó el bloque strategy del job build y las dos secciones de docs indicadas; sin test automático (plan lo excluye). (C1)
- **limitacion-documentada** — macOS solo se empaqueta en tags v*; queda en docs/empaquetado.md y la expresión solo se ejerce de verdad en la PR (T2) (C1)
- **refactor-equivalente** — la rama no-PR de la matriz es idéntica a la include estática anterior; ningún paso, disparador ni secreto cambia (C1)

### Errores

- (ninguno)
