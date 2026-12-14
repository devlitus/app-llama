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
