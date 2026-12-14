---
schema: memoria-plan/2
plan: 036-menores-ci-release
estado: abierto
---

# Memoria del plan 036-menores-ci-release

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | ab05ad793c8c35612 | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 plan 036: parseGitLog lanza ante trozo sin NUL (#186) y applyBump usa Object.hasOwn (#187), con 3 tests nuevos y bump_nivel_invalido ampliado.
- C1 · reviewer · guard de NUL en parseGitLog y Object.hasOwn en applyBump correctos; CA1, CA2 y CA10 cubiertos con mensaje exacto; gate verde

### Decisiones

- **fuera-de-alcance-respetado** — Solo release-bump.mjs, su test y las casillas de T1 en el plan. (C1)
- **tdd-verificado-por-mutacion** — quitar el guard o volver a `in` hace fallar git_log_trozo_sin_nul_error y bump_nivel_invalido (C1)

### Errores

- **nombre-no-ingles** — minor: helper de test sinSeparador en español; los identificadores van en inglés (C1)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | abcbc8c7e77011440 | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 plan 036: truncado hasta cero entradas con error si el minimo no cabe, escapeMentions y viñeta de docs; gate verde.
- C1 · reviewer · T2 aprobada; truncado hasta kept=0 con línea de omitidos, error si el mínimo no cabe y escapado de menciones, gate verde

### Decisiones

- **fuera-de-alcance-respetado** — #188.2 sin tocar y la doc solo cambia la viñeta de notas de release (C1)
- **limitacion-documentada** — El punto 2 de #188 (coste del truncado) queda fuera de alcance por D4. (C1)
- **tdd-verificado-por-mutacion** — seis mutaciones en copia aislada (bucle >0, sin throw, sin rama de render, sin split, sin carácter previo) y todas hacen fallar sus tests; los *_no_caben_error discriminan (C1)

### Errores

- **condicion-sin-test** — minor: una comilla invertida desemparejada en la descripción desplaza el tramo de código y la mención escapada vuelve a quedar fuera de código (CommonMark) (C1)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 1 | ae2a38fdb3cc41a91 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-14 | 1 | aee3188cc7dbc6336 | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 plan 036: writeAllOrRestore en set-version y cableado en scripts/set-version.mjs (#189)
- C1 · reviewer · writeAllOrRestore y su cableado son correctos y el gate está en verde, pero sobrevive la mutación de parar la restauración al primer fallo
- C2 · developer · Ciclo 2 T3: fallo_al_restaurar_lo_informa ahora falla la restauracion de Cargo.toml (el primero) y comprueba Cargo.lock en l0.
- C2 · reviewer · T3 ciclo 2 aprobado; fallo_al_restaurar_lo_informa ya mata la mutación de parar al primer fallo, gate verde

### Decisiones

- **aserto-por-identidad** — el error original se relanza tal cual si la restauración es completa; con fallo se envuelve con cause (C1)
- **refactor-equivalente** — set-version.mjs solo cambia el cableado; el mensaje se mantiene y no hay restos del script de Python (C1)
- **tdd-verificado-por-mutacion** — el reviewer reprodujo en copia aislada las tres mutaciones del plan; cada una hace fallar al menos el test previsto (C1, C2)

### Errores

- **condicion-sin-test** — fallo_al_restaurar_lo_informa falla en el último fichero y no prueba que se sigan restaurando los demás (D6.2) (C1)
